import {
  ATTENDUS, VENUS, CIVILITES, afficherTelephone, decalerJour, estJour, lireHeure, normaliserTelephone, ouverture, serviceDe, sousOption,
  type CiviliteResa, type ReglagesResa, type ServiceResa, type StatutResa,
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

/**
 * Le téléphone du restaurant (réglage `telephoneRestaurant` du cahier), tel qu'on le montre au client : le numéro à
 * lire (« 06 39 98 00 00 », numéro fictif) et l'adresse du lien d'appel (« tel:+33639980000 »). null tant qu'aucun numéro lisible
 * n'est réglé : les textes gardent alors leur forme sans numéro.
 */
export function telephonePublic(numero: unknown): { lisible: string; lien: string } | null {
  const tel = normaliserTelephone(numero);
  return tel ? { lisible: afficherTelephone(tel), lien: `tel:${tel}` } : null;
}
/**
 * Un message public qui dit « appelez-nous » donne le numéro quand il est réglé : « … ou appelez-nous au 06 39 98 00 00. »
 * Sans numéro, ou pour un message qui n'en parle pas, le texte revient tel quel. Le repasser ne double pas le numéro.
 */
export function avecTelephone(message: string, numero: unknown): string {
  const tel = telephonePublic(numero);
  return tel ? message.replace(/(appelez-nous)(?! au )/gi, `$1 au ${tel.lisible}`) : message;
}
/** « répondez à ce mail ou écrivez à … », suivi de « ou appelez-nous au … » quand le numéro du restaurant est réglé */
export const joindre = (numero: unknown): string => {
  const tel = telephonePublic(numero);
  return tel ? `répondez à ce mail, écrivez à ${ADRESSE_CONTACT} ou appelez-nous au ${tel.lisible}` : `répondez à ce mail ou écrivez à ${ADRESSE_CONTACT}`;
};

export type Confirmation = {
  etabNom: string; prenom?: string | null; jour: string; heure: string; couverts: number; statut: "confirmee" | "en_attente"; jardinSouhaite: boolean;
  /** L'adresse de suivi (voir lienSuivi) ; sans elle, l'e-mail part sans lien, avec l'adresse de contact */
  lien?: string | null;
  /** Le téléphone du restaurant (réglage du cahier) ; sans lui, l'e-mail ne donne que l'adresse de contact */
  telephone?: string | null;
};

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
 * Jamais tant qu'elle est sous option (`option` : sa limite) : on ne confirme pas au client ce qui ne l'est pas encore.
 */
export function doitConfirmer(c: {
  emailsActifs: boolean; email: string | null | undefined; origine: string | null | undefined;
  statutAvant?: string | null; statutApres: string | null | undefined; jour: string; maintenant: { jour: string; heure?: string }; sansCourriel?: boolean;
  /** L'heure de la réservation (HH:MM, les secondes sont ignorées) ; sans elle, ou sans l'heure qu'il est, seul le jour est regardé */
  heure?: string | null;
  option?: string | null;
}): boolean {
  if (c.option) return false;
  if (c.emailsActifs !== true || c.sansCourriel === true) return false;
  if (typeof c.email !== "string" || !c.email.trim()) return false;
  if (c.origine === "sur_place") return false;
  if (!estJour(c.jour) || c.jour < c.maintenant.jour) return false;
  if (c.jour === c.maintenant.jour && typeof c.heure === "string" && c.heure && c.maintenant.heure && c.heure.slice(0, 5) < c.maintenant.heure) return false;
  if (c.statutAvant == null) return c.statutApres === "confirmee" || c.statutApres === "en_attente";
  return c.statutAvant === "en_attente" && c.statutApres === "confirmee";
}

/**
 * Une ligne d'e-mail : du texte ; une information (« Date : … »), montrée en grand dans un cadre ; ou un bouton (son
 * libellé puis l'adresse dans le texte brut). `ton` : le geste attendu est plein, l'autre est au trait, l'annulation en rouge.
 */
export type TonBouton = "plein" | "trait" | "annuler";
export type LigneCourriel = string | { info: string; valeur: string } | { lien: string; bouton: string; ton?: TonBouton; /** Cinq étoiles au-dessus du bouton, vers la même page */ etoiles?: boolean };
export type Courriel = { objet: string; texte: string; html: string };
export const SIGNATURE: LigneCourriel[] = ["A presto,", "Pierre & Paul, et toute la squadra di Bello Mio"];
export const salut = (prenom: string | null | undefined): LigneCourriel[] => { const p = (prenom ?? "").trim(); return [p ? `Bonjour ${p},` : "Bonjour,"]; };
export const rendezVous = (c: { jour: string; heure: string; couverts: number }): LigneCourriel[] => [{ info: "Date", valeur: jourEnClair(c.jour) }, { info: "Heure", valeur: heureEnClair(c.heure) }, { info: "Personnes", valeur: String(c.couverts) }];

/**
 * L'habillage des e-mails (25/12/2026, demande de Paul) : la charte de la maison (fond crème, cadre blanc, terracotta),
 * le nom du restaurant en tête, un titre qui dit tout, la réservation dans un cadre, de gros boutons. En tableaux, avec les
 * largeurs et les fonds en attributs et les styles écrits sur chaque balise : Outlook sur ordinateur ignore le reste (il montre des coins droits). Aucune image : rien à « afficher », rien de suivi.
 */
const C = { creme: "#f2ede4", texte: "#1a1a1a", gris: "#6b6257", bord: "#ddd6c8", accent: "#D4775A", rouge: "#a8322a", or: "#e0a21b" };
const POLICE = "'DM Sans', Arial, Helvetica, sans-serif", TITRE = "Oswald, 'Arial Narrow', Arial, Helvetica, sans-serif";
const TONS: Record<TonBouton, { fond: string; texte: string; bord: string }> = {
  plein: { fond: C.accent, texte: "#ffffff", bord: C.accent },
  trait: { fond: "#ffffff", texte: C.texte, bord: C.texte },
  annuler: { fond: "#ffffff", texte: C.rouge, bord: C.rouge },
};
/** Met en page des blocs de lignes : texte brut et html, où tout est échappé (le prénom vient d'un inconnu). `titre` : la grande ligne du haut */
export function composer(objet: string, blocs: LigneCourriel[][], habillage: { etabNom: string; titre: string }): Courriel {
  const e = echapperHtml;
  const enTexte = (l: LigneCourriel) => (typeof l === "string" ? l : "info" in l ? `${l.info} : ${l.valeur}` : `${l.bouton} : ${l.lien.replace(/^mailto:([^?]*).*$/, "$1")}`);
  const bloc = (b: LigneCourriel[]): string => {
    const texte = b.filter((l) => typeof l === "string"), infos = b.filter((l) => typeof l === "object" && "info" in l), boutons = b.filter((l) => typeof l === "object" && "lien" in l);
    return [
      texte.length ? `<p style="margin: 0 0 16px;">${texte.map((l) => e(l).replace(/ ([:?!])/g, "&nbsp;$1")).join("<br>")}</p>` : "",
      infos.length ? `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin: 0 0 20px; background: ${C.creme}; border-radius: 12px;"><tr><td style="padding: 14px 18px;">${infos.map((l) => `<p style="margin: 3px 0; font-size: 17px;"><span style="color: ${C.gris}; font-size: 14px;">${e(l.info)} : </span><b>${e(l.valeur)}</b></p>`).join("")}</td></tr></table>` : "",
      ...boutons.map((l) => {
        const t = TONS[l.ton ?? "trait"];
        const etoiles = l.etoiles ? `<p style="margin: 0 0 12px; text-align: center; font-size: 38px; line-height: 44px;"><a href="${e(l.lien)}" aria-label="${e(l.bouton)}" style="color: ${C.or}; text-decoration: none; letter-spacing: 6px;"><span aria-hidden="true">&#9733;&#9733;&#9733;&#9733;&#9733;</span></a></p>` : "";
        return `${etoiles}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin: 0 0 12px; border-collapse: separate;"><tr><td align="center" bgcolor="${t.fond}" style="background: ${t.fond}; border: 2px solid ${t.bord}; border-radius: 28px; padding: 0;"><a href="${e(l.lien)}" style="display: block; padding: 14px 18px; font-size: 17px; line-height: 22px; font-weight: bold; text-align: center; text-decoration: none; color: ${t.texte};">${e(l.bouton)}</a></td></tr></table>`;
      }),
    ].join("");
  };
  return {
    objet,
    texte: blocs.map((b) => b.map(enTexte).join("\n")).join("\n\n"),
    html: `<!DOCTYPE html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="color-scheme" content="light"><title>${e(objet)}</title></head>`
      + `<body bgcolor="${C.creme}" style="margin: 0; padding: 0; background: ${C.creme};"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background: ${C.creme};"><tr><td align="center" style="padding: 24px 12px;">`
      + `<table role="presentation" width="520" cellpadding="0" cellspacing="0" style="width: 100%; max-width: 520px;"><tr><td align="center" style="padding: 0 0 16px; font-family: ${TITRE}; font-size: 26px; font-weight: bold; letter-spacing: 3px; text-transform: uppercase; color: ${C.accent};">${e(habillage.etabNom)}</td></tr>`
      + `<tr><td style="background: #ffffff; border: 1px solid ${C.bord}; border-radius: 14px; padding: 26px 22px 10px; font-family: ${POLICE}; font-size: 16px; line-height: 1.5; color: ${C.texte};">`
      + `<h1 style="margin: 0 0 18px; font-family: ${TITRE}; font-size: 25px; line-height: 1.2; font-weight: bold; color: ${C.texte};">${e(habillage.titre)}</h1>`
      + `${blocs.map(bloc).join("")}</td></tr></table></td></tr></table></body></html>`,
  };
}

/** Ce que les boutons d'un e-mail ajoutent au lien de suivi : la page prépare le geste, le client l'approuve d'un appui. Ouvrir le lien ne change rien (des messageries ouvrent les liens toutes seules). */
export type GesteLien = "confirmer" | "annuler";
export const lienGeste = (lien: string, geste: GesteLien): string => `${lien}${lien.includes("?") ? "&" : "?"}geste=${geste}`;
export const lireGeste = (v: unknown): GesteLien | null => (v === "confirmer" || v === "annuler" ? v : null);

/**
 * L'e-mail envoyé au client : après sa demande sur le site, après une réservation prise dans le cahier, ou quand une
 * demande en attente est confirmée. Voix de la maison : on vouvoie, on répond dès la première phrase, des phrases courtes,
 * pas de tiret de ponctuation. Sans prénom, « Bonjour, ». Le html est échappé : le prénom vient d'un inconnu.
 * Avec un lien de suivi, des boutons ; sans lien, il écrit à l'adresse de contact.
 */
export function texteConfirmation(c: Confirmation): Courriel {
  const attente = c.statut === "en_attente";
  const blocs: LigneCourriel[][] = [
    salut(c.prenom),
    attente
      ? [`Votre demande de réservation chez ${c.etabNom} est bien reçue.`, "Elle attend la réponse du restaurant. Nous revenons vers vous pour la confirmer."]
      : [`Votre réservation chez ${c.etabNom} est confirmée.`, "Nous vous attendons."],
    rendezVous(c),
  ];
  if (c.jardinSouhaite) blocs.push(["Vous souhaitez le jardin. Nous vous y installons si la météo le permet.", "Au jardin, il n'y a pas de repli en salle en cas de mauvais temps."]);
  if (c.lien) {
    blocs.push(["Un empêchement ? Prévenez-nous en un instant, sans appeler."]);
    blocs.push([{ lien: c.lien, bouton: attente ? "Voir ma demande" : "Voir ma réservation", ton: "plein" }, { lien: lienGeste(c.lien, "annuler"), bouton: attente ? "Annuler ma demande" : "Annuler ma réservation", ton: "annuler" }]);
    blocs.push([`Pour changer l'heure ou le nombre de personnes, ${joindre(c.telephone)}.`]);
  } else blocs.push([`Pour modifier ou annuler, ${joindre(c.telephone)}.`]);
  blocs.push(SIGNATURE);
  return composer(attente ? `Votre demande de réservation chez ${c.etabNom}` : `Votre réservation chez ${c.etabNom}`, blocs, { etabNom: c.etabNom, titre: attente ? "Demande bien reçue" : "Votre table est réservée" });
}

/**
 * Suivi par le client (24/12/2026) : le lien secret de l'e-mail mène à /reserver/suivi, où il annule ou reconfirme.
 */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** Un jeton de suivi bien formé (un uuid) ; rien d'autre n'est cherché en base */
export const estJeton = (v: unknown): v is string => typeof v === "string" && UUID.test(v);

/**
 * L'origine des liens envoyés par e-mail, lue dans la variable d'environnement de l'adresse publique de l'appli :
 * « https://exemple.fr », sans chemin ni barre finale. null si elle manque ou n'est pas une adresse https : l'e-mail
 * part alors sans lien. Aucun nom de domaine n'est écrit dans le code.
 */
export function origineLiens(brut: string | null | undefined): string | null {
  const s = (brut ?? "").trim();
  if (!s) return null;
  try {
    const u = new URL(s);
    if (u.protocol !== "https:" || !u.hostname.includes(".") || u.username || u.password) return null;
    return u.origin;
  } catch { return null; }
}
/** L'adresse de suivi d'une réservation ; null sans origine connue ou sans jeton */
export const lienSuivi = (origine: string | null | undefined, jeton: string | null | undefined): string | null =>
  origine && estJeton(jeton) ? `${origine}/reserver/suivi?r=${jeton.toLowerCase()}` : null;

/** L'heure du repas est-elle encore à venir, à Paris ? (le jour d'abord, puis l'heure le jour même) */
const repasAVenir = (jour: string, heure: string, maintenant: { jour: string; heure: string }): boolean =>
  estJour(jour) && (jour > maintenant.jour || (jour === maintenant.jour && String(heure).slice(0, 5) > maintenant.heure));

/**
 * Ce que le client peut faire depuis son lien. Annuler : tant que la réservation est attendue (en attente, confirmée,
 * à reconfirmer, reconfirmée) et que l'heure du repas n'est pas passée à Paris. Reconfirmer : seulement quand le rappel
 * de la veille l'a demandé (à reconfirmer), même condition d'heure.
 */
export function actionsSuivi(c: { statut: string | null | undefined; jour: string; heure: string; maintenant: { jour: string; heure: string } }): { annulable: boolean; reconfirmable: boolean } {
  const aVenir = repasAVenir(c.jour, c.heure, c.maintenant);
  return { annulable: aVenir && ATTENDUS.includes(c.statut as StatutResa), reconfirmable: aVenir && c.statut === "a_reconfirmer" };
}

/** Combien de jours après le repas le lien de suivi répond encore ; passé ce délai, il se lit comme un lien inconnu */
export const JOURS_LIEN_SUIVI = 30;
/** Le lien de suivi est-il périmé ? Vrai quand le repas date de plus de JOURS_LIEN_SUIVI jours, à Paris (ou jour illisible) */
export const lienPerime = (jour: string, aujourdhui: string): boolean =>
  !estJour(jour) || !estJour(aujourdhui) || jour < decalerJour(aujourdhui, -JOURS_LIEN_SUIVI);

/**
 * L'adresse d'une page telle qu'on peut la garder dans un journal technique : sous /reserver, tout ce qui suit le
 * chemin est coupé (le jeton du lien de suivi est dans la chaîne de requête). Les autres adresses restent entières.
 */
export function adresseSansJeton(adresse: string): string {
  try {
    const u = new URL(adresse);
    return u.pathname === "/reserver" || u.pathname.startsWith("/reserver/") ? u.origin + u.pathname : adresse;
  } catch {
    // Adresse illisible : dans le doute, rien après le « ? » ni le « # »
    return adresse.split(/[?#]/)[0];
  }
}

export type EtatClient = "en attente de confirmation" | "confirmée" | "annulée" | "passée";
/**
 * L'état dit au client, en mots simples : il n'apprend ni « à reconfirmer », ni « absent », ni l'avancée de sa table.
 * Un état inconnu se lit « en attente de confirmation » : on ne promet pas une table qu'on ne connaît pas.
 */
export function etatPourClient(statut: string | null | undefined): EtatClient {
  if (statut === "annulee") return "annulée";
  if (statut === "confirmee" || statut === "a_reconfirmer" || statut === "reconfirmee") return "confirmée";
  if (statut === "no_show" || VENUS.includes(statut as StatutResa)) return "passée";
  return "en attente de confirmation";
}

/**
 * L'état montré sur la page de suivi : celui d'etatPourClient, sauf quand l'heure du repas est passée à Paris. Une
 * réservation d'hier restée « confirmée » se lit alors « passée » (plus aucun geste n'est proposé) ; une annulée reste annulée.
 */
export function etatSuivi(c: { statut: string | null | undefined; jour: string; heure: string; maintenant: { jour: string; heure: string }; option?: string | null }): EtatClient {
  // Sous option, le restaurant n'a pas encore confirmé : la page de suivi ne dit pas le contraire
  const etat = sousOption({ statut: c.statut, option_jusqu_au: c.option }) ? "en attente de confirmation" : etatPourClient(c.statut);
  return etat !== "annulée" && estJour(c.jour) && !repasAVenir(c.jour, c.heure, c.maintenant) ? "passée" : etat;
}

/** Une réservation prise depuis moins longtemps que cela ne reçoit pas le rappel : sa confirmation vient de partir */
export const HEURES_AVANT_RAPPEL = 12;

/**
 * Faut-il envoyer le rappel de la veille ? Vrai seulement si le réglage est actif, qu'une adresse est notée, que ce
 * n'est pas un client de passage, que la réservation est confirmée (ni en attente, ni déjà à reconfirmer, ni annulée)
 * et qu'elle est pour demain, à Paris. Le rappel part une seule fois : c'est le journal qui le garantit.
 * Avec `creeLe` (horodatage ISO de la prise) et `instant` (l'heure qu'il est, en millisecondes) : pas de rappel pour
 * une réservation prise depuis moins de HEURES_AVANT_RAPPEL heures, qui vient de recevoir sa confirmation.
 */
export function doitRappeler(c: {
  rappelActif: boolean; email: string | null | undefined; origine: string | null | undefined; statut: string | null | undefined; jour: string; maintenant: { jour: string };
  creeLe?: string | null; instant?: number; /** Sa limite d'option : sous option, aucun rappel */ option?: string | null;
  /** Son service est couvert par une fermeture exceptionnelle : on ne demande pas au client de confirmer sa venue dans un restaurant fermé */ ferme?: boolean;
}): boolean {
  if (c.ferme) return false;
  if (c.option) return false;
  if (c.rappelActif !== true) return false;
  if (typeof c.email !== "string" || !c.email.trim()) return false;
  if (c.origine === "sur_place") return false;
  if (c.statut !== "confirmee") return false;
  if (typeof c.creeLe === "string" && typeof c.instant === "number") {
    const prise = new Date(c.creeLe).getTime();
    if (!Number.isNaN(prise) && c.instant - prise < HEURES_AVANT_RAPPEL * 3600 * 1000) return false;
  }
  return estJour(c.jour) && estJour(c.maintenant.jour) && c.jour === decalerJour(c.maintenant.jour, 1);
}

export type Rappel = { etabNom: string; prenom?: string | null; jour: string; heure: string; couverts: number; lien: string; /** Le téléphone du restaurant, s'il est réglé */ telephone?: string | null };
/** Le rappel de la veille : on demande au client de confirmer sa venue ou d'annuler, par deux boutons */
export function texteRappel(c: Rappel): Courriel {
  return composer(`Votre réservation de demain chez ${c.etabNom}`, [
    salut(c.prenom),
    [`Votre table chez ${c.etabNom} est réservée pour demain.`, "Merci de nous confirmer votre venue."],
    rendezVous(c),
    [{ lien: lienGeste(c.lien, "confirmer"), bouton: "Je confirme ma venue", ton: "plein" }, { lien: lienGeste(c.lien, "annuler"), bouton: "J'annule ma réservation", ton: "annuler" }],
    [`Pour changer l'heure ou le nombre de personnes, ${joindre(c.telephone)}.`],
    SIGNATURE,
  ], { etabNom: c.etabNom, titre: "À demain ?" });
}

export type Annulation = { etabNom: string; prenom?: string | null; jour: string; heure: string; couverts: number; /** Le téléphone du restaurant, s'il est réglé */ telephone?: string | null };
/** L'e-mail qui confirme au client l'annulation qu'il vient de faire depuis son lien */
export function texteAnnulation(c: Annulation): Courriel {
  return composer(`Votre réservation chez ${c.etabNom} est annulée`, [
    salut(c.prenom),
    [`Votre réservation chez ${c.etabNom} est annulée.`],
    rendezVous(c),
    [`Pour réserver à nouveau, ${joindre(c.telephone)}.`],
    SIGNATURE,
  ], { etabNom: c.etabNom, titre: "Réservation annulée" });
}

/** Essais par adresse de connexion sur la page de suivi (lecture et geste comptent), sur la même fenêtre de dix minutes */
export const MAX_ESSAIS_SUIVI = 30;
