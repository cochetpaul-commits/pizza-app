/**
 * Messages envoyés aux salariés à la publication du planning (18/12/2026). Logique pure, testée.
 */
import { ajouterJours, numeroSemaine } from "./semaine";

const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const jourMois = (d: string) => `${Number(d.slice(8, 10))} ${MOIS[Number(d.slice(5, 7)) - 1]}`;

export type ShiftPublie = { id: string; employe_id: string; statut: string };
export type AvisPublication = { employe_id: string; titre: string; corps: string; lien: string };

/**
 * Un avis par personne dont au moins un shift vient d'être publié. « Modifié » si elle avait déjà
 * des shifts publiés cette semaine-là, « publié » sinon.
 */
export function avisPublication(semaine: ShiftPublie[], publies: string[], lundi: string, etablissement: string): AvisPublication[] {
  const ids = new Set(publies);
  const parPersonne = new Map<string, { nouveaux: number; dejaPublies: number }>();
  for (const s of semaine) {
    const c = parPersonne.get(s.employe_id) ?? { nouveaux: 0, dejaPublies: 0 };
    if (ids.has(s.id)) c.nouveaux++;
    else if (s.statut !== "brouillon") c.dejaPublies++;
    parPersonne.set(s.employe_id, c);
  }
  const periode = `semaine ${numeroSemaine(lundi)}, du ${jourMois(lundi)} au ${jourMois(ajouterJours(lundi, 6))}`;
  const avis: AvisPublication[] = [];
  for (const [employe_id, c] of parPersonne) {
    if (c.nouveaux === 0) continue;
    const modifie = c.dejaPublies > 0;
    avis.push({
      employe_id,
      titre: modifie ? "Ton planning a changé" : "Ton planning est publié",
      corps: `${etablissement} · ${periode} : ${c.nouveaux} shift${c.nouveaux > 1 ? "s" : ""} ${modifie ? `modifié${c.nouveaux > 1 ? "s" : ""} ou ajouté${c.nouveaux > 1 ? "s" : ""}` : `à voir`}.`,
      lien: `/mon-planning?semaine=${lundi}`,
    });
  }
  return avis;
}
