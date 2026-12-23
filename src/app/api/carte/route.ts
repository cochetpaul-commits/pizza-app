import { NextRequest, NextResponse } from "next/server";
import { EtabError, getEtablissement } from "@/lib/getEtablissement";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { calculerAllergenes, indexerSorties, lireAllergenesProduit, type ContexteAllergenes } from "@/lib/fiche/allergenesFiche";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Carte (09/10/2026) : les touches de caisse Popina, chacune avec son prix de vente (Popina),
 * sa TVA, son coût matière (fiche technique par part, ou prix d'achat du produit relié, avec la
 * dose éventuelle), son food cost et ce qu'il faut pour le volet de lecture (description, résumé
 * salle, allergènes calculés, lignes de recette). Les règles de coût sont celles de
 * Pilotage › Produits (/api/ventes/marges) pour que les deux pages racontent la même chose.
 */

export type LigneRecette = {
  ingredient_id: string | null; nom: string; qty: number | null; unit: string | null; preparation: boolean;
  /** Produit acheté sans prix d'achat connu (ni offre active, ni prix sur la fiche produit) : la fiche ne peut pas être chiffrée */
  sans_prix?: boolean;
};

export type ArticleCarte = {
  id: string;
  popina_id: string;
  nom: string;
  categorie: string;
  sous_categorie: string | null;
  prix_ttc: number;
  tva: number;
  prix_ht: number;
  /** Lien Popina : fiche technique, produit du catalogue, ou rien */
  lien: "fiche" | "produit" | null;
  lien_type: string | null;
  /** Lien vers une fiche ou un produit qui n'existe plus */
  lien_orphelin: boolean;
  fiche: {
    id: string;
    nom: string;
    categorie: string;
    fiche_type: string | null;
    statut: string | null;
    nb_parts: number;
    description: string | null;
    resume_salle: string | null;
    photo_url: string | null;
    allergenes: string[];
    /** Faux tant qu'un produit de la fiche n'a pas ses allergènes renseignés : ne jamais afficher « aucun » */
    allergenes_complets: boolean;
    allergenes_a_verifier: string[];
    lignes: LigneRecette[];
    total_cost: number | null;
    pivot_ingredient_id: string | null;
    etapes: string[];
    paton_g: number | null;
  } | null;
  produit: { id: string; nom: string; dose: string | null; allergenes: string[]; allergenes_complets: boolean } | null;
  /** Coût matière d'une vente (une part, une pizza, une dose) */
  cout: number | null;
  cout_source: "fiche" | "produit" | null;
  cout_detail: string | null;
  food_cost: number | null;
  marge_ht: number | null;
  ventes_30j: { qty: number; ca_ttc: number } | null;
};

