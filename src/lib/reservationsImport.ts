/**
 * Import du fichier clients de Zenchef dans le cahier de réservations (24/12/2026) : les règles partagées par
 * l'écran d'import, la route /api/reservations/clients/import et la fiche client du cahier.
 * Pas d'accès à la base ni au réseau ici, seulement du calcul (testé dans __tests__/reservationsImport.test.ts).
 *
 * Ce que la direction a arrêté : une fiche par numéro de téléphone, les fiches sans téléphone sont écartées, les
 * étiquettes et les notes sont reprises ; les dates de naissance, les allergies, l'e-mail et le téléphone
 * professionnels et la société ne sont PAS repris (ces colonnes ne sont jamais lues).
 */
import { CIVILITES, normaliserTelephone, type CiviliteResa } from "@/lib/reservations";

/** La marque d'une fiche créée par cet import : elle seule peut être réécrite par un nouvel import */
export const SOURCE_IMPORT = "zenchef";
/** Fiches par envoi au serveur, au plus (le fichier entier ne part jamais en un seul appel) */
export const LOT_MAX = 500;
/** Les longueurs que la fiche client et la réservation acceptent déjà (validerSaisie, note du client) */
export const BORNES = { nom: 120, prenom: 80, email: 160, note: 500, etiquette: 40, etiquettes: 20, visites: 9999 };

/** Une fiche prête à écrire : ce que le navigateur envoie, et ce que le serveur revalide en entier */
export type FicheImport = {
  /** Numéro normalisé (+33639981234) */
  telephone: string;
  /** Vide quand le fichier ne donne ni nom ni prénom */
  nom: string;
  prenom: string | null;
  civilite: CiviliteResa | null;
  email: string | null;
  /** Code de langue en minuscules (« fr », « en ») */
  langue: string | null;
  /** Réservations comptées par l'ancien outil */
  visites: number;
  /** « Déjà pas venu » dans l'ancien outil */
  absence: boolean;
  bloque: boolean;
  etiquettes: string[];
  notes: string | null;
  optin_email: boolean;
  optin_email_le: string | null;
  optin_sms: boolean;
  optin_sms_le: string | null;
  /** Création de la fiche dans l'ancien outil */
  cree_le: string | null;
};

export type BilanImport = {
  /** Lignes de clients lues dans le fichier */
  lues: number;
  /** Fiches qui seront écrites : une par numéro */
  reprises: number;
  /** Lignes réunies à une autre fiche du même numéro */
  fusionnees: number;
  /** Lignes écartées : pas de téléphone */
  sansTelephone: number;
  /** Lignes écartées : numéro illisible */
  illisibles: number;
};

/* ── Lecture du CSV ────────────────────────────────────── */

/**
 * Lit un CSV à points-virgules : champs entre guillemets ou non, guillemets doublés, retours à la ligne dans un
 * champ entre guillemets, marque d'ordre des octets en tête. Les lignes entièrement vides sont ignorées.
 * `incomplet` : le texte s'arrête au milieu d'un champ entre guillemets (fichier coupé).
 */
export function lireCsv(texte: string, separateur = ";"): { lignes: string[][]; incomplet: boolean } {
  const lignes: string[][] = [];
  let ligne: string[] = [];
  let champ = "";
  let entre = false;
  // Vrai dès qu'un champ a été ouvert par un guillemet : « "" » seul sur une ligne est un champ vide, pas une ligne vide
  let cite = false;
  const finLigne = () => {
    ligne.push(champ);
    if (ligne.length > 1 || champ !== "" || cite) lignes.push(ligne);
    ligne = []; champ = ""; cite = false;
  };
  let i = texte.charCodeAt(0) === 0xfeff ? 1 : 0;
  for (; i < texte.length; i++) {
    const c = texte[i];
    if (entre) {
      if (c !== '"') { champ += c; continue; }
      if (texte[i + 1] === '"') { champ += '"'; i++; } else entre = false;
      continue;
    }
    if (c === '"' && champ === "") { entre = true; cite = true; }
    else if (c === separateur) { ligne.push(champ); champ = ""; }
    else if (c === "\n") finLigne();
    else if (c === "\r") { if (texte[i + 1] === "\n") i++; finLigne(); }
    else champ += c;
  }
  if (champ !== "" || ligne.length > 0 || cite) finLigne();
  return { lignes, incomplet: entre };
}

