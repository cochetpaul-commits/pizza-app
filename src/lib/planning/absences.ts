/**
 * Absences vues par le planning (18/12/2026) : types, libellés et heures comptées dans le compteur.
 * Par défaut, un jour d'absence ouvré vaut le contrat divisé par les jours travaillés ; une valeur saisie
 * sur l'absence remplace ce calcul (comme dans Combo, pour ajuster un compteur). Logique pure, testée.
 */
import { ajouterJours, jourSemaine, lundiDe } from "./semaine";
import { heuresAbsence } from "./affichage";

export type TypeAbsence = { cle: string; libelle: string; court: string; aide: string };

/** Les types acceptés par la base, dans l'ordre alphabétique des libellés. */
export const TYPES_ABSENCE: TypeAbsence[] = [
  { cle: "absence_injustifiee", libelle: "Absence injustifiée", court: "Abs. injustifiée", aide: "Absence non prévenue ou non justifiée, non payée." },
  { cle: "absence_justifiee", libelle: "Absence justifiée", court: "Abs. justifiée", aide: "Absence prévenue et justifiée, non payée." },
  { cle: "accident_travail", libelle: "Accident du travail", court: "Accident travail", aide: "Arrêt à la suite d'un accident du travail ou de trajet." },
  { cle: "conge_special", libelle: "Autre congé", court: "Congé", aide: "Tout autre congé convenu avec la direction." },
  { cle: "CP", libelle: "Congé payé", court: "Congé payé", aide: "Congés payés acquis." },
  { cle: "sans_solde", libelle: "Congé sans solde", court: "Sans solde", aide: "Congé non payé, accordé à la demande du salarié." },
  { cle: "formation", libelle: "École, formation", court: "École", aide: "Jours d'école d'un apprenti ou formation sur le temps de travail : payés, comptés comme du temps de travail." },
  { cle: "evenement_familial", libelle: "Événement familial", court: "Évt familial", aide: "Mariage, naissance, décès : jours prévus par la convention." },
  { cle: "ferie", libelle: "Jour férié", court: "Férié", aide: "Jour férié chômé." },
  { cle: "maladie", libelle: "Maladie", court: "Maladie", aide: "Arrêt maladie." },
  { cle: "maternite", libelle: "Maternité", court: "Maternité", aide: "Congé de maternité ou d'adoption." },
  { cle: "paternite", libelle: "Paternité", court: "Paternité", aide: "Congé de paternité et d'accueil de l'enfant." },
  { cle: "repos_compensateur", libelle: "Repos compensateur", court: "Repos comp.", aide: "Récupération d'heures supplémentaires." },
  { cle: "retard", libelle: "Retard", court: "Retard", aide: "Heures non travaillées pour retard, non payées." },
  { cle: "RTT", libelle: "RTT", court: "RTT", aide: "Jour de réduction du temps de travail." },
  { cle: "visite_medicale", libelle: "Visite médicale", court: "Visite méd.", aide: "Visite à la médecine du travail, payée." },
];

const PAR_CLE = new Map(TYPES_ABSENCE.map((t) => [t.cle, t]));
export const libelleAbsence = (type: string) => PAR_CLE.get(type)?.libelle ?? "Absence";
export const libelleCourtAbsence = (type: string) => PAR_CLE.get(type)?.court ?? "Absence";
export const estTypeAbsence = (type: string) => PAR_CLE.has(type);

export type AbsencePlan = { date_debut: string; date_fin: string; heures?: number | null };

/** Jours ouvrés (hors jours de fermeture) d'une absence, éventuellement limités à une période. */
export function joursOuvres(absence: AbsencePlan, fermes: ReadonlySet<number>, du?: string, au?: string): string[] {
  const debut = du && du > absence.date_debut ? du : absence.date_debut;
  const fin = au && au < absence.date_fin ? au : absence.date_fin;
  const jours: string[] = [];
  for (let j = debut, garde = 0; j <= fin && garde < 800; j = ajouterJours(j, 1), garde++) {
    if (!fermes.has(jourSemaine(j))) jours.push(j);
  }
  return jours;
}

/** Calcul automatique sur toute l'absence : semaine par semaine, plafonné au contrat de chaque semaine. */
export function heuresAutomatiques(absence: AbsencePlan, contratHeures: number | null, joursContrat: number | null, fermes: ReadonlySet<number>): number {
  const parSemaine = new Map<string, number>();
  for (const j of joursOuvres(absence, fermes)) parSemaine.set(lundiDe(j), (parSemaine.get(lundiDe(j)) ?? 0) + 1);
  let total = 0;
  for (const n of parSemaine.values()) total += heuresAbsence(n, contratHeures, joursContrat);
  return Math.round(total * 100) / 100;
}

/** Heures de l'absence comptées dans la semaine qui commence le lundi donné. */
export function heuresAbsenceSemaine(absence: AbsencePlan, lundi: string, contratHeures: number | null, joursContrat: number | null, fermes: ReadonlySet<number>): number {
  const dimanche = ajouterJours(lundi, 6);
  if (absence.date_fin < lundi || absence.date_debut > dimanche) return 0;
  const dansLaSemaine = joursOuvres(absence, fermes, lundi, dimanche).length;
  if (absence.heures == null) return heuresAbsence(dansLaSemaine, contratHeures, joursContrat);
  // Valeur saisie : répartie sur les jours ouvrés de l'absence (entière si elle tient dans la semaine).
  const total = joursOuvres(absence, fermes).length;
  if (total === 0) return absence.date_debut >= lundi ? absence.heures : 0;
  return Math.round((absence.heures * dansLaSemaine / total) * 100) / 100;
}
