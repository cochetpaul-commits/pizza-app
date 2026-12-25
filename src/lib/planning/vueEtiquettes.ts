/**
 * Vue Étiquettes du planning (25/12/2026, d'après l'audit de Combo) : une ligne par étiquette utilisée dans la semaine,
 * par équipe, le midi puis le soir. Un service est rangé d'après son heure de début : un 10 h – 19 h reste au midi.
 * Les absences n'y figurent pas. Logique pure, testée.
 */
import { serviceDe } from "./controle";

export type ServiceEtiquette = { id: string; date: string; heure_debut: string; heure_fin: string };
export type InfoEtiquette = { equipe: string; etiquette: { id: string; nom: string; couleur: string } | null };
export type LigneEtiquette<S> = { cle: string; nom: string; couleur: string | null; parJour: Map<string, S[]>; services: number };
export type BlocEtiquettes<S> = { equipe: string; midi: LigneEtiquette<S>[]; soir: LigneEtiquette<S>[] };

export const SANS_ETIQUETTE = "Sans étiquette";

/**
 * `info` donne l'équipe et l'étiquette d'un service ; `ordreEquipes` l'ordre d'affichage des équipes (les autres
 * suivent, par ordre alphabétique). Les lignes sont en ordre alphabétique, « Sans étiquette » en dernier.
 */
export function vueEtiquettes<S extends ServiceEtiquette>(services: S[], info: (s: S) => InfoEtiquette, debutSoir: number, ordreEquipes: string[] = []): BlocEtiquettes<S>[] {
  const blocs = new Map<string, { midi: Map<string, LigneEtiquette<S>>; soir: Map<string, LigneEtiquette<S>> }>();
  for (const s of services) {
    const { equipe, etiquette } = info(s);
    if (!blocs.has(equipe)) blocs.set(equipe, { midi: new Map(), soir: new Map() });
    const moment = blocs.get(equipe)![serviceDe(s.heure_debut, debutSoir)];
    const cle = etiquette?.id ?? "";
    if (!moment.has(cle)) moment.set(cle, { cle, nom: etiquette?.nom ?? SANS_ETIQUETTE, couleur: etiquette?.couleur ?? null, parJour: new Map(), services: 0 });
    const ligne = moment.get(cle)!;
    ligne.parJour.set(s.date, [...(ligne.parJour.get(s.date) ?? []), s]);
    ligne.services++;
  }
  const rang = (e: string) => { const i = ordreEquipes.indexOf(e); return i < 0 ? ordreEquipes.length : i; };
  const trier = (m: Map<string, LigneEtiquette<S>>) => [...m.values()]
    .map((l) => ({ ...l, parJour: new Map([...l.parJour].map(([j, liste]) => [j, [...liste].sort((a, b) => a.heure_debut.localeCompare(b.heure_debut) || a.heure_fin.localeCompare(b.heure_fin))])) }))
    .sort((a, b) => Number(a.cle === "") - Number(b.cle === "") || a.nom.localeCompare(b.nom, "fr"));
  return [...blocs].sort(([a], [b]) => rang(a) - rang(b) || a.localeCompare(b, "fr")).map(([equipe, b]) => ({ equipe, midi: trier(b.midi), soir: trier(b.soir) }));
}
