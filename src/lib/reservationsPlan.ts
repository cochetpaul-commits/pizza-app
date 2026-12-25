import { tableOuverte } from "@/lib/reservationsHeures";
import { ZONES, compte, jardinDu, minutes, reglesCreneau, trancheDe, type ReglagesResa, type Reservation, type ServiceResa, type StatutResa, type ZoneResa } from "@/lib/reservations";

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
  /** Proposée à la réservation en ligne ; sinon elle se réserve au téléphone seulement */
  enLigne: boolean;
  /** Hors service de réservation : jamais proposée, ni par le cahier ni par le site. À la main, elle reste choisissable */
  bloquee?: boolean;
  /** Chaises tournées : à gauche et à droite d'une table carrée, décalées autour d'une ronde. Un rectangle suit son grand côté. */
  tournee?: boolean;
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
/**
 * Des tables d'une même salle que l'on réunit pour un groupe. Pour un nombre de couverts qu'un groupe du plan couvre,
 * c'est la seule façon dont le cahier et le site réunissent des tables. Une table peut servir dans plusieurs groupes.
 */
export type GroupePlan = {
  id: string;
  nom: string;
  /** L'identifiant de la salle */
  salle: string;
  /** Les noms des tables, au moins deux, toutes de cette salle */
  tables: string[];
  /** Le groupe se propose de `min` à `max` couverts */
  min: number;
  max: number;
  /** Proposé à la réservation en ligne (ses tables doivent l'être aussi) */
  enLigne: boolean;
};
export type PlanSalle = {
  salles: SallePlan[];
  groupes: GroupePlan[];
  /**
   * L'ordre de priorité, unique pour les tables (leur nom en minuscules, `cleNom`) et les groupes (« g: » + identifiant).
   * Ce qui n'y figure pas vient après, dans l'ordre du plan. Une seule liste en base, mais elle ne se compare qu'à
   * l'intérieur d'une zone : à l'écran ce sont trois listes, une par zone (`ordreParZone`).
   */
  ordre: string[];
};
/** Les fonctions qui ne regardent que les tables acceptent aussi un plan sans groupes ni ordre */
type Salles = Pick<PlanSalle, "salles">;
export type TableSituee = TablePlan & { salle: string; zone: ZoneResa };
export const cleGroupe = (id: string) => `g:${id}`;

