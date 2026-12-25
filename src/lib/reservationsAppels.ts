import type { Absence } from "@/lib/reservationsAbsence";
import type { EtiquetteTeintee } from "@/lib/reservationsEtiquettes";
import type { CleFrequence } from "@/lib/reservationsFrequence";
import type { NiveauHabitue } from "@/lib/reservationsNiveaux";
import { normaliserTelephone } from "@/lib/reservations";

/**
 * Qui appelle le restaurant (25/12/2026) : règles pures. Ubefone envoie un message à chaque étape d'un appel ; le cahier
 * en garde une ligne par appel et montre un bandeau tant que l'appel est en cours.
 * Forme des messages : https://support.ubefone.com/hc/fr/articles/51976577602580
 */
export type EtatAppel = "sonne" | "decroche" | "attente" | "fini";
const ETATS = new Map<string, EtatAppel>([["ringing", "sonne"], ["answered", "decroche"], ["hold", "attente"], ["completed", "fini"]]);

export type EvenementAppel = { appel: string; telephone: string | null; etat: EtatAppel; sonneLe: string; decrocheLe: string | null };

const JOUR_MS = 86_400_000, AVANCE_MAX_MS = 5 * 60_000;
/** Une heure lisible, avec son fuseau, ni future (une horloge un peu en avance passe) ni vieille d'un jour */
const instant = (v: unknown, maintenant: Date): string | null => {
  if (typeof v !== "string" || !/(Z|[+-]\d{2}:?\d{2})$/i.test(v)) return null;
  const t = Date.parse(v), ecart = t - maintenant.getTime();
  return Number.isFinite(t) && ecart > -JOUR_MS && ecart < AVANCE_MAX_MS ? new Date(t).toISOString() : null;
};

/**
 * Un message d'Ubefone, ou null s'il ne concerne pas un appel reçu de l'extérieur (appel passé par l'équipe, appel d'un poste
 * à l'autre, message d'un autre genre). Un numéro masqué ou illisible reste un appel, sans numéro.
 * « Décroché » ne compte que si c'est une personne qui décroche : le menu vocal ou le répondeur ne répond pas au client.
 */
export function lireEvenement(corps: unknown, maintenant: Date): EvenementAppel | null {
  const c = corps as { type?: unknown; data?: Record<string, unknown> } | null;
  if (!c || typeof c !== "object" || c.type !== "call_event" || !c.data || typeof c.data !== "object") return null;
  const d = c.data, etat = typeof d.state === "string" ? ETATS.get(d.state) : undefined, appel = String(d.id ?? "");
  if (!etat || !/^[A-Za-z0-9_-]{1,64}$/.test(appel)) return null;
  const brut = typeof d.caller_number === "string" ? d.caller_number.trim() : "";
  if (d.caller_user_id != null || /^\d{1,6}$/.test(brut)) return null;
  const personne = d.called_user_id != null || d.called_object_type === "user" || (d.called_object_type == null && d.user_id != null);
  const decrocheLe = personne ? instant(d.answer_at, maintenant) ?? (etat === "decroche" || etat === "attente" ? maintenant.toISOString() : null) : null;
  return { appel, // Un numéro étranger peut arriver sans son « + »
    telephone: normaliserTelephone(brut) ?? (/^[1-9]\d{10,14}$/.test(brut) ? normaliserTelephone(`+${brut}`) : null), etat: !personne && (etat === "decroche" || etat === "attente") ? "sonne" : etat, sonneLe: instant(d.call_at, maintenant) ?? maintenant.toISOString(), decrocheLe };
}

/** L'étape d'un message que l'on ne connaît pas (le mot seul, pour les journaux) : Ubefone a pu en ajouter une */
export function etapeInconnue(corps: unknown): string | null {
  const c = corps as { type?: unknown; data?: { state?: unknown } } | null, e = c && typeof c === "object" && c.type === "call_event" ? c.data?.state : null;
  return typeof e === "string" && !ETATS.has(e) ? e.replace(/[^a-z_-]/gi, "").slice(0, 30) || "illisible" : null;
}

/** Une ligne de la table `reservation_appels` */
export type LigneAppel = { id: string; appel_id: string; telephone: string | null; etat: EtatAppel; sonne_le: string; decroche_le: string | null; fini_le: string | null; maj_le: string; rappele_le: string | null };

/** `sonne`, `en_ligne` : en cours ; `repondu`, `manque` : terminé */
export type Situation = "sonne" | "en_ligne" | "repondu" | "manque";
export type Appel = {
  /** La première ligne : l'identifiant montré aux écrans */
  id: string;
  /** Toutes les lignes de cet appel */
  ids: string[];
  /** null : numéro masqué */
  telephone: string | null;
  sonneLe: string; situation: Situation; finiLe: string | null;
  /** L'équipe l'a noté rappelé ou réglé */
  regle: boolean;
  essai: boolean;
};

