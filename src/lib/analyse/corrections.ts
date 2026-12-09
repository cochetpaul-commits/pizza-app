/**
 * Montants de charges fixés à la main (page Charges). Une correction vaut pour son mois ; cochée « tous les mois »,
 * elle vaut aussi pour les mois suivants, jusqu'à sa date de fin ou jusqu'à une autre correction (09/12/2026).
 */
export type Correction = { mois: string; poste: string; montant_ht: number; note: string | null; taux_tva: number | null; recurrent: boolean; jusqua: string | null };

export function correctionPour(liste: Correction[], poste: string, mois: string): Correction | null {
  let retenue: Correction | null = null;
  for (const c of liste) {
    if (c.poste !== poste || c.mois > mois) continue;
    if (c.mois === mois) return c;
    if (!c.recurrent || (c.jusqua && c.jusqua < mois)) continue;
    if (!retenue || c.mois > retenue.mois) retenue = c;
  }
  return retenue;
}
