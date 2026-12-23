/** Tri du bon de commande : par rayon (rangement de base), les plus commandés d'abord, ou alphabétique */
export type TriCommande = "rayon" | "frequence" | "alpha";

/** Liste à plat : les plus commandés d'abord (à égalité, alphabétique) ou alphabétique sans accents ni casse */
export function trierAPlat<T>(items: T[], tri: TriCommande, nom: (i: T) => string, frequence: (i: T) => number): T[] {
  const alpha = (a: T, b: T) => nom(a).localeCompare(nom(b), "fr", { sensitivity: "base" });
  return [...items].sort(tri === "frequence" ? (a, b) => frequence(b) - frequence(a) || alpha(a, b) : alpha);
}