export const PREFIXE_ESSAI = "essai-";
/** Un même numéro qui sonne sur plusieurs postes, ou passe du menu vocal à un poste, est un seul appel */
const ECART_MS = 60_000;
/** Sans nouvelle depuis : la fin de l'appel ne nous est pas parvenue */
const SONNERIE_MAX_MS = 5 * 60_000, CONVERSATION_MAX_MS = 60 * 60_000;
/** Un « fini » reçu juste après le décroché (voir la fonction SQL) : sans autre nouvelle, la conversation était très courte */
const DOUTE_MAX_MS = 5 * 60_000;
/** Un essai ne sonne que le temps de le voir */
const ESSAI_MAX_MS = 30_000;
const estEssai = (l: Pick<LigneAppel, "appel_id">) => l.appel_id.startsWith(PREFIXE_ESSAI);

/** Les appels, du plus récent au plus ancien, à partir des lignes notées */
export function regrouperAppels(lignes: readonly LigneAppel[], maintenant: Date): Appel[] {
  const groupes: LigneAppel[][] = [], t = (x: string) => Date.parse(x);
  for (const l of [...lignes].sort((a, b) => t(a.sonne_le) - t(b.sonne_le) || a.id.localeCompare(b.id))) {
    // Deux numéros masqués ne se reconnaissent pas : jamais réunis. Un essai ne se mêle pas au vrai appel du même numéro.
    const g = l.telephone ? groupes.findLast((x) => x[0].telephone === l.telephone && estEssai(x[0]) === estEssai(l)) : undefined;
    // Rappeler juste après avoir raccroché est un nouvel appel. Tant qu'il n'est pas fini, la suite lui appartient ; une fois
    // décroché, c'est la fin de la conversation qui compte, pas celle d'un poste resté à sonner.
    const pris = g?.filter((x) => x.decroche_le) ?? [], fin = Math.max(0, ...(pris.length > 0 ? pris : g ?? []).map((x) => (x.fini_le ? t(x.fini_le) : Infinity)));
    if (g && t(l.sonne_le) - t(g[0].sonne_le) < ECART_MS && t(l.sonne_le) <= fin + (pris.length > 0 ? 0 : 5_000)) g.push(l); else groupes.push([l]);
  }
  return groupes.map((g): Appel => {
    const age = (l: LigneAppel) => maintenant.getTime() - t(l.maj_le);
    const parle = g.some((l) => (l.etat === "decroche" || l.etat === "attente") && age(l) < (l.fini_le ? DOUTE_MAX_MS : CONVERSATION_MAX_MS)), sonne = g.some((l) => l.etat === "sonne" && age(l) < (estEssai(l) ? ESSAI_MAX_MS : SONNERIE_MAX_MS)), repondu = g.some((l) => l.decroche_le);
    const situation: Situation = parle ? "en_ligne" : repondu ? "repondu" : sonne ? "sonne" : "manque";
    const fins = g.map((l) => l.fini_le ?? l.maj_le).sort();
    return { id: g[0].id, ids: g.map((l) => l.id), telephone: g[0].telephone, sonneLe: g[0].sonne_le, situation, finiLe: situation === "repondu" || situation === "manque" ? fins[fins.length - 1] : null, regle: g.some((l) => l.rappele_le), essai: estEssai(g[0]) };
  }).sort((a, b) => b.sonneLe.localeCompare(a.sonneLe));
}

/** Encore à l'écran après la fin : le temps de finir de noter, ou de voir qui on vient de manquer */
const RESTE_MS = 60_000;
/** Les appels du bandeau : ceux en cours, puis ceux qui viennent de finir ; un numéro masqué n'apprend rien */
export const appelsAuBandeau = (appels: readonly Appel[], maintenant: Date): Appel[] =>
  appels.filter((a) => a.telephone && (!a.finiLe || maintenant.getTime() - Date.parse(a.finiLe) < RESTE_MS));

/** Manqué, avec un numéro, pas réglé, et le dernier appel de ce numéro : un appel plus récent, répondu ou non, le remplace (pas un essai) */
export const aRappeler = (a: Appel, tous: readonly Appel[]): boolean =>
  a.situation === "manque" && !a.regle && !a.essai && !!a.telephone
  && !tous.some((x) => !x.essai && x.telephone === a.telephone && x.sonneLe > a.sonneLe);

/** Ce que le cahier sait de qui appelle */
export type ClientAppel = {
  id: string; nom: string; prenom: string | null; visites: number; frequence: CleFrequence | null; etiquettes: EtiquetteTeintee[];
  bloque: boolean; absence: Absence | null; derniereVenue: string | null;
};
export type ProchaineResa = { id: string; jour: string; heure: string; couverts: number; nom: string; prenom: string | null };
export type AppelVu = Appel & { aRappeler: boolean; client: ClientAppel | null; prochaine: ProchaineResa | null };
export type ReponseAppels = { configure: boolean; canal: string | null; appels: AppelVu[]; aRappeler: number; niveaux: NiveauHabitue[] };
