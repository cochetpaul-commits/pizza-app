import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { VENUS } from "@/lib/reservations";
import { maintenantParis } from "@/lib/reservationsPublic";
import { statsFichier, type FicheStat } from "@/lib/reservationsStatsClients";
import { accesReservations, lireReglagesEtab } from "../../acces";
import { lireCatalogueEtab } from "../../etiquettes";

/**
 * GET : le fichier clients en chiffres (25/12/2026), bas de la page /reservations/statistiques. Managers et direction qui
 * ont le cahier, établissement en cours seulement : les mêmes personnes que le fichier clients. Rien n'est écrit.
 * Rend des nombres, et pour les MEILLEURS_MAX meilleurs clients leur nom, leur numéro (la fiche s'ouvre d'un appui) et
 * leurs étiquettes ; jamais d'e-mail ni de note. Un client bloqué n'est pas dans ce classement.
 * Une lecture en échec est dite : un classement fait sur une partie du fichier serait faux sans qu'on le voie.
 */
export const dynamic = "force-dynamic";
const LOT = 1000, PARTS = 8;
type Reponse = { data: unknown; error: { code?: string } | null };
type Bornable = { order: (c: string) => Bornable; gt: (c: string, v: string) => Bornable; gte: (c: string, v: string) => Bornable; lt: (c: string, v: string) => Bornable; limit: (n: number) => PromiseLike<Reponse> };

/**
 * Toutes les lignes d'une lecture. Chaque lot repart après le dernier identifiant lu, et non d'un rang : une ligne ajoutée
 * ou changée d'état pendant la lecture ne fait compter personne deux fois. Les identifiants (uuid au hasard) sont coupés
 * en PARTS tranches égales, lues ensemble.
 */
async function toutLire<T extends { id: string }>(requete: () => unknown): Promise<T[]> {
  const debut = (k: number) => `${(k * (16 / PARTS)).toString(16)}0000000-0000-0000-0000-000000000000`;
  const parts = await Promise.all(Array.from({ length: PARTS }, async (_, k) => {
    const sortie: T[] = [];
    for (let dernier: string | null = null; ;) {
      let q = (requete() as Bornable).order("id");
      q = dernier ? q.gt("id", dernier) : q.gte("id", debut(k));
      if (k + 1 < PARTS) q = q.lt("id", debut(k + 1));
      const { data, error } = await q.limit(LOT);
      if (error) throw new Error(error.code ?? "lecture");
      const lot = (data ?? []) as T[];
      sortie.push(...lot);
      if (lot.length < LOT) return sortie;
      dernier = lot[lot.length - 1].id;
    }
  }));
  return parts.flat();
}

export async function GET(req: NextRequest) {
  const a = await accesReservations(req);
  if ("erreur" in a) return a.erreur;
  if (!a.manager) return NextResponse.json({ error: "Les statistiques sont réservées aux managers et à la direction." }, { status: 403 });
  try {
    const [fiches, passages, reglages, { catalogue }] = await Promise.all([
      toutLire<{ id: string; visites_importees: number | null; importe_le: string | null; bloque: boolean | null; etiquettes: string[] | null }>(() => supabaseAdmin.from("reservation_clients").select("id, visites_importees, importe_le, bloque, etiquettes").eq("etablissement_id", a.etabId)),
      toutLire<{ id: string; client_id: string; jour: string }>(() => supabaseAdmin.from("reservations").select("id, client_id, jour").eq("etablissement_id", a.etabId).in("statut", VENUS).not("client_id", "is", null)),
      lireReglagesEtab(a.etabId), lireCatalogueEtab(a.etabId),
    ]);
    const jours = new Map<string, string[]>();
    for (const v of passages) { const j = jours.get(v.client_id); if (j) j.push(v.jour); else jours.set(v.client_id, [v.jour]); }
    const stats = statsFichier(fiches.map((f): FicheStat => ({ id: f.id, importees: Number(f.visites_importees) || 0, importeLe: f.importe_le, bloque: f.bloque === true, etiquettes: Array.isArray(f.etiquettes) ? f.etiquettes : [], jours: jours.get(f.id) ?? [] })), reglages.habitues, catalogue, maintenantParis(new Date()).jour);
    const ids = stats.meilleurs.map((m) => m.id);
    const noms = ids.length > 0 ? await supabaseAdmin.from("reservation_clients").select("id, nom, prenom, telephone, etiquettes").eq("etablissement_id", a.etabId).in("id", ids) : { data: [], error: null };
    if (noms.error) throw new Error(noms.error.code ?? "noms");
    const parId = new Map((noms.data ?? []).map((n) => [n.id as string, n]));
    return NextResponse.json({
      stats: { ...stats, meilleurs: stats.meilleurs.flatMap((m) => { const n = parId.get(m.id); return n ? [{ ...m, nom: (n.nom as string | null) ?? "", prenom: (n.prenom as string | null) ?? null, telephone: n.telephone as string, etiquettes: Array.isArray(n.etiquettes) ? (n.etiquettes as string[]) : [] }] : []; }) },
      niveaux: reglages.habitues, catalogue,
    });
  } catch (e) {
    console.error("[reservations] statistiques des clients :", e instanceof Error ? e.message : "erreur");
    return NextResponse.json({ error: "Le fichier clients n'a pas pu être lu. Réessayez." }, { status: 500 });
  }
}
