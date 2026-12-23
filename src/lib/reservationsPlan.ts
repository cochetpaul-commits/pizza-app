import { ZONES, compte, type Reservation, type ServiceResa, type ZoneResa } from "@/lib/reservations";

/**
 * Plan de salle du cahier de réservations (23/12/2026). Les tables d'un établissement, leur zone, leur taille
 * et leur place sur le plan. Rangé avec les réglages (`etablissement_params`, clé « reservations_plan ») ;
 * une réservation désigne sa ou ses tables par leur nom dans `table_label` (« 50 + 60 » pour deux tables réunies).
 */
export type FormeTable = "carre" | "rond";
export type TablePlan = {
  /** Le numéro ou le nom porté par la table, unique dans le plan */
  nom: string;
  zone: ZoneResa;
  min: number;
  max: number;
  forme: FormeTable;
  /** Position du centre sur le plan de sa zone, en pourcentage (0 à 100) */
  x: number;
  y: number;
  /** Proposée à la réservation en ligne (sert au futur module public) */
  enLigne: boolean;
};
export type PlanSalle = { tables: TablePlan[] };

const MAX_TABLES = 150;
const entre = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));

/** Les tables rangées en grille, pour un plan qui n'a pas encore été disposé à la main */
export function disposerEnGrille(tables: Omit<TablePlan, "x" | "y">[]): TablePlan[] {
  const parZone = new Map<ZoneResa, number>();
  return tables.map((t) => {
    const i = parZone.get(t.zone) ?? 0;
    parZone.set(t.zone, i + 1);
    return { ...t, x: 12 + (i % 5) * 19, y: 13 + Math.floor(i / 5) * 23 };
  });
}

const serie = (zone: ZoneResa, min: number, max: number, noms: (number | string)[], horsLigne: (number | string)[] = []): Omit<TablePlan, "x" | "y">[] =>
  noms.map((n) => ({ nom: String(n), zone, min, max, forme: "carre", enLigne: zone !== "jardin" && !horsLigne.includes(n) }));

/**
 * Les 42 tables de Bello Mio, relevées dans l'ancien outil de réservation (noms, tailles, tables hors ligne).
 * Leur place sur le plan n'a pas été relevée : elles partent en grille et se disposent à la main.
 */
export const TABLES_BELLO_MIO: TablePlan[] = disposerEnGrille([
  ...serie("salle", 1, 1, [101, 102], [101, 102]),
  ...serie("salle", 1, 2, [1, 2, 4, 6, 8, 50, 70, 80], [1]),
  ...serie("salle", 3, 4, [3, 7, 10, 30, 40, 60]),
  ...serie("salle", 4, 5, [20]),
  ...serie("pergolas", 1, 2, [110, 120, 130, 140, 170, 180], [110, 170]),
  ...serie("pergolas", 3, 4, [150, 160], [160]),
  ...serie("jardin", 1, 2, [201, 202, 203, 204, 205, 206, 301, 302, 303, 304, 305, 306]),
  ...serie("jardin", 3, 5, [401, 402, 403, 404]),
  ...serie("jardin", 5, 6, [500]),
]);

/** Remet d'aplomb un plan lu en base ou reçu de l'écran : noms uniques, tailles et positions bornées */
export function lirePlan(brut: unknown): PlanSalle {
  const liste = brut && typeof brut === "object" && Array.isArray((brut as { tables?: unknown }).tables) ? (brut as { tables: unknown[] }).tables : [];
  const vus = new Set<string>(), tables: TablePlan[] = [];
  for (const b of liste.slice(0, MAX_TABLES)) {
    if (!b || typeof b !== "object") continue;
    const t = b as Record<string, unknown>;
    const nom = typeof t.nom === "string" ? t.nom.trim().replace(/[+,;/]/g, "").slice(0, 12) : "";
    if (!nom || vus.has(nom.toLowerCase()) || !ZONES.includes(t.zone as ZoneResa)) continue;
    vus.add(nom.toLowerCase());
    const nb = (v: unknown, defaut: number) => (Number.isFinite(Number(v)) && v !== null && v !== "" ? Number(v) : defaut);
    const min = entre(Math.round(nb(t.min, 1)), 1, 50), max = entre(Math.round(nb(t.max, min)), min, 50);
    tables.push({
      nom, zone: t.zone as ZoneResa, min, max, forme: t.forme === "rond" ? "rond" : "carre",
      x: entre(Math.round(nb(t.x, 50) * 10) / 10, 3, 97), y: entre(Math.round(nb(t.y, 50) * 10) / 10, 4, 96), enLigne: t.enLigne !== false,
    });
  }
  return { tables };
}

/** Les noms de table portés par une réservation : « 50 + 60 », « 50, 60 » ou « 50 et 60 » désignent deux tables */
export function tablesDe(label: string | null | undefined): string[] {
  if (!label) return [];
  return label.split(/\s*(?:[+,;/]|\bet\b)\s*/i).map((s) => s.trim()).filter(Boolean);
}
export const ecrireTables = (noms: string[]) => noms.join(" + ");

/**
 * Qui occupe chaque table sur un service : les réservations qui comptent, dans l'ordre de leur heure.
 * Une table peut tourner (12:15 puis 13:30) : elle porte alors plusieurs réservations.
 */
export function occupationTables(liste: Reservation[], jour: string, service: ServiceResa): Map<string, Reservation[]> {
  const m = new Map<string, Reservation[]>();
  const duService = liste.filter((r) => r.jour === jour && r.service === service && compte(r)).sort((a, b) => a.heure.localeCompare(b.heure));
  for (const r of duService) for (const nom of tablesDe(r.table_label)) {
    const cle = nom.toLowerCase();
    m.set(cle, [...(m.get(cle) ?? []), r]);
  }
  return m;
}

/** Celle à montrer sur la table : la première qui n'est pas repartie, sinon la dernière */
export const aMontrer = (resas: Reservation[]): Reservation | null => resas.find((r) => r.statut !== "terminee") ?? resas[resas.length - 1] ?? null;

/** Les réservations du service qui comptent et n'ont pas de table connue du plan */
export function sansTable(liste: Reservation[], jour: string, service: ServiceResa, plan: PlanSalle): Reservation[] {
  const connus = new Set(plan.tables.map((t) => t.nom.toLowerCase()));
  return liste.filter((r) => r.jour === jour && r.service === service && compte(r) && !tablesDe(r.table_label).some((n) => connus.has(n.toLowerCase())));
}
