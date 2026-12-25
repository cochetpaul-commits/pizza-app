import { STATUTS, VENUS, ZONES, estJour, lireHeure, sousOption, type Reservation, type ServiceResa, type StatutResa, type ZoneResa } from "@/lib/reservations";
import { BORNES_CATALOGUE, TEINTES, cleEtiquette, type TeinteEtiquette } from "@/lib/reservationsEtiquettes";
import { lireDateExport, memeAdresse } from "@/lib/reservationsImport";
import { maintenantParis } from "@/lib/reservationsPublic";

/**
 * La prise de réservation enrichie et la liste du jour (27/12/2026) : étiquettes de la réservation, couleur, « sous
 * option », accords donnés à la prise, compteurs du service et nouveaux clients par créneau.
 * Du calcul seulement, ni écran ni base (testé dans __tests__/reservationsPrise.test.ts).
 */

/* ── Étiquettes, couleur, option ───────────────────────── */

/** Étiquettes au plus sur une réservation (contrainte de la base) */
export const MAX_ETIQUETTES_RESA = 10;
/** Les champs qui attendent la migration « reservations_etiquettes_couleur_option » */
export const CLES_ENRICHIES = ["etiquettes", "couleur", "option_jusqu_au", "zone_souhaitee"] as const;
export type SaisieEnrichie = { etiquettes?: string[]; couleur?: TeinteEtiquette | null; option_jusqu_au?: string | null; zone_souhaitee?: ZoneResa | null };

const propre = (s: string) => s.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();
/** Une liste d'étiquettes reçue de l'écran : nettoyée, sans doublon (casse et accents ignorés) ; null si elle est illisible */
function lireListe(v: unknown): string[] | null {
  if (!Array.isArray(v) || v.length > 100 || v.some((e) => typeof e !== "string")) return null;
  const vues = new Set<string>(), sortie: string[] = [];
  for (const e of v as string[]) {
    const p = propre(e);
    if (!p || vues.has(cleEtiquette(p))) continue;
    if (p.length > BORNES_CATALOGUE.nom) return null;
    vues.add(cleEtiquette(p)); sortie.push(p);
  }
  return sortie;
}

/**
 * Contrôle de ces champs. Seuls ceux qui sont présents dans l'envoi sont rendus : absents, rien n'est écrit et la
 * migration n'est pas nécessaire. Vide (liste vide, null) efface.
 */
export function validerEnrichie(corps: Record<string, unknown>): { valeurs: SaisieEnrichie; depart?: string[] } | { erreur: string } {
  const valeurs: SaisieEnrichie = {};
  if (corps.etiquettes !== undefined) {
    const liste = lireListe(corps.etiquettes);
    if (!liste) return { erreur: "Les étiquettes de la réservation sont illisibles." };
    if (liste.length > MAX_ETIQUETTES_RESA) return { erreur: `Une réservation porte ${MAX_ETIQUETTES_RESA} étiquettes au plus.` };
    valeurs.etiquettes = liste;
  }
  if (corps.couleur !== undefined) {
    if (corps.couleur !== null && !TEINTES.includes(corps.couleur as TeinteEtiquette)) return { erreur: "Choisissez la couleur de la réservation dans la palette." };
    valeurs.couleur = corps.couleur as TeinteEtiquette | null;
  }
  if (corps.option_jusqu_au !== undefined) {
    const t = typeof corps.option_jusqu_au === "string" && corps.option_jusqu_au.length <= 40 ? Date.parse(corps.option_jusqu_au) : NaN;
    if (corps.option_jusqu_au !== null && !(t > Date.UTC(2020, 0, 1) && t < Date.UTC(2100, 0, 1))) return { erreur: "La limite de l'option n'est pas valide : indiquez une date et une heure." };
    valeurs.option_jusqu_au = corps.option_jusqu_au === null ? null : new Date(t).toISOString();
  }
  if (corps.zone_souhaitee !== undefined) {
    if (corps.zone_souhaitee !== null && !ZONES.includes(corps.zone_souhaitee as ZoneResa)) return { erreur: "La zone demandée par le client n'est pas reconnue." };
    valeurs.zone_souhaitee = corps.zone_souhaitee as ZoneResa | null;
  }
  if (corps.etiquettes_depart === undefined) return { valeurs };
  const depart = lireListe(corps.etiquettes_depart);
  return depart ? { valeurs, depart } : { erreur: "Les étiquettes de la réservation sont illisibles." };
}

