import { PLAN_BELLO_MIO, lirePlan, type PlanSalle } from "@/lib/reservationsPlan";
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getEtablissement, EtabError } from "@/lib/getEtablissement";
import { hasPermission } from "@/lib/permissions";
import { permissionsEmploye } from "@/lib/commandeEnvoi";
import { normalizeRole } from "@/lib/rbac";
import { clePrevision, estJour, lireReglages, previsionFraiche, repartirPlaces, type Capacites, type PrevisionsJardin, type ReglagesResa } from "@/lib/reservations";

/** `manager` : manager ou direction (réglages). `direction` : direction ou administrateur du groupe seulement (import du fichier clients). */
export type AccesResa = { etabId: string; userId: string; manager: boolean; direction: boolean };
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
  return { etabId: a.etabId, userId: a.userId, manager: normalizeRole(role) !== "equipier", direction: normalizeRole(role) === "group_admin" };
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
  return (await lireReglagesVersion(etabId)).reglages;
}
/** Les réglages et leur version (la date de leur dernier enregistrement ; null tant que rien n'est enregistré) */
export async function lireReglagesVersion(etabId: string): Promise<{ reglages: ReglagesResa; version: string | null }> {
  const [{ data: param, error: e1 }, { data: etab, error: e2 }] = await Promise.all([
    supabaseAdmin.from("etablissement_params").select("valeur, updated_at").eq("etablissement_id", etabId).eq("cle", CLE_REGLAGES).maybeSingle(),
    supabaseAdmin.from("etablissements").select("jours_fermeture").eq("id", etabId).maybeSingle(),
  ]);
  if (e1 || e2) throw new Error((e1 ?? e2)!.message);
  return { reglages: lireReglages(param?.valeur ?? null, (etab?.jours_fermeture as number[] | null) ?? []), version: (param?.updated_at as string | null | undefined) ?? null };
}
/**
 * Enregistre les réglages partis de cette version, et seulement si personne ne les a changés entre-temps : deux
 * écritures se croisent (la page des réglages et « Ouvrir quand même » du cahier, ou deux postes) sans que l'une
 * efface l'autre en silence. « conflit » : rien n'est écrit, il faut relire et refaire.
 */
export async function ecrireReglages(etabId: string, userId: string, valeur: ReglagesResa, version: string | null): Promise<"ok" | "conflit" | "erreur"> {
  return ecrireParam(etabId, userId, CLE_REGLAGES, valeur, version);
}
/**
 * La même garde de version pour toute clé de `etablissement_params` tenue par le cahier (réglages, catalogue des
 * étiquettes) : l'écriture part de la version lue, et ne passe que si personne n'a écrit la clé entre-temps.
 */
export async function ecrireParam(etabId: string, userId: string, cle: string, valeur: unknown, version: string | null): Promise<"ok" | "conflit" | "erreur"> {
  const ligne = { valeur, updated_at: new Date().toISOString(), updated_by: userId };
  if (version == null) {
    // Rien d'enregistré : une création, que la clé unique refuse si un autre poste vient de la faire
    const { error } = await supabaseAdmin.from("etablissement_params").insert({ etablissement_id: etabId, cle, ...ligne });
    if (!error) return "ok";
    if (error.code !== "23505") return "erreur";
    // La ligne existe : soit un autre poste vient de la créer (conflit), soit elle n'a jamais porté de date (on l'écrit)
    const { data: sansDate, error: e2 } = await supabaseAdmin.from("etablissement_params").update(ligne).eq("etablissement_id", etabId).eq("cle", cle).is("updated_at", null).select("cle");
    return e2 ? "erreur" : (sansDate ?? []).length > 0 ? "ok" : "conflit";
  }
  const { data, error } = await supabaseAdmin.from("etablissement_params").update(ligne).eq("etablissement_id", etabId).eq("cle", cle).eq("updated_at", version).select("cle");
  if (error) return "erreur";
  return (data ?? []).length > 0 ? "ok" : "conflit";
}

/**
 * Les prévisions enregistrées pour une période (table meteo_daily, remplie une fois par jour par /api/meteo pour les
 * cinq jours à venir, une ligne par jour et par service). Lues ici, côté serveur seulement, et rendues avec la période lue.
 * Ne lève jamais d'erreur : une lecture en échec rend une période sans prévision (`lue` à faux), et le jardin suit
 * alors sa position réglée.
 * Une prévision trop vieille (voir previsionFraiche), ou dont la date de prise n'est pas connue, est écartée : si la
 * tâche du matin s'arrête, de vieilles lignes ne ferment pas le jardin. La date de prise est la colonne `maj`
 * (migration « meteo_maj ») ; tant qu'elle manque en base, la lecture échoue et le jardin suit sa position.
 */
export async function lirePrevisions(du: string, au: string): Promise<PrevisionsJardin> {
  const vide: PrevisionsJardin = { du, au, lue: false, services: {} };
  try {
    const { data, error } = await supabaseAdmin.from("meteo_daily").select("date_service, service, icon, description, maj").gte("date_service", du).lte("date_service", au).limit(200);
    if (error) return vide;
    const services: PrevisionsJardin["services"] = {};
    const maintenant = new Date();
    for (const l of (data ?? []) as { date_service?: unknown; service?: unknown; icon?: unknown; description?: unknown; maj?: unknown }[]) {
      const jour = typeof l.date_service === "string" ? l.date_service.slice(0, 10) : "";
      if (!previsionFraiche(l.maj, maintenant)) continue;
      if (!estJour(jour) || (l.service !== "midi" && l.service !== "soir") || typeof l.icon !== "string") continue;
      services[clePrevision(jour, l.service)] = { icone: l.icon.slice(0, 8), description: typeof l.description === "string" ? l.description.slice(0, 80) : "" };
    }
    return { du, au, lue: true, services };
  } catch {
    return vide;
  }
}
/** Les réglages du cahier avec les prévisions de la période : ce qu'il faut à la règle du jardin (jardinDu) */
export async function lireReglagesAvecMeteo(etabId: string, du: string, au: string): Promise<ReglagesResa> {
  const [reglages, previsions] = await Promise.all([lireReglagesEtab(etabId), lirePrevisions(du, au)]);
  return { ...reglages, previsions };
}
