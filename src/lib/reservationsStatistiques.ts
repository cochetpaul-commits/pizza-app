import { ORIGINES, ZONES, compte, decalerJour, placesOuvertes, reglesDu, zoneComptee, type Capacites, type OrigineResa, type ReglagesResa, type ServiceResa, type StatutResa, type ZoneResa } from "@/lib/reservations";

/**
 * Les statistiques du cahier (25/12/2026) : couverts, remplissage, no-shows, annulations, origines, nouveaux clients.
 * Du calcul seulement, ni écran ni base (testé dans __tests__/reservationsStatistiques.test.ts). Un couvert compte comme
 * dans le cahier (`compte`) : ni annulé, ni no-show, ni liste d'attente. La journée en cours n'en fait jamais partie.
 */
export type LigneStat = { jour: string; service: ServiceResa; couverts: number; statut: StatutResa; origine: OrigineResa | null; zone: ZoneResa | null; client_id: string | null };

/** Une année au plus, bornes comprises */
export const JOURS_MAX = 366;
export const nombreJours = (du: string, au: string): number => Math.round((Date.parse(`${au}T12:00:00Z`) - Date.parse(`${du}T12:00:00Z`)) / 86_400_000) + 1;
const JOUR = /^\d{4}-\d{2}-\d{2}$/;
const vraiJour = (j: string) => JOUR.test(j) && !Number.isNaN(Date.parse(`${j}T12:00:00Z`)) && decalerJour(j, 0) === j;
/** La période demandée, ramenée à hier au plus tard ; sinon la phrase à montrer */
export function lirePeriode(du: string, au: string, aujourdhui: string): { du: string; au: string } | { erreur: string } {
  if (!vraiJour(du) || !vraiJour(au)) return { erreur: "Choisissez deux dates." };
  const hier = decalerJour(aujourdhui, -1), fin = au > hier ? hier : au;
  if (du > au) return { erreur: "La date de début est après la date de fin." };
  if (du > fin) return { erreur: "Les statistiques s'arrêtent à hier : choisissez une date de début plus ancienne." };
  if (nombreJours(du, fin) > JOURS_MAX) return { erreur: "Choisissez une période d'un an au plus." };
  return { du, au: fin };
}
/** La période d'avant, de même longueur */
export const periodeAvant = (du: string, au: string): { du: string; au: string } => ({ du: decalerJour(du, -nombreJours(du, au)), au: decalerJour(du, -1) });

/** Une part en pour cent ; null quand il n'y a rien à diviser */
export const part = (n: number, total: number): number | null => (total > 0 ? (n / total) * 100 : null);

export type StatService = {
  reservations: number; couverts: number;
  /** Services ouverts depuis le premier jour du cahier (ou fermés mais avec des couverts) */
  services: number;
  /** Couverts dans les zones à l'abri et ouvertes de ces services, et leurs places ; null : places pas réglées, ou tout est fermé. Le jardin, qui dépend du temps, reste à part. */
  abri: number; placesAbri: number | null; jardin: number;
  noShow: number; couvertsNoShow: number; annulees: number;
};
export type Statistiques = {
  total: StatService; midi: StatService; soir: StatService;
  /** Couverts de chaque jour de la période, dans l'ordre ; `ouvert` : au moins un service compté */
  jours: { jour: string; midi: number; soir: number; ouvert: boolean }[];
  /** Du lundi au dimanche : couverts et services comptés */
  semaine: Record<ServiceResa, { couverts: number; services: number }>[];
  origines: { origine: OrigineResa; reservations: number; couverts: number }[];
  listeAttente: number;
  /** Encore « attendues » alors que le jour est passé : leur état n'a jamais été noté. Comptées dans les couverts. */
  sansSuite: number;
};
const vide = (): StatService => ({ reservations: 0, couverts: 0, services: 0, abri: 0, placesAbri: null, jardin: 0, noShow: 0, couvertsNoShow: 0, annulees: 0 });
const EN_SUSPENS: StatutResa[] = ["en_attente", "confirmee", "a_reconfirmer", "reconfirmee"];
/** Les places à l'abri d'un service, et les zones où elles sont, avec la règle du cahier (`placesOuvertes`) : une zone fermée dans les réglages n'offre pas de place */
const abriDe = (svc: ServiceResa, r: ReglagesResa, cap: Capacites) => { const { places, zones } = placesOuvertes(cap, false, r.enLigne.zones[svc]); return { places, zones: zones.filter((z) => z !== "jardin") }; };

