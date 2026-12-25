/**
 * Échanges avec le client depuis le cahier (25/12/2026) : le message libre, le nouvel horaire proposé, et la fiche
 * client modifiable. Du calcul seulement, ni écran ni base ni réseau (testé dans __tests__/reservationsEchanges.test.ts).
 * Les routes (/api/reservations/message, /proposition, /clients et la page de suivi) appliquent ces règles ; l'écran
 * s'en sert pour griser ce qui n'est pas possible et dire pourquoi.
 */
import {
  ATTENDUS, CIVILITES, LIBELLE_ZONE, couvertsParCreneau, decalerJour, estJour, jardinDu, occupation, reglesCreneau, reglesDu, serviceDe, suiteModification, totalService, zoneComptee,
  type Capacites, type CiviliteResa, type LigneJournalResa, type ReglagesResa, type Reservation, type ServiceResa, type StatutResa, type ZoneResa,
} from "@/lib/reservations";
import { cleNom, tablesDe, tablesPrises, type PlanSalle } from "@/lib/reservationsPlan";
import { phrasesHorsHeures } from "@/lib/reservationsPlacement";
import { BORNES, SOURCE_IMPORT, lireLangue, memeAdresse, reunirEtiquettes } from "@/lib/reservationsImport";
import { cleEtiquette } from "@/lib/reservationsEtiquettes";
import { formePlatsHabituels, formeTablesPreferees, lirePlatsHabituels, lireTablesPreferees, type PlatHabituel, type SaisiePlat } from "@/lib/reservationsPreferences";
import { SIGNATURE, composer, heureEnClair, joindre, jourEnClair, maintenantParis, rendezVous, salut, type Courriel, type LigneCourriel } from "@/lib/reservationsPublic";

export type Maintenant = { jour: string; heure: string };
const HEURE = /^([01]\d|2[0-3]):[0-5]\d$/;
/** « 20:30 » ou « 20:30:00 » (la base) → « 20:30 » ; null pour tout le reste */
const heureCourte = (v: unknown): string | null => (typeof v === "string" && HEURE.test(v.slice(0, 5)) && /^\d{2}:\d{2}(:\d{2})?$/.test(v) ? v.slice(0, 5) : null);
/** Ce moment est-il encore à venir, à Paris ? (le jour d'abord, puis l'heure le jour même) */
const aVenir = (jour: unknown, heure: unknown, m: Maintenant): boolean => {
  const h = heureCourte(heure);
  return estJour(jour) && !!h && (jour > m.jour || (jour === m.jour && h > m.heure));
};
/** Texte libre : retours à la ligne gardés, autres caractères de contrôle remplacés par une espace, bords retirés */
const texteLibre = (s: string): string => s.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
/** Texte d'une seule ligne, sans caractère de contrôle */
const uneLigne = (s: string): string => s.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim();

/* ── Le message libre ──────────────────────────────────── */

export const MESSAGE_MAX = 500;
/** Messages envoyés au plus, par réservation et par jour (à Paris) */
export const MESSAGES_PAR_JOUR = 5;
/** Un envoi seulement commencé (ligne « en_cours ») ne compte plus au bout de ce délai : il a été interrompu */
export const MESSAGE_EN_COURS_MS = 15 * 60 * 1000;

/** Le message tapé par l'équipe : du texte, 500 caractères au plus, jamais coupé en silence */
export function validerMessage(brut: unknown): { texte: string } | { erreur: string } {
  if (typeof brut !== "string") return { erreur: "Écrivez le message à envoyer." };
  const texte = texteLibre(brut);
  if (!texte) return { erreur: "Écrivez le message à envoyer." };
  if (texte.length > MESSAGE_MAX) return { erreur: `Le message est trop long (${MESSAGE_MAX} caractères au plus).` };
  return { texte };
}

/**
 * Peut-on écrire au client de cette réservation ? Il faut une adresse e-mail sur la réservation et le réglage
 * « Envoyer un e-mail de confirmation au client » allumé. Sinon `raison` le dit en quelques mots (ligne grisée du menu).
 */
export function messagePossible(c: { email: string | null | undefined; emailsActifs: boolean }): { possible: true } | { possible: false; raison: string } {
  if (typeof c.email !== "string" || !c.email.trim()) return { possible: false, raison: "Pas d'adresse e-mail sur la réservation" };
  if (c.emailsActifs !== true) return { possible: false, raison: "E-mails éteints dans les réglages" };
  return { possible: true };
}

/**
 * Les messages qui comptent aujourd'hui (à Paris) pour la limite : ceux qui sont partis, et les envois commencés
 * depuis moins d'un quart d'heure (deux postes qui envoient au même instant ne dépassent pas la limite à eux deux).
 * Un message non envoyé ne compte pas.
 */
