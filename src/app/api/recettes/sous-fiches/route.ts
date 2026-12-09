import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getEtablissement, EtabError } from "@/lib/getEtablissement";
import { enGrammes, etapesDepuisProcedure, type SousFiche } from "@/lib/sousFiches";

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
  const sousFiches: Record<string, SousFiche> = {};
  let aChercher = ids;
  for (let niveau = 0; niveau < 3 && aChercher.length; niveau++) {
    const { data: fiches, error } = await supabaseAdmin.from("kitchen_recipes")
      .select("id, name, yield_grams, portions_count, nb_parts, procedure, output_ingredient_id, is_active, updated_at")
      .in("output_ingredient_id", aChercher).order("updated_at", { ascending: false });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    const retenues = new Map<string, NonNullable<typeof fiches>[number]>();
    for (const f of fiches ?? []) { const k = f.output_ingredient_id as string; if (f.is_active !== false && !retenues.has(k)) retenues.set(k, f); }
    if (!retenues.size) break;
    const { data: lignes, error: e2 } = await supabaseAdmin.from("kitchen_recipe_lines")
      .select("recipe_id, ingredient_id, qty, unit, sort_order, ingredients(name)").in("recipe_id", [...retenues.values()].map((f) => f.id)).order("sort_order");
    if (e2) return NextResponse.json({ error: e2.message }, { status: 500 });
    const suivants: string[] = [];
    for (const [ingId, f] of retenues) {
      const l = (lignes ?? []).filter((x) => x.recipe_id === f.id && Number(x.qty ?? 0) > 0).map((x) => {
        const ing = x.ingredients as { name?: string } | { name?: string }[] | null;
        return { ingredient_id: (x.ingredient_id as string | null) ?? null, nom: (Array.isArray(ing) ? ing[0]?.name : ing?.name) ?? "Ingrédient", qty: Number(x.qty), unit: String(x.unit ?? "g") };
      });
      const somme = l.reduce((t, x) => t + (enGrammes(x.qty, x.unit) ?? 0), 0);
      const rendement = Number(f.yield_grams ?? 0);
      sousFiches[ingId] = { id: f.id as string, nom: String(f.name ?? ""), poids_g: rendement > 0 ? rendement : somme > 0 ? somme : null, portions: Math.max(1, Number(f.nb_parts ?? f.portions_count ?? 1)), lignes: l, etapes: etapesDepuisProcedure(f.procedure) };
      for (const x of l) if (x.ingredient_id && !(x.ingredient_id in sousFiches) && !ids.includes(x.ingredient_id)) suivants.push(x.ingredient_id);
    }
    aChercher = [...new Set(suivants)];
  }
  return NextResponse.json({ sousFiches });
}
