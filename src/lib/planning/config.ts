/**
 * Configuration du planning par établissement (18/12/2026) : jours et services d'ouverture, shifts types.
 * Stockée dans etablissement_params (clés ci-dessous). Logique pure, testable.
 */

export type Service = { nom: string; debut: string; fin: string };
export type JourOuverture = { ouvert: boolean; services: Service[] };
/** Clé : jour de la semaine façon JavaScript, 0 dimanche … 6 samedi */
export type Horaires = Record<number, JourOuverture>;
import { normaliserPauses, normaliserRepas, type Pause } from "./pauses";

/**
 * Shift favori : des horaires tout prêts, proposés en un toucher. Il peut être réservé à une équipe ou à
 * une étiquette, et porter sa pause (durée libre ou pauses à heure fixe) et ses repas.
 */
export type ShiftType = {
  nom: string; debut: string; fin: string; equipe: string | null;
  /** Étiquette posée avec le favori (identifiant du poste), ou null */
  poste_id?: string | null;
  /** Durée de pause en minutes ; null : celle proposée par les réglages */
  pause?: number | null;
  pauses?: Pause[];
  repas?: string[];
};

export const CLE_HORAIRES = "planning_horaires";
export const CLE_SHIFTS_TYPES = "planning_shifts_types";
/** Ordre d'affichage : lundi en premier */
export const ORDRE_JOURS = [1, 2, 3, 4, 5, 6, 0];
export const NOMS_JOURS = ["Dimanche", "Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi"];
/** Couleurs proposées pour les équipes et les étiquettes (palette de la charte) */
export const PALETTE = ["#0F4C81", "#2D6A4F", "#A47864", "#6667AB", "#DD4124", "#E2583E", "#009473", "#B163A3", "#955251", "#7BC4C4", "#F0C05A", "#5F4B8B", "#88B04B", "#939597"];

const HEURE = /^([01]\d|2[0-3]):[0-5]\d$/;
const SERVICES_DEFAUT: Service[] = [{ nom: "Midi", debut: "12:00", fin: "14:30" }, { nom: "Soir", debut: "19:00", fin: "22:30" }];

export const serviceValide = (s: { nom: string; debut: string; fin: string }) => s.nom.trim().length > 0 && HEURE.test(s.debut) && HEURE.test(s.fin) && s.debut !== s.fin;

export function horairesParDefaut(joursFermeture: number[]): Horaires {
  const fermes = new Set(joursFermeture);
  return Object.fromEntries(ORDRE_JOURS.map((j) => [j, { ouvert: !fermes.has(j), services: fermes.has(j) ? [] : SERVICES_DEFAUT.map((s) => ({ ...s })) }]));
}

/** Remet une valeur enregistrée (ou absente) en forme : sept jours, services valides seulement */
export function normaliserHoraires(valeur: unknown, joursFermeture: number[]): Horaires {
  const defaut = horairesParDefaut(joursFermeture);
  if (!valeur || typeof valeur !== "object") return defaut;
  const v = valeur as Record<string, Partial<JourOuverture> | undefined>;
  return Object.fromEntries(ORDRE_JOURS.map((j) => {
    const brut = v[String(j)];
    if (!brut) return [j, defaut[j]];
    const services = (Array.isArray(brut.services) ? brut.services : []).filter((s) => s && serviceValide(s)).map((s) => ({ nom: s.nom.trim(), debut: s.debut, fin: s.fin }));
    return [j, { ouvert: brut.ouvert !== false, services }];
  }));
}

export const joursFermes = (h: Horaires): number[] => ORDRE_JOURS.filter((j) => !h[j]?.ouvert).sort((a, b) => a - b);

export function normaliserShiftsTypes(valeur: unknown): ShiftType[] {
  if (!Array.isArray(valeur)) return [];
  return valeur.filter((s) => s && typeof s === "object" && serviceValide(s as ShiftType)).map((s) => {
    const t = s as ShiftType;
    const pause = typeof t.pause === "number" && t.pause >= 0 ? Math.round(t.pause) : null;
    return { nom: t.nom.trim(), debut: t.debut, fin: t.fin, equipe: t.equipe || null, poste_id: t.poste_id || null, pause, pauses: normaliserPauses(t.pauses), repas: normaliserRepas(t.repas) };
  });
}

/**
 * Les favoris à proposer pour une personne : ceux de son équipe et ceux de toutes les équipes, ceux qui
 * portent l'étiquette donnée en premier, puis par ordre alphabétique.
 */
export function favorisPour(types: ShiftType[], equipe: string | null, posteId: string | null): ShiftType[] {
  return types
    .filter((t) => !t.equipe || !equipe || t.equipe === equipe)
    .sort((a, b) => Number(!!posteId && b.poste_id === posteId) - Number(!!posteId && a.poste_id === posteId) || Number(b.equipe === equipe) - Number(a.equipe === equipe) || a.nom.localeCompare(b.nom, "fr"));
}

/** Résumé d'une journée : « Midi 12:00 – 14:30 · Soir 19:00 – 22:30 » ou « Fermé » */
export function resumeJour(j: JourOuverture | undefined): string {
  if (!j || !j.ouvert) return "Fermé";
  return j.services.length ? j.services.map((s) => `${s.nom} ${s.debut} – ${s.fin}`).join(" · ") : "Ouvert, horaires à préciser";
}
