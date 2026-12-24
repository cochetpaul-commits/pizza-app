import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { BAIL_JOURNEE, avecVerrou } from "@/app/api/public/reservations/verrou";
import { maintenantParis } from "@/lib/reservationsPublic";
import { ZONES, sansPrevisionsPassees, type ReglagesResa, type Reservation, type ZoneResa } from "@/lib/reservations";
import { tablesDe } from "@/lib/reservationsPlan";
import { confirmerAttribution, phrasePlaces, tropPetit } from "@/lib/reservationsPlacement";
import { lirePlanEtab, lirePrevisions } from "./acces";

/** Ce que l'écran dit d'une table venue de l'attribution automatique : la zone demandée par l'équipe et la table touchée sur le plan */
export type DemandeAuto = { zone: ZoneResa | null; depart: string | null };
/** null : la table envoyée est un choix de l'équipe (ou un ancien écran) */
export function lireDemandeAuto(corps: Record<string, unknown>): DemandeAuto | null {
  if (corps.attribution_auto !== true) return null;
  const { zone_voulue: z, table_depart: d } = corps;
  return { zone: ZONES.includes(z as ZoneResa) ? (z as ZoneResa) : null, depart: typeof d === "string" && d.trim() && d.length <= 200 ? d : null };
}

/**
 * Fait `fn` seule sur cette journée, avec le même bail que la réservation en ligne (verrou.ts) : deux postes, ou un poste et
 * le site, ne prennent pas la même table. Bail impossible à obtenir : l'équipe n'est pas arrêtée, `fn` se fait sans lui.
 */
export async function seulSurLeJour<T>(etabId: string, jour: string, fn: () => Promise<T>): Promise<T> {
  let entre = false;
  try {
    return await avecVerrou(etabId, jour, BAIL_JOURNEE, () => { entre = true; return fn(); });
  } catch (e) {
    if (entre) throw e;
    console.error("[reservations] attribution sans bail :", e);
    return fn();
  }
}

/** La table attribuée par l'écran, revérifiée contre le cahier tel qu'il est maintenant. Lève une erreur si la base ne répond pas. */
export async function placerAuto(etabId: string, reglages: ReglagesResa, r: Pick<Reservation, "jour" | "service" | "heure" | "couverts">, label: string | null, demande: DemandeAuto, clientId: string | null): Promise<{ label: string | null; zone: ZoneResa | null }> {
  const [{ plan }, { data, error }, previsions, fiche] = await Promise.all([
    lirePlanEtab(etabId),
    supabaseAdmin.from("reservations").select("id, jour, heure, service, couverts, zone, table_label, statut").eq("etablissement_id", etabId).eq("jour", r.jour).limit(2000),
    lirePrevisions(r.jour, r.jour),
    // Accessoire : fiche illisible, ou base sans la colonne, la règle habituelle suffit
    clientId ? supabaseAdmin.from("reservation_clients").select("tables_preferees").eq("id", clientId).eq("etablissement_id", etabId).maybeSingle() : null,
  ]);
  if (error) throw new Error(error.message);
  const liste = ((data ?? []) as unknown as Reservation[]).map((x) => ({ ...x, heure: String(x.heure).slice(0, 5) }));
  const preferees = (fiche?.data as { tables_preferees?: unknown } | null | undefined)?.tables_preferees, maintenant = maintenantParis(new Date());
  return confirmerAttribution(plan, liste, r, { ...reglages, previsions: sansPrevisionsPassees(previsions, maintenant.jour) }, label,
    { zone: demande.zone, depart: demande.depart, maintenant, preferees: Array.isArray(preferees) ? (preferees as string[]) : null });
}

/**
 * Des tables choisies à la main trop petites pour la réservation : la phrase du refus, sinon null. Plan illisible : on ne
 * sait pas dire que la table est trop petite, l'équipe n'est pas arrêtée.
 */
export async function refusTropPetit(etabId: string, label: unknown, couverts: number): Promise<string | null> {
  if (typeof label !== "string" || tablesDe(label).length === 0) return null;
  const plan = await lirePlanEtab(etabId).then((l) => l.plan, () => null), places = plan && tropPetit(label, couverts, plan);
  return places == null ? null : `${phrasePlaces(tablesDe(label), places)}, pas assez pour ${couverts}. Choisissez une autre table, ou touchez « Placer quand même ».`;
}
