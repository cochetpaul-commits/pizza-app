import type { ModeVente } from "@/lib/fiche/modeVente";
// ── Types & constantes pour le wizard fiche technique ──

export type FicheStatut = "brouillon" | "validee" | "publiee";
export type FamilleId = "pizza" | "cuisine" | "cocktail" | "soft" | "vin" | "autre";
export type Zone = "avant_four" | "apres_four";

export type PrixLigne = {
  mode: "portion" | "kg" | "piece" | "litre" | "custom";
  label: string;
  prix_ht: number;
  tva: number; // ex: 10, 5.5, 20
  coeff: number;
};

export type Famille = {
  id: FamilleId;
  label: string;
  objectif_fc: number;
  tva_defaut: number;
  portions_label: string;
  portions_label_pluriel: string;
};

export type Categorie = {
  id: string;
  nom: string;
  slug: string;
  couleur: string;
  famille_id: FamilleId;
  sous_categories: string[];
};

export type IngredientRef = {
  id: string;
  nom_court: string;
  nom_produit: string;
  prix_base: number;
  unite_base: "g" | "cl" | "pc";
  allergenes: string[];
  /** Prix par unité complets (€/g, €/ml, €/pièce) — pour convertir g ⇄ cl sans perdre d'info */
  cpu?: { g?: number; ml?: number; pcs?: number };
  /** "recette_maison" = fiche de la maison utilisable comme ingrédient */
  source?: string | null;
  /** TVA à l'achat du produit (%) ; null : inconnue (préparation maison, produit sans facture) */
  tva_achat?: number | null;
};

export type LigneIngredient = {
  key: string; // temp ID for React keys
  ingredient_id: string | null;
  ingredient?: IngredientRef | null;
  quantite: number;
  unite: string;
  zone: Zone;
};

export type FicheState = {
  id: string | null;
  nom: string;
  categorie_slug: string;
  sous_categorie: string;
  statut: FicheStatut;
  // Pizza
  paton_poids: number;
  empatement: string;
  // Ingrédients
  lignes: LigneIngredient[];
  /** Ingrédient phare (étoile, 05/11/2026) : celui sur lequel on se cale pour produire (« j'ai 3 kg de basilic ») */
  pivot_ingredient_id: string | null;
  // Étapes
  etapes: string[];
  notes: string;
  // Prix
  portions: number;
  coeff: number;
  tva: number;
  prix_ttc_manuel: number | null;
  /** Prix à emporter (TTC) et sa TVA en pourcent ; null = même prix que sur place */
  prix_ttc_emporter: number | null;
  tva_emporter: number;
  // Traiteur
  /** Mode de vente choisi ; null = défaut (Piccola en traiteur, Bello Mio en restaurant, préparations à part) */
  mode_vente: ModeVente | null;
  /** TVA du prix au kilo en pourcent (5,5 par défaut : plats à emporter pour plus tard) */
  tva_kg: number;
  sell_price_per_kg: number | null;
  sell_price_per_portion: number | null;
  cooked_weight_g: number | null;
  /** La fiche produit un ingrédient « recette maison » (sirop, sauce, base…) réutilisable dans d'autres fiches */
  comme_ingredient: boolean;
  /** Ingrédient maison compté à la pièce (une tasse d'espresso, une boule, une portion) plutôt qu'au kilo */
  ingredient_par_piece: boolean;
  output_ingredient_id: string | null;
  // Multi-prix: [{mode: "portion"|"kg"|"piece"|"litre", prix: number, tva: number, label?: string}]
  prix_lignes: PrixLigne[];
  // Salle
  description: string;
  accord: string;
  resume_salle: string;
  resume_manuel: boolean;
  // Photo
  photo_url: string | null;
  // Etablissement
  establishments: string[];
};

// ── Unités ──
export const UNITS: Record<string, { label: string; base: "g" | "cl" | "pc"; factor: number }> = {
  g:  { label: "g",  base: "g",  factor: 1 },
  kg: { label: "kg", base: "g",  factor: 1000 },
  cl: { label: "cl", base: "cl", factor: 1 },
  ml: { label: "ml", base: "cl", factor: 0.1 },
  L:  { label: "L",  base: "cl", factor: 100 },
  pc: { label: "pc", base: "pc", factor: 1 },
};

export function unitsFor(base: "g" | "cl" | "pc"): string[] {
  return Object.keys(UNITS).filter(u => UNITS[u].base === base);
}

/**
 * Poids d'une ligne en grammes, liquides inclus (1 ml ≈ 1 g, donc 3 L = 3 kg).
 * Les pièces (pc) ne sont pas comptées faute de poids unitaire.
 */
export function ligneWeightG(l: { quantite: number | null; unite?: string | null }): number {
  if (!l.quantite || l.quantite <= 0) return 0;
  const u = UNITS[(l.unite ?? "g")] ?? UNITS[(l.unite ?? "g").toLowerCase()];
  if (!u) return 0;
  if (u.base === "g") return l.quantite * u.factor;
  if (u.base === "cl") return l.quantite * u.factor * 10; // 1 cl = 10 ml ≈ 10 g
  return 0; // pc
}

