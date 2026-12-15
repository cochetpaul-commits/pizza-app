import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { RAYON_PAR_CATEGORIE } from "@/lib/rayons";
import type { Category } from "@/types/ingredients";
import type { Acteur } from "@/lib/tablette/acteur";
import { toutesLesPages } from "@/lib/supabaseChunks";
import { zonesPour, type ZoneEtabRow } from "@/lib/zonesEtablissement";
import { libelleColisage, libelleElement, nomUnite, prixUniteCommande, type CommandeArticle, type OffrePrix, type UniteCommande } from "@/lib/commandeArticles";
import { calculerHabituels, lignesCommandesNonFacturees, type AchatBrut, type FactureCouvrante, type RegleArticle } from "@/lib/commandeHabituels";

/**
 * Commande simplifiée (fournisseurs avec suppliers.commande_simplifiee, Maël d'abord).
 * Logique de la route /api/commandes/simplifiee, séparée pour être testable à sec.
 *
 * GET  ?supplier_id=…  → écran : articles (colisage, prix, habituels 90 j), rayons, brouillon en cours
 *                        avec le détail « qui a ajouté quoi ».
 * POST { supplier_id, ingredient_id, mode: "uc" | "element", quantite }
 *                      → fixe la quantité de l'utilisateur connecté sur ce produit (0 = retrait).
 *                        Les quantités de plusieurs personnes s'additionnent (commande_ligne_apports).
 *
 * Toujours la fiche fournisseur de l'établissement courant : Bello Mio et Piccola Mia ne se mélangent jamais.
 */

const JOURS_HABITUELS = 90;
const norm = (s: unknown) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();

type ArticleRow = CommandeArticle & { ingredient_id: string; toujours_affiche?: boolean | null; hors_bon?: boolean | null; ingredient: { id: string; name: string; is_active: boolean; rayon_commande: string | null; category?: string | null; stock_objectif?: number | null; storage_zone?: string | null; ingredient_zones?: ZoneEtabRow[] | null } };
type OffreRow = OffrePrix & { ingredient_id: string; supplier_id: string; supplier_sku: string | null; valid_from: string | null; created_at: string | null };

export type Reponse = { status: number; body: unknown };
const rep = (body: unknown, status = 200): Reponse => ({ status, body });

/** Indication sous chaque produit : médiane par livraison (habitude) ou quantité de la dernière commande envoyée */
export type Indication = "habitude" | "derniere_commande";

/**
 * Mode d'une ligne enregistrée. Les libellés ont changé avec le temps (ancien écran : « carton », « bouteille », « fut » ;
 * « sachet 500 g » devenu « filet 500 g ») : on compare le premier mot à l'unité de commande, sans accents ni casse.
 * Premier mot = unité de commande → colis ; sinon, si la commande à l'élément existe → élément ; sinon → colis.
 */
export function modeDeLigne(unite: string | null, a: { unite_commande: UniteCommande; unite_element: string | null }): "uc" | "element" {
  if (!unite || !a.unite_element) return "uc";
  const premier = norm(unite).split(/\s+/)[0];
  return premier === norm(nomUnite(a.unite_commande)) || premier === norm(a.unite_commande) ? "uc" : "element";
}

/** Fiche du fournisseur pour l'établissement courant + toutes ses fiches homonymes (repli des prix) */
async function resoudreFiche(supplierId: string, etabId: string) {
  const { data: choisi } = await supabaseAdmin.from("suppliers").select("id, name").eq("id", supplierId).maybeSingle();
  if (!choisi) return null;
  const { data: memes } = await supabaseAdmin.from("suppliers").select("id, name, etablissement_id, commande_simplifiee, is_active, indication_quantite");
  const homonymes = (memes ?? []).filter((s) => norm(s.name) === norm(choisi.name));
  const fiche = homonymes.find((s) => s.etablissement_id === etabId && s.commande_simplifiee && s.is_active);
  if (!fiche) return null;
  return {
    ficheId: fiche.id as string, nom: fiche.name as string, aliasIds: homonymes.map((s) => s.id as string),
    indication: (fiche.indication_quantite === "derniere_commande" ? "derniere_commande" : "habitude") as Indication,
  };
}

