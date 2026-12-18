import { calculerBilanSemaine, type ContratInput, type ShiftInput } from "@/hooks/useConventionLegale";

/**
 * Planning de la semaine (module Planning, étape 1, 17/12/2026) : dates, durées, compteurs et alertes.
 * Logique pure, sans React ni Supabase, pour pouvoir la tester.
 */

export type ShiftPlan = {
  /** « combo » : shift recopié de Combo ; « app » ou absent : créé dans l'appli */
  source?: string | null;
  id: string;
  employe_id: string;
  poste_id: string | null;
  date: string; // AAAA-MM-JJ
  heure_debut: string; // HH:MM ou HH:MM:SS
  heure_fin: string;
  pause_minutes: number | null;
  note: string | null;
  statut: string; // brouillon | publié | validé
  /** Horaires réels d'un service validé (pointage ou correction du responsable) */
  heures_reelles_debut?: string | null;
  heures_reelles_fin?: string | null;
  pause_reelle_minutes?: number | null;
  /** Pauses à heure choisie [{ debut, fin }] et repas (codes de nature), tels que la base les renvoie */
  pauses?: unknown;
  repas?: unknown;
};

export type AlertePlan = { type: "amplitude" | "repos" | "journee" | "semaine"; date: string; libelle: string; detail: string };

