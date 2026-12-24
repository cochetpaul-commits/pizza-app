import { NextRequest, NextResponse } from "next/server";
import { RECHERCHE_PLATS_MAX, chercherPlats } from "@/lib/reservationsPreferences";
import { accesReservations } from "../acces";
import { lireCarteEtab } from "../carte";

export const runtime = "nodejs";

/**
 * Recherche dans la carte actuelle de l'établissement, pour les plats habituels d'un client (26/12/2026).
 * Réservée à qui a le cahier (accesReservations) et bornée à l'établissement en cours.
 * GET ?q=… : { plats: [{ id, nom, type }] }, 20 au plus, les noms qui commencent par ce qui est tapé d'abord.
 *   `type` : la catégorie de la touche de caisse (antipasti, vins, pizze…). Jamais de prix ni de coût.
 *   Moins de 2 lettres : liste vide. Ce qui est cherché est un nom de plat, pas une donnée de client.
 * 500 : la carte n'a pas pu être lue.
 */
export async function GET(req: NextRequest) {
  const a = await accesReservations(req);
  if ("erreur" in a) return a.erreur;
  const q = (req.nextUrl.searchParams.get("q") ?? "").slice(0, 60);
  try {
    return NextResponse.json({ plats: chercherPlats(await lireCarteEtab(a.etabId), q, RECHERCHE_PLATS_MAX) });
  } catch {
    return NextResponse.json({ error: "La carte n'a pas pu être lue. Réessayez." }, { status: 500 });
  }
}