export const BORNES = { salle: { min: 2, max: 60 }, table: { min: 30, max: 600 }, salles: 12, tables: 200, decors: 60, nom: 12, label: 200, groupes: 60, groupeTables: 12, nomGroupe: 30 };
const entre = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));
const nb = (v: unknown, defaut: number) => (v !== null && v !== "" && Number.isFinite(Number(v)) ? Number(v) : defaut);
const dixieme = (n: number) => Math.round(n * 10) / 10;
/** Un nom de table ne contient ni séparateur de tables réunies, ni « : » (« g:… » désigne un groupe dans l'ordre d'attribution) */
export const nomPropre = (v: unknown) => (typeof v === "string" ? v.replace(/[+,;/&:]/g, "").slice(0, BORNES.nom) : "");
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
 * Groupes et ordre : seulement ce que le relevé donne avec certitude (GR6PAX, 120-130, le début de l'ordre). Les autres
 * groupes de l'ancien outil, dont la composition n'a pas été relevée, se créent dans l'atelier.
 */
export const PLAN_BELLO_MIO: PlanSalle = {
  salles: [
    ranger("salle", "Salle", "salle", 12, 9, [...serie(1, 1, [101, 102], [101, 102]), ...serie(1, 2, [1, 2, 4, 6, 8, 50, 70, 80], [1]), ...serie(3, 4, [3, 7, 10, 30, 40, 60]), ...serie(4, 5, [20])]),
    ranger("pergolas", "Pergolas", "pergolas", 12, 9, [...serie(1, 2, [110, 120, 130, 140, 170, 180], [110, 170]), ...serie(3, 4, [150, 160], [160])]),
    ranger("jardin", "Jardin", "jardin", 12, 9, [...serie(1, 2, [201, 202, 203, 204, 205, 206, 301, 302, 303, 304, 305, 306], [], false), ...serie(3, 5, [401, 402, 403, 404], [], false), ...serie(5, 6, [500], [], false)]),
  ],
  groupes: [
    { id: "gr6pax", nom: "GR6PAX", salle: "salle", tables: ["50", "60"], min: 6, max: 6, enLigne: true },
    { id: "120-130", nom: "120-130", salle: "pergolas", tables: ["120", "130"], min: 3, max: 4, enLigne: true },
  ],
  ordre: ["180", "110", "170", "140", "120", "130", "160", "150", "g:120-130", "g:gr6pax"],
};

export const toutesTables = (plan: Salles): TableSituee[] => plan.salles.flatMap((s) => s.tables.map((t) => ({ ...t, salle: s.nom, zone: s.zone })));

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
      salle.tables.push({ id: idDe(t.id, `${salle.id}-t${k + 1}`), nom, min, max, forme, l, p, ...dansSalle(nb(t.x, 1), nb(t.y, 1), l, p, salle), enLigne: t.enLigne !== false, ...(t.bloquee === true ? { bloquee: true } : {}), ...(t.tournee === true ? { tournee: true } : {}) });
    }
    for (const [k, bd] of (Array.isArray(s.decors) ? s.decors : []).slice(0, BORNES.decors).entries()) {
      if (!bd || typeof bd !== "object") continue;
      const d = bd as Record<string, unknown>;
      const l = Math.round(entre(nb(d.l, 200), 10, 6000)), p = Math.round(entre(nb(d.p, 20), 10, 6000));
      salle.decors.push({ id: idDe(d.id, `${salle.id}-d${k + 1}`), nom: typeof d.nom === "string" ? d.nom.trim().slice(0, 20) : "", l, p, ...dansSalle(nb(d.x, 1), nb(d.y, 1), l, p, salle) });
    }
    salles.push(salle);
  }
  // Groupes et ordre : un plan enregistré avant eux n'en a pas, et reste valable. Ce qui ne tient plus debout est écarté.
  const b = (brut ?? {}) as { groupes?: unknown; ordre?: unknown };
  const groupes: GroupePlan[] = [], idsGroupes = new Set<string>();
  for (const [i, bg] of (Array.isArray(b.groupes) ? b.groupes : []).slice(0, BORNES.groupes).entries()) {
    if (!bg || typeof bg !== "object") continue;
    const g = bg as Record<string, unknown>, salle = salles.find((s) => s.id === g.salle);
    if (!salle) continue;
    const vues = new Set<string>(), tables: TablePlan[] = [];
    for (const n of Array.isArray(g.tables) ? g.tables : []) {
      const t = typeof n === "string" ? salle.tables.find((x) => cleNom(x.nom) === cleNom(n)) : undefined;
      if (t && !vues.has(t.id) && tables.length < BORNES.groupeTables) { vues.add(t.id); tables.push(t); }
    }
    const id = typeof g.id === "string" && /^[\w-]{1,40}$/.test(g.id) ? g.id : `g${i + 1}`;
    if (tables.length < 2 || idsGroupes.has(id)) continue;
    idsGroupes.add(id);
    const places = tables.reduce((n, t) => n + t.max, 0);
    const min = entre(Math.round(nb(g.min, 1)), 1, 60), max = entre(Math.round(nb(g.max, places)), min, 60);
    groupes.push({ id, nom: (typeof g.nom === "string" ? g.nom.trim().slice(0, BORNES.nomGroupe) : "") || tables.map((t) => t.nom).join("-").slice(0, BORNES.nomGroupe), salle: salle.id, tables: tables.map((t) => t.nom), min, max, enLigne: g.enLigne !== false });
  }
  const cles = new Set([...groupes.map((g) => cleGroupe(g.id)), ...noms]), ordre: string[] = [];
  for (const k of Array.isArray(b.ordre) ? b.ordre : []) {
    const cle = typeof k !== "string" ? null : cles.has(k) ? k : cleNom(k);
    if (cle !== null && cles.has(cle) && !ordre.includes(cle)) ordre.push(cle);
  }
  return { salles, groupes, ordre };
}

/**
 * Ce qui empêche d'enregistrer les groupes et l'ordre reçus de l'écran, en une phrase ; null si tout est en règle.
 * `lirePlan` écarte en silence ce qui ne tient pas debout : à l'enregistrement, mieux vaut le dire que perdre un groupe.
 */
