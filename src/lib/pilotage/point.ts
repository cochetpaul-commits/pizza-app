/**
 * Vue d'ensemble (08/12/2026) : où en est le restaurant aujourd'hui, cette semaine, ce mois, cette année.
 * Calculs purs. Le mois en cours se lit avec les repères d'Objectifs (seuilsCroisiere) : les achats suivent le
 * chiffre d'affaires, l'équipe et les charges tombent quoi qu'il arrive. Le cumul part donc de ce qu'il faut payer
 * dans le mois et remonte chaque jour de ce que les ventes laissent une fois la matière payée.
 */
export type JourVente = { date: string; ca_ht: number; ca_ttc: number; couverts: number;
  /** Ce que la journée laisse une fois la matière payée ; fourni quand plusieurs restaurants sont additionnés (taux différents) */
  marge?: number };
export type Palier = { cle: string; libelle: string; fixes: number; /** jour où le cumul couvre ce palier, null s'il n'est pas atteint */ atteintLe: string | null };
export type JourCumul = JourVente & {
  ticket: number;
  /** Ce que la journée laisse une fois la matière payée */
  marge: number;
  /** Cumul du mois : part de −charges du mois, passe à zéro le jour où elles sont couvertes */
  cumul: number;
};

export type LectureMois = {
  jours: JourCumul[];
  ca_ht: number; ca_ttc: number; couverts: number; ticket: number;
  /** Ce qu'il reste après la matière et les charges du premier palier ; négatif tant qu'elles ne sont pas couvertes */
  reste: number;
  paliers: Palier[];
};

const arrondi = (n: number) => Math.round(n * 100) / 100;

/**
 * Lecture d'un mois jour par jour.
 * tauxMatiere en % du CA HT ; paliers = charges à couvrir, cumulées (équipe + charges, puis + direction, puis + emprunts).
 */
export function lireMois(jours: JourVente[], tauxMatiere: number, paliers: { cle: string; libelle: string; fixes: number }[]): LectureMois {
  const tries = [...jours].filter((j) => j.ca_ht > 0 || j.couverts > 0).sort((a, b) => a.date.localeCompare(b.date));
  const part = 1 - tauxMatiere / 100;
  const base = paliers[0]?.fixes ?? 0;
  const atteints: (string | null)[] = paliers.map(() => null);
  let cumulMarge = 0;
  const out: JourCumul[] = tries.map((j) => {
    const marge = j.marge ?? j.ca_ht * part;
    cumulMarge += marge;
    paliers.forEach((p, i) => { if (atteints[i] == null && p.fixes > 0 && cumulMarge >= p.fixes) atteints[i] = j.date; });
    return { ...j, ticket: j.couverts > 0 ? arrondi(j.ca_ht / j.couverts) : 0, marge: Math.round(marge), cumul: Math.round(cumulMarge - base) };
  });
  const ca_ht = tries.reduce((t, j) => t + j.ca_ht, 0), ca_ttc = tries.reduce((t, j) => t + j.ca_ttc, 0), couverts = tries.reduce((t, j) => t + j.couverts, 0);
  return {
    jours: out, ca_ht: arrondi(ca_ht), ca_ttc: arrondi(ca_ttc), couverts, ticket: couverts > 0 ? arrondi(ca_ht / couverts) : 0,
    reste: Math.round(cumulMarge - base),
    paliers: paliers.map((p, i) => ({ ...p, atteintLe: atteints[i] })),
  };
}

/** Lundi de la semaine d'une date AAAA-MM-JJ */
export function lundiDe(date: string): string {
  const d = new Date(date + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
  return d.toISOString().slice(0, 10);
}
export function jourPlus(date: string, n: number): string {
  const d = new Date(date + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
/** Numéro de semaine ISO */
export function numeroSemaine(date: string): number {
  const d = new Date(date + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + 3 - ((d.getUTCDay() + 6) % 7));
  const premier = new Date(Date.UTC(d.getUTCFullYear(), 0, 4));
  return 1 + Math.round(((d.getTime() - premier.getTime()) / 86400000 - 3 + ((premier.getUTCDay() + 6) % 7)) / 7);
}

export type Semaine = { numero: number; debut: string; fin: string; ca_ht: number; couverts: number; jours: number; moyenneJour: number; marge: number;
  /** Mêmes jours de la semaine d'avant (du lundi au même jour) */ ca_precedent: number };

/** Semaine en cours jusqu'à la veille (ou jusqu'à `jusqua`), comparée aux mêmes jours de la semaine précédente */
export function lireSemaine(jours: JourVente[], jusqua: string, tauxMatiere: number): Semaine {
  const debut = lundiDe(jusqua), fin = jourPlus(debut, 6);
  const dedans = jours.filter((j) => j.date >= debut && j.date <= jusqua && j.ca_ht > 0);
  const debutPrec = jourPlus(debut, -7), finPrec = jourPlus(jusqua, -7);
  const ca = dedans.reduce((t, j) => t + j.ca_ht, 0);
  return {
    numero: numeroSemaine(jusqua), debut, fin, ca_ht: arrondi(ca), couverts: dedans.reduce((t, j) => t + j.couverts, 0), jours: dedans.length,
    moyenneJour: dedans.length ? Math.round(ca / dedans.length) : 0, marge: Math.round(dedans.reduce((t, j) => t + (j.marge ?? j.ca_ht * (1 - tauxMatiere / 100)), 0)),
    ca_precedent: arrondi(jours.filter((j) => j.date >= debutPrec && j.date <= finPrec).reduce((t, j) => t + j.ca_ht, 0)),
  };
}

export type MoisAnnee = { mois: string; ca_ht: number; /** null : mois en cours, à venir, ou paie pas encore connue */ resultat: number | null; clos: boolean; paie_connue: boolean };

/** Résultat d'un mois clos : CA HT moins tous les postes Pennylane (achats, équipe, charges, direction) */
export function resultatMois(caHt: number, postes: Record<string, number>): number {
  return Math.round(caHt - Object.values(postes).reduce((t, v) => t + (v ?? 0), 0));
}

/** Journées de plusieurs restaurants additionnées date par date ; la marge de chacun est calculée avec son propre taux de matière */
export function additionnerJours(parRestaurant: { jours: JourVente[]; tauxMatiere: number }[]): JourVente[] {
  const parDate = new Map<string, Required<JourVente>>();
  for (const r of parRestaurant) for (const j of r.jours) {
    const x = parDate.get(j.date) ?? { date: j.date, ca_ht: 0, ca_ttc: 0, couverts: 0, marge: 0 };
    x.ca_ht += j.ca_ht; x.ca_ttc += j.ca_ttc; x.couverts += j.couverts; x.marge += j.marge ?? j.ca_ht * (1 - r.tauxMatiere / 100);
    parDate.set(j.date, x);
  }
  return [...parDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}