/** Offre active : celle de la fiche de l'établissement, sinon la plus récente d'une fiche homonyme */
function choisirOffre(offres: OffreRow[], ficheId: string): OffreRow | null {
  const propre = offres.find((o) => o.supplier_id === ficheId);
  if (propre) return propre;
  const date = (o: OffreRow) => o.valid_from ?? o.created_at ?? "";
  return [...offres].sort((a, b) => date(b).localeCompare(date(a)))[0] ?? null;
}

async function chargerOffres(aliasIds: string[]) {
  const [{ data }, { data: refs }] = await Promise.all([
    supabaseAdmin
      .from("supplier_offers")
      .select("ingredient_id, supplier_id, unit, unit_price, pack_price, pack_count, supplier_sku, valid_from, created_at")
      .eq("is_active", true)
      .in("supplier_id", aliasIds),
    // Références fournisseur rattachées à la main (lignes de facture sans offre active)
    supabaseAdmin.from("ingredient_supplier_refs").select("ingredient_id, sku").in("supplier_id", aliasIds),
  ]);
  const parProduit = new Map<string, OffreRow[]>();
  const produitParRef = new Map<string, string>();
  for (const o of (data ?? []) as OffreRow[]) {
    const l = parProduit.get(o.ingredient_id) ?? [];
    l.push(o);
    parProduit.set(o.ingredient_id, l);
    if (o.supplier_sku && !produitParRef.has(o.supplier_sku)) produitParRef.set(o.supplier_sku, o.ingredient_id);
  }
  for (const r of refs ?? []) {
    const sku = String(r.sku ?? "").trim();
    if (sku && r.ingredient_id && !produitParRef.has(sku)) produitParRef.set(sku, r.ingredient_id as string);
  }
  return { parProduit, produitParRef };
}

/** Commande du jour ou précommande du mercredi : deux brouillons séparés, jamais mélangés */
export type TypeCommande = "jour" | "precommande";
const typeDe = (v: unknown): TypeCommande => (v === "precommande" ? "precommande" : "jour");

async function sessionEnCours(ficheId: string, etabId: string, type: TypeCommande) {
  const { data } = await supabaseAdmin
    .from("commande_sessions")
    .select("id, status, created_at")
    .eq("supplier_id", ficheId)
    .eq("etablissement_id", etabId)
    .eq("type", type)
    .in("status", ["brouillon", "validee"])
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data as { id: string; status: string; created_at: string } | null;
}

/** Données de l'écran de commande simplifiée pour la fiche fournisseur de l'établissement */
/** Clé de la quantité d'une personne (05/11/2026) : l'employé de la tablette (« e:<id> »), sinon le compte connecté */
export const cleAuteur = (acteur?: Acteur | null) => (acteur?.source === "tablette" && acteur.employeId ? `e:${acteur.employeId}` : "");
type ApportBrut = { user_id: string; auteur?: string | null; auteur_nom?: string | null; quantite: number };
const cleApport = (a: ApportBrut) => (a.auteur ? a.auteur : a.user_id);

