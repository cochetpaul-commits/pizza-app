import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { toutesLesPages } from "@/lib/supabaseChunks";

/**
 * Ventes de la caisse → sorties de stock (30/11/2026 : une seule version pour la tâche de nuit et le bouton
 * « recalculer 30 jours », qui écrivaient chacun leurs mouvements et se cumulaient).
 *
 * Pour chaque jour : un mouvement « vente » par produit et par unité, dans l'unité de la recette ou de la dose
 * (g, cl, pc). La conversion vers l'unité de stock se fait à la lecture (unites.ts). Rejouable : les mouvements
 * du jour sont remplacés.
 *   A) touche → doses (popina_dose_map) : dose × ventes
 *   B) touche → produit : 1 vente = 1 pièce
 *   C) touche → fiche technique : chaque ligne ÷ nombre de portions de la fiche × ventes
 */

const uniteBrute = (u: string | null | undefined): string => {
  const s = String(u ?? "").trim().toLowerCase();
  if (!s) return "g";
  if (s === "pcs" || s === "pc" || s === "piece" || s === "pièce") return "pc";
  return s;
};

export const joursEntre = (du: string, au: string): string[] => {
  const out: string[] = [];
  const fin = new Date(`${au}T12:00:00Z`).getTime();
  for (let t = new Date(`${du}T12:00:00Z`).getTime(); t <= fin && out.length < 92; t += 86400000) out.push(new Date(t).toISOString().slice(0, 10));
  return out;
};

export type Touche = { id: string; name: string | null; ingredient_id: string | null; kitchen_recipe_id: string | null; active: boolean | null };

/**
 * Une touche par nom : la touche active d'abord ; une touche retirée de la caisse ne sert que si aucune touche
 * active ne porte ce nom. À égalité, celle qui est reliée à un produit ou à une fiche.
 */
export function choisirTouches(touches: Touche[]): Touche[] {
  const rang = (t: Touche) => (t.active ? 2 : 0) + (t.ingredient_id || t.kitchen_recipe_id ? 1 : 0);
  const parNom = new Map<string, Touche>();
  for (const t of touches) {
    const k = String(t.name ?? "").trim().toLowerCase();
    if (!k) continue;
    const deja = parNom.get(k);
    if (!deja || rang(t) > rang(deja)) parNom.set(k, t);
  }
  return [...parNom.values()];
}

export type ResultatSync = { jours: number; lignes_ventes: number; touches_reconnues: number; touches_inconnues: number; fiches_decomposees: number; mouvements: number };

