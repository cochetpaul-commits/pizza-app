import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { absentEnBase } from "./courriel";
import { lireJournalDe } from "./journal";

/**
 * Les colonnes d'une réservation telles que le cahier les reçoit, partagées par les routes du cahier. Le jeton du lien
 * de suivi n'y est JAMAIS. Les trois colonnes de la proposition d'horaire (migration « reservations_messages ») se
 * lisent en plus quand la base les porte : tant qu'elle ne les porte pas, la lecture se refait sans elles et le
 * cahier marche comme avant.
 */
export const COLONNES = "id, jour, heure, service, couverts, nom, prenom, civilite, pris_par, jardin_souhaite, telephone, email, zone, table_label, statut, origine, notes, client_id, created_at";
export const COLONNES_PROPOSITION = "proposition_jour, proposition_heure, proposition_le";
export const CLES_PROPOSITION = ["proposition_jour", "proposition_heure", "proposition_le"] as const;
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const MIGRATION_ABSENTE = "Cette fonction attend une mise à jour de la base de données (« reservations_messages »), pas encore appliquée. Rien n'est envoyé ni enregistré.";

type Reponse = { error: { code?: string; message?: string } | null };
/**
 * Fait une lecture ou une écriture qui rend des lignes de réservation, avec les colonnes de la proposition ; si la
 * base ne les connaît pas encore, la refait sans elles. Une écriture refusée pour une colonne inconnue n'a rien écrit :
 * la refaire ne l'écrit pas deux fois.
 */
export async function avecProposition<R extends Reponse>(faire: (colonnes: string) => PromiseLike<R>): Promise<R> {
  const r = await faire(`${COLONNES}, ${COLONNES_PROPOSITION}`);
  return r.error && absentEnBase(r.error) ? faire(COLONNES) : r;
}

/** Les heures de la base (« 19:30:00 ») ramenées à HH:MM, pour l'écran */
export function pourCahier<T extends Record<string, unknown>>(r: T): T {
  const sortie: Record<string, unknown> = { ...r, heure: String(r.heure).slice(0, 5) };
  if (typeof r.proposition_heure === "string") sortie.proposition_heure = r.proposition_heure.slice(0, 5);
  return sortie as T;
}

/** Une réservation de l'établissement, relue telle que le cahier l'affiche, avec son journal ; null si elle n'existe pas (ou plus) */
export async function relirePourCahier(etabId: string, id: string): Promise<Record<string, unknown> | null> {
  const { data } = await avecProposition((colonnes) => supabaseAdmin.from("reservations").select(colonnes).eq("id", id).eq("etablissement_id", etabId).maybeSingle());
  if (!data) return null;
  return { ...pourCahier(data as unknown as Record<string, unknown>), journal: await lireJournalDe(etabId, id) };
}
