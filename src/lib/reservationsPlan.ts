import { ZONES, compte, minutes, reglesCreneau, trancheDe, type ReglagesResa, type Reservation, type ServiceResa, type ZoneResa } from "@/lib/reservations";

/**
 * Plans de salle du cahier de réservations (23/12/2026). Un établissement a une ou plusieurs salles ; chacune a
 * ses dimensions en mètres, ses tables (rondes, carrées, rectangles, à leur taille réelle en centimètres) et son
 * décor (mur, bar, comptoir). Rangé avec les réglages (`etablissement_params`, clé « reservations_plan »).
 * Une réservation désigne sa ou ses tables par leur nom dans `table_label` (« 50 + 60 » pour deux tables réunies) ;
 * chaque table garde un identifiant stable, pour qu'un renommage suive dans les réservations à venir.
 */
export type FormeTable = "carre" | "rond" | "rectangle";
export type TablePlan = {
  id: string;
  /** Le numéro ou le nom porté par la table, unique dans tout l'établissement */
  nom: string;
  min: number;
  max: number;
  forme: FormeTable;
  /** Largeur et profondeur en centimètres (le diamètre pour une table ronde) */
  l: number;
  p: number;
  /** Centre de la table dans la salle, en mètres depuis le coin en haut à gauche */
  x: number;
  y: number;
  /** Proposée à la réservation en ligne (sert au futur module public) */
  enLigne: boolean;
};
/** Un élément fixe, sans réservation : mur, bar, comptoir, porte */
export type DecorPlan = { id: string; nom: string; l: number; p: number; x: number; y: number };
export type SallePlan = {
  id: string;
  nom: string;
  /** La zone du cahier à laquelle ses places sont comptées */
  zone: ZoneResa;
  /** Dimensions en mètres */
  largeur: number;
  profondeur: number;
  tables: TablePlan[];
  decors: DecorPlan[];
};
export type PlanSalle = { salles: SallePlan[] };
export type TableSituee = TablePlan & { salle: string; zone: ZoneResa };

export const BORNES = { salle: { min: 2, max: 60 }, table: { min: 30, max: 600 }, salles: 12, tables: 200, decors: 60, nom: 12, label: 200 };
const entre = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));
const nb = (v: unknown, defaut: number) => (v !== null && v !== "" && Number.isFinite(Number(v)) ? Number(v) : defaut);
const dixieme = (n: number) => Math.round(n * 10) / 10;
/** Un nom de table ne contient pas de séparateur de tables réunies */
export const nomPropre = (v: unknown) => (typeof v === "string" ? v.replace(/[+,;/&]/g, "").slice(0, BORNES.nom) : "");
export const cleNom = (nom: string) => nom.trim().toLowerCase();

/** La taille habituelle d'une table selon ses places : point de départ, à ajuster dans l'atelier */
export function tailleHabituelle(max: number, forme: FormeTable): { l: number; p: number } {
  if (forme === "rond") { const d = max <= 2 ? 70 : max <= 4 ? 100 : max <= 6 ? 130 : 160; return { l: d, p: d }; }
  if (forme === "carre") { const c = max <= 2 ? 70 : max <= 4 ? 90 : 120; return { l: c, p: c }; }
  return { l: max <= 2 ? 100 : max <= 4 ? 120 : max <= 6 ? 180 : 240, p: max <= 2 ? 60 : 80 };
}

/** Garde un élément entier dans la salle, au décimètre */
export function dansSalle(x: number, y: number, l: number, p: number, salle: Pick<SallePlan, "largeur" | "profondeur">): { x: number; y: number } {
  // On arrondit d'abord, puis on borne à des positions elles-mêmes au décimètre : l'arrondi ne fait jamais sortir du mur
  const axe = (v: number, demi: number, total: number) => {
    const d = Math.min(demi, total / 2), bas = Math.ceil(d * 10 - 1e-9) / 10, haut = Math.floor((total - d) * 10 + 1e-9) / 10;
    return bas > haut ? dixieme(total / 2) : dixieme(entre(dixieme(v), bas, haut));
  };
  return { x: axe(x, l / 200, salle.largeur), y: axe(y, p / 200, salle.profondeur) };
}

