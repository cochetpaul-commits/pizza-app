/**
 * Grille du planning (23/12/2026) : bandes d'absence continues sur plusieurs jours, ordre des personnes
 * choisi par le responsable, heures par jour et par équipe.
 */
export type AbsenceGrille = { id: string; employe_id: string; date_debut: string; date_fin: string; statut: string; type: string };
export type Segment<A extends AbsenceGrille> = { absence: A; debut: boolean; longueur: number; total: number };

const jourSuivant = (d: string) => { const x = new Date(`${d}T12:00:00Z`); x.setUTCDate(x.getUTCDate() + 1); return x.toISOString().slice(0, 10); };
/** Nombre de jours de calendrier d'une absence, bornes comprises */
export function joursCalendaires(a: { date_debut: string; date_fin: string }): number {
  return Math.max(1, Math.round((Date.parse(`${a.date_fin}T12:00:00Z`) - Date.parse(`${a.date_debut}T12:00:00Z`)) / 86400000) + 1);
}
export const libelleJours = (n: number) => `${String(n).replace(".", ",")} jour${n > 1 ? "s" : ""}`;

/**
 * Pour chaque jour affiché, l'absence de la personne ce jour-là. `debut` marque le premier jour affiché de l'absence :
 * c'est lui qui porte la bande, longue de `longueur` jours. Les autres jours ne font que réserver la place.
 */
export function segmentsAbsence<A extends AbsenceGrille>(absences: A[], employeId: string, jours: string[]): Map<string, Segment<A>> {
  const r = new Map<string, Segment<A>>();
  const siennes = absences.filter((a) => a.employe_id === employeId);
  let precedent: { id: string; jour: string } | null = null;
  for (const j of jours) {
    // Une absence validée passe devant une demande en attente le même jour
    const a = siennes.filter((x) => x.date_debut <= j && x.date_fin >= j).sort((x, y) => Number(y.statut === "valide") - Number(x.statut === "valide"))[0];
    if (!a) { precedent = null; continue; }
    const suite = precedent !== null && precedent.id === a.id && jourSuivant(precedent.jour) === j;
    r.set(j, { absence: a, debut: !suite, longueur: 1, total: joursCalendaires(a) });
    if (suite) { for (let k = jours.indexOf(j) - 1; k >= 0; k--) { const s = r.get(jours[k]); if (!s || s.absence.id !== a.id) break; if (s.debut) { s.longueur++; break; } } }
    precedent = { id: a.id, jour: j };
  }
  return r;
}

/** Range les personnes selon l'ordre choisi ; celles qui n'y figurent pas viennent après, par nom. */
export function trierSelonOrdre<T extends { id: string; nom: string }>(liste: T[], ordre: string[]): T[] {
  const rang = new Map(ordre.map((id, i) => [id, i]));
  return [...liste].sort((a, b) => (rang.get(a.id) ?? 1e9) - (rang.get(b.id) ?? 1e9) || a.nom.localeCompare(b.nom, "fr"));
}

/** Monte ou descend une personne d'un cran dans son équipe, et rend l'ordre complet à enregistrer. */
export function deplacerDansOrdre(idsEquipe: string[], ordre: string[], id: string, sens: -1 | 1): string[] {
  const i = idsEquipe.indexOf(id), k = i + sens;
  if (i < 0 || k < 0 || k >= idsEquipe.length) return ordre;
  const equipe = [...idsEquipe];
  [equipe[i], equipe[k]] = [equipe[k], equipe[i]];
  const autres = ordre.filter((x) => !equipe.includes(x));
  return [...autres, ...equipe];
}
export const CLE_ORDRE = "planning_ordre";
export const normaliserOrdre = (v: unknown): string[] => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string"))] : []);