/* ── En-têtes ──────────────────────────────────────────── */

/** Les colonnes lues, par leur nom exact dans l'export. Les autres (naissance, allergies, société…) ne sont pas lues. */
const COLONNES = {
  prenom: "First Name", nom: "Last Name", civilite: "Civility", email: "Email", telephone: "Phone",
  optinEmail: "Email optin market", optinEmailLe: "Registration date optin mail", optinSms: "SMS optin market", optinSmsLe: "Registration date optin SMS",
  langue: "Lang", absence: "Has no show", bloque: "Is blacklisted", notes: "Guest notes", etiquettes: "Guest tags",
  maj: "Updated at", creeLe: "Created at",
} as const;
/** La colonne du nombre de réservations porte le nom de l'établissement (« Bookings number Bello Mio ») */
const DEBUT_VISITES = "bookings number";
type Cle = keyof typeof COLONNES | "visites";
export type IndexColonnes = Record<Cle, number>;

export const ERREUR_FICHIER = "Ce fichier ne ressemble pas à l'export des clients de Zenchef. Dans Zenchef, exportez la liste des clients au format CSV, puis choisissez ce fichier ici.";

/** Où se trouve chaque colonne attendue ; un message clair si le fichier n'est pas cet export */
export function verifierEntetes(entetes: string[] | undefined): { index: IndexColonnes } | { erreur: string } {
  if (!entetes || entetes.length < 2) return { erreur: ERREUR_FICHIER };
  const noms = entetes.map((e) => e.trim().toLowerCase());
  const index = {} as IndexColonnes;
  const manquantes: string[] = [];
  for (const [cle, nom] of Object.entries(COLONNES) as [keyof typeof COLONNES, string][]) {
    const i = noms.indexOf(nom.toLowerCase());
    if (i < 0) manquantes.push(nom); else index[cle] = i;
  }
  const v = noms.findIndex((n) => n.startsWith(DEBUT_VISITES));
  if (v < 0) manquantes.push("Bookings number"); else index.visites = v;
  if (manquantes.length === 0) return { index };
  // Presque rien de reconnu : ce n'est pas cet export. Quelques colonnes absentes : on dit lesquelles.
  if (manquantes.length > 4) return { erreur: ERREUR_FICHIER };
  return { erreur: `${ERREUR_FICHIER} Colonnes introuvables : ${manquantes.join(", ")}.` };
}

/* ── Conversion d'une ligne ────────────────────────────── */

/** Un demi-caractère resté seul (moitié d'un emoji, par exemple) : la base refuse le texte qui en porte un */
const PAIRE_OU_DEMI = /[\uD800-\uDBFF][\uDC00-\uDFFF]|[\uD800-\uDFFF]/g;
const sansDemi = (s: string): string => s.replace(PAIRE_OU_DEMI, (m) => (m.length === 2 ? m : ""));
/** Texte sans caractère nul ni demi-caractère isolé (la base les refuse), espaces de bord retirés */
const propre = (v: unknown): string => (typeof v === "string" ? sansDemi(v.replace(/\u0000/g, "")).trim() : "");
/** Les `n` premiers caractères, sans jamais finir au milieu d'un emoji (la coupe laisserait un demi-caractère) */
export function couper(s: string, n: number): string {
  const t = s.slice(0, n);
  return /[\uD800-\uDBFF]$/.test(t) ? t.slice(0, -1) : t;
}
/** Sur une seule ligne : un nom ou une étiquette ne porte pas de retour à la ligne */
const surUneLigne = (v: unknown): string => propre(v).replace(/\s+/g, " ");
/** L'export met une apostrophe devant ce qu'un tableur prendrait pour une formule (+33…, -, =…) */
const sansApostrophe = (s: string): string => (s.startsWith("'") ? s.slice(1).trim() : s);
const oui = (v: unknown): boolean => ["yes", "oui", "true", "1"].includes(propre(v).toLowerCase());
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function lireEmail(v: unknown): string | null {
  const s = propre(v).toLowerCase();
  return s && s.length <= BORNES.email && EMAIL.test(s) ? s : null;
}

