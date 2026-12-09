import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { enGrammes, etapesDepuisProcedure, type SousFiche } from "@/lib/sousFiches";

/**
 * Recette des préparations maison (fiches dont le produit de sortie est l'un de ces ingrédients), suivies sur trois
 * niveaux. Sert l'écran Produire, le volet de lecture et la fiche technique imprimée. Aucune donnée de prix.
 */
export async function chargerSousFiches(ids: string[]): Promise<{ sousFiches: Record<string, SousFiche>; error: string | null }> {
  const sousFiches: Record<string, SousFiche> = {};
  let aChercher = ids;
  for (let niveau = 0; niveau < 3 && aChercher.length; niveau++) {
    const { data: fiches, error } = await supabaseAdmin.from("kitchen_recipes")
      .select("id, name, yield_grams, portions_count, nb_parts, procedure, output_ingredient_id, is_active, updated_at")
      .in("output_ingredient_id", aChercher).order("updated_at", { ascending: false });
    if (error) return { sousFiches, error: error.message };
    const retenues = new Map<string, NonNullable<typeof fiches>[number]>();
    for (const f of fiches ?? []) { const k = f.output_ingredient_id as string; if (f.is_active !== false && !retenues.has(k)) retenues.set(k, f); }
    if (!retenues.size) break;
    const { data: lignes, error: e2 } = await supabaseAdmin.from("kitchen_recipe_lines")
      .select("recipe_id, ingredient_id, qty, unit, sort_order, ingredients(name)").in("recipe_id", [...retenues.values()].map((f) => f.id)).order("sort_order");
    if (e2) return { sousFiches, error: e2.message };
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
  return { sousFiches, error: null };
}
