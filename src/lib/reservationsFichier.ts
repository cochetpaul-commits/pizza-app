import type { Absence } from "@/lib/reservationsAbsence";
import { normaliserTelephone, type CiviliteResa } from "@/lib/reservations";
import { lireLangue } from "@/lib/reservationsImport";
import { validerFicheClient } from "@/lib/reservationsEchanges";
import type { EtiquetteTeintee } from "@/lib/reservationsEtiquettes";
import type { CleFrequence } from "@/lib/reservationsFrequence";
import { dernierNiveau, venuesDuClient, type NiveauHabitue } from "@/lib/reservationsNiveaux";

/**
 * Le fichier clients du cahier (page /reservations/clients, 23/12/2026) : règles pures de la liste, de la recherche
 * et de la création d'une fiche hors réservation. Sans base ni écran.
 *
 * La recherche se fait dans la base, par des expressions régulières (opérateurs `match` et `imatch` de PostgREST) :
 * c'est ce qui permet d'ignorer les accents sans rien changer à la base. Ce que la personne tape n'est jamais posé tel
 * quel dans le filtre : chaque caractère spécial est neutralisé (echapperMotif), puis la valeur est mise entre
 * guillemets (valeurFiltre) pour que ni virgule ni parenthèse ne puisse ajouter une condition au filtre.
 */

/** Fiches par page : la route n'en rend jamais plus, quel que soit ce qu'elle reçoit */
export const TAILLE_PAGE = 50;
/** Un habitué, tant qu'aucun niveau n'est réglé : au moins 5 venues (cahier et avant le cahier, ensemble) */
export const SEUIL_HABITUE = 5;
export const RECHERCHE_MAX = 80;
/** Un fragment de numéro se cherche à partir de 4 chiffres */
export const CHIFFRES_MIN = 4;
const MOTS_MAX = 5;

export const FILTRES_FICHIER = ["tous", "habitues", "bloques", "accord"] as const;
export type FiltreFichier = (typeof FILTRES_FICHIER)[number];
export const LIBELLE_FILTRE: Record<FiltreFichier, string> = { tous: "Tous", habitues: "Les plus fidèles", bloques: "Bloqués", accord: "Accord e-mails" };
export const lireFiltre = (v: unknown): FiltreFichier => (FILTRES_FICHIER.includes(v as FiltreFichier) ? (v as FiltreFichier) : "tous");

/** Le numéro de page reçu, ramené à un entier entre 1 et `max` */
export function lirePage(v: unknown, max = 100_000): number {
  const n = typeof v === "number" ? v : typeof v === "string" && /^\d{1,7}$/.test(v) ? Number(v) : 1;
  return Number.isFinite(n) ? Math.min(max, Math.max(1, Math.floor(n))) : 1;
}
export const nombrePages = (total: number): number => Math.max(1, Math.ceil(Math.max(0, total) / TAILLE_PAGE));

/* ── Recherche ─────────────────────────────────────────── */

export type Recherche =
  | { type: "aucune" }
  /** Trop court pour chercher : rien n'est demandé à la base, `aide` se montre telle quelle */
  | { type: "incomplete"; aide: string }
  /** Un numéro français entier, sous sa seule écriture (+33…) */
  | { type: "telephone"; exact: string }
  /** Un morceau de numéro : l'un des motifs doit se trouver dans le numéro enregistré */
  | { type: "fragment"; motifs: string[] }
  | { type: "email"; motif: string }
  /** Des mots : chacun doit se trouver dans le nom, le prénom ou l'adresse e-mail */
  | { type: "nom"; motifs: string[] };

/** Neutralise tout caractère qui a un sens dans une expression régulière : le texte tapé n'est cherché que comme du texte */
export const echapperMotif = (s: string): string => s.replace(/[\\^$.|?*+()[\]{}]/g, "\\$&");

const VARIANTES: Record<string, string> = { a: "aàâäáã", c: "cç", e: "eéèêë", i: "iîïí", n: "nñ", o: "oôöóõ", u: "uùûüú", y: "yÿ" };
const sansAccent = (s: string): string => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
/**
 * Le motif d'un mot, sans tenir compte des accents ni de la casse : « helene » et « Hélène » donnent le même, qui
 * trouve « Hélène », « HELENE » et « helene ». Un tiret trouve aussi une espace (« jean-pierre » et « Jean Pierre »),
 * une apostrophe droite trouve aussi la courbe. Les majuscules accentuées sont écrites dans le motif : la recherche ne
 * dépend pas des réglages de langue de la base.
 */
