/**
 * Recherche d'une personne dans le planning (25/12/2026) : sans accent ni majuscule, chaque mot tapé doit se trouver
 * au début d'un mot du nom. « mar du » trouve « Marie Dupont » et « Dupont Marie » ; « arie » ne trouve rien.
 */
const mots = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

export function correspondRecherche(nom: string, recherche: string): boolean {
  const cherches = mots(recherche);
  if (cherches.length === 0) return true;
  const duNom = mots(nom);
  return cherches.every((c) => duNom.some((m) => m.startsWith(c)));
}
