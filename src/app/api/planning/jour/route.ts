import { NextRequest, NextResponse } from "next/server";
import { getEtablissement, EtabError } from "@/lib/getEtablissement";
import { equipeDuJour } from "@/lib/planning/presences";
import { chargerEtiquettes, chargerPersonnes, chargerShifts } from "@/lib/planning/presencesServeur";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/planning/jour?date=YYYY-MM-DD
 *
 * L'équipe du jour d'après le planning de l'appli (services publiés ou validés), pour l'Accueil.
 * Réponse : { date, source: "app", shifts: [{ employe, debut, fin, poste }] }, triés par heure de début.
 */
export async function GET(req: NextRequest) {
  let etabId: string;
  try {
    ({ etabId } = await getEtablissement(req));
  } catch (e) {
    if (e instanceof EtabError) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
  const date = req.nextUrl.searchParams.get("date") ?? new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris" }).format(new Date());
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return NextResponse.json({ error: "date invalide (YYYY-MM-DD)" }, { status: 400 });
  try {
    const [shifts, personnes, etiquettes] = await Promise.all([chargerShifts(etabId, date, date), chargerPersonnes(etabId), chargerEtiquettes(etabId)]);
    return NextResponse.json({ date, source: "app", shifts: equipeDuJour(shifts, date, personnes, etiquettes) });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Planning illisible" }, { status: 500 });
  }
}
