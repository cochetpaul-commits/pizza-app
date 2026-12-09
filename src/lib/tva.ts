/** Passage HT ↔ TTC pour les montants saisis à la main (09/12/2026). Taux en % (20, 10, 5.5, 0). */
export const TAUX_TVA = [20, 10, 5.5, 0] as const;
const c = (n: number) => Math.round(n * 100) / 100;
export type Decompose = { ht: number; tva: number; ttc: number };
/** Décompose un montant saisi en HT ou en TTC ; la TVA est l'écart, pour que HT + TVA = TTC au centime */
export function decomposer(montant: number, saisi: "ht" | "ttc", taux: number): Decompose {
  const t = Math.max(0, taux) / 100;
  if (saisi === "ttc") { const ttc = c(montant), ht = c(montant / (1 + t)); return { ht, tva: c(ttc - ht), ttc }; }
  const ht = c(montant), ttc = c(montant * (1 + t));
  return { ht, tva: c(ttc - ht), ttc };
}
