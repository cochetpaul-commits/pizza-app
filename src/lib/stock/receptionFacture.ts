import type { SupabaseClient } from "@supabase/supabase-js";
import { aliasFournisseur, chargerIndexFiches, estLigneDeFrais, trouverFiche } from "@/lib/invoices/rapprochement";
import { extractPackFromName, extractVolumeFromName, extractWeightFromName } from "@/lib/invoices/utils";
import { rapprocher, type DocumentLu, type LigneDocument } from "@/lib/rapprochementReception";

/**
 * Filet de rattrapage du stock par les factures (30/11/2026, demande de Paul : l'équipe ne valide pas les
 * réceptions, 22 commandes envoyées pour une seule reçue). Quand une facture est importée :
 *   1. on retrouve la commande envoyée qui lui correspond (même fournisseur, même restaurant, passée dans les
 *      14 jours avant la facture, produits en commun) ;
 *   2. si cette commande n'a pas été réceptionnée dans l'appli, ou si la facture n'a pas de commande, les
 *      lignes de la facture entrent en stock (mouvements « reception », référence « facture ») ;
 *   3. si la commande a déjà été réceptionnée, rien n'entre une deuxième fois ;
 *   4. la facture est comparée à la commande (deuxième contrôle) : le nombre d'écarts est gardé sur la facture
 *      et la facture devient le document de la commande, visible à l'écran de réception.
 * Quand la commande est réceptionnée plus tard, les entrées de la facture sont retirées (voir la route de
 * réception) : c'est le contrôle fait à la main qui fait foi. Rejouable sans doublon.
 */

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Db = SupabaseClient<any, any, any>;

/** Unité d'une ligne de facture, sous une forme que lireUnite sait relire : « kg », « colis de 6 × 1 l », « pièce 500 g », « pc » */
export function libelleUniteFacture(unite: string | null | undefined, nom: string | null | undefined): string {
  const u = String(unite ?? "").trim().toLowerCase();
  if (u === "kg" || u === "g" || u === "l" || u === "ml" || u === "cl") return u;
  const n = String(nom ?? "");
  // Colis détaillé (« 6X1L ») ; sinon le poids du libellé, qui est celui de la pièce facturée (« X10 LC 350G » = 350 g
  // les dix, constaté le 01/12/2026) ; sinon un simple nombre par colis ; sinon le volume.
  const pack = extractPackFromName(n);
  if (pack && pack.count > 1 && pack.eachQty != null && pack.eachUnit) return `colis de ${pack.count} × ${pack.eachQty} ${pack.eachUnit}`;
  const poids = extractWeightFromName(n);
  if (poids) return `pièce ${poids.totalQty} ${poids.unit}`;
  // « 335GR », « 500 GR » : écriture que extractWeightFromName ne lit pas
  const gr = n.match(/\b(\d+(?:[.,]\d+)?)\s*GR\b/i);
  if (gr && !/\d\s*[x×]\s*\d/i.test(n)) return `pièce ${gr[1].replace(",", ".")} g`;
  if (pack && pack.count > 1) return `colis de ${pack.count}`;
  const volume = extractVolumeFromName(n);
  if (volume) return `pièce ${volume} ml`;
  return "pc";
}

export type CommandeCandidate = { id: string; status: string; created_at: string; ingredients: string[] };

/**
 * La commande qui correspond à une facture : au moins un produit en commun et 30 % du plus petit des deux
 * ensembles ; à égalité, la plus proche de la date de facture.
 */