export function messagesDuJour(lignes: { issue: string; cree_le: string }[], maintenant: Date): number {
  const aujourdhui = maintenantParis(maintenant).jour;
  return lignes.filter((l) => {
    const t = Date.parse(l.cree_le);
    if (Number.isNaN(t) || maintenantParis(new Date(t)).jour !== aujourdhui) return false;
    return l.issue === "envoye" || (l.issue === "en_cours" && maintenant.getTime() - t < MESSAGE_EN_COURS_MS);
  }).length;
}
/** L'envoi en cours est-il de trop ? `lignes` porte sa propre ligne « en_cours » */
export const messageDeTrop = (lignes: { issue: string; cree_le: string }[], maintenant: Date): boolean => messagesDuJour(lignes, maintenant) > MESSAGES_PAR_JOUR;
/** Ce qu'il reste à envoyer aujourd'hui pour cette réservation, d'après le journal que le cahier affiche */
export const messagesRestants = (journal: LigneJournalResa[] | undefined, maintenant: Date): number =>
  Math.max(0, MESSAGES_PAR_JOUR - messagesDuJour((journal ?? []).filter((l) => l.type === "message"), maintenant));
/**
 * Garde-fou pour tout l'établissement : messages envoyés au plus par jour (à Paris), toutes réservations confondues.
 * Le texte est libre et part du nom du restaurant : un compte de l'équipe ne peut pas en faire un envoi en nombre.
 */
export const MESSAGES_ETAB_PAR_JOUR = 50;
/** L'envoi en cours est-il de trop pour l'établissement ? Même compte que messagesDuJour ; `lignes` porte sa propre ligne « en_cours » */
export const messageDeTropEtab = (lignes: { issue: string; cree_le: string }[], maintenant: Date): boolean => messagesDuJour(lignes, maintenant) > MESSAGES_ETAB_PAR_JOUR;
export const ERREUR_LIMITE_MESSAGES_ETAB = `Déjà ${MESSAGES_ETAB_PAR_JOUR} messages envoyés aujourd'hui par le restaurant : c'est la limite du jour. Pour le reste, appelez le client.`;
export const ERREUR_LIMITE_MESSAGES = `Déjà ${MESSAGES_PAR_JOUR} messages envoyés aujourd'hui pour cette réservation. Pour le reste, appelez le client.`;

export type MessageClient = {
  etabNom: string; prenom?: string | null; message: string; jour: string; heure: string; couverts: number;
  /** L'adresse de suivi (voir lienSuivi), si elle existe */
  lien?: string | null;
  /** Le téléphone du restaurant, s'il est réglé */
  telephone?: string | null;
  /** L'état de la réservation ; absent : elle tient (en attente ou confirmée) */
  statut?: string | null;
};
/**
 * L'e-mail qui porte un message de l'équipe : le message d'abord, tel qu'il a été tapé, puis le rappel de la
 * réservation, le lien de suivi s'il existe, et comment joindre le restaurant. Le message ne va jamais dans l'objet,
 * et le html est échappé ligne par ligne (composer).
 * Une réservation qui ne tient plus (annulée, non honorée, déjà servie) n'est pas rappelée comme si elle tenait :
 * l'e-mail dit seulement de quelle réservation il parle, « annulée » si elle l'est, et ne porte pas le lien de suivi.
 */
export function texteMessage(c: MessageClient): Courriel {
  const message = texteLibre(c.message).split(/\n{2,}/).map((p) => p.split("\n").map((l) => l.trim()).filter(Boolean)).filter((p) => p.length > 0);
  const tient = c.statut == null || ATTENDUS.includes(c.statut as StatutResa);
  const blocs: LigneCourriel[][] = [salut(c.prenom), ...message, tient
    ? [`Pour rappel, votre réservation chez ${c.etabNom} :`, ...rendezVous(c)]
    : [`Ce message concerne votre réservation chez ${c.etabNom} :`, ...rendezVous(c), ...(c.statut === "annulee" ? [{ info: "État", valeur: "annulée" }] : [])]];
  if (c.lien && tient) blocs.push([{ lien: c.lien, bouton: "Voir ma réservation", ton: "plein" }]);
  blocs.push([`Pour toute question, ${joindre(c.telephone)}.`], SIGNATURE);
  return composer(uneLigne(`Un message de ${c.etabNom} pour votre réservation`), blocs, { etabNom: c.etabNom, titre: "Un message pour vous" });
}

/* ── Le nouvel horaire proposé ─────────────────────────── */

export type Proposition = { jour: string; heure: string };
type AvecProposition = { statut: string | null | undefined; jour: string; heure: string; proposition_jour?: unknown; proposition_heure?: unknown };
/**
 * L'état de la proposition rangée sur une réservation :
 *   aucune     : rien n'est proposé ;
 *   en_attente : le client n'a pas encore répondu, il peut accepter ou garder son horaire ;
 *   eteinte    : elle ne vaut plus sans que personne l'ait retirée. La réservation n'est plus attendue (annulée,
 *                arrivée…), ou l'heure d'origine ou l'heure proposée est passée, à Paris. Elle ne s'affiche plus,
 *                ne peut plus être acceptée, et une nouvelle proposition la remplace.
 */
