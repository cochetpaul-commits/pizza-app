import { coutAuKilo } from "@/lib/fiche/poids";

/**
 * Pesée après cuisson, facultative (24/12/2026). Les poids des fiches ont été réfléchis et la perte est souvent déjà
 * comptée dans les quantités des plats : une pesée ne change donc rien toute seule. On saisit le poids cru mis en
 * œuvre et le poids obtenu, l'appli montre le poids et le coût au kilo avant et après, et c'est la personne qui valide.
 */
export type Pesee = { cuit_g: number; rendement: number };

/** Rendement accepté : de 5 % (forte réduction) à 300 % (riz, pâtes, polenta qui absorbent l'eau). */
export const RENDEMENT_MIN = 0.05;
export const RENDEMENT_MAX = 3;

/** Le poids cuit ramené à la quantité de la fiche, même si on n'a pas fait la quantité exacte. */
export function calculerPesee(poidsCruFiche: number, departG: number, obtenuG: number): Pesee | null {
  if (!(departG > 0) || !(obtenuG > 0) || !Number.isFinite(departG) || !Number.isFinite(obtenuG)) return null;
  const rendement = obtenuG / departG;
  if (rendement < RENDEMENT_MIN || rendement > RENDEMENT_MAX) return null;
  // Fiche sans poids cru connu (aucun ingrédient pesable) : le poids obtenu vaut pour la recette entière
  const cuit = poidsCruFiche > 0 ? poidsCruFiche * rendement : obtenuG;
  return { cuit_g: Math.round(cuit), rendement };
}

export type AvantApres = {
  poids_avant: number; poids_apres: number;
  kg_avant: number | null; kg_apres: number | null;
  /** Variation du coût au kilo en pourcent, quand les deux sont connus */
  ecart_pct: number | null;
};

/** Ce que la pesée changerait, sans rien changer : poids de la fiche et coût au kilo, avant et après. */
export function avantApres(coutRecette: number, poidsFiche: number, cuitG: number): AvantApres {
  const kg_avant = coutAuKilo(coutRecette, poidsFiche), kg_apres = coutAuKilo(coutRecette, cuitG);
  return {
    poids_avant: Math.round(poidsFiche || 0), poids_apres: Math.round(cuitG || 0), kg_avant, kg_apres,
    ecart_pct: kg_avant && kg_apres ? Math.round(((kg_apres - kg_avant) / kg_avant) * 1000) / 10 : null,
  };
}
