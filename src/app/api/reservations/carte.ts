import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { estPlatDeCarte, type PlatCarte } from "@/lib/reservationsPreferences";

/**
 * La carte actuelle de l'établissement, pour les plats habituels d'un client : les touches actives de la caisse
 * (`popina_products`, tenues à jour par la synchronisation du catalogue Popina). C'est la source la plus juste pour
 * « ce que le client commande » : elle porte les plats, les antipasti, les desserts, les vins au verre, les cocktails et
 * les boissons sous le nom que la salle tape, et une touche retirée de la caisse y devient inactive (le plat est alors
 * « plus à la carte »). Les fiches techniques (`kitchen_recipes`) mêlent préparations et brouillons et n'ont ni les
 * vins ni les boissons ; la cave (`wines`) n'a que les bouteilles.
 * Seuls l'identifiant, le nom et la catégorie de la touche sont lus : AUCUN prix, AUCUN coût.
 * La caisse Popina est celle de Bello Mio : la table n'a pas de colonne d'établissement, la carte est donc vide pour
 * tout autre établissement (Piccola Mia a une autre caisse). Lève une erreur si la base ne répond pas.
 */
export async function lireCarteEtab(etabId: string): Promise<PlatCarte[]> {
  const { data: etab, error: e1 } = await supabaseAdmin.from("etablissements").select("slug").eq("id", etabId).maybeSingle();
  if (e1) throw new Error(e1.message);
  if (!etab || String(etab.slug ?? "").includes("piccola")) return [];
  const carte: PlatCarte[] = [];
  for (let debut = 0; debut < 5000; debut += 1000) {
    const { data, error } = await supabaseAdmin.from("popina_products").select("id, name, category").eq("active", true).order("name").order("id").range(debut, debut + 999);
    if (error) throw new Error(error.message);
    for (const l of (data ?? []) as { id: unknown; name: unknown; category: unknown }[]) {
      const plat = { id: String(l.id ?? ""), nom: typeof l.name === "string" ? l.name.replace(/\s+/g, " ").trim().slice(0, 120) : "", type: typeof l.category === "string" ? l.category.replace(/\s+/g, " ").trim().slice(0, 60) : "" };
      if (plat.id && estPlatDeCarte(plat)) carte.push(plat);
    }
    if ((data ?? []).length < 1000) break;
  }
  return carte;
}
