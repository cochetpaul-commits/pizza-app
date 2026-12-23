/**
 * Heures de nuit et dimanches travaillés (20/12/2026), pour la préparation de paie.
 * - Nuit : temps passé entre 22 h et 7 h, sur les heures réelles d'un service validé, sinon les heures
 *   prévues. Une pause dont l'heure est connue et qui tombe dans la plage est retirée.
 * - Dimanche travaillé : un service daté du dimanche, ou un service du samedi qui finit après minuit.
 */
import { normaliserPauses } from "./pauses";

export const NUIT_DEBUT = 22, NUIT_FIN = 7;

type Service = {
  date: string; heure_debut: string; heure_fin: string; statut?: string | null;
  heures_reelles_debut?: string | null; heures_reelles_fin?: string | null; pauses?: unknown;
};

const min = (h: string) => Number(h.slice(0, 2)) * 60 + Number(h.slice(3, 5));
const r2 = (n: number) => Math.round(n * 100) / 100;
/** Les plages de nuit sur deux jours, en minutes depuis minuit du jour du service. */
const PLAGES: [number, number][] = [[0, NUIT_FIN * 60], [NUIT_DEBUT * 60, 1440 + NUIT_FIN * 60], [1440 + NUIT_DEBUT * 60, 2880]];
const dansNuit = (a: number, b: number) => PLAGES.reduce((t, [x, y]) => t + Math.max(0, Math.min(b, y) - Math.max(a, x)), 0);

/** Début et fin retenus pour la paie, en minutes depuis minuit du jour du service (la fin dépasse 1440 après minuit). */
export function bornesService(s: Service): { debut: number; fin: number; hDebut: string; hFin: string } {
  const reel = s.statut === "validé" && !!s.heures_reelles_debut && !!s.heures_reelles_fin;
  const hDebut = (reel ? s.heures_reelles_debut! : s.heure_debut).slice(0, 5), hFin = (reel ? s.heures_reelles_fin! : s.heure_fin).slice(0, 5);
  const debut = min(hDebut); let fin = min(hFin);
  if (fin <= debut) fin += 1440;
  return { debut, fin, hDebut, hFin };
}

/** Heures passées dans la plage de nuit, pauses horodatées déduites. */
export function heuresNuit(s: Service): number {
  const { debut, fin } = bornesService(s);
  let m = dansNuit(debut, fin);
  for (const p of normaliserPauses(s.pauses)) {
    let a = min(p.debut); if (a < debut) a += 1440;
    let b = min(p.fin); while (b <= a) b += 1440;
    m -= dansNuit(Math.max(a, debut), Math.min(b, fin));
  }
  return r2(Math.max(0, m) / 60);
}

export type DetailNuit = { date: string; debut: string; fin: string; heures: number };
/** Les services de la période qui touchent la nuit, du plus ancien au plus récent. */
export function detailNuit(shifts: Service[], du: string, au: string): DetailNuit[] {
  return shifts.filter((s) => s.date >= du && s.date <= au)
    .map((s) => { const b = bornesService(s); return { date: s.date, debut: b.hDebut, fin: b.hFin, heures: heuresNuit(s) }; })
    .filter((d) => d.heures > 0).sort((a, b) => a.date.localeCompare(b.date) || a.debut.localeCompare(b.debut));
}

const jourSemaine = (j: string) => new Date(`${j}T12:00:00Z`).getUTCDay();
const lendemain = (j: string) => new Date(Date.parse(`${j}T12:00:00Z`) + 86400000).toISOString().slice(0, 10);

/** Les dimanches travaillés de la période : service du dimanche, ou service du samedi fini après minuit. */
export function dimanchesTravailles(shifts: Service[], du: string, au: string): string[] {
  const jours = new Set<string>();
  for (const s of shifts) {
    const d = jourSemaine(s.date);
    if (d === 0) jours.add(s.date);
    else if (d === 6 && bornesService(s).fin > 1440) jours.add(lendemain(s.date));
  }
  return [...jours].filter((j) => j >= du && j <= au).sort();
}