export function verifierGroupes(brut: unknown, plan: Salles): string | null {
  const b = (brut ?? {}) as { groupes?: unknown; ordre?: unknown };
  const liste = b.groupes === undefined ? [] : b.groupes, ordre = b.ordre === undefined ? [] : b.ordre;
  if (!Array.isArray(liste) || !Array.isArray(ordre)) return "Les groupes de tables sont illisibles.";
  if (liste.length > BORNES.groupes) return `Pas plus de ${BORNES.groupes} groupes de tables.`;
  const ids = new Set<string>(), nomsVus = new Set<string>();
  for (const bg of liste) {
    if (!bg || typeof bg !== "object") return "Un groupe de tables est illisible.";
    const g = bg as Record<string, unknown>, nom = typeof g.nom === "string" ? g.nom.trim() : "";
    if (!nom || nom.length > BORNES.nomGroupe) return `Un groupe de tables n'a pas de nom, ou un nom de plus de ${BORNES.nomGroupe} caractères.`;
    if (typeof g.id !== "string" || !/^[\w-]{1,40}$/.test(g.id) || ids.has(g.id)) return `Le groupe ${nom} n'a pas pu être lu. Fermez l'atelier et rouvrez-le.`;
    if (nomsVus.has(cleNom(nom))) return `Deux groupes de tables s'appellent ${nom}.`;
    ids.add(g.id); nomsVus.add(cleNom(nom));
    const salle = plan.salles.find((s) => s.id === g.salle);
    if (!salle) return `Le groupe ${nom} est dans une salle qui n'existe plus.`;
    const tables = Array.isArray(g.tables) ? g.tables : [];
    if (tables.length < 2) return `Le groupe ${nom} doit réunir au moins deux tables.`;
    if (tables.length > BORNES.groupeTables) return `Le groupe ${nom} réunit plus de ${BORNES.groupeTables} tables.`;
    const vues = new Set<string>();
    for (const n of tables) {
      if (typeof n !== "string" || !n.trim()) return `Le groupe ${nom} a une table illisible.`;
      if (vues.has(cleNom(n))) return `Le groupe ${nom} compte deux fois la table ${n}.`;
      vues.add(cleNom(n));
      if (!salle.tables.some((t) => cleNom(t.nom) === cleNom(n))) {
        return toutesTables(plan).some((t) => cleNom(t.nom) === cleNom(n)) ? `Le groupe ${nom} réunit des tables de salles différentes (table ${n}).` : `Le groupe ${nom} désigne la table ${n}, qui n'est pas dans le plan.`;
      }
    }
    const min = Number(g.min), max = Number(g.max);
    if (!Number.isInteger(min) || !Number.isInteger(max) || min < 1 || max > 60 || min > max) return `Le groupe ${nom} doit avoir des couverts mini et maxi entre 1 et 60, le mini sous le maxi.`;
    if (typeof g.enLigne !== "boolean") return `Le groupe ${nom} n'a pas pu être lu. Fermez l'atelier et rouvrez-le.`;
  }
  const cles = new Set([...[...ids].map(cleGroupe), ...toutesTables(plan).map((t) => cleNom(t.nom))]), vus = new Set<string>();
  for (const k of ordre) {
    if (typeof k !== "string" || !cles.has(k)) return "L'ordre d'attribution désigne une table ou un groupe qui n'existe pas.";
    if (vus.has(k)) return "L'ordre d'attribution compte deux fois la même table ou le même groupe.";
    vus.add(k);
  }
  return null;
}

/**
 * Groupes et ordre désignés par l'identifiant des tables, qui ne change pas, plutôt que par leur nom : c'est ainsi que
 * l'atelier les tient pendant qu'on renomme, ajoute ou retire des tables. Dans l'ordre : « t: » + identifiant de la
 * table, « g: » + identifiant du groupe.
 */
export type Reperes = { groupes: GroupePlan[]; ordre: string[] };
export const cleTable = (id: string) => `t:${id}`;
export function reperesDe(plan: PlanSalle): Reperes {
  const ids = new Map(toutesTables(plan).map((t) => [cleNom(t.nom), t.id]));
  const connus = new Set(plan.groupes.map((g) => cleGroupe(g.id)));
  return {
    groupes: plan.groupes.map((g) => ({ ...g, tables: g.tables.flatMap((n) => ids.get(cleNom(n)) ?? []) })),
    ordre: plan.ordre.flatMap((k) => (connus.has(k) ? [k] : ids.has(k) ? [cleTable(ids.get(k)!)] : [])),
  };
}
/**
 * Les couverts d'un groupe qui vient de perdre une table : le maxi ne dépasse plus les places qui lui restent, le mini suit.
 * Un maxi au-dessus des places reste permis quand on le règle exprès (on serre) ; ce qui est corrigé ici, c'est l'écart
 * laissé sans le dire par un retrait.
 */
export function bornerGroupe<G extends Pick<GroupePlan, "min" | "max">>(g: G, places: number): G {
  const max = Math.max(1, Math.min(g.max, places));
  return { ...g, max, min: Math.min(g.min, max) };
}
/**
 * Ce qu'il reste des repères dans ces salles : une table retirée quitte ses groupes et l'ordre, un groupe qui n'a plus
 * deux tables disparaît, et celui qui en garde deux est ramené aux places qui lui restent (`bornerGroupe`).
 */