export type EtatProposition = "aucune" | "en_attente" | "eteinte";
export function etatProposition(r: AvecProposition, maintenant: Maintenant): EtatProposition {
  const heure = heureCourte(r.proposition_heure);
  if (r.proposition_jour == null && r.proposition_heure == null) return "aucune";
  if (!estJour(r.proposition_jour) || !heure) return "eteinte";
  if (!ATTENDUS.includes(r.statut as StatutResa)) return "eteinte";
  return aVenir(r.jour, r.heure, maintenant) && aVenir(r.proposition_jour, heure, maintenant) ? "en_attente" : "eteinte";
}
/** La proposition qui attend la réponse du client ; null s'il n'y en a pas ou si elle s'est éteinte */
export function propositionEnAttente(r: AvecProposition, maintenant: Maintenant): Proposition | null {
  return etatProposition(r, maintenant) === "en_attente" ? { jour: r.proposition_jour as string, heure: heureCourte(r.proposition_heure) as string } : null;
}
/** « Nouvel horaire proposé : 20:30, en attente du client » ; avec le jour quand ce n'est pas celui de la réservation */
export const propositionEnClair = (p: Proposition, jourResa: string): string =>
  `Nouvel horaire proposé : ${p.jour === jourResa ? p.heure : `${jourEnClair(p.jour)} à ${p.heure}`}, en attente du client`;

/**
 * Peut-on proposer un nouvel horaire au client de cette réservation ? En plus de ce qu'il faut pour lui écrire : la
 * réservation est encore attendue, son heure n'est pas passée, et les e-mails peuvent porter le lien de suivi (les
 * deux boutons de l'e-mail y mènent). `raison` : quelques mots pour la ligne grisée du menu.
 */
export function propositionPossible(c: { email: string | null | undefined; emailsActifs: boolean; lienSuivi: boolean; statut: string | null | undefined; jour: string; heure: string; maintenant: Maintenant }): { possible: true } | { possible: false; raison: string } {
  if (!ATTENDUS.includes(c.statut as StatutResa)) return { possible: false, raison: "Réservation annulée ou déjà servie" };
  if (!aVenir(c.jour, c.heure, c.maintenant)) return { possible: false, raison: "L'heure de la réservation est passée" };
  const ecrire = messagePossible(c);
  if (!ecrire.possible) return ecrire;
  if (c.lienSuivi !== true) return { possible: false, raison: "Lien de suivi non réglé" };
  return { possible: true };
}

/** On ne propose pas un horaire à plus d'un an */
const AVANCE_MAX_JOURS = 365;
/**
 * Le nouvel horaire choisi par l'employé, face à la réservation : une vraie date, une heure HH:MM, à venir, différente
 * de l'horaire actuel, pour une réservation encore attendue dont l'heure n'est pas passée.
 */
export function validerProposition(corps: { jour?: unknown; heure?: unknown }, resa: { statut: string | null | undefined; jour: string; heure: string }, maintenant: Maintenant): { jour: string; heure: string; service: ServiceResa } | { erreur: string } {
  if (!estJour(corps.jour)) return { erreur: "La date n'est pas valide." };
  if (typeof corps.heure !== "string" || !HEURE.test(corps.heure)) return { erreur: "L'heure n'est pas valide." };
  if (!ATTENDUS.includes(resa.statut as StatutResa)) return { erreur: "Un nouvel horaire ne se propose que pour une réservation en attente ou confirmée." };
  if (!aVenir(resa.jour, resa.heure, maintenant)) return { erreur: "L'heure de cette réservation est passée : il n'y a plus d'horaire à proposer." };
  if (corps.jour === resa.jour && corps.heure === heureCourte(resa.heure)) return { erreur: "C'est déjà l'horaire de la réservation." };
  if (!aVenir(corps.jour, corps.heure, maintenant)) return { erreur: "Cet horaire est déjà passé." };
  if (corps.jour > decalerJour(maintenant.jour, AVANCE_MAX_JOURS)) return { erreur: "Cette date est trop lointaine." };
  return { jour: corps.jour, heure: corps.heure, service: serviceDe(corps.heure) };
}

const LIBELLE_SERVICE: Record<ServiceResa, string> = { midi: "midi", soir: "soir" };
const OU_ZONE: Record<ZoneResa, string> = { salle: "en salle", pergolas: "sous les pergolas", jardin: "au jardin" };
/**
 * Ce que le nouvel horaire bouscule, avec les règles du cahier (les mêmes que la fiche d'une réservation) : service
 * fermé, heure hors des horaires, jardin fermé, zone fermée, créneau ou zone qui déborde, table déjà prise ou fermée à cette heure. Ce sont
 * des alertes : elles préviennent l'employé, elles n'empêchent pas de proposer. `liste` : les réservations du jour proposé.
 */
