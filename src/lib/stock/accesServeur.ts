import { NextResponse } from "next/server";
import { getEtablissement, EtabError, roleDenied } from "@/lib/getEtablissement";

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