/** Une fiche technique de la maison (vue Fiches / Préparations de la Carte), avec ou sans touche Popina */
export type FicheCarte = {
  id: string;
  nom: string;
  categorie: string;
  sous_categorie: string | null;
  fiche_type: string | null;
  statut: string | null;
  nb_parts: number;
  description: string | null;
  resume_salle: string | null;
  photo_url: string | null;
  allergenes: string[];
  lignes: LigneRecette[];
  total_cost: number | null;
  /** Coût d'une vente (une pizza, une part, une portion) */
  cout: number | null;
  /** Prix de vente TTC : touche Popina reliée, sinon prix de la fiche */
  prix_ttc: number | null;
  prix_source: "popina" | "fiche" | null;
  prix_ht: number | null;
  food_cost: number | null;
  popina_nom: string | null;
  in_catalogue: boolean;
  /** Préparation : poids produit (g) si connu */
  poids_g: number | null;
  /** Coût au kilo (poids cuit s'il est saisi, sinon cru), enregistré par la fiche ou le recalcul */
  cout_kg: number | null;
  /** Prix de vente TTC au kilo saisi dans la fiche (traiteur) et sa TVA en pourcent */
  prix_kg_ttc: number | null;
  tva_kg: number;
  /** Produire depuis la Carte (05/11/2026) : ingrédient phare, étapes, poids du pâton */
  pivot_ingredient_id: string | null;
  etapes: string[];
  paton_g: number | null;
  /** Carte de la salle (13/12/2026) : chaque ligne et, pour une préparation maison, tout ce qu'elle contient (sous-recettes suivies) */
  composition: { nom: string; contenu?: string[] }[];
  /** Allergènes devinés d'après le nom des ingrédients mais pas déclarés sur le produit : à vérifier */
  allergenes_a_verifier: string[];
  /** Faux tant qu'un produit de la fiche (sous-préparations comprises) n'a pas ses allergènes renseignés : ne jamais afficher « aucun » */
  allergenes_complets: boolean;
  /** Produits sans allergènes renseignés et préparations sans ligne, à compléter */
  allergenes_manquants: string[];
  /** Date de création (pastille « Nouveau » dans la Carte) */
  cree_le: string | null;
};
export type CategorieFiche = { slug: string; nom: string; couleur: string; ordre: number; famille: string };
export type VinCarte = { id: string; nom: string; domaine: string | null; couleur: string | null; prix: number | null };
export type EmpatementCarte = { id: string; nom: string; patons: number | null; poids: number | null };

export type ReponseCarte = {
  articles: ArticleCarte[];
  fiches: FicheCarte[];
  categories: CategorieFiche[];
  vins: VinCarte[];
  empatements: EmpatementCarte[];
  periode_ventes: { from: string; to: string };
};

function normaliser(nom: string): string {
  return nom.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]/g, " ").replace(/\s+/g, " ").trim();
}


const arrondi = (n: number) => Math.round(n * 100) / 100;

// Mémoire d'une minute par établissement (instance serveur) : la Carte rouverte dans la foulée
// ne recalcule pas tout. `?fresh=1` (après une modification) force le recalcul.
const CACHE_MS = 60 * 1000;
const memoire = new Map<string, { quand: number; reponse: ReponseCarte }>();

