import { NextRequest, NextResponse } from "next/server";
import { getEtablissement, EtabError } from "@/lib/getEtablissement";
import { chargerSousFiches } from "@/lib/sousFichesServeur";

export const runtime = "nodejs";

/**
 * GET /api/recettes/sous-fiches?ingredient_ids=a,b,c   (09/12/2026)
 * Pour chaque ingrédient qui est en fait une préparation maison (produit de sortie d'une fiche), la recette de cette
 * préparation : ingrédients, rendement, étapes. Les préparations dans les préparations sont suivies sur trois niveaux.
 * Aucune donnée de prix : lisible par toute l'équipe.
 */
export async function GET(req: NextRequest) {
  try { await getEtablissement(req); } catch (e) {
    if (e instanceof EtabError) return NextResponse.json({ error: e.message }, { status: e.status });
    return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  }
  const ids = [...new Set((req.nextUrl.searchParams.get("ingredient_ids") ?? "").split(",").map((s) => s.trim()).filter((s) => /^[0-9a-f-]{36}$/i.test(s)))].slice(0, 80);
  const { sousFiches, error } = await chargerSousFiches(ids);
  if (error) return NextResponse.json({ error }, { status: 500 });
  return NextResponse.json({ sousFiches });
}
