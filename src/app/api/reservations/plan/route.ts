import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { lirePlan } from "@/lib/reservationsPlan";
import { accesReservations, CLE_PLAN } from "../acces";

export const runtime = "nodejs";

/**
 * Plan de salle du cahier de réservations (23/12/2026).
 * PUT { plan: { tables } } : remplace le plan de l'établissement. Réservé aux managers et à la direction.
 * La lecture se fait avec le cahier (GET /api/reservations).
 */
export async function PUT(req: NextRequest) {
  const a = await accesReservations(req);
  if ("erreur" in a) return a.erreur;
  if (!a.manager) return NextResponse.json({ error: "Le plan de salle se modifie par un manager ou la direction." }, { status: 403 });
  const corps = (await req.json().catch(() => null)) as { plan?: unknown } | null;
  if (!corps?.plan || typeof corps.plan !== "object") return NextResponse.json({ error: "Plan illisible." }, { status: 400 });
  const recu = (corps.plan as { tables?: unknown }).tables;
  const plan = lirePlan(corps.plan);
  // Une table écartée en silence (nom en double, zone inconnue) serait une table perdue : mieux vaut le dire
  if (!Array.isArray(recu) || plan.tables.length !== recu.length) return NextResponse.json({ error: "Deux tables portent le même nom, ou une table n'a pas de nom." }, { status: 400 });
  const { error } = await supabaseAdmin.from("etablissement_params").upsert(
    { etablissement_id: a.etabId, cle: CLE_PLAN, valeur: plan, updated_at: new Date().toISOString(), updated_by: a.userId },
    { onConflict: "etablissement_id,cle" },
  );
  if (error) return NextResponse.json({ error: "Le plan n'a pas pu être enregistré. Réessayez." }, { status: 500 });
  return NextResponse.json({ plan });
}
