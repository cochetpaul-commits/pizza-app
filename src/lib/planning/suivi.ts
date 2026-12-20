/**
 * Tableau de bord de la semaine (20/12/2026) : heures, chiffre d'affaires, productivité et absences jour
 * par jour, puis les mouvements du mois. Les heures suivent la règle du compteur : heures réelles d'un
 * service validé, sinon heures planifiées. La productivité se lit en euros hors taxe par heure travaillée.
 */
import { ajouterJours, heuresComptees, type ShiftPlan } from "./semaine";

export type JourSuivi = { date: string; heures: number; heuresValidees: number; services: number; ca: number | null; productivite: number | null; absents: number };
export type TotauxSuivi = { heures: number; heuresValidees: number; ca: number | null; productivite: number | null; cout: number; ratio: number | null; absences: number };
export type AbsenceSuivi = { employe_id: string; date_debut: string; date_fin: string; statut?: string | null };
export type ContratSuivi = { employe_id: string; date_debut: string | null; date_fin: string | null };

const arrondi = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d;

/** Une ligne par jour, du lundi au dimanche. `ca` : chiffre d'affaires hors taxe par date (absent = pas de vente connue). */
export function suiviSemaine(lundi: string, shifts: ShiftPlan[], absences: AbsenceSuivi[], ca: Record<string, number>): JourSuivi[] {
  return Array.from({ length: 7 }, (_, i) => {
    const date = ajouterJours(lundi, i);
    const duJour = shifts.filter((s) => s.date === date);
    const heures = arrondi(duJour.reduce((t, s) => t + heuresComptees(s), 0));
    const heuresValidees = arrondi(duJour.filter((s) => s.statut === "validé").reduce((t, s) => t + heuresComptees(s), 0));
    const vente = date in ca ? arrondi(ca[date]) : null;
    const absents = new Set(absences.filter((a) => a.statut !== "refuse" && a.statut !== "refusé" && a.date_debut <= date && a.date_fin >= date).map((a) => a.employe_id)).size;
    return { date, heures, heuresValidees, services: duJour.length, ca: vente, productivite: vente !== null && heures > 0 ? arrondi(vente / heures, 1) : null, absents };
  });
}

/**
 * Totaux de la semaine. La productivité et le poids de l'équipe ne portent que sur les jours qui ont
 * à la fois des ventes et des heures : un jour sans vente connue ne fait pas baisser le chiffre.
 */
export function totauxSuivi(jours: JourSuivi[], coutHeure: number): TotauxSuivi {
  const heures = arrondi(jours.reduce((t, j) => t + j.heures, 0));
  const avecVentes = jours.filter((j) => j.ca !== null);
  const ca = avecVentes.length ? arrondi(avecVentes.reduce((t, j) => t + (j.ca ?? 0), 0)) : null;
  const heuresVendues = avecVentes.reduce((t, j) => t + j.heures, 0);
  return {
    heures,
    heuresValidees: arrondi(jours.reduce((t, j) => t + j.heuresValidees, 0)),
    ca,
    productivite: ca !== null && heuresVendues > 0 ? arrondi(ca / heuresVendues, 1) : null,
    cout: Math.round(heures * coutHeure),
    ratio: ca !== null && ca > 0 && heuresVendues > 0 ? arrondi((heuresVendues * coutHeure * 100) / ca, 1) : null,
    absences: jours.reduce((t, j) => t + j.absents, 0),
  };
}

/** Entrées et sorties du mois (AAAA-MM) : première date de contrat et dernière date de fin de chaque personne. */
export function mouvementsDuMois(contrats: ContratSuivi[], mois: string): { entrees: { employe_id: string; date: string }[]; sorties: { employe_id: string; date: string }[] } {
  const parPersonne = new Map<string, ContratSuivi[]>();
  for (const c of contrats) parPersonne.set(c.employe_id, [...(parPersonne.get(c.employe_id) ?? []), c]);
  const entrees: { employe_id: string; date: string }[] = [], sorties: { employe_id: string; date: string }[] = [];
  for (const [employe_id, liste] of parPersonne) {
    const debuts = liste.map((c) => c.date_debut).filter((d): d is string => !!d).sort();
    if (debuts[0]?.startsWith(mois)) entrees.push({ employe_id, date: debuts[0] });
    // Sortie : tous les contrats ont une fin, et la plus tardive tombe dans le mois
    if (liste.every((c) => !!c.date_fin)) {
      const fin = liste.map((c) => c.date_fin as string).sort().at(-1)!;
      if (fin.startsWith(mois)) sorties.push({ employe_id, date: fin });
    }
  }
  const tri = (a: { date: string }, b: { date: string }) => a.date.localeCompare(b.date);
  return { entrees: entrees.sort(tri), sorties: sorties.sort(tri) };
}

/** 1234.5 → « 1 235 € » */
export const euros = (n: number) => `${Math.round(n).toLocaleString("fr-FR")} €`;