/** mr → m ; mrs et ms → mme ; mx et le reste → vide */
export function lireCivilite(v: unknown): CiviliteResa | null {
  const s = propre(v).toLowerCase().replace(/\.$/, "");
  return s === "mr" ? "m" : s === "mrs" || s === "ms" ? "mme" : null;
}

/** « fr », « en », « pt-br »… en minuscules ; rien si ce n'est pas un code de langue */
export function lireLangue(v: unknown): string | null {
  const s = propre(v).toLowerCase().replace("_", "-");
  return /^[a-z]{2,3}(-[a-z0-9]{2,4})?$/.test(s) ? s : null;
}

/** Étiquettes séparées par des virgules : sans « tags.new » (automatique), sans doublon, bornées */
export function lireEtiquettes(v: unknown): string[] {
  const brutes = Array.isArray(v) ? v : typeof v === "string" ? v.split(",") : [];
  return reunirEtiquettes(brutes.map((e) => couper(sansApostrophe(surUneLigne(e)), BORNES.etiquette).trim()));
}

/** Réunit des listes d'étiquettes sans répétition (ni casse ni accents ne comptent), dans l'ordre d'arrivée */
export function reunirEtiquettes(...listes: (readonly unknown[] | null | undefined)[]): string[] {
  const vues = new Set<string>();
  const sortie: string[] = [];
  for (const liste of listes) for (const e of liste ?? []) {
    if (typeof e !== "string" || !e.trim()) continue;
    const cle = e.trim().normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    if (cle === "tags.new" || vues.has(cle) || sortie.length >= BORNES.etiquettes) continue;
    vues.add(cle);
    sortie.push(e.trim());
  }
  return sortie;
}

export function lireNote(v: unknown): string | null {
  const s = couper(sansApostrophe(propre(v)), BORNES.note).trim();
  return s || null;
}

const HORLOGE_PARIS = new Intl.DateTimeFormat("en-US", { timeZone: "Europe/Paris", hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
/** L'avance de l'heure de Paris sur l'heure universelle à cet instant, en millisecondes */
function avanceParis(instant: number): number {
  const p: Record<string, number> = {};
  for (const { type, value } of HORLOGE_PARIS.formatToParts(new Date(instant))) if (type !== "literal") p[type] = Number(value);
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - instant;
}

/**
 * « AAAA-MM-JJ HH:MM:SS » (ou « AAAA-MM-JJ ») de l'export, lu comme une heure de Paris : l'export ne dit pas son
 * fuseau, et c'est celui du restaurant. « - », vide ou date impossible : rien.
 */
export function lireDateExport(v: unknown): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2})(?::(\d{2}))?)?$/.exec(sansApostrophe(propre(v)));
  if (!m) return null;
  const [a, mo, j, h, mi, s] = [1, 2, 3, 4, 5, 6].map((i) => Number(m[i] ?? 0));
  const naif = Date.UTC(a, mo - 1, j, h, mi, s);
  const d = new Date(naif);
  if (a < 1990 || d.getUTCMonth() !== mo - 1 || d.getUTCDate() !== j || h > 23 || mi > 59 || s > 59) return null;
  return new Date(naif - avanceParis(naif - avanceParis(naif))).toISOString();
}

