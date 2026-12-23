import { PLAN_BELLO_MIO, lirePlan, type PlanSalle } from "@/lib/reservationsPlan";
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getEtablissement, EtabError } from "@/lib/getEtablissement";
import { hasPermission } from "@/lib/permissions";
import { permissionsEmploye } from "@/lib/commandeEnvoi";
import { normalizeRole } from "@/lib/rbac";
import { lireReglages, repartirPlaces, type Capacites, type ReglagesResa } from "@/lib/reservations";

export type AccesResa = { etabId: string; userId: string; manager: boolean };
export const CLE_REGLAGES = "reservations";

/** Appelant autorisé au cahier : permission « Cahier de réservations » (rôle ou fiche employé). `manager` : peut changer les réglages. */
export async function accesReservations(req: NextRequest): Promise<AccesResa | { erreur: NextResponse }> {
  let a: { etabId: string; userId: string };
  try { a = await getEtablissement(req); } catch (e) {
    if (e instanceof EtabError) return { erreur: NextResponse.json({ error: e.message }, { status: e.status }) };
    throw e;
  }
  const [{ data: profil }, perms] = await Promise.all([
    supabaseAdmin.from("profiles").select("role").eq("id", a.userId).maybeSingle(),
    permissionsEmploye(a.userId),
  ]);
  const role = String(profil?.role ?? "");
  if (!hasPermission(role, "salle.reservations", perms)) {
    return { erreur: NextResponse.json({ error: "Accès réservé : autorisation « Cahier de réservations » sur la fiche employé." }, { status: 403 }) };
  }
  return { etabId: a.etabId, userId: a.userId, manager: normalizeRole(role) !== "equipier" };
}

/**
 * Places par zone. L'abri (salle et pergolas ensemble) et le jardin sont les réglages d'Objectifs, ceux du taux
 * de remplissage ; la part des pergolas vient des réglages du cahier.
 */
export async function lireCapacites(etabId: string, reglages: ReglagesResa): Promise<Capacites> {
  const { data, error } = await supabaseAdmin.from("objectifs").select("cle, valeur").eq("etablissement_id", etabId).is("periode_debut", null).in("cle", ["capacite_salle", "capacite_midi", "capacite_jardin"]);
  if (error) throw new Error(error.message);
  const m = new Map((data ?? []).map((o) => [o.cle as string, Number(o.valeur)]));
  const nombre = (v: number | undefined) => (v != null && Number.isFinite(v) && v > 0 ? v : null);
  return repartirPlaces(nombre(m.get("capacite_salle") ?? m.get("capacite_midi")), nombre(m.get("capacite_jardin")), reglages.placesPergolas);
}

/**
 * Réglages du cahier ; sans réglage enregistré, les horaires habituels et les jours de fermeture de l'établissement.
 * Une lecture en échec lève une erreur : des valeurs de départ rendues à sa place finiraient réenregistrées par l'écran.
 */
export const CLE_PLAN = "reservations_plan";
/**
 * Les plans de salle de l'établissement. Jamais enregistrés : les tables relevées pour Bello Mio, en lignes,
 * que l'atelier propose de disposer. Une lecture en échec lève une erreur, comme pour les réglages.
 */
export async function lirePlanEtab(etabId: string): Promise<{ plan: PlanSalle; enregistre: boolean; version: string | null }> {
  const { data, error } = await supabaseAdmin.from("etablissement_params").select("valeur, updated_at").eq("etablissement_id", etabId).eq("cle", CLE_PLAN).maybeSingle();
  if (error) throw new Error(error.message);
  // Un plan enregistré dans un format illisible (aucune salle) retombe sur le plan de départ
  const lu = data?.valeur ? lirePlan(data.valeur) : null;
  // La version sert à refuser un enregistrement parti d'un plan qu'un autre poste a changé entre-temps
  const version = (data?.updated_at as string | null | undefined) ?? null;
  return lu && lu.salles.length > 0 ? { plan: lu, enregistre: true, version } : { plan: PLAN_BELLO_MIO, enregistre: false, version };
}

export async function lireReglagesEtab(etabId: string): Promise<ReglagesResa> {
  const [{ data: param, error: e1 }, { data: etab, error: e2 }] = await Promise.all([
    supabaseAdmin.from("etablissement_params").select("valeur").eq("etablissement_id", etabId).eq("cle", CLE_REGLAGES).maybeSingle(),
    supabaseAdmin.from("etablissements").select("jours_fermeture").eq("id", etabId).maybeSingle(),
  ]);
  if (e1 || e2) throw new Error((e1 ?? e2)!.message);
  return lireReglages(param?.valeur ?? null, (etab?.jours_fermeture as number[] | null) ?? []);
}