type Graine = { nom: string; min: number; max: number; enLigne: boolean };
const serie = (min: number, max: number, noms: number[], horsLigne: number[] = [], enLigne = true): Graine[] =>
  noms.map((n) => ({ nom: String(n), min, max, enLigne: enLigne && !horsLigne.includes(n) }));
/** Range des tables en lignes dans une salle, pour un plan qui n'a pas encore été disposé */
function ranger(id: string, nom: string, zone: ZoneResa, largeur: number, profondeur: number, graines: Graine[]): SallePlan {
  const parLigne = Math.max(1, Math.floor((largeur - 1) / 1.8));
  const tables = graines.map((g, i): TablePlan => {
    const forme: FormeTable = g.max >= 3 ? "rectangle" : "carre", t = tailleHabituelle(g.max, forme);
    return { id: `${id}-${g.nom}`, ...g, forme, ...t, ...dansSalle(1.2 + (i % parLigne) * 1.8, 1.1 + Math.floor(i / parLigne) * 1.7, t.l, t.p, { largeur, profondeur }) };
  });
  return { id, nom, zone, largeur, profondeur, tables, decors: [] };
}

/**
 * Les 42 tables de Bello Mio, relevées dans l'ancien outil de réservation (noms, places, tables hors ligne).
 * Ni la taille des salles ni la place des tables n'ont été relevées : les salles partent à 12 m sur 9, les tables
 * en lignes à une taille habituelle. Tout se règle dans l'atelier « Plans de salle ».
 */
export const PLAN_BELLO_MIO: PlanSalle = {
  salles: [
    ranger("salle", "Salle", "salle", 12, 9, [...serie(1, 1, [101, 102], [101, 102]), ...serie(1, 2, [1, 2, 4, 6, 8, 50, 70, 80], [1]), ...serie(3, 4, [3, 7, 10, 30, 40, 60]), ...serie(4, 5, [20])]),
    ranger("pergolas", "Pergolas", "pergolas", 12, 9, [...serie(1, 2, [110, 120, 130, 140, 170, 180], [110, 170]), ...serie(3, 4, [150, 160], [160])]),
    ranger("jardin", "Jardin", "jardin", 12, 9, [...serie(1, 2, [201, 202, 203, 204, 205, 206, 301, 302, 303, 304, 305, 306], [], false), ...serie(3, 5, [401, 402, 403, 404], [], false), ...serie(5, 6, [500], [], false)]),
  ],
};

export const toutesTables = (plan: PlanSalle): TableSituee[] => plan.salles.flatMap((s) => s.tables.map((t) => ({ ...t, salle: s.nom, zone: s.zone })));

/**
 * Remet d'aplomb un plan lu en base ou reçu de l'écran : identifiants et noms de table uniques dans tout
 * l'établissement, tailles bornées, éléments gardés dans leur salle. Ce qui est illisible est écarté.
 */