/** Un instant déjà converti (ce que le navigateur renvoie au serveur) ; rien s'il est illisible ou hors du plausible */
function lireInstant(v: unknown, maintenant: number): string | null {
  if (typeof v !== "string" || v.length > 40) return null;
  const t = Date.parse(v);
  return Number.isFinite(t) && t > Date.UTC(1990, 0, 1) && t < maintenant + 86_400_000 ? new Date(t).toISOString() : null;
}

function lireVisites(v: unknown): number {
  const n = typeof v === "number" ? v : /^\d+$/.test(propre(v)) ? Number(propre(v)) : 0;
  return Number.isInteger(n) && n > 0 ? Math.min(n, BORNES.visites) : 0;
}

/** Le nom de famille ; sans lui, le prénom tient lieu de nom (la fiche se retrouve par lui) */
function lireIdentite(nomBrut: unknown, prenomBrut: unknown): { nom: string; prenom: string | null } {
  const nom = couper(surUneLigne(nomBrut), BORNES.nom).trim(), prenom = couper(surUneLigne(prenomBrut), BORNES.prenom).trim();
  return nom ? { nom, prenom: prenom || null } : { nom: prenom, prenom: null };
}

type FicheLue = { fiche: FicheImport; maj: string | null; rang: number };
export type LigneConvertie = { fiche: FicheImport; maj: string | null } | { ecart: "sans_telephone" | "illisible" };

/** Une ligne du fichier devient une fiche, ou est écartée (pas de téléphone, numéro illisible) */
export function convertirLigne(ligne: string[], index: IndexColonnes): LigneConvertie {
  const c = (cle: Cle) => ligne[index[cle]] ?? "";
  const brut = sansApostrophe(propre(c("telephone")));
  if (!brut) return { ecart: "sans_telephone" };
  const telephone = normaliserTelephone(brut);
  if (!telephone) return { ecart: "illisible" };
  const email = lireEmail(c("email"));
  // L'accord pour les e-mails vaut pour une adresse : sans adresse lisible, il n'y a rien à quoi l'attacher
  const optinEmail = !!email && oui(c("optinEmail")), optinSms = oui(c("optinSms"));
  return {
    maj: lireDateExport(c("maj")),
    fiche: {
      telephone, ...lireIdentite(c("nom"), c("prenom")), civilite: lireCivilite(c("civilite")), email, langue: lireLangue(c("langue")),
      visites: lireVisites(c("visites")), absence: oui(c("absence")), bloque: oui(c("bloque")),
      etiquettes: lireEtiquettes(c("etiquettes")), notes: lireNote(c("notes")),
      optin_email: optinEmail, optin_email_le: optinEmail ? lireDateExport(c("optinEmailLe")) : null,
      optin_sms: optinSms, optin_sms_le: optinSms ? lireDateExport(c("optinSmsLe")) : null,
      cree_le: lireDateExport(c("creeLe")),
    },
  };
}

/* ── Fusion par numéro ─────────────────────────────────── */

const plusRecent = (a: string | null, b: string | null): string | null => (a && b ? (a > b ? a : b) : a ?? b);
const plusAncien = (a: string | null, b: string | null): string | null => (a && b ? (a < b ? a : b) : a ?? b);

/** Réunit des notes sans répétition, une par ligne, dans la longueur que la fiche accepte */
export function reunirNotes(notes: (string | null)[]): string | null {
  const vues = new Set<string>();
  const gardees: string[] = [];
  for (const n of notes) {
    const s = (n ?? "").trim();
    const cle = s.toLowerCase().replace(/\s+/g, " ");
    if (!s || vues.has(cle)) continue;
    vues.add(cle);
    gardees.push(s);
  }
  return couper(gardees.join("\n"), BORNES.note).trim() || null;
}

