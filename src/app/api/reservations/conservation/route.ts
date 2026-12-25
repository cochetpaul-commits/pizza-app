import { NextRequest, NextResponse } from "next/server";
import { jourLimite } from "@/lib/reservationsDonnees";
import { maintenantParis } from "@/lib/reservationsPublic";
import { accesReservations, lireReglagesEtab } from "../acces";
import { compterPurge } from "../conservation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * Ce que l'effacement automatique retirerait aujourd'hui avec la durée enregistrée (25/12/2026) : des nombres seulement,
 * rien n'est écrit. Direction seulement. GET : { limite, reservations, fiches, reste, purge, dureeMois }.
 */
export async function GET(req: NextRequest) {
  const a = await accesReservations(req);
  if ("erreur" in a) return a.erreur;
  if (!a.direction) return NextResponse.json({ error: "Réservé à la direction." }, { status: 403 });
  try {
    const { donnees } = await lireReglagesEtab(a.etabId);
    const c = await compterPurge(a.etabId, jourLimite(maintenantParis(new Date()).jour, donnees.dureeMois));
    return NextResponse.json({ ...c, purge: donnees.purge, dureeMois: donnees.dureeMois }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Le compte n'a pas pu être fait. Réessayez." }, { status: 500 });
  }
}