export function alertesProposition(c: {
  resa: Pick<Reservation, "id" | "couverts" | "zone" | "table_label">; jour: string; heure: string;
  liste: Reservation[]; plan: PlanSalle; reglages: ReglagesResa; capacites: Capacites; maintenant?: Maintenant;
}): string[] {
  const { resa, jour, heure, reglages } = c, service = serviceDe(heure), alertes: string[] = [];
  const regles = reglesDu(jour, service, reglages);
  if (!regles.ouvert) alertes.push(`Le restaurant n'est pas ouvert à ce moment-là : ${regles.motif}.`);
  else if (heure < regles.debut || heure > regles.fin) alertes.push(`${heure} est en dehors des horaires de réservation ce jour-là (${regles.debut} à ${regles.fin}).`);
  if (resa.zone === "jardin") {
    const jardin = jardinDu(jour, service, reglages);
    if (!jardin.ouvert) alertes.push(`Le jardin est fermé ce jour-là sur ce service : ${jardin.motif}.`);
  }
  if (resa.zone && reglages.enLigne.zones[service][resa.zone] === "fermee") alertes.push(`${LIBELLE_ZONE[resa.zone]} : zone fermée sur le ${LIBELLE_SERVICE[service]} (réglage « Zones par service »).`);
  const creneau = reglesCreneau(jour, service, heure, reglages);
  if (creneau.maxResa != null && resa.couverts > creneau.maxResa) alertes.push(`${resa.couverts} couverts : ce créneau est prévu pour ${creneau.maxResa} au plus par réservation.`);
  if (creneau.maxCouverts != null) {
    const surCreneau = (couvertsParCreneau(c.liste, jour, resa.id).get(heure) ?? 0) + resa.couverts;
    if (surCreneau > creneau.maxCouverts) alertes.push(`${surCreneau} couverts arriveraient à ${heure}, pour ${creneau.maxCouverts} au plus sur ce créneau.`);
  }
  const autres = c.liste.filter((r) => r.jour === jour && r.id !== resa.id);
  const ou = zoneComptee(resa.zone ?? null, c.capacites), z = occupation(totalService(autres, service), c.capacites).find((x) => x.zone === ou);
  if (z && z.places != null && z.pris + resa.couverts > z.places) alertes.push(`Avec cette réservation, le ${LIBELLE_SERVICE[service]} passe à ${z.pris + resa.couverts} couverts ${OU_ZONE[ou]} pour ${z.places} places.`);
  const prises = tablesPrises(c.liste, { jour, service, heure, couverts: resa.couverts }, reglages, resa.id, c.maintenant);
  for (const nom of tablesDe(resa.table_label)) {
    const qui = prises.get(cleNom(nom));
    if (qui) alertes.push(`La table ${nom} est déjà prise à ce moment-là (${qui.map((r) => `${r.heure}, ${r.nom}`).join(" ; ")}) : si le client accepte, la réservation passera sans table.`);
  }
  for (const p of phrasesHorsHeures(resa.table_label, c.plan, { jour, service, heure }, reglages)) alertes.push(`${p} Si le client accepte, la réservation passera sans table.`);
  return alertes;
}

/**
 * La table de la réservation une fois le nouvel horaire accepté : elle la garde si aucune de ses tables n'est prise par
 * une autre réservation pendant son nouveau temps de table, et si toutes sont ouvertes à la nouvelle heure (une table hors
 * du plan n'a pas d'heures : elle est gardée) ; sinon elle passe sans table (null) et l'équipe la replace.
 * `liste` : les réservations du jour proposé.
 */
export function tableApresAcceptation(resa: Pick<Reservation, "id" | "couverts" | "table_label">, p: Proposition, liste: Reservation[], plan: PlanSalle, reglages: ReglagesResa, maintenant?: Maintenant): string | null {
  const noms = tablesDe(resa.table_label);
  if (noms.length === 0) return null;
  const pour = { jour: p.jour, service: serviceDe(p.heure), heure: p.heure, couverts: resa.couverts };
  if (phrasesHorsHeures(resa.table_label, plan, pour, reglages).length > 0) return null;
  const prises = tablesPrises(liste, pour, reglages, resa.id, maintenant);
  return noms.some((n) => prises.has(cleNom(n))) ? null : (resa.table_label ?? null);
}

/**
 * Ce que l'acceptation écrit sur la réservation : le nouveau jour, la nouvelle heure et son service, la proposition
 * vidée ; la table retirée si elle n'est plus libre ; et, quand le jour change, ce que toute modification de date
 * entraîne (suiteModification) : une réservation « à reconfirmer » ou « reconfirmée » redevient « confirmée », et le
 * rappel de la veille repartira pour la nouvelle date.
 */