export function lirePlan(brut: unknown): PlanSalle {
  const liste = brut && typeof brut === "object" && Array.isArray((brut as { salles?: unknown }).salles) ? (brut as { salles: unknown[] }).salles : [];
  const ids = new Set<string>(), noms = new Set<string>(), salles: SallePlan[] = [];
  const idDe = (v: unknown, defaut: string) => {
    let id = typeof v === "string" && /^[\w-]{1,40}$/.test(v) ? v : defaut;
    while (ids.has(id)) id = `${id}-b`;
    ids.add(id);
    return id;
  };
  for (const [i, b] of liste.slice(0, BORNES.salles).entries()) {
    if (!b || typeof b !== "object") continue;
    const s = b as Record<string, unknown>;
    if (!ZONES.includes(s.zone as ZoneResa)) continue;
    const salle: SallePlan = {
      id: idDe(s.id, `s${i + 1}`), nom: (typeof s.nom === "string" ? s.nom.trim().slice(0, 30) : "") || `Salle ${i + 1}`, zone: s.zone as ZoneResa,
      largeur: dixieme(entre(nb(s.largeur, 10), BORNES.salle.min, BORNES.salle.max)), profondeur: dixieme(entre(nb(s.profondeur, 8), BORNES.salle.min, BORNES.salle.max)),
      tables: [], decors: [],
    };
    const cote = (v: unknown, defaut: number) => Math.round(entre(nb(v, defaut), BORNES.table.min, BORNES.table.max));
    for (const [k, bt] of (Array.isArray(s.tables) ? s.tables : []).slice(0, BORNES.tables).entries()) {
      if (!bt || typeof bt !== "object") continue;
      const t = bt as Record<string, unknown>, nom = nomPropre(t.nom).trim();
      if (!nom || noms.has(cleNom(nom))) continue;
      noms.add(cleNom(nom));
      const min = entre(Math.round(nb(t.min, 1)), 1, 60), max = entre(Math.round(nb(t.max, min)), min, 60);
      const forme: FormeTable = t.forme === "rond" || t.forme === "rectangle" ? t.forme : "carre";
      const l = cote(t.l, 70), p = forme === "rectangle" ? cote(t.p, 70) : l;
      salle.tables.push({ id: idDe(t.id, `${salle.id}-t${k + 1}`), nom, min, max, forme, l, p, ...dansSalle(nb(t.x, 1), nb(t.y, 1), l, p, salle), enLigne: t.enLigne !== false });
    }
    for (const [k, bd] of (Array.isArray(s.decors) ? s.decors : []).slice(0, BORNES.decors).entries()) {
      if (!bd || typeof bd !== "object") continue;
      const d = bd as Record<string, unknown>;
      const l = Math.round(entre(nb(d.l, 200), 10, 6000)), p = Math.round(entre(nb(d.p, 20), 10, 6000));
      salle.decors.push({ id: idDe(d.id, `${salle.id}-d${k + 1}`), nom: typeof d.nom === "string" ? d.nom.trim().slice(0, 20) : "", l, p, ...dansSalle(nb(d.x, 1), nb(d.y, 1), l, p, salle) });
    }
    salles.push(salle);
  }
  return { salles };
}

/** Le nombre de tables qu'un plan brut annonce : sert à refuser un enregistrement qui en perdrait en route */
export const compterTables = (brut: unknown): number => {
  const salles = (brut as { salles?: unknown } | null)?.salles;
  return Array.isArray(salles) ? salles.reduce((n: number, s) => n + (Array.isArray((s as { tables?: unknown })?.tables) ? (s as { tables: unknown[] }).tables.length : 0), 0) : 0;
};

/** Les noms de table portés par une réservation : « 50 + 60 » ou « 50, 60 » désignent deux tables */
export function tablesDe(label: string | null | undefined): string[] {
  if (!label) return [];
  // Une table écrite deux fois ne compte qu'une fois
  const vus = new Set<string>();
  return label.split(/\s*[+,;/&]\s*/).map((s) => s.trim()).filter((s) => s !== "" && !vus.has(cleNom(s)) && !!vus.add(cleNom(s)));
}
export const ecrireTables = (noms: string[]) => noms.join(" + ");

/** Les tables renommées entre deux plans (même identifiant, autre nom) : ancien nom en minuscules → nouveau nom */
export function renommages(avant: PlanSalle, apres: PlanSalle): Map<string, string> {
  const nouveau = new Map(toutesTables(apres).map((t) => [t.id, t.nom]));
  const m = new Map<string, string>();
  for (const t of toutesTables(avant)) { const n = nouveau.get(t.id); if (n !== undefined && cleNom(n) !== cleNom(t.nom)) m.set(cleNom(t.nom), n); }
  return m;
}
/** Les noms de table de l'ancien plan qui n'existent plus dans le nouveau, renommages mis à part */
export function tablesRetirees(avant: PlanSalle, apres: PlanSalle): string[] {
  const restants = new Set(toutesTables(apres).map((t) => t.id));
  return toutesTables(avant).filter((t) => !restants.has(t.id)).map((t) => t.nom);
}
/**
 * Les noms de l'ancien plan dont les réservations n'auraient plus de table : tables retirées, sauf si leur nom est
 * repris par une table nouvelle. Un nom repris par renommage d'une table existante reste perdu : les réservations
 * des deux tables se retrouveraient sur la même.
 */
