import type { ReglagesResa, ServiceResa, ZoneResa } from "@/lib/reservations";

/**
 * Où et quand le cahier place d'office (24/12/2026, demande de Paul) : l'ordre des zones quand le client n'a pas de
 * préférence, et les heures d'ouverture des tables. Règles pures, rangées dans les réglages du cahier (clé « reservations »).
 *
 * Une règle d'heures dit les heures D'ARRIVÉE acceptées par une zone entière ou par des tables, sur un service, certains
 * jours. Sans règle, une table est ouverte à toute heure. Une table fermée n'est jamais attribuée d'office ni proposée par
 * le site ; à la main, l'équipe peut la prendre et la fiche prévient.
 * Les tables sont désignées par leur identifiant, qui ne change pas : renommée, une table garde sa règle ; retirée, elle
 * en sort d'elle-même, et une table nouvelle qui reprend son numéro n'en hérite pas.
 * Les heures sont toujours écrites « HH:MM » : elles se comparent telles quelles.
 */
export type PlageArrivee = { debut: string; fin: string };
export type RegleHeures = {
  /** La zone entière ; null : seulement les tables de `tables` */
  zone: ZoneResa | null;
  /** Les identifiants des tables ; vide pour une zone entière */
  tables: string[];
  service: ServiceResa;
  /** Bornes comprises */
  plages: PlageArrivee[];
  /** Les jours où elle vaut, 0 = dimanche … 6 = samedi */
  jours: number[];
};
export const BORNES_HEURES = { regles: 60, plages: 6, tables: 200 };
export const TOUS_LES_JOURS = [0, 1, 2, 3, 4, 5, 6];
/** Une règle à remplir : aucune heure n'est écrite à la place du restaurateur */
export const regleVide = (): RegleHeures => ({ zone: null, tables: [], service: "soir", plages: [{ debut: "", fin: "" }], jours: [...TOUS_LES_JOURS] });

const ZONES_DEPART: readonly ZoneResa[] = ["salle", "pergolas", "jardin"];
const NOM_ZONE: Record<ZoneResa, string> = { salle: "Salle", pergolas: "Pergolas", jardin: "Jardin" };
/** L'ordre des zones, toujours complet : ce qui manque ou ne se lit pas suit l'ordre de départ (Salle, Pergolas, Jardin) */
export function lireOrdreZones(brut: unknown): ZoneResa[] {
  const lus = Array.isArray(brut) ? brut.filter((z): z is ZoneResa => ZONES_DEPART.includes(z as ZoneResa)) : [];
  return [...new Set([...lus, ...ZONES_DEPART])];
}

/** « 50, 60 et 70 » */
export const enumerer = (noms: readonly string[]): string => (noms.length < 2 ? noms.join("") : `${noms.slice(0, -1).join(", ")} et ${noms[noms.length - 1]}`);
const estHeure = (v: unknown): v is string => typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
/** Avant 16 h c'est le midi, après c'est le soir : comme `serviceDe` */
const duService = (h: string, s: ServiceResa) => (h < "16:00" ? "midi" : "soir") === s;