export function ecritureAcceptation(resa: { statut: string; jour: string; table_label?: string | null }, p: Proposition, table: string | null): { valeurs: Record<string, unknown>; retirerRappel: boolean; tableLiberee: boolean } {
  const suite = suiteModification({ statut: resa.statut, jour: resa.jour, email: null }, { jour: p.jour });
  const tableLiberee = !!(resa.table_label ?? "").trim() && table == null;
  const valeurs: Record<string, unknown> = { jour: p.jour, heure: p.heure, service: serviceDe(p.heure), ...PROPOSITION_VIDE };
  if (tableLiberee) valeurs.table_label = null;
  if (suite.statut) valeurs.statut = suite.statut;
  return { valeurs, retirerRappel: suite.retirer.includes("rappel"), tableLiberee };
}
export const PROPOSITION_VIDE = { proposition_jour: null, proposition_heure: null, proposition_le: null } as const;

/**
 * Une modification faite dans le cahier rend-elle caduque la proposition en cours ? Oui quand le jour ou l'heure
 * change (« à la place de » ne dirait plus vrai), quand la réservation cesse d'être attendue, ou quand l'adresse
 * e-mail change (le lien envoyé à l'ancienne adresse ne s'ouvre plus). Oui aussi quand l'équipe change l'état d'une
 * réservation qui n'était plus attendue (annulée puis rétablie) : une proposition restée rangée était éteinte, elle
 * ne redevient pas acceptable. Le PATCH du cahier vide alors la proposition.
 */
export function propositionCaduque(avant: { statut: string | null | undefined; jour: string | null | undefined; heure: string | null | undefined; email: string | null | undefined }, valeurs: Record<string, unknown>): boolean {
  if (typeof valeurs.jour === "string" && valeurs.jour !== avant.jour) return true;
  if (typeof valeurs.heure === "string" && valeurs.heure.slice(0, 5) !== String(avant.heure ?? "").slice(0, 5)) return true;
  if (typeof valeurs.statut === "string" && (!ATTENDUS.includes(valeurs.statut as StatutResa) || !ATTENDUS.includes(avant.statut as StatutResa))) return true;
  return "email" in valeurs && !memeAdresse(avant.email, typeof valeurs.email === "string" ? valeurs.email : null);
}

/**
 * Le client vient d'accepter un nouvel horaire et la réservation est sans table : le cahier le signale, pour qu'elle
 * soit replacée. Vrai tant que la réservation est attendue, sans table, et que la dernière réponse du client au journal
 * est une acceptation.
 */
export function tableAReplacer(r: Pick<Reservation, "statut" | "table_label" | "journal">): boolean {
  if (!ATTENDUS.includes(r.statut) || (r.table_label ?? "").trim() || !Array.isArray(r.journal)) return false;
  const suites = r.journal.filter((l) => l.type === "proposition" || l.type === "proposition_acceptee" || l.type === "proposition_refusee");
  return suites.length > 0 && suites[suites.length - 1].type === "proposition_acceptee";
}

/**
 * La fiche d'une réservation est restée ouverte pendant que la réservation changeait (le client vient d'accepter un
 * nouvel horaire, d'annuler, un autre poste a noté l'arrivée) : son jour, son heure, sa table ou son état ne sont plus
 * ceux que la fiche a lus à l'ouverture. La fiche ne s'enregistre alors plus : ses champs écraseraient ce changement.
 */
export function ficheDepassee(ouverte: Pick<Reservation, "jour" | "heure" | "table_label" | "statut"> & { option_jusqu_au?: string | null }, relue: Pick<Reservation, "jour" | "heure" | "table_label" | "statut"> & { option_jusqu_au?: string | null }): boolean {
  const table = (r: { table_label?: string | null }) => (r.table_label ?? "").trim();
  // Une option levée ou déplacée ailleurs : la fiche la reposerait
  const limite = (r: { option_jusqu_au?: string | null }) => (r.option_jusqu_au ? Date.parse(r.option_jusqu_au) : 0);
  return ouverte.jour !== relue.jour || String(ouverte.heure).slice(0, 5) !== String(relue.heure).slice(0, 5) || table(ouverte) !== table(relue) || ouverte.statut !== relue.statut || limite(ouverte) !== limite(relue);
}
export const ERREUR_FICHE_DEPASSEE = "Cette réservation vient de changer pendant que la fiche était ouverte. Fermez la fiche et rouvrez-la pour la modifier.";

/** Ce que les deux boutons de l'e-mail ajoutent au lien de suivi : la page met alors en avant le bouton choisi */
export type ChoixHoraire = "accepter" | "garder";
export const lienChoix = (lien: string, choix: ChoixHoraire): string => `${lien}${lien.includes("?") ? "&" : "?"}choix=${choix}`;
export const lireChoix = (v: unknown): ChoixHoraire | null => (v === "accepter" || v === "garder" ? v : null);

