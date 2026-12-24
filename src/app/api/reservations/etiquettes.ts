import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { CLE_ETIQUETTES, lireCatalogue, type CatalogueEtiquettes } from "@/lib/reservationsEtiquettes";

/**
 * Le catalogue des étiquettes de l'établissement (`etablissement_params`, clé « reservations_etiquettes »), lu côté
 * serveur seulement. Rien d'enregistré : le catalogue de départ (`enregistre` à faux). Une lecture en échec lève une
 * erreur : rendre le catalogue de départ à sa place montrerait à un équipier des étiquettes que l'établissement a
 * rangées dans une catégorie réservée. `version` : la date du dernier enregistrement, pour la garde du PUT.
 */
export async function lireCatalogueEtab(etabId: string): Promise<{ catalogue: CatalogueEtiquettes; enregistre: boolean; version: string | null }> {
  const { data, error } = await supabaseAdmin.from("etablissement_params").select("valeur, updated_at").eq("etablissement_id", etabId).eq("cle", CLE_ETIQUETTES).maybeSingle();
  if (error) throw new Error(error.message);
  return { catalogue: lireCatalogue(data?.valeur ?? null), enregistre: data?.valeur != null, version: (data?.updated_at as string | null | undefined) ?? null };
}
