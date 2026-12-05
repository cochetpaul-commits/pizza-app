import type { Depenses } from "@/lib/analyse/depenses";

/**
 * Dépenses par catégorie Pennylane et par mois (06/12/2026, demande de Paul pour la page Résultat) : à partir des
 * dépenses déjà regroupées par poste et catégorie (lib/analyse/depenses), le montant de chaque catégorie mois par
 * mois, pour comparer deux mois ou suivre une catégorie sur toute la période. Logique pure.
 */
export type CategorieMois = { categorie: string; poste: string; libellePoste: string; total: number; /** Total des mois d'avant, sur la même durée */ totalPrec: number; parMois: Record<string, number> };

const r2 = (n: number) => Math.round(n * 100) / 100;

export function categoriesParMois(d: Pick<Depenses, "postes">): CategorieMois[] {
  const out: CategorieMois[] = [];
  for (const p of d.postes) {
    for (const c of p.categories) {
      const parMois: Record<string, number> = {};
      for (const l of c.lignes) parMois[l.mois] = r2((parMois[l.mois] ?? 0) + l.montant_ht);
      if (c.total !== 0 || c.totalPrec !== 0 || Object.keys(parMois).length) out.push({ categorie: c.categorie, poste: p.poste, libellePoste: p.libelle, total: c.total, totalPrec: c.totalPrec, parMois });
    }
  }
  return out.sort((a, b) => b.total - a.total || a.categorie.localeCompare(b.categorie, "fr"));
}

/** Les catégories sur toute la période, de la plus grosse dépense à la plus petite, face à la période d'avant de même durée */
export function classementDeLaPeriode(cats: CategorieMois[]): { categorie: string; poste: string; libellePoste: string; montant: number; avant: number; ecart: number }[] {
  return cats
    .map((c) => ({ categorie: c.categorie, poste: c.poste, libellePoste: c.libellePoste, montant: c.total, avant: c.totalPrec, ecart: r2(c.total - c.totalPrec) }))
    .filter((x) => Math.abs(x.montant) > 0.005 || Math.abs(x.avant) > 0.005)
    .sort((a, b) => b.montant - a.montant || a.categorie.localeCompare(b.categorie, "fr"));
}
