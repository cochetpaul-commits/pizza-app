import {
  CIVILITES, decalerJour, estJour, lireHeure, normaliserTelephone, ouverture, serviceDe,
  type CiviliteResa, type ReglagesResa, type ServiceResa,
} from "@/lib/reservations";

/**
 * Réservation en ligne (24/12/2026) : les règles de la page publique du site. Du calcul seulement, ni écran ni base
 * (testé dans __tests__/reservationsPublic.test.ts). Tout ce qui arrive ici vient d'un inconnu : rien n'est cru sur parole.
 */
export type DemandePublique = {
  jour: string;
  /** HH:MM */
  heure: string;
  service: ServiceResa;
  couverts: number;
  nom: string;
  prenom: string;
  /** Numéro normalisé (+33612345678) */
  telephone: string;
  email: string;
  civilite: CiviliteResa | null;
  jardin_souhaite: boolean;
  /** Le message du client, rangé dans les notes de la réservation */
  notes: string | null;
};

/** Couverts au plus pour une demande faite sur le site ; au-delà, on appelle */
export const COUVERTS_MAX_EN_LIGNE = 50;
/** Ce que le site répond quand le champ piège est rempli : rien qui renseigne un robot */
export const ERREUR_GENERIQUE = "Votre demande n'a pas pu être envoyée. Réessayez ou appelez-nous.";

const HEURE = /^([01]\d|2[0-3]):[0-5]\d$/;
const EMAIL = /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']{2,}$/;
/**
 * Prénom et nom : des lettres, des espaces, des apostrophes et des traits d'union, quarante caractères au plus.
 * Le prénom ouvre l'e-mail de confirmation, envoyé à une adresse que personne n'a vérifiée : ni point, ni barre,
 * ni chiffre, donc aucune adresse de site ne peut s'y glisser et partir sous le nom de la maison.
 */
export const NOM_MAX = 40;
const NOM_PROPRE = /^\p{L}[\p{L} '’-]*$/u;
/** Texte d'une ligne, sans caractère de contrôle ; null s'il est absent, vide ou trop long */
const ligne = (v: unknown, max: number): string | null | "trop_long" => {
  if (typeof v !== "string") return null;
  const s = v.replace(/[\u0000-\u001f\u007f]+/g, " ").trim();
  if (!s) return null;
  return s.length > max ? "trop_long" : s;
};

/**
 * Contrôle d'une demande venue du site. Renvoie les valeurs à enregistrer, ou un message à montrer tel quel.
 * Le champ `site` est un piège : invisible à l'écran, seul un robot le remplit.
 */
export function validerDemandePublique(corps: unknown): { valeurs: DemandePublique } | { erreur: string } {
  if (!corps || typeof corps !== "object" || Array.isArray(corps)) return { erreur: ERREUR_GENERIQUE };
  const c = corps as Record<string, unknown>;
  if (c.site !== undefined && c.site !== null && c.site !== "") return { erreur: ERREUR_GENERIQUE };

  if (!estJour(c.jour)) return { erreur: "La date n'est pas valide." };
  if (typeof c.heure !== "string" || !HEURE.test(c.heure) || !lireHeure(c.heure)) return { erreur: "L'heure n'est pas valide." };
  const couverts = typeof c.couverts === "number" ? c.couverts : typeof c.couverts === "string" && /^\d{1,3}$/.test(c.couverts.trim()) ? Number(c.couverts) : NaN;
  if (!Number.isInteger(couverts) || couverts < 1 || couverts > COUVERTS_MAX_EN_LIGNE) return { erreur: `Le nombre de personnes doit être entre 1 et ${COUVERTS_MAX_EN_LIGNE}.` };

  const prenom = ligne(c.prenom, NOM_MAX);
  if (!prenom) return { erreur: "Indiquez votre prénom." };
  if (prenom === "trop_long") return { erreur: "Le prénom est trop long." };
  if (!NOM_PROPRE.test(prenom)) return { erreur: "Le prénom ne peut contenir que des lettres, des espaces, des apostrophes et des traits d'union." };
  const nom = ligne(c.nom, NOM_MAX);
  if (!nom) return { erreur: "Indiquez votre nom." };
  if (nom === "trop_long") return { erreur: "Le nom est trop long." };
  if (!NOM_PROPRE.test(nom)) return { erreur: "Le nom ne peut contenir que des lettres, des espaces, des apostrophes et des traits d'union." };

  const telBrut = ligne(c.telephone, 40);
  if (!telBrut) return { erreur: "Indiquez votre numéro de téléphone." };
  const telephone = telBrut === "trop_long" ? null : normaliserTelephone(telBrut);
  if (!telephone) return { erreur: "Le numéro de téléphone n'est pas reconnu." };

  const email = ligne(c.email, 160);
  if (!email) return { erreur: "Indiquez votre adresse e-mail." };
  if (email === "trop_long" || !EMAIL.test(email)) return { erreur: "L'adresse e-mail n'est pas valide." };

  let civilite: CiviliteResa | null = null;
  if (c.civilite !== undefined && c.civilite !== null && c.civilite !== "") {
    if (!CIVILITES.includes(c.civilite as CiviliteResa)) return { erreur: "La civilité n'est pas reconnue." };
    civilite = c.civilite as CiviliteResa;
  }
  if (c.jardin_souhaite !== undefined && c.jardin_souhaite !== null && typeof c.jardin_souhaite !== "boolean") return { erreur: ERREUR_GENERIQUE };

  let notes: string | null = null;
  if (c.message !== undefined && c.message !== null) {
    if (typeof c.message !== "string") return { erreur: ERREUR_GENERIQUE };
    // Les retours à la ligne du message sont gardés, le reste des caractères de contrôle non
    const m = c.message.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f]+/g, " ").trim();
    if (m.length > 500) return { erreur: "Le message est trop long (500 caractères au plus)." };
    notes = m || null;
  }
  return {
    valeurs: {
      jour: c.jour, heure: c.heure, service: serviceDe(c.heure), couverts, nom, prenom, telephone, email: email.toLowerCase(),
      civilite, jardin_souhaite: c.jardin_souhaite === true, notes,
    },
  };
}

