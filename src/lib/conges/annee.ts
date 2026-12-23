/**
 * Vue annuelle des congés (24/12/2026) : pour une personne, quels jours de l'année sont pris par une absence.
 * Pur calcul, sans accès à la base : sert au tableau « Vue de l'année » de la page Congés.
 */
export type AbsenceAnnee = { employe_id: string; type: string; date_debut: string; date_fin: string; statut: string };
export type JourAnnee = { type: string; enAttente: boolean };

const iso = (d: Date) => d.toISOString().slice(0, 10);
export const joursDuMois = (annee: number, mois: number) => new Date(Date.UTC(annee, mois + 1, 0)).getUTCDate();

/** Familles de couleur (code neutre de la charte) : une seule source pour la légende et les cases. */
export type Famille = "conge" | "repos" | "arret" | "ecole" | "autre";
export function familleAbsence(type: string): Famille {
  if (type === "CP" || type === "conge_special" || type === "sans_solde" || type === "evenement_familial") return "conge";
  if (type === "RTT" || type === "repos_compensateur" || type === "ferie") return "repos";
  if (type === "maladie" || type === "accident_travail" || type === "maternite" || type === "paternite") return "arret";
  if (type === "formation") return "ecole";
  return "autre";
}

/**
 * Jours de l'année couverts, par personne : `resultat.get(employe_id)?.get("2027-03-14")`.
 * Les demandes refusées ne comptent pas. Une absence validée l'emporte sur une demande en attente le même jour.
 */
export function joursAbsentsAnnee(absences: AbsenceAnnee[], annee: number): Map<string, Map<string, JourAnnee>> {
  const debutAn = `${annee}-01-01`, finAn = `${annee}-12-31`;
  const res = new Map<string, Map<string, JourAnnee>>();
  for (const a of absences) {
    if (a.statut === "refuse" || a.statut === "annule") continue;
    if (!a.date_debut || !a.date_fin || a.date_fin < debutAn || a.date_debut > finAn) continue;
    const du = a.date_debut < debutAn ? debutAn : a.date_debut, au = a.date_fin > finAn ? finAn : a.date_fin;
    const enAttente = a.statut === "en_attente";
    let m = res.get(a.employe_id);
    if (!m) { m = new Map(); res.set(a.employe_id, m); }
    for (let d = new Date(`${du}T00:00:00Z`); iso(d) <= au; d.setUTCDate(d.getUTCDate() + 1)) {
      const cle = iso(d), deja = m.get(cle);
      if (!deja || (deja.enAttente && !enAttente)) m.set(cle, { type: a.type, enAttente });
    }
  }
  return res;
}

/** Nombre de jours de calendrier couverts dans l'année, validés et en attente. */
export function totauxAnnee(jours: Map<string, JourAnnee> | undefined): { valides: number; enAttente: number } {
  let valides = 0, enAttente = 0;
  for (const j of jours?.values() ?? []) { if (j.enAttente) enAttente++; else valides++; }
  return { valides, enAttente };
}