export type PropositionHoraire = {
  etabNom: string; prenom?: string | null; couverts: number; actuel: Proposition; propose: Proposition;
  /** L'adresse de suivi : les deux boutons y mènent */
  lien: string;
  telephone?: string | null;
};
/**
 * L'e-mail « nous vous proposons … à la place de … ». La première phrase dit tout ; puis les deux horaires, une
 * information par ligne, et deux boutons qui ouvrent la page de suivi : « J'accepte » et « Je garde mon horaire ».
 * Ouvrir un bouton ne change rien : c'est sur la page que le client répond.
 */
export function textePropositionHoraire(c: PropositionHoraire): Courriel {
  const memeJour = c.actuel.jour === c.propose.jour;
  const quoi = memeJour
    ? `${heureEnClair(c.propose.heure)} à la place de ${heureEnClair(c.actuel.heure)}`
    : `le ${jourEnClair(c.propose.jour)} à ${heureEnClair(c.propose.heure)} à la place du ${jourEnClair(c.actuel.jour)} à ${heureEnClair(c.actuel.heure)}`;
  return composer(uneLigne(`Un nouvel horaire proposé pour votre réservation chez ${c.etabNom}`), [
    salut(c.prenom),
    [`Nous vous proposons ${quoi} pour votre réservation chez ${c.etabNom}.`],
    ["Nouvel horaire proposé :", ...rendezVous({ jour: c.propose.jour, heure: c.propose.heure, couverts: c.couverts })],
    ["Votre horaire actuel :", { info: "Date", valeur: jourEnClair(c.actuel.jour) }, { info: "Heure", valeur: heureEnClair(c.actuel.heure) }],
    ["Pour nous répondre, choisissez :", { lien: lienChoix(c.lien, "accepter"), bouton: "J'accepte", ton: "plein" }, { lien: lienChoix(c.lien, "garder"), bouton: "Je garde mon horaire" }],
    ["Sans réponse de votre part, votre réservation reste à l'horaire actuel."],
    [`Pour toute question, ${joindre(c.telephone)}.`],
    SIGNATURE,
  ], { etabNom: c.etabNom, titre: "Un nouvel horaire pour vous" });
}

/* ── La fiche client modifiable ────────────────────────── */

const EMAIL = /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']{2,}$/;
export type SaisieFicheClient = {
  nom?: string; prenom?: string | null; civilite?: CiviliteResa | null; email?: string | null; notes?: string | null;
  etiquettes?: string[]; bloque?: boolean; optin_email?: boolean; optin_sms?: boolean;
  /** Les étiquettes telles que l'écran les a reçues : comparées par la route avant de remplacer la liste, jamais écrites */
  etiquettes_depart?: string[];
  /** Code de langue (« fr », « en ») ; null : non précisée */
  langue?: string | null;
  /** Les tables préférées, dans l'ordre : forme contrôlée ici, existence dans le plan contrôlée par la route (validerTablesPreferees) */
  tables_preferees?: string[];
  /** Les plats habituels : identifiants et notes seulement ; le nom et le type viennent de la carte, côté serveur (composerPlats) */
  plats_habituels?: SaisiePlat[];
};
/** Ce que seuls un manager ou la direction changent sur une fiche client */
export const RESERVE_MANAGER = ["bloque", "etiquettes"] as const;
export const ERREUR_RESERVE_MANAGER = "Bloquer un client, le débloquer et changer ses étiquettes sont réservés aux managers et à la direction.";

/**
 * Contrôle de ce que le cahier envoie pour changer une fiche client, champ par champ ; seuls les champs présents sont
 * contrôlés et écrits. Rien n'est coupé en silence : un texte trop long est refusé. Le numéro de téléphone ne se
 * change pas ici (c'est lui qui désigne la fiche). `interdit` : le champ existe mais l'appelant n'y a pas droit (403).
 */
