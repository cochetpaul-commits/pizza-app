import type { Depenses } from "@/lib/analyse/depenses";

/**
 * Dépenses par catégorie Pennylane et par mois (06/12/2026, demande de Paul pour la page Résultat) : à partir des
 * dépenses déjà regroupées par poste et catégorie (lib/analyse/depenses), le montant de chaque catégorie mois par
 * mois, pour comparer deux mois ou suivre une catégorie sur toute la période. Logique pure.
 */
export type CategorieMois = { categorie: string; poste: string; libellePoste: string; total: number; parMois: Record<string, number> };

const r2 = (n: number) => Math.round(n * 100) / 100;

export function categoriesParMois(d: Pick<Depenses, "postes">): CategorieMois[] {
  const out: CategorieMois[] = [];
  for (const p of d.postes) {
    for (const c of p.categories) {
      const parMois: Record<string, number> = {};
      for (const l of c.lignes) parMois[l.mois] = r2((parMois[l.mois] ?? 0) + l.montant_ht);
      if (c.total !== 0 || Object.keys(parMois).length) out.push({ categorie: c.categorie, poste: p.poste, libellePoste: p.libelle, total: c.total, parMois });
    }
  }
  return out.sort((a, b) => b.total - a.total || a.categorie.localeCompare(b.categorie, "fr"));
}

/** Les catégories d'un mois, de la plus grosse dépense à la plus petite, avec le mois de comparaison */
export function classementDuMois(cats: CategorieMois[], mois: string, moisCompare: string | null): { categorie: string; poste: string; libellePoste: string; montant: number; avant: number | null; ecart: number | null }[] {
  return cats
    .map((c) => {
      const montant = c.parMois[mois] ?? 0, avant = moisCompare ? c.parMois[moisCompare] ?? 0 : null;
      return { categorie: c.categorie, poste: c.poste, libellePoste: c.libellePoste, montant, avant, ecart: avant != null ? r2(montant - avant) : null };
    })
    .filter((x) => Math.abs(x.montant) > 0.005 || Math.abs(x.avant ?? 0) > 0.005)
    .sort((a, b) => b.montant - a.montant || a.categorie.localeCompare(b.categorie, "fr"));
}
