/**
 * Responsables limités à leurs équipes (20/12/2026). La fiche d'un responsable peut porter la liste des
 * équipes qu'il gère ; sans liste, il gère toutes les équipes de ses établissements, comme avant.
 * Un administrateur n'est jamais limité. La base applique la même règle (dans_mes_equipes).
 */
/** null = pas de limite */
export function normaliserGerees(v: unknown): string[] | null {
  if (!Array.isArray(v)) return null;
  const l = [...new Set(v.filter((x): x is string => typeof x === "string").map((x) => x.trim()).filter(Boolean))];
  return l.length ? l : null;
}
/** Réunit les listes des fiches d'un même compte ; une personne sans aucune liste n'est pas limitée. */
export function gereesDuCompte(fiches: { equipes_gerees?: unknown }[]): string[] | null {
  return normaliserGerees(fiches.flatMap((f) => normaliserGerees(f.equipes_gerees) ?? []));
}
/** L'équipe d'une personne, comme dans le planning : celle de son métier, sinon la première de sa fiche. */
export const equipeDe = (equipePoste: string | null | undefined, equipesFiche: string[] | null | undefined): string | null => equipePoste ?? equipesFiche?.[0] ?? null;
export const peutGerer = (gerees: string[] | null, equipe: string | null | undefined): boolean => gerees === null || (!!equipe && gerees.includes(equipe));
export const phraseGerees = (gerees: string[]) => `Tu gères ${gerees.length > 1 ? "les équipes" : "l'équipe"} ${gerees.join(", ")} : ${gerees.length > 1 ? "les autres" : "les autres équipes"} sont en lecture seule.`;