export async function ecranCommande(supplierId: string, etabId: string, userId: string, typeDemande: unknown = "jour", acteur?: Acteur | null): Promise<Reponse> {
  const type = typeDe(typeDemande);

  const f = await resoudreFiche(supplierId, etabId);
  if (!f) return rep({ error: "Ce fournisseur n'est pas en commande simplifiée pour cet établissement" }, 404);

  const depuis = new Date(Date.now() - JOURS_HABITUELS * 86400000).toISOString().slice(0, 10);
  const [{ data: articlesData, error: errArt }, { data: rayons }, offres, { data: factures }, session, { data: zonesEtab }] = await Promise.all([
    supabaseAdmin.from("commande_articles")
      .select("ingredient_id, unite_commande, contenu_nb, element, element_qte, element_unite, commande_element_permise, precommande, toujours_affiche, hors_bon, ingredient:ingredients!inner(id, name, is_active, rayon_commande, category, stock_objectif, storage_zone, ingredient_zones(etablissement_id, zone, rang))")
      .eq("supplier_id", f.ficheId),
    supabaseAdmin.from("rayons_commande").select("code, libelle, ordre").order("ordre"),
    chargerOffres(f.aliasIds),
    supabaseAdmin.from("supplier_invoices").select("id, invoice_date")
      .in("supplier_id", f.aliasIds).eq("etablissement_id", etabId).gte("invoice_date", depuis),
    sessionEnCours(f.ficheId, etabId, type),
    // Emplacements de stockage de l'établissement (couleur) ; les emplacements par produit viennent avec la fiche (ingredient_zones)
    supabaseAdmin.from("storage_zones").select("name, couleur, display_order").eq("etablissement_id", etabId),
  ]);
  if (errArt) return rep({ error: errArt.message }, 500);
  const couleurZone = new Map((zonesEtab ?? []).map((z) => [z.name as string, (z.couleur as string | null) ?? null]));
  const ordreZone = new Map((zonesEtab ?? []).map((z) => [z.name as string, Number(z.display_order ?? 99)]));
  /** Zones DE CET ÉTABLISSEMENT : principale, secondaire, puis les emplacements supplémentaires (inventaire), sans doublon */
  const zonesDe = (a: ArticleRow) => {
    const z = zonesPour(a.ingredient.ingredient_zones, etabId);
    const autres = [...z.autres].sort((x, y) => (ordreZone.get(x) ?? 99) - (ordreZone.get(y) ?? 99));
    return [...(z.zone1 ? [z.zone1] : []), ...(z.zone2 ? [z.zone2] : []), ...autres].map((nom) => ({ nom, couleur: couleurZone.get(nom) ?? null }));
  };

  // Fiches désactivées et articles retirés du bon (hors_bon) : jamais proposés
  const actifs = ((articlesData ?? []) as unknown as ArticleRow[]).filter((a) => a.ingredient?.is_active && !a.hors_bon);
  const aPrecommande = actifs.some((a) => a.precommande);
  // Précommande : seulement les produits cochés « précommande » (tous affichés, à 0 au départ)
  const articles = type === "precommande" ? actifs.filter((a) => a.precommande) : actifs;
  const regles = new Map<string, RegleArticle>();
  const sortie = articles.map((a) => {
    const offre = choisirOffre(offres.parProduit.get(a.ingredient_id) ?? [], f.ficheId);
    const prix_uc = prixUniteCommande(a, offre);
    const prix_element = a.commande_element_permise ? prixUniteCommande(a, offre, true) : null;
    regles.set(a.ingredient_id, { prix_uc, contenu_nb: Number(a.contenu_nb), element_permis: a.commande_element_permise, au_poids: a.unite_commande === "kg" || a.unite_commande === "litre" });
    return {
      ingredient_id: a.ingredient_id,
      nom: a.ingredient.name,
      // Sans rayon de commande sur la fiche, le rayon vient de la catégorie (05/12/2026 : les vins Oenoplaisir
      // ajoutés récemment, bien catégorisés dans la base produits, tombaient dans « Autres produits »)
      rayon: a.ingredient.rayon_commande || RAYON_PAR_CATEGORIE[a.ingredient.category as Category] || null,
      precommande: a.precommande,
      // Épinglé dans la liste (02/11/2026) : affiché sans passer par la recherche
      toujours: !!a.toujours_affiche,
      au_poids: a.unite_commande === "kg" || a.unite_commande === "litre",
      unite_commande: a.unite_commande,
      contenu_nb: Number(a.contenu_nb),
      element: a.element,
      element_qte: a.element_qte != null ? Number(a.element_qte) : null,
      element_unite: a.element_unite,
      // Stock idéal (inventaire), compté en éléments (bouteilles…) ; null si vide
      zones: zonesDe(a),
      stock_objectif: a.ingredient.stock_objectif != null && Number(a.ingredient.stock_objectif) > 0 ? Number(a.ingredient.stock_objectif) : null,
      unite_uc: libelleColisage({ ...a, contenu_nb: Number(a.contenu_nb) }),
      unite_element: libelleElement(a),
      prix_uc,
      prix_element,
      ref: offre?.supplier_sku ?? null,
    };
  });

  // Achats des 90 derniers jours : factures (converties par le montant) + commandes envoyées dont la livraison
  // n'est pas couverte par une facture (même produit facturé dans les 14 jours qui suivent la commande).
  const achats: AchatBrut[] = [];
  const dateFacture = new Map((factures ?? []).map((x) => [x.id as string, String(x.invoice_date)]));
  const couvrantes = new Map<string, FactureCouvrante>();
  if (dateFacture.size) {
    // 03/11/2026 : par pages et par paquets d'identifiants (Mael, 90 jours : 1 023 lignes)
    const idsFact = [...dateFacture.keys()], lignesFact: { invoice_id: string; sku: string | null; total_price: number | null }[] = [];
    for (let i = 0; i < idsFact.length; i += 150) {
      const { data } = await toutesLesPages<{ invoice_id: string; sku: string | null; total_price: number | null }>((de, a) => supabaseAdmin.from("supplier_invoice_lines")
        .select("invoice_id, sku, total_price").in("invoice_id", idsFact.slice(i, i + 150)).order("id").range(de, a));
      lignesFact.push(...data);
    }
    for (const l of lignesFact) {
      const ing = l.sku ? offres.produitParRef.get(l.sku) : undefined;
      const date = dateFacture.get(l.invoice_id as string);
      if (!ing || !date) continue;
      achats.push({ ingredient_id: ing, date, montant: Number(l.total_price) });
      const c = couvrantes.get(l.invoice_id as string) ?? { date, ingredientIds: new Set<string>() };
      (c.ingredientIds as Set<string>).add(ing);
      couvrantes.set(l.invoice_id as string, c);
    }
  }
  const { data: envoyees } = await supabaseAdmin.from("commande_sessions").select("id, created_at")
    .eq("supplier_id", f.ficheId).eq("etablissement_id", etabId)
    .in("status", ["validee", "envoyee", "recue"]).gte("created_at", depuis);
  const dateCommande = new Map((envoyees ?? []).map((s) => [s.id as string, String(s.created_at).slice(0, 10)] as const));
  if (dateCommande.size) {
    const libellesParProduit = new Map(sortie.map((s) => [s.ingredient_id, s]));
    const { data: lignesCmd } = await supabaseAdmin.from("commande_lignes")
      .select("session_id, ingredient_id, quantite, unite").in("session_id", [...dateCommande.keys()]);
    const lignesTypees = (lignesCmd ?? []).map((l) => ({ session_id: String(l.session_id), ingredient_id: String(l.ingredient_id), quantite: Number(l.quantite), unite: (l.unite as string | null) ?? null }));
    for (const l of lignesCommandesNonFacturees(lignesTypees, dateCommande, [...couvrantes.values()])) {
      const lib = libellesParProduit.get(l.ingredient_id);
      const mode = lib ? modeDeLigne(l.unite, lib) : "uc";
      achats.push({ ingredient_id: l.ingredient_id, date: l.date, quantite: l.quantite, mode });
    }
  }
  const habituels = calculerHabituels(achats, regles);

  // Dernière commande envoyée à ce fournisseur (réglage « derniere_commande ») : quantité par produit
  const derniere = new Map<string, { quantite: number; mode: "uc" | "element" }>();
  if (f.indication === "derniere_commande") {
    const { data: der } = await supabaseAdmin.from("commande_sessions").select("id")
      .eq("supplier_id", f.ficheId).eq("etablissement_id", etabId).eq("type", "jour")
      .or("email_sent_at.not.is.null,status.in.(envoyee,recue)")
      .order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (der) {
      const libelles = new Map(sortie.map((s) => [s.ingredient_id, s]));
      const { data: ls } = await supabaseAdmin.from("commande_lignes").select("ingredient_id, quantite, unite").eq("session_id", der.id);
      for (const l of ls ?? []) {
        const lib = libelles.get(l.ingredient_id as string);
        if (!lib || !(Number(l.quantite) > 0) || derniere.has(lib.ingredient_id)) continue;
        derniere.set(lib.ingredient_id, { quantite: Number(l.quantite), mode: modeDeLigne(l.unite as string | null, lib) });
      }
    }
  }

  // Brouillon en cours : lignes et détail par personne
  let lignes: { ingredient_id: string; unite: string | null; quantite: number; apports: { user_id: string; nom: string; quantite: number }[] }[] = [];
  if (session) {
    const { data: ls } = await supabaseAdmin.from("commande_lignes")
      .select("id, ingredient_id, unite, quantite, commande_ligne_apports(user_id, auteur, auteur_nom, quantite)")
      .eq("session_id", session.id);
    const userIds = new Set<string>();
    for (const l of ls ?? []) for (const a of (l.commande_ligne_apports ?? []) as { user_id: string }[]) userIds.add(a.user_id);
    const { data: profils } = userIds.size
      ? await supabaseAdmin.from("profiles").select("id, display_name").in("id", [...userIds])
      : { data: [] as { id: string; display_name: string | null }[] };
    const nomDe = new Map((profils ?? []).map((p) => [p.id as string, (p.display_name as string | null) ?? "?"]));
    const libs = new Map(sortie.map((x) => [x.ingredient_id, x]));
    const libelleActuel = (ing: string, unite: string | null) => {
      const lib = libs.get(ing);
      if (!lib || unite === lib.unite_uc || unite === lib.unite_element) return unite;
      return modeDeLigne(unite, lib) === "element" ? lib.unite_element : lib.unite_uc;
    };
    lignes = (ls ?? []).map((l) => ({
      ingredient_id: l.ingredient_id as string,
      unite: libelleActuel(l.ingredient_id as string, l.unite as string | null),
      quantite: Number(l.quantite),
      apports: ((l.commande_ligne_apports ?? []) as ApportBrut[])
        .filter((a) => Number(a.quantite) > 0)
        .map((a) => ({ user_id: cleApport(a), nom: a.auteur_nom ?? nomDe.get(a.user_id) ?? "?", quantite: Number(a.quantite) })),
    }));
  }

  return rep({
    fournisseur: { id: f.ficheId, nom: f.nom },
    type,
    a_precommande: aPrecommande,
    moi: cleAuteur(acteur) || userId,
    rayons: rayons ?? [],
    indication: f.indication,
    articles: sortie.map((s) => ({ ...s, habituel: habituels.get(s.ingredient_id) ?? null, derniere: derniere.get(s.ingredient_id) ?? null })),
    session: session ? { id: session.id, status: session.status } : null,
    lignes,
  });
}