const HORLOGE_PARIS = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
/** Le jour et l'heure qu'il est à Paris à cet instant, été comme hiver (jamais l'heure du serveur, qui est en UTC) */
export function maintenantParis(date: Date): { jour: string; heure: string } {
  const p: Record<string, string> = {};
  for (const x of HORLOGE_PARIS.formatToParts(date)) p[x.type] = x.value;
  return { jour: `${p.year}-${p.month}-${p.day}`, heure: `${p.hour}:${p.minute}` };
}

/** Les jours qu'on peut proposer sur le site : d'aujourd'hui à la limite d'avance, ceux où un service au moins est ouvert */
export function joursProposables(reglages: ReglagesResa, maintenant: { jour: string }): string[] {
  const jours: string[] = [];
  for (let i = 0; i <= reglages.enLigne.avanceMaxJours; i++) {
    const jour = decalerJour(maintenant.jour, i);
    if (ouverture(jour, "midi", reglages).ouvert || ouverture(jour, "soir", reglages).ouvert) jours.push(jour);
  }
  return jours;
}

/**
 * Les essais d'un même visiteur (30/12/2026) : chaque demande envoyée, acceptée ou refusée, compte pour son adresse
 * de connexion, son numéro et son e-mail. Au-delà, sur dix minutes, on ne répond plus : ni sonde ni remplissage du cahier.
 */
export const FENETRE_ESSAIS_SECONDES = 600;
export const MAX_ESSAIS = { adresse: 10, telephone: 5, email: 5 } as const;
export type CleEssai = keyof typeof MAX_ESSAIS;
/** Vrai si l'un des compteurs (l'essai en cours compris) dépasse sa limite */
export const tropDEssais = (compteurs: Partial<Record<CleEssai, number>>): boolean =>
  (Object.keys(MAX_ESSAIS) as CleEssai[]).some((c) => (compteurs[c] ?? 0) > MAX_ESSAIS[c]);

/**
 * L'adresse de connexion du visiteur, lue dans les en-têtes posés par l'hébergeur (x-real-ip, sinon la première
 * de x-forwarded-for). null si elle manque ou ne ressemble pas à une adresse : on ne compte alors que le numéro et l'e-mail.
 */
export function adresseVisiteur(entete: (nom: string) => string | null): string | null {
  const brut = (entete("x-real-ip") ?? "").trim() || (entete("x-forwarded-for") ?? "").split(",")[0].trim();
  return /^[0-9a-fA-F:.]{3,45}$/.test(brut) ? brut.toLowerCase() : null;
}

/** Le nombre de personnes le plus grand que la page propose : la limite par réservation des réglages, sans dépasser celle du site */
export const couvertsMaxEnLigne = (reglages: ReglagesResa): number => Math.min(COUVERTS_MAX_EN_LIGNE, reglages.maxParReservation ?? COUVERTS_MAX_EN_LIGNE);

export const echapperHtml = (s: string): string =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

const DATE_LONGUE = new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long", year: "numeric" });
/** « 2026-12-16 » → « mercredi 16 décembre 2026 » */
export const jourEnClair = (jour: string): string => DATE_LONGUE.format(new Date(`${jour}T12:00:00Z`)).replace(/^(\D*)1 /, "$11er ");
/** « 19:30 » → « 19 h 30 », « 12:00 » → « 12 h » */
export const heureEnClair = (heure: string): string => (heure.slice(3, 5) === "00" ? `${Number(heure.slice(0, 2))} h` : `${Number(heure.slice(0, 2))} h ${heure.slice(3, 5)}`);

