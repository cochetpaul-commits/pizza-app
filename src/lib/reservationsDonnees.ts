/**
 * Les données des clients du cahier (25/12/2026) : qui en répond, combien de temps elles se gardent, ce que la page publique
 * en dit, et ce que l'effacement automatique retire. Règles pures, sans base ni écran.
 * Rien ne s'efface tant que la direction n'a pas allumé l'effacement automatique (`purge`, éteint au départ).
 */
export type DonneesClients = {
  /** La société qui répond des données (sa raison sociale), telle qu'elle est écrite aux clients ; vide tant qu'elle n'est pas saisie */
  responsable: string;
  /** L'adresse e-mail où un client demande à voir, corriger ou effacer ses données ; vide tant qu'elle n'est pas saisie */
  contact: string;
  /** Durée de conservation, en mois, après la dernière réservation ou le dernier contact */
  dureeMois: number;
  /** L'effacement automatique tourne chaque nuit */
  purge: boolean;
};
export const DUREE_DEPART_MOIS = 36, DUREE_MIN_MOIS = 12, DUREE_MAX_MOIS = 120;
export const donneesDefaut = (): DonneesClients => ({ responsable: "", contact: "", dureeMois: DUREE_DEPART_MOIS, purge: false });

const EMAIL = /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']{2,}$/;
const propre = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "");
const dureeLue = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) && v >= DUREE_MIN_MOIS && v <= DUREE_MAX_MOIS ? v : null);

/** Les réglages lus de la base : ce qui est illisible reprend sa valeur de départ ; seul un « vrai » franc allume l'effacement */
export function lireDonnees(v: unknown): DonneesClients {
  const b = (v && typeof v === "object" ? v : {}) as Record<string, unknown>, contact = propre(b.contact, 120);
  return { responsable: propre(b.responsable, 120), contact: EMAIL.test(contact) ? contact : "", dureeMois: dureeLue(b.dureeMois) ?? DUREE_DEPART_MOIS, purge: b.purge === true };
}

export const CONTACT_REFUSE = "Cette adresse e-mail n'est pas reconnue.";
export const DUREE_REFUSEE = `La durée de conservation se règle entre ${DUREE_MIN_MOIS / 12} et ${DUREE_MAX_MOIS / 12} ans.`;
export const INFORMATION_MANQUANTE = "Avant d'ouvrir la réservation en ligne, indiquez la société responsable des données et l'adresse où les clients peuvent écrire (Réglages, Fichier clients, « Données des clients »).";
export const INFORMATION_REQUISE = "La réservation en ligne est ouverte : la société responsable et l'adresse de contact ne peuvent pas être vidées.";
/** La page publique peut dire qui répond des données et où écrire */
export const informationComplete = (d: DonneesClients): boolean => d.responsable !== "" && d.contact !== "";

/** Un enregistrement partiel garde le reste ; une adresse illisible ou une durée hors bornes est refusée avec un message */
export function fusionnerDonnees(avant: DonneesClients, recu: unknown): { valeur: DonneesClients } | { erreur: string } {
  if (recu === undefined) return { valeur: avant };
  const r = (recu && typeof recu === "object" ? recu : {}) as Record<string, unknown>, d = { ...avant };
  if (typeof r.responsable === "string") d.responsable = propre(r.responsable, 120);
  if (typeof r.contact === "string") {
    const c = propre(r.contact, 120);
    if (c && !EMAIL.test(c)) return { erreur: CONTACT_REFUSE };
    d.contact = c;
  }
  if (r.dureeMois !== undefined) {
    const n = dureeLue(r.dureeMois);
    if (n == null) return { erreur: DUREE_REFUSEE };
    d.dureeMois = n;
  }
  if (typeof r.purge === "boolean") d.purge = r.purge;
  return { valeur: d };
}

/** « 3 ans », « 18 mois », « 2 ans et 6 mois » */
export function dureeLisible(mois: number): string {
  const ans = Math.floor(mois / 12), reste = mois % 12;
  if (ans === 0 || (ans === 1 && reste > 0)) return `${mois} mois`;
  return `${ans} an${ans > 1 ? "s" : ""}${reste ? ` et ${reste} mois` : ""}`;
}

/** Jamais moins d'un an, quoi que disent les réglages : une durée lue de travers n'efface pas l'année en cours */
const PLANCHER_MOIS = 12;
/**
 * Le jour limite : ce qui est d'avant ce jour a dépassé la durée de conservation. `aujourdhui` et le rendu sont des jours
 * AAAA-MM-JJ. Le 31 d'un mois qui n'en a pas 31 recule au dernier jour du mois.
 */
export function jourLimite(aujourdhui: string, dureeMois: number): string {
  const [a, m, j] = aujourdhui.split("-").map(Number), mois = Math.max(PLANCHER_MOIS, Math.floor(dureeMois) || DUREE_DEPART_MOIS);
  const total = a * 12 + (m - 1) - mois, an = Math.floor(total / 12), mo = total % 12;
  const dernier = new Date(Date.UTC(an, mo + 1, 0)).getUTCDate();
  return `${String(an).padStart(4, "0")}-${String(mo + 1).padStart(2, "0")}-${String(Math.min(j, dernier)).padStart(2, "0")}`;
}

