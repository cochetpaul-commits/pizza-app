import { NextRequest, NextResponse } from "next/server";
import { estHorsAccords } from "@/lib/cave/horsAccords";
import { etabAccessDenied } from "@/lib/getEtablissement";
import { createClient } from "@supabase/supabase-js";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
);

type Row = {
  date_service: string;
  service: string;
  salle: string;
  operateur: string;
  categorie: string;
  sous_categorie: string;
  description: string;
  quantite: number;
  annule: boolean;
  ttc: number;
  ht: number;
  couverts: number;
  num_fiscal: string;
  statut: string;
  ouvert_a: string;
  ferme_a: string;
  type_ligne: string;
  table_num: string;
  remise_totale: number;
};

const SELECT_COLS = "date_service,service,salle,operateur,categorie,sous_categorie,description,quantite,annule,ttc,ht,couverts,num_fiscal,statut,ouvert_a,ferme_a,type_ligne,table_num,remise_totale";

/** Décale une date YYYY-MM-DD de N jours (peut être négatif). */
function shiftDays(date: string, days: number): string {
  const d = new Date(date + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Heure Paris (0-23) d'un timestamp ISO. */
function parisHour(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const s = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", hour: "2-digit", hour12: false }).format(new Date(iso));
  const h = parseInt(s, 10);
  return isNaN(h) ? null : h;
}

/** Fetch paginé de ventes_lignes sur une période — pages en PARALLÈLE
 *  (le chargement séquentiel de 1000 en 1000 faisait ramer la page Ventes). */
async function fetchRange(etabId: string, from: string, to: string): Promise<Row[]> {
  const PAGE = 1000;
  const base = () => supabase
    .from("ventes_lignes")
    .select(SELECT_COLS)
    .eq("etablissement_id", etabId)
    .gte("date_service", from)
    .lte("date_service", to)
    // Ordre strict (03/11/2026) : ouvert_a seul n'est pas unique, des lignes pouvaient être lues deux fois ou sautées d'une page à l'autre
    .order("ouvert_a", { ascending: true })
    .order("id", { ascending: true });

  const { count, error: errCompte } = await supabase
    .from("ventes_lignes")
    .select("id", { count: "exact", head: true })
    .eq("etablissement_id", etabId)
    .gte("date_service", from)
    .lte("date_service", to);
  // 03/11/2026 : un comptage en échec donnait « aucune vente », mis en cache
  if (errCompte) throw new Error(`Comptage des ventes : ${errCompte.message}`);
  const total = count ?? 0;
  if (total === 0) return [];

  // Vécu 08/10 : douze mois = 124 pages lancées d'un coup, le pool de connexions PostgREST sature et
  // toutes les autres requêtes de l'application attendent (504). On garde le parallélisme, par
  // paquets de PARALLELE pages : quelques secondes pour un an, sans bloquer le reste.
  const PARALLELE = 6;
  const nPages = Math.ceil(total / PAGE);
  const rows: Row[] = [];
  for (let debut = 0; debut < nPages; debut += PARALLELE) {
    const paquet = await Promise.all(
      Array.from({ length: Math.min(PARALLELE, nPages - debut) }, (_, k) => {
        const i = debut + k;
        return base().range(i * PAGE, i * PAGE + PAGE - 1);
      }),
    );
    // Une page en erreur ne donne pas un résultat partiel (qui partirait ensuite en cache) : on échoue franchement
    for (const p of paquet) {
      if (p.error) throw new Error(`Lecture des ventes : ${p.error.message}`);
      rows.push(...((p.data ?? []) as Row[]));
    }
  }
  return rows;
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const etabId = searchParams.get("etablissement_id");
  const from = searchParams.get("from"); // YYYY-MM-DD
  const to = searchParams.get("to");     // YYYY-MM-DD

  if (!etabId || !from || !to) {
    return NextResponse.json({ error: "etablissement_id, from, to requis" }, { status: 400 });
  }
  // ?equipe=1 (tableau de l'équipe sur la tablette, 30/10/2026) : toute l'équipe, mais un résumé seulement
  // (CA, couverts, ticket moyen par service, à emporter) ; le reste des statistiques reste aux managers et admins
  const equipe = searchParams.get("equipe") === "1";
  const denied = await etabAccessDenied(req, etabId, equipe ? undefined : ["group_admin", "manager"]);
  if (denied) return denied;


  // Sous-catégories Popina (lues par aggregate via subCatByName), puis les TROIS périodes
  // (courante, A-1, S-1) en parallèle, chacune servie par le cache quand ses lignes n'ont pas bougé
  const fromA1 = (parseInt(from.slice(0, 4)) - 1) + from.slice(4);
  const toA1 = (parseInt(to.slice(0, 4)) - 1) + to.slice(4);
  const fromS1 = shiftDays(from, -7);
  const toS1 = shiftDays(to, -7);
  const { data: popinaProds } = await supabase
    .from("popina_products")
    .select("name, sub_category")
    .eq("active", true)
    .not("sub_category", "is", null);
  subCatByName = new Map();
  for (const p of popinaProds ?? []) {
    if (p.name && p.sub_category) subCatByName.set(p.name.trim().toLowerCase(), p.sub_category);
  }
  // Pages Analyse (`comparer=precedente`) : la période et les N jours d'avant, rien d'autre.
  // Vécu 09/10 : deux appels (période puis précédente) × trois périodes = six agrégations en
  // parallèle, le pool PostgREST saturait et les pages restaient 2 à 3 minutes sur « Chargement ».
  const comparer = searchParams.get("comparer");
  if (comparer === "precedente" || comparer === "an_dernier") {
    const nbJours = Math.round((Date.UTC(+to.slice(0, 4), +to.slice(5, 7) - 1, +to.slice(8, 10)) - Date.UTC(+from.slice(0, 4), +from.slice(5, 7) - 1, +from.slice(8, 10))) / 86_400_000) + 1;
    const dFrom = comparer === "an_dernier" ? fromA1 : shiftDays(from, -nbJours), dTo = comparer === "an_dernier" ? toA1 : shiftDays(to, -nbJours);
    // « an_dernier » : les mêmes dates un an plus tôt (29/10/2026)
    const resume = (s: unknown) => (equipe ? resumeEquipe(s as Record<string, unknown> | null) : s);
    // Chargement par blocs (03/11/2026) : `partie=courante` rend la période seule, tout de suite affichée,
    // puis `partie=precedente` la période comparée (même source que la période courante)
    const partie = searchParams.get("partie");
    if (partie === "precedente") {
      const prec = searchParams.get("source") === "daily_sales" ? await buildFromDailySales(etabId, dFrom, dTo) : await statsPeriode(etabId, dFrom, dTo);
      return NextResponse.json({ prec: resume(prec) });
    }
    const stats = await statsPeriode(etabId, from, to);
    if (stats && partie === "courante") return NextResponse.json({ empty: false, stats: resume(stats), prec: null, source: "lignes" });
    if (stats) {
      const prec = await statsPeriode(etabId, dFrom, dTo);
      return NextResponse.json({ empty: false, stats: resume(stats), prec: resume(prec), prev: null, prevWeek: null });
    }
    // Pas de lignes de caisse (Piccola Mia : journaux Kezia) : les ventes journalières, même comparaison (30/10/2026)
    const daily = await buildFromDailySales(etabId, from, to);
    if (daily && partie === "courante") return NextResponse.json({ empty: false, stats: resume(daily), prec: null, source: "daily_sales" });
    if (daily) {
      const prec = await buildFromDailySales(etabId, dFrom, dTo);
      return NextResponse.json({ empty: false, stats: resume(daily), prec: resume(prec), prev: null, prevWeek: null, source: "daily_sales" });
    }
    return NextResponse.json({ empty: true, stats: null, prec: null, prev: null, prevWeek: null });
  }

  const [stats, prev, prevWeek] = await Promise.all([
    statsPeriode(etabId, from, to),
    statsPeriode(etabId, fromA1, toA1),
    statsPeriode(etabId, fromS1, toS1),
  ]);

  if (!stats) {
    // Fallback: try daily_sales (Kezia / aggregated data)
    const dailyResult = await buildFromDailySales(etabId, from, to);
    if (dailyResult) {
      let dailyPrev = null;
      const fromA1ds = (parseInt(from.slice(0, 4)) - 1) + from.slice(4);
      const toA1ds = (parseInt(to.slice(0, 4)) - 1) + to.slice(4);
      dailyPrev = await buildFromDailySales(etabId, fromA1ds, toA1ds);
      return NextResponse.json({ empty: false, stats: dailyResult, prev: dailyPrev, prevWeek: null, source: "daily_sales" });
    }
    return NextResponse.json({ empty: true, stats: null, prev: null, prevWeek: null });
  }

  return NextResponse.json({ empty: false, stats, prev, prevWeek });
}

type Stats = ReturnType<typeof aggregate>;

/**
 * Indicateurs d'une période. Une empreinte des lignes de vente (nombre, dernier import, produits
 * Popina actifs) est comparée au cache ventes_stats_cache : si rien n'a bougé, le résultat est
 * relu tel quel ; sinon les lignes sont chargées, agrégées, et le résultat remplace le cache.
 * Vécu 08/10 : chaque ouverture de la page rechargeait trois périodes complètes de lignes.
 */
const VERSION_CALCUL = "2026-12-10a"; // 10/12 : SPIRITUEUX rangé avec Digestifs ; avant : 2026-11-22a // 22/11 : sur place / emporté de Kezia ; avant : 2026-11-03a // 03/11 : pagination à ordre strict, plus de résultat partiel en cache

/** Ce que le tableau de l'équipe a le droit de voir : CA, tickets, couverts et ticket moyen par service, à emporter. Rien d'autre. */
function resumeEquipe(s: Record<string, unknown> | null): Record<string, unknown> | null {
  if (!s) return null;
  const services = Array.isArray(s.services) ? (s.services as Record<string, unknown>[]).map((x) => ({
    date: x.date, jour: x.jour, svc: x.svc, ttc: x.ttc, ht: x.ht, cov: x.cov, sp_ttc: x.sp_ttc, sp_ht: x.sp_ht, emp_ttc: x.emp_ttc, emp_ht: x.emp_ht, sp_cov: x.sp_cov, z_ttc: x.z_ttc ?? {}, z_ht: {},
  })) : [];
  return {
    dates: s.dates ?? [], ca_ttc: s.ca_ttc ?? 0, ca_ht: s.ca_ht ?? 0, couverts: s.couverts ?? 0, tickets: s.tickets ?? 0,
    cov_midi: s.cov_midi ?? 0, cov_soir: s.cov_soir ?? 0, cov_sur: s.cov_sur ?? 0, cov_emp: s.cov_emp ?? 0,
    place_sur_ttc: s.place_sur_ttc ?? 0, place_sur_ht: s.place_sur_ht ?? 0, place_emp_ttc: s.place_emp_ttc ?? 0, place_emp_ht: s.place_emp_ht ?? 0,
    services, tm_ttc: [], tm_ht: [], zones_ttc: {}, zones_ht: {}, food_ttc: 0, food_ht: 0, drink_ttc: 0, drink_ht: 0, hourly_ttc: [],
  };
}
async function statsPeriode(etabId: string, from: string, to: string): Promise<Stats | null> {
  const { data: version } = await supabase.rpc("ventes_version", { p_etab: etabId, p_from: from, p_to: to });
  // VERSION_CALCUL : à changer quand l'agrégation change, pour que le cache se recalcule
  const v = typeof version === "string" ? `${version}|${VERSION_CALCUL}` : null;
  if (v) {
    const { data: cache } = await supabase
      .from("ventes_stats_cache")
      .select("version, stats")
      .eq("etablissement_id", etabId).eq("du", from).eq("au", to)
      .maybeSingle();
    if (cache && cache.version === v && cache.stats) return cache.stats as Stats;
  }
  const rows = await fetchRange(etabId, from, to);
  if (rows.length === 0) return null;
  const stats = aggregate(rows);
  if (v) {
    await supabase.from("ventes_stats_cache").upsert({
      etablissement_id: etabId, du: from, au: to, version: v, stats, calcule_le: new Date().toISOString(),
    });
  }
  return stats;
}

/** Get couverts for a unique order (dedup by num_fiscal+date).
 *  Falls back to ticket count if all couverts are 0 (products format). */
function getCouverts(rows: Row[]): number {
  const seen = new Map<string, number>();
  for (const r of rows) {
    const key = `${r.date_service}:${r.num_fiscal}`;
    if (!seen.has(key)) {
      seen.set(key, Number(r.couverts) || 0);
    }
  }
  let total = 0;
  for (const v of seen.values()) total += v;
  // Fallback: if all couverts are 0, use ticket count as estimate
  if (total === 0 && seen.size > 0) return seen.size;
  return total;
}

function getCouvertsByKey(rows: Row[], keyFn: (r: Row) => string): Record<string, number> {
  const orderCov = new Map<string, { key: string; cov: number }>();
  for (const r of rows) {
    const orderKey = `${r.date_service}:${r.num_fiscal}`;
    if (!orderCov.has(orderKey)) {
      orderCov.set(orderKey, { key: keyFn(r), cov: Number(r.couverts) || 0 });
    }
  }
  const result: Record<string, number> = {};
  let allZero = true;
  for (const v of orderCov.values()) {
    result[v.key] = (result[v.key] || 0) + v.cov;
    if (v.cov > 0) allZero = false;
  }
  // Fallback: if all couverts are 0, count tickets per key
  if (allZero && orderCov.size > 0) {
    const ticketCount: Record<string, number> = {};
    for (const v of orderCov.values()) {
      ticketCount[v.key] = (ticketCount[v.key] || 0) + 1;
    }
    return ticketCount;
  }
  return result;
}

/** Normalize category names: PIZZE→Pizze, CUCINA→Cuisine, etc. */
const CAT_MAP: Record<string, string> = {
  PIZZE: "Pizze", CUCINA: "Cuisine", DOLCI: "Dolci", VINI: "Vins",
  ALCOOL: "Alcool", ANTIPASTI: "Antipasti", BEVANDE: "Boissons",
  "BEVANDE CALDE": "Boissons chaudes", DIGESTIVI: "Digestifs",
  // Ancien nom de la catégorie Popina (jusqu'en février 2026), mêmes sous-catégories que DIGESTIVI : un seul historique
  SPIRITUEUX: "Digestifs",
  MESSAGES: "__skip__",
};

// Sub-category overrides: resolve Popina sub_category → display name
const SUB_CAT_MAP: Record<string, string> = {
  // CUCINA
  ANTIPASTI: "Antipasti", PIATTI: "Cuisine", BAMBINI: "Bambini", SIDES: "Sides",
  // ALCOOL
  Aperitivi: "Aperitifs", Birre: "Bieres", Cocktail: "Cocktails", Spritz: "Spritz",
  // BEVANDE
  Mocktails: "Mocktails", Softs: "Softs", "Succi Di Frutta": "Jus de fruits",
  // BEVANDE CALDE
  CAFFE: "Cafe", DECA: "Deca", THE: "The",
  // DIGESTIVI
  AMARETTI: "Amaretti", AMARI: "Amari", BRANDY: "Brandy", "CREMA ALPINA": "Crema Alpina",
  GIN: "Gin", GRAPPA: "Grappa", LIMONCELLI: "Limoncelli", LIQUORI: "Liqueurs",
  MARSALA: "Marsala", RHUM: "Rhum", TEQUILA: "Tequila", WHISKY: "Whisky",
  // VINI
  Bianchi: "Vins blancs", Bollicini: "Bollicine", "Carafe 50cl": "Carafes",
  Rosati: "Vins roses", Rosso: "Vins rouges", Stellati: "Stellati", "Verres de vino": "Verres de vin",
  // DOLCI / PIZZE (pas de split)
  Dolci: "Dolci", Pizze: "Pizze",
};

const FOOD_CATS = new Set(["Pizze", "Antipasti", "Cuisine", "Dolci", "Bambini", "Sides"]);
/** Les plats qui comptent pour « plats qui dorment » : pas les enfants ni les accompagnements */
const PLATS_CATS = new Set(["Pizze", "Antipasti", "Cuisine", "Dolci"]);
const DRINK_CATS = new Set([
  "Vins", "Alcool", "Boissons", "Boissons chaudes", "Digestifs",
  "Aperitifs", "Bieres", "Cocktails", "Spritz", "Mocktails", "Softs", "Jus de fruits",
  "Cafe", "Deca", "The",
  "Amaretti", "Amari", "Brandy", "Crema Alpina", "Gin", "Grappa", "Limoncelli", "Liqueurs", "Marsala", "Rhum", "Tequila", "Whisky",
  "Vins blancs", "Bollicine", "Carafes", "Vins roses", "Vins rouges", "Stellati", "Verres de vin",
]);
// Sub-cat lookup filled at runtime from popina_products
let subCatByName: Map<string, string> | null = null;

function normCat(cat: string | null, productName?: string): string {
  if (!cat) return "Autre";
  const base = CAT_MAP[cat.toUpperCase()] ?? CAT_MAP[cat] ?? cat;
  if (base === "__skip__") return "__skip__";
  // Resolve sub-category via popina product name
  if (productName && subCatByName) {
    const key = productName.trim().toLowerCase();
    const subCat = subCatByName.get(key);
    if (subCat && SUB_CAT_MAP[subCat]) return SUB_CAT_MAP[subCat];
  }
  return base;
}

function aggregate(rows: Row[]) {
  // IMPORTANT: only use "Produit" lines — ignore "Paiement", "Total" and "MESSAGES"
  const isMessage = (r: Row) => (r.categorie ?? "").toUpperCase() === "MESSAGES";
  const productRows = rows.filter(r => r.type_ligne === "Produit" && !isMessage(r));
  const validRows = productRows.filter(r => !r.annule && Number(r.ttc) > 0);
  // For couverts/tickets, use all product rows (even annulés) to count orders
  const allRows = productRows;

  // Unique dates
  const dates = [...new Set(validRows.map(r => r.date_service))].sort();
  const dayNames = dates.map(d => {
    const dt = new Date(d + "T12:00:00");
    return dt.toLocaleDateString("fr-FR", { weekday: "long" });
  });

  // CA totals
  const ca_ttc = validRows.reduce((s, r) => s + Number(r.ttc), 0);
  const ca_ht = validRows.reduce((s, r) => s + Number(r.ht), 0);

  // Total couverts (dedup by order)
  const totalCouverts = getCouverts(allRows);

  // Nb tickets (unique orders)
  const tickets = new Set(allRows.map(r => `${r.date_service}:${r.num_fiscal}`));
  const totalTickets = tickets.size;

  // Annulations
  const annules = allRows.filter(r => r.annule);
  const ann_pct = allRows.length > 0 ? (annules.length / allRows.length * 100) : 0;

  // CA par jour
  const day_ttc = dates.map(d => validRows.filter(r => r.date_service === d).reduce((s, r) => s + Number(r.ttc), 0));
  const day_ht = dates.map(d => validRows.filter(r => r.date_service === d).reduce((s, r) => s + Number(r.ht), 0));

  // Couverts par jour (dedup by order per day)
  const covByDay = getCouvertsByKey(allRows, r => r.date_service);
  const day_cov = dates.map(d => covByDay[d] || 0);
  const tm_ttc = dates.map((_, i) => day_cov[i] > 0 ? day_ttc[i] / day_cov[i] : 0);
  const tm_ht = dates.map((_, i) => day_cov[i] > 0 ? day_ht[i] / day_cov[i] : 0);

  // Remises totales (dédup par num_fiscal — la remise est portée par la 1ʳᵉ ligne)
  const remisesSeen = new Map<string, { montant: number; date: string; operateur: string }>();
  for (const r of productRows) {
    const key = `${r.date_service}:${r.num_fiscal}`;
    const rem = Number(r.remise_totale) || 0;
    if (rem > 0 && !remisesSeen.has(key)) {
      remisesSeen.set(key, { montant: rem, date: r.date_service, operateur: (r as Record<string, unknown>).operateur as string ?? "" });
    }
  }
  const remises_ttc = Array.from(remisesSeen.values()).reduce((s, v) => s + v.montant, 0);

  // Détail remises par opérateur
  const remisesByOp = new Map<string, { count: number; total: number }>();
  for (const r of remisesSeen.values()) {
    const op = r.operateur || "Inconnu";
    const prev = remisesByOp.get(op) ?? { count: 0, total: 0 };
    prev.count++;
    prev.total += r.montant;
    remisesByOp.set(op, prev);
  }
  const remises_detail = [...remisesByOp.entries()]
    .map(([operateur, v]) => ({ operateur, count: v.count, total: Math.round(v.total * 100) / 100 }))
    .sort((a, b) => b.total - a.total);

  // Produits offerts (ttc = 0, type Produit, non annulé, hors messages/commandes internes)
  const offertsMap = new Map<string, { qty: number; operateurs: Set<string> }>();
  for (const r of productRows) {
    if (Number(r.ttc) !== 0) continue;
    const name = r.description?.trim();
    if (!name || name === "FINITO" || name.startsWith("Ne pas") || name.startsWith("Seau") || name.startsWith("Verre gla")) continue;
    const prev = offertsMap.get(name) ?? { qty: 0, operateurs: new Set<string>() };
    prev.qty += Number(r.quantite) || 1;
    if ((r as Record<string, unknown>).operateur) prev.operateurs.add(String((r as Record<string, unknown>).operateur));
    offertsMap.set(name, prev);
  }
  const produits_offerts = [...offertsMap.entries()]
    .map(([name, v]) => ({ name, qty: v.qty, operateurs: [...v.operateurs] }))
    .sort((a, b) => b.qty - a.qty);

  // Répartition horaire (CA TTC par heure Paris, basée sur ouvert_a)
  const hourly_ttc: number[] = Array.from({ length: 24 }, () => 0);
  for (const r of validRows) {
    const h = parisHour(r.ouvert_a);
    if (h !== null) hourly_ttc[h] += Number(r.ttc) || 0;
  }

  // Zones par jour (TTC + HT)
  const zoneNames = ["Salle", "Pergolas", "Terrasse", "Jardin", "Salon", "\u00C0 emporter"];
  const isEmp = (r: Row) => r.salle?.toLowerCase().includes("emporter");
  const isSalle = (r: Row) => r.salle === "Salle" || r.salle === "Salle pizza";
  const zoneMatch = (z: string) => z === "\u00C0 emporter" ? isEmp : z === "Salle" ? isSalle : (r: Row) => r.salle === z;

  const zones_ttc: Record<string, number[]> = {};
  const zones_ht: Record<string, number[]> = {};
  for (const z of zoneNames) {
    const matcher = zoneMatch(z);
    zones_ttc[z] = dates.map(d => validRows.filter(r => r.date_service === d && matcher(r)).reduce((s, r) => s + Number(r.ttc), 0));
    zones_ht[z] = dates.map(d => validRows.filter(r => r.date_service === d && matcher(r)).reduce((s, r) => s + Number(r.ht), 0));
  }

  // Sur place vs emporter (TTC + HT)
  const empRows = validRows.filter(isEmp);
  const spRows = validRows.filter(r => !isEmp(r));
  const place_emp_ttc = empRows.reduce((s, r) => s + Number(r.ttc), 0);
  const place_sur_ttc = spRows.reduce((s, r) => s + Number(r.ttc), 0);
  const place_emp_ht = empRows.reduce((s, r) => s + Number(r.ht), 0);
  const place_sur_ht = spRows.reduce((s, r) => s + Number(r.ht), 0);
  const cov_emp = getCouverts(empRows.length > 0 ? allRows.filter(isEmp) : []);
  const cov_sur = getCouverts(spRows.length > 0 ? allRows.filter(r => !isEmp(r)) : []);

  // Services (par jour + midi/soir) — with couverts
  const services: {
    date: string; emp_tickets: number;
    jour: string; svc: string; ttc: number; ht: number; cov: number; tm_ttc: number; tm_ht: number;
    sp_ttc: number; sp_ht: number; emp_ttc: number; emp_ht: number;
    sp_cov: number; tm_sp_ttc: number; tm_sp_ht: number;
    z_ttc: Record<string, number>; z_ht: Record<string, number>;
  }[] = [];

  for (const d of dates) {
    const jourName = new Date(d + "T12:00:00").toLocaleDateString("fr-FR", { weekday: "long" });
    const jourCap = jourName.charAt(0).toUpperCase() + jourName.slice(1);
    for (const svc of ["midi", "soir"]) {
      const svcRows = validRows.filter(r => r.date_service === d && r.service === svc);
      if (svcRows.length === 0) continue;
      const svcAllRows = allRows.filter(r => r.date_service === d && r.service === svc);
      const cov = getCouverts(svcAllRows);
      const ttc = svcRows.reduce((s, r) => s + Number(r.ttc), 0);
      const ht = svcRows.reduce((s, r) => s + Number(r.ht), 0);
      const spSvc = svcRows.filter(r => !isEmp(r));
      const empSvc = svcRows.filter(r => isEmp(r));
      const spCov = getCouverts(svcAllRows.filter(r => !isEmp(r)));
      const spTTC = spSvc.reduce((s, r) => s + Number(r.ttc), 0);
      const spHT = spSvc.reduce((s, r) => s + Number(r.ht), 0);
      const empTTC = empSvc.reduce((s, r) => s + Number(r.ttc), 0);
      const empHT = empSvc.reduce((s, r) => s + Number(r.ht), 0);

      const z_ttc: Record<string, number> = {};
      const z_ht: Record<string, number> = {};
      for (const zn of zoneNames) {
        const m = zoneMatch(zn);
        const key = zn === "\u00C0 emporter" ? "emp" : zn;
        z_ttc[key] = svcRows.filter(m).reduce((s, r) => s + Number(r.ttc), 0);
        z_ht[key] = svcRows.filter(m).reduce((s, r) => s + Number(r.ht), 0);
      }

      // Commandes à emporter distinctes (tickets) sur ce service
      const empTickets = new Set(empSvc.map(r => r.num_fiscal).filter(Boolean)).size;
      services.push({
        date: d, emp_tickets: empTickets,
        jour: jourCap, svc, ttc, ht, cov,
        tm_ttc: cov > 0 ? ttc / cov : 0,
        tm_ht: cov > 0 ? ht / cov : 0,
        sp_ttc: spTTC, sp_ht: spHT, emp_ttc: empTTC, emp_ht: empHT,
        sp_cov: spCov,
        tm_sp_ttc: spCov > 0 ? spTTC / spCov : 0,
        tm_sp_ht: spCov > 0 ? spHT / spCov : 0,
        z_ttc, z_ht,
      });
    }
  }

  // Mix catégories (TTC + HT)
  const catMap: Record<string, { ttc: number; ht: number }> = {};
  for (const r of validRows) {
    const cat = normCat(r.categorie, r.description);
    if (!catMap[cat]) catMap[cat] = { ttc: 0, ht: 0 };
    catMap[cat].ttc += Number(r.ttc);
    catMap[cat].ht += Number(r.ht);
  }
  const mixEntries = Object.entries(catMap)
    .filter(([k, v]) => v.ttc > 0 && k !== "Messages" && k !== "Autre" && k !== "__skip__")
    .sort((a, b) => b[1].ttc - a[1].ttc);
  const mix_labels = mixEntries.map(([k]) => k);
  const mix_ttc = mixEntries.map(([, v]) => Math.round(v.ttc));
  const mix_ht = mixEntries.map(([, v]) => Math.round(v.ht));

  // Top 10 produits (TTC + HT)
  const prodMap: Record<string, { ca_ttc: number; ca_ht: number; qty: number }> = {};
  for (const r of validRows) {
    if (!r.description) continue;
    const nc = normCat(r.categorie, r.description);
    if (nc === "Messages" || nc === "Autre" || nc === "__skip__") continue;
    const key = r.description;
    if (!prodMap[key]) prodMap[key] = { ca_ttc: 0, ca_ht: 0, qty: 0 };
    prodMap[key].ca_ttc += Number(r.ttc);
    prodMap[key].ca_ht += Number(r.ht);
    prodMap[key].qty += Number(r.quantite);
  }
  const top10 = Object.entries(prodMap).sort((a, b) => b[1].ca_ttc - a[1].ca_ttc).slice(0, 10);
  const top10_names = top10.map(([k]) => k);
  const top10_ca_ttc = top10.map(([, v]) => Math.round(v.ca_ttc));
  const top10_ca_ht = top10.map(([, v]) => Math.round(v.ca_ht));
  const top10_qty = top10.map(([, v]) => v.qty);

  // Produits par catégorie (TTC + HT)
  const catProds: Record<string, { n: string; qty: number; ca_ttc: number; ca_ht: number }[]> = {};
  for (const r of validRows) {
    if (!r.description) continue;
    const cat = normCat(r.categorie, r.description);
    if (cat === "Messages" || cat === "Autre" || cat === "__skip__") continue;
    if (!catProds[cat]) catProds[cat] = [];
    const existing = catProds[cat].find(p => p.n === r.description);
    if (existing) {
      existing.ca_ttc += Number(r.ttc);
      existing.ca_ht += Number(r.ht);
      existing.qty += Number(r.quantite);
    } else {
      catProds[cat].push({ n: r.description, qty: Number(r.quantite), ca_ttc: Number(r.ttc), ca_ht: Number(r.ht) });
    }
  }
  for (const cat of Object.keys(catProds)) {
    catProds[cat].sort((a, b) => b.qty - a.qty);
    catProds[cat] = catProds[cat].map(p => ({ ...p, ca_ttc: Math.round(p.ca_ttc), ca_ht: Math.round(p.ca_ht) }));
  }

  // Produits par catégorie — sur place vs emporter
  function buildCatProdsForRows(rows: Row[]) {
    const cp: Record<string, { n: string; qty: number; ca_ttc: number; ca_ht: number }[]> = {};
    for (const r of rows) {
      if (!r.description) continue;
      const cat = normCat(r.categorie, r.description);
      if (cat === "Messages" || cat === "Autre" || cat === "__skip__") continue;
      if (!cp[cat]) cp[cat] = [];
      const existing = cp[cat].find(p => p.n === r.description);
      if (existing) {
        existing.ca_ttc += Number(r.ttc);
        existing.ca_ht += Number(r.ht);
        existing.qty += Number(r.quantite);
      } else {
        cp[cat].push({ n: r.description, qty: Number(r.quantite), ca_ttc: Number(r.ttc), ca_ht: Number(r.ht) });
      }
    }
    for (const cat of Object.keys(cp)) {
      cp[cat].sort((a, b) => b.ca_ttc - a.ca_ttc);
      cp[cat] = cp[cat].map(p => ({ ...p, ca_ttc: Math.round(p.ca_ttc), ca_ht: Math.round(p.ca_ht) }));
    }
    return cp;
  }
  const cat_products_sur = buildCatProdsForRows(spRows);
  const cat_products_emp = buildCatProdsForRows(empRows);

  // Produits par zone (Salle, Pergolas, etc.)
  const cat_products_zones: Record<string, Record<string, { n: string; qty: number; ca_ttc: number; ca_ht: number }[]>> = {};
  for (const z of zoneNames) {
    const matcher = zoneMatch(z);
    const zoneRows = validRows.filter(matcher);
    if (zoneRows.length > 0) {
      cat_products_zones[z] = buildCatProdsForRows(zoneRows);
    }
  }

  // Top 3 par catégorie
  const top3_cats = mixEntries.slice(0, 8).map(([cat]) => {
    const prods = catProds[cat] || [];
    const totalQty = prods.reduce((s, p) => s + p.qty, 0);
    const totalCA_ttc = prods.reduce((s, p) => s + p.ca_ttc, 0);
    const totalCA_ht = prods.reduce((s, p) => s + p.ca_ht, 0);
    const top3 = prods.slice(0, 3).map(p => ({
      n: p.n,
      qty: p.qty,
      ca_ttc: `${p.ca_ttc.toLocaleString("fr-FR")}\u20AC`,
      ca_ht: `${p.ca_ht.toLocaleString("fr-FR")}\u20AC`,
    }));
    const flop = prods.length > 3 ? prods[prods.length - 1] : null;
    return {
      cat,
      total_qty: totalQty,
      total_ca_ttc: Math.round(totalCA_ttc),
      total_ca_ht: Math.round(totalCA_ht),
      rows: top3,
      flop: flop ? {
        n: flop.n,
        ca_ttc: `${flop.ca_ttc.toLocaleString("fr-FR")}\u20AC`,
        ca_ht: `${flop.ca_ht.toLocaleString("fr-FR")}\u20AC`,
        qty: flop.qty,
      } : null,
    };
  });

  // Serveurs (TTC + HT + couverts + tickets)
  const servMap: Record<string, { ttc: number; ht: number; orders: Set<string> }> = {};
  for (const r of validRows) {
    const op = r.operateur?.trim();
    if (!op) continue;
    if (!servMap[op]) servMap[op] = { ttc: 0, ht: 0, orders: new Set() };
    servMap[op].ttc += Number(r.ttc);
    servMap[op].ht += Number(r.ht);
    servMap[op].orders.add(`${r.date_service}:${r.num_fiscal}`);
  }
  const servEntries = Object.entries(servMap).sort((a, b) => b[1].ttc - a[1].ttc);
  const serveurs = servEntries.map(([k]) => k);
  const serv_ca_ttc = servEntries.map(([, v]) => Math.round(v.ttc));
  const serv_ca_ht = servEntries.map(([, v]) => Math.round(v.ht));
  const serv_tickets = servEntries.map(([, v]) => v.orders.size);
  // Couverts per server
  const serv_cov = servEntries.map(([name]) => {
    const serverOrders = new Map<string, number>();
    for (const r of allRows) {
      if (r.operateur?.trim() !== name) continue;
      const key = `${r.date_service}:${r.num_fiscal}`;
      if (!serverOrders.has(key)) serverOrders.set(key, Number(r.couverts) || 0);
    }
    let total = 0;
    let allZ = true;
    for (const v of serverOrders.values()) { total += v; if (v > 0) allZ = false; }
    return allZ ? serverOrders.size : total;
  });

  // Ratios upsell (based on unique tables/tickets + couverts)
  const orderKey = (r: Row) => `${r.date_service}:${r.num_fiscal}`;

  // Build order-level data: couverts per order, categories ordered, service
  const orderData = new Map<string, { cov: number; cats: Set<string>; ca_ttc: number; ca_ht: number; svc: string; op: string }>();
  for (const r of allRows) {
    const key = orderKey(r);
    if (!orderData.has(key)) {
      orderData.set(key, { cov: Number(r.couverts) || 0, cats: new Set(), ca_ttc: 0, ca_ht: 0, svc: r.service || "", op: r.operateur?.trim() || "" });
    }
    const od = orderData.get(key)!;
    const nc = normCat(r.categorie, r.description);
    if (nc !== "Messages" && nc !== "Autre" && nc !== "__skip__" && !r.annule) {
      od.cats.add(nc);
      od.ca_ttc += Number(r.ttc);
      od.ca_ht += Number(r.ht);
    }
  }

  // If couverts are all 0 (products format), estimate 1 per order
  let allCovZero = true;
  for (const od of orderData.values()) { if (od.cov > 0) { allCovZero = false; break; } }
  if (allCovZero) { for (const od of orderData.values()) od.cov = 1; }

  // Count tables & couverts for each upsell category
  function upsellStats(catFilter: (cats: Set<string>) => boolean) {
    let tables = 0, coverts = 0, ca_ttc_total = 0, ca_ht_total = 0;
    for (const od of orderData.values()) {
      if (catFilter(od.cats)) {
        tables++;
        coverts += od.cov;
      }
    }
    // CA for the category
    for (const r of validRows) {
      const nc = normCat(r.categorie, r.description);
      if (catFilter(new Set([nc]))) {
        ca_ttc_total += Number(r.ttc);
        ca_ht_total += Number(r.ht);
      }
    }
    return { tables, coverts, ca_ttc: Math.round(ca_ttc_total), ca_ht: Math.round(ca_ht_total) };
  }

  // Helper: check if any cat in set matches any of the given names
  const hasAny = (cats: Set<string>, ...names: string[]) => names.some(n => cats.has(n));

  const VIN_CATS = ["Vins", "Vins blancs", "Vins rouges", "Vins roses", "Bollicine", "Carafes", "Stellati", "Verres de vin"];
  const ALCOOL_CATS = ["Alcool", "Aperitifs", "Bieres", "Cocktails", "Spritz"];
  const BOISSON_CATS = ["Boissons", "Mocktails", "Softs", "Jus de fruits"];
  const CAFE_CATS = ["Boissons chaudes", "Cafe", "Deca", "The"];
  const DIGESTIF_CATS = ["Digestifs", "Amaretti", "Amari", "Brandy", "Crema Alpina", "Gin", "Grappa", "Limoncelli", "Liqueurs", "Marsala", "Rhum", "Tequila", "Whisky"];
  const PLAT_CATS = ["Plats", "Cuisine", "Sides"];

  const anti = upsellStats(cats => hasAny(cats, "Antipasti"));
  const dolci = upsellStats(cats => hasAny(cats, "Dolci"));
  const pizze = upsellStats(cats => hasAny(cats, "Pizze"));
  const plats = upsellStats(cats => hasAny(cats, ...PLAT_CATS));
  const vin = upsellStats(cats => hasAny(cats, ...VIN_CATS));
  const alcool = upsellStats(cats => hasAny(cats, ...ALCOOL_CATS));
  const boissons = upsellStats(cats => hasAny(cats, ...BOISSON_CATS, ...ALCOOL_CATS, ...VIN_CATS));
  const digestif = upsellStats(cats => hasAny(cats, ...DIGESTIF_CATS));
  const cafe = upsellStats(cats => hasAny(cats, ...CAFE_CATS));

  // Avg couverts per table
  const totalOrderCov = Array.from(orderData.values()).reduce((s, od) => s + od.cov, 0);
  const avgCovPerTable = totalTickets > 0 ? Math.round(totalOrderCov / totalTickets * 10) / 10 : 0;

  // Upsell ratios by service (midi/soir)
  function upsellStatsBySvc(catFilter: (cats: Set<string>) => boolean, svcFilter: string) {
    let tables = 0, coverts = 0;
    let totalSvc = 0;
    for (const od of orderData.values()) {
      if (od.svc !== svcFilter) continue;
      totalSvc++;
      if (catFilter(od.cats)) { tables++; coverts += od.cov; }
    }
    return { tables, coverts, total: totalSvc };
  }
  const ratiosBySvc: Record<string, Record<string, { tables: number; total: number }>> = {};
  for (const svc of ["midi", "soir"]) {
    ratiosBySvc[svc] = {
      anti: upsellStatsBySvc(cats => hasAny(cats, "Antipasti"), svc),
      dolci: upsellStatsBySvc(cats => hasAny(cats, "Dolci"), svc),
      pizze: upsellStatsBySvc(cats => hasAny(cats, "Pizze"), svc),
      plats: upsellStatsBySvc(cats => hasAny(cats, ...PLAT_CATS), svc),
      vin: upsellStatsBySvc(cats => hasAny(cats, ...VIN_CATS), svc),
      alcool: upsellStatsBySvc(cats => hasAny(cats, ...ALCOOL_CATS), svc),
      boissons: upsellStatsBySvc(cats => hasAny(cats, ...BOISSON_CATS, ...ALCOOL_CATS, ...VIN_CATS), svc),
      cafe: upsellStatsBySvc(cats => hasAny(cats, ...CAFE_CATS), svc),
      digestif: upsellStatsBySvc(cats => hasAny(cats, ...DIGESTIF_CATS), svc),
    };
  }

  // Couverts by service (for remplissage)
  const covMidi = Array.from(orderData.values()).filter(od => od.svc === "midi").reduce((s, od) => s + od.cov, 0);
  const covSoir = Array.from(orderData.values()).filter(od => od.svc === "soir").reduce((s, od) => s + od.cov, 0);
  const ticketsMidi = Array.from(orderData.values()).filter(od => od.svc === "midi").length;
  const ticketsSoir = Array.from(orderData.values()).filter(od => od.svc === "soir").length;

  // Avg time per table (from ouvert_a to ferme_a)
  // We'd need ferme_a but aggregate doesn't have it — skip for now

  // Duration & rotation per table
  type OrderDur = { salle: string; table: string; service: string; date: string; cov: number; dur: number; ca_ttc: number };
  const orderDurs: OrderDur[] = [];
  for (const [key, od] of orderData.entries()) {
    // Find ouvert_a and ferme_a from first row of this order
    const orderRows = allRows.filter(r => `${r.date_service}:${r.num_fiscal}` === key);
    if (orderRows.length === 0) continue;
    const first = orderRows[0];
    if (!first.ouvert_a || !first.ferme_a) continue;
    const open = new Date(first.ouvert_a).getTime();
    const close = new Date(first.ferme_a).getTime();
    if (isNaN(open) || isNaN(close) || close <= open) continue;
    const durMin = Math.round((close - open) / 60000);
    if (durMin < 5 || durMin > 600) continue; // filter aberrations
    orderDurs.push({
      salle: first.salle || "",
      table: first.table_num || "",
      service: first.service || "",
      date: first.date_service,
      cov: od.cov,
      dur: durMin,
      ca_ttc: od.ca_ttc,
    });
  }

  // Global averages
  const avgDurMin = orderDurs.length > 0 ? Math.round(orderDurs.reduce((s, o) => s + o.dur, 0) / orderDurs.length) : 0;

  // Duration by zone (exclude "A emporter" — no table rotation there)
  const durByZone: Record<string, { count: number; totalDur: number; totalCov: number }> = {};
  for (const o of orderDurs) {
    if (o.salle.toLowerCase().includes("emporter")) continue;
    const z = o.salle;
    if (!durByZone[z]) durByZone[z] = { count: 0, totalDur: 0, totalCov: 0 };
    durByZone[z].count++;
    durByZone[z].totalDur += o.dur;
    durByZone[z].totalCov += o.cov;
  }
  const zoneDurations = Object.entries(durByZone).map(([zone, d]) => ({
    zone,
    avgDur: d.count > 0 ? Math.round(d.totalDur / d.count) : 0,
    tables: d.count,
    couverts: d.totalCov,
  }));

  // Par zone et par service (31/10/2026) : durée moyenne, tables, couverts et rotation midi / soir
  const durByZoneSvc: Record<string, { zone: string; svc: string; count: number; totalDur: number; totalCov: number; slots: Record<string, number> }> = {};
  for (const o of orderDurs) {
    if (o.salle.toLowerCase().includes("emporter") || (o.service !== "midi" && o.service !== "soir")) continue;
    const k = `${o.salle}|${o.service}`;
    if (!durByZoneSvc[k]) durByZoneSvc[k] = { zone: o.salle, svc: o.service, count: 0, totalDur: 0, totalCov: 0, slots: {} };
    const z = durByZoneSvc[k];
    z.count++; z.totalDur += o.dur; z.totalCov += o.cov;
    if (o.table) { const slot = `${o.date}:${o.table}`; z.slots[slot] = (z.slots[slot] ?? 0) + 1; }
  }
  const byZoneSvc = Object.values(durByZoneSvc).map((z) => {
    const rots = Object.values(z.slots);
    return {
      zone: z.zone, svc: z.svc,
      avgDur: z.count > 0 ? Math.round(z.totalDur / z.count) : 0,
      tables: z.count, couverts: z.totalCov,
      rotation: rots.length > 0 ? Math.round(rots.reduce((a, b) => a + b, 0) / rots.length * 100) / 100 : 0,
    };
  });

  // Duration by service
  const durBySvc: Record<string, { count: number; totalDur: number }> = {};
  for (const o of orderDurs) {
    if (!durBySvc[o.service]) durBySvc[o.service] = { count: 0, totalDur: 0 };
    durBySvc[o.service].count++;
    durBySvc[o.service].totalDur += o.dur;
  }
  const svcDurations = Object.entries(durBySvc).map(([svc, d]) => ({
    svc,
    avgDur: d.count > 0 ? Math.round(d.totalDur / d.count) : 0,
    tables: d.count,
  }));

  // Rotation: count unique orders per physical table per service per day
  const tableSlots: Record<string, Set<string>> = {}; // key = date:service:salle:table → set of order keys
  for (const o of orderDurs) {
    if (!o.table || o.salle.toLowerCase().includes("emporter")) continue;
    const slotKey = `${o.date}:${o.service}:${o.salle}:${o.table}`;
    if (!tableSlots[slotKey]) tableSlots[slotKey] = new Set();
    tableSlots[slotKey].add(`${o.date}:${o.table}:${o.dur}`);
  }
  const rotations = Object.values(tableSlots).map(s => s.size);
  const avgRotation = rotations.length > 0 ? Math.round(rotations.reduce((a, b) => a + b, 0) / rotations.length * 10) / 10 : 0;

  // Rotation by zone
  const rotByZone: Record<string, number[]> = {};
  for (const [slotKey, orders] of Object.entries(tableSlots)) {
    const parts = slotKey.split(":");
    const zone = parts[2]; // salle name
    if (!rotByZone[zone]) rotByZone[zone] = [];
    rotByZone[zone].push(orders.size);
  }
  const zoneRotations = Object.entries(rotByZone).map(([zone, rots]) => ({
    zone,
    avgRotation: rots.length > 0 ? Math.round(rots.reduce((a, b) => a + b, 0) / rots.length * 10) / 10 : 0,
    maxRotation: rots.length > 0 ? Math.max(...rots) : 0,
  }));

  // Paiements — aggregate type_ligne='Paiement' lines
  const payRows = rows.filter(r => r.type_ligne === "Paiement" && Number(r.ttc) > 0);
  const payMap: Record<string, number> = {};
  for (const r of payRows) {
    const label = (r.description || "Autre").trim();
    payMap[label] = (payMap[label] || 0) + Number(r.ttc);
  }
  const payTotal = Object.values(payMap).reduce((a, b) => a + b, 0);
  const pay = Object.entries(payMap)
    .sort((a, b) => b[1] - a[1])
    .map(([label, val]) => ({
      l: `${label} · ${payTotal > 0 ? Math.round(val / payTotal * 100) : 0}%`,
      v: Math.round(val),
      pct: payTotal > 0 ? Math.round(val / payTotal * 100) : 0,
    }));

  // Split Food vs Boissons
  let food_ttc = 0, food_ht = 0, drink_ttc = 0, drink_ht = 0;
  for (const r of validRows) {
    const cat = normCat(r.categorie, r.description);
    if (FOOD_CATS.has(cat)) { food_ttc += Number(r.ttc); food_ht += Number(r.ht); }
    else if (DRINK_CATS.has(cat)) { drink_ttc += Number(r.ttc); drink_ht += Number(r.ht); }
  }

  // Bottom 5 — plats qui dorment : les vrais plats de la carte (antipasti, cuisine, dolci, pizze), sans les
  // assiettes et pâtes des enfants, les contorni, les glaces, la pizza bianca ni les menus (30/10/2026)
  const bottom5 = Object.entries(prodMap)
    .filter(([, v]) => v.qty >= 1)
    .filter(([name]) => !estHorsAccords(name) && !/pizza\s+bianca|focaccia|^menu\b/i.test(name))
    .filter(([name]) => {
      const row = validRows.find(r => r.description === name);
      return row ? PLATS_CATS.has(normCat(row.categorie, row.description)) : false;
    })
    .sort((a, b) => a[1].qty - b[1].qty)
    .slice(0, 5)
    .map(([name, v]) => ({ n: name, qty: v.qty, ca_ttc: Math.round(v.ca_ttc), ca_ht: Math.round(v.ca_ht) }));

  return {
    dates,
    days: dayNames.map(d => d.charAt(0).toUpperCase() + d.slice(1)),
    ca_ttc: Math.round(ca_ttc * 100) / 100,
    ca_ht: Math.round(ca_ht * 100) / 100,
    couverts: totalCouverts,
    tickets: totalTickets,
    ann_pct: Math.round(ann_pct * 10) / 10,
    day_ttc, day_ht, day_cov, tm_ttc, tm_ht,
    zones_ttc, zones_ht,
    place_sur_ttc: Math.round(place_sur_ttc), place_sur_ht: Math.round(place_sur_ht),
    place_emp_ttc: Math.round(place_emp_ttc), place_emp_ht: Math.round(place_emp_ht),
    cov_sur, cov_emp,
    services,
    mix_labels, mix_ttc, mix_ht,
    top10_names, top10_ca_ttc, top10_ca_ht, top10_qty,
    cat_products: catProds,
    cat_products_sur: cat_products_sur,
    cat_products_emp: cat_products_emp,
    cat_products_zones,
    top3_cats,
    serveurs, serv_ca_ttc, serv_ca_ht, serv_tickets, serv_cov,
    ratios: {
      anti, dolci, pizze, plats, vin, alcool, boissons, digestif, cafe,
      avgCovPerTable,
    },
    pay,
    duration: {
      avgDurMin,
      byZone: zoneDurations,
      bySvc: svcDurations,
      avgRotation,
      rotByZone: zoneRotations,
      byZoneSvc,
      totalOrders: orderDurs.length,
    },
    remises_ttc: Math.round(remises_ttc * 100) / 100,
    remises_detail,
    produits_offerts,
    hourly_ttc: hourly_ttc.map(v => Math.round(v * 100) / 100),
    food_ttc: Math.round(food_ttc), food_ht: Math.round(food_ht),
    drink_ttc: Math.round(drink_ttc), drink_ht: Math.round(drink_ht),
    bottom5,
    ratios_by_svc: ratiosBySvc,
    cov_midi: covMidi, cov_soir: covSoir,
    tickets_midi: ticketsMidi, tickets_soir: ticketsSoir,
  };
}

/* ── Product categorization for Piccola Mia ── */

function categorizePiccolaProduct(name: string): string {
  const n = name.toUpperCase();

  // Traiteur — plats vendus au poids
  if (n.includes("(POIDS)") || n.includes("AU POIDS")) return "Traiteur";

  // Epicerie — must be checked BEFORE Pizze to catch "SAUCE PIZZA", "FARINE PIZZA"
  if (n.includes("SAUCE ") || n.includes("FARINE") || n.includes("CASILLO")
    || n.includes("CHIPS") || n.includes("OLIO ") || n.includes("HUILE")
    || n.includes("FILOTEA") || n.includes("POLENTA") || n.includes("CANTUCCINI") || n.includes("FREGOLA")
    || n.includes("TARTUFLANGHE") || n.includes("CREMA BALSAMICO") || n.includes("DON ANTONIO")
    || n.includes("PORTOGHESE") || n.includes("CONFITURE") || n.includes("MIEL ") || n.includes("LUCENGELI")
    || n.includes("PESTO") || n.includes("OIGNONS CONFITS") || n.includes("AILS CONFITS")
    || n.includes("TARALLINI") || n.includes("GRISSINI") || n.includes("GRESSINS")
    || n.includes("ORECCHIETTE") || n.includes("PENNE ") || n.includes("RIGATONI") || n.includes("FETTUCIN")
    || n.includes("TROFIE") || n.includes("RISO ") || n.includes("RISOTTO")
    || n.includes("AMARETTI") || n.includes("FALCONE") || n.includes("AUGUSTA")
    || n.includes("SAPURILLI") || n.includes("GIULIANO") || n.includes("PERLAGE")
    || n.includes("FRUIT DE") || n.includes("POMODORO") || n.includes("CRÈME PISTACHE")
    || n.includes("FAGOTTINI") || n.includes("SALTUFO") || n.includes("KIT APERITIVO")
    || (n.includes("TRUFFE") && !n.includes("ARANCINI") && !n.includes("PIZZA"))) return "Epicerie";

  // Pizze — real pizzas only
  if (n.startsWith("PIZZA ") || n.startsWith("MENÙ PIZZA") || n.startsWith("MENU PIZZA")) return "Pizze";

  // Dolci / Desserts
  if (n.includes("TIRAMISU") || n.includes("PANNA COTTA") || n.includes("CHEESECAKE") || n.includes("PATISSERIE")
    || n.includes("FONDANT") || n.includes("CRUMBLE") || n.includes("AMARENA") || n.includes("PANETTONE")
    || n.includes("CANNOLI") || n.includes("PANDORO") || n.includes("COLOMBA")) return "Dolci";

  // Antipasti / Entrees
  if (n.includes("ARANCINI") || n.includes("BRUSCHETTA") || n.includes("BURRATA") || n.includes("CARPACCIO")
    || n.includes("FOCACCIA") || n.includes("ARTICHAUTS") || n.includes("PICCADOLCE") || n.includes("POULPES")
    || n.includes("POIVRONS") || n.includes("INVOLTINI") || n.includes("CAPONATA")) return "Antipasti";

  // Charcuterie & Fromage
  if (n.includes("JAMBON") || n.includes("PROSCIUTTO") || n.includes("PARMIGGIANO") || n.includes("PECORINO")
    || n.includes("SALAMI") || n.includes("SALAME") || n.includes("MORTADELLE") || n.includes("COPPA")
    || n.includes("GUANCIALE") || n.includes("SPECK") || n.includes("NDUJA") || n.includes("BRESAOLA")
    || n.includes("PLATEAU SALAMI") || n.includes("PLATEAU FROMAGE") || n.includes("GORGONZOLA")
    || n.includes("MOZZAR") || n.includes("PROVOLONE") || n.includes("SCAMORZ") || n.includes("MASCARPONE")
    || n.includes("PANCETTA") || n.includes("SPIANATA") || n.includes("BERGAMINO") || n.includes("TALEGGIO")
    || n.includes("PLATEAU ")) return "Charcuterie & Fromage";

  // Plats (portions, pas au poids)
  if (n.includes("LASAGNA") || n.includes("GNUDI") || n.includes("POLPETTE") || n.includes("PARMIGIANA")
    || n.includes("GAMBAS") || n.includes("STINCO") || n.includes("CALAMARI") || n.includes("POULET")
    || n.includes("BOCONCCINI") || n.includes("MENU PRANZO") || n.includes("VEAU") || n.includes("VERDE BIANCA")
    || n.includes("RAGU") || n.includes("OSSO BUC") || n.includes("GRATIN") || n.includes("PASTA ")
    || n.includes("PASTA\t")) return "Plats";

  // Cave & Spiritueux
  if (n.includes("PROSECCO") || n.includes("CHIANTI") || n.includes("ZACCAGNINI") || n.includes("MONCARRO")
    || n.includes("SENTIMENTO") || n.includes("DELL'ESTATE") || n.includes("PUNI ") || n.includes("AMARONE")
    || n.includes("BAROLO") || n.includes("BRUNELLO") || n.includes("PRIMITIVO") || n.includes("NERO D'AVOLA")
    || n.includes("LIMONCELLO") || n.includes("LIMONELLO") || n.includes("GRAPPA") || n.includes("NEGRONI")
    || n.includes("SPRITZ") || n.includes("APEROL") || n.includes("AMARO") || n.includes("NARDINI")
    || n.includes("ALCHIMISTA") || n.includes("COSMO") || n.includes("FRANGELICO") || n.includes("GIN ")
    || n.includes("VERRE ") || n.includes("LIQUEUR") || n.includes("ADRIATIC") || n.includes("MAMMA MIA")
    || n.includes("VILLAMASSA") || n.includes("RUBICONE") || n.includes("ROSATO") || n.includes("MERLOT")) return "Cave & Spiritueux";

  // Boissons (soft)
  if (n.includes("COCA") || n.includes("ORANGINA") || n.includes("EAU ") || n.includes("LIMONADE")
    || n.includes("JUS ") || n.includes("SCHWEPPES") || n.includes("SPRITE") || n.includes("SAN PELLEGRINO")
    || n.includes("POLARA") || n.includes("CHINOTTO") || n.includes("GAZZOSA") || n.includes("ARANCIATA")
    || n.includes("SANBITTER") || n.includes("MOLE COLA") || n.includes("LIMONATA")) return "Boissons";

  // Cafe / Boissons chaudes
  if (n.includes("CAFF") || n.includes("CAFÉ") || n.includes("CAPPUCCINO") || n.includes("ESPRESSO")
    || n.includes("LATTE") || n.includes("MAROCCHINO") || n.includes("THE ") || n.includes("CHOCOLAT CHAUD")) return "Boissons chaudes";

  return "Autre";
}

/* ── daily_sales fallback (Kezia / aggregated data) ── */

type DailySalesRow = {
  date: string;
  ca_ttc: number;
  ca_ht: number;
  tickets: number;
  couverts: number;
  panier_moyen: number;
  marge_total: number;
  taux_marque: number;
  tva_total: number;
  rayons: unknown;
  sur_place_ttc: number | null;
  emporte_ttc: number | null;
};

async function buildFromDailySales(etabId: string, from: string, to: string) {
  const { data, error } = await supabase
    .from("daily_sales")
    .select("date,ca_ttc,ca_ht,tickets,couverts,panier_moyen,marge_total,taux_marque,tva_total,rayons,sur_place_ttc,emporte_ttc")
    .eq("etablissement_id", etabId)
    .not("source", "in", '("kezia_products","kezia_article_stats")')
    .gte("date", from)
    .lte("date", to)
    .order("date");

  if (error || !data || data.length === 0) return null;

  const rows = data as DailySalesRow[];

  // Fetch product hourly summary (kezia_products)
  const { data: prodRow } = await supabase
    .from("daily_sales")
    .select("rayons")
    .eq("etablissement_id", etabId)
    .eq("source", "kezia_products")
    .limit(1);

  let topProductsHourly: { name: string; total: number; hourly: number[] }[] = [];
  if (prodRow && prodRow[0]?.rayons) {
    try {
      const parsed = typeof prodRow[0].rayons === "string" ? JSON.parse(prodRow[0].rayons) : prodRow[0].rayons;
      topProductsHourly = parsed.top_products ?? [];
    } catch { /* ignore */ }
  }

  // Fetch article stats (kezia_article_stats) — monthly product data with CA + marge
  const { data: articleRows } = await supabase
    .from("daily_sales")
    .select("date,rayons,ca_ttc,ca_ht,marge_total")
    .eq("etablissement_id", etabId)
    .eq("source", "kezia_article_stats")
    .gte("date", from.slice(0, 7) + "-01") // same month range
    .lte("date", to)
    .order("date");

  type ArticleProduct = { name: string; ca_ht: number; ca_ttc: number; marge: number; nb_ventes: number; nb_articles: number; panier_moyen: number };
  let articleProducts: ArticleProduct[] = [];
  if (articleRows && articleRows.length > 0) {
    // Merge products from all matching monthly stats
    const allProds = new Map<string, ArticleProduct>();
    for (const ar of articleRows) {
      const parsed = typeof ar.rayons === "string" ? JSON.parse(ar.rayons as string) : ar.rayons;
      const prods = (parsed?.products ?? []) as ArticleProduct[];
      for (const p of prods) {
        const existing = allProds.get(p.name);
        if (existing) {
          existing.ca_ht += p.ca_ht;
          existing.ca_ttc += p.ca_ttc;
          existing.marge += p.marge;
          existing.nb_ventes += p.nb_ventes;
          existing.nb_articles += p.nb_articles;
        } else {
          allProds.set(p.name, { ...p });
        }
      }
    }
    articleProducts = Array.from(allProds.values()).sort((a, b) => b.ca_ttc - a.ca_ttc);
  }

  const dates = rows.map(d => d.date);
  const dayNames = dates.map(d => {
    const dt = new Date(d + "T12:00:00");
    return dt.toLocaleDateString("fr-FR", { weekday: "long" });
  });

  const ca_ttc = rows.reduce((s, d) => s + (Number(d.ca_ttc) || 0), 0);
  const ca_ht = rows.reduce((s, d) => s + (Number(d.ca_ht) || 0), 0);
  const totalTickets = rows.reduce((s, d) => s + (Number(d.tickets) || 0), 0);
  const totalCouverts = rows.reduce((s, d) => s + (Number(d.couverts) || Number(d.tickets) || 0), 0);
  const totalMarge = rows.reduce((s, d) => s + (Number(d.marge_total) || 0), 0);

  const day_ttc = rows.map(d => Number(d.ca_ttc) || 0);
  const day_ht = rows.map(d => Number(d.ca_ht) || 0);
  const day_cov = rows.map(d => Number(d.couverts) || Number(d.tickets) || 0);
  const tm_ttc = rows.map(d => Number(d.panier_moyen) || 0);
  const tm_ht = rows.map(d => {
    const ht = Number(d.ca_ht) || 0;
    const tix = Number(d.tickets) || 1;
    return tix > 0 ? Math.round(ht / tix * 100) / 100 : 0;
  });

  // Marge data per day
  const day_marge = rows.map(d => Number(d.marge_total) || 0);
  const day_taux_marque = rows.map(d => Number(d.taux_marque) || 0);

  // Extract rayon (category) data from daily_sales.rayons field
  const rayonTotals: Record<string, number> = {};
  const rayonByDay: Record<string, number[]> = {};
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    if (!r.rayons || typeof r.rayons !== "object") continue;
    // Deux formes : tableau [{ name, ca_ttc }] (journal de synthèse PDF)
    // ou objet { categories: { nom: montant } } (exports XLSX)
    // Trois formes : tableau [{ name, ca_ttc }] (parser), objet { rayons: [{ nom, ca_ttc }] }
    // (déclencheur daily_sales_normaliser) ou { categories: { nom: montant } } (exports XLSX)
    let cats: Record<string, number> | undefined;
    const obj = r.rayons as Record<string, unknown>;
    const liste = Array.isArray(r.rayons) ? r.rayons : Array.isArray(obj.rayons) ? obj.rayons : null;
    if (liste) {
      cats = {};
      for (const ry of liste as { name?: string; nom?: string; ca_ttc?: number }[]) {
        const nom = ry?.nom ?? ry?.name;
        if (nom) cats[nom] = (cats[nom] ?? 0) + (Number(ry.ca_ttc) || 0);
      }
    } else {
      cats = obj.categories as Record<string, unknown> as Record<string, number> | undefined;
    }
    if (!cats || Object.keys(cats).length === 0) continue;
    for (const [cat, val] of Object.entries(cats)) {
      if (!rayonTotals[cat]) { rayonTotals[cat] = 0; rayonByDay[cat] = new Array(rows.length).fill(0); }
      rayonTotals[cat] += val;
      rayonByDay[cat][i] = val;
    }
  }

  // Build mix from rayons
  const mixEntries = Object.entries(rayonTotals)
    .filter(([k, v]) => v > 0 && k !== "Non attribué" && k !== "Rayon inconnu")
    .sort((a, b) => b[1] - a[1]);
  const mix_labels = mixEntries.map(([k]) => k);
  const mix_ttc = mixEntries.map(([, v]) => Math.round(v));
  const mix_ht = mix_ttc; // approximation — rayon data is TTC from Table 10-02

  // Build zones from rayons (for daily zone charts)
  const zones_ttc: Record<string, number[]> = {};
  for (const [cat] of mixEntries) {
    if (rayonByDay[cat]) {
      zones_ttc[cat] = rayonByDay[cat];
    }
  }

  // Build top10 from article stats (best source) or hourly products (fallback)
  let top10_names: string[] = [];
  let top10_ca_ttc: number[] = [];
  let top10_ca_ht: number[] = [];
  let top10_qty: number[] = [];
  const catProducts: Record<string, { n: string; qty: number; ca_ttc: number; ca_ht: number }[]> = {};

  if (articleProducts.length > 0) {
    const top10 = articleProducts.slice(0, 10);
    top10_names = top10.map(p => p.name);
    top10_ca_ttc = top10.map(p => Math.round(p.ca_ttc));
    top10_ca_ht = top10.map(p => Math.round(p.ca_ht));
    top10_qty = top10.map(p => p.nb_ventes);

    // Categorize products for Piccola Mia (epicerie / traiteur)
    for (const p of articleProducts) {
      const cat = categorizePiccolaProduct(p.name);
      if (!catProducts[cat]) catProducts[cat] = [];
      catProducts[cat].push({ n: p.name, qty: p.nb_ventes, ca_ttc: Math.round(p.ca_ttc), ca_ht: Math.round(p.ca_ht) });
    }
    // Sort each category by CA
    for (const cat of Object.keys(catProducts)) {
      catProducts[cat].sort((a, b) => b.ca_ttc - a.ca_ttc);
    }
  } else if (topProductsHourly.length > 0) {
    const top10 = topProductsHourly.slice(0, 10);
    top10_names = top10.map(p => p.name);
    top10_qty = top10.map(p => Math.round(p.total));
    top10_ca_ttc = top10_qty;
    top10_ca_ht = top10_qty;
  }

  // Build top3_cats from catProducts
  const top3_cats = Object.entries(catProducts)
    .filter(([k]) => k !== "Autre")
    .sort((a, b) => {
      const aCA = a[1].reduce((s, p) => s + p.ca_ttc, 0);
      const bCA = b[1].reduce((s, p) => s + p.ca_ttc, 0);
      return bCA - aCA;
    })
    .slice(0, 8)
    .map(([cat, prods]) => ({
      cat,
      rows: prods.slice(0, 3).map(p => ({
        n: p.n,
        ca_ttc: `${p.ca_ttc.toLocaleString("fr-FR")}\u20AC`,
        ca_ht: `${p.ca_ht.toLocaleString("fr-FR")}\u20AC`,
      })),
      flop: prods.length > 3 ? {
        n: prods[prods.length - 1].n,
        ca_ttc: `${prods[prods.length - 1].ca_ttc.toLocaleString("fr-FR")}\u20AC`,
        ca_ht: `${prods[prods.length - 1].ca_ht.toLocaleString("fr-FR")}\u20AC`,
        qty: prods[prods.length - 1].qty,
      } : null,
    }));

  // Build mix from article stats if rayons empty
  let finalMixLabels = mix_labels;
  let finalMixTtc = mix_ttc;
  let finalMixHt = mix_ht;
  if (finalMixLabels.length === 0 && Object.keys(catProducts).length > 0) {
    const catEntries = Object.entries(catProducts)
      .filter(([k]) => k !== "Autre")
      .map(([cat, prods]) => ({
        cat,
        ttc: prods.reduce((s, p) => s + p.ca_ttc, 0),
        ht: prods.reduce((s, p) => s + p.ca_ht, 0),
      }))
      .sort((a, b) => b.ttc - a.ttc);
    finalMixLabels = catEntries.map(e => e.cat);
    finalMixTtc = catEntries.map(e => e.ttc);
    finalMixHt = catEntries.map(e => e.ht);
  }

  // Hourly distribution from hourly products
  const hourly_totals = Array.from({ length: 24 }, () => 0);
  for (const p of topProductsHourly) {
    if (p.hourly) {
      for (let h = 0; h < 24; h++) {
        hourly_totals[h] += p.hourly[h] || 0;
      }
    }
  }

  const emptyUpsell = { tables: 0, coverts: 0, ca_ttc: 0, ca_ht: 0 };
  // Un « service » par jour pour les pages qui lisent jour par jour (CA, couverts) : pas de midi / soir dans un journal Kezia
  const services = rows.map((d, i) => ({
    date: d.date, jour: dayNames[i], svc: "journee", ttc: Number(d.ca_ttc) || 0, ht: Number(d.ca_ht) || 0, cov: day_cov[i],
    sp_ttc: Number(d.ca_ttc) || 0, sp_ht: Number(d.ca_ht) || 0, emp_ttc: 0, emp_ht: 0, sp_cov: day_cov[i], z_ttc: {}, z_ht: {},
  }));

  return {
    dates,
    days: dayNames.map(d => d.charAt(0).toUpperCase() + d.slice(1)),
    food_ttc: 0, food_ht: 0, drink_ttc: 0, drink_ht: 0,
    cov_midi: 0, cov_soir: 0, tickets_midi: 0, tickets_soir: 0,
    hourly_ttc: hourly_totals,
    ca_ttc: Math.round(ca_ttc * 100) / 100,
    ca_ht: Math.round(ca_ht * 100) / 100,
    couverts: totalCouverts,
    tickets: totalTickets,
    ann_pct: 0,
    day_ttc, day_ht, day_cov, tm_ttc, tm_ht,
    zones_ttc,
    zones_ht: zones_ttc, // same as TTC for rayon data
    place_sur_ttc: Math.round(ca_ttc),
    place_sur_ht: Math.round(ca_ht),
    place_emp_ttc: 0, place_emp_ht: 0,
    cov_sur: totalCouverts, cov_emp: 0,
    services,
    mix_labels: finalMixLabels,
    mix_ttc: finalMixTtc,
    mix_ht: finalMixHt,
    top10_names,
    top10_ca_ttc,
    top10_ca_ht,
    top10_qty,
    cat_products: catProducts as Record<string, unknown[]>,
    cat_products_sur: {} as Record<string, unknown[]>,
    cat_products_emp: {} as Record<string, unknown[]>,
    cat_products_zones: {} as Record<string, Record<string, unknown[]>>,
    top3_cats,
    serveurs: [] as string[],
    serv_ca_ttc: [] as number[],
    serv_ca_ht: [] as number[],
    serv_tickets: [] as number[],
    serv_cov: [] as number[],
    ratios: {
      anti: emptyUpsell, dolci: emptyUpsell, pizze: emptyUpsell, plats: emptyUpsell, vin: emptyUpsell,
      alcool: emptyUpsell, boissons: emptyUpsell, digestif: emptyUpsell, cafe: emptyUpsell,
      avgCovPerTable: 0,
    },
    pay: [],
    duration: {
      avgDurMin: 0, byZone: [], bySvc: [], avgRotation: 0, rotByZone: [], totalOrders: 0,
    },
    // Extra: marge data for daily_sales source
    // Sur place / à emporter du journal Kezia (22/11/2026) : le journal ne donne que des totaux TTC, le HT est
    // réparti au prorata. Les journées importées avant cette date n'ont pas la répartition : elles sont comptées à part.
    repartition_kezia: (() => {
      const r2 = (n: number) => Math.round(n * 100) / 100;
      const jours = rows.map((d) => {
        const ttc = Number(d.ca_ttc) || 0, ht = Number(d.ca_ht) || 0;
        const connu = d.sur_place_ttc != null && d.emporte_ttc != null && ttc > 0;
        const part = connu ? Number(d.sur_place_ttc) / ttc : 0;
        return { date: d.date, connu, sp_ht: connu ? r2(ht * part) : 0, emp_ht: connu ? r2(ht - ht * part) : 0, inconnu_ht: connu ? 0 : r2(ht) };
      });
      const somme = (f: (j: (typeof jours)[number]) => number) => r2(jours.reduce((t, j) => t + f(j), 0));
      return { jours, sp_ht: somme((j) => j.sp_ht), emp_ht: somme((j) => j.emp_ht), inconnu_ht: somme((j) => j.inconnu_ht), jours_connus: jours.filter((j) => j.connu).length, jours_total: jours.length };
    })(),
    marge_total: Math.round(totalMarge * 100) / 100,
    marge_pct: ca_ht > 0 ? Math.round(totalMarge / ca_ht * 10000) / 100 : 0,
    day_marge,
    day_taux_marque,
    hourly_totals,
  };
}
