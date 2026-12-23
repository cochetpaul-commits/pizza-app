/**
 * Pauses à heure choisie et repas d'un shift (18/12/2026). Une pause horodatée doit tenir dans le shift
 * (y compris quand il finit après minuit) et ne pas en chevaucher une autre ; `pause_minutes` reste le
 * total déduit des heures. Un repas porte sa nature, celle des réglages de l'établissement par défaut.
 * Logique pure, testée.
 */
export type Pause = { debut: string; fin: string };

const HEURE = /^\d{2}:\d{2}$/;
const min = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
/** Minutes écoulées depuis le début du shift (un horaire d'après minuit compte sur le lendemain). */
const depuis = (t: string, debutShift: string) => (min(t) - min(debutShift) + 1440) % 1440;

export function normaliserPauses(valeur: unknown): Pause[] {
  if (!Array.isArray(valeur)) return [];
  return valeur
    .filter((p): p is Pause => !!p && typeof p === "object" && typeof (p as Pause).debut === "string" && typeof (p as Pause).fin === "string")
    .map((p) => ({ debut: p.debut.slice(0, 5), fin: p.fin.slice(0, 5) }))
    .filter((p) => HEURE.test(p.debut) && HEURE.test(p.fin));
}

/** Total des pauses en minutes. */
export function minutesPauses(pauses: Pause[]): number {
  return pauses.reduce((t, p) => t + (HEURE.test(p.debut) && HEURE.test(p.fin) ? (min(p.fin) - min(p.debut) + 1440) % 1440 : 0), 0);
}

/** Ce qui cloche dans les pauses d'un shift, ou null. */
export function problemePauses(pauses: Pause[], debutShift: string, finShift: string): string | null {
  if (pauses.length === 0) return null;
  const duree = depuis(finShift, debutShift) || 1440;
  const plages: [number, number][] = [];
  for (const p of pauses) {
    if (!HEURE.test(p.debut) || !HEURE.test(p.fin)) return "Indique l'heure de début et de fin de chaque pause.";
    const a = depuis(p.debut, debutShift);
    const b = depuis(p.fin, debutShift);
    if (p.debut === p.fin || b <= a) return "Une pause doit finir après son début, dans les horaires du shift.";
    if (b > duree) return "Une pause dépasse les horaires du shift.";
    plages.push([a, b]);
  }
  plages.sort((x, y) => x[0] - y[0]);
  for (let i = 1; i < plages.length; i++) if (plages[i][0] < plages[i - 1][1]) return "Deux pauses se chevauchent.";
  return null;
}

/** Durée d'une pause en minutes. */
export const dureePause = (p: Pause) => (HEURE.test(p.debut) && HEURE.test(p.fin) ? (min(p.fin) - min(p.debut) + 1440) % 1440 : 0);

/** La même pause avec une autre durée : son début ne bouge pas, sa fin suit. */
export function avecDuree(p: Pause, minutes: number): Pause {
  if (!HEURE.test(p.debut)) return p;
  const f = (min(p.debut) + Math.max(0, Math.round(minutes))) % 1440;
  return { debut: p.debut, fin: `${String(Math.floor(f / 60)).padStart(2, "0")}:${String(f % 60).padStart(2, "0")}` };
}

/** Une pause de 30 minutes placée au milieu du shift, pour préremplir « Ajouter une pause ». */
export function pauseProposeeAuMilieu(debutShift: string, finShift: string, minutes = 30): Pause {
  const duree = depuis(finShift, debutShift) || 1440;
  const depart = Math.max(0, Math.round((duree - minutes) / 2 / 15) * 15);
  const hm = (m: number) => `${String(Math.floor(((min(debutShift) + m) % 1440) / 60)).padStart(2, "0")}:${String((min(debutShift) + m) % 60).padStart(2, "0")}`;
  return { debut: hm(depart), fin: hm(Math.min(duree, depart + minutes)) };
}

export type NatureRepas = { cle: string; libelle: string; aide: string };

/** Les natures de repas, les mêmes que dans les réglages de l'établissement, par ordre alphabétique. */
export const NATURES_REPAS: NatureRepas[] = [
  { cle: "AN", libelle: "Avantage en nature", aide: "Repas fourni gratuitement : soumis à cotisations." },
  { cle: "IR", libelle: "Indemnité repas", aide: "Repas non fourni : indemnité compensatrice versée." },
  { cle: "PP", libelle: "Prime de panier", aide: "Indemnité forfaitaire pour un repas pris à l'extérieur." },
  { cle: "TR", libelle: "Titre-restaurant", aide: "Un titre-restaurant pour ce service." },
];
const NATURES = new Map(NATURES_REPAS.map((n) => [n.cle, n]));
export const libelleRepas = (cle: string) => NATURES.get(cle)?.libelle ?? "Repas";
export const normaliserRepas = (valeur: unknown): string[] => (Array.isArray(valeur) ? valeur.filter((r): r is string => typeof r === "string" && NATURES.has(r)) : []);

/** « 1 repas (avantage en nature) », « 2 repas » quand les natures diffèrent. */
export function resumeRepas(repas: string[]): string | null {
  if (repas.length === 0) return null;
  const memes = repas.every((r) => r === repas[0]);
  return `${repas.length} repas${memes ? ` (${libelleRepas(repas[0]).toLowerCase()})` : ""}`;
}
