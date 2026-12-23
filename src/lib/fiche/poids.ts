/**
 * Protection des poids des fiches (23/12/2026, demande de Paul). Les poids ont été réfléchis (la perte est
 * souvent déjà comptée dans les quantités) : aucun calcul ne les remplace dans le dos de la personne.
 *  - un poids différent de la somme des ingrédients est un poids saisi à la main : il est gardé tel quel ;
 *  - un poids égal à la somme, quand les ingrédients changent : on propose la nouvelle somme, la personne choisit ;
 *  - un poids après cuisson saisi dans la fiche ouverte est une saisie volontaire : il devient le poids ;
 *  - une nouvelle fiche part de la somme de ses ingrédients.
 */
export const TOLERANCE_G = 2;

export type EntreePoids = {
  /** Fiche déjà enregistrée ? */
  existante: boolean;
  /** Poids enregistré dans la fiche à son ouverture (yield_grams) */
  enregistre: number | null;
  /** Somme des ingrédients (g) à l'ouverture, puis maintenant */
  cruAuChargement: number;
  cruMaintenant: number;
  /** Poids après cuisson à l'ouverture, puis maintenant */
  cuitAuChargement: number | null;
  cuitMaintenant: number | null;
};
export type DecisionPoids = {
  /** Poids retenu tant que personne n'a choisi autre chose */
  poids: number;
  /** Question à poser avant d'enregistrer : garder `enregistre` ou prendre `propose` */
  aDemander: { enregistre: number; propose: number } | null;
  raison: "nouvelle" | "cuit_saisi" | "manuel" | "inchange" | "ingredients_modifies";
};

export function poidsAEnregistrer(e: EntreePoids): DecisionPoids {
  const cru = Math.round(e.cruMaintenant || 0);
  const cuit = e.cuitMaintenant && e.cuitMaintenant > 0 ? Math.round(e.cuitMaintenant) : 0;
  const stocke = e.enregistre && e.enregistre > 0 ? Math.round(e.enregistre) : 0;
  if (!e.existante) return { poids: cuit > 0 ? cuit : cru, aDemander: null, raison: "nouvelle" };
  const cuitAvant = e.cuitAuChargement && e.cuitAuChargement > 0 ? Math.round(e.cuitAuChargement) : 0;
  if (cuit > 0 && cuit !== cuitAvant) return { poids: cuit, aDemander: null, raison: "cuit_saisi" };
  const egalALaSomme = stocke > 0 && Math.abs(stocke - Math.round(e.cruAuChargement || 0)) <= TOLERANCE_G;
  if (stocke > 0 && !egalALaSomme) return { poids: stocke, aDemander: null, raison: "manuel" };
  if (Math.abs(cru - stocke) <= TOLERANCE_G || cru <= 0) return { poids: stocke, aDemander: null, raison: "inchange" };
  return { poids: stocke, aDemander: { enregistre: stocke, propose: cru }, raison: "ingredients_modifies" };
}

export const coutAuKilo = (total: number, poidsG: number): number | null =>
  poidsG > 0 && total > 0 ? Math.round((total / poidsG) * 1000 * 100) / 100 : null;

/**
 * Ancien formulaire cuisine (champ « Rendement » saisi à la main) : le poids à écrire à l'enregistrement.
 * Un champ vide (ou à zéro) n'écrit jamais zéro et n'efface jamais un poids existant : `undefined` = ne pas
 * toucher à la colonne. Une nouvelle fiche sans saisie part de la somme de ses ingrédients, comme le nouveau formulaire.
 */
export function poidsChampManuel(e: { existante: boolean; champ: number | "" | null; cru: number }): number | undefined {
  const saisi = e.champ === "" || e.champ == null ? 0 : Math.round(Number(e.champ));
  if (saisi > 0) return saisi;
  if (e.existante) return undefined;
  return e.cru > 0 ? Math.round(e.cru) : 0;
}
/** Poids qui sert au coût au kilo dans ce formulaire : la saisie, sinon le poids déjà enregistré. */
export function poidsPourCout(champ: number | "" | null, enregistre: number | null): number | null {
  const saisi = champ === "" || champ == null ? 0 : Number(champ);
  if (saisi > 0) return saisi;
  return enregistre && enregistre > 0 ? enregistre : null;
}