export function reperesVivants(salles: SallePlan[], r: Reperes): Reperes {
  const parSalle = new Map(salles.map((s) => [s.id, new Map(s.tables.map((t) => [t.id, t.max]))]));
  const groupes = r.groupes.map((g) => {
    const places = parSalle.get(g.salle), tables = g.tables.filter((id) => places?.has(id));
    return tables.length === g.tables.length ? g : bornerGroupe({ ...g, tables }, tables.reduce((n, id) => n + (places?.get(id) ?? 0), 0));
  }).filter((g) => g.tables.length >= 2);
  const vivants = new Set([...salles.flatMap((s) => s.tables.map((t) => cleTable(t.id))), ...groupes.map((g) => cleGroupe(g.id))]);
  return { groupes, ordre: r.ordre.filter((k) => vivants.has(k)) };
}
/** Le plan à enregistrer : les repères traduits dans les noms que portent les tables maintenant */
export function planAvec(salles: SallePlan[], reperes: Reperes): PlanSalle {
  const r = reperesVivants(salles, reperes);
  const noms = new Map(salles.flatMap((s) => s.tables.map((t) => [t.id, t.nom.trim()] as const)));
  const groupes = new Set(r.groupes.map((g) => cleGroupe(g.id)));
  return {
    salles,
    groupes: r.groupes.map((g) => ({ ...g, tables: g.tables.map((id) => noms.get(id) ?? "") })),
    ordre: r.ordre.map((k) => (groupes.has(k) ? k : cleNom(noms.get(k.slice(2)) ?? ""))),
  };
}
/**
 * Les groupes et l'ordre d'un relevé (le plan de départ), repris sur les salles d'un plan qui n'en a pas : les tables sont
 * retrouvées par leur nom. Un groupe dont une table manque, ou dont les tables ne sont plus dans la même salle, est laissé
 * de côté et nommé dans `ecartes` ; son maxi ne dépasse pas les places que ses tables offrent aujourd'hui.
 */
export function reprendreReleve(salles: SallePlan[], releve: Pick<PlanSalle, "groupes" | "ordre">): { reperes: Reperes; ecartes: string[] } {
  const ou = new Map(salles.flatMap((s) => s.tables.map((t) => [cleNom(t.nom), { id: t.id, salle: s.id, max: t.max }] as const)));
  const groupes: GroupePlan[] = [], ecartes: string[] = [];
  for (const g of releve.groupes) {
    const tables = g.tables.flatMap((n) => ou.get(cleNom(n)) ?? []);
    if (tables.length !== g.tables.length || tables.length < 2 || tables.some((t) => t.salle !== tables[0].salle)) { ecartes.push(g.nom); continue; }
    groupes.push(bornerGroupe({ ...g, salle: tables[0].salle, tables: tables.map((t) => t.id) }, tables.reduce((n, t) => n + t.max, 0)));
  }
  const duReleve = new Set(releve.groupes.map((g) => cleGroupe(g.id))), repris = new Set(groupes.map((g) => cleGroupe(g.id)));
  const ordre = releve.ordre.flatMap((k) => (duReleve.has(k) ? (repris.has(k) ? [k] : []) : ou.has(k) ? [cleTable(ou.get(k)!.id)] : []));
  return { reperes: { groupes, ordre: [...new Set(ordre)] }, ecartes };
}
/**
 * Les trois listes de l'ordre d'attribution, une par zone, tables et groupes : ce qui a été rangé garde son rang, le reste
 * suit dans l'ordre du plan (les tables, puis les groupes). Un ordre saisi quand la liste était unique se répartit ainsi.
 */
