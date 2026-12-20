import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { recopierPlanningCombo } from "@/lib/combo/miroirPlanning";
import { syncRestsFromCombo } from "@/lib/combo/syncRests";
import { ajouterJours } from "@/lib/planning/semaine";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * POST /api/planning/recopier-combo — un responsable recopie dans le planning de l'appli la semaine
 * telle qu'elle est dans Combo. body : { etablissement_id, lundi: "AAAA-MM-JJ" }
 */
export async function POST(req: NextRequest) {
  const token = (req.headers.get("authorization") ?? "").replace("Bearer ", "");
  if (!token) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  const { data: auth } = await supabaseAdmin.auth.getUser(token);
  if (!auth?.user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  const { data: appelant } = await supabaseAdmin.from("profiles").select("role").eq("id", auth.user.id).maybeSingle();
  if (appelant?.role !== "group_admin" && appelant?.role !== "manager") return NextResponse.json({ error: "Réservé aux responsables" }, { status: 403 });

  const { etablissement_id, lundi } = (await req.json().catch(() => ({}))) as { etablissement_id?: string; lundi?: string };
  if (!etablissement_id || !lundi || !/^\d{4}-\d{2}-\d{2}$/.test(lundi)) return NextResponse.json({ error: "etablissement_id et lundi requis" }, { status: 400 });

  try {
    const resultat = await recopierPlanningCombo(lundi, ajouterJours(lundi, 6), etablissement_id);
    // Depuis le 20/12/2026 plus rien n'est recopié tout seul : la recopie à la main ramène aussi les absences de Combo
    const absences = await syncRestsFromCombo().then((r) => r.synced).catch(() => null);
    return NextResponse.json({ ok: true, ...resultat, absences });
  } catch (e) {
    const message = e instanceof Error ? e.message : "erreur";
    console.error("[planning/recopier-combo]", message);
    return NextResponse.json({ error: `Combo n'a pas pu être recopié : ${message}` }, { status: 502 });
  }
}
