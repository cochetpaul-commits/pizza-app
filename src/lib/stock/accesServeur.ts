import { NextResponse } from "next/server";
import { getEtablissement, EtabError, roleDenied } from "@/lib/getEtablissement";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { cleEtab } from "@/lib/zonesEtablissement";

/**
 * Réglages et écritures du stock (recalcul des sorties, doses des touches de caisse, ajustement manuel) :
 * direction et managers de l'établissement courant seulement, comme l'écran Réglages › Stock et doses.
 * Renvoie l'établissement et l'appelant, ou la réponse de refus (401 / 403).
 */
export async function responsableStock(req: Request): Promise<{ etabId: string; userId: string } | NextResponse> {
  let acces;
  try {
    acces = await getEtablissement(req);
  } catch (e) {
    if (e instanceof EtabError) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
  const refus = await roleDenied(req, ["group_admin", "manager"]);
  if (refus) return refus;
  return { etabId: acces.etabId, userId: acces.userId };
}

/**
 * Parmi ces fiches produits, celles que l'établissement peut régler (id → nom) : les siennes (`etablissement_id`) et
 * les fiches partagées entre les deux restaurants (colonne `establishments`). Relecture Sécurité du 25/12/2026 :
 * des touches de la caisse de Bello Mio sont liées à des fiches rangées chez Piccola Mia mais partagées.
 */
export async function fichesReglables(etabId: string, ids: string[]): Promise<Map<string, string>> {
  const noms = new Map<string, string>();
  if (ids.length === 0) return noms;
  const { data: etab } = await supabaseAdmin.from("etablissements").select("slug").eq("id", etabId).maybeSingle();
  const cle = cleEtab(etab?.slug as string | null | undefined);
  for (let i = 0; i < ids.length; i += 150) {
    const { data } = await supabaseAdmin.from("ingredients").select("id, name, etablissement_id, establishments").in("id", ids.slice(i, i + 150));
    for (const f of (data ?? []) as { id: string; name: string; etablissement_id: string | null; establishments: string[] | null }[]) {
      if (f.etablissement_id === etabId || (cle != null && (f.establishments ?? []).includes(cle))) noms.set(f.id, f.name);
    }
  }
  return noms;
}