export function ordreParZone(salles: SallePlan[], r: Reperes): Record<ZoneResa, string[]> {
  const de = (z: ZoneResa) => {
    const siennes = salles.filter((s) => s.zone === z), ids = new Set(siennes.map((s) => s.id));
    const cles = [...siennes.flatMap((s) => s.tables.map((t) => cleTable(t.id))), ...r.groupes.filter((g) => ids.has(g.salle)).map((g) => cleGroupe(g.id))];
    return [...r.ordre.filter((k) => cles.includes(k)), ...cles.filter((k) => !r.ordre.includes(k))];
  };
  return { salle: de("salle"), pergolas: de("pergolas"), jardin: de("jardin") };
}
/** L'ordre après avoir rangé une zone (null : elle revient à l'ordre du plan) ; celui des autres zones ne bouge pas */
export function rangerZone(salles: SallePlan[], r: Reperes, zone: ZoneResa, liste: string[] | null): string[] {
  const siennes = new Set(ordreParZone(salles, r)[zone]);
  return [...r.ordre.filter((k) => !siennes.has(k)), ...(liste ?? [])];
}
/** Les groupes et l'ordre d'un plan, reportés sur de nouvelles salles : un renommage suit, une table retirée s'efface */
export const suivreTables = (avant: PlanSalle, salles: SallePlan[]): PlanSalle => planAvec(salles, reperesDe(avant));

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
export function renommages(avant: Salles, apres: Salles): Map<string, string> {
  const nouveau = new Map(toutesTables(apres).map((t) => [t.id, t.nom]));
  const m = new Map<string, string>();
  for (const t of toutesTables(avant)) { const n = nouveau.get(t.id); if (n !== undefined && cleNom(n) !== cleNom(t.nom)) m.set(cleNom(t.nom), n); }
  return m;
}
/** Les noms de table de l'ancien plan qui n'existent plus dans le nouveau, renommages mis à part */
export function tablesRetirees(avant: Salles, apres: Salles): string[] {
  const restants = new Set(toutesTables(apres).map((t) => t.id));
  return toutesTables(avant).filter((t) => !restants.has(t.id)).map((t) => t.nom);
}
/**
 * Les noms de l'ancien plan dont les réservations n'auraient plus de table : tables retirées, sauf si leur nom est
 * repris par une table nouvelle. Un nom repris par renommage d'une table existante reste perdu : les réservations
 * des deux tables se retrouveraient sur la même.
 */
