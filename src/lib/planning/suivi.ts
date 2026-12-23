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
export function totauxSuivi(jours: JourSuivi[], coutHeure: number, coutParJour?: Record<string, number>): TotauxSuivi {
  const coutDe = (j: JourSuivi) => (coutParJour ? coutParJour[j.date] ?? 0 : j.heures * coutHeure);
  const heures = arrondi(jours.reduce((t, j) => t + j.heures, 0));
  const avecVentes = jours.filter((j) => j.ca !== null);
  const ca = avecVentes.length ? arrondi(avecVentes.reduce((t, j) => t + (j.ca ?? 0), 0)) : null;
  const heuresVendues = avecVentes.reduce((t, j) => t + j.heures, 0);
  return {
    heures,
    heuresValidees: arrondi(jours.reduce((t, j) => t + j.heuresValidees, 0)),
    ca,
    productivite: ca !== null && heuresVendues > 0 ? arrondi(ca / heuresVendues, 1) : null,
    cout: Math.round(jours.reduce((t, j) => t + coutDe(j), 0)),
    ratio: ca !== null && ca > 0 && heuresVendues > 0 ? arrondi((avecVentes.reduce((t, j) => t + coutDe(j), 0) * 100) / ca, 1) : null,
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

export type ContratCout = { employe_id: string; remuneration: number | null; heures_semaine: number | null; jours_semaine: number | null; mesure_temps: string | null; actif: boolean | null; date_debut: string | null };
/** Coût chargé d'une personne : à l'heure, ou à la journée travaillée pour un forfait jour */
export type TauxPersonne = { horaire: number } | { jour: number };

/**
 * Taux chargé de chaque personne d'après son contrat (brut mensuel) : brut × (1 + cotisations) rapporté aux
 * heures mensuelles du contrat (heures par semaine × 52 / 12), ou aux jours du mois pour un forfait jour.
 * Contrat retenu : l'actif, sinon le plus récent. Sans rémunération ou sans durée : pas de taux.
 */
export function tauxParPersonne(contrats: ContratCout[], cotisationsPct: number): Record<string, TauxPersonne> {
  const retenu = new Map<string, ContratCout>();
  for (const c of [...contrats].sort((a, b) => Number(!!b.actif) - Number(!!a.actif) || (b.date_debut ?? "").localeCompare(a.date_debut ?? ""))) if (!retenu.has(c.employe_id)) retenu.set(c.employe_id, c);
  const taux: Record<string, TauxPersonne> = {};
  for (const [id, c] of retenu) {
    const charge = (Number(c.remuneration) || 0) * (1 + cotisationsPct / 100);
    if (charge <= 0) continue;
    if (c.mesure_temps === "forfait_jour") { const jours = ((Number(c.jours_semaine) || 5) * 52) / 12; taux[id] = { jour: charge / jours }; continue; }
    const heures = ((Number(c.heures_semaine) || 0) * 52) / 12;
    if (heures > 0) taux[id] = { horaire: charge / heures };
  }
  return taux;
}

/**
 * Coût de l'équipe jour par jour, au taux de chaque personne. Une personne sans taux est comptée au taux
 * moyen de l'établissement et listée dans `auTauxMoyen`.
 */
export function coutParContrat(shifts: ShiftPlan[], taux: Record<string, TauxPersonne>, coutHeureMoyen: number): { parJour: Record<string, number>; auTauxMoyen: string[] } {
  const parJour: Record<string, number> = {}, auTauxMoyen = new Set<string>(), forfaits = new Set<string>();
  for (const s of shifts) {
    const t = taux[s.employe_id];
    let cout: number;
    if (!t) { auTauxMoyen.add(s.employe_id); cout = heuresComptees(s) * coutHeureMoyen; }
    else if ("jour" in t) { const cle = `${s.employe_id}|${s.date}`; cout = forfaits.has(cle) ? 0 : t.jour; forfaits.add(cle); }
    else cout = heuresComptees(s) * t.horaire;
    parJour[s.date] = (parJour[s.date] ?? 0) + cout;
  }
  return { parJour, auTauxMoyen: [...auTauxMoyen] };
}

export type MoisPaie = { mois: string; masse: number | null; ca: number | null; ratio: number | null; partielle: boolean };

/**
 * Paie réelle des derniers mois (écritures de paie, charges comprises) rapportée aux ventes hors taxe.
 * `masse` vaut null tant que la paie du mois n'est pas connue ; le ratio demande les deux chiffres.
 * La paie d'un mois est écrite le mois suivant : tant que ce mois suivant n'est pas fini (`moisCourant`),
 * elle est partielle (les cotisations arrivent après les salaires) et ne donne pas de ratio.
 */
export function paieDesMois(mois: string[], masses: Record<string, number | null | undefined>, ventes: Record<string, number | undefined>, moisCourant: string): MoisPaie[] {
  const suivant = (m: string) => { const [a, mm] = m.split("-").map(Number); return mm === 12 ? `${a + 1}-01` : `${a}-${String(mm + 1).padStart(2, "0")}`; };
  return mois.map((m) => {
    const masse = masses[m] != null && (masses[m] as number) > 0 ? Math.round(masses[m] as number) : null;
    const ca = ventes[m] != null && (ventes[m] as number) > 0 ? Math.round(ventes[m] as number) : null;
    const partielle = masse !== null && suivant(m) >= moisCourant;
    return { mois: m, masse, ca, ratio: masse !== null && ca !== null && !partielle ? arrondi((masse * 100) / ca, 1) : null, partielle };
  });
}

/** 1234.5 → « 1 235 € » */
export const euros = (n: number) => `${Math.round(n).toLocaleString("fr-FR")} €`;
