import { VENUS, type StatutResa } from "@/lib/reservations";

/**
 * L'absence en cours d'un client (25/12/2026, demande de Paul) : son dernier no-show, tant qu'il n'est pas revenu depuis.
 * Elle se calcule à chaque lecture, rien n'est écrit sur la fiche : corriger un no-show par erreur, ou asseoir le client,
 * l'efface tout seul. Seules les réservations du cahier comptent (l'ancien outil n'a pas donné les dates).
 */
export type Absence = { jour: string; heure: string };
type Quand = { jour: string; heure: string };
const cle = (r: Quand) => `${r.jour} ${String(r.heure).slice(0, 5)}`;
const derniere = <T extends Quand>(l: readonly T[]): T | null => l.reduce<T | null>((m, r) => (!m || cle(r) > cle(m) ? r : m), null);

/** `aujourdhui` (Paris) : un no-show déplacé à une date à venir n'en est pas encore un */
export function absenceEnCours(absences: readonly Quand[], venues: readonly Quand[], aujourdhui: string): Absence | null {
  const a = derniere(absences.filter((r) => r.jour <= aujourdhui)), v = derniere(venues);
  return a && (!v || cle(v) < cle(a)) ? { jour: a.jour, heure: String(a.heure).slice(0, 5) } : null;
}
/** La même, depuis des réservations de tous états */
export const absenceDe = (resas: readonly (Quand & { statut: string })[], aujourdhui: string): Absence | null =>
  absenceEnCours(resas.filter((r) => r.statut === "no_show"), resas.filter((r) => VENUS.includes(r.statut as StatutResa)), aujourdhui);
/** Celle à montrer sur une réservation : manquée avant elle, et seulement si le client y est attendu ou venu (ni annulée, ni manquée elle-même) */
export const absenceAvant = (a: Absence | null | undefined, r: Quand & { statut: string }): Absence | null =>
  a && r.statut !== "no_show" && r.statut !== "annulee" && cle(a) < cle(r) ? a : null;
/** « 12/12 », pour la pastille */
export const jourCourt = (a: Absence): string => `${a.jour.slice(8)}/${a.jour.slice(5, 7)}`;

/** « samedi 12 décembre », avec l'année si ce n'est pas celle en cours */
const jourDit = (jour: string, aujourdhui: string) => new Date(`${jour}T12:00:00`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", ...(jour.slice(0, 4) === aujourdhui.slice(0, 4) ? {} : { year: "numeric" }) });
export const absenceEnClair = (a: Absence, aujourdhui: string): string => `N'est pas venu le ${jourDit(a.jour, aujourdhui)}. Aucune venue notée depuis.`;