export function nomsPerdus(avant: PlanSalle, apres: PlanSalle): string[] {
  const anciens = new Set(toutesTables(avant).map((t) => t.id));
  const repris = new Set(toutesTables(apres).filter((t) => !anciens.has(t.id)).map((t) => cleNom(t.nom)));
  return tablesRetirees(avant, apres).filter((n) => !repris.has(cleNom(n)));
}
/** Les tables dont la salle change de zone entre deux plans : nom d'avant en minuscules → { de, vers } */
export function zonesChangees(avant: PlanSalle, apres: PlanSalle): Map<string, { de: ZoneResa; vers: ZoneResa }> {
  const nouvelle = new Map(toutesTables(apres).map((t) => [t.id, t.zone]));
  const m = new Map<string, { de: ZoneResa; vers: ZoneResa }>();
  for (const t of toutesTables(avant)) { const z = nouvelle.get(t.id); if (z && z !== t.zone) m.set(cleNom(t.nom), { de: t.zone, vers: z }); }
  return m;
}
/** La nouvelle zone d'une réservation dont toutes les tables ont changé de zone ensemble ; null sinon */
export function rezoner(label: string | null, zone: string | null, changes: Map<string, { de: ZoneResa; vers: ZoneResa }>): ZoneResa | null {
  const c = tablesDe(label).map((n) => changes.get(cleNom(n)));
  if (c.length === 0 || c.some((x) => !x || x.de !== zone || x.vers !== c[0]!.vers)) return null;
  return c[0]!.vers;
}

/** Le libellé d'une réservation après renommage de tables ; null s'il ne change pas */
export function relibeller(label: string | null, changes: Map<string, string>): string | null {
  const noms = tablesDe(label);
  if (!noms.some((n) => changes.has(cleNom(n)))) return null;
  return ecrireTables(noms.map((n) => changes.get(cleNom(n)) ?? n));
}

/**
 * Qui occupe chaque table sur un service : les réservations qui comptent, dans l'ordre de leur heure.
 * Une table peut tourner (12:15 puis 13:30) : elle porte alors plusieurs réservations.
 */
export function occupationTables(liste: Reservation[], jour: string, service: ServiceResa): Map<string, Reservation[]> {
  const m = new Map<string, Reservation[]>();
  const duService = liste.filter((r) => r.jour === jour && r.service === service && compte(r)).sort((a, b) => a.heure.localeCompare(b.heure));
  for (const r of duService) for (const nom of tablesDe(r.table_label)) m.set(cleNom(nom), [...(m.get(cleNom(nom)) ?? []), r]);
  return m;
}

const PRESENTS = ["arrivee", "assise", "addition"];
/**
 * Celle à montrer sur la table : les clients présents d'abord, sinon la prochaine attendue. Si tout le monde est
 * reparti, la table est libre (null).
 */
export const aMontrer = (resas: Reservation[]): Reservation | null => resas.find((r) => PRESENTS.includes(r.statut)) ?? resas.find((r) => r.statut !== "terminee") ?? null;

