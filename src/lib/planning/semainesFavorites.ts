import { normaliserPauses, normaliserRepas, type Pause } from "@/lib/planning/pauses";
import { ajouterJours, dureeBruteMinutes, formatDuree, jourSemaine, seChevauchent, type ShiftPlan } from "@/lib/planning/semaine";

/**
 * Semaines favorites (18/12/2026, demande de Paul : « carrément faire des shifts à la semaine ») : la semaine type
 * d'une personne, gardée sous un nom et réappliquée à n'importe qui sur n'importe quelle semaine.
 */
export const CLE_SEMAINES_FAVORITES = "planning_semaines_favorites";
/** jour : 0 = lundi … 6 = dimanche */
export type ShiftFavori = { jour: number; debut: string; fin: string; pause: number; pauses: Pause[]; repas: string[]; poste_id: string | null };
export type SemaineFavorite = { nom: string; shifts: ShiftFavori[] };

const HEURE = /^\d{2}:\d{2}$/;
const hm = (t: unknown) => String(t ?? "").slice(0, 5);

export function normaliserSemainesFavorites(v: unknown): SemaineFavorite[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((x) => {
    const o = (x ?? {}) as Record<string, unknown>;
    const nom = String(o.nom ?? "").trim().slice(0, 40);
    const shifts = (Array.isArray(o.shifts) ? o.shifts : []).flatMap((y) => {
      const s = (y ?? {}) as Record<string, unknown>;
      const jour = Number(s.jour), debut = hm(s.debut), fin = hm(s.fin);
      if (!Number.isInteger(jour) || jour < 0 || jour > 6 || !HEURE.test(debut) || !HEURE.test(fin) || debut === fin) return [];
      return [{ jour, debut, fin, pause: Math.max(0, Number(s.pause) || 0), pauses: normaliserPauses(s.pauses), repas: normaliserRepas(s.repas), poste_id: s.poste_id ? String(s.poste_id) : null }];
    }).sort((a, b) => a.jour - b.jour || a.debut.localeCompare(b.debut));
    return nom && shifts.length ? [{ nom, shifts }] : [];
  });
}

/** La semaine d'une personne, telle qu'elle est planifiée, devient un modèle. */
export function semaineDepuisShifts(nom: string, shifts: ShiftPlan[], lundi: string): SemaineFavorite | null {
  const dimanche = ajouterJours(lundi, 6);
  const liste = shifts.filter((s) => s.date >= lundi && s.date <= dimanche).map((s) => ({
    jour: (jourSemaine(s.date) + 6) % 7, debut: hm(s.heure_debut), fin: hm(s.heure_fin), pause: s.pause_minutes ?? 0,
    pauses: normaliserPauses(s.pauses), repas: normaliserRepas(s.repas), poste_id: s.poste_id ?? null,
  }));
  return normaliserSemainesFavorites([{ nom, shifts: liste }])[0] ?? null;
}

export type ShiftACreer = { date: string; heure_debut: string; heure_fin: string; pause_minutes: number; pauses: Pause[]; repas: string[]; poste_id: string | null };
export type JourSaute = { date: string; raison: "fermé" | "absence" | "déjà planifié" };

/**
 * Ce qu'il faut créer pour appliquer le modèle à une personne sur une semaine. On saute, sans rien écraser,
 * les jours fermés, les jours d'absence validée et les shifts qui chevaucheraient un shift existant.
 */
export function appliquerSemaine(fav: SemaineFavorite, lundi: string, c: { fermes: Set<number>; absent: (date: string) => boolean; existants: Pick<ShiftPlan, "date" | "heure_debut" | "heure_fin">[] }): { creations: ShiftACreer[]; sautes: JourSaute[] } {
  const creations: ShiftACreer[] = [], sautes: JourSaute[] = [];
  for (const s of fav.shifts) {
    const date = ajouterJours(lundi, s.jour);
    const ligne: ShiftACreer = { date, heure_debut: `${s.debut}:00`, heure_fin: `${s.fin}:00`, pause_minutes: s.pause, pauses: s.pauses, repas: s.repas, poste_id: s.poste_id };
    if (c.fermes.has(jourSemaine(date))) sautes.push({ date, raison: "fermé" });
    else if (c.absent(date)) sautes.push({ date, raison: "absence" });
    else if ([...c.existants, ...creations].some((x) => x.date === date && seChevauchent(x, ligne))) sautes.push({ date, raison: "déjà planifié" });
    else creations.push(ligne);
  }
  return { creations, sautes };
}

/** « 5 jours · 39 h » */
export function resumeSemaine(fav: SemaineFavorite): string {
  const jours = new Set(fav.shifts.map((s) => s.jour)).size;
  const h = fav.shifts.reduce((t, s) => t + (dureeBruteMinutes(s.debut, s.fin) - s.pause) / 60, 0);
  return `${jours} jour${jours > 1 ? "s" : ""} · ${formatDuree(h)}`;
}
