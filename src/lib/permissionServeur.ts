import { NextResponse } from "next/server";
import { callerProfile } from "@/lib/getEtablissement";
import { hasPermission } from "@/lib/permissions";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

/**
 * Gardes des routes serveur par permission (25/12/2026, discussion Sécurité).
 * Le filtre global vérifie seulement qu'un compte est connecté ; une route qui lit ou écrit avec la clé serveur
 * doit vérifier elle-même le droit. Ici, le même droit que l'écran : rôle du compte et exceptions de la fiche employé.
 */
type Appelant = { userId: string; role: string; accessIds: string[] };

/** L'appelant actif, ou la réponse de refus (401 sans compte, 403 compte désactivé). */
export async function appelantActif(req: Request): Promise<Appelant | NextResponse> {
  const p = await callerProfile(req);
  if (!p) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  if (!p.role) return NextResponse.json({ error: "Accès réservé" }, { status: 403 });
  return { userId: p.userId, role: p.role, accessIds: p.accessIds };
}

/** Refuse (401/403) si l'appelant n'a pas la permission. Renvoie null si elle est accordée. */
export async function permissionRefusee(req: Request, cle: string): Promise<NextResponse | null> {
  const a = await appelantActif(req);
  if (a instanceof NextResponse) return a;
  const { data: e } = await supabaseAdmin.from("employes").select("custom_permissions").eq("auth_user_id", a.userId).maybeSingle();
  const perms = (e?.custom_permissions ?? undefined) as Record<string, boolean> | undefined;
  return hasPermission(a.role, cle, perms) ? null : NextResponse.json({ error: "Accès réservé" }, { status: 403 });
}

/** Un établissement est-il ouvert à cet appelant ? Les administrateurs voient tout ; sans établissement connu, eux seuls. */
export function etabOuvert(a: { role: string; accessIds: string[] }, etabIds: (string | null | undefined)[]): boolean {
  if (a.role === "group_admin") return true;
  return etabIds.some((id) => !!id && a.accessIds.includes(id));
}

export const RESPONSABLES = ["group_admin", "manager"];
