import { FREQUENCES, frequenceClient, type CleFrequence } from "@/lib/reservationsFrequence";
import { niveauClient, type NiveauHabitue } from "@/lib/reservationsNiveaux";
import { ID_AUTRES, cleEtiquette, rangerEtiquettes, type CatalogueEtiquettes } from "@/lib/reservationsEtiquettes";

/**
 * Le fichier clients en chiffres (25/12/2026, demande de Paul) : les meilleurs clients, combien de clients par statut et
 * par fréquence, et les étiquettes posées par l'équipe. Tout le fichier, visites reprises de l'ancien outil comprises :
 * ces visites n'ont pas de date, le classement ne peut donc pas suivre la période choisie en haut de la page.
 * Du calcul seulement, ni écran ni base (testé dans __tests__/reservationsStatsClients.test.ts).
 */
export type FicheStat = { id: string; importees: number; importeLe: string | null; bloque: boolean; etiquettes: readonly string[]; /** Les jours de ses venues notées dans le cahier */ jours: readonly string[] };
export type MeilleurStat = { id: string; visites: number; derniere: string | null; frequence: CleFrequence | null };
export type StatsFichier = {
  total: number; bloques: number;
  meilleurs: MeilleurStat[];
  /** Un nombre par statut réglé, dans l'ordre des seuils ; `aucun` : pas encore au premier */
  statuts: { nom: string; clients: number }[]; aucun: number;
  frequences: { cle: CleFrequence; clients: number }[]; frequenceInconnue: number;
  /** Clients portant au moins une étiquette, et le détail par catégorie (la plus portée d'abord) */
  avecEtiquette: number; etiquettes: { categorie: string; nom: string; clients: number; liste: { nom: string; clients: number }[] }[];
};
export const MEILLEURS_MAX = 30;

export function statsFichier(fiches: readonly FicheStat[], niveaux: readonly NiveauHabitue[], catalogue: CatalogueEtiquettes, aujourdhui: string): StatsFichier {
  const parStatut = new Map(niveaux.map((n) => [n.nom, 0])), parFrequence = new Map<CleFrequence, number>(), memoire = new Map<string, CleFrequence | null>();
  const parEtiquette = new Map<string, { nom: string; clients: number }>(), tous: (MeilleurStat & { bloque: boolean })[] = [];
  let aucun = 0, frequenceInconnue = 0, avecEtiquette = 0, bloques = 0;
  for (const f of fiches) {
    const importees = Math.max(0, f.importees), visites = importees + f.jours.length, n = niveauClient(niveaux, visites);
    if (n) parStatut.set(n.nom, (parStatut.get(n.nom) ?? 0) + 1); else aucun++;
    // Des milliers de fiches reprises n'ont aucune venue datée : même nombre de visites, même jour de reprise, même réponse
    const k = f.jours.length === 0 ? `${importees}|${f.importeLe?.slice(0, 10) ?? ""}` : null;
    let frequence = k === null ? undefined : memoire.get(k);
    if (frequence === undefined) { frequence = frequenceClient({ jours: f.jours, importees, importeLe: f.importeLe, aujourdhui }); if (k !== null) memoire.set(k, frequence); }
    if (frequence) parFrequence.set(frequence, (parFrequence.get(frequence) ?? 0) + 1); else frequenceInconnue++;
    // La même étiquette écrite deux fois sur une fiche ne compte qu'un client
    const siennes = new Map(f.etiquettes.filter((e) => e.trim()).map((e) => [cleEtiquette(e), e.trim()]));
    if (siennes.size > 0) avecEtiquette++;
    for (const [c, nom] of siennes) { const e = parEtiquette.get(c); if (e) e.clients++; else parEtiquette.set(c, { nom, clients: 1 }); }
    if (f.bloque) bloques++;
    if (visites > 0) tous.push({ id: f.id, visites, derniere: f.jours.reduce<string | null>((m, j) => (m && m > j ? m : j), null), frequence, bloque: f.bloque });
  }
  // À visites égales, le plus récemment vu d'abord ; l'identifiant fixe l'ordre d'une lecture à l'autre
  const meilleurs = tous.filter((c) => !c.bloque).sort((a, b) => b.visites - a.visites || (b.derniere ?? "").localeCompare(a.derniere ?? "") || a.id.localeCompare(b.id))
    .slice(0, MEILLEURS_MAX).map(({ id, visites, derniere, frequence }) => ({ id, visites, derniere, frequence }));
  const compter = (nom: string) => parEtiquette.get(cleEtiquette(nom)) ?? { nom, clients: 0 };
  const etiquettes = rangerEtiquettes(catalogue, [...parEtiquette.values()].map((e) => e.nom)).map(({ categorie, etiquettes: noms }) => {
    const liste = noms.map((nom) => ({ nom, clients: compter(nom).clients })).sort((a, b) => b.clients - a.clients || a.nom.localeCompare(b.nom, "fr"));
    return { categorie: categorie.id, nom: categorie.nom, clients: liste.reduce((s, e) => s + e.clients, 0), liste };
  }).sort((a, b) => Number(a.categorie === ID_AUTRES) - Number(b.categorie === ID_AUTRES) || b.clients - a.clients);
  return {
    total: fiches.length, bloques, meilleurs, statuts: niveaux.map((n) => ({ nom: n.nom, clients: parStatut.get(n.nom) ?? 0 })), aucun,
    frequences: FREQUENCES.map((cle) => ({ cle, clients: parFrequence.get(cle) ?? 0 })), frequenceInconnue, avecEtiquette, etiquettes,
  };
}