/**
 * Les fiches d'un même numéro n'en font qu'une. Nom, prénom, civilité, e-mail et langue viennent de celle qui a le
 * plus de réservations (à égalité, la plus récemment mise à jour, puis la première du fichier) ; ce qu'elle n'a pas
 * (identité, e-mail, langue) vient de la suivante qui l'a. Les venues s'additionnent, étiquettes et notes se
 * réunissent, bloqué ou absent si l'une l'est, création la plus ancienne. L'accord pour les SMS suit le numéro :
 * il vaut si l'une l'a donné (date la plus récente). L'accord pour les e-mails suit l'adresse : seules comptent les
 * fiches qui portent l'adresse gardée, jamais l'accord donné pour une autre adresse.
 */
export function fusionnerFiches(lues: { fiche: FicheImport; maj: string | null }[]): FicheImport[] {
  const parNumero = new Map<string, FicheLue[]>();
  lues.forEach((l, rang) => {
    const groupe = parNumero.get(l.fiche.telephone);
    if (groupe) groupe.push({ ...l, rang }); else parNumero.set(l.fiche.telephone, [{ ...l, rang }]);
  });
  const sortie: FicheImport[] = [];
  for (const groupe of parNumero.values()) {
    if (groupe.length === 1) { sortie.push(groupe[0].fiche); continue; }
    const classees = [...groupe].sort((a, b) => b.fiche.visites - a.fiche.visites || (b.maj ?? "").localeCompare(a.maj ?? "") || a.rang - b.rang).map((l) => l.fiche);
    const tete = classees[0];
    const identite = tete.nom ? tete : classees.find((f) => f.nom) ?? tete;
    const email = classees.find((f) => f.email)?.email ?? null, langue = classees.find((f) => f.langue)?.langue ?? null;
    const accordEmail = email ? classees.filter((f) => f.optin_email && f.email === email) : [];
    const accordSms = classees.filter((f) => f.optin_sms);
    sortie.push({
      telephone: tete.telephone, nom: identite.nom, prenom: identite.prenom, civilite: identite.civilite, email, langue,
      visites: Math.min(classees.reduce((n, f) => n + f.visites, 0), BORNES.visites),
      absence: classees.some((f) => f.absence), bloque: classees.some((f) => f.bloque),
      etiquettes: reunirEtiquettes(...classees.map((f) => f.etiquettes)), notes: reunirNotes(classees.map((f) => f.notes)),
      optin_email: accordEmail.length > 0, optin_email_le: accordEmail.reduce<string | null>((d, f) => plusRecent(d, f.optin_email_le), null),
      optin_sms: accordSms.length > 0, optin_sms_le: accordSms.reduce<string | null>((d, f) => plusRecent(d, f.optin_sms_le), null),
      cree_le: classees.reduce<string | null>((d, f) => plusAncien(d, f.cree_le), null),
    });
  }
  return sortie;
}

/* ── Le fichier entier ─────────────────────────────────── */

/**
 * Du texte du fichier aux fiches prêtes à envoyer, avec le bilan : lues = reprises + fusionnées + écartées.
 * Un fichier qui n'est pas l'export attendu, coupé ou vide est refusé avec un message à montrer tel quel.
 */
export function analyserExport(texte: string): { fiches: FicheImport[]; bilan: BilanImport } | { erreur: string } {
  const { lignes, incomplet } = lireCsv(texte);
  const entetes = verifierEntetes(lignes[0]);
  if ("erreur" in entetes) return entetes;
  if (incomplet) return { erreur: "Le fichier semble coupé : il s'arrête au milieu d'une fiche. Refaites l'export dans Zenchef et recommencez." };
  if (lignes.length < 2) return { erreur: "Le fichier ne contient aucun client." };
  const lues: { fiche: FicheImport; maj: string | null }[] = [];
  const bilan: BilanImport = { lues: lignes.length - 1, reprises: 0, fusionnees: 0, sansTelephone: 0, illisibles: 0 };
  for (let i = 1; i < lignes.length; i++) {
    const l = convertirLigne(lignes[i], entetes.index);
    if ("ecart" in l) { if (l.ecart === "sans_telephone") bilan.sansTelephone++; else bilan.illisibles++; }
    else lues.push(l);
  }
  const fiches = fusionnerFiches(lues);
  bilan.reprises = fiches.length;
  bilan.fusionnees = lues.length - fiches.length;
  return { fiches, bilan };
}

