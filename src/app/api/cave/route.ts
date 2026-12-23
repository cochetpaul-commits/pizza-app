import { estHorsAccords } from "@/lib/cave/horsAccords";
import { conseilsDuPlat, prixDuConseil } from "@/lib/cave/accords";
import { analyserTarif, CLE_GRILLE_VINS, lireGrille, prixBouteilleOffre, type PrixVin, type TarifVin } from "@/lib/cave/grilleTarifs";
import { calculerStock } from "@/lib/stock/calculStock";
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getEtablissement, EtabError } from "@/lib/getEtablissement";
import { hasPermission } from "@/lib/permissions";
import { permissionsEmploye } from "@/lib/commandeEnvoi";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Cave Bello Mio (27/10/2026) : les fiches vin pour la salle, les accords avec la carte, le stock à J-1.
 * GET : vins de la carte (?tous=1 : aussi l'archive), accords, plats de la carte, stock par vin ; les prix
 *      d'achat et la marge seulement avec « Voir les valeurs monétaires ». ?plat=NOM : les vins d'un plat.
 *      Accords Inverno 27 (21/12/2026) : chaque accord dit « verre » ou « bouteille » ; ?plat= renvoie aussi les conseils
 *      dans l'ordre, le remplaçant à la place d'un vin en rupture.
 *      Grille des vins (08/12/2026) : avec les montants, chaque vin porte son tarif (prix conseillé, prix fixé, alertes).
 * PUT { id, ...champs } : modifie une fiche (« Créer et modifier les recettes ») ; { id, valider: true } la valide.
 * POST { vin_id, plat_nom, raison } : ajoute un accord ; DELETE ?accord= : le retire.
 */
export type VinCave = {
  id: string; cle: string; nom: string; couleur: string; nom_complet: string | null; domaine: string | null; region: string | null; appellation: string | null;
  cepages: string | null; vinification: string | null; degre: string | null; millesime: string | null;
  profil: { corps: number; fruit: number; fraicheur: number; tanins: number } | null;
  oeil: string | null; nez: string | null; bouche: string | null; garde: string | null; service: string | null; carafage: string | null;
  histoire: string | null; anecdote: string | null; accords_generiques: string | null; pitch: string | null; astuce: string | null; note: string | null;
  sources: unknown[]; statut: string; sur_carte: boolean; carte_popina: string | null; ingredient_id: string | null;
  prix: PrixVin | null;
  /** Prix fixés à la main (champagnes, grands vins…) : ils priment sur le prix conseillé par la grille */
  prix_fixe: PrixVin | null;
  /** Bouteilles en cave à J-1 (stock théorique du produit relié), null si pas de produit */
  stock: number | null;
  /** Direction seulement */
  achat: { prix_ht: number | null; coefficient: number | null } | null;
  /** Direction seulement : prix conseillés par la grille, écarts avec la carte, prix d'achat manquant ou ancien */
  tarif: TarifVin | null;
  /** Rupture chez nous ou chez le fournisseur ; le remplaçant est conseillé à sa place */
  en_rupture: boolean; remplacant_id: string | null;
  accords: { id: string; plat_nom: string; plat_popina_id: string | null; raison: string | null; ordre: number; source: string; type: string | null }[];
};

const CHAMPS = ["nom", "couleur", "nom_complet", "domaine", "region", "appellation", "cepages", "vinification", "degre", "millesime", "profil", "oeil", "nez", "bouche", "garde", "service", "carafage", "histoire", "anecdote", "accords_generiques", "pitch", "astuce", "note", "sur_carte", "en_rupture", "remplacant_id", "carte_popina", "ingredient_id", "prix", "prix_fixe"] as const;
const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();

async function acces(req: NextRequest) {
  let a: { etabId: string; userId: string };
  try { a = await getEtablissement(req); } catch (e) {
    if (e instanceof EtabError) return { erreur: NextResponse.json({ error: e.message }, { status: e.status }) };
    throw e;
  }
  const [{ data: profil }, perms] = await Promise.all([supabaseAdmin.from("profiles").select("role").eq("id", a.userId).maybeSingle(), permissionsEmploye(a.userId)]);
  const role = String(profil?.role ?? "");
  return { ...a, edition: hasPermission(role, "operations.edit_recettes", perms), argent: hasPermission(role, "performances.show_money", perms) };
}

/** Stock théorique des produits (dernier inventaire clôturé + mouvements), même règle que /api/stock */
async function stockProduits(etabId: string, ids: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  if (!ids.length) return out;
  const { stocks } = await calculerStock(etabId, { ingredientIds: ids });
  for (const [id, s] of stocks) out.set(id, Math.round(s.stock * 100) / 100);
  return out;
}

export async function GET(req: NextRequest) {
  const a = await acces(req);
  if ("erreur" in a) return a.erreur;
  const tous = !!req.nextUrl.searchParams.get("tous");
  const plat = req.nextUrl.searchParams.get("plat");
  let q = supabaseAdmin.from("vins").select("*").order("couleur").order("nom");
  if (!tous) q = q.eq("sur_carte", true);
  const [{ data: vins, error }, { data: accords }, { data: plats }, { data: touches }] = await Promise.all([
    q,
    supabaseAdmin.from("vins_accords").select("id, vin_id, plat_nom, plat_popina_id, raison, ordre, source, type").order("ordre"),
    supabaseAdmin.from("popina_products").select("id, name, category, sub_category, price_ttc").eq("active", true).in("category", ["ANTIPASTI", "PIZZE", "CUCINA", "DOLCI"]).order("category").order("name"),
    supabaseAdmin.from("popina_products").select("id, name, ingredient_id").eq("active", true).eq("category", "VINI"),
  ]);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  // Produit relié : la fiche, sinon la touche Popina « Btl. … » de la carte
  const touchePar = new Map((touches ?? []).map((t) => [norm(String(t.name)), t]));
  const ingredientDe = (v: { ingredient_id: string | null; carte_popina: string | null }) => v.ingredient_id ?? (v.carte_popina ? (touchePar.get(norm(v.carte_popina))?.ingredient_id as string | null) ?? null : null);
  const ids = [...new Set((vins ?? []).map(ingredientDe).filter((x): x is string => !!x))];
  type Produit = { id: string; purchase_price: number | null; purchase_unit: number | null; piece_volume_ml: number | null };
  type Offre = { ingredient_id: string; price_kind: string | null; unit: string | null; unit_price: number | null; pack_price: number | null; pack_count: number | null; price: number | null; valid_from: string | null };
  const avecArgent = a.argent && ids.length > 0;
  const [stock, { data: produits }, { data: offres }, { data: reglage }] = await Promise.all([
    stockProduits(a.etabId, ids),
    avecArgent ? supabaseAdmin.from("ingredients").select("id, purchase_price, purchase_unit, piece_volume_ml").in("id", ids) : Promise.resolve({ data: [] as Produit[] }),
    avecArgent ? supabaseAdmin.from("supplier_offers").select("ingredient_id, price_kind, unit, unit_price, pack_price, pack_count, price, valid_from").in("ingredient_id", ids).eq("is_active", true).eq("etablissement_id", a.etabId).order("valid_from", { ascending: false, nullsFirst: false }) : Promise.resolve({ data: [] as Offre[] }),
    a.argent ? supabaseAdmin.from("etablissement_params").select("valeur").eq("etablissement_id", a.etabId).eq("cle", CLE_GRILLE_VINS).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const produitPar = new Map(((produits ?? []) as Produit[]).map((p) => [p.id, p]));
  // Dernier prix d'achat : l'offre fournisseur la plus récente du produit, sinon le prix saisi sur la fiche (sans date)
  const achatPar = new Map<string, { prix: number; date: string | null }>();
  for (const o of (offres ?? []) as Offre[]) {
    if (achatPar.has(o.ingredient_id)) continue;
    const prix = prixBouteilleOffre(o);
    if (prix != null) achatPar.set(o.ingredient_id, { prix, date: o.valid_from });
  }
  const grille = lireGrille(reglage?.valeur);
  const aujourdhui = new Date().toISOString().slice(0, 10);
  const platPar = new Map((plats ?? []).map((p) => [norm(String(p.name)), p]));
  const sortie: VinCave[] = (vins ?? []).map((v) => {
    const ingredientId = ingredientDe(v);
    const prod = ingredientId ? produitPar.get(ingredientId) : null;
    const fiche = prod && Number(prod.purchase_price) > 0 ? Number(prod.purchase_price) / (Number(prod.purchase_unit) > 0 ? Number(prod.purchase_unit) : 1) : null;
    const achat = (ingredientId ? achatPar.get(ingredientId) : null) ?? (fiche != null ? { prix: Math.round(fiche * 100) / 100, date: null } : null);
    const prixHt = achat?.prix ?? null;
    const prixB = (v.prix as { b?: number } | null)?.b ?? null;
    return {
      ...(v as unknown as VinCave), ingredient_id: ingredientId,
      stock: ingredientId && stock.has(ingredientId) ? Math.round(stock.get(ingredientId)! * 100) / 100 : null,
      achat: a.argent ? { prix_ht: prixHt, coefficient: prixHt && prixB ? Math.round((prixB / 1.2 / prixHt) * 10) / 10 : null } : null,
      tarif: a.argent ? analyserTarif({ achatHt: prixHt, achatDate: achat?.date ?? null, formatMl: prod ? Number(prod.piece_volume_ml) || null : null, carte: v.prix as PrixVin | null, fixe: v.prix_fixe as PrixVin | null, aujourdhui }, grille) : null,
      accords: (accords ?? []).filter((x, i, l) => x.vin_id === v.id && l.findIndex((y) => y.vin_id === v.id && norm(y.plat_nom) === norm(x.plat_nom) && (y.type ?? null) === (x.type ?? null)) === i).map((x) => ({ id: x.id, plat_nom: x.plat_nom, plat_popina_id: x.plat_popina_id ?? platPar.get(norm(x.plat_nom))?.id ?? null, raison: x.raison, ordre: x.ordre, source: x.source, type: (x.type as string | null) ?? null })),
    };
  });
  if (plat) {
    const n = norm(plat);
    const pour = sortie.filter((v) => v.sur_carte && v.accords.some((x) => norm(x.plat_nom) === n || (x.plat_popina_id && platPar.get(n)?.id === x.plat_popina_id)))
      .map((v) => ({ id: v.id, nom: v.nom, couleur: v.couleur, pitch: v.pitch, prix: v.prix, stock: v.stock, raison: v.accords.find((x) => norm(x.plat_nom) === n)?.raison ?? null }));
    const conseils = conseilsDuPlat(sortie, { id: platPar.get(n)?.id as string | undefined, nom: plat }).map((c) => ({ ...c, prix_texte: prixDuConseil(c) }));
    return NextResponse.json({ plat, vins: pour, conseils });
  }
  return NextResponse.json({
    vins: sortie, edition: a.edition, argent: a.argent, grille: a.argent ? grille : null,
    // Pas de plats enfants, de contorni ni de glaces dans le choix du service (29/10) : ils n'appellent pas de vin.
    // La caisse ne renseigne pas de sous-catégorie : on reconnaît ces touches à leur nom.
    plats: (plats ?? []).filter((p) => !["BAMBINI", "SIDES"].includes(String(p.sub_category ?? "").toUpperCase()) && !estHorsAccords(String(p.name)))
      .map((p) => ({ id: p.id, nom: String(p.name).trim(), categorie: p.category, prix: Number(p.price_ttc) || 0 })),
  });
}

export async function PUT(req: NextRequest) {
  const a = await acces(req);
  if ("erreur" in a) return a.erreur;
  if (!a.edition) return NextResponse.json({ error: "Réservé : « Créer et modifier les recettes »." }, { status: 403 });
  const body = await req.json().catch(() => null) as (Record<string, unknown> & { id?: string; valider?: boolean }) | null;
  if (!body?.id) return NextResponse.json({ error: "id requis" }, { status: 400 });
  const maj: Record<string, unknown> = { updated_at: new Date().toISOString() };
  for (const c of CHAMPS) if (c in body) maj[c] = body[c];
  if (body.valider === true) { maj.statut = "valide"; maj.valide_par = a.userId; maj.valide_at = new Date().toISOString(); }
  if (body.valider === false) { maj.statut = "a_valider"; maj.valide_par = null; maj.valide_at = null; }
  const { data, error } = await supabaseAdmin.from("vins").update(maj).eq("id", body.id).select("id, statut").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json(data);
}

export async function POST(req: NextRequest) {
  const a = await acces(req);
  if ("erreur" in a) return a.erreur;
  if (!a.edition) return NextResponse.json({ error: "Réservé : « Créer et modifier les recettes »." }, { status: 403 });
  const body = await req.json().catch(() => null) as { vin_id?: string; plat_nom?: string; plat_popina_id?: string | null; raison?: string; type?: string } | null;
  if (!body?.vin_id || !body.plat_nom?.trim()) return NextResponse.json({ error: "vin_id et plat_nom requis" }, { status: 400 });
  const { data, error } = await supabaseAdmin.from("vins_accords").insert({ vin_id: body.vin_id, plat_nom: body.plat_nom.trim(), plat_popina_id: body.plat_popina_id ?? null, raison: body.raison?.trim() || null, ordre: body.type === "verre" ? 0 : body.type === "bouteille" ? 1 : 9, source: "main", type: body.type === "verre" || body.type === "bouteille" ? body.type : null }).select("id").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ id: data.id });
}

export async function DELETE(req: NextRequest) {
  const a = await acces(req);
  if ("erreur" in a) return a.erreur;
  if (!a.edition) return NextResponse.json({ error: "Réservé : « Créer et modifier les recettes »." }, { status: 403 });
  const id = req.nextUrl.searchParams.get("accord");
  if (!id) return NextResponse.json({ error: "accord requis" }, { status: 400 });
  const { error } = await supabaseAdmin.from("vins_accords").delete().eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
