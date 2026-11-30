/**
 * Unité de stock d'un produit (30/11/2026). Avant, le stock additionnait des quantités d'unités différentes :
 * l'inventaire et les réceptions en pièces ou en colis, les ventes en grammes. Le résultat n'avait pas de sens
 * (142 stocks négatifs à Bello Mio). Désormais chaque produit a UNE unité de stock, tirée de sa fiche, et tout
 * mouvement y est ramené à la lecture :
 *   - fiche à la pièce (bouteille, pot, sachet…)  → pièces (une demi-bouteille vendue = 0,5)
 *   - fiche au poids (g, kg)                        → kilos
 *   - fiche au volume (ml, cl, l)                   → litres
 * Les mouvements gardent la quantité et l'unité d'origine : quand le poids d'une pièce est complété sur la fiche,
 * le stock se corrige tout seul. Un mouvement impossible à convertir n'est pas additionné : il est signalé.
 */

export type UniteStock = "pc" | "kg" | "L";

export type FicheStock = {
  default_unit?: string | null;
  piece_weight_g?: number | string | null;
  piece_volume_ml?: number | string | null;
  purchase_unit_label?: string | null;
};

/** Ce que dit un libellé d'unité : « colis de 6 pots 500 g » → 6 éléments de 500 g */
export type UniteLue = {
  /** Nombre d'éléments dans une unité (6 pour un colis de 6), 1 par défaut */
  nombre: number;
  /** Contenu d'un élément, en grammes ou en millilitres ; null si le libellé ne le dit pas */
  contenu: number | null;
  mesure: "g" | "ml" | null;
};

const nombreFr = (s: string) => Number(s.replace(/\s/g, "").replace(",", "."));
const sansAccent = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();

const FACTEURS: Record<string, { mesure: "g" | "ml"; facteur: number }> = {
  g: { mesure: "g", facteur: 1 }, gr: { mesure: "g", facteur: 1 }, kg: { mesure: "g", facteur: 1000 },
  ml: { mesure: "ml", facteur: 1 }, cl: { mesure: "ml", facteur: 10 }, dl: { mesure: "ml", facteur: 100 }, l: { mesure: "ml", facteur: 1000 }, litre: { mesure: "ml", facteur: 1000 }, litres: { mesure: "ml", facteur: 1000 },
};

/**
 * Lit un libellé d'unité : « g », « kg », « cL », « pc », « bouteille », « pièce 1,5 kg », « colis de 6 pots 500 g »,
 * « colis 16 × 125 g », « carton de 24 bouteilles 330 ml », « colis de 100 ».
 */
export function lireUnite(libelle: string | null | undefined): UniteLue {
  const s = sansAccent(libelle ?? "");
  if (!s) return { nombre: 1, contenu: null, mesure: null };
  // Unité de mesure seule : la quantité est déjà un poids ou un volume
  if (FACTEURS[s]) return { nombre: 1, contenu: FACTEURS[s].facteur, mesure: FACTEURS[s].mesure };
  let nombre = 1;
  let reste = s;
  // « colis de 6 … », « 16 × 125 g », « 6x75cl »
  const fois = reste.match(/(\d+)\s*[x×]\s*(?=\d)/);
  const de = reste.match(/\bde\s+(\d+)\b/);
  if (fois) { nombre = parseInt(fois[1], 10); reste = reste.replace(fois[0], " "); }
  else if (de) { nombre = parseInt(de[1], 10); reste = reste.replace(de[0], " "); }
  const m = reste.match(/(\d+(?:[.,]\d+)?)\s*(kg|gr|g|ml|cl|dl|litres?|l)\b/);
  if (m) {
    const f = FACTEURS[m[2]];
    const q = nombreFr(m[1]);
    if (f && Number.isFinite(q) && q > 0) return { nombre: nombre > 0 ? nombre : 1, contenu: q * f.facteur, mesure: f.mesure };
  }
  return { nombre: nombre > 0 ? nombre : 1, contenu: null, mesure: null };
}

/** L'unité dans laquelle le stock d'un produit se compte */
export function uniteStock(fiche: FicheStock | null | undefined): UniteStock {
  const u = sansAccent(fiche?.default_unit ?? "");
  if (u === "g" || u === "kg") return "kg";
  if (u === "ml" || u === "cl" || u === "l") return "L";
  return "pc";
}

/** Libellé affiché : « kg », « L », ou le mot de la fiche pour une pièce (bouteille, sachet…) */
export function libelleUniteStock(fiche: FicheStock | null | undefined): string {
  const u = uniteStock(fiche);
  if (u !== "pc") return u;
  const mot = sansAccent(fiche?.purchase_unit_label ?? "");
  if (!mot || FACTEURS[mot] || /^(pc|pcs|piece|pieces|unite)$/.test(mot)) return "pièce";
  return (fiche?.purchase_unit_label ?? "pièce").trim().toLowerCase();
}

export type Conversion = { quantite: number; raison: null } | { quantite: null; raison: string };

const positif = (v: number | string | null | undefined): number | null => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? n : null;
};

/**
 * Ramène une quantité exprimée dans une unité quelconque à l'unité de stock de la fiche.
 * 1 ml est compté comme 1 g (même règle que le coût des fiches techniques).
 */
export function versUniteStock(quantite: number, libelle: string | null | undefined, fiche: FicheStock | null | undefined): Conversion {
  if (!Number.isFinite(quantite)) return { quantite: null, raison: "quantité illisible" };
  const lu = lireUnite(libelle);
  const cible = uniteStock(fiche);
  const poidsPiece = positif(fiche?.piece_weight_g);
  const volumePiece = positif(fiche?.piece_volume_ml);
  // Contenu d'une pièce de la fiche, en g ou ml (indifféremment : 1 ml ≈ 1 g)
  const contenuPiece = lu.mesure === "ml" ? volumePiece ?? poidsPiece : poidsPiece ?? volumePiece;
  const total = lu.contenu != null ? quantite * lu.nombre * lu.contenu : null; // en g ou ml
  const pieces = quantite * lu.nombre;

  if (cible === "pc") {
    if (total == null) return { quantite: pieces, raison: null };
    // Unité de mesure seule (g, cl…) : il faut le contenu d'une pièce pour compter en pièces
    const mesureSeule = FACTEURS[sansAccent(libelle ?? "")] != null;
    if (contenuPiece) return { quantite: total / contenuPiece, raison: null };
    if (!mesureSeule) return { quantite: pieces, raison: null }; // « pot 500 g » sans poids sur la fiche : un pot = une pièce
    return { quantite: null, raison: lu.mesure === "ml" ? "volume d'une pièce manquant sur la fiche" : "poids d'une pièce manquant sur la fiche" };
  }
  // Stock au kilo ou au litre
  if (total != null) return { quantite: total / 1000, raison: null };
  if (contenuPiece) return { quantite: (pieces * contenuPiece) / 1000, raison: null };
  return { quantite: null, raison: cible === "kg" ? "poids d'une pièce manquant sur la fiche" : "volume d'une pièce manquant sur la fiche" };
}
