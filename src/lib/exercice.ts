/**
 * Exercice comptable du groupe : du 1er octobre au 30 septembre (09/12/2026).
 * Tout ce qui parle d'« année » dans le pilotage part de là ; l'année civile reste proposée à côté.
 */
export const MOIS_DEBUT_EXERCICE = 10;
const p2 = (n: number) => String(n).padStart(2, "0");

/** Année de début de l'exercice qui contient cette date ou ce mois (AAAA-MM ou AAAA-MM-JJ) */
export function anneeDebutExercice(dateIso: string): number {
  const a = Number(dateIso.slice(0, 4)), m = Number(dateIso.slice(5, 7));
  return m >= MOIS_DEBUT_EXERCICE ? a : a - 1;
}
/** Bornes de l'exercice qui contient la date ; `decalage` -1 pour l'exercice d'avant */
export function exercice(dateIso: string, decalage = 0): { from: string; to: string; libelle: string } {
  const a = anneeDebutExercice(dateIso) + decalage;
  return { from: `${a}-${p2(MOIS_DEBUT_EXERCICE)}-01`, to: `${a + 1}-09-30`, libelle: `Exercice ${a}-${a + 1}` };
}
/** Les douze mois (AAAA-MM) de l'exercice qui contient ce mois, d'octobre à septembre */
export function moisExercice(mois: string): string[] {
  const a = anneeDebutExercice(mois);
  return Array.from({ length: 12 }, (_, i) => { const m = MOIS_DEBUT_EXERCICE - 1 + i; return `${a + Math.floor(m / 12)}-${p2((m % 12) + 1)}`; });
}
/** Les douze mois de l'année civile de ce mois */
export const moisAnneeCivile = (mois: string) => Array.from({ length: 12 }, (_, i) => `${mois.slice(0, 4)}-${p2(i + 1)}`);
