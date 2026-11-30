import { NextRequest, NextResponse } from "next/server";
import { calculerStock, chargerFichesStock, type StockProduit } from "@/lib/stock/calculStock";
import { libelleUniteStock } from "@/lib/stock/unites";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getEtablissement, EtabError } from "@/lib/getEtablissement";

/**
 * GET /api/stock
 * Returns theoretical stock per ingredient for the current etablissement.
 *
 * Stock théorique = dernier inventaire + réceptions - ventes (depuis le dernier inventaire),
 * dans l'unité de stock de chaque produit (kg, L ou pièce).
 *
 * Query params:
 * - ingredient_id (optional): filter to a single ingredient
 */
export async function GET(req: NextRequest) {
  let etabId: string;
  try {
    ({ etabId } = await getEtablissement(req));
  } catch (e) {
    if (e instanceof EtabError) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }

  const ingredientId = req.nextUrl.searchParams.get("ingredient_id");

  // 1 à 4. Dernier inventaire + mouvements, chaque quantité ramenée à l'unité de stock du produit (lib/stock)
  const { inventaire: lastInv, stocks, fiches } = await calculerStock(etabId, { ingredientIds: ingredientId ? [ingredientId] : undefined });
  const stockMap = new Map<string, StockProduit | null>(stocks);

  // 5. Also include all ingredients linked via popina_products (even without movements)
  const { data: popinaLinked } = await supabaseAdmin
    .from("popina_products")
    .select("ingredient_id")
    .eq("active", true)
    .not("ingredient_id", "is", null);

  for (const p of popinaLinked ?? []) {
    if (p.ingredient_id && !stockMap.has(p.ingredient_id)) {
      stockMap.set(p.ingredient_id, null);
    }
  }

  // Also include ingredients from recipes linked via popina_products
  const { data: popinaRecipeLinked } = await supabaseAdmin
    .from("popina_products")
    .select("kitchen_recipe_id")
    .eq("active", true)
    .not("kitchen_recipe_id", "is", null);

  const recipeIds = [...new Set((popinaRecipeLinked ?? []).map(p => p.kitchen_recipe_id!))];
  if (recipeIds.length > 0) {
    const { data: recipeLines } = await supabaseAdmin
      .from("kitchen_recipe_lines")
      .select("ingredient_id")
      .in("recipe_id", recipeIds)
      .not("ingredient_id", "is", null);
    for (const l of recipeLines ?? []) {
      if (l.ingredient_id && !stockMap.has(l.ingredient_id)) {
        stockMap.set(l.ingredient_id, null);
      }
    }
  }

  // 6. Get ingredient details
  const ids = [...stockMap.keys()];
  if (ids.length === 0) {
    return NextResponse.json({ inventory_date: lastInv?.date ?? null, items: [] });
  }

  const manquantes = ids.filter((id) => !fiches.has(id));
  const ingMap = new Map([...fiches, ...(manquantes.length ? await chargerFichesStock(manquantes) : new Map())]);

  const arrondi = (n: number) => Math.round(n * 100) / 100;
  const items = ids.map((id) => {
    const s = stockMap.get(id) ?? { stock: 0, receptions: 0, ventes: 0, unite: libelleUniteStock(ingMap.get(id)), a_completer: null };
    const ing = ingMap.get(id);
    return {
      ingredient_id: id,
      name: ing?.name ?? "?",
      category: ing?.category ?? null,
      unit: s.unite,
      stock: arrondi(s.stock),
      receptions: arrondi(s.receptions),
      ventes: arrondi(s.ventes),
      stock_min: ing?.stock_min ? Number(ing.stock_min) : null,
      stock_objectif: ing?.stock_objectif ? Number(ing.stock_objectif) : null,
      alerte: ing?.stock_min ? s.stock <= Number(ing.stock_min) : false,
      a_completer: s.a_completer,
    };
  }).sort((a, b) => a.name.localeCompare(b.name, "fr"));

  return NextResponse.json({
    inventory_date: lastInv?.date ?? null,
    items,
  });
}
