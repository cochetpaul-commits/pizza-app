/**
 * Page Charges (08/12/2026) : chaque poste Pennylane du mois, sa part du CA HT, un repère de la profession et son état.
 * Les repères sont indicatifs (restaurant traditionnel, en % du CA HT) : ils situent, ils ne jugent pas.
 */
export const ORDRE_POSTES = ["achats_matieres", "masse_salariale", "remuneration_gerants", "loyer", "energie", "entretien", "assurances", "honoraires", "locations", "commissions_cb", "autres_charges", "a_categoriser"];

/** Fourchette habituelle en % du CA HT ; absent : pas de repère (direction, à catégoriser) */
export const REPERES_CHARGES: Record<string, [number, number]> = {
  achats_matieres: [25, 32],
  masse_salariale: [30, 40],
  loyer: [4, 10],
  energie: [2, 4],
  entretien: [1, 3],
  assurances: [0.5, 1.5],
  honoraires: [0.5, 2],
  locations: [0, 2],
  commissions_cb: [0.3, 1],
  autres_charges: [1, 4],
};

export type EtatCharge = "dans" | "au_dessus" | "en_dessous" | "incomplet" | "a_ranger" | "sans";

/** État d'un poste : part du CA face au repère ; un mois en cours ou une paie pas encore passée ne se juge pas */
export function etatCharge(poste: string, montant: number, caHt: number, incomplet: boolean): { etat: EtatCharge; part: number | null } {
  const part = caHt > 0 ? Math.round((montant / caHt) * 1000) / 10 : null;
  if (poste === "a_categoriser") return { etat: Math.abs(montant) >= 1 ? "a_ranger" : "sans", part };
  const repere = REPERES_CHARGES[poste];
  if (!repere || part == null) return { etat: "sans", part };
  if (incomplet) return { etat: "incomplet", part };
  return { etat: part > repere[1] ? "au_dessus" : part < repere[0] ? "en_dessous" : "dans", part };
}

export const libelleRepere = (poste: string): string => {
  const r = REPERES_CHARGES[poste];
  const f = (n: number) => n.toLocaleString("fr-FR");
  return r ? `${f(r[0])} à ${f(r[1])} %` : "";
};