/** `debutCahier` : jour de la toute première réservation qui compte (un essai annulé n'ouvre pas le cahier). Avant, le cahier n'était pas tenu : ces services ne sont pas « vides ». */
export function statistiques(lignes: readonly LigneStat[], du: string, au: string, reglages: ReglagesResa, cap: Capacites, debutCahier: string | null): Statistiques {
  const s = { midi: vide(), soir: vide() }, abri = { midi: abriDe("midi", reglages, cap), soir: abriDe("soir", reglages, cap) }, origines = new Map(ORIGINES.map((o) => [o, { reservations: 0, couverts: 0 }]));
  const parService = new Map<string, { couverts: number; abri: number; jardin: number }>();
  let listeAttente = 0, sansSuite = 0;
  for (const r of lignes) {
    if (r.jour < du || r.jour > au) continue;
    const t = s[r.service], n = Math.max(0, Number(r.couverts) || 0);
    if (r.statut === "no_show") { t.noShow++; t.couvertsNoShow += n; continue; }
    if (r.statut === "annulee") { t.annulees++; continue; }
    if (!compte(r)) { listeAttente++; continue; }
    t.reservations++; t.couverts += n;
    if (EN_SUSPENS.includes(r.statut)) sansSuite++;
    const o = origines.get(r.origine && ORIGINES.includes(r.origine) ? r.origine : "autre")!;
    o.reservations++; o.couverts += n;
    const cle = `${r.jour}|${r.service}`, p = parService.get(cle) ?? { couverts: 0, abri: 0, jardin: 0 };
    p.couverts += n;
    const zone = zoneComptee(r.zone && ZONES.includes(r.zone) ? r.zone : null, cap);
    if (zone === "jardin") p.jardin += n; else if (abri[r.service].zones.includes(zone)) p.abri += n;
    parService.set(cle, p);
  }
  const jours: Statistiques["jours"] = [];
  const semaine = Array.from({ length: 7 }, () => ({ midi: { couverts: 0, services: 0 }, soir: { couverts: 0, services: 0 } }));
  for (let j = du; j <= au; j = decalerJour(j, 1)) {
    const ligne = { jour: j, midi: 0, soir: 0, ouvert: false }, rang = (new Date(`${j}T12:00:00Z`).getUTCDay() + 6) % 7;
    for (const svc of ["midi", "soir"] as const) {
      const p = parService.get(`${j}|${svc}`);
      if (!p && !(debutCahier && j >= debutCahier && reglesDu(j, svc, reglages).ouvert)) continue;
      ligne.ouvert = true; ligne[svc] = p?.couverts ?? 0;
      const t = s[svc], q = semaine[rang][svc];
      t.services++; t.abri += p?.abri ?? 0; t.jardin += p?.jardin ?? 0;
      q.services++; q.couverts += p?.couverts ?? 0;
    }
    jours.push(ligne);
  }
  for (const svc of ["midi", "soir"] as const) { const { places } = abri[svc]; if (places == null) s[svc].abri = 0; else s[svc].placesAbri = places * s[svc].services; }
  const total = vide();
  for (const k of ["reservations", "couverts", "services", "abri", "jardin", "noShow", "couvertsNoShow", "annulees"] as const) total[k] = s.midi[k] + s.soir[k];
  total.placesAbri = s.midi.placesAbri == null && s.soir.placesAbri == null ? null : (s.midi.placesAbri ?? 0) + (s.soir.placesAbri ?? 0);
  return { total, ...s, jours, semaine, origines: ORIGINES.map((origine) => ({ origine, ...origines.get(origine)! })), listeAttente, sansSuite };
}

/** Taux de no-show : parmi les réservations attendues (venues ou pas), celles qui ne sont pas venues. Les annulées n'y sont pas. */
export const tauxNoShow = (s: Pick<StatService, "noShow" | "reservations">) => part(s.noShow, s.noShow + s.reservations);
/** Taux d'annulation : parmi toutes les réservations prises */
export const tauxAnnulation = (s: Pick<StatService, "noShow" | "reservations" | "annulees">) => part(s.annulees, s.annulees + s.noShow + s.reservations);

export type StatClients = { nouveaux: number; reviennent: number; sansFiche: number };
/** Les clients venus sur la période : jamais venus avant (ni dans le cahier, ni dans l'ancien outil), ou déjà venus. `avant` : visites d'avant la période, par client. */
export function clientsDeLaPeriode(lignes: readonly LigneStat[], du: string, au: string, avant: ReadonlyMap<string, number>): StatClients {
  const vus = new Set<string>();
  let sansFiche = 0;
  for (const r of lignes) if (r.jour >= du && r.jour <= au && compte(r)) { if (r.client_id && avant.has(r.client_id)) vus.add(r.client_id); else sansFiche++; }
  const reviennent = [...vus].filter((id) => avant.get(id)! > 0).length;
  return { nouveaux: vus.size - reviennent, reviennent, sansFiche };
}

export type Groupe = { cle: string; du: string; au: string; midi: number; soir: number; ouvert: boolean };
export type Pas = "jour" | "semaine" | "mois";
export const pasPour = (n: number): Pas => (n <= 31 ? "jour" : n <= 125 ? "semaine" : "mois");
/** Les barres du graphique : par jour jusqu'à un mois, puis par semaine (du lundi), puis par mois */
export function grouper(jours: Statistiques["jours"], pas: Pas): Groupe[] {
  const m = new Map<string, Groupe>();
  for (const j of jours) {
    const cle = pas === "jour" ? j.jour : pas === "mois" ? j.jour.slice(0, 7) : decalerJour(j.jour, -((new Date(`${j.jour}T12:00:00Z`).getUTCDay() + 6) % 7));
    const g = m.get(cle);
    if (g) { g.au = j.jour; g.midi += j.midi; g.soir += j.soir; g.ouvert ||= j.ouvert; } else m.set(cle, { cle, du: j.jour, au: j.jour, midi: j.midi, soir: j.soir, ouvert: j.ouvert });
  }
  return [...m.values()];
}
/** Le haut de l'axe : un nombre rond, et trois repères au plus */
export function graduations(max: number): number[] {
  if (max <= 0) return [0];
  const brut = max / 3, dix = 10 ** Math.floor(Math.log10(brut)), pas = Math.max(1, [1, 2, 5, 10].map((k) => k * dix).find((k) => k >= brut)!);
  return Array.from({ length: Math.ceil(max / pas) + 1 }, (_, i) => i * pas);
}
