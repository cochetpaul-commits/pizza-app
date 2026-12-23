import type { VariablesPaie } from "@/lib/planning/exportPaie";

/**
 * Export comptable (18/12/2026) : le classeur que le cabinet reçoit pour préparer la paie, aux mêmes trois feuilles
 * et aux mêmes colonnes que celui de Combo (Éléments variables de paie, Absences, Synthèse).
 * Les colonnes de salaire, de mutuelle et de soldes (repos compensateur, RTT, récupération) restent vides :
 * l'appli ne lit pas les salaires ici et ne calcule pas encore ces soldes.
 */
export type Cellule = string | number | null;
export type FicheComptable = { nom: string; prenom: string; siret: string | null; contrat: string; entree: string | null; sortie: string | null; poste: string | null; heuresHebdo: number | null; forfait: boolean };
export type LigneComptable = { v: VariablesPaie; f: FicheComptable };

const fr = (j: string | null) => (j ? `${j.slice(8, 10)}/${j.slice(5, 7)}/${j.slice(0, 4)}` : "");
const r2 = (n: number) => Math.round(n * 100) / 100;
const ou = (n: number): Cellule => (n > 0.004 ? r2(n) : null);

export const COLONNES_SYNTHESE = ["Nom", "Prénom", "Matricule", "SIRET Établissement", "Contrat", "Date d'entrée", "Date de sortie", "Poste", "Mutuelle", "Heures contrat hebdo.", "Heures contrat mensuel", "Dont heures supp. 10.0% (au contrat)", "Dont heures supp. 20.0% (au contrat)", "Dont heures supp. 50.0% (au contrat)", "Nouveau solde Repos Compensateur", "Nouveau solde Récup. Jours Fériés", "Solde RTT à la fin de la période", "Salaire de base", "Salaire horaire brut (extra)", "Note transport", "Heures planifiées de travail", "Heures travaillées", "Total jours travaillés", "Heures manquantes au contrat", "Heures normales", "Heures complém. 10.0%", "Heures complém. 25.0%", "Heures supp. 10.0% (hors contrat)", "Heures supp. 20.0% (hors contrat)", "Heures supp. 50.0% (hors contrat)", "Heures travaillées majorées (jours fériés)", "Solde de modulation", "Jours fériés chômés (h)", "Congé payé (j)", "RTT", "Repos compensateur (h)", "Repos compensateur planifiés à venir (h)", "Repos Compensateur à payer", "Récupération jours féries (h)", "Repos compensateur de nuit", "Repos compensateur d'habillement", "Évènement familial (j)", "Rentrée scolaire (j)", "Formation (h)", "Visite médicale (h)", "Délégation CSE (h)", "Arrêt maladie (h)", "Accident du travail (h)", "Accident de trajet (h)", "Maladie professionnelle (h)", "Congé maternité (h)", "Congé pathologique prénatal (h)", "Congé paternité (h)", "Congé parental d'éducation (h)", "Congé supplémentaire de naissance (h)", "Chômage partiel (h)", "Entrée / Sortie (h)", "Retard (h)", "Absence injustifiée - Non payé (h)", "Absence justifiée - Non payé (h)", "Mise à pied conservatoire (h)", "Mise à pied disciplinaire (h)", "Jours fériés chômés (h)", "Congé sans solde (h)", "Congé de présence parentale (h)", "Repas: avantage en nature", "Repas: indemnité", "Repas: titre restaurant", "Repas: prime panier"] as const;
/** Groupes de la première ligne : [première colonne, dernière colonne, titre]. */
export const GROUPES_SYNTHESE: [number, number, string][] = [[0, 19, "Données collaborateurs"], [20, 23, "Total heures"], [24, 31, "Détail heures hors contrat"], [32, 45, "Absences rémunérées"], [46, 55, "Absences indemnisées"], [56, 64, "Absences non rémunérées"], [65, 68, "Autres éléments variables"]];

/** Motif d'absence de l'appli → colonne de la synthèse (index) et libellé de la feuille Absences. */
const ABSENCES: Record<string, [number, string]> = {
  ferie: [32, "Jours fériés chômés"], CP: [33, "Congé payé"], RTT: [34, "RTT"], repos_compensateur: [35, "Repos compensateur"], evenement_familial: [41, "Évènement familial"],
  formation: [43, "Formation"], visite_medicale: [44, "Visite médicale"], maladie: [46, "Arrêt maladie"], accident_travail: [47, "Accident du travail"], maternite: [50, "Congé maternité"], paternite: [52, "Congé paternité"],
  retard: [57, "Retard"], absence_injustifiee: [58, "Absence injustifiée - Non payé"], absence_justifiee: [59, "Absence justifiée - Non payé"], sans_solde: [63, "Congé sans solde"],
};
const REPAS: [string, number, string][] = [["AN", 65, "Repas: avantage en nature"], ["IR", 66, "Repas: indemnité"], ["TR", 67, "Repas: titre restaurant"], ["PP", 68, "Repas: prime panier"]];