function lireRegle(brut: unknown): RegleHeures | { erreur: string } {
  const b = (brut && typeof brut === "object" ? brut : {}) as Record<string, unknown>;
  const zone = ZONES_DEPART.includes(b.zone as ZoneResa) ? (b.zone as ZoneResa) : null;
  if (b.zone != null && !zone) return { erreur: "la zone n'est pas reconnue." };
  const tables = zone || !Array.isArray(b.tables) ? [] : [...new Set(b.tables.filter((t): t is string => typeof t === "string" && /^[\w-]{1,60}$/.test(t)))].slice(0, BORNES_HEURES.tables);
  if (!zone && tables.length === 0) return { erreur: "choisissez une zone, ou au moins une table." };
  if (b.service !== "midi" && b.service !== "soir") return { erreur: "choisissez le midi ou le soir." };
  const service = b.service, plages: PlageArrivee[] = [];
  if (!Array.isArray(b.plages) || b.plages.length === 0) return { erreur: "indiquez au moins une plage d'heures d'arrivée." };
  if (b.plages.length > BORNES_HEURES.plages) return { erreur: `${BORNES_HEURES.plages} plages d'heures au plus.` };
  for (const p of b.plages as unknown[]) {
    const { debut, fin } = (p ?? {}) as Record<string, unknown>;
    if (!estHeure(debut) || !estHeure(fin)) return { erreur: "une plage n'a pas ses deux heures." };
    if (debut > fin) return { erreur: `la plage de ${debut} à ${fin} finit avant de commencer.` };
    if (!duService(debut, service) || !duService(fin, service)) return { erreur: `la plage de ${debut} à ${fin} n'est pas du ${service} (le midi s'arrête avant 16 h, le soir commence à 16 h).` };
    plages.push({ debut, fin });
  }
  const jours = b.jours === undefined ? [...TOUS_LES_JOURS] : TOUS_LES_JOURS.filter((j) => Array.isArray(b.jours) && b.jours.includes(j));
  if (jours.length === 0) return { erreur: "choisissez au moins un jour." };
  return { zone, tables, service, plages: plages.sort((x, y) => x.debut.localeCompare(y.debut) || x.fin.localeCompare(y.fin)), jours };
}
/** Les règles lues de la base. Une règle illisible est laissée entière de côté : dans le doute, une table reste ouverte. */
export const lireHeuresTables = (brut: unknown): RegleHeures[] => (Array.isArray(brut) ? brut : []).slice(0, BORNES_HEURES.regles).map(lireRegle).filter((r): r is RegleHeures => !("erreur" in r));
/** Les règles saisies, contrôlées une à une : la première qui ne tient pas debout est dite */
export function validerHeuresTables(brut: unknown): { regles: RegleHeures[] } | { erreur: string } {
  if (!Array.isArray(brut)) return { erreur: "Les règles sont illisibles." };
  if (brut.length > BORNES_HEURES.regles) return { erreur: `${BORNES_HEURES.regles} règles au plus.` };
  const regles: RegleHeures[] = [];
  for (const [i, b] of brut.entries()) {
    const r = lireRegle(b);
    if ("erreur" in r) return { erreur: `Règle ${i + 1} : ${r.erreur}` };
    regles.push(r);
  }
  return { regles };
}
/**
 * Les règles face aux tables du plan. Une table retirée depuis sort de sa règle, et une règle qui n'a plus de table
 * disparaît ; une table inconnue qui n'était pas déjà enregistrée est refusée.
 */
export function nettoyerRegles(regles: RegleHeures[], connues: ReadonlySet<string>, enregistrees: RegleHeures[]): { regles: RegleHeures[] } | { erreur: string } {
  const anciennes = new Set(enregistrees.flatMap((r) => r.tables));
  if (regles.some((r) => r.tables.some((t) => !connues.has(t) && !anciennes.has(t)))) return { erreur: "Une table choisie n'est plus dans les plans de salle. Rechargez la page, puis enlevez-la de la règle." };
  return { regles: regles.map((r) => ({ ...r, tables: r.tables.filter((t) => connues.has(t)) })).filter((r) => r.zone || r.tables.length > 0) };
}

type Regles = Pick<ReglagesResa, "heuresTables">;
type Table = { id: string; zone: ZoneResa };
/** Les plages mises bout à bout : celles qui se chevauchent ou se touchent n'en font qu'une */
function reunir(plages: PlageArrivee[]): PlageArrivee[] {
  const sortie: PlageArrivee[] = [];
  for (const p of [...plages].sort((a, b) => a.debut.localeCompare(b.debut))) {
    const d = sortie[sortie.length - 1];
    if (d && p.debut <= d.fin) { if (p.fin > d.fin) d.fin = p.fin; } else sortie.push({ ...p });
  }
  return sortie;
}
/** Les règles d'un jour et d'un service */
export const reglesDuService = (jour: string, service: ServiceResa, r: Regles): RegleHeures[] => {
  const j = new Date(`${jour}T12:00:00Z`).getUTCDay();
  return r.heuresTables.filter((x) => x.service === service && x.jours.includes(j));
};
/**
 * Les heures d'arrivée qu'une table accepte ce jour-là sur ce service ; null : toutes. Les règles qui nomment la table
 * s'ajoutent entre elles, celles de sa zone aussi ; avec les deux, la table doit être ouverte pour l'une ET pour l'autre.
 */