export function nomsPerdus(avant: Salles, apres: Salles): string[] {
  const anciens = new Set(toutesTables(avant).map((t) => t.id));
  const repris = new Set(toutesTables(apres).filter((t) => !anciens.has(t.id)).map((t) => cleNom(t.nom)));
  return tablesRetirees(avant, apres).filter((n) => !repris.has(cleNom(n)));
}
/** Les tables dont la salle change de zone entre deux plans : nom d'avant en minuscules → { de, vers } */
export function zonesChangees(avant: Salles, apres: Salles): Map<string, { de: ZoneResa; vers: ZoneResa }> {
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
export function sansTable(liste: Reservation[], jour: string, service: ServiceResa, plan: Salles): Reservation[] {
  const connus = new Set(toutesTables(plan).map((t) => cleNom(t.nom)));
  return liste.filter((r) => {
    if (r.jour !== jour || r.service !== service || !compte(r)) return false;
    const noms = tablesDe(r.table_label);
    return noms.length === 0 || noms.some((n) => !connus.has(cleNom(n)));
  });
}
/** Les noms saisis qui ne sont pas des tables du plan */
export const tablesInconnues = (label: string, plan: Salles): string[] => {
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

export type Maintenant = { jour: string; heure: string };
const DEBARRASSER = 15;
/** Le temps de table réel d'une réservation : sa durée prévue, prolongée tant que ses clients sont encore là */
function tempsDeTable(r: Pick<Reservation, "jour" | "service" | "heure" | "couverts"> & { statut?: StatutResa }, reglages: ReglagesResa, maintenant?: Maintenant): { debut: number; fin: number } {
  const p = plageDe(r, reglages);
  if (maintenant && r.jour === maintenant.jour && r.statut && PRESENTS.includes(r.statut)) p.fin = Math.max(p.fin, minutes(maintenant.heure) + DEBARRASSER);
  return p;
}
/**
 * Les couverts présents dans le restaurant à une heure donnée : ceux qui arrivent à cette heure et ceux arrivés plus tôt
 * dont le temps de table n'est pas fini. Même règle que `tablesPrises` : une réservation annulée, pas venue, en liste
 * d'attente ou terminée n'y est pas ; des clients restés au-delà de leur fin prévue y sont encore.
 */
export function couvertsPresents(liste: readonly Reservation[], jour: string, heure: string, reglages: ReglagesResa, sauf?: string | null, maintenant?: Maintenant): number {
  const m = minutes(heure);
  return liste.reduce((n, r) => {
    if (r.id === sauf || r.jour !== jour || !compte(r) || r.statut === "terminee") return n;
    const p = tempsDeTable(r, reglages, maintenant);
    return p.debut <= m && m < p.fin ? n + r.couverts : n;
  }, 0);
}
/**
 * Les tables prises pendant qu'une réservation occuperait la sienne : pour chaque nom de table, les réservations
 * du jour qui comptent, ne sont pas terminées, et dont le temps de table chevauche le sien, dans l'ordre de leur heure.
 * Avec l'heure qu'il est : des clients encore à table après leur fin prévue la gardent jusqu'à maintenant, plus le
 * temps de débarrasser. La même règle vaut pour celle qu'on place, si son état est donné : ses clients encore là la suivent.
 */
export function tablesPrises(liste: Reservation[], pour: Pick<Reservation, "jour" | "service" | "heure" | "couverts"> & { statut?: StatutResa }, reglages: ReglagesResa, sauf?: string | null, maintenant?: Maintenant): Map<string, Reservation[]> {
  const moi = tempsDeTable(pour, reglages, maintenant), m = new Map<string, Reservation[]>();
  for (const r of [...liste].sort((a, b) => a.heure.localeCompare(b.heure))) {
    if (r.id === sauf || r.jour !== pour.jour || !compte(r) || r.statut === "terminee") continue;
    const p = tempsDeTable(r, reglages, maintenant);
    if (p.debut >= moi.fin || moi.debut >= p.fin) continue;
    for (const nom of tablesDe(r.table_label)) m.set(cleNom(nom), [...(m.get(cleNom(nom)) ?? []), r]);
  }
  return m;
}

/**
 * Regrouper le deuxième service : une table « se libère juste avant » une arrivée si une réservation du même service la
 * quitte au plus tant de minutes avant l'heure demandée. Au-delà, la table a attendu : ce n'est plus un renouvellement.
 */
export const RENOUVELLEMENT_MINUTES = 45;
/** Les tables qui se libèrent juste avant cette arrivée. Des clients déjà repartis comptent, même partis plus tôt que prévu. */
export function tablesRenouvelees(liste: Reservation[], pour: Pick<Reservation, "jour" | "service" | "heure">, reglages: ReglagesResa, sauf?: string | null, maintenant?: Maintenant): Set<string> {
  const arrivee = minutes(pour.heure), m = new Set<string>();
  for (const r of liste) {
    if (r.id === sauf || r.jour !== pour.jour || r.service !== pour.service || !compte(r)) continue;
    const p = tempsDeTable(r, reglages, maintenant), fin = r.statut === "terminee" ? Math.min(p.fin, arrivee) : p.fin;
    if (p.debut < arrivee && fin <= arrivee && arrivee - fin <= RENOUVELLEMENT_MINUTES) for (const nom of tablesDe(r.table_label)) m.add(cleNom(nom));
  }
  return m;
}

const MAX_REUNIES = 6;
/** Deux tables sont voisines si moins de 1,6 m les sépare, bord à bord : au-delà, on ne les réunit pas */
export const ECART_VOISINES = 1.6;
const ecartEntre = (a: TablePlan, b: TablePlan) => Math.hypot(Math.max(0, Math.abs(a.x - b.x) - (a.l + b.l) / 200), Math.max(0, Math.abs(a.y - b.y) - (a.p + b.p) / 200));
/** Ce qu'une recherche a le droit de proposer : chaque table, et chaque groupe (dont toutes les tables doivent passer aussi) */
export type FiltrePlan = { table: (t: TablePlan, s: SallePlan) => boolean; groupe?: (g: GroupePlan, s: SallePlan) => boolean };
/**
 * La table à proposer pour une réservation, parmi ce qui est libre pendant son temps de table, pas bloqué, et ouvert à son
 * heure d'arrivée (réglage `heuresTables`) : une table, ou un groupe de tables défini dans le plan dont toutes les tables
 * conviennent. La même règle pour l'équipe, la revérification du serveur et la réservation en ligne.
 *
 * Avec une zone demandée, on ne cherche que là. Sinon les zones se suivent dans l'ordre réglé (`ordreZones`), sans celles
 * fermées sur ce service, ni le jardin quand il est fermé ce jour-là (voir jardinDu) :
 * 1. la première zone qui a une table ou un groupe à la bonne taille (couverts entre son mini et son maxi) ;
 * 2. aucune zone n'en a : la première qui a une table plus grande que nécessaire ;
 * 3. toujours rien : la première où des tables voisines se réunissent.
 * Dans une zone : le moins de places vides (pour un groupe, celles de ses tables) ; une table seule avant un groupe ; puis,
 * si `regrouperServices` est allumé, ce qui se libère juste avant (pour un groupe, toutes ses tables) ; puis l'ordre de la
 * zone (`ordre`), et à défaut celui du plan.
 *
 * Tables voisines réunies : de la même salle, le moins possible et les plus proches, sauf quand un groupe du plan est
 * défini pour ce nombre de couverts : alors seules les compositions définies réunissent des tables (`voisines` lève cette
 * réserve : sert à situer les réservations sans table, que l'équipe placera à la main). Un nombre de couverts qu'aucun
 * groupe ne couvre se réunit donc encore par voisinage, même dans un plan qui a des groupes.
 * `horsHeures` : ne pas regarder les heures d'ouverture (pour dire pourquoi rien n'est proposé, ou situer une réservation
 * que l'équipe mettra quand même quelque part). Rend les noms des tables, ou null si rien ne convient.
 *
 * `preferees` (26/12/2026) : les tables préférées du client, dans son ordre. La première qui est libre pendant son temps
 * de table, non bloquée, ouverte à cette heure, assez grande pour le groupe et dans une zone où l'on cherche est proposée
 * avant tout le reste, avec `preferee: true`. Aucune ne convient : la règle habituelle. Seul le cahier passe cette option,
 * pour un client que l'équipe a reconnu ; la réservation en ligne ne la passe jamais (rien n'y identifie le client de façon
 * sûre : un numéro tapé suffirait à prendre la table d'un habitué).
 */
export function proposerTables(plan: PlanSalle, liste: Reservation[], pour: Pick<Reservation, "jour" | "service" | "heure" | "couverts"> & { statut?: StatutResa }, reglages: ReglagesResa,
  options: { zone?: ZoneResa | null; sauf?: string | null; maintenant?: Maintenant; filtre?: FiltrePlan; voisines?: boolean; preferees?: readonly string[] | null; horsHeures?: boolean } = {}): { tables: string[]; zone: ZoneResa; preferee?: true } | null {
  const prises = tablesPrises(liste, pour, reglages, options.sauf, options.maintenant);
  const f = options.filtre;
  const libre = (t: TablePlan, s: SallePlan) => !t.bloquee && !prises.has(cleNom(t.nom)) && (!f || f.table(t, s)) && (!!options.horsHeures || tableOuverte({ id: t.id, zone: s.zone }, pour, reglages));
  // Sans zone demandée : jamais une zone fermée sur ce service ; le jardin seulement s'il est ouvert
  const zones = options.zone ? [options.zone] : reglages.ordreZones.filter((z) => reglages.enLigne.zones[pour.service][z] !== "fermee" && (z !== "jardin" || jardinDu(pour.jour, pour.service, reglages).ouvert));
  const parZone = zones.map((z) => plan.salles.filter((s) => s.zone === z));
  for (const nom of options.preferees ?? []) {
    if (typeof nom !== "string") continue;
    for (const s of parZone.flat()) {
      const t = s.tables.find((x) => cleNom(x.nom) === cleNom(nom));
      if (t && t.max >= pour.couverts && libre(t, s)) return { tables: [t.nom], zone: s.zone, preferee: true };
    }
  }
  const renouvelees = reglages.regrouperServices ? tablesRenouvelees(liste, pour, reglages, options.sauf, options.maintenant) : new Set<string>();
  return chercher(plan, parZone, libre, f?.groupe, pour.couverts, !!options.voisines, renouvelees);
}
/** Ce que le cahier écrit à côté d'une table proposée parce que le client la préfère */
export const LIBELLE_TABLE_PREFEREE = "table préférée du client";
type Libres = { salle: SallePlan; tables: TablePlan[] }[];
type Choisies = { tables: string[]; zone: ZoneResa };
/** `parZone` : les salles de chaque zone où chercher, dans l'ordre des zones */
function chercher(plan: PlanSalle, parZone: SallePlan[][], libre: (t: TablePlan, s: SallePlan) => boolean, groupeOk: FiltrePlan["groupe"], n: number, voisines: boolean, renouvelees: ReadonlySet<string>): Choisies | null {
  const zones: Libres[] = parZone.map((salles) => salles.map((s) => ({ salle: s, tables: s.tables.filter((t) => libre(t, s)) })));
  const rangs = new Map(plan.ordre.map((k, i) => [k, i]));
  type Candidat = Choisies & { juste: boolean; vides: number; renouvelee: number; rang: number };
  const candidat = (tables: TablePlan[], zone: ZoneResa, juste: boolean, cle: string): Candidat => ({
    tables: tables.map((t) => t.nom), zone, juste, rang: rangs.get(cle) ?? Number.MAX_SAFE_INTEGER,
    // Les places vides d'un groupe sont celles des tables, pas le maxi déclaré ; un groupe où l'on serre n'en laisse aucune
    vides: Math.max(0, tables.reduce((s, t) => s + t.max, 0) - n), renouvelee: tables.every((t) => renouvelees.has(cleNom(t.nom))) ? 0 : 1,
  });
  // Dans chaque zone, les tables seules dans l'ordre du plan, puis les groupes définis : le tri garde cet ordre à égalité
  const candidats = zones.map((libres) => [
    ...libres.flatMap(({ salle, tables }) => tables.filter((t) => t.max >= n).map((t) => candidat([t], salle.zone, n >= t.min, cleNom(t.nom)))),
    ...plan.groupes.flatMap((g) => {
      const l = n < g.min || n > g.max ? undefined : libres.find((x) => x.salle.id === g.salle);
      if (!l || (groupeOk && !groupeOk(g, l.salle))) return [];
      const tables = g.tables.flatMap((nom) => l.tables.find((t) => cleNom(t.nom) === cleNom(nom)) ?? []);
      return tables.length === g.tables.length ? [candidat(tables, l.salle.zone, true, cleGroupe(g.id))] : [];
    }),
  ].sort((a, b) => a.vides - b.vides || a.tables.length - b.tables.length || a.renouvelee - b.renouvelee || a.rang - b.rang));
  for (const juste of [true, false]) for (const l of candidats) {
    const c = l.find((x) => x.juste === juste);
    if (c) return { tables: c.tables, zone: c.zone };
  }
  // Un groupe est défini pour ce nombre de couverts : on ne réunit que par les groupes. Les tailles qu'aucun groupe ne
  // couvre (tant que tous ne sont pas saisis) se réunissent encore par voisinage.
  if (!voisines && plan.groupes.some((g) => n >= g.min && n <= g.max)) return null;
  for (const libres of zones) { const r = reunirVoisines(libres, n); if (r) return r; }
  return null;
}
/**
 * Depuis une table, les voisines à lui ajouter une à une (parmi `tables`, de la même salle) jusqu'à ce que `n` couverts
 * tiennent ; null si elles n'y suffisent pas. Celle qui fait tenir le groupe au plus juste si elle existe, sinon la plus
 * grande : c'est ce qui réunit le moins de tables.
 */
export function voisinesDepuis(depart: TablePlan, tables: readonly TablePlan[], n: number): { groupe: TablePlan[]; places: number; ecart: number } | null {
  const groupe = [depart], reste = tables.filter((t) => t !== depart);
  let places = depart.max, ecart = 0;
  while (places < n && reste.length > 0 && groupe.length < MAX_REUNIES) {
    const dist = (t: TablePlan) => Math.min(...groupe.map((g) => ecartEntre(g, t)));
    const proches = reste.filter((t) => dist(t) <= ECART_VOISINES);
    if (proches.length === 0) break;
    const manque = n - places, suffit = proches.filter((t) => t.max >= manque);
    const suivante = suffit.length > 0 ? suffit.sort((a, b) => a.max - b.max || dist(a) - dist(b))[0] : proches.sort((a, b) => b.max - a.max || dist(a) - dist(b))[0];
    reste.splice(reste.indexOf(suivante), 1);
    ecart += dist(suivante); places += suivante.max; groupe.push(suivante);
  }
  return places < n ? null : { groupe, places, ecart };
}
/** Des tables voisines d'une même salle, réunies pour ce nombre de couverts ; null si aucune réunion n'y suffit */
function reunirVoisines(libres: Libres, n: number): Choisies | null {
  let mieux: { noms: string[]; zone: ZoneResa; cout: number } | null = null;
  for (const [place, { salle, tables }] of libres.entries()) for (const depart of tables) {
    const reunies = voisinesDepuis(depart, tables, n);
    if (!reunies) continue;
    const { groupe, places, ecart } = reunies;
    // Le moins de tables, puis la première salle du plan, puis les plus proches, puis le moins de places vides
    const cout = groupe.length * 10000 + place * 1000 + ecart * 10 + (places - n);
    if (!mieux || cout < mieux.cout) mieux = { noms: groupe.map((t) => t.nom), zone: salle.zone, cout };
  }
  return mieux ? { tables: mieux.noms, zone: mieux.zone } : null;
}

/** Les places qu'offrent ensemble les tables nommées ; null si l'une n'est pas dans le plan */
export function placesDes(noms: string[], plan: Salles): number | null {
  const parNom = new Map(toutesTables(plan).map((t) => [cleNom(t.nom), t.max]));
  let total = 0;
  for (const n of noms) { const p = parNom.get(cleNom(n)); if (p === undefined) return null; total += p; }
  return noms.length > 0 ? total : null;
}
