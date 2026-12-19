/**
 * Indisponibilités des salariés (19/12/2026) : « je ne peux pas travailler » un jour de la semaine (chaque semaine)
 * ou à une date précise, toute la journée ou sur une plage horaire. Logique pure.
 */
export type Indisponibilite = {
  id: string; employe_id: string; etablissement_id?: string;
  /** 0 dimanche … 6 samedi, pour une indisponibilité de chaque semaine */
  jour_semaine: number | null;
  /** AAAA-MM-JJ, pour une date précise */
  date: string | null;
  heure_debut: string | null; heure_fin: string | null; note: string | null;
};
export const INDISPO_COLONNES = "id, employe_id, etablissement_id, jour_semaine, date, heure_debut, heure_fin, note";

const JOURS = ["dimanches", "lundis", "mardis", "mercredis", "jeudis", "vendredis", "samedis"];
const hm = (t: string | null) => (t ?? "").slice(0, 5);
const min = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const jourDe = (date: string) => new Date(`${date}T12:00:00Z`).getUTCDay();

/** L'indisponibilité vaut-elle ce jour-là ? */
export const concerne = (i: Indisponibilite, date: string) => (i.date ? i.date === date : i.jour_semaine === jourDe(date));

/** Celles d'une personne pour un jour. */
export function indisposDuJour(liste: Indisponibilite[], employeId: string, date: string): Indisponibilite[] {
  return liste.filter((i) => i.employe_id === employeId && concerne(i, date));
}

/** « toute la journée » ou « 18:00 – 23:00 » */
export const plageIndispo = (i: Indisponibilite) => (i.heure_debut && i.heure_fin ? `${hm(i.heure_debut)} – ${hm(i.heure_fin)}` : "toute la journée");

/** « Tous les mardis, toute la journée » · « Le 24/12/2026, 18:00 – 23:00 » */
export function resumeIndispo(i: Indisponibilite): string {
  const quand = i.date ? `Le ${i.date.slice(8, 10)}/${i.date.slice(5, 7)}/${i.date.slice(0, 4)}` : `Tous les ${JOURS[i.jour_semaine ?? 0]}`;
  return `${quand}, ${plageIndispo(i)}`;
}

/** Un service de `debut` à `fin` tombe-t-il sur cette indisponibilité (le même jour) ? */
export function gene(i: Indisponibilite, debut: string, fin: string): boolean {
  if (!i.heure_debut || !i.heure_fin) return true;
  const d = min(debut); let f = min(fin); if (f <= d) f += 1440;
  const a = min(i.heure_debut); let b = min(i.heure_fin); if (b <= a) b += 1440;
  return d < b && a < f;
}

/** Ordre d'affichage : les récurrentes du lundi au dimanche, puis les dates. Les dates passées sont retirées. */
export function aAfficher(liste: Indisponibilite[], aujourdhui: string): Indisponibilite[] {
  const rang = (i: Indisponibilite) => (i.date ? `1${i.date}` : `0${((i.jour_semaine ?? 0) + 6) % 7}`) + hm(i.heure_debut);
  return liste.filter((i) => !i.date || i.date >= aujourdhui).sort((x, y) => rang(x).localeCompare(rang(y)));
}

export type SaisieIndispo = { mode: "semaine" | "date"; jour_semaine: number; date: string; journee: boolean; heure_debut: string; heure_fin: string; note: string };
/** Ce qui manque à une saisie, ou null si elle est complète. */
export function problemeSaisie(s: SaisieIndispo, aujourdhui: string): string | null {
  if (s.mode === "date" && !/^\d{4}-\d{2}-\d{2}$/.test(s.date)) return "Choisis la date.";
  if (s.mode === "date" && s.date < aujourdhui) return "Cette date est passée.";
  if (!s.journee && (!s.heure_debut || !s.heure_fin || s.heure_debut === s.heure_fin)) return "Indique une heure de début et une heure de fin différentes.";
  return null;
}
/** La ligne à enregistrer. */
export function ligneSaisie(s: SaisieIndispo): Pick<Indisponibilite, "jour_semaine" | "date" | "heure_debut" | "heure_fin" | "note"> {
  return { jour_semaine: s.mode === "semaine" ? s.jour_semaine : null, date: s.mode === "date" ? s.date : null, heure_debut: s.journee ? null : s.heure_debut, heure_fin: s.journee ? null : s.heure_fin, note: s.note.trim() || null };
}