export async function GET(req: NextRequest) {
  const chrono: Record<string, number> = {};
  let t = Date.now();
  const top = (nom: string) => { const n = Date.now(); chrono[nom] = n - t; t = n; };
  let etabId: string;
  try {
    ({ etabId } = await getEtablissement(req));
  } catch (e) {
    if (e instanceof EtabError) return NextResponse.json({ error: e.message }, { status: e.status });
    return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  }
  top("auth");
  const fresh = req.nextUrl.searchParams.get("fresh") === "1";
  const enMemoire = memoire.get(etabId);
  if (!fresh && enMemoire && Date.now() - enMemoire.quand < CACHE_MS) {
    return NextResponse.json(enMemoire.reponse, { headers: { "Server-Timing": `auth;dur=${chrono.auth}, cache;desc=hit` } });
  }

  const aujourdhui = new Date();
  const depuis = new Date(aujourdhui); depuis.setDate(depuis.getDate() - 30);
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const periode = { from: iso(depuis), to: iso(aujourdhui) };

  // Un seul aller-retour pour tout ce qui est petit : touches, ventes, fiches (toutes), lignes (toutes), doses.
  // Les deux serveurs sont dans la même région, mais chaque étape enchaînée coûte un aller-retour.
  const [{ data: touches, error: errTouches }, ventesRes, { data: toutesFiches }, { data: toutesLignes }, { data: doses }, { data: etabRow }, { data: categoriesRows }, { data: vinsRows }, { data: empRows }] = await Promise.all([
    supabaseAdmin
      .from("popina_products")
      .select("id, popina_id, name, category, sub_category, price_ttc, tva_rate, kitchen_recipe_id, ingredient_id, linked_type")
      .eq("active", true)
      .order("category")
      .order("name"),
    supabaseAdmin.rpc("ventes_par_produit", { p_etab: etabId, p_from: periode.from, p_to: periode.to }),
    supabaseAdmin
      .from("kitchen_recipes")
      .select("id, name, category, sous_categorie, fiche_type, statut, nb_parts, portions_count, total_cost, cost_per_portion, cost_per_kg, sell_price_per_kg, vat_rate_kg, description_courte, resume_salle, photo_url, output_ingredient_id, sell_price, vat_rate, in_catalogue, establishments, is_active, yield_grams, procedure, pivot_ingredient_id, ball_weight_g, created_at"),
    // Par pages : au-delà de 1 000 lignes, une lecture simple en perdrait sans le dire (940 lignes au 24/12/2026)
    (async () => {
      const tout: { recipe_id: string; ingredient_id: string | null; qty: number | null; unit: string | null; sort_order: number | null }[] = [];
      for (let de = 0; de < 20000; de += 1000) {
        const { data, error } = await supabaseAdmin.from("kitchen_recipe_lines").select("recipe_id, ingredient_id, qty, unit, sort_order").order("sort_order").order("id").range(de, de + 999);
        if (error) return { data: null, error };
        tout.push(...(data ?? []));
        if (!data || data.length < 1000) break;
      }
      return { data: tout, error: null };
    })(),
    supabaseAdmin.from("popina_dose_map").select("popina_product_id, ingredient_id, dose, dose_unit"),
    supabaseAdmin.from("etablissements").select("slug").eq("id", etabId).maybeSingle(),
    supabaseAdmin.from("categories").select("slug, nom, couleur, famille_id, sort_order").order("sort_order").order("nom"),
    supabaseAdmin.from("wines").select("id, name, domaine, color, sell_price, establishments").order("name"),
    supabaseAdmin.from("recipes").select("id, name, balls_count, ball_weight").order("name"),
  ]);
  const slugEtab = (etabRow?.slug as string | undefined) ?? "";
  const pourCetEtab = (liste: unknown) => !Array.isArray(liste) || liste.length === 0 || liste.includes(slugEtab);
  if (errTouches) return NextResponse.json({ error: errTouches.message }, { status: 500 });
  top("etape1");

  const ventes = new Map<string, { qty: number; ca_ttc: number }>();
  for (const v of (ventesRes.data ?? []) as { description: string; qty: number; ca_ttc: number }[]) {
    if (!v.description) continue;
    const cle = normaliser(v.description);
    const avant = ventes.get(cle) ?? { qty: 0, ca_ttc: 0 };
    ventes.set(cle, { qty: avant.qty + (Number(v.qty) || 0), ca_ttc: avant.ca_ttc + (Number(v.ca_ttc) || 0) });
  }

  const ficheIds = [...new Set((touches ?? []).map((t) => t.kitchen_recipe_id).filter((x): x is string => !!x))];
  const produitIds = [...new Set((touches ?? []).map((t) => t.ingredient_id).filter((x): x is string => !!x))];

  type Fiche = NonNullable<typeof toutesFiches>[number];
  type Ligne = NonNullable<typeof toutesLignes>[number];
  const ficheIdsSet = new Set(ficheIds);
  const fiches = (toutesFiches ?? []).filter((f) => ficheIdsSet.has(f.id));
  const ficheParId = new Map<string, Fiche>(fiches.map((f) => [f.id, f]));
  // Toutes les lignes, par fiche : les préparations utilisées comme ingrédient y sont déjà (allergènes)
  const lignesParFiche = new Map<string, Ligne[]>();
  for (const l of toutesLignes ?? []) {
    const arr = lignesParFiche.get(l.recipe_id) ?? [];
    arr.push(l);
    lignesParFiche.set(l.recipe_id, arr);
  }
  const doseParTouche = new Map((doses ?? []).map((d) => [d.popina_product_id, d]));

  // Ingrédients : ceux des lignes (nom, allergènes) et ceux reliés directement (prix)
  const fichesEtab = (toutesFiches ?? []).filter((f) => f.is_active !== false && pourCetEtab(f.establishments));
  const idsFichesEtab = new Set(fichesEtab.map((f) => f.id));
  const ingredientIds = [...new Set([...produitIds, ...(toutesLignes ?? []).filter((l) => idsFichesEtab.has(l.recipe_id) || ficheIdsSet.has(l.recipe_id)).map((l) => l.ingredient_id).filter((x): x is string => !!x)])];
  // Préparations maison utilisées comme ingrédient : leurs lignes sont déjà chargées, on ajoute leurs ingrédients
  const ficheParSortie = new Map<string, string>((toutesFiches ?? []).filter((s) => s.output_ingredient_id).map((s) => [s.output_ingredient_id as string, s.id]));
  const idsAvecSous = new Set(ingredientIds);
  const pile = ingredientIds.filter((id) => ficheParSortie.has(id));
  while (pile.length) {
    // Toutes les fiches qui produisent cet ingrédient (deux fiches peuvent partager la même sortie)
    const idSortie = pile.pop() as string;
    const lignesSous = (toutesFiches ?? []).filter((s) => s.output_ingredient_id === idSortie && s.is_active !== false).flatMap((s) => lignesParFiche.get(s.id) ?? []);
    for (const l of lignesSous) {
      if (l.ingredient_id && !idsAvecSous.has(l.ingredient_id)) { idsAvecSous.add(l.ingredient_id); if (ficheParSortie.has(l.ingredient_id)) pile.push(l.ingredient_id); }
    }
  }
  const [{ data: ingredients }, { data: offres }, { data: offresLignes }] = await Promise.all([
    idsAvecSous.size
      ? supabaseAdmin.from("ingredients").select("id, name, allergens, cost_per_unit, cost_per_kg, piece_volume_ml, source_prep_recipe_id").in("id", [...idsAvecSous])
      : Promise.resolve({ data: [] as never[] }),
    produitIds.length
      ? supabaseAdmin.from("supplier_offers").select("ingredient_id, unit_price, pack_price, pack_count, pack_each_qty").eq("is_active", true).in("ingredient_id", produitIds)
      : Promise.resolve({ data: [] as never[] }),
    // Quels ingrédients des fiches ont une offre active avec un prix (09/12/2026) : les autres sont signalés « sans prix »
    idsAvecSous.size
      ? supabaseAdmin.from("supplier_offers").select("ingredient_id").eq("is_active", true).or("unit_price.gt.0,pack_price.gt.0").in("ingredient_id", [...idsAvecSous])
      : Promise.resolve({ data: [] as never[] }),
  ]);
  const avecOffre = new Set<string>((offresLignes ?? []).map((o) => o.ingredient_id as string));
  top("etape2");
  type Ingredient = NonNullable<typeof ingredients>[number];
  const ingParId = new Map<string, Ingredient>((ingredients ?? []).map((i) => [i.id, i]));
  const prixOffre = new Map<string, number>();
  for (const o of offres ?? []) {
    if (prixOffre.has(o.ingredient_id)) continue;
    if (o.unit_price && o.unit_price > 0) { prixOffre.set(o.ingredient_id, Number(o.unit_price)); continue; }
    if (o.pack_price && o.pack_count) {
      const u = Number(o.pack_price) / (Number(o.pack_count) * (Number(o.pack_each_qty) || 1));
      if (u > 0) prixOffre.set(o.ingredient_id, u);
    }
  }

  // Allergènes : une seule règle, partagée avec le formulaire (src/lib/fiche/allergenesFiche.ts)
  const ctxAllergenes: ContexteAllergenes = {
    lignesParFiche: new Map([...lignesParFiche].map(([id, l]) => [id, l.map((x) => x.ingredient_id)])),
    fichesParSortie: indexerSorties(toutesFiches ?? []),
    produits: new Map((ingredients ?? []).map((i) => [i.id, { id: i.id, name: i.name, allergens: i.allergens }])),
  };
  const allergenesDe = (f: { id: string; category: string }) => calculerAllergenes(ctxAllergenes.lignesParFiche.get(f.id) ?? [], ctxAllergenes, { pizza: f.category === "pizza" });

  /** Tout ce que contient une préparation maison, sous-recettes suivies : les noms des produits achetés */
  function feuilles(ficheId: string, vus = new Set<string>()): string[] {
    const out: string[] = [];
    for (const l of lignesParFiche.get(ficheId) ?? []) {
      if (!l.ingredient_id || vus.has(l.ingredient_id)) continue;
      vus.add(l.ingredient_id);
      const sous = ctxAllergenes.fichesParSortie.get(l.ingredient_id) ?? [];
      if (sous.length) for (const f of sous) out.push(...feuilles(f, vus));
      else { const nom = ingParId.get(l.ingredient_id)?.name; if (nom) out.push(nom); }
    }
    return out;
  }

  type FicheBrute = Fiche;
  const coutFiche = (f: FicheBrute): { cout: number | null; detail: string; parts: number } => {
    const estPizza = f.category === "pizza";
    const parts = Number(f.nb_parts) || Number(f.portions_count) || 1;
    const brut = estPizza
      ? (f.total_cost != null ? Number(f.total_cost) : null)
      : (f.cost_per_portion != null ? Number(f.cost_per_portion) : f.total_cost != null ? Number(f.total_cost) : f.cost_per_kg != null ? Number(f.cost_per_kg) : null);
    if (brut != null && brut > 0) {
      return { cout: arrondi(brut), parts, detail: estPizza ? "la pizza" : parts > 1 ? `la part (${parts} parts, ${arrondi(Number(f.total_cost) || 0).toFixed(2).replace(".", ",")} € la recette)` : "la portion" };
    }
    return { cout: null, parts, detail: "fiche sans coût (ingrédients sans prix ?)" };
  };
  const contenuFiche = (f: FicheBrute, parts: number): NonNullable<ArticleCarte["fiche"]> => ({
    id: f.id, nom: f.name, categorie: f.category, fiche_type: f.fiche_type ?? null, statut: f.statut ?? null, nb_parts: parts,
    description: f.description_courte ?? null, resume_salle: f.resume_salle ?? null, photo_url: f.photo_url ?? null,
    // La pâte n'est pas une ligne de la fiche d'une pizza : le gluten s'ajoute d'office (12/11/2026)
    allergenes: allergenesDe(f).declares, allergenes_complets: allergenesDe(f).complet, allergenes_a_verifier: allergenesDe(f).aVerifier,
    lignes: (lignesParFiche.get(f.id) ?? []).map((l) => {
      const ing = l.ingredient_id ? ingParId.get(l.ingredient_id) : undefined;
      const preparation = !!(l.ingredient_id && ficheParSortie.has(l.ingredient_id));
      const sansPrix = !!ing && !preparation && !ing.source_prep_recipe_id && !(Number(ing.cost_per_unit) > 0) && !(Number(ing.cost_per_kg) > 0) && !avecOffre.has(ing.id);
      return { ingredient_id: (l.ingredient_id as string | null) ?? null, nom: ing?.name ?? "?", qty: l.qty != null ? Number(l.qty) : null, unit: l.unit ?? null, preparation, ...(sansPrix ? { sans_prix: true } : {}) };
    }),
    total_cost: f.total_cost != null ? arrondi(Number(f.total_cost)) : null,
    pivot_ingredient_id: (f.pivot_ingredient_id as string | null) ?? null,
    // Étapes en JSON (éditeur) ou en texte simple, une par ligne (24/11/2026)
    etapes: (() => { try { const p = typeof f.procedure === "string" ? JSON.parse(f.procedure) : f.procedure; if (Array.isArray(p)) return p.map(String); } catch { /* texte simple */ } return typeof f.procedure === "string" ? f.procedure.split(/\r?\n/).map((x: string) => x.trim()).filter(Boolean) : []; })(),
    paton_g: f.ball_weight_g != null ? Number(f.ball_weight_g) : null,
  });

  const articles: ArticleCarte[] = (touches ?? []).map((t) => {
    const prixTtc = Number(t.price_ttc) || 0;
    const tva = Number(t.tva_rate) || 0;
    // tva_rate stockée en pourcent (10) ou en taux (0.10) selon la synchro : on accepte les deux
    const taux = tva > 1 ? tva / 100 : tva;
    const prixHt = arrondi(prixTtc / (1 + taux));

    let fiche: ArticleCarte["fiche"] = null;
    let produit: ArticleCarte["produit"] = null;
    let lien: ArticleCarte["lien"] = null;
    let orphelin = false;
    let cout: number | null = null;
    let coutSource: ArticleCarte["cout_source"] = null;
    let coutDetail: string | null = null;

    if (t.kitchen_recipe_id) {
      const f = ficheParId.get(t.kitchen_recipe_id);
      if (!f) orphelin = true;
      else {
        lien = "fiche";
        const c = coutFiche(f);
        cout = c.cout;
        if (c.cout != null) coutSource = "fiche";
        coutDetail = c.detail;
        fiche = contenuFiche(f, c.parts);
      }
    } else if (t.ingredient_id) {
      const ing = ingParId.get(t.ingredient_id);
      if (!ing) orphelin = true;
      else {
        lien = "produit";
        let unitaire = Number(ing.cost_per_unit) || Number(ing.cost_per_kg) || prixOffre.get(ing.id) || 0;
        const dose = doseParTouche.get(t.id);
        let doseTexte: string | null = null;
        if (dose) {
          const volume = Number(ing.piece_volume_ml) || 0;
          if (dose.dose_unit === "cl" && volume > 0) {
            unitaire = (Number(dose.dose) * 10 / volume) * unitaire;
            doseTexte = `${Number(dose.dose)} cl sur ${volume} ml`;
          } else {
            unitaire = Number(dose.dose) * unitaire;
            doseTexte = `${Number(dose.dose)} ${dose.dose_unit ?? ""}`.trim();
          }
        }
        if (unitaire > 0) {
          cout = arrondi(unitaire);
          coutSource = "produit";
          coutDetail = dose ? `prix d'achat, dose ${doseTexte}` : "prix d'achat (l'unité)";
        } else {
          coutDetail = "produit sans prix d'achat";
        }
        produit = { id: ing.id, nom: ing.name, dose: doseTexte, allergenes: lireAllergenesProduit(ing.allergens) ?? [], allergenes_complets: lireAllergenesProduit(ing.allergens) !== null };
      }
    }

    const foodCost = cout != null && prixHt > 0 ? Math.round((cout / prixHt) * 1000) / 10 : null;
    const margeHt = cout != null && prixHt > 0 ? arrondi(prixHt - cout) : null;
    const v = ventes.get(normaliser(t.name));

    return {
      id: t.id, popina_id: t.popina_id, nom: t.name, categorie: t.category ?? "AUTRE", sous_categorie: t.sub_category ?? null,
      prix_ttc: prixTtc, tva: taux, prix_ht: prixHt,
      lien, lien_type: t.linked_type ?? null, lien_orphelin: orphelin,
      fiche, produit, cout, cout_source: coutSource, cout_detail: coutDetail, food_cost: foodCost, marge_ht: margeHt,
      ventes_30j: v ? { qty: v.qty, ca_ttc: arrondi(v.ca_ttc) } : null,
    };
  });

  // Fiches de la maison : prix de la touche Popina reliée, sinon prix de la fiche (HT + TVA)
  const toucheParFiche = new Map<string, { nom: string; prix_ttc: number; taux: number }>();
  for (const t of touches ?? []) {
    if (!t.kitchen_recipe_id || toucheParFiche.has(t.kitchen_recipe_id)) continue;
    const tva = Number(t.tva_rate) || 0;
    toucheParFiche.set(t.kitchen_recipe_id, { nom: t.name, prix_ttc: Number(t.price_ttc) || 0, taux: tva > 1 ? tva / 100 : tva });
  }
  const fichesCarte: FicheCarte[] = fichesEtab.map((f) => {
    const c = coutFiche(f);
    const touche = toucheParFiche.get(f.id);
    let prixTtc: number | null = null, prixHt: number | null = null, source: FicheCarte["prix_source"] = null;
    if (touche && touche.prix_ttc > 0) { prixTtc = touche.prix_ttc; prixHt = arrondi(touche.prix_ttc / (1 + touche.taux)); source = "popina"; }
    else if (f.sell_price != null && Number(f.sell_price) > 0) {
      const taux = Number(f.vat_rate) || 0.1;
      prixHt = arrondi(Number(f.sell_price)); prixTtc = arrondi(prixHt * (1 + (taux > 1 ? taux / 100 : taux))); source = "fiche";
    }
    const contenu = contenuFiche(f, c.parts);
    return {
      ...contenu,
      sous_categorie: f.sous_categorie ?? null,
      cout: c.cout,
      prix_ttc: prixTtc, prix_ht: prixHt, prix_source: source,
      food_cost: c.cout != null && prixHt != null && prixHt > 0 ? arrondi((c.cout / prixHt) * 100) : null,
      popina_nom: touche?.nom ?? null,
      in_catalogue: f.in_catalogue !== false,
      poids_g: f.yield_grams != null ? Number(f.yield_grams) : null,
      cout_kg: f.cost_per_kg != null && Number(f.cost_per_kg) > 0 ? arrondi(Number(f.cost_per_kg)) : null,
      prix_kg_ttc: f.sell_price_per_kg != null && Number(f.sell_price_per_kg) > 0 ? arrondi(Number(f.sell_price_per_kg)) : null,
      tva_kg: f.vat_rate_kg != null ? Number(f.vat_rate_kg) * 100 : 5.5,
      ...(() => {
        const composition = contenu.lignes.map((l) => {
          const sous = l.ingredient_id ? ctxAllergenes.fichesParSortie.get(l.ingredient_id) ?? [] : [];
          const vus = new Set([l.ingredient_id as string]);
          return sous.length ? { nom: l.nom, contenu: [...new Set(sous.flatMap((f) => feuilles(f, vus)))] } : { nom: l.nom };
        });
        const al = allergenesDe(f);
        return { composition, allergenes_a_verifier: al.aVerifier, allergenes_complets: al.complet, allergenes_manquants: [...al.sansInfo, ...al.preparationsVides.map((n) => `${n} (préparation sans ingrédient)`)], cree_le: (f.created_at as string | null) ?? null };
      })(),
    };
  });
  const categories: CategorieFiche[] = (categoriesRows ?? []).map((c) => ({ slug: c.slug, nom: c.nom, couleur: c.couleur ?? "#939597", ordre: Number(c.sort_order) || 0, famille: c.famille_id ?? "autre" }));
  const vins: VinCarte[] = (vinsRows ?? []).filter((w) => pourCetEtab(w.establishments)).map((w) => ({ id: w.id, nom: w.name, domaine: w.domaine ?? null, couleur: w.color ?? null, prix: w.sell_price != null ? Number(w.sell_price) : null }));
  const empatements: EmpatementCarte[] = (empRows ?? []).map((e) => ({ id: e.id, nom: e.name, patons: e.balls_count != null ? Number(e.balls_count) : null, poids: e.ball_weight != null ? Number(e.ball_weight) : null }));

  const reponse: ReponseCarte = { articles, fiches: fichesCarte, categories, vins, empatements, periode_ventes: periode };
  top("calcul");
  memoire.set(etabId, { quand: Date.now(), reponse });
  console.log("[carte] durées ms", chrono, "articles", articles.length);
  return NextResponse.json(reponse, { headers: { "Server-Timing": Object.entries(chrono).map(([k, v]) => `${k};dur=${v}`).join(", ") } });
}
