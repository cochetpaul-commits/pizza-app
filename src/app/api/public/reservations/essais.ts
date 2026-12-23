import { createHmac } from "node:crypto";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { FENETRE_ESSAIS_SECONDES } from "@/lib/reservationsPublic";

/**
 * Le compteur d'essais des routes publiques du cahier (demande en ligne et page de suivi). Chaque valeur (adresse de
 * connexion, numéro, e-mail…) est notée sous une empreinte, jamais en clair, par la fonction SQL
 * noter_essais_reservation, qui rend le nombre d'essais de chacune sur la fenêtre, celui-ci compris. Les lignes
 * s'effacent au bout d'un jour. Le type entre dans l'empreinte : les essais du suivi ne se mêlent pas à ceux des demandes.
 * Lève une erreur si la base ne répond pas : l'appelant refuse alors plutôt que de laisser passer sans compter.
 */
export async function compterEssais<T extends string>(etabId: string, valeurs: Partial<Record<T, string | null>>): Promise<Partial<Record<T, number>>> {
  const secret = process.env.SUPABASE_SERVICE_ROLE_KEY ?? "";
  const cles = new Map<string, T>();
  for (const [type, valeur] of Object.entries(valeurs) as [T, string | null | undefined][]) {
    if (valeur) cles.set(`${type}:${createHmac("sha256", secret).update(`${type}:${valeur}`).digest("hex").slice(0, 40)}`, type);
  }
  const compteurs: Partial<Record<T, number>> = {};
  if (cles.size === 0) return compteurs;
  const { data, error } = await supabaseAdmin.rpc("noter_essais_reservation", { p_etab: etabId, p_cles: [...cles.keys()], p_secondes: FENETRE_ESSAIS_SECONDES });
  if (error) throw new Error(error.message);
  for (const l of (data ?? []) as { cle: string; essais: number }[]) {
    const type = cles.get(l.cle);
    if (type) compteurs[type] = Number(l.essais) || 0;
  }
  return compteurs;
}