/** Fixe la quantité de l'utilisateur sur un produit du brouillon (0 = retrait) */
/** Épingler ou retirer un produit de la liste de commande (02/11/2026) : responsables seulement */
export async function fixerToujours(body: unknown, etabId: string, userId: string): Promise<Reponse> {
  const b = (body ?? {}) as { supplier_id?: string; ingredient_id?: string; toujours?: boolean };
  if (!b.supplier_id || !b.ingredient_id || typeof b.toujours !== "boolean") return rep({ error: "supplier_id, ingredient_id et toujours requis" }, 400);
  const { data: profil } = await supabaseAdmin.from("profiles").select("role").eq("id", userId).maybeSingle();
  if (!["group_admin", "manager"].includes(String(profil?.role ?? ""))) return rep({ error: "Réservé aux responsables" }, 403);
  const f = await resoudreFiche(b.supplier_id, etabId);
  if (!f) return rep({ error: "Ce fournisseur n'est pas en commande simplifiée pour cet établissement" }, 404);
  const { error } = await supabaseAdmin.from("commande_articles").update({ toujours_affiche: b.toujours, updated_at: new Date().toISOString(), updated_by: userId })
    .eq("supplier_id", f.ficheId).eq("ingredient_id", b.ingredient_id);
  if (error) return rep({ error: error.message }, 500);
  return rep({ ok: true, toujours: b.toujours });
}