export const ADRESSE_CONTACT = "contact@bellomio.fr";
export type Confirmation = { etabNom: string; prenom?: string | null; jour: string; heure: string; couverts: number; statut: "confirmee" | "en_attente"; jardinSouhaite: boolean };

/**
 * Le prénom tel qu'il peut ouvrir un e-mail : des lettres seulement (voir NOM_PROPRE), sinon rien. Dans le cahier, le prénom
 * est une saisie libre de l'équipe ; ce qui n'y ressemble pas à un prénom n'est pas envoyé, et l'e-mail s'ouvre par « Bonjour, ».
 */
export const prenomPourCourriel = (prenom: unknown): string | null => {
  const p = typeof prenom === "string" ? prenom.trim() : "";
  return p && p.length <= NOM_MAX && NOM_PROPRE.test(p) ? p : null;
};

/**
 * Faut-il écrire au client ? (e-mail de confirmation, site et cahier). Vrai seulement si le réglage est actif, qu'une adresse
 * est notée, que ce n'est pas un client de passage (origine « sur place »), que le jour n'est pas passé (à Paris), ni,
 * le jour même, l'heure du repas (une demande régularisée après coup n'annonce pas « votre réservation est confirmée »), que
 * l'équipe n'a pas dit non pour cette fiche, ET que l'écriture est soit une création confirmée ou en attente, soit une
 * modification qui fait passer la réservation d'« en attente » à « confirmée ». Jamais pour une annulation, une arrivée,
 * un changement de table ou d'heure. `statutAvant` absent : c'est une création.
 */
export function doitConfirmer(c: {
  emailsActifs: boolean; email: string | null | undefined; origine: string | null | undefined;
  statutAvant?: string | null; statutApres: string | null | undefined; jour: string; maintenant: { jour: string; heure?: string }; sansCourriel?: boolean;
  /** L'heure de la réservation (HH:MM, les secondes sont ignorées) ; sans elle, ou sans l'heure qu'il est, seul le jour est regardé */
  heure?: string | null;
}): boolean {
  if (c.emailsActifs !== true || c.sansCourriel === true) return false;
  if (typeof c.email !== "string" || !c.email.trim()) return false;
  if (c.origine === "sur_place") return false;
  if (!estJour(c.jour) || c.jour < c.maintenant.jour) return false;
  if (c.jour === c.maintenant.jour && typeof c.heure === "string" && c.heure && c.maintenant.heure && c.heure.slice(0, 5) < c.maintenant.heure) return false;
  if (c.statutAvant == null) return c.statutApres === "confirmee" || c.statutApres === "en_attente";
  return c.statutAvant === "en_attente" && c.statutApres === "confirmee";
}

/**
 * L'e-mail envoyé au client : après sa demande sur le site, après une réservation prise dans le cahier, ou quand une
 * demande en attente est confirmée. Voix de la maison : on vouvoie, on répond dès la première phrase, des phrases courtes,
 * pas de tiret de ponctuation. Sans prénom, « Bonjour, ». Le html est échappé : le prénom vient d'un inconnu.
 */
export function texteConfirmation(c: Confirmation): { objet: string; texte: string; html: string } {
  const attente = c.statut === "en_attente";
  const prenom = (c.prenom ?? "").trim();
  const blocs: string[][] = [
    [prenom ? `Bonjour ${prenom},` : "Bonjour,"],
    attente
      ? [`Votre demande de réservation chez ${c.etabNom} est bien reçue.`, "Elle attend la réponse du restaurant. Nous revenons vers vous pour la confirmer."]
      : [`Votre réservation chez ${c.etabNom} est confirmée.`],
    [`Date : ${jourEnClair(c.jour)}`, `Heure : ${heureEnClair(c.heure)}`, `Personnes : ${c.couverts}`],
  ];
  if (c.jardinSouhaite) blocs.push(["Vous souhaitez le jardin. Nous vous y installons si la météo le permet.", "Au jardin, il n'y a pas de repli en salle en cas de mauvais temps."]);
  blocs.push([`Pour modifier ou annuler, répondez à ce mail ou écrivez à ${ADRESSE_CONTACT}.`]);
  blocs.push(["A presto,", "Pierre & Paul, et toute la squadra di Bello Mio"]);
  return {
    objet: attente ? `Votre demande de réservation chez ${c.etabNom}` : `Votre réservation chez ${c.etabNom}`,
    texte: blocs.map((b) => b.join("\n")).join("\n\n"),
    html: `<div style="font-family: Arial, Helvetica, sans-serif; font-size: 15px; line-height: 1.5; color: #1a1a1a;">${blocs.map((b) => `<p>${b.map(echapperHtml).join("<br>")}</p>`).join("")}</div>`,
  };
}