export function motifSansAccents(mot: string): string {
  let motif = "";
  for (const lettre of sansAccent(mot).toLowerCase()) {
    const v = VARIANTES[lettre];
    if (v) motif += `[${v}${v.toUpperCase()}]`;
    else if (lettre === "-") motif += "[ -]";
    else if (lettre === "'" || lettre === "’") motif += "['’]";
    else motif += echapperMotif(lettre);
  }
  return motif;
}

const AIDE_CHIFFRES = `Pour chercher un numéro, tapez au moins ${CHIFFRES_MIN} chiffres.`;
const AIDE_LETTRES = "Tapez au moins 2 lettres.";

/** Ce que la personne cherche, d'après ce qu'elle a tapé : rien, un numéro, un morceau de numéro, une adresse ou des mots */
export function analyserRecherche(brut: unknown): Recherche {
  if (typeof brut !== "string") return { type: "aucune" };
  const texte = brut.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, RECHERCHE_MAX).trim();
  if (!texte) return { type: "aucune" };

  if (texte.includes("@")) {
    const adresse = texte.replace(/\s/g, "");
    return adresse.length < 3 ? { type: "incomplete", aide: "Tapez un peu plus de l'adresse e-mail." } : { type: "email", motif: echapperMotif(adresse) };
  }

  // Seulement des chiffres et de quoi les séparer : un numéro, entier ou non
  if (/^[\d\s.\-()+/]+$/.test(texte) && /\d/.test(texte)) {
    const brutNumero = texte.replace(/\(0\)/g, "").replace(/[^\d+]/g, "");
    const plus = brutNumero.startsWith("+");
    // « 00 12 34 » : un indicatif écrit avec deux zéros, ou simplement des chiffres du milieu d'un numéro
    const zeros = !plus && brutNumero.startsWith("00") ? brutNumero.replace(/\D/g, "") : null;
    const exact = normaliserTelephone(texte);
    // Un numéro français entier n'a qu'une écriture : il se compare à l'identique
    if (exact && exact.startsWith("+33")) return { type: "telephone", exact };
    // Un numéro étranger est « entier » dès 8 chiffres alors qu'il peut en compter 15 : ce qui est tapé n'en est
    // peut-être que le début, on cherche donc les numéros qui commencent ainsi (le numéro entier en fait partie)
    if (exact) return { type: "fragment", motifs: [`^\\+${exact.slice(1)}`, ...(zeros ? [zeros] : [])] };
    const s = brutNumero.replace(/^\+|^00/, "").replace(/\D/g, "");
    if ((zeros ?? s).length < CHIFFRES_MIN) return { type: "incomplete", aide: AIDE_CHIFFRES };
    if (plus || zeros) {
      // +33 6… : le zéro qui suit parfois l'indicatif ne s'enregistre pas
      const suite = s.startsWith("33") ? `33${s.slice(2).replace(/^0/, "")}` : s;
      return { type: "fragment", motifs: [...(suite ? [`^\\+${suite}`] : []), ...(zeros ? [zeros] : [])] };
    }
    // 06 39… : le début d'un numéro français (enregistré +336 39…), ou ces chiffres n'importe où dans le numéro
    if (s.startsWith("0")) return { type: "fragment", motifs: [`^\\+33${s.slice(1)}`, s] };
    return { type: "fragment", motifs: [s] };
  }

  const mots = texte.split(" ").filter(Boolean).slice(0, MOTS_MAX);
  if (mots.join("").length < 2) return { type: "incomplete", aide: AIDE_LETTRES };
  return { type: "nom", motifs: mots.map(motifSansAccents) };
}

/**
 * Une valeur posée dans un filtre `or=(…)` de PostgREST : entre guillemets, avec `\` et `"` protégés. Entre guillemets,
 * virgule, parenthèses, point et deux-points ne séparent plus rien : la valeur reste une valeur.
 */