// ── Les 14 allergènes réglementaires ──
export const ALLERGENES_14 = [
  "Gluten", "Crustaces", "Oeufs", "Poisson", "Arachides", "Soja",
  "Lait", "Fruits a coque", "Celeri", "Moutarde", "Sesame",
  "Sulfites", "Lupin", "Mollusques",
];

// ── Calculs ──
/**
 * Coût d'une ligne, la même règle que la colonne « Coût » de la liste d'ingrédients :
 * quand l'unité saisie n'est pas celle du prix (crème achetée au litre, pesée en grammes),
 * on convertit avec 1 ml ≈ 1 g au lieu de multiplier un prix au cl par des grammes.
 */
export function coutLigne(ligne: LigneIngredient): number {
  const ing = ligne.ingredient;
  if (!ing || !(ligne.quantite > 0)) return 0;
  const brute = ligne.unite ?? "g";
  const u = UNITS[brute] ?? UNITS[brute.toLowerCase()] ?? (/^pcs?$/i.test(brute) ? UNITS.pc : undefined);
  if (!u) return 0;
  const q = ligne.quantite * u.factor; // en g, en cl ou en pièces
  if (u.base === ing.unite_base) return ing.prix_base * q;
  // Prix par g, par ml et par pièce, complétés avec 1 ml ≈ 1 g
  const cpu = ing.cpu ?? {};
  const parMl = cpu.ml ?? (ing.unite_base === "cl" ? ing.prix_base / 10 : undefined);
  const parG = cpu.g ?? (ing.unite_base === "g" ? ing.prix_base : undefined);
  const parPc = cpu.pcs ?? (ing.unite_base === "pc" ? ing.prix_base : undefined);
  if (u.base === "g") { const p = parG ?? parMl; return p ? p * q : 0; }
  if (u.base === "cl") { const p = parMl ?? parG; return p ? p * q * 10 : 0; }
  return parPc ? parPc * q : 0;
}

export function coutRecetteTotal(lignes: LigneIngredient[], coutPaton: number): number {
  let total = 0;
  for (const l of lignes) total += coutLigne(l);
  return total + coutPaton;
}

export function coutPaton(poidsG: number, coutBase: number, poidsBase: number): number {
  if (poidsBase <= 0) return 0;
  return coutBase * poidsG / poidsBase;
}

export function coutPortion(coutRecette: number, portions: number): number {
  return coutRecette / Math.max(1, portions);
}

export function prixTTC(coutPort: number, coeff: number, ttcManuel: number | null): number {
  return ttcManuel ?? coutPort * coeff;
}

export function prixHT(ttc: number, tva: number): number {
  return ttc / (1 + tva / 100);
}

export function foodCostPct(coutPort: number, ht: number): number {
  return ht > 0 ? (coutPort / ht) * 100 : 0;
}

export function margeBrute(ht: number, coutPort: number): number {
  return ht - coutPort;
}

export function prixConseille(coutPort: number, objectifFC: number, tva: number): number {
  const ht = coutPort / (objectifFC / 100);
  return Math.ceil(ht * (1 + tva / 100) * 2) / 2;
}

export function fcColor(fc: number, objectif: number): "ok" | "warn" | "bad" {
  if (fc <= objectif) return "ok";
  if (fc <= objectif * 1.2) return "warn";
  return "bad";
}

export function allergenesActifs(lignes: LigneIngredient[]): Set<string> {
  const s = new Set<string>();
  for (const l of lignes) {
    if (l.ingredient) {
      for (const a of l.ingredient.allergenes) s.add(a);
    }
  }
  return s;
}

export function resumeAuto(etapes: string[]): string {
  const steps = etapes.map(e => e.trim().replace(/\.$/, "")).filter(Boolean);
  if (!steps.length) return "";
  return steps.map(s => s.charAt(0).toUpperCase() + s.slice(1)).join(". ") + ".";
}

export function tmpKey(): string {
  return `tmp-${Math.random().toString(36).slice(2)}`;
}

export function eur(n: number): string {
  return n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }) + " \u20AC";
}

export const PATON_BASE = { poids: 264, cout: 0.30 };

export function defaultFiche(etabSlug: string): FicheState {
  return {
    id: null,
    nom: "",
    categorie_slug: "pizza",
    sous_categorie: "",
    statut: "brouillon",
    paton_poids: 264,
    empatement: "FOCACCIA",
    lignes: [],
    pivot_ingredient_id: null,
    etapes: [],
    notes: "",
    portions: 1,
    coeff: 3,
    tva: 10,
    prix_ttc_manuel: null,
    prix_ttc_emporter: null,
    tva_emporter: 5.5,
    mode_vente: null,
    tva_kg: 5.5,
    sell_price_per_kg: null,
    sell_price_per_portion: null,
    cooked_weight_g: null,
    comme_ingredient: false,
    ingredient_par_piece: false,
    output_ingredient_id: null,
    prix_lignes: [],
    description: "",
    accord: "",
    resume_salle: "",
    resume_manuel: false,
    photo_url: null,
    establishments: [etabSlug],
  };
}
