import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { lireAssises, suivreAssise, type Assises } from "@/lib/reservationsAssises";
import type { StatutResa } from "@/lib/reservations";
import { ecrireParam } from "./acces";

/**
 * L'instant où une réservation passe à table, rangé dans `etablissement_params` (clé à part des réglages) : des
 * identifiants et des heures, jamais un nom, et rien au-delà de 36 heures. Accessoire : illisible ou non écrit, le
 * changement d'état passe quand même et l'écran n'affiche pas de temps.
 */
export const CLE_ASSISES = "reservations_assises";

async function lire(etabId: string): Promise<{ assises: Assises; version: string | null } | null> {
  const { data, error } = await supabaseAdmin.from("etablissement_params").select("valeur, updated_at").eq("etablissement_id", etabId).eq("cle", CLE_ASSISES).maybeSingle();
  if (error) return null;
  return { assises: lireAssises(data?.valeur, new Date()), version: (data?.updated_at as string | null | undefined) ?? null };
}
export async function lireAssisesEtab(etabId: string): Promise<Assises> {
  try { return (await lire(etabId))?.assises ?? {}; } catch { return {}; }
}
/** Note l'instant après un passage à table ; rend celui qui vaut pour cette réservation */
export async function noterAssise(etabId: string, userId: string, r: { id: string; jour: string; statut: StatutResa; avant: StatutResa | null; reprise: boolean }): Promise<string | null> {
  try {
    // Deux tables installées au même instant depuis deux postes : on relit et on refait
    for (let essai = 0; essai < 4; essai++) {
      const lu = await lire(etabId);
      if (!lu) return null;
      const suite = suivreAssise(lu.assises, r, new Date());
      if (!suite) return lu.assises[r.id] ?? null;
      const issue = await ecrireParam(etabId, userId, CLE_ASSISES, suite, lu.version);
      if (issue === "ok") return suite[r.id] ?? null;
      if (issue === "erreur") break;
    }
    console.error("[reservations] heure d'installation non notée");
  } catch (e) {
    console.error("[reservations] heure d'installation :", e);
  }
  return null;
}