export const valeurFiltre = (s: string): string => `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;

/**
 * Les conditions de la recherche, à poser chacune par `.or(…)` : toutes doivent être vraies, et dans chacune une
 * des comparaisons suffit. Liste vide : pas de recherche.
 */
export function filtresRecherche(r: Recherche): string[] {
  switch (r.type) {
    case "telephone": return [`telephone.eq.${valeurFiltre(r.exact)}`];
    case "fragment": return [r.motifs.map((m) => `telephone.match.${valeurFiltre(m)}`).join(",")];
    case "email": return [`email.imatch.${valeurFiltre(r.motif)}`];
    case "nom": return r.motifs.map((m) => (["nom", "prenom", "email"] as const).map((colonne) => `${colonne}.imatch.${valeurFiltre(m)}`).join(","));
    default: return [];
  }
}

/* ── Propositions pendant la prise d'une réservation ───── */

/** Une proposition se cherche à partir de 3 lettres (ou de CHIFFRES_MIN chiffres) */
export const LETTRES_MIN = 3;
export const PROPOSITIONS_MAX = 6;
/** Le champ où l'on tape : un numéro ne se cherche que dans les numéros, un nom ou un prénom que dans les noms */
export type ChampPropose = "telephone" | "nom";
/**
 * Les conditions pour proposer des clients d'après ce qui est tapé dans la fiche de réservation, à poser chacune par
 * `.or(…)`. null : trop court, ou pas ce que le champ attend ; rien n'est alors demandé à la base. Plus stricte que la
 * recherche du fichier clients : chaque mot d'un nom est cherché au DÉBUT d'un nom ou d'un prénom (jamais dans
 * l'adresse e-mail), et le mot le plus long compte au moins 3 lettres.
 */
export function filtresProposition(champ: ChampPropose, brut: unknown): string[] | null {
  const r = analyserRecherche(brut);
  if (champ === "telephone") {
    if (r.type !== "telephone" && r.type !== "fragment") return null;
    // L'indicatif seul (« +33 ») ne dit rien d'un client : il faut 4 chiffres du numéro lui-même
    const chiffres = String(brut).replace(/\(0\)/g, "").replace(/[^\d+]/g, "").replace(/^(\+|00)33/, "").replace(/\D/g, "");
    return chiffres.length < CHIFFRES_MIN ? null : filtresRecherche(r);
  }
  if (r.type !== "nom") return null;
  const mots = String(brut).slice(0, RECHERCHE_MAX).split(/\s+/).map((m) => (m.match(/\p{L}/gu) ?? []).length);
  if (Math.max(0, ...mots) < LETTRES_MIN) return null;
  return r.motifs.map((m) => (["nom", "prenom"] as const).map((colonne) => `${colonne}.imatch.${valeurFiltre(`(^|[^[:alpha:]])${m}`)}`).join(","));
}
/** Fiches relues avant de choisir les six proposées : au-delà, des homonymes peuvent rester hors du choix */
export const RESERVE_PROPOSITIONS = 60;
/** Les plus venus d'abord, cahier et avant le cahier ensemble ; à égalité, l'ordre reçu est gardé */
export function plusVenus<T extends { id: string; visites_importees: number | null }>(fiches: readonly T[], cahier: ReadonlyMap<string, number>, max = PROPOSITIONS_MAX): (T & { visites: number })[] {
  return fiches.map((f) => ({ ...f, visites: venuesDuClient(cahier.get(f.id) ?? 0, f.visites_importees) })).sort((a, b) => b.visites - a.visites).slice(0, max);
}
/**
 * Le nom à chercher : le champ où l'on tape, resserré par l'autre seulement s'il a été tapé à la main. Un prénom rempli
 * par la fiche du client précédent écarterait celui qu'on cherche. `tapes` : ce qui a été tapé en dernier dans chaque champ.
 */
export function texteProposition(champ: "nom" | "prenom", vus: { nom: string; prenom: string }, tapes: { nom: string; prenom: string }): string {
  const de = (c: "nom" | "prenom") => (c === champ || vus[c] === tapes[c] ? vus[c].trim() : "");
  return `${de("prenom")} ${de("nom")}`.trim();
}
/**
 * L'adresse de la réservation quand le numéro mène à un autre client. `remplie` : l'adresse posée par la fiche du client
 * précédent ; `depart` : celle de la réservation à l'ouverture. Une adresse tapée à la main ne bouge pas. En
 * modification, l'adresse de la nouvelle fiche ne s'écrit pas seule, mais celle du client précédent s'en va.
 */
export function adresseApresNumero(a: { vue: string; remplie: string; fiche: string; depart: string; creation: boolean }): string {
  if (a.creation) return !a.vue.trim() || a.vue === a.remplie ? a.fiche : a.vue;
  return a.remplie && a.fiche !== a.remplie && a.vue === a.remplie ? a.depart : a.vue;
}
/**
 * L'adresse de la réservation quand une proposition est choisie : celle du client. S'il n'en a pas, reste ce que
 * l'équipe a tapé, ou l'adresse d'une réservation sans numéro (son seul contact) ; celle d'un autre client s'en va.
 */
export function adresseDuChoix(a: { vue: string; remplie: string; fiche: string; depart: string; departSansNumero: boolean }): string {
  if (a.fiche || !a.vue.trim()) return a.fiche;
  if (a.vue !== a.remplie && a.vue !== a.depart) return a.vue;
  return a.departSansNumero ? a.depart : "";
}
/** Un client proposé, tel que la route le rend : de quoi le reconnaître, rien de plus (pas de note, pas d'historique) */
export type ClientPropose = {
  id: string; nom: string; prenom: string | null; civilite: CiviliteResa | null; telephone: string; email: string | null;
  /** Venues du cahier et d'avant le cahier, ensemble */
  visites: number;
  /** Son tag de fréquence ; null : pas encore calculable */
  frequence: CleFrequence | null;
  /** Ses étiquettes « VIP » et « Allergies », parmi celles que la personne connectée a le droit de voir */
  etiquettes: EtiquetteTeintee[];
  bloque: boolean;
  /** Son dernier no-show, tant qu'il n'est pas revenu */
  absence?: Absence | null;
};

/* ── Habitués ──────────────────────────────────────────── */

/** À partir de combien de venues le filtre « Habitués » compte quelqu'un : le plus petit niveau réglé, ou 5 tant que rien n'est réglé */
export const seuilHabitues = (niveaux: readonly NiveauHabitue[] | null | undefined): number => dernierNiveau(niveaux) ?? SEUIL_HABITUE;

/**
 * Les clients qui ne sont habitués que grâce à leurs venues notées dans le cahier : ceux dont les venues d'avant le
 * cahier ne suffisent pas (moins de 5), mais qui passent le seuil avec celles du cahier. Les autres habitués se
 * trouvent directement dans la base (venues d'avant le cahier à 5 ou plus). Les plus venus d'abord : si la liste est
 * coupée ensuite, ce sont les moins assidus qui manquent.
 */
export function habituesParLeCahier(venuesCahier: ReadonlyMap<string, number>, importees: ReadonlyMap<string, number>, seuil = SEUIL_HABITUE): string[] {
  const trouves: { id: string; total: number }[] = [];
  for (const [id, venues] of venuesCahier) {
    const avant = Math.max(0, importees.get(id) ?? 0);
    if (avant < seuil && venues + avant >= seuil) trouves.push({ id, total: venues + avant });
  }
  return trouves.sort((a, b) => b.total - a.total || (a.id < b.id ? -1 : 1)).map((t) => t.id);
}

/* ── La liste ──────────────────────────────────────────── */

/** Une ligne du fichier clients, telle que la route la rend */
export type LigneFichier = {
  id: string; nom: string; prenom: string | null; telephone: string; email: string | null;
  /** Venues du cahier et d'avant le cahier, ensemble */
  visites: number; visites_importees: number;
  /** Dernière venue notée dans le cahier (AAAA-MM-JJ) ; l'ancien outil n'a pas transmis cette date */
  derniere: string | null;
  /** Son tag de fréquence ; null : pas encore calculable */
  frequence: CleFrequence | null;
  etiquettes: string[]; bloque: boolean; deja_absent: boolean; optin_email: boolean;
  /** Dernière mise à jour de la fiche */
  maj: string | null;
};

/* ── Création d'une fiche ──────────────────────────────── */

/** Les langues proposées à la création ; la fiche accepte tout code de langue lisible (lireLangue) */
export const LANGUES_FICHE: { code: string; nom: string }[] = [
  { code: "fr", nom: "Français" }, { code: "en", nom: "Anglais" }, { code: "de", nom: "Allemand" },
  { code: "es", nom: "Espagnol" }, { code: "it", nom: "Italien" }, { code: "nl", nom: "Néerlandais" },
];

export type CreationClient = {
  nom: string; telephone: string; prenom: string | null; civilite: CiviliteResa | null; email: string | null; notes: string | null;
  etiquettes: string[]; langue: string | null; optin_email: boolean; optin_sms: boolean;
};
export const ERREUR_TELEPHONE = "Le numéro de téléphone n'est pas reconnu. Écrivez-le en entier, par exemple 06 12 34 56 78.";
const CHAMPS_FICHE = ["nom", "prenom", "civilite", "email", "notes", "etiquettes", "optin_email"] as const;

/**
 * Contrôle d'une fiche à créer, champ par champ. Nom et téléphone sont obligatoires : le numéro, ramené à sa seule
 * écriture, désigne la fiche. Nom, prénom, civilité, e-mail, note, étiquettes et accord pour les e-mails suivent les
 * règles de la fiche modifiable (validerFicheClient) ; rien n'est coupé en silence. L'accord pour les e-mails exige
 * une adresse. Le blocage ne se pose pas à la création : il se règle sur la fiche, avec sa question.
 */
export function validerCreationClient(corps: unknown, droits: { manager: boolean }): { valeurs: CreationClient } | { erreur: string; interdit?: true } {
  if (!corps || typeof corps !== "object" || Array.isArray(corps)) return { erreur: "Saisie illisible." };
  const c = corps as Record<string, unknown>;
  if (typeof c.nom !== "string" || !c.nom.trim()) return { erreur: "Le nom est obligatoire." };
  if (typeof c.telephone !== "string" || !c.telephone.trim()) return { erreur: "Le numéro de téléphone est obligatoire : c'est lui qui désigne la fiche du client." };
  const telephone = normaliserTelephone(c.telephone);
  if (!telephone) return { erreur: ERREUR_TELEPHONE };
  if (c.bloque !== undefined) return { erreur: "Un client se bloque sur sa fiche, une fois la fiche créée." };

  const fiche: Record<string, unknown> = {};
  for (const cle of CHAMPS_FICHE) if (c[cle] !== undefined) fiche[cle] = c[cle];
  const v = validerFicheClient(fiche, droits);
  if ("erreur" in v) return v;

  let langue: string | null = null;
  if (c.langue !== undefined && c.langue !== null && c.langue !== "") {
    langue = lireLangue(c.langue);
    if (!langue) return { erreur: "La langue n'est pas reconnue." };
  }
  if (c.optin_sms !== undefined && typeof c.optin_sms !== "boolean") return { erreur: "L'accord pour les SMS se répond par Oui ou Non." };
  const email = v.valeurs.email ?? null;
  if (v.valeurs.optin_email === true && !email) return { erreur: "Pour noter l'accord du client, il faut d'abord son adresse e-mail sur la fiche." };

  return {
    valeurs: {
      nom: v.valeurs.nom as string, telephone, prenom: v.valeurs.prenom ?? null, civilite: v.valeurs.civilite ?? null, email, notes: v.valeurs.notes ?? null,
      etiquettes: v.valeurs.etiquettes ?? [], langue, optin_email: v.valeurs.optin_email === true, optin_sms: c.optin_sms === true,
    },
  };
}

/** La ligne à écrire pour une fiche créée dans le cahier : sans marque d'import, chaque accord avec sa date */
export function ligneCreation(v: CreationClient, etabId: string, maintenant: string): Record<string, unknown> {
  return {
    etablissement_id: etabId, nom: v.nom, telephone: v.telephone, prenom: v.prenom, civilite: v.civilite, email: v.email, notes: v.notes,
    etiquettes: v.etiquettes, langue: v.langue,
    optin_email: v.optin_email, optin_email_le: v.optin_email ? maintenant : null,
    optin_sms: v.optin_sms, optin_sms_le: v.optin_sms ? maintenant : null,
  };
}