/** Les réservations du service qui comptent et dont une table manque : aucune table, ou un nom inconnu du plan */
export function sansTable(liste: Reservation[], jour: string, service: ServiceResa, plan: PlanSalle): Reservation[] {
  const connus = new Set(toutesTables(plan).map((t) => cleNom(t.nom)));
  return liste.filter((r) => {
    if (r.jour !== jour || r.service !== service || !compte(r)) return false;
    const noms = tablesDe(r.table_label);
    return noms.length === 0 || noms.some((n) => !connus.has(cleNom(n)));
  });
}
/** Les noms saisis qui ne sont pas des tables du plan */
export const tablesInconnues = (label: string, plan: PlanSalle): string[] => {
  const connus = new Set(toutesTables(plan).map((t) => cleNom(t.nom)));
  return tablesDe(label).filter((n) => !connus.has(cleNom(n)));
};

/**
 * Le temps qu'une réservation garde sa table, en minutes depuis minuit : de son heure à son heure plus la durée
 * réglée pour sa taille et son créneau. Une table se libère plus tôt si la réservation est terminée.
 */
export function plageDe(r: Pick<Reservation, "jour" | "service" | "heure" | "couverts">, reglages: ReglagesResa): { debut: number; fin: number } {
  const debut = minutes(r.heure);
  return { debut, fin: debut + reglesCreneau(r.jour, r.service, r.heure, reglages).durees[trancheDe(r.couverts)] };
}

/**
 * Les tables prises pendant qu'une réservation occuperait la sienne : pour chaque nom de table, les réservations
 * du jour qui comptent, ne sont pas terminées, et dont le temps de table chevauche le sien, dans l'ordre de leur heure.
 * Avec l'heure qu'il est : des clients encore à table après leur fin prévue la gardent jusqu'à maintenant, plus le
 * temps de débarrasser.
 */
export type Maintenant = { jour: string; heure: string };
const DEBARRASSER = 15;
export function tablesPrises(liste: Reservation[], pour: Pick<Reservation, "jour" | "service" | "heure" | "couverts">, reglages: ReglagesResa, sauf?: string | null, maintenant?: Maintenant): Map<string, Reservation[]> {
  const moi = plageDe(pour, reglages), m = new Map<string, Reservation[]>();
  for (const r of [...liste].sort((a, b) => a.heure.localeCompare(b.heure))) {
    if (r.id === sauf || r.jour !== pour.jour || !compte(r) || r.statut === "terminee") continue;
    const p = plageDe(r, reglages);
    if (maintenant && r.jour === maintenant.jour && PRESENTS.includes(r.statut)) p.fin = Math.max(p.fin, minutes(maintenant.heure) + DEBARRASSER);
    if (p.debut >= moi.fin || moi.debut >= p.fin) continue;
    for (const nom of tablesDe(r.table_label)) m.set(cleNom(nom), [...(m.get(cleNom(nom)) ?? []), r]);
  }
  return m;
}

const MAX_REUNIES = 6;
/** Deux tables sont voisines si moins de 1,6 m les sépare, bord à bord : au-delà, on ne les réunit pas */
export const ECART_VOISINES = 1.6;
const ecartEntre = (a: TablePlan, b: TablePlan) => Math.hypot(Math.max(0, Math.abs(a.x - b.x) - (a.l + b.l) / 200), Math.max(0, Math.abs(a.y - b.y) - (a.p + b.p) / 200));
/**
 * La table à proposer pour une réservation : parmi les tables libres pendant son temps de table, la plus juste.
 * D'abord une seule table où le groupe tient (celle qui laisse le moins de places vides, sans descendre sous son
 * minimum si possible) ; sinon des tables voisines de la même salle à réunir, le moins possible et les plus proches.
 * Avec une zone demandée, on ne cherche que là ; sinon partout, sauf au jardin quand il est fermé.
 * Rend les noms des tables, ou null si rien ne convient.
 */