/** Découpe les fiches en lots d'au plus `taille` */
export function enLots<T>(liste: T[], taille = LOT_MAX): T[][] {
  const lots: T[][] = [];
  for (let i = 0; i < liste.length; i += taille) lots.push(liste.slice(i, i + taille));
  return lots;
}

/* ── Côté serveur : aucune confiance dans ce que le navigateur envoie ─────────── */

/**
 * Revalide une fiche reçue du navigateur : numéro renormalisé, types et longueurs contrôlés, étiquettes bornées.
 * null : la fiche est refusée (pas un objet, numéro absent ou illisible). Le reste se corrige sans refuser :
 * un e-mail invalide ou une date impossible devient vide, un texte trop long est coupé.
 */
export function validerFicheImport(brut: unknown, maintenant: Date): FicheImport | null {
  if (!brut || typeof brut !== "object" || Array.isArray(brut)) return null;
  const b = brut as Record<string, unknown>;
  const telephone = typeof b.telephone === "string" && b.telephone.length <= 40 ? normaliserTelephone(sansApostrophe(propre(b.telephone))) : null;
  if (!telephone) return null;
  const t = maintenant.getTime();
  const email = lireEmail(b.email);
  // Pas d'accord pour les e-mails sans adresse (même règle que convertirLigne)
  const optinEmail = !!email && b.optin_email === true, optinSms = b.optin_sms === true;
  return {
    telephone, ...lireIdentite(b.nom, b.prenom),
    civilite: CIVILITES.includes(b.civilite as CiviliteResa) ? (b.civilite as CiviliteResa) : null,
    email, langue: lireLangue(b.langue),
    visites: typeof b.visites === "number" ? lireVisites(b.visites) : 0,
    absence: b.absence === true, bloque: b.bloque === true,
    etiquettes: Array.isArray(b.etiquettes) ? lireEtiquettes(b.etiquettes.filter((e) => typeof e === "string")) : [],
    notes: lireNote(typeof b.notes === "string" ? b.notes : ""),
    optin_email: optinEmail, optin_email_le: optinEmail ? lireInstant(b.optin_email_le, t) : null,
    optin_sms: optinSms, optin_sms_le: optinSms ? lireInstant(b.optin_sms_le, t) : null,
    cree_le: lireInstant(b.cree_le, t),
  };
}

/** Ce que la route lit d'une fiche déjà en base avant de décider */
export type FicheEnBase = {
  id: string; source: string | null; prenom: string | null; civilite: string | null; email: string | null; langue: string | null; etiquettes: string[] | null;
  /** La date du dernier import qui a écrit sur cette fiche ; vide : aucun import ne l'a encore touchée */
  importe_le?: string | null;
  /** Ce que l'équipe a pu poser dans le cahier avant tout import : un import ne le retire pas */
  bloque?: boolean | null; optin_email?: boolean | null; optin_email_le?: string | null; optin_sms?: boolean | null; optin_sms_le?: string | null;
};
export type ActionImport = "creer" | "mettre_a_jour" | "completer";

/**
 * Ce qu'il faut écrire pour ce numéro.
 *   fiche absente                         → créée, marquée « zenchef »
 *   fiche créée par un import précédent   → mise à jour avec les valeurs du fichier
 *   fiche créée par le cahier (sans marque) → ni son nom ni sa note ne sont touchés : on complète ce qui est vide
 *     (prénom, civilité, e-mail, langue) et on pose venues importées, étiquettes réunies, accords, bloqué, absence.
 *     Une fiche importée que l'équipe a corrigée depuis dans le cahier a perdu sa marque (ecritureCahier) : elle est
 *     traitée ainsi, et ce que l'équipe a écrit ou effacé n'est pas remis par un nouvel import.
 *     « Client bloqué » et les accords (e-mails, SMS) ne se posent qu'au premier import qui touche la fiche
 *     (`importe_le` vide) : ensuite, ce qu'elle porte est le choix de l'équipe (fiche client du cahier), il reste.
 *     Même à ce premier import, rien de ce que l'équipe a posé n'est retiré : un client bloqué dans le cahier le
 *     reste, et un accord déjà noté sur la fiche (e-mails ou SMS) garde sa valeur et sa date.
 * L'accord pour les e-mails vaut pour une adresse : quand la fiche du cahier garde une autre adresse que celle du
 * fichier, son accord n'est pas touché.
 * Les venues sont posées, jamais ajoutées : relancer l'import ne les compte pas deux fois.
 */