/** Le nom que porte une réservation dont l'identité a été retirée ; c'est aussi à lui qu'on reconnaît qu'elle l'a déjà été */
export const NOM_EFFACE = "Effacé";
/**
 * Ce qu'on écrit sur une réservation trop ancienne, ou sur celles d'un client qui demande l'effacement : plus de nom, de
 * numéro, d'adresse ni de note. Le jour, l'heure, les couverts, la table et l'état restent, pour les statistiques.
 */
export const IDENTITE_RETIREE = { nom: NOM_EFFACE, prenom: null, civilite: null, telephone: null, email: null, notes: null, jeton: null } as const;

type FicheVue = { id: string; created_at: string; updated_at: string | null; importe_le?: string | null };
/**
 * Les fiches à effacer parmi celles lues : aucune réservation depuis le jour limite (ni à venir), et ni créée, ni modifiée,
 * ni importée depuis. `recentes` : les identifiants des fiches qui ont une réservation au jour limite ou après.
 * Une fiche reprise de Zenchef compte à partir du jour de l'import : l'ancien outil n'a pas transmis la date de la dernière visite.
 */
export function fichesAEffacer(fiches: readonly FicheVue[], recentes: ReadonlySet<string>, limite: string): string[] {
  const avant = (v: string | null | undefined) => !v || v.slice(0, 10) < limite;
  return fiches.filter((f) => !recentes.has(f.id) && f.created_at.slice(0, 10) < limite && avant(f.updated_at) && avant(f.importe_le)).map((f) => f.id);
}

/** Ce que l'effacement retirerait, ou a retiré */
export type ComptePurge = { /** Le jour limite appliqué */ limite: string; /** Réservations dont l'identité est retirée */ reservations: number; /** Fiches clients effacées */ fiches: number; /** Il en reste : le passage s'est arrêté à sa limite */ reste: boolean };
/** Au plus, par nuit et par établissement : une durée réglée par erreur ne vide pas le fichier en une fois */
export const PURGE_MAX_PAR_NUIT = 500;

/** Ce que la page publique doit savoir pour informer le client ; rien d'autre des réglages ne sort */
export type InformationPublique = { responsable: string; contact: string; dureeMois: number; /** Le restaurant note les appels reçus (« Qui appelle ») */ appels: boolean };
export type ParagrapheInformation = { titre: string; texte: string };
/** Ce que la page de réservation dit sous son bouton, avant le texte complet */
export const INFORMATION_COURTE = "Vos coordonnées servent à gérer votre réservation et à vous reconnaître la prochaine fois.";
/** Durée de garde des appels reçus, en jours (la même que dans la base et la tâche de la nuit) */
export const JOURS_APPELS = 14;

/**
 * L'information donnée au client sur ses données, en paragraphes courts (page de réservation et page de suivi).
 * Elle ne promet que ce que l'application fait : la durée est celle des réglages, l'effacement celui de `purge`.
 */
export function texteInformation(nomEtab: string, i: InformationPublique): ParagrapheInformation[] {
  const duree = dureeLisible(i.dureeMois), lieu = nomEtab.trim() || "le restaurant";
  return [
    { titre: "Qui garde vos données", texte: `${i.responsable}, qui exploite ${lieu}.` },
    { titre: "Ce que nous gardons, et pourquoi", texte: "Votre nom, votre prénom, votre numéro de téléphone, votre adresse e-mail, votre réservation (jour, heure, nombre de personnes) et ce que vous nous signalez, par exemple une allergie ou une table préférée. Nous nous en servons pour enregistrer votre réservation à votre demande, vous écrire à son sujet (confirmation, rappel, changement d'horaire, et parfois un mot après votre venue), et vous reconnaître et mieux vous recevoir la prochaine fois : c'est notre intérêt de restaurateur comme le vôtre." },
    ...(i.appels ? [{ titre: "Quand vous nous appelez", texte: `Votre numéro et l'heure de l'appel sont notés pendant ${JOURS_APPELS} jours, pour savoir qui appelle et vous rappeler si nous avons manqué votre appel. Ils s'effacent ensuite d'eux-mêmes. Les conversations ne sont pas enregistrées.` }] : []),
    { titre: "Qui les voit", texte: "L'équipe du restaurant, et les prestataires qui hébergent l'application et envoient nos e-mails, pour notre compte seulement. Vos données ne sont ni vendues ni cédées, et ne servent à aucune publicité sans votre accord." },
    { titre: "Combien de temps", texte: `${duree} après votre dernière réservation. Passé ce délai, votre fiche est effacée et vos anciennes réservations ne portent plus ni nom ni coordonnées. Nos copies de sauvegarde suivent avec quelques semaines de retard.` },
    { titre: "Vos droits", texte: `Vous pouvez demander à voir, corriger ou effacer vos données, ou vous opposer à leur usage, en écrivant à ${i.contact}. Nous répondons dans le mois. Si la réponse ne vous convient pas, vous pouvez vous adresser à la CNIL (cnil.fr).` },
  ];
}

/** L'information reçue du serveur par une page publique, relue champ par champ ; null si elle manque ou est incomplète */
export function lireInformation(v: unknown): InformationPublique | null {
  const b = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  if (typeof b.responsable !== "string" || !b.responsable.trim() || typeof b.contact !== "string" || !EMAIL.test(b.contact)) return null;
  return { responsable: b.responsable.trim(), contact: b.contact, dureeMois: dureeLue(b.dureeMois) ?? DUREE_DEPART_MOIS, appels: b.appels !== false };
}