/** Heures supplémentaires déjà comprises dans un contrat de plus de 35 h, par mois (39 h → 17,33 h à 10 %). */
export function heuresSupAuContrat(hebdo: number | null, rapide = false): { mensuel: number | null; s10: number; s20: number; s50: number } {
  if (!hebdo) return { mensuel: null, s10: 0, s20: 0, s50: 0 };
  // Restauration rapide : 25 % de 35 à 43 h (porté par la première colonne), puis 50 %
  if (rapide) { const mr = (h: number) => r2((Math.max(0, h) * 52) / 12); return { mensuel: mr(hebdo), s10: mr(Math.min(hebdo, 43) - 35), s20: 0, s50: mr(hebdo - 43) }; }
  const m = (h: number) => r2((Math.max(0, h) * 52) / 12);
  return { mensuel: m(hebdo), s10: m(Math.min(hebdo, 39) - 35), s20: m(Math.min(hebdo, 43) - 39), s50: m(hebdo - 43) };
}

/** `rapide` : restauration rapide (25 % puis 50 %). Les colonnes « 10.0% » de la synthèse deviennent « 25.0% », les colonnes « 20.0% » restent vides. */
export function feuillesComptables(lignes: LigneComptable[], rapide = false): { evp: Cellule[][]; absences: Cellule[][]; synthese: Cellule[][] } {
  const tri = [...lignes].sort((a, b) => a.f.nom.localeCompare(b.f.nom, "fr") || a.f.prenom.localeCompare(b.f.prenom, "fr"));
  const evp: Cellule[][] = [["Nom", "Prénom", "Matricule", "Code", "Valeur", "Date début", "Date fin"]];
  const absences: Cellule[][] = [["Nom", "Prénom", "Matricule", "Code", "Rang", "Date début", "Date fin", "Valeur", "Unité"]];
  const synthese: Cellule[][] = [COLONNES_SYNTHESE.map((_, i) => GROUPES_SYNTHESE.find((g) => g[0] === i)?.[2] ?? null), COLONNES_SYNTHESE.map((c) => (rapide ? c.replace("supp. 10.0%", "supp. 25.0%") : c))];

  for (const { v, f } of tri) {
    const qui: Cellule[] = [f.nom.toUpperCase(), f.prenom, v.matricule];
    const variable = (code: string, n: number) => { if (n > 0.004) evp.push([...qui, code, r2(n), fr(v.du), fr(v.au)]); };
    for (const [cle, , libelle] of REPAS) variable(libelle, v.repasNature[cle] ?? 0);
    variable("Heures complém. 10.0%", v.comp10); variable("Heures complém. 25.0%", v.comp25);
    variable("Heures supp. 10.0% (hors contrat)", v.hs10); variable("Heures supp. 20.0% (hors contrat)", v.hs20); variable("Heures supp. 25.0% (hors contrat)", v.hs25); variable("Heures supp. 50.0% (hors contrat)", v.hs50);

    const rangs = new Map<string, number>();
    for (const a of v.absences) {
      const libelle = ABSENCES[a.type]?.[1] ?? a.libelle;
      const rang = (rangs.get(libelle) ?? 0) + 1; rangs.set(libelle, rang);
      absences.push([...qui, libelle, rang, fr(a.du), fr(a.au), a.valeur, a.unite]);
    }

    const c = heuresSupAuContrat(f.forfait ? null : f.heuresHebdo, rapide);
    const ligne: Cellule[] = COLONNES_SYNTHESE.map(() => null);
    const poser = (i: number, x: Cellule) => { ligne[i] = x; };
    [f.nom.toUpperCase(), f.prenom, v.matricule, f.siret, f.forfait ? `${f.contrat} (forfait jour)` : f.contrat, fr(f.entree), fr(f.sortie), f.poste].forEach((x, i) => poser(i, x || null));
    poser(9, f.forfait ? null : f.heuresHebdo); poser(10, c.mensuel); poser(11, ou(c.s10)); poser(12, ou(c.s20)); poser(13, ou(c.s50));
    poser(20, ou(v.planifiees)); poser(21, ou(v.heures)); poser(22, v.jours || null); poser(23, ou(v.manquantes));
    poser(25, ou(v.comp10)); poser(26, ou(v.comp25)); poser(27, ou(rapide ? v.hs25 : v.hs10)); poser(28, ou(rapide ? 0 : v.hs20)); poser(29, ou(v.hs50));
    for (const a of v.absences) { const col = ABSENCES[a.type]?.[0]; if (col != null) poser(col, r2(Number(ligne[col] ?? 0) + a.valeur)); }
    for (const [cle, col] of REPAS) poser(col, v.repasNature[cle] || null);
    synthese.push(ligne);
  }

  const total: Cellule[] = COLONNES_SYNTHESE.map((_, i) => {
    if (i === 1) return "TOTAL";
    if (i < 10 || (i >= 14 && i <= 19)) return null;
    const s = synthese.slice(2).reduce((t, l) => t + (typeof l[i] === "number" ? (l[i] as number) : 0), 0);
    return s ? r2(s) : null;
  });
  synthese.push(total);
  return { evp, absences, synthese };
}

/** Motifs d'absence que le classeur ne sait pas ranger dans une colonne de la synthèse. */
export const absencesHorsSynthese = (lignes: LigneComptable[]) => [...new Set(lignes.flatMap((l) => l.v.absences.filter((a) => !ABSENCES[a.type]).map((a) => a.libelle)))];
