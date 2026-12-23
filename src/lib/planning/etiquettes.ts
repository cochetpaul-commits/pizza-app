/**
 * Étiquettes de service (20/12/2026) : chaque étiquette peut porter ses collaborateurs habituels.
 * Dans le volet d'un service, celles de la personne viennent en premier, et s'il n'y en a qu'une
 * elle est proposée d'office quand la personne n'a encore jamais eu d'étiquette.
 */
export type Etiquette = { id: string; nom: string; equipe: string; couleur: string; employes_ids?: string[] | null };

const sansEmoji = (s: string) => s.replace(/[\p{Extended_Pictographic}\uFE0F\u200D]/gu, "").replace(/\s+/g, " ").trim();
const cle = (s: string) => sansEmoji(s).toLocaleLowerCase("fr");
const parNom = (a: Etiquette, b: Etiquette) => sansEmoji(a.nom).localeCompare(sansEmoji(b.nom), "fr");

/** Les étiquettes de la personne, puis les autres (celles de son équipe d'abord). */
export function etiquettesPour<T extends Etiquette>(etiquettes: T[], employeId: string | null, equipe: string | null): { siennes: T[]; autres: T[] } {
  const siennes = employeId ? etiquettes.filter((e) => (e.employes_ids ?? []).includes(employeId)).sort(parNom) : [];
  const ids = new Set(siennes.map((e) => e.id));
  const autres = etiquettes.filter((e) => !ids.has(e.id)).sort((a, b) => Number(b.equipe === equipe) - Number(a.equipe === equipe) || a.equipe.localeCompare(b.equipe, "fr") || parNom(a, b));
  return { siennes, autres };
}

/** L'étiquette proposée : la dernière utilisée, sinon la seule rattachée à la personne. */
export function etiquetteProposee(derniere: string, siennes: Etiquette[]): string {
  if (derniere) return derniere;
  return siennes.length === 1 ? siennes[0].id : "";
}

/** Ce qui empêche de créer une étiquette de ce nom dans cette équipe (null si tout va bien). */
export function problemeNomEtiquette(nom: string, equipe: string | null, existantes: Etiquette[]): string | null {
  const n = sansEmoji(nom);
  if (!n) return "Donne un nom à l'étiquette.";
  if (n.length > 40) return "40 caractères au plus.";
  if (!equipe) return "Choisis d'abord la personne : l'étiquette sera créée dans son équipe.";
  if (existantes.some((e) => e.equipe === equipe && cle(e.nom) === cle(n))) return `L'équipe ${equipe} a déjà une étiquette « ${n} ».`;
  return null;
}
export const nomEtiquettePropre = (nom: string) => sansEmoji(nom).slice(0, 40);

/** Ajoute ou retire une personne d'une étiquette. */
export const basculerPersonne = (ids: string[] | null | undefined, employeId: string): string[] => {
  const l = ids ?? [];
  return l.includes(employeId) ? l.filter((x) => x !== employeId) : [...l, employeId];
};