export function ecritureImport(enBase: FicheEnBase | null, f: FicheImport, maintenant: string): { action: ActionImport; valeurs: Record<string, unknown> } {
  const commun = {
    visites_importees: f.visites, absence_importee: f.absence, bloque: f.bloque, optin_sms: f.optin_sms, optin_sms_le: f.optin_sms_le,
    cree_origine_le: f.cree_le, importe_le: maintenant, updated_at: maintenant,
  };
  const accordEmail = { optin_email: f.optin_email, optin_email_le: f.optin_email_le };
  if (!enBase || enBase.source === SOURCE_IMPORT) {
    return {
      action: enBase ? "mettre_a_jour" : "creer",
      valeurs: { telephone: f.telephone, nom: f.nom, prenom: f.prenom, civilite: f.civilite, email: f.email, langue: f.langue, notes: f.notes, etiquettes: f.etiquettes, source: SOURCE_IMPORT, ...commun, ...accordEmail },
    };
  }
  const valeurs: Record<string, unknown> = { ...commun, etiquettes: reunirEtiquettes(enBase.etiquettes, f.etiquettes) };
  for (const cle of ["prenom", "civilite", "email", "langue"] as const) if (!enBase[cle] && f[cle]) valeurs[cle] = f[cle];
  const sansSms = () => { delete valeurs.optin_sms; delete valeurs.optin_sms_le; };
  // Déjà passée par un import : « bloqué » et les accords ont été posés une fois, l'équipe a pu les changer depuis
  if (enBase.importe_le) { delete valeurs.bloque; sansSms(); return { action: "completer", valeurs }; }
  // Premier import sur une fiche du cahier : on ne retire rien de ce que l'équipe y a posé
  valeurs.bloque = enBase.bloque === true || f.bloque;
  if (enBase.optin_sms === true) sansSms();
  // La fiche garde son adresse si elle en a une : l'accord du fichier ne se pose que s'il vaut pour cette adresse
  if (enBase.optin_email !== true && (!(enBase.email ?? "").trim() || memeAdresse(enBase.email, f.email))) Object.assign(valeurs, accordEmail);
  return { action: "completer", valeurs };
}

/** Deux adresses e-mail sont la même, sans regarder la casse ni les espaces de bord ; deux adresses vides aussi */
export const memeAdresse = (a: string | null | undefined, b: string | null | undefined): boolean => (a ?? "").trim().toLowerCase() === (b ?? "").trim().toLowerCase();

/** Ce que le cahier lit d'une fiche avant d'y écrire. `source` et l'accord n'existent qu'une fois la migration de l'import appliquée. */
export type FicheDuCahier = { nom: string | null; email: string | null; notes: string | null; source?: string | null };

/**
 * Ce que le cahier écrit sur la fiche d'un client connu quand une réservation est enregistrée à son numéro : le nom
 * seulement si la fiche n'en a pas, l'e-mail s'il est donné, la note si elle est envoyée (null l'efface).
 * `colonnesImport` : la migration de l'import est appliquée. Alors :
 *   l'adresse change réellement → l'accord pour les e-mails d'information tombe (il valait pour l'ancienne adresse) ;
 *   le cahier change quelque chose (nom, adresse, note) sur une fiche importée → elle perd sa marque « zenchef » :
 *     un nouvel import la complétera sans réécrire ce que l'équipe a corrigé ou effacé.
 */
