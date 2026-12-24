import { decalerJour, minutes, type Reservation, type StatutResa } from "@/lib/reservations";
import { maintenantParis } from "@/lib/reservationsPublic";

/**
 * Le temps passé à table (24/12/2026, demande de Paul) : l'instant où chaque réservation est passée à « Assis », gardé le
 * temps du service. Règles pures ; la lecture et l'écriture sont dans src/app/api/reservations/assises.ts.
 */
export type Assises = Record<string, string>;
/** Au-delà, l'instant est oublié : il ne sert qu'à l'écran du service */
const GARDE_MS = 36 * 3600 * 1000;
/** Une table n'est pas occupée si longtemps : un état jamais remis à « Terminé » ne montre plus de temps */
const MAX_MINUTES = 12 * 60;
/** Jusqu'à cette heure, le service de la veille n'est pas fini */
const FIN_DE_NUIT = "05:00";
export const aTable = (s: StatutResa): boolean => s === "assise" || s === "addition";

/** La valeur enregistrée, nettoyée : les instants illisibles ou trop vieux s'en vont */
export function lireAssises(brut: unknown, maintenant: Date): Assises {
  const sortie: Assises = {};
  if (!brut || typeof brut !== "object" || Array.isArray(brut)) return sortie;
  for (const [id, le] of Object.entries(brut)) {
    const t = typeof le === "string" ? Date.parse(le) : NaN;
    if (Number.isFinite(t) && maintenant.getTime() - t < GARDE_MS) sortie[id] = le as string;
  }
  return sortie;
}

/**
 * Ce que devient l'instant quand l'état change ; null : rien à écrire. Seul le passage à « Assis » le note, depuis un état
 * d'avant l'installation : l'addition, un retour à « Assis » ou « Terminé » repris gardent le premier. Un instant n'est jamais
 * effacé en quittant la table (l'écran ne le montre plus) : `reprise`, le bouton « Annuler » après un mauvais appui, le
 * retrouve. Un autre jour que celui du service, l'état est une correction : aucun instant n'est noté.
 */
export function suivreAssise(assises: Assises, r: { id: string; jour: string; statut: StatutResa; avant: StatutResa | null; reprise: boolean }, maintenant: Date): Assises | null {
  if (r.statut !== "assise" || r.reprise || (r.avant && (aTable(r.avant) || r.avant === "terminee"))) return null;
  const paris = maintenantParis(maintenant);
  if (r.jour !== paris.jour && !(paris.heure < FIN_DE_NUIT && r.jour === decalerJour(paris.jour, -1))) return null;
  return { ...assises, [r.id]: maintenant.toISOString() };
}

/** Minutes passées à table, à l'heure de Paris de l'écran ; null si personne n'est à table ou si l'instant manque */
export function minutesATable(r: Pick<Reservation, "statut" | "assise_le">, instant: { jour: string; heure: string }): number | null {
  if (!aTable(r.statut) || !r.assise_le) return null;
  const d = new Date(r.assise_le);
  if (Number.isNaN(d.getTime())) return null;
  const debut = maintenantParis(d), jours = Math.round((Date.parse(instant.jour) - Date.parse(debut.jour)) / 864e5);
  const n = jours * 1440 + minutes(instant.heure) - minutes(debut.heure);
  // L'horloge d'une tablette peut retarder un peu sur celle du serveur
  return n > MAX_MINUTES || n < -10 ? null : Math.max(0, n);
}
/** « 12 min », « 1h36 » ; null : rien à montrer */
export function tempsATable(r: Pick<Reservation, "statut" | "assise_le">, instant: { jour: string; heure: string }): string | null {
  const n = minutesATable(r, instant);
  if (n == null) return null;
  return n < 60 ? `${n} min` : `${Math.floor(n / 60)}h${String(n % 60).padStart(2, "0")}`;
}
