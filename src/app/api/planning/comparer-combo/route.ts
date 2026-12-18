import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { recopierPlanningCombo } from "@/lib/combo/miroirPlanning";
import { comparerSemaineCombo } from "@/lib/combo/comparaison";
import { ajouterJours } from "@/lib/planning/semaine";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * POST /api/planning/comparer-combo — un responsable compare la semaine entre Combo et l'appli. La semaine
 * est d'abord recopiée (comme chaque matin), pour comparer des shifts à jour.
 * body : { etablissement_id, lundi: "AAAA-MM-JJ" }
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
    const recopie = await recopierPlanningCombo(lundi, ajouterJours(lundi, 6), etablissement_id);
    const comparaison = await comparerSemaineCombo(etablissement_id, lundi);
    return NextResponse.json({ ok: true, recopie, ...comparaison });
  } catch (e) {
    const message = e instanceof Error ? e.message : "erreur";
    console.error("[planning/comparer-combo]", message);
    return NextResponse.json({ error: `La comparaison avec Combo a échoué : ${message}` }, { status: 502 });
  }
}
