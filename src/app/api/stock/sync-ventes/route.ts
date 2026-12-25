import { NextRequest, NextResponse } from "next/server";
import { responsableStock } from "@/lib/stock/accesServeur";
import { syncVentesEtab } from "@/lib/stock/syncVentes";

export const maxDuration = 60;

/**
 * POST /api/stock/sync-ventes  { date_from, date_to }
 * Recalcule les sorties de stock à partir des ventes de la caisse, jour par jour (voir lib/stock/syncVentes).
 * Rejouable : les mouvements « vente » de chaque jour sont remplacés.
 * Direction et managers de l'établissement seulement.
 */
export async function POST(req: NextRequest) {
  const acces = await responsableStock(req);
  if (acces instanceof NextResponse) return acces;
  const { etabId } = acces;
  const { date_from, date_to } = await req.json().catch(() => ({}));
  if (!date_from || !date_to) return NextResponse.json({ error: "date_from et date_to requis" }, { status: 400 });
  try {
    const r = await syncVentesEtab(etabId, String(date_from), String(date_to));
    return NextResponse.json({
      ok: true, period: { from: date_from, to: date_to },
      sales_lines: r.lignes_ventes, matched_products: r.touches_reconnues, unmatched_products: r.touches_inconnues,
      recipes_decomposed: r.fiches_decomposees, ingredients_impacted: r.mouvements, jours: r.jours,
    });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
