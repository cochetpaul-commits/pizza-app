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

/** Restauration rapide (Piccola Mia) : les colonnes de l'export Combo du 01/12 au 11/12/2026. 25 % puis 50 %, heures de nuit majorées, coupure. */
export const COLONNES_SYNTHESE_RAPIDE = ["Nom", "Prénom", "Matricule", "SIRET Établissement", "Contrat", "Date d'entrée", "Date de sortie", "Poste", "Mutuelle", "Heures contrat hebdo.", "Heures contrat mensuel", "Dont heures supp. 25.0% (au contrat)", "Dont heures supp. 50.0% (au contrat)", "Nouveau solde Repos Compensateur", "Nouveau solde Récup. Jours Fériés", "Solde RTT à la fin de la période", "Salaire de base", "Salaire horaire brut (extra)", "Note transport", "Heures planifiées de travail", "Heures travaillées", "Total jours travaillés", "Heures manquantes au contrat", "Heures normales", "Heures complém. 10.0%", "Heures complém. 25.0%", "Heures supp. 25.0% (hors contrat)", "Heures supp. 50.0% (hors contrat)", "Heures majorées de nuit 10.0%", "Heures majorées de nuit 30.0%", "Heures travaillées majorées (jours fériés)", "Solde de modulation", "Jours fériés chômés (h)", "Congé payé (j)", "RTT", "Repos compensateur (h)", "Repos compensateur planifiés à venir (h)", "Repos Compensateur à payer", "Récupération jours féries (h)", "Repos compensateur de nuit", "Repos compensateur d'habillement", "Évènement familial (j)", "Rentrée scolaire (j)", "Formation (h)", "Visite médicale (h)", "Délégation CSE (h)", "Arrêt maladie (h)", "Accident du travail (h)", "Accident de trajet (h)", "Maladie professionnelle (h)", "Congé maternité (h)", "Congé pathologique prénatal (h)", "Congé paternité (h)", "Congé parental d'éducation (h)", "Congé supplémentaire de naissance (h)", "Chômage partiel (h)", "Entrée / Sortie (h)", "Retard (h)", "Absence injustifiée - Non payé (h)", "Absence justifiée - Non payé (h)", "Mise à pied conservatoire (h)", "Mise à pied disciplinaire (h)", "Jours fériés chômés (h)", "Congé sans solde (h)", "Congé de présence parentale (h)", "Repas: avantage en nature", "Repas: indemnité", "Repas: titre restaurant", "Repas: prime panier", "Coupure"] as const;
export const GROUPES_SYNTHESE_RAPIDE: [number, number, string][] = [[0, 18, "Données collaborateurs"], [19, 22, "Total heures"], [23, 31, "Détail heures hors contrat"], [32, 45, "Absences rémunérées"], [46, 55, "Absences indemnisées"], [56, 64, "Absences non rémunérées"], [65, 69, "Autres éléments variables"]];
export const miseEnPage = (rapide: boolean): { colonnes: readonly string[]; groupes: [number, number, string][] } => (rapide ? { colonnes: COLONNES_SYNTHESE_RAPIDE, groupes: GROUPES_SYNTHESE_RAPIDE } : { colonnes: COLONNES_SYNTHESE, groupes: GROUPES_SYNTHESE });
/** Colonnes que la ligne TOTAL n'additionne pas : identité, contrat hebdomadaire, soldes, salaires. */
const SANS_TOTAL = new Set<string>(["Nom", "Prénom", "Matricule", "SIRET Établissement", "Contrat", "Date d'entrée", "Date de sortie", "Poste", "Mutuelle", "Heures contrat hebdo.", "Nouveau solde Repos Compensateur", "Nouveau solde Récup. Jours Fériés", "Solde RTT à la fin de la période", "Salaire de base", "Salaire horaire brut (extra)", "Note transport"]);

/** Motif d'absence de l'appli → colonne de la synthèse (index) et libellé de la feuille Absences. */
const ABSENCES: Record<string, [string, string]> = {
  ferie: ["Jours fériés chômés (h)", "Jours fériés chômés"], CP: ["Congé payé (j)", "Congé payé"], RTT: ["RTT", "RTT"], repos_compensateur: ["Repos compensateur (h)", "Repos compensateur"], evenement_familial: ["Évènement familial (j)", "Évènement familial"],
  formation: ["Formation (h)", "Formation"], visite_medicale: ["Visite médicale (h)", "Visite médicale"], maladie: ["Arrêt maladie (h)", "Arrêt maladie"], accident_travail: ["Accident du travail (h)", "Accident du travail"], maternite: ["Congé maternité (h)", "Congé maternité"], paternite: ["Congé paternité (h)", "Congé paternité"],
  retard: ["Retard (h)", "Retard"], absence_injustifiee: ["Absence injustifiée - Non payé (h)", "Absence injustifiée - Non payé"], absence_justifiee: ["Absence justifiée - Non payé (h)", "Absence justifiée - Non payé"], sans_solde: ["Congé sans solde (h)", "Congé sans solde"],
};
const REPAS: [string, string][] = [["AN", "Repas: avantage en nature"], ["IR", "Repas: indemnité"], ["TR", "Repas: titre restaurant"], ["PP", "Repas: prime panier"]];

/** Heures supplémentaires déjà comprises dans un contrat de plus de 35 h, par mois (39 h → 17,33 h à 10 %). */
export function heuresSupAuContrat(hebdo: number | null, rapide = false): { mensuel: number | null; s10: number; s20: number; s50: number } {
  if (!hebdo) return { mensuel: null, s10: 0, s20: 0, s50: 0 };
  // Restauration rapide : 25 % de 35 à 43 h (porté par la première colonne), puis 50 %
  if (rapide) { const mr = (h: number) => r2((Math.max(0, h) * 52) / 12); return { mensuel: mr(hebdo), s10: mr(Math.min(hebdo, 43) - 35), s20: 0, s50: mr(hebdo - 43) }; }
  const m = (h: number) => r2((Math.max(0, h) * 52) / 12);
  return { mensuel: m(hebdo), s10: m(Math.min(hebdo, 39) - 35), s20: m(Math.min(hebdo, 43) - 39), s50: m(hebdo - 43) };
}