export function plagesOuvertes(t: Table, jour: string, service: ServiceResa, r: Regles): PlageArrivee[] | null {
  if (r.heuresTables.length === 0) return null;
  const regles = reglesDuService(jour, service, r);
  const de = (garde: (x: RegleHeures) => boolean) => { const l = regles.filter(garde); return l.length > 0 ? reunir(l.flatMap((x) => x.plages)) : null; };
  const table = de((x) => !x.zone && x.tables.includes(t.id)), zone = de((x) => x.zone === t.zone);
  if (!table || !zone) return table ?? zone;
  return table.flatMap((a) => zone.map((b) => ({ debut: a.debut > b.debut ? a.debut : b.debut, fin: a.fin < b.fin ? a.fin : b.fin }))).filter((p) => p.debut <= p.fin);
}
export type Arrivee = { jour: string; service: ServiceResa; heure: string };
export function tableOuverte(t: Table, a: Arrivee, r: Regles): boolean {
  const p = plagesOuvertes(t, a.jour, a.service, r);
  return p === null || p.some((x) => x.debut <= a.heure && a.heure <= x.fin);
}

/* ── En clair ──────────────────────────────────────────── */

/** « de 19:45 à 20:30 et de 21:30 à 22:00 » */
export const plagesEnClair = (plages: PlageArrivee[]): string => enumerer(plages.map((p) => (p.debut === p.fin ? `à ${p.debut}` : `de ${p.debut} à ${p.fin}`)));
const JOURS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
/** « du mardi au vendredi », « vendredi et samedi » ; vide pour tous les jours */
export function joursEnClair(jours: readonly number[]): string {
  const l = [1, 2, 3, 4, 5, 6, 0].filter((j) => jours.includes(j)), rang = (j: number) => (j + 6) % 7;
  if (l.length === 7) return "";
  if (l.length > 2 && rang(l[l.length - 1]) - rang(l[0]) === l.length - 1) return `du ${JOURS[l[0]]} au ${JOURS[l[l.length - 1]]}`;
  return enumerer(l.map((j) => JOURS[j]));
}
/** « 50, 60, 70 et 80 », « Pergolas » ; `noms` : identifiant de table → son nom d'aujourd'hui */
export const cibleEnClair = (r: Pick<RegleHeures, "zone" | "tables">, noms: ReadonlyMap<string, string>): string =>
  r.zone ? NOM_ZONE[r.zone] : enumerer(r.tables.flatMap((id) => noms.get(id) ?? []).sort((a, b) => a.localeCompare(b, "fr", { numeric: true }))) || "Aucune table";
/** « 50, 60, 70 et 80, le soir : arrivées de 19:45 à 20:30 » */
export function phraseRegle(r: RegleHeures, noms: ReadonlyMap<string, string>): string {
  const jours = joursEnClair(r.jours);
  return `${cibleEnClair(r, noms)}, le ${r.service}${jours ? `, ${jours}` : ""} : arrivées ${plagesEnClair(r.plages)}`;
}
/** Les plages d'une règle qui sortent des horaires de réservation de son service : signalées, jamais refusées */
export function plagesHorsService(r: Pick<RegleHeures, "service" | "plages">, horaires: ReglagesResa["horaires"]): string | null {
  const { debut, fin } = horaires[r.service], hors = r.plages.filter((p) => estHeure(p.debut) && estHeure(p.fin) && (p.debut < debut || p.fin > fin));
  return hors.length > 0 ? `Arrivées ${plagesEnClair(hors)} : cela dépasse les horaires de réservation du ${r.service} (${debut} à ${fin}).` : null;
}
/**
 * Pourquoi ces tables sont fermées à cette arrivée, une phrase par jeu d'heures : « La table 50 n'est ouverte que pour les
 * arrivées de 19:45 à 20:30 ». Les tables ouvertes n'y sont pas ; vide si toutes le sont.
 */
export function phrasesFermees(tables: readonly (Table & { nom: string })[], a: Arrivee, r: Regles): string[] {
  const parHeures = new Map<string, string[]>();
  for (const t of tables) if (!tableOuverte(t, a, r)) { const cle = plagesEnClair(plagesOuvertes(t, a.jour, a.service, r) ?? []); parHeures.set(cle, [...(parHeures.get(cle) ?? []), t.nom]); }
  return [...parHeures].map(([heures, noms]) => {
    const sujet = noms.length > 1 ? `Les tables ${enumerer(noms)} ne sont ouvertes` : `La table ${noms[0]} n'est ouverte`;
    return heures ? `${sujet} que pour les arrivées ${heures}` : `${sujet} à aucune heure sur ce service`;
  });
}
