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
/** Note posée sur un service créé par un pointage sans service prévu. */
export const NOTE_SANS_SERVICE = "Pointé sans service prévu";
/** Fin provisoire d'un service créé au pointage : 4 h après l'arrivée, remplacée par l'heure du départ. */
export function finProvisoire(heure: string): string {
  const t = (minutes(heure) + 240) % 1440;
  return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`;
}

export function etatPointage(shifts: ShiftPointage[], jour: string, heure: string, veille: string, sansService = false): EtatPointage {
  const utiles = shifts.filter((s) => s.statut !== "brouillon");
  const ouvert = utiles
    .filter((s) => s.statut !== "validé" && s.heures_reelles_debut && !s.heures_reelles_fin)
    .filter((s) => s.date === jour || (s.date === veille && passeMinuit(s) && minutes(heure) < 6 * 60))
    .sort((a, b) => (a.date + a.heure_debut).localeCompare(b.date + b.heure_debut))
    .pop();
  if (ouvert) return { shift: ouvert, action: "depart", message: `Arrivée pointée à ${hm(ouvert.heures_reelles_debut)}.` };
  const duJour = utiles.filter((s) => s.date === jour);
  if (!duJour.length) return sansService
    ? { shift: null, action: "arrivee", message: "Aucun service prévu pour toi aujourd'hui : ton arrivée sera signalée à ton responsable." }
    : { shift: null, action: null, message: "Aucun service publié pour toi aujourd'hui." };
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

/** Retard à partir duquel un commentaire est demandé : au-delà de la tolérance de l'établissement, et de 5 minutes au moins. */
export function retardACommenter(prevu: string, pointe: string, tolerance: number): boolean {
  return ecartPointage(prevu, pointe) > Math.max(5, tolerance);
}

/* ── Pointage depuis le téléphone : contrôle de position (18/12/2026) ── */
export const CLE_POINTAGE = "planning_pointage";
export const RAYON_DEFAUT = 150;
/** Position du restaurant et rayon accepté autour, en mètres. Absent = pas de pointage au téléphone. */
export type ReglagePointage = { lat: number; lng: number; rayon: number };

export function normaliserReglagePointage(v: unknown): ReglagePointage | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const lat = Number(o.lat), lng = Number(o.lng);
  if (o.lat == null || o.lng == null || !Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  const r = Number(o.rayon);
  return { lat, lng, rayon: Number.isFinite(r) && r >= 30 ? Math.min(Math.round(r), 2000) : RAYON_DEFAUT };
}

/** Distance à vol d'oiseau, en mètres. */
export function distanceMetres(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat), dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return Math.round(2 * 6371000 * Math.asin(Math.sqrt(h)));
}

/**
 * La position du téléphone est-elle acceptée ? On tolère l'imprécision annoncée par le téléphone, plafonnée à 100 m :
 * au-delà, la position est trop floue pour prouver quoi que ce soit.
 */
export function positionAcceptee(reglage: ReglagePointage, lat: number, lng: number, precision: number | null): { ok: boolean; distance: number } {
  const distance = distanceMetres(reglage, { lat, lng });
  const marge = Math.min(Math.max(Number(precision) || 0, 0), 100);
  return { ok: distance <= reglage.rayon + marge, distance };
}