export async function syncVentesEtab(etabId: string, du: string, au: string): Promise<ResultatSync> {
  const jours = joursEntre(du, au);
  const res: ResultatSync = { jours: jours.length, lignes_ventes: 0, touches_reconnues: 0, touches_inconnues: 0, fiches_decomposees: 0, mouvements: 0 };
  if (!jours.length) return res;

  const { data: ventes, error: eV } = await toutesLesPages<{ description: string | null; quantite: number | null; date_service: string }>((de, a) => supabaseAdmin
    .from("ventes_lignes").select("description, quantite, date_service")
    .eq("etablissement_id", etabId).eq("type_ligne", "Produit").eq("annule", false)
    .gte("date_service", du).lte("date_service", au).order("id").range(de, a));
  if (eV) throw new Error(eV.message);
  res.lignes_ventes = ventes?.length ?? 0;

  const [{ data: products }, { data: doseMaps }] = await Promise.all([
    // Touches retirées de la caisse comprises (25/12/2026) : au changement de carte, les anciennes touches passent
    // inactives, et recalculer des jours passés perdait alors les sorties de stock des plats de l'ancienne carte.
    supabaseAdmin.from("popina_products").select("id, name, ingredient_id, kitchen_recipe_id, active").order("id"),
    supabaseAdmin.from("popina_dose_map").select("popina_product_id, ingredient_id, dose, dose_unit"),
  ]);
  const toucheParNom = new Map<string, { id: string; ingredient_id: string | null; kitchen_recipe_id: string | null }>();
  for (const p of choisirTouches((products ?? []) as Touche[])) toucheParNom.set(String(p.name ?? "").trim().toLowerCase(), p);
  const dosesParTouche = new Map<string, { ingredient_id: string; dose: number; unite: string }[]>();
  for (const d of doseMaps ?? []) {
    const arr = dosesParTouche.get(d.popina_product_id as string) ?? [];
    arr.push({ ingredient_id: d.ingredient_id as string, dose: Number(d.dose) || 0, unite: uniteBrute(d.dose_unit as string | null) });
    dosesParTouche.set(d.popina_product_id as string, arr);
  }
  const recetteIds = [...new Set((products ?? []).map((p) => p.kitchen_recipe_id as string | null).filter((x): x is string => !!x))];
  const lignesParRecette = new Map<string, { ingredient_id: string; qte: number; unite: string }[]>();
  for (let i = 0; i < recetteIds.length; i += 150) {
    const lot = recetteIds.slice(i, i + 150);
    const [{ data: lignes }, { data: recettes }] = await Promise.all([
      toutesLesPages((de, a) => supabaseAdmin.from("kitchen_recipe_lines").select("id, recipe_id, ingredient_id, qty, unit").in("recipe_id", lot).order("id").range(de, a)),
      supabaseAdmin.from("kitchen_recipes").select("id, portions_count").in("id", lot),
    ]);
    // Une vente = une portion : la fiche est écrite pour N portions
    const portions = new Map((recettes ?? []).map((r) => [r.id as string, Math.max(1, Number(r.portions_count) || 1)]));
    for (const l of lignes ?? []) {
      if (!l.ingredient_id) continue;
      const arr = lignesParRecette.get(l.recipe_id as string) ?? [];
      arr.push({ ingredient_id: l.ingredient_id as string, qte: (Number(l.qty) || 0) / (portions.get(l.recipe_id as string) ?? 1), unite: uniteBrute(l.unit as string | null) });
      lignesParRecette.set(l.recipe_id as string, arr);
    }
  }

  // Ventes par jour et par touche
  const parJour = new Map<string, Map<string, number>>();
  for (const v of ventes ?? []) {
    const nom = String(v.description ?? "").trim().toLowerCase();
    if (!nom) continue;
    const m = parJour.get(v.date_service) ?? new Map<string, number>();
    m.set(nom, (m.get(nom) ?? 0) + (v.quantite ?? 1));
    parJour.set(v.date_service, m);
  }
  const reconnues = new Set<string>(), inconnues = new Set<string>(), decomposees = new Set<string>();

  for (const jour of jours) {
    const conso = new Map<string, { ingredient_id: string; unite: string; qte: number }>();
    const ajouter = (ingredient_id: string, qte: number, unite: string) => {
      if (!qte) return;
      const k = `${ingredient_id}|${unite}`;
      const c = conso.get(k) ?? { ingredient_id, unite, qte: 0 };
      c.qte += qte; conso.set(k, c);
    };
    for (const [nom, vendus] of parJour.get(jour) ?? []) {
      const t = toucheParNom.get(nom);
      if (!t) { inconnues.add(nom); continue; }
      reconnues.add(nom);
      const doses = dosesParTouche.get(t.id);
      if (doses?.length) for (const d of doses) ajouter(d.ingredient_id, vendus * d.dose, d.unite);
      else if (t.ingredient_id) ajouter(t.ingredient_id, vendus, "pc");
      else if (t.kitchen_recipe_id) {
        const lignes = lignesParRecette.get(t.kitchen_recipe_id);
        if (lignes) { decomposees.add(t.kitchen_recipe_id); for (const l of lignes) ajouter(l.ingredient_id, vendus * l.qte, l.unite); }
      }
    }
    // Remplace les mouvements du jour : ceux de la tâche de nuit, et les anciens agrégats du bouton manuel
    const ref = `ventes_sync_${jour}_${jour}`;
    const { error: eD } = await supabaseAdmin.from("stock_movements").delete().eq("etablissement_id", etabId).eq("reference_type", ref);
    if (eD) throw new Error(eD.message);
    const { error: eD2 } = await supabaseAdmin.from("stock_movements").delete().eq("etablissement_id", etabId).eq("type", "vente").eq("reference_type", "ventes_sync")
      .gte("created_at", `${jour}T00:00:00`).lte("created_at", `${jour}T23:59:59`);
    if (eD2) throw new Error(eD2.message);
    const lignes = [...conso.values()].map((c) => ({
      etablissement_id: etabId, ingredient_id: c.ingredient_id, type: "vente" as const,
      quantity: -Math.round(c.qte * 1000) / 1000, unit: c.unite, reference_type: ref, note: `Ventes du ${jour}`,
      // Midi du jour de service : un inventaire clôturé le soir, après le service, ne redéduit pas les ventes du jour
      created_at: `${jour}T12:00:00Z`,
    }));
    for (let i = 0; i < lignes.length; i += 500) {
      const { error } = await supabaseAdmin.from("stock_movements").insert(lignes.slice(i, i + 500));
      if (error) throw new Error(error.message);
    }
    res.mouvements += lignes.length;
  }
  res.touches_reconnues = reconnues.size; res.touches_inconnues = inconnues.size; res.fiches_decomposees = decomposees.size;
  return res;
}