const JOUR_MS = 86400000;
const iso = (d: Date) => `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
const enDate = (jour: string) => new Date(`${jour}T00:00:00Z`);

export function ajouterJours(jour: string, n: number): string {
  return iso(new Date(enDate(jour).getTime() + n * JOUR_MS));
}

/** Lundi de la semaine qui contient ce jour */
export function lundiDe(jour: string): string {
  const d = enDate(jour);
  const decalage = (d.getUTCDay() + 6) % 7;
  return ajouterJours(jour, -decalage);
}

/** Les sept jours, du lundi au dimanche */
export function joursSemaine(lundi: string): string[] {
  return Array.from({ length: 7 }, (_, i) => ajouterJours(lundi, i));
}

/** Jour de la semaine façon JavaScript : 0 dimanche … 6 samedi (comme etablissements.jours_fermeture) */
export function jourSemaine(jour: string): number {
  return enDate(jour).getUTCDay();
}

/** Numéro de semaine ISO */
export function numeroSemaine(jour: string): number {
  const d = enDate(jour);
  const jeudi = new Date(d.getTime() + (3 - ((d.getUTCDay() + 6) % 7)) * JOUR_MS);
  const debutAnnee = Date.UTC(jeudi.getUTCFullYear(), 0, 1);
  return Math.ceil(((jeudi.getTime() - debutAnnee) / JOUR_MS + 1) / 7);
}

/** « 10:00:00 » → « 10:00 » */
export const hhmm = (t: string) => t.slice(0, 5);

const minutes = (t: string) => {
  const [h, m] = t.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
};

/** Durée brute en minutes ; un shift qui finit après minuit est compté sur le lendemain */
export function dureeBruteMinutes(debut: string, fin: string): number {
  let d = minutes(fin) - minutes(debut);
  if (d <= 0) d += 24 * 60;
  return d;
}

/** Heures nettes d'un shift (pause déduite) */
export function heuresNettes(s: Pick<ShiftPlan, "heure_debut" | "heure_fin" | "pause_minutes">): number {
  return Math.max(0, dureeBruteMinutes(s.heure_debut, s.heure_fin) - (s.pause_minutes ?? 0)) / 60;
}

const aDuReel = (s: ShiftPlan) => s.statut === "validé" && !!s.heures_reelles_debut && !!s.heures_reelles_fin;

/**
 * Heures comptées dans le compteur de la semaine : les heures réelles d'un service validé, sinon les
 * heures planifiées. C'est la règle de Combo (contrat | heures | absence | écart).
 */
export function heuresComptees(s: ShiftPlan): number {
  if (!aDuReel(s)) return heuresNettes(s);
  return Math.max(0, dureeBruteMinutes(s.heures_reelles_debut!, s.heures_reelles_fin!) - (s.pause_reelle_minutes ?? s.pause_minutes ?? 0)) / 60;
}

/** Écart en minutes entre le réel et le planifié d'un service validé (null s'il n'est pas validé). */
export function ecartReelMinutes(s: ShiftPlan): number | null {
  return aDuReel(s) ? Math.round((heuresComptees(s) - heuresNettes(s)) * 60) : null;
}

/** +25 → « +25 mn », −70 → « −1 h 10 » */
export function formatEcartMinutes(m: number): string {
  const a = Math.abs(m);
  return `${m < 0 ? "−" : "+"}${a >= 60 ? `${Math.floor(a / 60)} h${a % 60 ? ` ${String(a % 60).padStart(2, "0")}` : ""}` : `${a} mn`}`;
}

/** 4.5 → « 4 h 30 », 5 → « 5 h » */
export function formatDuree(heures: number): string {
  const total = Math.round(heures * 60);
  const h = Math.floor(Math.abs(total) / 60);
  const m = Math.abs(total) % 60;
  return `${total < 0 ? "−" : ""}${h} h${m ? ` ${String(m).padStart(2, "0")}` : ""}`;
}

const versInput = (s: ShiftPlan): ShiftInput => ({ date: s.date, heure_debut: hhmm(s.heure_debut), heure_fin: hhmm(s.heure_fin), pause_minutes: s.pause_minutes ?? 0 });

const TYPES: Record<string, AlertePlan["type"]> = { amplitude_max: "amplitude", repos_insuffisant: "repos", duree_max_jour: "journee", duree_max_semaine: "semaine" };
const MOTS: Record<AlertePlan["type"], string> = { amplitude: "Amplitude", repos: "Repos", journee: "Journée", semaine: "Semaine" };

/**
 * Heures et alertes légales d'une personne sur la semaine.
 * `shifts` : ses shifts du lundi au dimanche. `veille` : ses shifts du dimanche précédent,
 * pour contrôler le repos entre ce dimanche et le lundi.
 */
export function bilanPersonne(shifts: ShiftPlan[], veille: ShiftPlan[], contrat: ContratInput, employeId: string): { heures: number; alertes: AlertePlan[] } {
  const bilan = calculerBilanSemaine(shifts.map(versInput), contrat, employeId);
  const brutes = [...bilan.alertes];
  if (veille.length > 0) {
    const lundi = shifts.length > 0 ? shifts.map((s) => s.date).sort()[0] : null;
    const lendemain = ajouterJours(veille[0].date, 1);
    if (lundi === lendemain) {
      const pont = calculerBilanSemaine([...veille, ...shifts.filter((s) => s.date === lendemain)].map(versInput), contrat, employeId);
      brutes.push(...pont.alertes.filter((a) => a.type === "repos_insuffisant"));
    }
  }
  const alertes = brutes.map((a) => {
    const type = TYPES[a.type] ?? "journee";
    return { type, date: a.date, libelle: `${MOTS[type]} ${formatDuree(a.valeur_constatee)}`, detail: a.message };
  });
  return { heures: shifts.reduce((t, s) => t + heuresComptees(s), 0), alertes };
}

/** Pause proposée à la création : celle de l'établissement dès que le shift atteint la durée minimale */
export function pauseProposee(debut: string, fin: string, reglage: { pause_defaut_minutes?: number | null; duree_min_shift_pause?: string | null; pause_auto_creation?: boolean | null }): number {
  if (reglage.pause_auto_creation === false) return 0;
  const seuil = reglage.duree_min_shift_pause ? minutes(reglage.duree_min_shift_pause) : 180;
  return dureeBruteMinutes(debut, fin) >= seuil ? (reglage.pause_defaut_minutes ?? 0) : 0;
}

/** Deux shifts d'une même personne le même jour se chevauchent-ils ? */
export function seChevauchent(a: Pick<ShiftPlan, "heure_debut" | "heure_fin">, b: Pick<ShiftPlan, "heure_debut" | "heure_fin">): boolean {
  const a1 = minutes(a.heure_debut), a2 = a1 + dureeBruteMinutes(a.heure_debut, a.heure_fin);
  const b1 = minutes(b.heure_debut), b2 = b1 + dureeBruteMinutes(b.heure_debut, b.heure_fin);
  return a1 < b2 && b1 < a2;
}

/** État de publication de la semaine */
export function etatSemaine(shifts: ShiftPlan[]): "vide" | "brouillon" | "modifie" | "publie" {
  if (shifts.length === 0) return "vide";
  const brouillons = shifts.filter((s) => s.statut === "brouillon").length;
  if (brouillons === 0) return "publie";
  return brouillons === shifts.length ? "brouillon" : "modifie";
}
