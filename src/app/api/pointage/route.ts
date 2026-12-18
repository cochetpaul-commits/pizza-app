import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getEtablissement, EtabError } from "@/lib/getEtablissement";
import { acteurAction } from "@/lib/tablette/acteur";
import { CLE_POINTAGE, etatPointage, maintenantParis, normaliserReglagePointage, positionAcceptee, type ReglagePointage, type ShiftPointage } from "@/lib/planning/pointage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Badgeuse de la tablette (18/12/2026).
 * GET  : le service à pointer pour l'employé identifié par son code.
 * POST { action } : enregistre l'arrivée ou le départ à l'heure du serveur. Le pointage remplit les heures réelles
 * du shift sans le valider : le responsable relit et valide dans le planning.
 * Deux façons de pointer : la tablette du restaurant (jeton du code PIN, on est sûr que la personne est sur place),
 * ou le téléphone du salarié, avec sa position contrôlée contre celle du restaurant (réglage planning_pointage).
 */
const COLONNES = "id, date, heure_debut, heure_fin, statut, pause_minutes, heures_reelles_debut, heures_reelles_fin";

async function contexte(req: NextRequest) {
  const { etabId, userId } = await getEtablissement(req);
  const acteur = await acteurAction(req, userId, etabId);
  const rien = { etabId, acteur, etat: null as null, shifts: [] as (ShiftPointage & { pause_minutes: number | null })[], m: maintenantParis(), reglage: null as ReglagePointage | null };
  if (!acteur.employeId) return rien;
  // Au téléphone : seulement si le responsable a enregistré la position du restaurant
  let reglage: ReglagePointage | null = null;
  if (acteur.source !== "tablette") {
    const { data: p } = await supabaseAdmin.from("etablissement_params").select("valeur").eq("etablissement_id", etabId).eq("cle", CLE_POINTAGE).maybeSingle();
    reglage = normaliserReglagePointage(p?.valeur);
    if (!reglage) return rien;
  }
  const m = maintenantParis();
  const { data, error } = await supabaseAdmin.from("shifts").select(COLONNES).eq("employe_id", acteur.employeId).eq("etablissement_id", etabId).in("date", [m.veille, m.jour]).neq("statut", "brouillon");
  if (error) throw new EtabError(error.message, 500);
  const shifts = (data ?? []) as (ShiftPointage & { pause_minutes: number | null })[];
  return { etabId, acteur, shifts, m, reglage, etat: etatPointage(shifts, m.jour, m.heure, m.veille) };
}

const reponse = (c: Awaited<ReturnType<typeof contexte>>) => c.etat
  ? { disponible: true, position: c.acteur.source !== "tablette", heure: c.m.heure, action: c.etat.action, message: c.etat.message, shift: c.etat.shift ? { debut: c.etat.shift.heure_debut.slice(0, 5), fin: c.etat.shift.heure_fin.slice(0, 5), arrivee: c.etat.shift.heures_reelles_debut?.slice(0, 5) ?? null, depart: c.etat.shift.heures_reelles_fin?.slice(0, 5) ?? null } : null }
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
    const body = (await req.json().catch(() => ({}))) as { action?: string; lat?: number; lng?: number; precision?: number };
    const telephone = c.acteur.source !== "tablette";
    let lat: number | null = null, lng: number | null = null;
    if (telephone) {
      lat = Number(body.lat); lng = Number(body.lng);
      if (body.lat == null || body.lng == null || !Number.isFinite(lat) || !Number.isFinite(lng)) return NextResponse.json({ error: "Ta position est nécessaire pour pointer depuis ton téléphone." }, { status: 400 });
      const pos = positionAcceptee(c.reglage!, lat, lng, body.precision ?? null);
      if (!pos.ok) return NextResponse.json({ error: `Tu es à environ ${pos.distance >= 1000 ? `${(pos.distance / 1000).toFixed(1).replace(".", ",")} km` : `${pos.distance} m`} du restaurant : le pointage se fait sur place.` }, { status: 403 });
    }
    const { shift, action } = c.etat;
    if (!shift || !action) return NextResponse.json({ error: c.etat.message }, { status: 409 });
    // L'écran peut dater : on n'enregistre que le geste attendu maintenant
    if (body.action !== action) return NextResponse.json({ error: action === "depart" ? "Ton arrivée est déjà pointée." : "Pointe d'abord ton arrivée.", ...reponse(c) }, { status: 409 });
    const { error: ej } = await supabaseAdmin.from("pointages").insert({ employe_id: c.acteur.employeId, etablissement_id: c.etabId, shift_id: shift.id, type: action, source: telephone ? "telephone" : "tablette", latitude: lat, longitude: lng });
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
