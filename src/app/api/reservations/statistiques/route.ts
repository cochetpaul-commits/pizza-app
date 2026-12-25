import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { compte, STATUTS } from "@/lib/reservations";
import { maintenantParis } from "@/lib/reservationsPublic";
import { clientsDeLaPeriode, lirePeriode, periodeAvant, statistiques, type LigneStat } from "@/lib/reservationsStatistiques";
import { accesReservations, lireCapacites, lireReglagesEtab } from "../acces";

/**
 * GET ?du=AAAA-MM-JJ&au=AAAA-MM-JJ : les statistiques du cahier (25/12/2026), page /reservations/statistiques. Managers et
 * direction qui ont le cahier. Ne rend que des nombres : aucun nom, numéro ni identifiant de client. Rien n'est écrit.
 * `precedent` : la période d'avant, de même longueur ; null si le cahier n'était pas encore tenu à son premier jour.
 * Une lecture en échec est dite : un total calculé sur une partie des lignes serait faux sans qu'on le voie.
 */
export const dynamic = "force-dynamic";
const LOT = 1000, DE_FRONT = 6, LOT_CLIENTS = 150;
const COMPTES = STATUTS.filter((statut) => compte({ statut }));

/** Des lectures par petits groupes, pour ne pas en lancer cent à la fois */
async function parGroupes<T>(n: number, lire: (i: number) => Promise<T>): Promise<T[]> {
  const sortie: T[] = [];
  for (let i = 0; i < n; i += DE_FRONT) sortie.push(...(await Promise.all(Array.from({ length: Math.min(DE_FRONT, n - i) }, (_, k) => lire(i + k)))));
  return sortie;
}
async function lireLignes(etabId: string, du: string, au: string): Promise<LigneStat[]> {
  const { count, error } = await supabaseAdmin.from("reservations").select("id", { count: "exact", head: true }).eq("etablissement_id", etabId).gte("jour", du).lte("jour", au);
  if (error || count == null) throw new Error(error?.message ?? "compte illisible");
  const lots = await parGroupes(Math.ceil(count / LOT), async (i) => {
    const { data, error: e } = await supabaseAdmin.from("reservations").select("jour, service, couverts, statut, origine, zone, client_id").eq("etablissement_id", etabId).gte("jour", du).lte("jour", au).order("jour").order("id").range(i * LOT, i * LOT + LOT - 1);
    if (e) throw new Error(e.message);
    return (data ?? []) as unknown as LigneStat[];
  });
  return lots.flat();
}
/** Les visites d'avant la période : celles du cahier et celles reprises de l'ancien outil */
async function lireAvant(etabId: string, ids: string[], du: string): Promise<Map<string, number>> {
  const lots = await parGroupes(Math.ceil(ids.length / LOT_CLIENTS), async (i) => {
    const { data, error } = await supabaseAdmin.from("reservation_clients").select("id, visites_importees, avant:reservations(count)").eq("etablissement_id", etabId)
      .in("id", ids.slice(i * LOT_CLIENTS, (i + 1) * LOT_CLIENTS)).in("avant.statut", COMPTES).lt("avant.jour", du);
    if (error) throw new Error(error.message);
    return (data ?? []) as unknown as { id: string; visites_importees: number | null; avant: { count: number }[] }[];
  });
  return new Map(lots.flat().map((c) => [c.id, (c.visites_importees ?? 0) + (c.avant[0]?.count ?? 0)]));
}

export async function GET(req: NextRequest) {
  const a = await accesReservations(req);
  if ("erreur" in a) return a.erreur;
  if (!a.manager) return NextResponse.json({ error: "Les statistiques sont réservées aux managers et à la direction." }, { status: 403 });
  const q = new URL(req.url).searchParams, p = lirePeriode(q.get("du") ?? "", q.get("au") ?? "", maintenantParis(new Date()).jour);
  if ("erreur" in p) return NextResponse.json({ error: p.erreur }, { status: 400 });
  const avant = periodeAvant(p.du, p.au);
  try {
    const [lignes, reglages, premiere] = await Promise.all([
      lireLignes(a.etabId, avant.du, p.au), lireReglagesEtab(a.etabId),
      supabaseAdmin.from("reservations").select("jour").eq("etablissement_id", a.etabId).in("statut", COMPTES).order("jour").limit(1),
    ]);
    if (premiere.error) throw new Error(premiere.error.message);
    const debutCahier = (premiere.data?.[0]?.jour as string | undefined) ?? null, cap = await lireCapacites(a.etabId, reglages);
    const ids = [...new Set(lignes.filter((l) => l.jour >= p.du && compte(l) && l.client_id).map((l) => l.client_id as string))];
    const clients = clientsDeLaPeriode(lignes, p.du, p.au, await lireAvant(a.etabId, ids, p.du));
    return NextResponse.json({
      ...p, debutCahier, clients, stats: statistiques(lignes, p.du, p.au, reglages, cap, debutCahier),
      precedent: debutCahier && debutCahier <= avant.du ? { ...avant, stats: statistiques(lignes, avant.du, avant.au, reglages, cap, debutCahier).total } : null,
    });
  } catch (e) {
    console.error("[reservations] statistiques :", e instanceof Error ? e.message : "erreur");
    return NextResponse.json({ error: "Les statistiques n'ont pas pu être lues. Réessayez." }, { status: 500 });
  }
}
