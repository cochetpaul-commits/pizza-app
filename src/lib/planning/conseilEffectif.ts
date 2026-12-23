/**
 * Conseil d'effectif (24/12/2026) : combien de personnes par équipe pour un service, d'après les couverts attendus.
 * Logique pure.
 * - Couverts attendus : moyenne des mêmes jours de semaine et du même service sur les semaines passées (caisse),
 *   jamais en dessous des couverts déjà réservés.
 * - Rythme de l'équipe : couverts servis par personne présente, médiane des services passés de l'établissement.
 *   Ce n'est pas une norme du métier : c'est l'habitude de la maison, qui sert de repère.
 */
export type Service = "midi" | "soir";
export const SERVICES: Service[] = ["midi", "soir"];
export type CouvertsService = { date: string; service: string; couverts: number };
export type ShiftConseil = { employe_id: string; date: string; heure_debut: string; heure_fin: string };
export type RythmeEquipe = { equipe: string; couvertsParPersonne: number; services: number };
export type EquipeConseil = { equipe: string; planifies: number; conseil: number | null };
export type ServiceConseil = { service: Service; attendus: number | null; mini: number | null; maxi: number | null; observes: number; reserves: number; equipes: EquipeConseil[] };
export type JourConseil = { date: string; services: ServiceConseil[] };

/** Il faut au moins ce nombre de services passés pour parler d'un rythme ou d'une moyenne. */
export const MIN_OBSERVATIONS = 3;

const min = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const jourSemaine = (j: string) => new Date(`${j}T12:00:00Z`).getUTCDay();
const mediane = (v: number[]) => { const t = [...v].sort((a, b) => a - b); const m = Math.floor(t.length / 2); return t.length % 2 ? t[m] : (t[m - 1] + t[m]) / 2; };

/** Services tenus par un shift : midi s'il commence avant l'heure du soir, soir s'il travaille au moins une heure après. */
export function servicesDuShift(s: { heure_debut: string; heure_fin: string }, debutSoir: number): Service[] {
  const d = min(s.heure_debut); let f = min(s.heure_fin); if (f <= d) f += 1440;
  const bascule = debutSoir * 60, out: Service[] = [];
  if (d < bascule) out.push("midi");
  if (f >= bascule + 60) out.push("soir");
  return out;
}

/** Nombre de personnes différentes par équipe sur un service d'un jour. */
export function presents(shifts: ShiftConseil[], date: string, service: Service, equipeDe: (employeId: string) => string | null, debutSoir: number): Map<string, number> {
  const parEquipe = new Map<string, Set<string>>();
  for (const s of shifts) {
    if (s.date !== date || !servicesDuShift(s, debutSoir).includes(service)) continue;
    const e = equipeDe(s.employe_id); if (!e) continue;
    parEquipe.set(e, (parEquipe.get(e) ?? new Set()).add(s.employe_id));
  }
  return new Map([...parEquipe].map(([e, ids]) => [e, ids.size]));
}

/** Rythme de chaque équipe : médiane des couverts par personne présente sur les services passés. */
export function rythmes(histo: CouvertsService[], shiftsPasses: ShiftConseil[], equipeDe: (employeId: string) => string | null, debutSoir: number): RythmeEquipe[] {
  const parEquipe = new Map<string, number[]>();
  for (const h of histo) {
    if (h.couverts <= 0 || (h.service !== "midi" && h.service !== "soir")) continue;
    for (const [equipe, n] of presents(shiftsPasses, h.date, h.service, equipeDe, debutSoir)) if (n > 0) parEquipe.set(equipe, [...(parEquipe.get(equipe) ?? []), h.couverts / n]);
  }
  return [...parEquipe].filter(([, v]) => v.length >= MIN_OBSERVATIONS).map(([equipe, v]) => ({ equipe, couvertsParPersonne: Math.round(mediane(v) * 10) / 10, services: v.length })).sort((a, b) => a.equipe.localeCompare(b.equipe, "fr"));
}

/** Personnes conseillées : on arrondit au-dessus, avec une petite tolérance (3,1 personnes → 3). */
export const personnesPour = (couverts: number, couvertsParPersonne: number) => (couvertsParPersonne > 0 ? Math.max(1, Math.ceil(couverts / couvertsParPersonne - 0.2)) : null);

export function conseilSemaine(p: {
  jours: string[]; histo: CouvertsService[]; reservations: CouvertsService[]; shiftsSemaine: ShiftConseil[];
  rythmes: RythmeEquipe[]; equipes: string[]; equipeDe: (employeId: string) => string | null; debutSoir: number; fermes: ReadonlySet<number>;
}): JourConseil[] {
  return p.jours.map((date) => {
    const js = jourSemaine(date);
    const services = p.fermes.has(js) ? [] : SERVICES.map((service): ServiceConseil | null => {
      const passes = p.histo.filter((h) => h.service === service && h.date < date && jourSemaine(h.date) === js && h.couverts > 0).map((h) => h.couverts);
      const reserves = p.reservations.filter((r) => r.date === date && r.service === service).reduce((t, r) => t + r.couverts, 0);
      const planifies = presents(p.shiftsSemaine, date, service, p.equipeDe, p.debutSoir);
      // Un service jamais ouvert ce jour-là (le lundi midi, par exemple) et sans personne ni réservation : rien à conseiller
      if (!passes.length && !reserves && !planifies.size) return null;
      const moyenne = passes.length >= MIN_OBSERVATIONS ? Math.round(passes.reduce((t, n) => t + n, 0) / passes.length) : null;
      const attendus = moyenne === null ? (reserves || null) : Math.max(moyenne, reserves);
      return {
        service, attendus, mini: passes.length ? Math.min(...passes) : null, maxi: passes.length ? Math.max(...passes) : null, observes: passes.length, reserves,
        equipes: p.equipes.map((equipe) => {
          const r = p.rythmes.find((x) => x.equipe === equipe);
          return { equipe, planifies: planifies.get(equipe) ?? 0, conseil: attendus !== null && r ? personnesPour(attendus, r.couvertsParPersonne) : null };
        }),
      };
    }).filter((s): s is ServiceConseil => !!s);
    return { date, services };
  });
}
