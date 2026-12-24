import {
  compte, couvertsParCreneau, creneaux, decalerJour, finPrevue, jardinDu, jourFerme, minutes, ouverture, reglesCreneau, reglesDu, serviceDe, trancheDe,
  type ReglagesResa, type Reservation, type ServiceResa, type ZoneResa,
} from "@/lib/reservations";
import { proposerTables, tablesDe, type FiltrePlan, type PlanSalle } from "@/lib/reservationsPlan";

/**
 * Moteur de disponibilité de la réservation en ligne (23/12/2026). Règles pures : ce module dit si une demande
 * venue du site peut être acceptée, sur quelle table, et dans quel état. Il ne sert qu'aux demandes en ligne ;
 * au téléphone, l'équipe reste libre (le cahier prévient, il ne refuse pas).
 * Il ne garantit pas à lui seul que deux demandes arrivées au même instant ne prennent pas la même table :
 * cela se joue à l'enregistrement, qui doit relire et écrire d'un seul tenant.
 */
export type Demande = { jour: string; heure: string; couverts: number; /** La réponse du client à la question du jardin ; false : il n'en veut pas */ jardin?: boolean | null };
export type ContexteDispo = {
  reglages: ReglagesResa;
  plan: PlanSalle;
  /** Les réservations du jour demandé */
  liste: Reservation[];
  /** L'instant de la demande, à l'heure de Paris */
  maintenant: { jour: string; heure: string };
};
export type Refus = "passe" | "trop_tot" | "ferme" | "hors_creneau" | "pas_en_ligne" | "trop_tard" | "trop_nombreux" | "creneau_plein" | "complet";
export type Reponse =
  | { ok: true; service: ServiceResa; statut: "confirmee" | "en_attente"; tables: string[]; zone: ZoneResa; fin: string }
  | { ok: false; refus: Refus; message: string };

const non = (refus: Refus, message: string): Reponse => ({ ok: false, refus, message });

/** Une table que le site peut proposer : dans une zone ouverte en ligne sur ce service, elle-même en ligne, et pas au jardin quand il est fermé ce jour-là (réglage, saison ou pluie annoncée : voir jardinDu) */
export const tableEnLigne = (jour: string, service: ServiceResa, reglages: ReglagesResa) => {
  const jardin = jardinDu(jour, service, reglages).ouvert;
  return (t: { enLigne: boolean }, s: { zone: ZoneResa }) => t.enLigne && reglages.enLigne.zones[service][s.zone] === "en_ligne" && (s.zone !== "jardin" || jardin);
};
/** Ce que le site peut proposer : les tables en ligne, et les groupes de tables en ligne dont toutes les tables le sont aussi */
export const filtreEnLigne = (jour: string, service: ServiceResa, reglages: ReglagesResa): FiltrePlan => ({ table: tableEnLigne(jour, service, reglages), groupe: (g) => g.enLigne });

/**
 * Les réservations du jour, celles qui n'ont pas encore de table étant placées là où l'équipe les mettrait : sans cela,
 * une salle pleine de réservations non placées paraîtrait vide au site. Celles qui ne tiennent nulle part restent sans table.
 */
export function avecPlacees(c: ContexteDispo): Reservation[] {
  const liste = c.liste.filter((x) => tablesDe(x.table_label).length > 0);
  const aPlacer = c.liste.filter((x) => tablesDe(x.table_label).length === 0 && compte(x) && x.statut !== "terminee").sort((a, b) => a.heure.localeCompare(b.heure));
  for (const x of aPlacer) {
    // L'équipe les placera à la main, au besoin en réunissant des tables hors des groupes définis : on leur garde cette place
    // Notée « jardin » un service où le jardin est fermé (réglage, saison, pluie annoncée) : l'équipe la mettra à l'abri,
    // c'est donc là qu'on lui garde sa place. Sans cela le site croirait l'intérieur plus libre qu'il ne l'est.
    const zone = x.zone === "jardin" && !jardinDu(x.jour, x.service, c.reglages).ouvert ? null : x.zone;
    // Rien d'ouvert à son heure : l'équipe la mettra quand même quelque part, sur une table fermée à cette heure-là
    const situer = (horsHeures: boolean) => proposerTables(c.plan, liste, x, c.reglages, { zone, voisines: true, horsHeures }) ?? (zone ? proposerTables(c.plan, liste, x, c.reglages, { voisines: true, horsHeures }) : null);
    const p = situer(false) ?? (c.reglages.heuresTables.length > 0 ? situer(true) : null);
    if (p) liste.push({ ...x, table_label: p.tables.join(" + ") });
  }
  return liste;
}

