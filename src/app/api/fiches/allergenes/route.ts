import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { calculerAllergenes, indexerSorties, type ContexteAllergenes, type ProduitAllergenes } from "@/lib/fiche/allergenesFiche";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/fiches/allergenes — allergènes d'une liste d'ingrédients, sous-préparations suivies.
 * Même règle que la Carte (src/lib/fiche/allergenesFiche.ts) : le formulaire de la fiche l'appelle
 * pour ne plus contredire ce que voit la salle. Lecture seule, réservée aux comptes connectés.
 * body : { ingredient_ids: string[], pizza?: boolean }
 */
export async function POST(req: NextRequest) {
  const token = (req.headers.get("authorization") ?? "").replace("Bearer ", "");
  if (!token) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  const { data: auth } = await supabaseAdmin.auth.getUser(token);
  if (!auth?.user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });

  const corps = (await req.json().catch(() => ({}))) as { ingredient_ids?: unknown; pizza?: unknown };
  const ids = Array.isArray(corps.ingredient_ids) ? corps.ingredient_ids.filter((x): x is string => typeof x === "string" && /^[0-9a-f-]{36}$/i.test(x)).slice(0, 300) : [];

  const [{ data: fiches, error: e1 }, l1, l2] = await Promise.all([
    supabaseAdmin.from("kitchen_recipes").select("id, output_ingredient_id, is_active").not("output_ingredient_id", "is", null),
    supabaseAdmin.from("kitchen_recipe_lines").select("recipe_id, ingredient_id").order("id").range(0, 999),
    supabaseAdmin.from("kitchen_recipe_lines").select("recipe_id, ingredient_id").order("id").range(1000, 4999),
  ]);
  if (e1 || l1.error || l2.error) return NextResponse.json({ error: "Lecture des fiches impossible" }, { status: 500 });

  const lignesParFiche = new Map<string, (string | null)[]>();
  for (const l of [...(l1.data ?? []), ...(l2.data ?? [])]) { const a = lignesParFiche.get(l.recipe_id); if (a) a.push(l.ingredient_id); else lignesParFiche.set(l.recipe_id, [l.ingredient_id]); }
  const fichesParSortie = indexerSorties(fiches ?? []);

  // Tous les produits atteints en descendant dans les sous-préparations
  const atteints = new Set<string>(ids); const pile = [...ids];
  while (pile.length) for (const f of fichesParSortie.get(pile.pop() as string) ?? []) for (const id of lignesParFiche.get(f) ?? []) if (id && !atteints.has(id)) { atteints.add(id); pile.push(id); }
  const produits = new Map<string, ProduitAllergenes>();
  const liste = [...atteints];
  for (let i = 0; i < liste.length; i += 150) {
    const { data, error } = await supabaseAdmin.from("ingredients").select("id, name, allergens").in("id", liste.slice(i, i + 150));
    if (error) return NextResponse.json({ error: "Lecture des produits impossible" }, { status: 500 });
    for (const p of data ?? []) produits.set(p.id, p);
  }
  const ctx: ContexteAllergenes = { lignesParFiche, fichesParSortie, produits };
  return NextResponse.json(calculerAllergenes(ids, ctx, { pizza: corps.pizza === true }));
}
