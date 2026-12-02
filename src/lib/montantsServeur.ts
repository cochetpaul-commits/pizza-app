import { callerProfile } from "@/lib/getEtablissement";
import { hasPermission } from "@/lib/permissions";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { verifierJeton } from "@/lib/tablette/jeton";

/**
 * Montants (coûts, prix, marges) côté serveur (05/11/2026) : administrateurs et managers seulement
 * (permission « performances.show_money », exceptions de la fiche employé comprises), jamais la tablette partagée.
 */
export async function montantsAutorises(req: Request): Promise<boolean> {
  const appelant = await callerProfile(req);
  if (!appelant?.role) return false;
  if (req.headers.get("x-employe-tablette")) return false;
  const { data: e } = await supabaseAdmin.from("employes").select("custom_permissions").eq("auth_user_id", appelant.userId).maybeSingle();
  const perms = (e?.custom_permissions ?? undefined) as Record<string, boolean> | undefined;
  return hasPermission(appelant.role, "performances.show_money", perms);
}

/**
 * Récap du mois imprimé depuis la tablette (02/12/2026, demande de Paul : l'imprimante à tickets est reliée à
 * l'iPad de la caisse, en mode tablette). La règle « jamais de montants sur la tablette partagée » tient pour
 * l'équipe : seul un responsable identifié par son code (jeton signé), dont le compte a le droit de voir les
 * montants, peut sortir ce document.
 */
export async function responsableSurTablette(req: Request, etabId: string): Promise<boolean> {
  const jeton = verifierJeton(req.headers.get("x-employe-tablette"));
  if (!jeton || jeton.etab_id !== etabId) return false;
  const { data: e } = await supabaseAdmin.from("employes").select("auth_user_id, custom_permissions").eq("id", jeton.employe_id).eq("actif", true).maybeSingle();
  if (!e?.auth_user_id) return false;
  const { data: p } = await supabaseAdmin.from("profiles").select("role, desactive_le").eq("id", e.auth_user_id as string).maybeSingle();
  if (!p?.role || p.desactive_le) return false;
  return hasPermission(String(p.role), "performances.show_money", (e.custom_permissions ?? undefined) as Record<string, boolean> | undefined);
}