export function validerFicheClient(corps: unknown, droits: { manager: boolean; /** Vrai : la route applique elle-même le catalogue aux étiquettes d'un équipier (etiquettesEquipier) */ etiquettesParCatalogue?: boolean }): { valeurs: SaisieFicheClient } | { erreur: string; interdit?: true } {
  if (!corps || typeof corps !== "object" || Array.isArray(corps)) return { erreur: "Saisie illisible." };
  const c = corps as Record<string, unknown>, v: SaisieFicheClient = {};
  if ("telephone" in c) return { erreur: "Le numéro de téléphone ne se change pas ici : c'est lui qui désigne la fiche du client." };
  if (!droits.manager && RESERVE_MANAGER.some((cle) => c[cle] !== undefined && !(cle === "etiquettes" && droits.etiquettesParCatalogue))) return { erreur: ERREUR_RESERVE_MANAGER, interdit: true };
  /** Champ de texte facultatif : absent → rien ; vide ou null → null ; trop long ou pas du texte → erreur */
  const texte = (cle: "prenom" | "email" | "notes", max: number, nom: string, plusieursLignes = false): string | null | undefined | { erreur: string } => {
    const brut = c[cle];
    if (brut === undefined) return undefined;
    if (brut === null) return null;
    if (typeof brut !== "string") return { erreur: `${nom} : valeur illisible.` };
    const s = plusieursLignes ? texteLibre(brut) : uneLigne(brut);
    if (s.length > max) return { erreur: `${nom} : ${max} caractères au plus.` };
    return s || null;
  };
  if (c.nom !== undefined) {
    if (typeof c.nom !== "string" || !uneLigne(c.nom)) return { erreur: "Le nom est obligatoire." };
    const nom = uneLigne(c.nom);
    if (nom.length > BORNES.nom) return { erreur: `Le nom : ${BORNES.nom} caractères au plus.` };
    v.nom = nom;
  }
  const prenom = texte("prenom", BORNES.prenom, "Le prénom");
  if (prenom && typeof prenom === "object") return prenom;
  if (prenom !== undefined) v.prenom = prenom;
  if (c.civilite !== undefined) {
    if (c.civilite !== null && c.civilite !== "" && !CIVILITES.includes(c.civilite as CiviliteResa)) return { erreur: "La civilité n'est pas reconnue." };
    v.civilite = (c.civilite || null) as CiviliteResa | null;
  }
  const email = texte("email", BORNES.email, "L'adresse e-mail");
  if (email && typeof email === "object") return email;
  if (email !== undefined) {
    if (email && !EMAIL.test(email)) return { erreur: "L'adresse e-mail n'est pas valide." };
    v.email = email ? email.toLowerCase() : null;
  }
  const notes = texte("notes", BORNES.note, "La note", true);
  if (notes && typeof notes === "object") return notes;
  if (notes !== undefined) v.notes = notes;
  if (c.langue !== undefined) {
    const langue = c.langue === null || c.langue === "" ? null : lireLangue(c.langue);
    if (c.langue && !langue) return { erreur: "La langue n'est pas reconnue." };
    v.langue = langue;
  }
  if (c.etiquettes !== undefined) {
    if (!Array.isArray(c.etiquettes) || c.etiquettes.some((e) => typeof e !== "string")) return { erreur: "Les étiquettes sont illisibles." };
    const propres = (c.etiquettes as string[]).map(uneLigne).filter(Boolean);
    const longue = propres.find((e) => e.length > BORNES.etiquette);
    if (longue) return { erreur: `Une étiquette fait ${BORNES.etiquette} caractères au plus.` };
    // Sans répétition (ni casse ni accents ne comptent) ; la limite se juge après, et rien n'est retiré en silence
    const vues = new Set<string>(), uniques = propres.filter((e) => { const cle = cleEtiquette(e); if (vues.has(cle)) return false; vues.add(cle); return true; });
    if (uniques.length > BORNES.etiquettes) return { erreur: `Une fiche porte ${BORNES.etiquettes} étiquettes au plus.` };
    v.etiquettes = reunirEtiquettes(uniques);
    if (c.etiquettes_depart !== undefined) {
      if (!Array.isArray(c.etiquettes_depart) || c.etiquettes_depart.some((e) => typeof e !== "string")) return { erreur: "Les étiquettes sont illisibles." };
      v.etiquettes_depart = c.etiquettes_depart as string[];
    }
  }
  for (const cle of ["bloque", "optin_email", "optin_sms"] as const) {
    if (c[cle] === undefined) continue;
    if (typeof c[cle] !== "boolean") return { erreur: cle === "bloque" ? "« Client bloqué » se répond par Oui ou Non." : cle === "optin_sms" ? "L'accord pour les SMS se répond par Oui ou Non." : "L'accord pour les e-mails se répond par Oui ou Non." };
    v[cle] = c[cle] as boolean;
  }
  if (c.tables_preferees !== undefined) {
    const t = formeTablesPreferees(c.tables_preferees);
    if ("erreur" in t) return t;
    v.tables_preferees = t.tables;
  }
  if (c.plats_habituels !== undefined) {
    const p = formePlatsHabituels(c.plats_habituels);
    if ("erreur" in p) return p;
    v.plats_habituels = p.plats;
  }
  if (Object.keys(v).length === 0) return { erreur: "Rien à enregistrer." };
  return { valeurs: v };
}
/** Deux étiquettes sont la même sans regarder la casse ni les accents (définie avec le catalogue, reservationsEtiquettes.ts) */
export { cleEtiquette };

