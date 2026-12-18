/**
 * Badgeuse (18/12/2026) : quel service pointer, et dans quel sens. Le pointage remplit les heures réelles du shift ;
 * il ne valide rien : le responsable relit et valide dans le volet du shift.
 */
export type ShiftPointage = {
  id: string; date: string; heure_debut: string; heure_fin: string; statut: string | null;
  heures_reelles_debut: string | null; heures_reelles_fin: string | null;
};
export type ActionPointage = "arrivee" | "depart";
export type EtatPointage = {
  /** le service concerné, ou null s'il n'y a rien à pointer */
  shift: ShiftPointage | null;
  action: ActionPointage | null;
  /** phrase affichée sous le titre */
  message: string;
};

const hm = (t: string | null | undefined) => (t ?? "").slice(0, 5);
const minutes = (t: string) => { const [h, m] = hm(t).split(":").map(Number); return (h || 0) * 60 + (m || 0); };
const passeMinuit = (s: ShiftPointage) => minutes(s.heure_fin) <= minutes(s.heure_debut);

/** Date et heure de Paris, pour ne pas dépendre du fuseau du serveur. */
export function maintenantParis(d = new Date()): { jour: string; heure: string; veille: string } {
  const jour = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris" }).format(d);
  const heure = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(d);
  const v = new Date(`${jour}T12:00:00Z`); v.setUTCDate(v.getUTCDate() - 1);
  return { jour, heure, veille: v.toISOString().slice(0, 10) };
}

/**
 * Le service à pointer. Dans l'ordre : un service commencé et pas terminé (y compris celui de la veille qui passe
 * minuit) → départ ; sinon le service du jour pas encore pointé le plus proche de l'heure → arrivée.
 */
export function etatPointage(shifts: ShiftPointage[], jour: string, heure: string, veille: string): EtatPointage {
  const utiles = shifts.filter((s) => s.statut !== "brouillon");
  const ouvert = utiles
    .filter((s) => s.statut !== "validé" && s.heures_reelles_debut && !s.heures_reelles_fin)
    .filter((s) => s.date === jour || (s.date === veille && passeMinuit(s) && minutes(heure) < 6 * 60))
    .sort((a, b) => (a.date + a.heure_debut).localeCompare(b.date + b.heure_debut))
    .pop();
  if (ouvert) return { shift: ouvert, action: "depart", message: `Arrivée pointée à ${hm(ouvert.heures_reelles_debut)}.` };
  const duJour = utiles.filter((s) => s.date === jour);
  if (!duJour.length) return { shift: null, action: null, message: "Aucun service publié pour toi aujourd'hui." };
  const aPointer = duJour.filter((s) => s.statut !== "validé" && !s.heures_reelles_debut);
  if (!aPointer.length) {
    const dernier = [...duJour].sort((a, b) => a.heure_debut.localeCompare(b.heure_debut)).pop()!;
    return { shift: dernier, action: null, message: dernier.heures_reelles_fin ? `Service terminé, départ pointé à ${hm(dernier.heures_reelles_fin)}.` : "Service déjà validé par ton responsable." };
  }
  const n = minutes(heure);
  const proche = [...aPointer].sort((a, b) => Math.abs(minutes(a.heure_debut) - n) - Math.abs(minutes(b.heure_debut) - n))[0];
  return { shift: proche, action: "arrivee", message: `Service prévu de ${hm(proche.heure_debut)} à ${hm(proche.heure_fin)}.` };
}

/** Écart entre l'heure pointée et l'heure prévue, en minutes (positif = en retard à l'arrivée, ou parti après l'heure). */
export function ecartPointage(prevu: string, pointe: string): number {
  let e = minutes(pointe) - minutes(prevu);
  if (e > 720) e -= 1440;
  if (e < -720) e += 1440;
  return e;
}