export async function fixerApport(body: unknown, etabId: string, userId: string, acteur?: Acteur | null): Promise<Reponse> {
  const auteur = cleAuteur(acteur);
  const { supplier_id, ingredient_id, mode } = body as { supplier_id?: string; ingredient_id?: string; mode?: string };
  const type = typeDe((body as { type?: unknown }).type);
  const quantiteBrute = Number((body as { quantite?: unknown }).quantite);
  if (!supplier_id || !ingredient_id || (mode !== "uc" && mode !== "element") || !Number.isFinite(quantiteBrute) || quantiteBrute < 0) {
    return rep({ error: "Paramètres invalides" }, 400);
  }

  const f = await resoudreFiche(supplier_id, etabId);
  if (!f) return rep({ error: "Ce fournisseur n'est pas en commande simplifiée pour cet établissement" }, 404);

  // Lectures indépendantes en parallèle (chaque aller-retour vers la base compte, vécu 28/09 : latence des + / −)
  const [{ data: artData }, sessionTrouvee, { data: offresProduit }] = await Promise.all([
    supabaseAdmin.from("commande_articles")
      .select("ingredient_id, unite_commande, contenu_nb, element, element_qte, element_unite, commande_element_permise, precommande, hors_bon, ingredient:ingredients!inner(id, name, is_active, rayon_commande)")
      .eq("supplier_id", f.ficheId).eq("ingredient_id", ingredient_id).maybeSingle(),
    sessionEnCours(f.ficheId, etabId, type),
    supabaseAdmin.from("supplier_offers")
      .select("ingredient_id, supplier_id, unit, unit_price, pack_price, pack_count, supplier_sku, valid_from, created_at")
      .eq("is_active", true).eq("ingredient_id", ingredient_id).in("supplier_id", f.aliasIds),
  ]);
  const article = artData as unknown as ArticleRow | null;
  if (!article || !article.ingredient?.is_active || article.hors_bon) return rep({ error: "Produit introuvable chez ce fournisseur" }, 404);
  if (mode === "element" && !article.commande_element_permise) return rep({ error: "Ce produit se commande uniquement par " + libelleColisage(article) }, 400);
  if (type === "precommande" && !article.precommande) return rep({ error: "Ce produit ne fait pas partie de la précommande du mercredi" }, 400);

  const auPoids = article.unite_commande === "kg" || article.unite_commande === "litre";
  const quantite = mode === "uc" && auPoids ? Math.round(quantiteBrute * 2) / 2 : Math.round(quantiteBrute);
  const unite = mode === "element" ? libelleElement(article)! : libelleColisage({ ...article, contenu_nb: Number(article.contenu_nb) });

  // Brouillon de l'établissement (créé à la première saisie)
  let session = sessionTrouvee;
  if (session && session.status !== "brouillon") {
    return rep({ error: "Commande validée : repasse-la en brouillon pour la modifier" }, 409);
  }
  if (!session) {
    if (quantite === 0) return rep({ ok: true, session_id: null, ligne: null, total_ht: 0 });
    const { data: cree, error } = await supabaseAdmin.from("commande_sessions")
      .insert({ supplier_id: f.ficheId, etablissement_id: etabId, status: "brouillon", created_by: userId, created_by_nom: acteur?.nom ?? null, type })
      .select("id, status, created_at").single();
    if (error) return rep({ error: error.message }, 500);
    session = cree as { id: string; status: string; created_at: string };
  }

  const offre = choisirOffre((offresProduit ?? []) as OffreRow[], f.ficheId);
  const prix = prixUniteCommande(article, offre, mode === "element");

  const { data: existante } = await supabaseAdmin.from("commande_lignes").select("id")
    .eq("session_id", session.id).eq("ingredient_id", ingredient_id).eq("unite", unite)
    .order("created_at", { ascending: true }).limit(1).maybeSingle();
  let ligneId = existante?.id as string | undefined;
  if (!ligneId) {
    if (quantite === 0) return rep({ ok: true, session_id: session.id, ligne: null, total_ht: null });
    const { data: nouvelle, error } = await supabaseAdmin.from("commande_lignes")
      .insert({ session_id: session.id, ingredient_id, quantite: 0, unite, prix_unitaire_ht: prix, total_ligne_ht: 0 })
      .select("id").single();
    if (error) return rep({ error: error.message }, 500);
    ligneId = nouvelle.id as string;
  } else {
    await supabaseAdmin.from("commande_lignes").update({ prix_unitaire_ht: prix }).eq("id", ligneId);
  }

  // Correction par un responsable (26/11/2026) : « − » quand il n'a pas de part lui-même, la quantité saisie
  // par l'équipe baisse, en commençant par l'apport le plus récent
  const retirer = Number((body as { retirer?: unknown }).retirer);
  if (Number.isFinite(retirer) && retirer > 0) {
    const { data: prof } = await supabaseAdmin.from("profiles").select("role").eq("id", userId).maybeSingle();
    if (prof?.role !== "group_admin" && prof?.role !== "manager") return rep({ error: "Seul un responsable peut baisser la quantité d'un autre" }, 403);
    const { data: apportsLigne } = await supabaseAdmin.from("commande_ligne_apports").select("id, quantite, updated_at").eq("ligne_id", ligneId).order("updated_at", { ascending: false });
    let reste = retirer;
    for (const ap of (apportsLigne ?? []) as { id: string; quantite: number }[]) {
      if (reste <= 0) break;
      const q = Number(ap.quantite) || 0;
      if (q <= reste) { await supabaseAdmin.from("commande_ligne_apports").delete().eq("id", ap.id); reste = Math.round((reste - q) * 100) / 100; }
      else { await supabaseAdmin.from("commande_ligne_apports").update({ quantite: Math.round((q - reste) * 100) / 100, updated_at: new Date().toISOString() }).eq("id", ap.id); reste = 0; }
    }
    const { count } = await supabaseAdmin.from("commande_ligne_apports").select("id", { count: "exact", head: true }).eq("ligne_id", ligneId);
    if (!count) await supabaseAdmin.from("commande_lignes").delete().eq("id", ligneId);
  } else
  // Quantité de CETTE personne ; le total de la ligne est recalculé par la base
  if (quantite > 0) {
    const { error } = await supabaseAdmin.from("commande_ligne_apports")
      .upsert({ ligne_id: ligneId, user_id: userId, auteur, auteur_nom: acteur?.nom ?? null, employe_id: acteur?.employeId ?? null, quantite, updated_at: new Date().toISOString() }, { onConflict: "ligne_id,user_id,auteur" });
    if (error) return rep({ error: error.message }, 500);
  } else {
    await supabaseAdmin.from("commande_ligne_apports").delete().eq("ligne_id", ligneId).eq("user_id", userId).eq("auteur", auteur);
    const { count } = await supabaseAdmin.from("commande_ligne_apports").select("id", { count: "exact", head: true }).eq("ligne_id", ligneId);
    if (!count) await supabaseAdmin.from("commande_lignes").delete().eq("id", ligneId);
  }

  // Réponse : la ligne à jour (détail par personne) et le total, pour ne rien recharger côté écran
  const [{ data: totaux }, { data: ligneMaj }] = await Promise.all([
    supabaseAdmin.from("commande_lignes").select("total_ligne_ht").eq("session_id", session.id),
    supabaseAdmin.from("commande_lignes").select("ingredient_id, unite, quantite, commande_ligne_apports(user_id, auteur, auteur_nom, quantite)").eq("id", ligneId).maybeSingle(),
  ]);
  const total = Math.round((totaux ?? []).reduce((s, l) => s + (Number(l.total_ligne_ht) || 0), 0) * 100) / 100;
  const apports = ((ligneMaj?.commande_ligne_apports ?? []) as ApportBrut[]).filter((a) => Number(a.quantite) > 0);
  const [, { data: profils }] = await Promise.all([
    supabaseAdmin.from("commande_sessions").update({ total_ht: total, updated_at: new Date().toISOString(), modifie_par_nom: acteur?.nom ?? null }).eq("id", session.id),
    apports.length
      ? supabaseAdmin.from("profiles").select("id, display_name").in("id", apports.map((a) => a.user_id))
      : Promise.resolve({ data: [] as { id: string; display_name: string | null }[] }),
  ]);
  const nomDe = new Map((profils ?? []).map((x) => [x.id as string, (x.display_name as string | null) ?? "?"]));
  const ligne = ligneMaj && Number(ligneMaj.quantite) > 0 ? {
    ingredient_id: ligneMaj.ingredient_id as string,
    unite: ligneMaj.unite as string | null,
    quantite: Number(ligneMaj.quantite),
    apports: apports.map((a) => ({ user_id: cleApport(a), nom: a.auteur_nom ?? nomDe.get(a.user_id) ?? "?", quantite: Number(a.quantite) })),
  } : null;

  return rep({ ok: true, session_id: session.id, ligne, unite, total_ht: total });
}
