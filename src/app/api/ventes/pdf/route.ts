import { NextRequest, NextResponse } from "next/server";
import { renderToBuffer, type DocumentProps } from "@react-pdf/renderer";
import React from "react";
import { VentesPDF } from "./VentesPDFDoc";
import { roleDenied } from "@/lib/getEtablissement";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  // Rapport des ventes (25/12/2026) : responsables seulement, comme la page Ventes
  const refus = await roleDenied(req, ["group_admin", "manager"]);
  if (refus) return refus;
  try {
    const body = await req.json();
    const { stats, prev, mode, viewTab, rangeLabel, etabName, briefing, exportType, objectifs } = body;

    if (!stats) {
      return NextResponse.json({ error: "stats manquant" }, { status: 400 });
    }

    // Read from body OR query param (fallback)
    const qType = req.nextUrl.searchParams.get("type");
    const rawType = exportType || qType || "ventes";
    const type: "ventes" | "produits" | "complet" =
      rawType === "produits" || rawType === "complet" ? rawType : "ventes";
    console.log("[PDF export] type:", type, "body:", exportType, "query:", qType);

    const el = VentesPDF({ stats, prev, mode, viewTab, rangeLabel, etabName, briefing, exportType: type, objectifs }) as unknown as React.ReactElement<DocumentProps>;
    const buffer = await renderToBuffer(el);

    return new NextResponse(new Uint8Array(buffer), {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="rapport-${type}-${rangeLabel.replace(/[^a-zA-Z0-9]/g, "_")}.pdf"`,
      },
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
