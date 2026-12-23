/**
 * Pesée après cuisson (23/12/2026). La cuisine ne fait pas toujours la quantité exacte de la fiche :
 * on saisit le poids cru réellement mis en œuvre et le poids obtenu, et le rendement est appliqué au
 * poids cru de la fiche. Aucun poids n'est deviné : sans pesée, le coût au kilo reste sur le poids cru.
 */
export type Pesee = { cuit_g: number; rendement: number };

/** Rendement accepté : de 5 % (forte réduction) à 300 % (riz, pâtes, polenta qui absorbent l'eau). */
export const RENDEMENT_MIN = 0.05;
export const RENDEMENT_MAX = 3;

export function calculerPesee(poidsCruFiche: number, departG: number, obtenuG: number): Pesee | null {
  if (!(departG > 0) || !(obtenuG > 0) || !Number.isFinite(departG) || !Number.isFinite(obtenuG)) return null;
  const rendement = obtenuG / departG;
  if (rendement < RENDEMENT_MIN || rendement > RENDEMENT_MAX) return null;
  // Fiche sans poids cru connu (aucun ingrédient pesable) : le poids obtenu vaut pour la recette entière
  const cuit = poidsCruFiche > 0 ? poidsCruFiche * rendement : obtenuG;
  return { cuit_g: Math.round(cuit), rendement };
}

export const mentionPoids = (pese: boolean) => (pese ? "poids pesé" : "poids cru (non pesé)");