export function proposerTables(plan: PlanSalle, liste: Reservation[], pour: Pick<Reservation, "jour" | "service" | "heure" | "couverts">, reglages: ReglagesResa,
  options: { zone?: ZoneResa | null; sauf?: string | null; maintenant?: Maintenant; filtre?: (t: TablePlan, s: SallePlan) => boolean } = {}): { tables: string[]; zone: ZoneResa } | null {
  const prises = tablesPrises(liste, pour, reglages, options.sauf, options.maintenant);
  const f = options.filtre;
  const garder = (salles: SallePlan[]) => (f ? salles.map((s) => ({ ...s, tables: s.tables.filter((t) => f(t, s)) })) : salles);
  if (options.zone) return chercher(garder(plan.salles.filter((s) => s.zone === options.zone)), prises, pour.couverts);
  // Sans zone demandée : jamais une zone fermée sur ce service ; à l'abri d'abord, le jardin seulement s'il est ouvert et qu'il ne reste rien d'autre
  const ouvertes = garder(plan.salles.filter((s) => reglages.enLigne.zones[pour.service][s.zone] !== "fermee"));
  return chercher(ouvertes.filter((s) => s.zone !== "jardin"), prises, pour.couverts)
    ?? (reglages.jardinOuvert ? chercher(ouvertes.filter((s) => s.zone === "jardin"), prises, pour.couverts) : null);
}
function chercher(salles: SallePlan[], prises: Map<string, Reservation[]>, n: number): { tables: string[]; zone: ZoneResa } | null {
  const libres = salles.map((s) => ({ salle: s, tables: s.tables.filter((t) => !prises.has(cleNom(t.nom))) }));
  // Une seule table ; à égalité, la première salle du plan
  let seule: { t: TablePlan; zone: ZoneResa; cout: number } | null = null;
  for (const { salle, tables } of libres) for (const t of tables) {
    if (t.max < n) continue;
    const cout = t.max - n + (n < t.min ? 100 : 0);
    if (!seule || cout < seule.cout) seule = { t, zone: salle.zone, cout };
  }
  if (seule) return { tables: [seule.t.nom], zone: seule.zone };
  // Des tables à réunir : depuis chaque table libre, on ajoute une voisine jusqu'à ce que le groupe tienne.
  // Celle qui fait tenir le groupe au plus juste si elle existe, sinon la plus grande : c'est ce qui réunit le moins de tables.
  let mieux: { noms: string[]; zone: ZoneResa; cout: number } | null = null;
  for (const [rang, { salle, tables }] of libres.entries()) for (const depart of tables) {
    const groupe = [depart], reste = tables.filter((t) => t !== depart);
    let places = depart.max, ecart = 0;
    while (places < n && reste.length > 0 && groupe.length < MAX_REUNIES) {
      const dist = (t: TablePlan) => Math.min(...groupe.map((g) => ecartEntre(g, t)));
      const voisines = reste.filter((t) => dist(t) <= ECART_VOISINES);
      if (voisines.length === 0) break;
      const manque = n - places, suffit = voisines.filter((t) => t.max >= manque);
      const suivante = suffit.length > 0 ? suffit.sort((a, b) => a.max - b.max || dist(a) - dist(b))[0] : voisines.sort((a, b) => b.max - a.max || dist(a) - dist(b))[0];
      reste.splice(reste.indexOf(suivante), 1);
      ecart += dist(suivante); places += suivante.max; groupe.push(suivante);
    }
    if (places < n) continue;
    // Le moins de tables, puis la première salle du plan, puis les plus proches, puis le moins de places vides
    const cout = groupe.length * 10000 + rang * 1000 + ecart * 10 + (places - n);
    if (!mieux || cout < mieux.cout) mieux = { noms: groupe.map((t) => t.nom), zone: salle.zone, cout };
  }
  return mieux ? { tables: mieux.noms, zone: mieux.zone } : null;
}

/** Les places qu'offrent ensemble les tables nommées ; null si l'une n'est pas dans le plan */
export function placesDes(noms: string[], plan: PlanSalle): number | null {
  const parNom = new Map(toutesTables(plan).map((t) => [cleNom(t.nom), t.max]));
  let total = 0;
  for (const n of noms) { const p = parNom.get(cleNom(n)); if (p === undefined) return null; total += p; }
  return noms.length > 0 ? total : null;
}
