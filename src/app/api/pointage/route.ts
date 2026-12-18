import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getEtablissement, EtabError } from "@/lib/getEtablissement";
import { acteurAction } from "@/lib/tablette/acteur";
import { etatPointage, maintenantParis, type ShiftPointage } from "@/lib/planning/pointage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Badgeuse de la tablette (18/12/2026).
 * GET  : le service à pointer pour l'employé identifié par son code.
 * POST { action } : enregistre l'arrivée ou le départ à l'heure du serveur. Le pointage remplit les heures réelles
 * du shift sans le valider : le responsable relit et valide dans le planning.
 * Réservé à la tablette du restaurant (jeton du code PIN) : on est sûr que la personne est sur place.
 */
const COLONNES = "id, date, heure_debut, heure_fin, statut, pause_minutes, heures_reelles_debut, heures_reelles_fin";

async function contexte(req: NextRequest) {
  const { etabId, userId } = await getEtablissement(req);
  const acteur = await acteurAction(req, userId, etabId);
  if (acteur.source !== "tablette" || !acteur.employeId) return { etabId, acteur, etat: null as null, shifts: [] as (ShiftPointage & { pause_minutes: number | null })[], m: maintenantParis() };
  const m = maintenantParis();
  const { data, error } = await supabaseAdmin.from("shifts").select(COLONNES).eq("employe_id", acteur.employeId).eq("etablissement_id", etabId).in("date", [m.veille, m.jour]).neq("statut", "brouillon");
  if (error) throw new EtabError(error.message, 500);
  const shifts = (data ?? []) as (ShiftPointage & { pause_minutes: number | null })[];
  return { etabId, acteur, shifts, m, etat: etatPointage(shifts, m.jour, m.heure, m.veille) };
}

const reponse = (c: Awaited<ReturnType<typeof contexte>>) => c.etat
  ? { disponible: true, heure: c.m.heure, action: c.etat.action, message: c.etat.message, shift: c.etat.shift ? { debut: c.etat.shift.heure_debut.slice(0, 5), fin: c.etat.shift.heure_fin.slice(0, 5), arrivee: c.etat.shift.heures_reelles_debut?.slice(0, 5) ?? null, depart: c.etat.shift.heures_reelles_fin?.slice(0, 5) ?? null } : null }
  : { disponible: false };

export async function GET(req: NextRequest) {
  try { return NextResponse.json(reponse(await contexte(req))); } catch (e) {
    if (e instanceof EtabError) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
}

export async function POST(req: NextRequest) {
  try {
    const c = await contexte(req);
    if (!c.etat || !c.acteur.employeId) return NextResponse.json({ error: "Le pointage se fait sur la tablette du restaurant, après ton code." }, { status: 403 });
    const body = (await req.json().catch(() => ({}))) as { action?: string };
    const { shift, action } = c.etat;
    if (!shift || !action) return NextResponse.json({ error: c.etat.message }, { status: 409 });
    // L'écran peut dater : on n'enregistre que le geste attendu maintenant
    if (body.action !== action) return NextResponse.json({ error: action === "depart" ? "Ton arrivée est déjà pointée." : "Pointe d'abord ton arrivée.", ...reponse(c) }, { status: 409 });
    const { error: ej } = await supabaseAdmin.from("pointages").insert({ employe_id: c.acteur.employeId, etablissement_id: c.etabId, shift_id: shift.id, type: action, source: "tablette" });
    if (ej) return NextResponse.json({ error: ej.message }, { status: 500 });
    const complet = c.shifts.find((x) => x.id === shift.id);
    const maj = action === "arrivee"
      ? { heures_reelles_debut: c.m.heure }
      : { heures_reelles_fin: c.m.heure, pause_reelle_minutes: complet?.pause_minutes ?? 0 };
    const { error } = await supabaseAdmin.from("shifts").update(maj).eq("id", shift.id).neq("statut", "validé");
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true, pointe: action, ...reponse(await contexte(req)) });
  } catch (e) {
    if (e instanceof EtabError) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
}
