import { afficherTelephone } from "@/lib/reservations";

/**
 * La notification d'un appel quand l'application est fermée (25/12/2026, décision de Paul relue par la Sécurité).
 * Elle s'affiche sur l'écran verrouillé, avant le code de l'appareil : elle porte le nom et le numéro de qui appelle,
 * son statut et sa fréquence (ajoutés à la demande de Paul le 25/12/2026), et rien d'autre : ni allergie, ni
 * « client bloqué », ni « déjà pas venu », ni étiquette, ni nombre de venues.
 * Elle ne part que vers les appareils où un responsable l'a demandée, un par un : jamais vers tous les téléphones
 * de l'équipe d'office.
 */
export const CLE_APPAREILS = "reservations_appels_appareils";
export const APPAREILS_MAX = 30;
/** Deux postes qui sonnent pour le même numéro dans ce délai font un seul appel, donc une seule notification */
export const MEME_APPEL_SECONDES = 90;

export type AppareilAppel = { compte: string; empreinte: string; le: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i, EMPREINTE = /^[0-9a-f]{64}$/;

/** La liste enregistrée, nettoyée : tout ce qui n'a pas la bonne forme est laissé de côté */
export function lireAppareils(brut: unknown): AppareilAppel[] {
  const liste = brut && typeof brut === "object" && Array.isArray((brut as { appareils?: unknown }).appareils) ? (brut as { appareils: unknown[] }).appareils : [];
  const vus = new Set<string>(), rendu: AppareilAppel[] = [];
  for (const a of liste) {
    if (!a || typeof a !== "object") continue;
    const { compte, empreinte, le } = a as Record<string, unknown>;
    if (typeof compte !== "string" || !UUID.test(compte) || typeof empreinte !== "string" || !EMPREINTE.test(empreinte)) continue;
    const cle = `${compte}/${empreinte}`;
    if (vus.has(cle)) continue;
    vus.add(cle);
    rendu.push({ compte, empreinte, le: typeof le === "string" ? le.slice(0, 30) : "" });
  }
  return rendu.slice(0, APPAREILS_MAX);
}

export const avecAppareil = (liste: readonly AppareilAppel[], a: AppareilAppel): AppareilAppel[] | null => {
  const sans = liste.filter((x) => !(x.compte === a.compte && x.empreinte === a.empreinte));
  return sans.length >= APPAREILS_MAX ? null : [...sans, a];
};
export const sansAppareil = (liste: readonly AppareilAppel[], compte: string, empreinte: string): AppareilAppel[] =>
  liste.filter((x) => !(x.compte === compte && x.empreinte === empreinte));

/** Parmi les lignes récentes du même numéro, la première qui a sonné : c'est elle seule qui prévient */
export function premierQuiSonne(lignes: readonly { appel_id: string; sonne_le: string }[], appel: string): boolean {
  if (lignes.length === 0) return true;
  const premiere = [...lignes].sort((a, b) => a.sonne_le.localeCompare(b.sonne_le) || a.appel_id.localeCompare(b.appel_id))[0];
  return premiere.appel_id === appel;
}

/** Le nom, le numéro, le statut et la fréquence, rien d'autre */
export function texteAlerte(qui: { nom: string; prenom: string | null; statut?: string | null; frequence?: string | null } | null, telephone: string, essai = false): { title: string; body: string } {
  const nom = qui ? [qui.prenom, qui.nom].map((x) => (x ?? "").trim()).filter(Boolean).join(" ").slice(0, 80) : "";
  return { title: `${essai ? "Essai : " : ""}${nom ? `${nom} appelle` : "Appel entrant"}`, body: [afficherTelephone(telephone), qui?.statut, qui?.frequence].map((x) => (x ?? "").trim().slice(0, 40)).filter(Boolean).join(" · ") };
}
