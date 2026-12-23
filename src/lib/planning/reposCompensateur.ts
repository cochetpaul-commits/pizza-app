import { joursOuvres } from "@/lib/planning/absences";

/**
 * Repos compensateur de remplacement (24/12/2026) : des heures supplémentaires d'une période de paie sont
 * mises en repos au lieu d'être payées. Une heure mise en repos donne une heure plus sa majoration
 * (1 h à 25 % = 1 h 15 de repos). Le solde est un journal : solde repris de Combo, heures acquises par
 * période, corrections à la main, moins le repos pris (absences « repos compensateur » validées).
 * Fonctions pures : aucune lecture de base ici.
 */
export const CLES_HS = ["hs10", "hs20", "hs25", "hs50"] as const;
export type CleHs = (typeof CLES_HS)[number];
export const TAUX_HS: Record<CleHs, number> = { hs10: 0.1, hs20: 0.2, hs25: 0.25, hs50: 0.5 };
export const LIBELLE_HS: Record<CleHs, string> = { hs10: "HS 10 %", hs20: "HS 20 %", hs25: "HS 25 %", hs50: "HS 50 %" };
export type EnRepos = Record<CleHs, number>;
export type Mouvement = {
  id: string; employe_id: string; nature: "initial" | "acquis" | "correction"; heures: number; date_effet: string;
  periode_du: string | null; periode_au: string | null; detail?: Partial<EnRepos> | null; note?: string | null; created_at?: string;
};
export type Prise = { jour: string; heures: number };

const r2 = (n: number) => Math.round(n * 100) / 100;
export const AUCUN_REPOS: EnRepos = { hs10: 0, hs20: 0, hs25: 0, hs50: 0 };

/** Ce qu'on peut mettre en repos : jamais plus que les heures supplémentaires de la période, jamais de négatif. */
export function borner(demande: Partial<Record<CleHs, unknown>> | null | undefined, dispo: Record<CleHs, number>): EnRepos {
  const r = { ...AUCUN_REPOS };
  for (const k of CLES_HS) {
    const n = Number(demande?.[k] ?? 0);
    r[k] = Number.isFinite(n) && n > 0 ? r2(Math.min(n, Math.max(0, dispo[k] ?? 0))) : 0;
  }
  return r;
}

/** Heures de repos acquises : chaque heure mise en repos, plus sa majoration. */
export const creditRepos = (enRepos: Partial<EnRepos>) => r2(CLES_HS.reduce((t, k) => t + (enRepos[k] ?? 0) * (1 + TAUX_HS[k]), 0));
export const totalEnRepos = (enRepos: Partial<EnRepos>) => r2(CLES_HS.reduce((t, k) => t + (enRepos[k] ?? 0), 0));

/** Jours de repos pris d'une absence, chacun avec ses heures (heures saisies réparties, sinon une journée de contrat). */
export function joursPris(a: { date_debut: string; date_fin: string; heures?: number | null }, heuresSemaine: number, joursSemaine: number | null, fermes: ReadonlySet<number>): Prise[] {
  const jours = joursOuvres(a, fermes);
  if (!jours.length) return [];
  const parJour = a.heures != null ? Number(a.heures) / jours.length : heuresSemaine / (joursSemaine && joursSemaine > 0 ? joursSemaine : 5);
  return jours.map((jour) => ({ jour, heures: r2(parJour) }));
}

/** Premier mouvement du journal : le repos pris ne compte qu'après cette date (le solde repris de Combo l'inclut déjà). */
export const depart = (mouvements: Mouvement[]) => mouvements.reduce<string | null>((d, m) => (d === null || m.date_effet < d ? m.date_effet : d), null);

/** Solde à une date. `null` tant qu'aucun mouvement n'existe : le compteur n'est pas ouvert pour cette personne. */
export function soldeRepos(mouvements: Mouvement[], prises: Prise[], au: string): number | null {
  const d = depart(mouvements);
  if (d === null || d > au) return null;
  const plus = mouvements.filter((m) => m.date_effet <= au).reduce((t, m) => t + Number(m.heures), 0);
  const moins = prises.filter((p) => p.jour > d && p.jour <= au).reduce((t, p) => t + p.heures, 0);
  return r2(plus - moins);
}

/** Un « acquis » d'une autre période qui recouvre celle-ci : la répartition ne peut pas être saisie deux fois. */
export const autrePeriode = (mouvements: Mouvement[], du: string, au: string) =>
  mouvements.find((m) => m.nature === "acquis" && m.periode_du && m.periode_au && !(m.periode_du === du && m.periode_au === au) && m.periode_du <= au && m.periode_au >= du) ?? null;

export type LigneHistorique = { date: string; libelle: string; heures: number; note: string | null; id: string | null };
const fr = (j: string) => `${j.slice(8, 10)}/${j.slice(5, 7)}/${j.slice(0, 4)}`;
/** Historique lisible, du plus récent au plus ancien : mouvements, et repos pris regroupé par absence. */
export function historique(mouvements: Mouvement[], absences: { date_debut: string; date_fin: string; prises: Prise[] }[]): LigneHistorique[] {
  const d = depart(mouvements);
  const lignes: LigneHistorique[] = mouvements.map((m) => ({
    id: m.id, date: m.date_effet, heures: Number(m.heures), note: m.note ?? null,
    libelle: m.nature === "initial" ? "Solde de départ" : m.nature === "correction" ? "Correction" : `Heures mises en repos, du ${fr(m.periode_du ?? "")} au ${fr(m.periode_au ?? "")}`,
  }));
  for (const a of absences) {
    const h = r2(a.prises.filter((p) => d !== null && p.jour > d).reduce((t, p) => t + p.heures, 0));
    if (h > 0) lignes.push({ id: null, date: a.date_debut, heures: -h, note: null, libelle: a.date_debut === a.date_fin ? `Repos pris le ${fr(a.date_debut)}` : `Repos pris du ${fr(a.date_debut)} au ${fr(a.date_fin)}` });
  }
  return lignes.sort((x, y) => y.date.localeCompare(x.date));
}
