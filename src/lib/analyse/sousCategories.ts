/**
 * Sous-catégories de la caisse (Popina) dans « Tendance des ventes » (10/12/2026).
 * Le nom vient de Popina ; il est seulement remis en casse normale. Pour renommer une sous-catégorie
 * à l'affichage, ajouter une ligne à RENOMMAGES (clé = nom Popina en majuscules).
 */
export const SANS_SOUS = "Sans sous-catégorie";

export const RENOMMAGES: Record<string, string> = {
  CAFFE: "Caffè",
  DECA: "Déca",
  THE: "Thé",
};

export function libelleSous(brut: string | null | undefined): string {
  const t = (brut ?? "").trim().replace(/\s+/g, " ");
  if (!t || /^aucune?$/i.test(t)) return SANS_SOUS;
  const renomme = RENOMMAGES[t.toUpperCase()];
  if (renomme) return renomme;
  // Tout en majuscules dans Popina (« LIMONCELLI », « CREMA ALPINA ») : casse normale ; sinon le nom tel quel
  return t === t.toUpperCase() ? t.charAt(0) + t.slice(1).toLowerCase() : t;
}

export type GroupeSous<T> = { sous: string; lignes: T[]; qty: number; ht: number };

/**
 * Regroupe les produits d'une catégorie par sous-catégorie : la plus vendue (CA HT) d'abord, « Sans sous-catégorie » en dernier.
 * Une seule sous-catégorie (PIZZE › Pizze, DOLCI › Dolci) : pas de niveau intermédiaire, la liste rendue est vide.
 */
export function grouperParSous<T extends { n: string; qty: number; ca_ht: number }>(lignes: T[], sousDe: (nom: string) => string | null | undefined): GroupeSous<T>[] {
  const m = new Map<string, GroupeSous<T>>();
  for (const l of lignes) {
    const sous = libelleSous(sousDe(l.n));
    const g = m.get(sous) ?? { sous, lignes: [], qty: 0, ht: 0 };
    g.lignes.push(l); g.qty += l.qty; g.ht += l.ca_ht;
    m.set(sous, g);
  }
  if (m.size <= 1) return [];
  return [...m.values()].sort((a, b) => (a.sous === SANS_SOUS ? 1 : 0) - (b.sous === SANS_SOUS ? 1 : 0) || b.ht - a.ht || a.sous.localeCompare(b.sous, "fr"));
}