/** Ce que la base porte d'une fiche avant l'écriture */
export type FicheClientEnBase = {
  nom: string | null; prenom?: string | null; civilite?: string | null; email: string | null; notes: string | null;
  etiquettes?: string[] | null; langue?: string | null; bloque?: boolean | null; optin_email?: boolean | null; optin_email_le?: string | null; optin_sms?: boolean | null; optin_sms_le?: string | null; source?: string | null;
  tables_preferees?: unknown; plats_habituels?: unknown;
};
/** Les préférences telles que la route les a résolues : tables vérifiées contre le plan, plats composés avec la carte */
export type PreferencesResolues = { tables_preferees?: string[]; plats_habituels?: PlatHabituel[] };
/**
 * Ce qui s'écrit sur la fiche, face à ce qu'elle porte déjà :
 *   l'accord pour les e-mails d'information posé à Oui exige une adresse sur la fiche, et note la date (gardée si
 *   l'accord valait déjà pour la même adresse) ; posé à Non, sa date s'efface ;
 *   l'adresse change sans que l'accord soit redonné → l'accord tombe (il valait pour l'ancienne adresse) ;
 *   l'accord pour les SMS d'information suit le numéro, qui ne change pas : posé à Oui, il note la date (gardée s'il
 *   valait déjà) ; posé à Non, sa date s'efface ;
 *   une fiche reprise de l'ancien outil que le cahier change perd sa marque d'import, comme dans ecritureCahier.
 *   les tables préférées et les plats habituels ne s'écrivent que par `preferences`, une fois résolus par la route
 *   (ce que porte `v` pour eux n'est que la saisie brute, jamais écrite telle quelle).
 * `maj` vide : la saisie ne change rien, rien n'est à écrire.
 */
export function ecritureFicheClient(enBase: FicheClientEnBase, v: SaisieFicheClient, maintenant: string, preferences: PreferencesResolues = {}): { maj: Record<string, unknown> } | { erreur: string } {
  const maj: Record<string, unknown> = {};
  const pareil = (a: unknown, b: unknown) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  if (v.nom !== undefined && v.nom !== (enBase.nom ?? "")) maj.nom = v.nom;
  for (const cle of ["prenom", "civilite", "notes", "langue"] as const) if (v[cle] !== undefined && !pareil(v[cle], enBase[cle] || null)) maj[cle] = v[cle];
  const adresseChange = v.email !== undefined && !memeAdresse(enBase.email, v.email);
  if (adresseChange) maj.email = v.email;
  if (v.etiquettes !== undefined && !pareil(v.etiquettes, enBase.etiquettes ?? [])) maj.etiquettes = v.etiquettes;
  if (v.bloque !== undefined && v.bloque !== (enBase.bloque === true)) maj.bloque = v.bloque;
  if (preferences.tables_preferees !== undefined && !pareil(preferences.tables_preferees, lireTablesPreferees(enBase.tables_preferees))) maj.tables_preferees = preferences.tables_preferees;
  if (preferences.plats_habituels !== undefined && !pareil(preferences.plats_habituels, lirePlatsHabituels(enBase.plats_habituels))) maj.plats_habituels = preferences.plats_habituels;
  const adresseApres = (v.email !== undefined ? v.email : enBase.email) ?? "";
  const accordAvant = enBase.optin_email === true;
  if (v.optin_email === true) {
    if (!adresseApres.trim()) return { erreur: "Pour noter l'accord du client, il faut d'abord son adresse e-mail sur la fiche." };
    if (!accordAvant || adresseChange || !enBase.optin_email_le) { maj.optin_email = true; maj.optin_email_le = maintenant; }
  } else if (accordAvant && (v.optin_email === false || adresseChange)) { maj.optin_email = false; maj.optin_email_le = null; }
  if (v.optin_sms === true) {
    if (enBase.optin_sms !== true || !enBase.optin_sms_le) { maj.optin_sms = true; maj.optin_sms_le = maintenant; }
  } else if (v.optin_sms === false && (enBase.optin_sms === true || enBase.optin_sms_le)) { maj.optin_sms = false; maj.optin_sms_le = null; }
  if (Object.keys(maj).length === 0) return { maj };
  if (enBase.source === SOURCE_IMPORT) maj.source = null;
  maj.updated_at = maintenant;
  return { maj };
}

/** Les étiquettes déjà utilisées dans le fichier de l'établissement, sans répétition, en ordre alphabétique */
export function etiquettesUtilisees(listes: (readonly unknown[] | null | undefined)[], max = 200): string[] {
  const vues = new Map<string, string>();
  for (const liste of listes) for (const e of liste ?? []) {
    if (typeof e !== "string") continue;
    const propre = uneLigne(e), cle = cleEtiquette(propre);
    if (propre && propre.length <= BORNES.etiquette && cle !== "tags.new" && !vues.has(cle)) vues.set(cle, propre);
  }
  return [...vues.values()].sort((a, b) => a.localeCompare(b, "fr")).slice(0, max);
}
