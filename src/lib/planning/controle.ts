import { hhmm, type ShiftPlan } from "@/lib/planning/semaine";

/**
 * Contrôle du jour (18/12/2026) : pour chaque service, ce qui était prévu, ce qui a été pointé, et les heures
 * réelles proposées au responsable avant validation.
 * Règle de proposition, reprise de Combo : une arrivée pointée en avance ne compte pas (on garde l'heure prévue),
 * une arrivée en retard compte ; le départ pointé est repris tel quel. Sans pointage, on propose le planning.
 * Ce n'est qu'une proposition : le responsable corrige avant de valider.
 */
export type Pointe = { arrivee: string | null; depart: string | null };
export type LignePointage = { shift_id: string | null; type: string; horodatage: string };

const FORMAT = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit", hour12: false });
/** Heure de Paris (HH:MM) d'un horodatage. */
export const heureParis = (iso: string) => FORMAT.format(new Date(iso)).replace("h", ":").slice(0, 5);

/** Par service : la première arrivée et le dernier départ pointés. */
export function pointesParShift(lignes: LignePointage[]): Map<string, Pointe> {
  const out = new Map<string, Pointe>();
  for (const l of [...lignes].sort((a, b) => a.horodatage.localeCompare(b.horodatage))) {
    if (!l.shift_id) continue;
    const p = out.get(l.shift_id) ?? { arrivee: null, depart: null };
    if (l.type === "arrivee") p.arrivee ??= heureParis(l.horodatage);
    if (l.type === "depart") p.depart = heureParis(l.horodatage);
    out.set(l.shift_id, p);
  }
  return out;
}

const min = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
export type Reel = { debut: string; fin: string; pause: number };

export function reelPropose(s: ShiftPlan, pointe: Pointe | undefined): Reel & { origine: "valide" | "pointage" | "planning" } {
  const prevu = { debut: hhmm(s.heure_debut), fin: hhmm(s.heure_fin), pause: s.pause_minutes ?? 0 };
  if (s.statut === "validé" && s.heures_reelles_debut && s.heures_reelles_fin) return { debut: hhmm(s.heures_reelles_debut), fin: hhmm(s.heures_reelles_fin), pause: s.pause_reelle_minutes ?? prevu.pause, origine: "valide" };
  if (!pointe?.arrivee && !pointe?.depart) return { ...prevu, origine: "planning" };
  // En avance de moins de 4 h : on garde l'heure prévue. (Au-delà, c'est un service qui a changé d'horaire.)
  const avance = pointe.arrivee ? min(prevu.debut) - min(pointe.arrivee) : 0;
  const debut = pointe.arrivee && !(avance >= 0 && avance < 240) ? pointe.arrivee : prevu.debut;
  return { debut, fin: pointe.depart ?? prevu.fin, pause: prevu.pause, origine: "pointage" };
}

/** Durée retenue en heures, pause déduite ; un service peut finir après minuit. */
export function dureeReelle(r: Reel): number {
  const brut = (min(r.fin) - min(r.debut) + 1440) % 1440;
  return Math.max(0, Math.round(((brut - r.pause) / 60) * 100) / 100);
}
export const reelValide = (r: Reel) => /^\d{2}:\d{2}$/.test(r.debut) && /^\d{2}:\d{2}$/.test(r.fin) && r.debut !== r.fin && r.pause >= 0 && dureeReelle(r) > 0;

export type EtatControle = "valide" | "en_cours" | "a_traiter" | "a_venir";
export function etatControle(s: ShiftPlan, jour: string, heure: string): EtatControle {
  if (s.statut === "validé") return "valide";
  if (s.date > jour) return "a_venir";
  if (s.date < jour) return "a_traiter";
  const d = hhmm(s.heure_debut), f = hhmm(s.heure_fin);
  if (heure < d) return "a_venir";
  // Un service qui passe minuit est encore en cours jusqu'à la fin de la journée
  return f > d && heure >= f ? "a_traiter" : "en_cours";
}
export const LIBELLE_ETAT: Record<EtatControle, string> = { valide: "Validé", en_cours: "En cours", a_traiter: "À traiter", a_venir: "À venir" };

/** Écart en minutes entre l'heure pointée et l'heure prévue (positif = après). */
export const ecartPointe = (pointe: string | null, prevu: string) => (pointe ? min(pointe) - min(hhmm(prevu)) : null);
