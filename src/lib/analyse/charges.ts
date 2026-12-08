/**
 * Page Charges (08/12/2026) : chaque poste Pennylane du mois, sa part du CA HT, un repère de la profession et son état.
 * Les repères sont indicatifs (restaurant traditionnel, en % du CA HT) : ils situent, ils ne jugent pas.
 */
export const ORDRE_POSTES = ["achats_matieres", "masse_salariale", "remuneration_gerants", "loyer", "energie", "entretien", "assurances", "honoraires", "locations", "commissions_cb", "autres_charges", "a_categoriser"];

export type ProfilRepere = "restaurant" | "traiteur_epicerie";
export const LIBELLE_PROFIL: Record<ProfilRepere, string> = { restaurant: "un restaurant traditionnel", traiteur_epicerie: "un traiteur, épicerie fine et événementiel" };
/** Profil d'un établissement d'après son identifiant court (Piccola Mia : traiteur, épicerie fine, événementiel) */
export const profilRepere = (slug: string | null | undefined): ProfilRepere => (String(slug ?? "").toLowerCase().includes("piccola") ? "traiteur_epicerie" : "restaurant");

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

/**
 * Traiteur, épicerie fine, événementiel : on revend beaucoup de produits finis, donc davantage d'achats et moins de
 * personnel qu'un restaurant ; l'événementiel ajoute des locations et des prestataires.
 */
export const REPERES_TRAITEUR_EPICERIE: Record<string, [number, number]> = {
  achats_matieres: [40, 55],
  masse_salariale: [20, 30],
  loyer: [3, 8],
  energie: [1, 3],
  entretien: [0.5, 2],
  assurances: [0.5, 1.5],
  honoraires: [0.5, 2],
  locations: [0, 4],
  commissions_cb: [0.3, 1],
  autres_charges: [1, 5],
};
export const reperesPour = (profil: ProfilRepere) => (profil === "traiteur_epicerie" ? REPERES_TRAITEUR_EPICERIE : REPERES_CHARGES);

export type EtatCharge = "dans" | "au_dessus" | "en_dessous" | "incomplet" | "a_ranger" | "sans";

/** État d'un poste : part du CA face au repère ; un mois en cours ou une paie pas encore passée ne se juge pas */
export function etatCharge(poste: string, montant: number, caHt: number, incomplet: boolean, profil: ProfilRepere = "restaurant"): { etat: EtatCharge; part: number | null } {
  const part = caHt > 0 ? Math.round((montant / caHt) * 1000) / 10 : null;
  if (poste === "a_categoriser") return { etat: Math.abs(montant) >= 1 ? "a_ranger" : "sans", part };
  const repere = reperesPour(profil)[poste];
  if (!repere || part == null) return { etat: "sans", part };
  if (incomplet) return { etat: "incomplet", part };
  return { etat: part > repere[1] ? "au_dessus" : part < repere[0] ? "en_dessous" : "dans", part };
}

export const libelleRepere = (poste: string, profil: ProfilRepere = "restaurant"): string => {
  const r = reperesPour(profil)[poste];
  const f = (n: number) => n.toLocaleString("fr-FR");
  return r ? `${f(r[0])} à ${f(r[1])} %` : "";
};
