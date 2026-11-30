import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { toutesLesPages } from "@/lib/supabaseChunks";
import { libelleUniteStock, versUniteStock, type FicheStock } from "@/lib/stock/unites";

/**
 * Stock théorique (30/11/2026) : dernier inventaire clôturé + réceptions − ventes, chaque quantité ramenée à
 * l'unité de stock du produit (voir unites.ts). Une seule source pour l'écran Stock, la cave et les commandes
 * théoriques, qui additionnaient chacune de leur côté des pièces, des colis et des grammes.
 */

export type FicheProduitStock = FicheStock & {
  id: string; name: string; category: string | null;
  stock_min: number | string | null; stock_objectif: number | string | null;
};

export type StockProduit = {
  stock: number; receptions: number; ventes: number;
  /** Libellé de l'unité de stock (« kg », « L », « bouteille », « pièce ») */
  unite: string;
  /** Mouvements laissés de côté faute de conversion possible, et pourquoi (null = tout est compté) */
  a_completer: string | null;
};

export type InventaireRef = { id: string; date: string | null; cloture_at: string | null };

const COLONNES_FICHE = "id, name, category, stock_min, stock_objectif, purchase_unit_label, default_unit, piece_weight_g, piece_volume_ml";

/** Fiches par paquets de 150 : une liste in.(...) trop longue fait échouer la requête (400) */
export async function chargerFichesStock(ids: string[]): Promise<Map<string, FicheProduitStock>> {
  const out = new Map<string, FicheProduitStock>();
  const lots = Array.from({ length: Math.ceil(ids.length / 150) }, (_, i) => ids.slice(i * 150, i * 150 + 150));
  const res = await Promise.all(lots.map(async (lot) => (await supabaseAdmin.from("ingredients").select(COLONNES_FICHE).in("id", lot)).data ?? []));
  for (const f of res.flat() as FicheProduitStock[]) out.set(f.id, f);
  return out;
}

export async function dernierInventaire(etabId: string): Promise<InventaireRef | null> {
  const { data } = await supabaseAdmin.from("inventaires").select("id, date, cloture_at")
    .eq("etablissement_id", etabId).eq("statut", "cloture").order("date", { ascending: false }).limit(1).maybeSingle();
  return (data as InventaireRef | null) ?? null;
}

type Mouvement = { ingredient_id: string; type: string; quantity: number | string; unit: string | null };

export async function calculerStock(etabId: string, opts: { ingredientIds?: string[] } = {}): Promise<{
  inventaire: InventaireRef | null; stocks: Map<string, StockProduit>; fiches: Map<string, FicheProduitStock>;
}> {
  const filtre = opts.ingredientIds && opts.ingredientIds.length ? opts.ingredientIds : null;
  const inv = await dernierInventaire(etabId);

  let lignes: { ingredient_id: string; quantite: number | string | null; unite: string | null }[] = [];
  if (inv?.id) {
    const { data } = await toutesLesPages((de, a) => {
      const r = supabaseAdmin.from("inventaire_lignes").select("ingredient_id, quantite, unite").eq("inventaire_id", inv.id);
      return (filtre ? r.in("ingredient_id", filtre) : r).order("id").range(de, a);
    });
    lignes = (data ?? []) as typeof lignes;
  }
  const { data: mouvements } = await toutesLesPages((de, a) => {
    let r = supabaseAdmin.from("stock_movements").select("ingredient_id, type, quantity, unit").eq("etablissement_id", etabId);
    // Les mouvements « inventaire » de la clôture répètent les lignes de l'inventaire, déjà prises comme point de départ
    if (inv?.cloture_at) r = r.gte("created_at", inv.cloture_at).neq("type", "inventaire");
    if (filtre) r = r.in("ingredient_id", filtre);
    return r.order("id").range(de, a);
  });

  const ids = [...new Set([...lignes.map((l) => l.ingredient_id), ...((mouvements ?? []) as Mouvement[]).map((m) => m.ingredient_id)])];
  const fiches = await chargerFichesStock(ids);
  const stocks = new Map<string, StockProduit>();
  const entree = (id: string): StockProduit => {
    let e = stocks.get(id);
    if (!e) { e = { stock: 0, receptions: 0, ventes: 0, unite: libelleUniteStock(fiches.get(id)), a_completer: null }; stocks.set(id, e); }
    return e;
  };
  for (const l of lignes) {
    const e = entree(l.ingredient_id);
    const c = versUniteStock(Number(l.quantite) || 0, l.unite, fiches.get(l.ingredient_id));
    if (c.quantite == null) e.a_completer = `Inventaire non compté : ${c.raison}`;
    else e.stock += c.quantite;
  }
  for (const m of (mouvements ?? []) as Mouvement[]) {
    const e = entree(m.ingredient_id);
    const c = versUniteStock(Number(m.quantity) || 0, m.unit, fiches.get(m.ingredient_id));
    if (c.quantite == null) { e.a_completer = e.a_completer ?? `${m.type === "vente" ? "Ventes non déduites" : "Entrées non comptées"} : ${c.raison}`; continue; }
    e.stock += c.quantite;
    if (m.type === "reception") e.receptions += c.quantite;
    else if (m.type === "vente") e.ventes += Math.abs(c.quantite);
  }
  return { inventaire: inv, stocks, fiches };
}