/** La réponse à une demande en ligne : acceptée (confirmée ou en attente d'une réponse du restaurant) ou refusée, avec la raison */
export function repondre(d: Demande, c: ContexteDispo): Reponse {
  const { reglages: r, maintenant } = c;
  if (!Number.isInteger(d.couverts) || d.couverts < 1) return non("trop_nombreux", "Indiquez le nombre de personnes.");
  if (d.jour < maintenant.jour || (d.jour === maintenant.jour && d.heure <= maintenant.heure)) return non("passe", "Cet horaire est passé.");
  if (d.jour > decalerJour(maintenant.jour, r.enLigne.avanceMaxJours)) return non("trop_tot", "Les réservations ne sont pas encore ouvertes pour cette date.");
  const service = serviceDe(d.heure), o = ouverture(d.jour, service, r);
  if (!o.ouvert) return non("ferme", jourFerme(d.jour, r) ? "Le restaurant est fermé à cette date." : `Le restaurant est fermé ce jour-là pour le service du ${service}.`);
  if (!creneaux(service, r, d.jour).includes(d.heure)) return non("hors_creneau", "Cet horaire n'est pas proposé.");
  const regles = reglesCreneau(d.jour, service, d.heure, r);
  if (!regles.enLigne) return non("pas_en_ligne", "Cet horaire se réserve par téléphone.");
  // La réservation en ligne s'arrête tant de minutes avant le début du service, la veille comprise si le délai est long
  const joursEcart = Math.round((Date.parse(`${d.jour}T12:00:00Z`) - Date.parse(`${maintenant.jour}T12:00:00Z`)) / 86400000);
  if (joursEcart * 1440 + minutes(reglesDu(d.jour, service, r).debut) - minutes(maintenant.heure) < r.enLigne.delaiMinutes) return non("trop_tard", "Il est trop tard pour réserver ce service en ligne. Appelez-nous.");
  if (regles.maxResa != null && d.couverts > regles.maxResa) return non("trop_nombreux", "Pour un groupe de cette taille à cet horaire, appelez-nous.");
  const deja = couvertsParCreneau(c.liste, d.jour).get(d.heure) ?? 0;
  if (regles.maxCouverts != null && deja + d.couverts > regles.maxCouverts) return non("creneau_plein", "Cet horaire est complet.");
  const pour = { jour: d.jour, service, heure: d.heure, couverts: d.couverts };
  const liste = avecPlacees(c), filtre = filtreEnLigne(d.jour, service, r);
  // « Non » au jardin : une table à l'abri d'abord ; le jardin seulement s'il ne reste que lui, comme l'horaire affiché libre
  const aLAbri: FiltrePlan = { ...filtre, table: (t, s) => s.zone !== "jardin" && filtre.table(t, s) };
  const place = (d.jardin === false ? proposerTables(c.plan, liste, pour, r, { filtre: aLAbri, maintenant }) : null) ?? proposerTables(c.plan, liste, pour, r, { filtre, maintenant });
  if (!place) return non("complet", "Il ne reste plus de table à cet horaire.");
  const auto = r.enLigne.confirmationAuto;
  return {
    ok: true, service, tables: place.tables, zone: place.zone, statut: auto == null || d.couverts <= auto ? "confirmee" : "en_attente",
    fin: finPrevue(d.heure, regles.durees[trancheDe(d.couverts)]),
  };
}

/** Les horaires qu'on peut proposer en ligne pour un jour et un nombre de personnes, et rien d'autre */
export function creneauxLibres(jour: string, couverts: number, c: ContexteDispo): { service: ServiceResa; heure: string; statut: "confirmee" | "en_attente" }[] {
  const libres: { service: ServiceResa; heure: string; statut: "confirmee" | "en_attente" }[] = [];
  for (const service of ["midi", "soir"] as ServiceResa[]) {
    if (!ouverture(jour, service, c.reglages).ouvert) continue;
    for (const heure of creneaux(service, c.reglages, jour)) {
      const rep = repondre({ jour, heure, couverts }, c);
      if (rep.ok) libres.push({ service, heure, statut: rep.statut });
    }
  }
  return libres;
}