export function ecritureCahier(connu: FicheDuCahier, saisie: { nom: string; email: string | null; noteClient: string | null | undefined }, maintenant: string, colonnesImport: boolean): Record<string, unknown> {
  const maj: Record<string, unknown> = { updated_at: maintenant };
  let change = false, adresseChange = false;
  if (!(connu.nom ?? "").trim() && saisie.nom.trim()) { maj.nom = saisie.nom; change = true; }
  if (saisie.email) { maj.email = saisie.email; adresseChange = !memeAdresse(connu.email, saisie.email); change ||= adresseChange; }
  if (saisie.noteClient !== undefined) { maj.notes = saisie.noteClient; change ||= (connu.notes ?? "") !== (saisie.noteClient ?? ""); }
  if (colonnesImport) {
    if (adresseChange) { maj.optin_email = false; maj.optin_email_le = null; }
    if (change && connu.source === SOURCE_IMPORT) maj.source = null;
  }
  return maj;
}

/**
 * Limite de débit : `passes` porte les instants des appels récents d'un compte. Rend la liste à garder (fenêtre
 * glissante, cet appel compris s'il passe) et dit s'il passe.
 */
export function debit(passes: number[], maintenant: number, max: number, fenetreMs: number): { passe: boolean; passes: number[] } {
  const recents = passes.filter((t) => maintenant - t < fenetreMs);
  if (recents.length >= max) return { passe: false, passes: recents };
  return { passe: true, passes: [...recents, maintenant] };
}

/* ── La fiche client dans le cahier ────────────────────── */

/** « 7 venues, dont 5 avant le cahier » ; `total` compte les venues du cahier et celles de l'ancien outil */
export function venuesEnClair(total: number, importees: number): string {
  if (total <= 0) return "Pas encore venu";
  const base = `${total} venue${total > 1 ? "s" : ""}`;
  if (importees <= 0) return base;
  return importees >= total ? `${base} avant le cahier` : `${base}, dont ${importees} avant le cahier`;
}

/** « 3 venues · dernière le 24 décembre » ; l'année ne se dit que si ce n'est pas celle d'`aujourdhui`. Jours en AAAA-MM-JJ. */
export function venuesEnBref(total: number, derniere: string | null | undefined, aujourdhui: string): string {
  const base = venuesEnClair(total, 0);
  if (total <= 0 || !derniere) return base;
  const jour = new Date(`${derniere}T12:00:00Z`).toLocaleDateString("fr-FR", { timeZone: "UTC", day: "numeric", month: "long", ...(derniere.slice(0, 4) === aujourdhui.slice(0, 4) ? {} : { year: "numeric" }) });
  return `${base} · dernière le ${jour.startsWith("1 ") ? `1er ${jour.slice(2)}` : jour}`;
}

/** Le nom d'une langue en français (« anglais ») ; rien pour le français ou une langue inconnue */
export function langueEnClair(code: string | null | undefined): string | null {
  const c = (code ?? "").toLowerCase();
  if (!c || c === "fr" || c.startsWith("fr-")) return null;
  try {
    const nom = new Intl.DisplayNames(["fr"], { type: "language" }).of(c);
    return nom && nom.toLowerCase() !== c ? nom : c;
  } catch { return c; }
}

const JOUR_PARIS = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "long", year: "numeric" });
/** L'accord pour les e-mails d'information : « Oui depuis le 3 mars 2024 », « Oui » ou « Non » */
export function accordEnClair(accord: boolean | null | undefined, depuis: string | null | undefined): string {
  if (!accord) return "Non";
  const t = depuis ? Date.parse(depuis) : NaN;
  if (!Number.isFinite(t)) return "Oui";
  const jour = JOUR_PARIS.format(new Date(t));
  return `Oui depuis le ${jour.startsWith("1 ") ? `1er ${jour.slice(2)}` : jour}`;
}