export function choisirCommande(candidates: CommandeCandidate[], produitsFacture: string[], dateFacture: string): CommandeCandidate | null {
  const facture = new Set(produitsFacture);
  if (!facture.size) return null;
  const t0 = new Date(`${dateFacture}T12:00:00Z`).getTime();
  let meilleure: CommandeCandidate | null = null, meilleurScore = 0, meilleurEcart = Infinity;
  for (const c of candidates) {
    const cmd = new Set(c.ingredients);
    if (!cmd.size) continue;
    let communs = 0;
    for (const id of cmd) if (facture.has(id)) communs++;
    const score = communs / Math.min(cmd.size, facture.size);
    if (communs < 1 || score < 0.3) continue;
    const ecart = Math.abs(t0 - new Date(c.created_at).getTime());
    if (score > meilleurScore + 1e-9 || (Math.abs(score - meilleurScore) <= 1e-9 && ecart < meilleurEcart)) { meilleure = c; meilleurScore = score; meilleurEcart = ecart; }
  }
  return meilleure;
}

export type Rattrapage = {
  facture: string;
  statut: "entree" | "deja_receptionnee" | "ignoree";
  raison?: string;
  commande_id: string | null;
  mouvements: number;
  lignes_sans_fiche: number;
  ecarts: number | null;
};