/** `rapide` : restauration rapide (25 % puis 50 %), avec les colonnes de la synthèse Combo de Piccola Mia. */
export function feuillesComptables(lignes: LigneComptable[], rapide = false): { evp: Cellule[][]; absences: Cellule[][]; synthese: Cellule[][] } {
  const tri = [...lignes].sort((a, b) => a.f.nom.localeCompare(b.f.nom, "fr") || a.f.prenom.localeCompare(b.f.prenom, "fr"));
  const evp: Cellule[][] = [["Nom", "Prénom", "Matricule", "Code", "Valeur", "Date début", "Date fin"]];
  const absences: Cellule[][] = [["Nom", "Prénom", "Matricule", "Code", "Rang", "Date début", "Date fin", "Valeur", "Unité"]];
  const { colonnes, groupes } = miseEnPage(rapide);
  const col = (libelle: string) => colonnes.indexOf(libelle);
  const synthese: Cellule[][] = [colonnes.map((_, i) => groupes.find((g) => g[0] === i)?.[2] ?? null), [...colonnes]];

  for (const { v, f } of tri) {
    const qui: Cellule[] = [f.nom.toUpperCase(), f.prenom, v.matricule];
    const variable = (code: string, n: number) => { if (n > 0.004) evp.push([...qui, code, r2(n), fr(v.du), fr(v.au)]); };
    for (const [cle, libelle] of REPAS) variable(libelle, v.repasNature[cle] ?? 0);
    variable("Heures complém. 10.0%", v.comp10); variable("Heures complém. 25.0%", v.comp25);
    variable("Heures supp. 10.0% (hors contrat)", v.hs10); variable("Heures supp. 20.0% (hors contrat)", v.hs20); variable("Heures supp. 25.0% (hors contrat)", v.hs25); variable("Heures supp. 50.0% (hors contrat)", v.hs50);

    const rangs = new Map<string, number>();
    for (const a of v.absences) {
      const libelle = ABSENCES[a.type]?.[1] ?? a.libelle;
      const rang = (rangs.get(libelle) ?? 0) + 1; rangs.set(libelle, rang);
      absences.push([...qui, libelle, rang, fr(a.du), fr(a.au), a.valeur, a.unite]);
    }

    const c = heuresSupAuContrat(f.forfait ? null : f.heuresHebdo, rapide);
    const ligne: Cellule[] = colonnes.map(() => null);
    const poser = (libelle: string, x: Cellule) => { const i = col(libelle); if (i >= 0) ligne[i] = x; };
    [f.nom.toUpperCase(), f.prenom, v.matricule, f.siret, f.forfait ? `${f.contrat} (forfait jour)` : f.contrat, fr(f.entree), fr(f.sortie), f.poste].forEach((x, i) => { ligne[i] = x || null; });
    if (v.soldeRepos != null) poser("Nouveau solde Repos Compensateur", v.soldeRepos);
    poser("Heures contrat hebdo.", f.forfait ? null : f.heuresHebdo); poser("Heures contrat mensuel", c.mensuel);
    if (rapide) { poser("Dont heures supp. 25.0% (au contrat)", ou(c.s10)); poser("Dont heures supp. 50.0% (au contrat)", ou(c.s50)); }
    else { poser("Dont heures supp. 10.0% (au contrat)", ou(c.s10)); poser("Dont heures supp. 20.0% (au contrat)", ou(c.s20)); poser("Dont heures supp. 50.0% (au contrat)", ou(c.s50)); }
    poser("Heures planifiées de travail", ou(v.planifiees)); poser("Heures travaillées", ou(v.heures)); poser("Total jours travaillés", v.jours || null); poser("Heures manquantes au contrat", ou(v.manquantes));
    poser("Heures complém. 10.0%", ou(v.comp10)); poser("Heures complém. 25.0%", ou(v.comp25));
    if (rapide) poser("Heures supp. 25.0% (hors contrat)", ou(v.hs25)); else { poser("Heures supp. 10.0% (hors contrat)", ou(v.hs10)); poser("Heures supp. 20.0% (hors contrat)", ou(v.hs20)); }
    poser("Heures supp. 50.0% (hors contrat)", ou(v.hs50));
    for (const a of v.absences) { const i = ABSENCES[a.type] ? col(ABSENCES[a.type][0]) : -1; if (i >= 0) ligne[i] = r2(Number(ligne[i] ?? 0) + a.valeur); }
    for (const [cle, libelle] of REPAS) poser(libelle, v.repasNature[cle] || null);
    synthese.push(ligne);
  }

  const total: Cellule[] = colonnes.map((libelle, i) => {
    if (i === 1) return "TOTAL";
    if (SANS_TOTAL.has(libelle)) return null;
    const s = synthese.slice(2).reduce((t, l) => t + (typeof l[i] === "number" ? (l[i] as number) : 0), 0);
    return s ? r2(s) : null;
  });
  synthese.push(total);
  return { evp, absences, synthese };
}

/** Motifs d'absence que le classeur ne sait pas ranger dans une colonne de la synthèse. */
export const absencesHorsSynthese = (lignes: LigneComptable[]) => [...new Set(lignes.flatMap((l) => l.v.absences.filter((a) => !ABSENCES[a.type]).map((a) => a.libelle)))];
