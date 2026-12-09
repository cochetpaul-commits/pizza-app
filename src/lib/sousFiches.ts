/**
 * Préparations maison utilisées comme ingrédient d'une fiche (09/12/2026, demande de Paul) : la fiche « Carpaccio de
 * poulpe » liste « Cuisson poulpe » et « Assaisonnement poulpe », l'équipe doit voir leur recette pour produire.
 */
export type LigneSousFiche = { ingredient_id: string | null; nom: string; qty: number; unit: string };
export type SousFiche = {
  id: string; nom: string;
  /** Poids que donne la recette complète (rendement saisi, sinon somme des ingrédients), en grammes ; null si inconnu */
  poids_g: number | null;
  portions: number;
  lignes: LigneSousFiche[];
  etapes: string[];
};

/** Quantité en grammes (1 cl ≈ 10 g, 1 ml ≈ 1 g) ; null pour des pièces */
export function enGrammes(qty: number, unite: string): number | null {
  const u = unite.toLowerCase();
  if (u === "g") return qty;
  if (u === "kg") return qty * 1000;
  if (u === "cl") return qty * 10;
  if (u === "ml") return qty;
  if (u === "l") return qty * 1000;
  return null;
}

/** Par combien multiplier la recette de la préparation pour en obtenir la quantité demandée ; null si on ne sait pas */
export function facteurSousFiche(besoinQty: number, besoinUnite: string, poidsG: number | null): number | null {
  const g = enGrammes(besoinQty, besoinUnite);
  if (g == null || !poidsG || poidsG <= 0 || g <= 0) return null;
  return g / poidsG;
}

export function etapesDepuisProcedure(procedure: unknown): string[] {
  try {
    const p = typeof procedure === "string" ? JSON.parse(procedure) : procedure;
    if (Array.isArray(p)) return p.map(String).map((s) => s.trim()).filter(Boolean);
  } catch { /* texte simple */ }
  return typeof procedure === "string" ? procedure.split(/\n+/).map((s) => s.trim()).filter(Boolean) : [];
}
