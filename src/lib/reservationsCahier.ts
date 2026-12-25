import {
  LIBELLE_STATUT, afficherTelephone, compte, jardinDu, nomComplet, ouverture, placesOuvertes, reglesCreneau, serviceDe, zoneComptee,
  type Capacites, type ReglagesResa, type Reservation, type ServiceResa, type StatutResa,
} from "@/lib/reservations";
import { cleEtiquette } from "@/lib/reservationsEtiquettes";
import { couvertsPresents, type Maintenant } from "@/lib/reservationsPlan";
import { COMPTEUR_DE, nouveauxClients, type Compteur } from "@/lib/reservationsPrise";

/**
 * Ce que la page du cahier montre (24/12/2026) : le service à l'écran, les onglets qui filtrent la liste, la recherche, les
 * créneaux et leurs chiffres, le mois du calendrier. Du calcul seulement ; l'écran est dans Cahier.tsx et ListeCahier.tsx.
 */

/**
 * Le service montré tant que personne n'en a choisi un : celui de l'heure qu'il est pour aujourd'hui, le midi un autre jour.
 * S'il est fermé et sans aucune réservation, c'est l'autre, à condition qu'il soit ouvert ou qu'il ait des réservations.
 */
export function serviceDuJour(jour: string, instant: Maintenant, duJour: readonly Pick<Reservation, "service">[], reglages: ReglagesResa): ServiceResa {
  const s: ServiceResa = jour === instant.jour ? serviceDe(instant.heure) : "midi", autre: ServiceResa = s === "midi" ? "soir" : "midi";
  const utile = (x: ServiceResa) => ouverture(jour, x, reglages).ouvert || duJour.some((r) => r.service === x);
  // Le soir venu, on ne revient pas au midi parce que le soir est fermé
  if (jour === instant.jour && s === "soir") return "soir";
  return !utile(s) && utile(autre) ? autre : s;
}

/**
 * Le service choisi à la main tient-il encore ? Pour aujourd'hui, jusqu'au changement de moment : l'écran laissé ouvert suit
 * de nouveau l'heure. Pour un autre jour, tant que la date d'aujourd'hui n'a pas changé. `choisiAu` et `moment` : « date|service de l'heure ».
 */
export const choixTient = (choisiAu: string, moment: string, jour: string, aujourdhui: string): boolean =>
  choisiAu === moment || (jour !== aujourdhui && choisiAu.startsWith(`${aujourdhui}|`));

/** Ce que montre la liste : un service, ou la journée entière (« Total », demande de Paul du 25/12/2026) */
export type Vue = ServiceResa | "jour";
/** Les services à l'écran, dans l'ordre où la liste les montre */
export const servicesVus = (vue: Vue): ServiceResa[] => (vue === "jour" ? ["midi", "soir"] : [vue]);

/** Les onglets de la liste ; « total » : tout le service, annulées et liste d'attente comprises (elles sont hors du compte) */
export type Onglet = "total" | Compteur;
export const ONGLETS: { cle: Onglet; libelle: string }[] = [
  { cle: "total", libelle: "Total" }, { cle: "aVenir", libelle: "À venir" }, { cle: "enSalle", libelle: "En salle" },
  { cle: "enAttente", libelle: "En attente" }, { cle: "terminees", libelle: "Terminées" },
];
export const libelleOnglet = (o: Onglet): string => ONGLETS.find((x) => x.cle === o)?.libelle ?? "";
export const dansOnglet = (statut: StatutResa, o: Onglet): boolean => o === "total" || COMPTEUR_DE[statut] === o;
/** Où retrouver une réservation qui vient de quitter l'onglet à l'écran */
export function sortieOnglet(r: Pick<Reservation, "statut" | "nom"> & { prenom?: string | null; prenom_fiche?: string | null }, o: Onglet): string | null {
  if (dansOnglet(r.statut, o)) return null;
  const ou = COMPTEUR_DE[r.statut];
  return `${nomComplet(r)} : ${LIBELLE_STATUT[r.statut].toLowerCase()}. À retrouver dans « ${libelleOnglet(ou ?? "total")} ».`;
}
/** « 1 en liste d'attente, 2 annulées, 1 no-show » : ce que la liste montre et que le total ne compte pas ; null s'il n'y en a pas */
export function horsTotal(lignes: readonly Pick<Reservation, "statut">[]): string | null {
  const n = (s: StatutResa) => lignes.filter((r) => r.statut === s).length, attente = n("liste_attente"), annulees = n("annulee"), absents = n("no_show");
  return [attente && `${attente} en liste d'attente`, annulees && `${annulees} annulée${annulees > 1 ? "s" : ""}`, absents && `${absents} no-show`].filter(Boolean).join(", ") || null;
}

/** Un état en deux mots, pour une ligne serrée ; le libellé entier reste dans le menu, le pop-up et pour un lecteur d'écran */
export const statutCourt = (s: StatutResa): string => (s === "en_attente" ? "En attente" : s === "a_reconfirmer" ? "À reconfirmer" : LIBELLE_STATUT[s]);