export async function rattraperFacture(supabase: Db, invoiceId: string): Promise<Rattrapage> {
  const base: Rattrapage = { facture: invoiceId, statut: "ignoree", commande_id: null, mouvements: 0, lignes_sans_fiche: 0, ecarts: null };
  const { data: f, error: eF } = await supabase.from("supplier_invoices")
    .select("id, supplier_id, supplier_name, etablissement_id, invoice_number, invoice_date, total_ht, total_ttc, commande_session_id").eq("id", invoiceId).maybeSingle();
  if (eF) throw new Error(eF.message);
  if (!f) return { ...base, raison: "facture introuvable" };
  const marquer = async (champs: Record<string, unknown>) => { await supabase.from("supplier_invoices").update({ stock_rattrape_at: new Date().toISOString(), ...champs }).eq("id", invoiceId); };
  const etabId = f.etablissement_id as string | null, date = f.invoice_date as string | null, supplierId = f.supplier_id as string | null;
  if (!etabId || !date || !supplierId) { await marquer({}); return { ...base, raison: "facture sans restaurant, sans date ou sans fournisseur" }; }
  // Un avoir n'est pas une livraison
  if (Number(f.total_ht ?? 0) < 0 || Number(f.total_ttc ?? 0) < 0) { await marquer({}); return { ...base, raison: "avoir" }; }

  const { data: lignesBrutes, error: eL } = await supabase.from("supplier_invoice_lines").select("sku, name, quantity, unit, unit_price, total_price").eq("invoice_id", invoiceId);
  if (eL) throw new Error(eL.message);
  const lignes = ((lignesBrutes ?? []) as { sku: string | null; name: string | null; quantity: number | null; unit: string | null; unit_price: number | null; total_price: number | null }[])
    .filter((l) => (l.name ?? "").trim() && !estLigneDeFrais(l.name));

  // Fiche de chaque ligne, du côté de ce restaurant
  const alias = await aliasFournisseur(supabase, supplierId, String(f.supplier_name ?? ""));
  const skus = [...new Set(lignes.map((l) => (l.sku ?? "").trim()).filter(Boolean))];
  const idx = await chargerIndexFiches(supabase, supplierId, alias, skus);
  const { data: etab } = await supabase.from("etablissements").select("slug").eq("id", etabId).maybeSingle();
  const slug = String((etab as { slug?: string } | null)?.slug ?? "");
  const cle = slug.includes("piccola") ? "piccola" : slug.includes("bello") ? "bellomio" : null;
  const brut = lignes.map((l) => trouverFiche(idx, (l.sku ?? "").trim(), (l.name ?? "").trim().toUpperCase()));
  const idsBruts = [...new Set(brut.filter((x): x is string => !!x))];
  const bonCote = new Map<string, string>();
  for (let i = 0; i < idsBruts.length; i += 150) {
    const lot = idsBruts.slice(i, i + 150);
    const { data: fiches } = await supabase.from("ingredients").select("id, establishments").in("id", lot);
    const ailleurs: string[] = [];
    for (const r of (fiches ?? []) as { id: string; establishments: string[] | null }[]) {
      if (!cle || !r.establishments?.length || r.establishments.includes(cle)) bonCote.set(r.id, r.id);
      else ailleurs.push(r.id);
    }
    if (ailleurs.length) {
      // Fiche de l'autre restaurant : on prend sa copie de ce côté si elle existe, sinon la ligne reste sans fiche
      const [{ data: copies }, { data: origines }] = await Promise.all([
        supabase.from("separation_produits").select("origine_id, copie_id, cote_copie").in("origine_id", ailleurs).eq("cote_copie", cle),
        supabase.from("separation_produits").select("origine_id, copie_id").in("copie_id", ailleurs),
      ]);
      for (const c of (copies ?? []) as { origine_id: string; copie_id: string }[]) bonCote.set(c.origine_id, c.copie_id);
      for (const o of (origines ?? []) as { origine_id: string; copie_id: string }[]) if (!bonCote.has(o.copie_id)) bonCote.set(o.copie_id, o.origine_id);
    }
  }
  const avecFiche = lignes.map((l, i) => ({ ...l, ingredient_id: brut[i] ? bonCote.get(brut[i] as string) ?? null : null }));
  const livrees = avecFiche.filter((l) => l.ingredient_id && Number(l.quantity) > 0);
  const sansFiche = avecFiche.filter((l) => !l.ingredient_id && Number(l.quantity) > 0).length;

  // La commande correspondante
  let commande: CommandeCandidate | null = null;
  let lignesCommande: { id: string; session_id: string; ingredient_id: string | null; quantite: number; prix_unitaire_ht: number | null; nom: string }[] = [];
  {
    const debut = new Date(new Date(`${date}T00:00:00Z`).getTime() - 14 * 86400000).toISOString();
    const fin = new Date(new Date(`${date}T23:59:59Z`).getTime() + 86400000).toISOString();
    const { data: sessions } = await supabase.from("commande_sessions").select("id, status, created_at")
      .eq("etablissement_id", etabId).in("supplier_id", alias).in("status", ["validee", "envoyee", "recue"]).gte("created_at", debut).lte("created_at", fin);
    let cands = (sessions ?? []) as { id: string; status: string; created_at: string }[];
    if (cands.length) {
      // Une commande déjà rattachée à une autre facture n'est plus disponible
      const { data: prises } = await supabase.from("supplier_invoices").select("commande_session_id").in("commande_session_id", cands.map((c) => c.id)).neq("id", invoiceId);
      const occupees = new Set((prises ?? []).map((p) => p.commande_session_id as string));
      cands = cands.filter((c) => !occupees.has(c.id));
    }
    if (cands.length) {
      const { data: cl } = await supabase.from("commande_lignes").select("id, session_id, ingredient_id, quantite, prix_unitaire_ht, ingredients(name)").in("session_id", cands.map((c) => c.id));
      lignesCommande = ((cl ?? []) as unknown as { id: string; session_id: string; ingredient_id: string | null; quantite: number; prix_unitaire_ht: number | null; ingredients: { name: string } | null }[])
        .map((l) => ({ id: l.id, session_id: l.session_id, ingredient_id: l.ingredient_id, quantite: Number(l.quantite) || 0, prix_unitaire_ht: l.prix_unitaire_ht != null ? Number(l.prix_unitaire_ht) : null, nom: l.ingredients?.name ?? "?" }));
      const candidates: CommandeCandidate[] = cands.map((c) => ({ ...c, ingredients: lignesCommande.filter((l) => l.session_id === c.id && l.ingredient_id).map((l) => l.ingredient_id as string) }));
      const dejaLiee = f.commande_session_id ? candidates.find((c) => c.id === f.commande_session_id) ?? null : null;
      commande = dejaLiee ?? choisirCommande(candidates, livrees.map((l) => l.ingredient_id as string), date);
    }
  }

  // Deuxième contrôle : la facture en face de la commande
  let ecarts: number | null = null;
  if (commande) {
    const doc: DocumentLu = {
      numero: (f.invoice_number as string | null) ?? null, date, lecture: "parser",
      total_ht: f.total_ht != null ? Number(f.total_ht) : null, total_ttc: f.total_ttc != null ? Number(f.total_ttc) : null,
      lignes: avecFiche.map((l): LigneDocument => ({
        sku: l.sku, nom: l.name ?? "", quantite: l.quantity != null ? Number(l.quantity) : null, unite: l.unit,
        prix_unitaire: l.unit_price != null ? Number(l.unit_price) : null, total: l.total_price != null ? Number(l.total_price) : null, ingredient_id: l.ingredient_id,
      })),
    };
    ecarts = rapprocher(lignesCommande.filter((l) => l.session_id === commande!.id), doc).nbEcarts;
    // La facture devient le document de la commande, sauf si un bon ou une facture y est déjà joint
    const { data: s } = await supabase.from("commande_sessions").select("document_lu, document_type").eq("id", commande.id).maybeSingle();
    if (s && (!s.document_lu || s.document_type === "facture_importee")) {
      await supabase.from("commande_sessions").update({
        document_lu: doc, document_type: "facture_importee", document_at: new Date().toISOString(),
        document_nom: `Facture ${f.invoice_number ? `n° ${f.invoice_number} ` : ""}(import automatique)`,
      }).eq("id", commande.id);
    }
  }

  // Entrées en stock : remplacées à chaque passage ; aucune si la commande a déjà été réceptionnée à la main
  const { error: eDel } = await supabase.from("stock_movements").delete().eq("reference_type", "facture").eq("reference_id", invoiceId);
  if (eDel) throw new Error(eDel.message);
  const dejaRecue = commande?.status === "recue";
  let mouvements = 0;
  if (!dejaRecue && livrees.length) {
    const note = `Facture ${String(f.supplier_name ?? "").trim()}${f.invoice_number ? ` n° ${f.invoice_number}` : ""} · ${commande ? "commande non réceptionnée" : "sans commande dans l'appli"}`;
    const rows = livrees.map((l) => ({
      etablissement_id: etabId, ingredient_id: l.ingredient_id as string, type: "reception" as const,
      quantity: Number(l.quantity), unit: libelleUniteFacture(l.unit, l.name),
      reference_type: "facture", reference_id: invoiceId, note, created_at: `${date}T12:00:00Z`,
    }));
    const { error } = await supabase.from("stock_movements").insert(rows);
    if (error) throw new Error(error.message);
    mouvements = rows.length;
  }
  await marquer({ commande_session_id: commande?.id ?? null, ecarts_commande: ecarts });
  return { facture: invoiceId, statut: dejaRecue ? "deja_receptionnee" : mouvements ? "entree" : "ignoree", raison: !dejaRecue && !mouvements ? "aucune ligne reliée à une fiche" : undefined, commande_id: commande?.id ?? null, mouvements, lignes_sans_fiche: sansFiche, ecarts };
}

/** Factures récentes pas encore passées au rattrapage (tâche de nuit), dans la limite d'un budget de temps */
export async function rattraperFacturesRecentes(supabase: Db, opts: { jours?: number; max?: number; budgetMs?: number } = {}): Promise<{ traitees: number; entrees: number; erreurs: string[] }> {
  const depuis = new Date(Date.now() - (opts.jours ?? 21) * 86400000).toISOString().slice(0, 10);
  const { data } = await supabase.from("supplier_invoices").select("id").is("stock_rattrape_at", null).not("etablissement_id", "is", null)
    .gte("invoice_date", depuis).order("invoice_date", { ascending: true }).limit(opts.max ?? 40);
  const t0 = Date.now();
  const out = { traitees: 0, entrees: 0, erreurs: [] as string[] };
  for (const r of (data ?? []) as { id: string }[]) {
    if (Date.now() - t0 > (opts.budgetMs ?? 35000)) break;
    try { const x = await rattraperFacture(supabase, r.id); out.traitees++; out.entrees += x.mouvements; }
    catch (e) { out.erreurs.push(`${r.id}: ${e instanceof Error ? e.message : String(e)}`); }
  }
  return out;
}
