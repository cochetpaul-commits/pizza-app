/**
 * Lecture d'une absence Combo (18/12/2026). L'API donne des horodatages : une fin à minuit est exclue
 * (un congé « du 17 à 0 h au 18 à 0 h » ne couvre que le 17), un début à midi vaut une demi-journée, et
 * `custom_value` porte les heures saisies à la main, semaine par semaine (« 2026-W51 » : 7,5).
 * Logique pure, testée.
 */

export type RestBrut = { rest_type: string; starts_at: string; ends_at: string; custom_value?: unknown };

const TYPES: Record<string, string> = {
  paid_leave: "CP",
  sick_leave: "maladie",
  unpaid_leave: "sans_solde",
  rtt: "RTT",
  public_holiday: "ferie",
  family_leave: "evenement_familial",
  work_accident: "accident_travail",
  maternity_leave: "maternite",
  paternity_leave: "paternite",
  formation: "formation",
  training: "formation",
  compensatory_rest: "repos_compensateur",
  unjustified: "absence_injustifiee",
  justified: "absence_justifiee",
  medical_visit: "visite_medicale",
  late: "retard",
};

/** Le type d'absence de l'appli pour un type Combo (« Autre congé » quand il est inconnu). */
export const typeAbsenceCombo = (restType: string) => TYPES[restType] ?? "conge_special";

/** Les repos hebdomadaires et quotidiens ne sont pas des absences. */
export const estRepos = (restType: string) => restType === "weekly_rest" || restType === "daily_rest";

const jourParis = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris" });
const heureParis = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit", hour12: false });

function minutesParis(d: Date): number {
  const [h, m] = heureParis.format(d).split(":").map(Number);
  return (h === 24 ? 0 : h) * 60 + m;
}
function veille(jour: string): string {
  const d = new Date(`${jour}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}
function lendemain(jour: string): string {
  const d = new Date(`${jour}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

/** Heures saisies à la main dans Combo, par semaine ISO (« 2026-W51 »). */
export function heuresSaisies(custom: unknown): Record<string, number> {
  const res: Record<string, number> = {};
  const blocs = Array.isArray(custom) ? custom : custom && typeof custom === "object" ? [custom] : [];
  for (const b of blocs) {
    if (!b || typeof b !== "object") continue;
    for (const [k, v] of Object.entries(b as Record<string, unknown>)) {
      if (/^\d{4}-W\d{2}$/.test(k) && typeof v === "number" && Number.isFinite(v)) res[k] = (res[k] ?? 0) + v;
    }
  }
  return res;
}

export type PeriodeRest = {
  date_debut: string;
  date_fin: string;
  /** Part de chaque jour couvert : 1, ou 0,5 pour une demi-journée. */
  parJour: Record<string, number>;
  jours: number;
  /** Heures saisies à la main dans Combo (toutes semaines), sinon null. */
  heuresSaisies: number | null;
  parSemaine: Record<string, number>;
  /** Absence de quelques heures dans une même journée : sa durée. */
  dureeHeures: number | null;
};

export function periodeRest(r: RestBrut): PeriodeRest {
  const debut = new Date(r.starts_at);
  const fin = new Date(r.ends_at);
  const date_debut = jourParis.format(debut);
  const minDebut = minutesParis(debut);
  const minFin = minutesParis(fin);
  let date_fin = jourParis.format(fin);
  const finAMinuit = minFin === 0 && date_fin > date_debut;
  if (finAMinuit) date_fin = veille(date_fin);

  const parSemaine = heuresSaisies(r.custom_value);
  const saisies = Object.values(parSemaine);
  const parJour: Record<string, number> = {};
  let dureeHeures: number | null = null;

  if (date_debut === date_fin && !finAMinuit && !(minDebut === 0 && minFin === 0)) {
    // Quelques heures dans la journée (ou une demi-journée).
    const heures = Math.max(0, (fin.getTime() - debut.getTime()) / 3_600_000);
    const demiJournee = (minDebut === 0 && minFin === 720) || (minDebut === 720 && minFin >= 1380);
    if (!demiJournee) dureeHeures = Math.round(heures * 100) / 100;
    parJour[date_debut] = heures >= 7 ? 1 : 0.5;
  } else {
    for (let j = date_debut, garde = 0; j <= date_fin && garde < 800; j = lendemain(j), garde++) parJour[j] = 1;
    if (minDebut >= 720) parJour[date_debut] = 0.5;
    if (!finAMinuit && minFin > 0 && minFin <= 720) parJour[date_fin] = 0.5;
  }

  return {
    date_debut, date_fin, parJour,
    jours: Object.values(parJour).reduce((t, v) => t + v, 0),
    heuresSaisies: saisies.length > 0 ? Math.round(saisies.reduce((t, v) => t + v, 0) * 100) / 100 : null,
    parSemaine, dureeHeures,
  };
}
