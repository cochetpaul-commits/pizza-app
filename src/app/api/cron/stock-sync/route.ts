import { NextResponse } from "next/server";
import { cronUnauthorized } from "@/lib/cronAuth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { syncVentesEtab } from "@/lib/stock/syncVentes";
import { rattraperFacturesRecentes } from "@/lib/stock/receptionFacture";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * GET /api/cron/stock-sync
 * Called daily by Vercel cron at 06:00 UTC (after popina-sync at 05:00).
 * Syncs yesterday's sales → stock movements for all establishments.
 *
 * Puis les factures récentes qui ne sont pas encore entrées en stock (lib/stock/receptionFacture).
 *
 * Même calcul que POST /api/stock/sync-ventes (lib/stock/syncVentes), protégé par CRON_SECRET.
 */
export async function GET(req: Request) {
  const denied = cronUnauthorized(req);
  if (denied) return denied;

  try {
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const dateStr = yesterday.toISOString().slice(0, 10);

    // Get all active establishments
    const { data: etabs } = await supabaseAdmin
      .from("etablissements")
      .select("id, nom");

    if (!etabs || etabs.length === 0) {
      return NextResponse.json({ ok: true, message: "Aucun etablissement" });
    }

    const results: { etab: string; movements: number; ingredients: number; error?: string }[] = [];

    for (const etab of etabs) {
      try {
        const r = await syncVentesEtab(etab.id, dateStr, dateStr);
        results.push({ etab: etab.nom, movements: r.mouvements, ingredients: r.mouvements });
      } catch (e) {
        results.push({ etab: etab.nom, movements: 0, ingredients: 0, error: e instanceof Error ? e.message : String(e) });
      }
    }

    // Factures récentes pas encore entrées en stock (commandes non réceptionnées, achats sans commande)
    let factures: Awaited<ReturnType<typeof rattraperFacturesRecentes>> | { erreur: string };
    try { factures = await rattraperFacturesRecentes(supabaseAdmin); }
    catch (e) { factures = { erreur: e instanceof Error ? e.message : String(e) }; }

    return NextResponse.json({ ok: true, date: dateStr, results, factures });
  } catch (e) {
    return NextResponse.json({ ok: false, error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