const simplifier = (s: string) => cleEtiquette(s).replace(/[^\p{L}\p{N}]+/gu, " ").trim();
/**
 * La recherche dans la liste du jour. Des chiffres : ils se suivent dans le numéro, écrit à la française ou avec +33.
 * Sinon, chaque mot tapé doit commencer un mot du nom ou du prénom ; accents, majuscules et tirets ne comptent pas.
 */
export function chercherResas(liste: readonly Reservation[], texte: string): Reservation[] {
  const t = texte.trim();
  if (!t) return [];
  if (/^\+?[\d\s.()/-]+$/.test(t)) {
    const n = t.replace(/\D/g, "");
    return n.length >= 2 ? liste.filter((r) => [afficherTelephone(r.telephone), r.telephone ?? ""].some((x) => x.replace(/\D/g, "").includes(n))) : [];
  }
  const mots = simplifier(t).split(" ").filter(Boolean);
  if (mots.length === 0) return [];
  return liste.filter((r) => { const noms = simplifier(nomComplet(r)).split(" "); return mots.every((m) => noms.some((x) => x.startsWith(m))); });
}

/** Un créneau de la liste : ses lignes à l'écran, et des chiffres qui portent toujours sur tout le créneau, même quand la liste est filtrée */
export type GroupeCreneau = {
  heure: string; service: ServiceResa; lignes: Reservation[];
  reservations: number;
  /** Les couverts qui arrivent à cette heure, face à la limite du créneau (null : pas de limite) */
  arrivent: number; limite: number | null;
  /** Les couverts à table à cette heure, arrivées comprises, face aux places ouvertes (null : places pas réglées) */
  presents: number; places: number | null;
  /** Clients jamais venus ; null : pas lu, rien n'est dit */
  nouveaux: number | null;
};
export function groupesCreneaux(c: {
  /** Toutes les réservations du jour, dans l'ordre */
  duJour: Reservation[]; service: ServiceResa; jour: string;
  /** Les lignes à montrer ; absent : toutes. Un créneau sans aucune ligne à montrer n'apparaît pas. */
  montrer?: (r: Reservation) => boolean;
  reglages: ReglagesResa; capacites: Capacites; instant: Maintenant;
  /** Pour reconnaître un nouveau client : les réservations chargées et les venues d'avant */
  chargees: readonly Reservation[]; avant: Readonly<Record<string, number>> | null;
}): GroupeCreneau[] {
  const { duJour, service, jour, montrer = () => true, reglages, capacites, instant } = c;
  const { places, zones } = placesOuvertes(capacites, jardinDu(jour, service, reglages).ouvert, reglages.enLigne.zones[service]);
  const surPlaces = duJour.filter((r) => zones.includes(zoneComptee(r.zone, capacites)));
  const parHeure = new Map<string, Reservation[]>();
  for (const r of duJour) if (r.service === service) parHeure.set(r.heure, [...(parHeure.get(r.heure) ?? []), r]);
  return [...parHeure].sort(([a], [b]) => a.localeCompare(b)).map(([heure, toutes]) => {
    const comptees = toutes.filter(compte);
    // Un créneau écoulé se relit : ceux qui ont fini depuis y étaient, sur leur temps de table prévu. À venir, leur table est libre.
    const ecoule = jour < instant.jour || (jour === instant.jour && heure <= instant.heure);
    const aTable = ecoule ? surPlaces.map((r) => (r.statut === "terminee" ? { ...r, statut: "confirmee" as const } : r)) : surPlaces;
    return {
      heure, service, lignes: toutes.filter(montrer), reservations: comptees.length, arrivent: comptees.reduce((n, r) => n + r.couverts, 0), limite: reglesCreneau(jour, service, heure, reglages).maxCouverts,
      presents: couvertsPresents(aTable, jour, heure, reglages, null, instant), places, nouveaux: nouveauxClients(toutes, c.chargees, c.avant),
    };
  }).filter((g) => g.lignes.length > 0);
}

/** Les semaines d'un mois (« 2026-12 »), du lundi au dimanche ; les jours des mois voisins complètent la première et la dernière */
export function joursDuMois(mois: string): string[] {
  const [a, m] = mois.split("-").map(Number), jour = (n: number) => new Date(Date.UTC(a, m - 1, n)).toISOString().slice(0, 10);
  const avant = (new Date(Date.UTC(a, m - 1, 1)).getUTCDay() + 6) % 7, nombre = new Date(Date.UTC(a, m, 0)).getUTCDate();
  return Array.from({ length: Math.ceil((avant + nombre) / 7) * 7 }, (_, i) => jour(i - avant + 1));
}
export function decalerMois(mois: string, n: number): string {
  const [a, m] = mois.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1 + n, 1)).toISOString().slice(0, 7);
}
