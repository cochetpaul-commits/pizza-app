import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getEtablissement, EtabError } from "@/lib/getEtablissement";
import { acteurAction } from "@/lib/tablette/acteur";
import { CLE_POINTEUSE, normaliserPointeuse } from "@/lib/planning/controle";
import { CLE_POINTAGE, NOTE_SANS_SERVICE, finProvisoire, retardACommenter, etatPointage, maintenantParis, normaliserReglagePointage, positionAcceptee, type ReglagePointage, type ShiftPointage } from "@/lib/planning/pointage";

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
const COLONNES = "id, date, heure_debut, heure_fin, statut, pause_minutes, heures_reelles_debut, heures_reelles_fin, note";

async function contexte(req: NextRequest) {
  const { etabId, userId } = await getEtablissement(req);
  const acteur = await acteurAction(req, userId, etabId);
  const rien = { etabId, acteur, etat: null as null, shifts: [] as (ShiftPointage & { pause_minutes: number | null; note?: string | null })[], m: maintenantParis(), reglage: null as ReglagePointage | null, commentaireRequis: false };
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
  const shifts = (data ?? []) as (ShiftPointage & { pause_minutes: number | null; note?: string | null })[];
  const { data: pz } = await supabaseAdmin.from("etablissement_params").select("valeur").eq("etablissement_id", etabId).eq("cle", CLE_POINTEUSE).maybeSingle();
  const pointeuse = normaliserPointeuse(pz?.valeur);
  const etat = etatPointage(shifts, m.jour, m.heure, m.veille, pointeuse.sansService);
  // Arrivée en retard : un mot d'explication est demandé si l'établissement l'a réglé ainsi
  const commentaireRequis = pointeuse.commentaireRetard && etat.action === "arrivee" && !!etat.shift && retardACommenter(etat.shift.heure_debut, m.heure, pointeuse.tolerance);
  return { etabId, acteur, shifts, m, reglage, etat, commentaireRequis };
}

const reponse = (c: Awaited<ReturnType<typeof contexte>>) => c.etat
  ? { disponible: true, position: c.acteur.source !== "tablette", heure: c.m.heure, commentaireRequis: c.commentaireRequis, action: c.etat.action, message: c.etat.message, shift: c.etat.shift ? { debut: c.etat.shift.heure_debut.slice(0, 5), fin: c.etat.shift.heure_fin.slice(0, 5), arrivee: c.etat.shift.heures_reelles_debut?.slice(0, 5) ?? null, depart: c.etat.shift.heures_reelles_fin?.slice(0, 5) ?? null } : null }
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
    const body = (await req.json().catch(() => ({}))) as { action?: string; lat?: number; lng?: number; precision?: number; commentaire?: string };
    const commentaire = typeof body.commentaire === "string" ? body.commentaire.trim().slice(0, 200) : "";
    const telephone = c.acteur.source !== "tablette";
    let lat: number | null = null, lng: number | null = null;
    if (telephone) {
      lat = Number(body.lat); lng = Number(body.lng);
      if (body.lat == null || body.lng == null || !Number.isFinite(lat) || !Number.isFinite(lng)) return NextResponse.json({ error: "Ta position est nécessaire pour pointer depuis ton téléphone." }, { status: 400 });
      const pos = positionAcceptee(c.reglage!, lat, lng, body.precision ?? null);
      if (!pos.ok) return NextResponse.json({ error: `Tu es à environ ${pos.distance >= 1000 ? `${(pos.distance / 1000).toFixed(1).replace(".", ",")} km` : `${pos.distance} m`} du restaurant : le pointage se fait sur place.` }, { status: 403 });
    }
    const { action } = c.etat;
    let shift = c.etat.shift;
    if (!action) return NextResponse.json({ error: c.etat.message }, { status: 409 });
    if (body.action !== action) return NextResponse.json({ error: action === "depart" ? "Ton arrivée est déjà pointée." : "Pointe d'abord ton arrivée.", ...reponse(c) }, { status: 409 });
    if (c.commentaireRequis && commentaire.length < 3) return NextResponse.json({ error: "Tu arrives après l'heure prévue : écris un mot d'explication avant de pointer.", ...reponse(c) }, { status: 400 });
    // Pointage sans service prévu (réglage de l'établissement) : le service est créé à l'arrivée, à relire par le responsable.
    if (!shift) {
      const { data: cree, error: ec } = await supabaseAdmin.from("shifts").insert({ employe_id: c.acteur.employeId, etablissement_id: c.etabId, date: c.m.jour, heure_debut: c.m.heure, heure_fin: finProvisoire(c.m.heure), pause_minutes: 0, statut: "publié", note: NOTE_SANS_SERVICE }).select(COLONNES).single();
      if (ec || !cree) return NextResponse.json({ error: ec?.message ?? "Le service n'a pas pu être créé." }, { status: 500 });
      shift = cree as unknown as ShiftPointage;
    }
    const { error: ej } = await supabaseAdmin.from("pointages").insert({ employe_id: c.acteur.employeId, etablissement_id: c.etabId, shift_id: shift.id, type: action, source: telephone ? "telephone" : "tablette", latitude: lat, longitude: lng, commentaire: action === "arrivee" && commentaire ? commentaire : null });
    if (ej) return NextResponse.json({ error: ej.message }, { status: 500 });
    const complet = c.shifts.find((x) => x.id === shift.id);
    const maj = action === "arrivee"
      ? { heures_reelles_debut: c.m.heure }
      : { heures_reelles_fin: c.m.heure, pause_reelle_minutes: complet?.pause_minutes ?? 0, ...(complet?.note === NOTE_SANS_SERVICE ? { heure_fin: c.m.heure } : {}) };
    const { error } = await supabaseAdmin.from("shifts").update(maj).eq("id", shift.id).neq("statut", "validé");
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true, pointe: action, ...reponse(await contexte(req)) });
  } catch (e) {
    if (e instanceof EtabError) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
}
