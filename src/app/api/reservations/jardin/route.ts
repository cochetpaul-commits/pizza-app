import { NextRequest, NextResponse } from "next/server";
import { decalerJour, estJour, forcerJardin, jardinDu, type ReglagesResa } from "@/lib/reservations";
import { maintenantParis } from "@/lib/reservationsPublic";
import { accesReservations, ecrireReglages, lirePrevisions, lireReglagesVersion } from "../acces";

export const runtime = "nodejs";

/**
 * Le jardin malgré la pluie (23/12/2026) : quand le jardin est fermé sur un service parce que la pluie est annoncée,
 * un manager ou la direction peut le rouvrir à la main pour ce service-là, ou revenir sur ce choix.
 * POST { jour, service, ouvrir } : rend les réglages (avec les prévisions du jour) et l'état du jardin qui en résulte.
 * Rien d'autre dans les réglages n'est touché. Fermé dans les réglages ou hors saison, le jardin ne se rouvre pas
 * d'ici : cela se change dans les réglages (cadre « Places et jardin »).
 */
export async function POST(req: NextRequest) {
  const a = await accesReservations(req);
  if ("erreur" in a) return a.erreur;
  if (!a.manager) return NextResponse.json({ error: "Ouvrir le jardin malgré la pluie est réservé aux managers et à la direction." }, { status: 403 });
  const corps = (await req.json().catch(() => null)) as { jour?: unknown; service?: unknown; ouvrir?: unknown } | null;
  const jour = corps?.jour, service = corps?.service;
  const aujourdhui = maintenantParis(new Date()).jour;
  if (!estJour(jour) || (service !== "midi" && service !== "soir") || typeof corps?.ouvrir !== "boolean") return NextResponse.json({ error: "Demande illisible." }, { status: 400 });
  // Les prévisions ne vont pas au-delà de quelques jours : un jour passé ou lointain n'a rien à rouvrir
  if (jour < aujourdhui || jour > decalerJour(aujourdhui, 31)) return NextResponse.json({ error: "Ce jour ne peut pas être changé d'ici." }, { status: 400 });
  // Les réglages sont réécrits en entier : on n'écrit que s'ils n'ont pas changé depuis leur lecture, et si quelqu'un
  // les a enregistrés entre-temps (la page des réglages, un autre poste), on relit et on refait, une fois
  let reglages: ReglagesResa | null = null;
  for (let essai = 0; essai < 2 && !reglages; essai++) {
    let lu: { reglages: ReglagesResa; version: string | null };
    try { lu = await lireReglagesVersion(a.etabId); } catch {
      return NextResponse.json({ error: "Les réglages du cahier n'ont pas pu être lus. Rien n'est enregistré." }, { status: 500 });
    }
    const voulu: ReglagesResa = { ...lu.reglages, jardin: forcerJardin(lu.reglages.jardin, jour, service, corps.ouvrir, aujourdhui) };
    const issue = await ecrireReglages(a.etabId, a.userId, voulu, lu.version);
    if (issue === "erreur") return NextResponse.json({ error: "Le jardin n'a pas pu être changé. Réessayez." }, { status: 500 });
    if (issue === "ok") reglages = voulu;
  }
  if (!reglages) return NextResponse.json({ error: "Les réglages viennent d'être changés sur un autre poste : le jardin n'est pas changé. Réessayez." }, { status: 409 });
  const avecMeteo: ReglagesResa = { ...reglages, previsions: await lirePrevisions(jour, jour) };
  return NextResponse.json({ jardin: reglages.jardin, etat: jardinDu(jour, service, avecMeteo) });
}
