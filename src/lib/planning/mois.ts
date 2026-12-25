/**
 * Vue mois du planning (19/12/2026) : pour chaque personne, ses heures jour par jour, ses absences et ses totaux.
 * Logique pure. Un mois s'écrit « AAAA-MM ».
 */
import { heuresComptees, seChevauchent, type ShiftPlan } from "@/lib/planning/semaine";

export const moisDe = (jour: string) => jour.slice(0, 7);
export const estMois = (v: unknown): v is string => typeof v === "string" && /^\d{4}-(0[1-9]|1[0-2])$/.test(v);

export function ajouterMois(mois: string, n: number): string {
  const d = new Date(Date.UTC(Number(mois.slice(0, 4)), Number(mois.slice(5, 7)) - 1 + n, 1));
  return d.toISOString().slice(0, 7);
}

/** Tous les jours du mois, « AAAA-MM-JJ ». */
export function joursDuMois(mois: string): string[] {
  const n = new Date(Date.UTC(Number(mois.slice(0, 4)), Number(mois.slice(5, 7)), 0)).getUTCDate();
  return Array.from({ length: n }, (_, i) => `${mois}-${String(i + 1).padStart(2, "0")}`);
}

const NOMS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
export const titreMois = (mois: string) => `${NOMS[Number(mois.slice(5, 7)) - 1]} ${mois.slice(0, 4)}`;

/** Sigle d'une absence dans une case : CP, MAL, ÉC, RC… */
const SIGLES: Record<string, string> = { CP: "CP", RTT: "RTT", maladie: "MAL", formation: "ÉC", repos_compensateur: "RC", ferie: "FÉR", accident_travail: "AT", maternite: "MAT", paternite: "PAT", sans_solde: "SS", retard: "RET", visite_medicale: "VM" };
export const sigleAbsence = (type: string) => SIGLES[type] ?? "ABS";

export type AbsenceMois = { employe_id: string; type: string; date_debut: string; date_fin: string; statut: string };
export type CaseMois = { heures: number; services: number; brouillon: boolean; absence: AbsenceMois | null };
export type LigneMois = { cases: Map<string, CaseMois>; heures: number; jours: number; absences: number };

/** Une personne sur le mois : une case par jour où il se passe quelque chose, et ses totaux. */
export function ligneMois(employeId: string, shifts: ShiftPlan[], absences: AbsenceMois[], jours: string[]): LigneMois {
  const cases = new Map<string, CaseMois>();
  const dans = new Set(jours);
  for (const s of shifts) {
    if (s.employe_id !== employeId || !dans.has(s.date)) continue;
    const c = cases.get(s.date) ?? { heures: 0, services: 0, brouillon: false, absence: null };
    c.heures += heuresComptees(s); c.services += 1; c.brouillon = c.brouillon || s.statut === "brouillon";
    cases.set(s.date, c);
  }
  for (const a of absences) {
    if (a.employe_id !== employeId) continue;
    for (const j of jours) {
      if (j < a.date_debut || j > a.date_fin) continue;
      const c = cases.get(j) ?? { heures: 0, services: 0, brouillon: false, absence: null };
      // Une absence validée prime sur une demande en attente le même jour
      if (!c.absence || (c.absence.statut !== "valide" && a.statut === "valide")) c.absence = a;
      cases.set(j, c);
    }
  }
  const liste = [...cases.values()];
  return { cases, heures: liste.reduce((t, c) => t + c.heures, 0), jours: liste.filter((c) => c.services > 0).length, absences: liste.filter((c) => c.absence && c.services === 0).length };
}

/** 7.5 → « 7,5 », 8 → « 8 », 4.75 → « 4,8 » : les heures d'une case, au plus court. */
export const heuresCase = (h: number) => String(Math.round(h * 10) / 10).replace(".", ",");

/**
 * Vue Mois : glisser la case d'un jour vers un autre jour ou une autre personne déplace tous les services de cette
 * case. Rend la raison du refus, ou null si le déplacement est possible.
 */
export function refusDeplacementMois(aDeplacer: ShiftPlan[], versEmploye: string, versJour: string, tous: ShiftPlan[]): string | null {
  if (aDeplacer.length === 0) return "Il n'y a aucun service à déplacer dans cette case.";
  if (aDeplacer.some((s) => s.statut === "validé")) return "Un service validé ne se déplace pas : dévalide-le d'abord.";
  const ids = new Set(aDeplacer.map((s) => s.id));
  const dejaLa = tous.filter((x) => !ids.has(x.id) && x.employe_id === versEmploye && x.date === versJour);
  if (aDeplacer.some((s) => dejaLa.some((x) => seChevauchent(x, s)))) return "Ces horaires chevauchent un service déjà prévu ce jour-là pour cette personne.";
  return null;
}
