import { ajouterJours } from "@/lib/planning/semaine";

/**
 * Publier ou dépublier plusieurs semaines, pour certaines équipes (24/12/2026).
 * Pur calcul : quels services sont concernés, semaine par semaine, selon les équipes cochées.
 */
export type ShiftCourt = { id: string; employe_id: string; date: string; statut: string };
export type ResumeSemaine = { lundi: string; aPublier: string[]; publies: string[]; valides: number };

/** Les lundis de `n` semaines à partir de `lundi`. */
export const lundisSuivants = (lundi: string, n: number): string[] => Array.from({ length: n }, (_, i) => ajouterJours(lundi, i * 7));

/**
 * `equipeParEmploye` : équipe connue de chaque personne. Une personne sans équipe connue (ancien salarié, renfort
 * d'un autre établissement) n'est comptée que si toutes les équipes sont cochées ET que le compte peut tout gérer.
 */
export function resumerSemaines(shifts: ShiftCourt[], lundis: string[], equipeParEmploye: ReadonlyMap<string, string>, equipesChoisies: ReadonlySet<string>, inclureSansEquipe: boolean): ResumeSemaine[] {
  return lundis.map((lundi) => {
    const dimanche = ajouterJours(lundi, 6);
    const r: ResumeSemaine = { lundi, aPublier: [], publies: [], valides: 0 };
    for (const s of shifts) {
      if (s.date < lundi || s.date > dimanche) continue;
      const equipe = equipeParEmploye.get(s.employe_id);
      if (equipe === undefined ? !inclureSansEquipe : !equipesChoisies.has(equipe)) continue;
      if (s.statut === "brouillon") r.aPublier.push(s.id);
      else if (s.statut === "publié") r.publies.push(s.id);
      else if (s.statut === "validé") r.valides++;
    }
    return r;
  });
}
