/**
 * Soldes de congés payés (18/12/2026).
 * Règles : 2,5 jours ouvrables acquis par mois (30 par an), période du 1er juin au 31 mai. Un congé se décompte en
 * jours ouvrables : du lundi au samedi, hors dimanches et jours fériés (c'est ainsi que les congés sont posés dans
 * Combo : du lundi au samedi). Les jours pris sont retirés d'abord du reliquat N-1, puis de l'acquis N.
 * Le point de départ fiable est la « reprise » : les soldes lus sur un bulletin de paie à une date donnée.
 * Sans reprise, le calcul part de l'entrée (au plus tôt du début de la période précédente) et reste une estimation.
 */
export type AbsenceCP = { date_debut: string; date_fin: string; nb_jours?: number | null };
export type Reprise = { date: string; n1: number; n: number };
export type SoldeCP = {
  /** reliquat de la période précédente, à aujourd'hui */
  n1: number;
  /** acquis de la période en cours, moins ce qui a déjà été pris dessus */
  n: number;
  /** n1 + n */
  solde: number;
  /** jours pris depuis le 1er juin de la période en cours */
  pris: number;
  /** jours de congés validés, pas encore passés */
  aVenir: number;
  /** solde une fois les congés à venir pris (sans compter ce qui sera acquis d'ici là) */
  apres: number;
  estime: boolean;
  periodeDebut: string;
  periodeFin: string;
};

const JOUR = 86400000;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const date = (j: string) => new Date(`${j}T12:00:00Z`);
const plus = (j: string, n: number) => iso(new Date(date(j).getTime() + n * JOUR));
const arrondi = (n: number) => Math.round(n * 100) / 100;

/** Les onze jours fériés français d'une année. */
export function joursFeries(annee: number): Set<string> {
  const a = annee % 19, b = Math.floor(annee / 100), c = annee % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mois = Math.floor((h + l - 7 * m + 114) / 31), jour = ((h + l - 7 * m + 114) % 31) + 1;
  const paques = iso(new Date(Date.UTC(annee, mois - 1, jour, 12)));
  return new Set([`${annee}-01-01`, plus(paques, 1), `${annee}-05-01`, `${annee}-05-08`, plus(paques, 39), plus(paques, 50), `${annee}-07-14`, `${annee}-08-15`, `${annee}-11-01`, `${annee}-11-11`, `${annee}-12-25`]);
}
const feries = new Map<number, Set<string>>();
export function estOuvrable(j: string): boolean {
  if (date(j).getUTCDay() === 0) return false;
  const an = Number(j.slice(0, 4));
  if (!feries.has(an)) feries.set(an, joursFeries(an));
  return !feries.get(an)!.has(j);
}

/** Les jours ouvrables d'un congé, chacun avec son poids (1, ou 0,5 pour une demi-journée). */
export function joursDeConge(a: AbsenceCP): Map<string, number> {
  const out = new Map<string, number>();
  let cal = 0;
  for (let j = a.date_debut, garde = 0; j <= a.date_fin && garde < 400; j = plus(j, 1), garde++) { cal++; if (estOuvrable(j)) out.set(j, 1); }
  // Demi-journée : le nombre de jours enregistré porte un demi, et ne dépasse pas la durée du congé
  const nb = a.nb_jours == null ? null : Number(a.nb_jours);
  if (nb != null && nb % 1 !== 0 && nb <= cal && out.size) { const premier = out.keys().next().value as string; out.set(premier, 0.5); }
  return out;
}
export const joursOuvrables = (a: AbsenceCP): number => [...joursDeConge(a).values()].reduce((t, v) => t + v, 0);

/** Début (1er juin) de la période de congés qui contient ce jour. */
export function debutPeriode(j: string): string {
  const an = Number(j.slice(0, 4));
  return j >= `${an}-06-01` ? `${an}-06-01` : `${an - 1}-06-01`;
}

export function normaliserReprise(v: unknown): Reprise | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const d = String(o.date ?? ""), n1 = Number(o.n1), n = Number(o.n);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(d) || !Number.isFinite(n1) || !Number.isFinite(n)) return null;
  return { date: d, n1, n };
}

const PAR_JOUR = 30 / 365;

export function soldeConges(p: { entree: string | null; sortie?: string | null; absences: AbsenceCP[]; reprise: Reprise | null; aujourdhui: string }): SoldeCP {
  const periodeDebut = debutPeriode(p.aujourdhui);
  const periodeFin = `${Number(periodeDebut.slice(0, 4)) + 1}-05-31`;
  // Un même jour posé deux fois ne compte qu'une fois
  const pose = new Map<string, number>();
  for (const a of p.absences) for (const [j, w] of joursDeConge(a)) pose.set(j, Math.max(pose.get(j) ?? 0, w));

  const precedente = `${Number(periodeDebut.slice(0, 4)) - 1}-06-01`;
  const reprise = p.reprise && p.reprise.date <= p.aujourdhui ? p.reprise : null;
  let jour = reprise ? plus(reprise.date, 1) : p.entree && p.entree > precedente ? p.entree : precedente;
  let n1 = reprise?.n1 ?? 0, n = reprise?.n ?? 0, acquisPeriode = 0, pris = 0;
  const retirer = (w: number) => { const sur1 = Math.min(Math.max(n1, 0), w); n1 -= sur1; n -= w - sur1; };
  for (let garde = 0; jour <= p.aujourdhui && garde < 1500; jour = plus(jour, 1), garde++) {
    if (jour.slice(5) === "06-01") { n1 += n; n = 0; acquisPeriode = 0; }
    if ((!p.entree || jour >= p.entree) && (!p.sortie || jour <= p.sortie) && acquisPeriode < 30) { const g = Math.min(PAR_JOUR, 30 - acquisPeriode); n += g; acquisPeriode += g; }
    const w = pose.get(jour);
    if (w) { retirer(w); if (jour >= periodeDebut) pris += w; }
  }
  // Congés pris avant le début du calcul mais dans la période en cours : comptés dans « pris » pour l'affichage seulement
  if (reprise) for (const [j, w] of pose) if (j >= periodeDebut && j <= reprise.date) pris += w;
  let aVenir = 0;
  for (const [j, w] of pose) if (j > p.aujourdhui) aVenir += w;
  const solde = n1 + n;
  return { n1: arrondi(n1), n: arrondi(n), solde: arrondi(solde), pris: arrondi(pris), aVenir: arrondi(aVenir), apres: arrondi(solde - aVenir), estime: !reprise, periodeDebut, periodeFin };
}

/** « 12,5 j » */
export function formatJours(n: number): string {
  const v = Math.round(n * 10) / 10;
  return `${String(v).replace(".", ",")} j`;
}
