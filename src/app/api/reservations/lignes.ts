import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { absentEnBase } from "./courriel";
import { lireJournalDe } from "./journal";
import { lireCatalogueEtab } from "./etiquettes";
import { etiquettesMasquees, etiquettesVisibles, familleReservations, type CatalogueEtiquettes } from "@/lib/reservationsEtiquettes";

/**
 * Les colonnes d'une réservation telles que le cahier les reçoit, partagées par les routes du cahier. Le jeton du lien
 * de suivi n'y est JAMAIS. Les trois colonnes de la proposition d'horaire (migration « reservations_messages ») se
 * lisent en plus quand la base les porte : tant qu'elle ne les porte pas, la lecture se refait sans elles et le
 * cahier marche comme avant. De même pour la prise enrichie (étiquettes, couleur, limite d'option : migration
 * « reservations_etiquettes_couleur_option »).
 */
export const COLONNES = "id, jour, heure, service, couverts, nom, prenom, civilite, pris_par, jardin_souhaite, telephone, email, zone, table_label, statut, origine, notes, client_id, created_at";
export const COLONNES_PROPOSITION = "proposition_jour, proposition_heure, proposition_le";
export const CLES_PROPOSITION = ["proposition_jour", "proposition_heure", "proposition_le"] as const;
export const COLONNES_ENRICHIES = "etiquettes, couleur, option_jusqu_au, zone_souhaitee";
export const MIGRATION_ENRICHIE_ABSENTE = "Les étiquettes, la couleur et l'option d'une réservation ne peuvent pas encore être enregistrées : une mise à jour de la base de données (« reservations_etiquettes_couleur_option ») n'est pas appliquée. Rien n'est enregistré.";
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const MIGRATION_ABSENTE = "Cette fonction attend une mise à jour de la base de données (« reservations_messages »), pas encore appliquée. Rien n'est envoyé ni enregistré.";

type Reponse = { error: { code?: string; message?: string } | null };
/**
 * Fait une lecture ou une écriture qui rend des lignes de réservation, avec les colonnes de la proposition et de la prise
 * enrichie ; si la base ne les connaît pas encore, la refait sans les plus récentes, puis sans aucune. `enrichie` : la
 * base porte étiquettes, couleur et option. Une écriture refusée pour une colonne inconnue n'a rien écrit :
 * la refaire ne l'écrit pas deux fois.
 */
export async function avecProposition<R extends Reponse>(faire: (colonnes: string) => PromiseLike<R>): Promise<R & { enrichie: boolean }> {
  let r = await faire(`${COLONNES}, ${COLONNES_PROPOSITION}, ${COLONNES_ENRICHIES}`), enrichie = !r.error;
  if (r.error && absentEnBase(r.error)) { enrichie = false; r = await faire(`${COLONNES}, ${COLONNES_PROPOSITION}`); }
  if (r.error && absentEnBase(r.error)) r = await faire(COLONNES);
  return { ...r, enrichie };
}

/** Qui lit la réservation, et la famille « pour les réservations » du catalogue ; null : catalogue illisible */
export type VueResa = { manager: boolean; catalogue: CatalogueEtiquettes | null };
/** Un manager voit toutes les étiquettes : le catalogue n'est lu que pour un équipier */
export async function vueReservations(etabId: string, manager: boolean): Promise<VueResa> {
  if (manager) return { manager, catalogue: null };
  return { manager, catalogue: await lireCatalogueEtab(etabId).then((c) => familleReservations(c.catalogue), () => null) };
}

/**
 * Les heures de la base (« 19:30:00 ») ramenées à HH:MM, pour l'écran. Les étiquettes sont filtrées ICI selon le rôle,
 * pour toutes les routes qui rendent une réservation : un équipier ne reçoit que celles d'une catégorie ouverte du
 * catalogue, et sans catalogue lu, aucune ; `etiquettes_masquees` dit seulement qu'il en existe d'autres.
 */
export function pourCahier<T extends Record<string, unknown>>(r: T, vue: VueResa): T {
  const sortie: Record<string, unknown> = { ...r, heure: String(r.heure).slice(0, 5) };
  if (typeof r.proposition_heure === "string") sortie.proposition_heure = r.proposition_heure.slice(0, 5);
  if (Array.isArray(r.etiquettes) && !vue.manager) {
    const catalogue = vue.catalogue ?? { categories: [] };
    sortie.etiquettes = etiquettesVisibles(catalogue, r.etiquettes, false);
    sortie.etiquettes_masquees = etiquettesMasquees(catalogue, r.etiquettes, false);
  }
  return sortie as T;
}

/** Une réservation de l'établissement, relue telle que le cahier l'affiche, avec son journal ; null si elle n'existe pas (ou plus) */
export async function relirePourCahier(etabId: string, id: string, manager: boolean): Promise<Record<string, unknown> | null> {
  const { data } = await avecProposition((colonnes) => supabaseAdmin.from("reservations").select(colonnes).eq("id", id).eq("etablissement_id", etabId).maybeSingle());
  if (!data) return null;
  return { ...pourCahier(data as unknown as Record<string, unknown>, await vueReservations(etabId, manager)), journal: await lireJournalDe(etabId, id) };
}