/** La date et l'heure saisies (heure de Paris) en instant pour la base ; null si l'une des deux manque ou n'existe pas */
export function limiteOption(jour: string, heure: string): string | null {
  const h = lireHeure(heure);
  return estJour(jour) && h ? lireDateExport(`${jour} ${h}`) : null;
}
/** L'inverse, pour remplir la saisie : la limite lue de la base, à l'heure de Paris */
export function limiteEnParis(limite: string | null | undefined): { jour: string; heure: string } | null {
  const t = limite ? Date.parse(limite) : NaN;
  return Number.isFinite(t) ? maintenantParis(new Date(t)) : null;
}
/** La limite proposée quand on pose une option : la veille à 18:00, si ce moment est à venir ; sinon l'équipe choisit */
export function limiteParDefaut(jourResa: string, instant: { jour: string; heure: string }): { jour: string; heure: string } | null {
  if (!estJour(jourResa)) return null;
  const d = new Date(`${jourResa}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  const jour = d.toISOString().slice(0, 10), heure = "18:00";
  return jour > instant.jour || (jour === instant.jour && heure > instant.heure) ? { jour, heure } : null;
}
export type EtatOption = { texte: string; passee: boolean };
/** Ce que la pastille d'option dit ; null si la réservation n'est pas sous option (ou ne l'est plus : arrivée, annulée…) */
export function etatOption(r: Pick<Reservation, "statut" | "option_jusqu_au">, instant: { jour: string; heure: string }): EtatOption | null {
  const l = sousOption(r) ? limiteEnParis(r.option_jusqu_au) : null;
  if (!l) return null;
  const passee = l.jour < instant.jour || (l.jour === instant.jour && l.heure <= instant.heure);
  const [a, m, j] = l.jour.split("-"), quand = `${j}/${m}${a !== instant.jour.slice(0, 4) ? `/${a}` : ""} à ${l.heure}`;
  return { texte: passee ? `Option dépassée depuis le ${quand}` : `Option jusqu'au ${quand}`, passee };
}

/* ── Les accords donnés à la prise ─────────────────────── */

/** Seulement les cases que l'équipe a touchées : Oui note l'accord et sa date sur la fiche du client, Non le retire */
export type AccordsPrise = { email?: boolean; sms?: boolean };
export function validerAccords(v: unknown): { accords: AccordsPrise | null } | { erreur: string } {
  if (v === undefined || v === null) return { accords: null };
  const x = v as Record<string, unknown>;
  if (typeof v !== "object" || Array.isArray(v) || [x.email, x.sms].some((b) => b !== undefined && typeof b !== "boolean")) return { erreur: "Les accords du client sont illisibles." };
  const accords: AccordsPrise = {};
  if (typeof x.email === "boolean") accords.email = x.email;
  if (typeof x.sms === "boolean") accords.sms = x.sms;
  return { accords: Object.keys(accords).length > 0 ? accords : null };
}
type Coordonnees = { email: string; telephone: string; nom: string };
/**
 * L'enregistrement va-t-il remplacer l'adresse de la fiche du client par celle de la réservation ? L'accord donné pour
 * l'ancienne tombe alors. Même règle que le serveur : à la création, toujours ; en modification, seulement si l'e-mail,
 * le numéro ou le nom part avec l'envoi (comparés au texte de départ, comme à l'envoi), ou si `rattachee` : la note du
 * client change, ou la réservation reçoit sa fiche pour y noter un accord.
 */
export function adresseRemplacee(c: { fiche: string | null | undefined; saisie: Coordonnees; depart: Coordonnees | null; rattachee: boolean }): boolean {
  const { fiche, saisie, depart, rattachee } = c;
  if (!saisie.email.trim() || memeAdresse(fiche, saisie.email)) return false;
  return !depart || rattachee || (["email", "telephone", "nom"] as const).some((k) => saisie[k].trim() !== depart[k]);
}
/** La phrase à dire au client avant de cocher : à quoi il dit oui, et qu'il peut changer d'avis */
export const PHRASE_ACCORD = {
  email: "« Nos nouvelles et nos événements par e-mail ? Vous arrêtez quand vous voulez. »",
  sms: "« Nos nouvelles et nos événements par SMS ? Vous arrêtez quand vous voulez. »",
} as const;

/* ── La liste du jour ──────────────────────────────────── */

/** Les compteurs en tête d'un service ; null : hors du total (annulée, no-show, liste d'attente) */
export type Compteur = "aVenir" | "enSalle" | "terminees" | "enAttente";
export const COMPTEUR_DE: Record<StatutResa, Compteur | null> = {
  en_attente: "enAttente", confirmee: "aVenir", a_reconfirmer: "aVenir", reconfirmee: "aVenir",
  arrivee: "enSalle", assise: "enSalle", addition: "enSalle", terminee: "terminees",
  annulee: null, no_show: null, liste_attente: null,
};
export type Compte = { reservations: number; couverts: number };
export type CompteursService = Record<Compteur | "total", Compte>;
/**
 * Réservations et couverts d'un service. Total = à venir + en salle + terminées + en attente, les mêmes réservations que
 * les couverts du service (`compte`). Sous option : comptée à son état. Un état inconnu n'est compté nulle part.
 */
export function compteursService(liste: readonly Pick<Reservation, "service" | "statut" | "couverts">[], /** null : la journée entière */ service: ServiceResa | null): CompteursService {
  const zero = (): Compte => ({ reservations: 0, couverts: 0 });
  const c: CompteursService = { total: zero(), aVenir: zero(), enSalle: zero(), terminees: zero(), enAttente: zero() };
  for (const r of liste) {
    const cle = (service === null || r.service === service) && STATUTS.includes(r.statut) ? COMPTEUR_DE[r.statut] : null;
    if (!cle) continue;
    for (const x of [c.total, c[cle]]) { x.reservations += 1; x.couverts += r.couverts; }
  }
  return c;
}

type PourNouveau = Pick<Reservation, "id" | "jour" | "heure" | "statut" | "client_id" | "couverts"> & Partial<Pick<Reservation, "origine" | "telephone">>;
/**
 * Les nouveaux clients d'un créneau : aucune venue avant cette réservation, ni dans le cahier ni dans l'ancien outil.
 * `avant` : les venues de chaque client avant la période chargée (cahier et ancien outil), lues avec la liste ; celles
 * de la période se comptent dans `chargees`. Un client compté une fois, même avec deux réservations au créneau. Une
 * réservation sans fiche client (sans numéro) ne se compte pas : on ne sait pas. Seule exception, une demande du site
 * avec un numéro : sans fiche rattachée, ce numéro n'était pas connu. null : les venues n'ont pas pu être lues.
 */
export function nouveauxClients(creneau: readonly PourNouveau[], chargees: readonly PourNouveau[], avant: Readonly<Record<string, number>> | null): number | null {
  if (!avant) return null;
  const nouveaux = new Set<string>();
  for (const r of creneau) {
    if (!COMPTEUR_DE[r.statut]) continue;
    if (!r.client_id) { if (r.origine === "en_ligne" && r.telephone) nouveaux.add(r.telephone); continue; }
    if (avant[r.client_id] !== 0) continue;
    const dejaVenu = chargees.some((x) => x.id !== r.id && x.client_id === r.client_id && VENUS.includes(x.statut) && (x.jour < r.jour || (x.jour === r.jour && x.heure < r.heure)));
    if (!dejaVenu) nouveaux.add(r.client_id);
  }
  return nouveaux.size;
}
