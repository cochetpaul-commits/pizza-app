/**
 * Comparaison d'une semaine entre Combo et le planning de l'appli (18/12/2026), personne par personne :
 * contrat, heures planifiées, absences. Sert à vérifier que l'appli compte comme Combo avant de s'en
 * passer. Logique pure, testée.
 */
import { formatDuree } from "./semaine";

export type CoteCombo = { contrat: number | null; planifie: number; absenceJours: number; absenceHeuresSaisies: number | null };
export type CoteAppli = { contrat: number | null; planifie: number; absenceJours: number; absenceHeures: number; ecart: number | null };
export type EntreeCombo = CoteCombo & { cle: string; nom: string; employe_id: string | null };
export type EntreeAppli = CoteAppli & { employe_id: string; nom: string; absenceHeuresSaisies: number | null };

export type LigneComparaison = {
  cle: string;
  nom: string;
  combo: CoteCombo | null;
  appli: CoteAppli | null;
  differences: string[];
};
export type Comparaison = { lignes: LigneComparaison[]; identiques: number; differents: number };

const proche = (a: number, b: number) => Math.abs(a - b) < 0.02;
const jours = (n: number) => `${String(n).replace(".", ",")} j`;
const h = (n: number | null) => (n == null ? "aucun" : formatDuree(n));

export function comparer(combo: EntreeCombo[], appli: EntreeAppli[]): Comparaison {
  const parEmploye = new Map(appli.map((a) => [a.employe_id, a]));
  const vus = new Set<string>();
  const lignes: LigneComparaison[] = [];

  for (const c of combo) {
    const a = c.employe_id ? parEmploye.get(c.employe_id) ?? null : null;
    if (a) vus.add(a.employe_id);
    const actif = c.planifie > 0 || c.absenceJours > 0;
    const differences: string[] = [];
    if (!c.employe_id) {
      if (!actif) continue;
      differences.push("Dans Combo, mais sans fiche employé dans l'appli.");
    } else if (!a) {
      if (!actif) continue;
      differences.push("Dans Combo, mais sa fiche n'est pas rattachée à cet établissement dans l'appli.");
    } else {
      if (!actif && a.planifie === 0 && a.absenceJours === 0 && (c.contrat == null || a.contrat == null || proche(c.contrat, a.contrat))) continue;
      if (c.contrat != null && (a.contrat == null || !proche(c.contrat, a.contrat))) differences.push(`Contrat : ${h(c.contrat)} dans Combo, ${h(a.contrat)} dans l'appli.`);
      if (!proche(c.planifie, a.planifie)) differences.push(`Planifié : ${formatDuree(c.planifie)} dans Combo, ${formatDuree(a.planifie)} dans l'appli.`);
      if (!proche(c.absenceJours, a.absenceJours)) differences.push(`Absence : ${jours(c.absenceJours)} dans Combo, ${jours(a.absenceJours)} dans l'appli.`);
      if (c.absenceHeuresSaisies != null && (a.absenceHeuresSaisies == null || !proche(c.absenceHeuresSaisies, a.absenceHeuresSaisies)))
        differences.push(`Heures d'absence saisies dans Combo (${formatDuree(c.absenceHeuresSaisies)}) : l'appli compte ${formatDuree(a.absenceHeures)}.`);
    }
    lignes.push({
      cle: c.cle, nom: a?.nom ?? c.nom,
      combo: { contrat: c.contrat, planifie: c.planifie, absenceJours: c.absenceJours, absenceHeuresSaisies: c.absenceHeuresSaisies },
      appli: a ? { contrat: a.contrat, planifie: a.planifie, absenceJours: a.absenceJours, absenceHeures: a.absenceHeures, ecart: a.ecart } : null,
      differences,
    });
  }

  for (const a of appli) {
    if (vus.has(a.employe_id) || (a.planifie === 0 && a.absenceJours === 0)) continue;
    lignes.push({
      cle: a.employe_id, nom: a.nom, combo: null,
      appli: { contrat: a.contrat, planifie: a.planifie, absenceJours: a.absenceJours, absenceHeures: a.absenceHeures, ecart: a.ecart },
      differences: ["Planifié ou absent dans l'appli, mais rien dans Combo cette semaine."],
    });
  }

  lignes.sort((x, y) => Number(y.differences.length > 0) - Number(x.differences.length > 0) || x.nom.localeCompare(y.nom, "fr"));
  const differents = lignes.filter((l) => l.differences.length > 0).length;
  return { lignes, identiques: lignes.length - differents, differents };
}

/** Semaine ISO d'un lundi, au format de Combo (« 2026-W51 »). */
export function semaineIso(lundi: string): string {
  const jeudi = new Date(`${lundi}T12:00:00Z`);
  jeudi.setUTCDate(jeudi.getUTCDate() + 3);
  const annee = jeudi.getUTCFullYear();
  const premier = new Date(Date.UTC(annee, 0, 4, 12));
  const lundiUn = new Date(premier);
  lundiUn.setUTCDate(premier.getUTCDate() - ((premier.getUTCDay() + 6) % 7));
  const n = Math.round((new Date(`${lundi}T12:00:00Z`).getTime() - lundiUn.getTime()) / (7 * 86_400_000)) + 1;
  return `${annee}-W${String(n).padStart(2, "0")}`;
}
