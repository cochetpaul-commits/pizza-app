import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getEtablissement, EtabError } from "@/lib/getEtablissement";
import { historique, joursPris, soldeRepos, type Mouvement } from "@/lib/planning/reposCompensateur";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Compteur de repos compensateur d'une personne (24/12/2026), réservé aux responsables.
 * GET ?employe_id : solde du jour et historique.
 * POST { employe_id, nature: "initial" | "correction", heures, date_effet, note } : solde de départ repris de Combo, ou correction.
 * DELETE ?id : retire un solde de départ ou une correction (jamais une ligne « acquis » : elle se règle dans la paie).
 * Les heures acquises par période s'écrivent depuis /api/rh/export-paie (PATCH).
 */
const MOUVEMENT = "id, employe_id, nature, heures, date_effet, periode_du, periode_au, detail, note, created_at";
const JOUR = /^\d{4}-\d{2}-\d{2}$/;
const aujourdhui = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
const refus = (e: unknown) => { if (e instanceof EtabError) return NextResponse.json({ error: e.message }, { status: e.status }); throw e; };

async function responsable(req: NextRequest) {
  const { etabId, userId } = await getEtablissement(req);
  const { data: prof } = await supabaseAdmin.from("profiles").select("role").eq("id", userId).maybeSingle();
  if (prof?.role !== "group_admin" && prof?.role !== "manager") throw new EtabError("Réservé aux responsables", 403);
  return { etabId, userId };
}
/** La personne doit travailler dans l'établissement du responsable. */
async function employeDe(etabId: string, id: string | null | undefined) {
  if (!id) throw new EtabError("Personne attendue", 400);
  const { data } = await supabaseAdmin.from("employes").select("id").eq("id", id).contains("etablissements_ids", [etabId]).maybeSingle();
  if (!data) throw new EtabError("Personne inconnue dans cet établissement", 404);
  return data.id as string;
}

export async function GET(req: NextRequest) {
  try {
    const { etabId } = await responsable(req);
    const id = await employeDe(etabId, req.nextUrl.searchParams.get("employe_id"));
    const [{ data: mouvements, error }, { data: absences }, { data: contrat }, { data: etab }] = await Promise.all([
      supabaseAdmin.from("repos_compensateurs").select(MOUVEMENT).eq("etablissement_id", etabId).eq("employe_id", id),
      supabaseAdmin.from("absences").select("date_debut, date_fin, heures").eq("employe_id", id).eq("type", "repos_compensateur").eq("statut", "valide"),
      supabaseAdmin.from("contrats").select("heures_semaine, jours_semaine").eq("employe_id", id).eq("actif", true).order("date_debut", { ascending: false }).limit(1).maybeSingle(),
      supabaseAdmin.from("etablissements").select("jours_fermeture").eq("id", etabId).maybeSingle(),
    ]);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    const journal = (mouvements ?? []).map((m) => ({ ...m, heures: Number(m.heures) })) as Mouvement[];
    const fermes = new Set<number>(((etab?.jours_fermeture as number[] | null) ?? []).map(Number));
    const prises = (absences ?? []).map((a) => ({ date_debut: a.date_debut as string, date_fin: a.date_fin as string, prises: joursPris(a, Number(contrat?.heures_semaine ?? 35), contrat?.jours_semaine ?? null, fermes) }));
    const jour = aujourdhui();
    return NextResponse.json({
      solde: soldeRepos(journal, prises.flatMap((p) => p.prises), jour),
      // le repos déjà posé dans l'avenir est compté dans l'historique, pas encore dans le solde du jour
      historique: historique(journal, prises),
    });
  } catch (e) { return refus(e); }
}

export async function POST(req: NextRequest) {
  try {
    const { etabId, userId } = await responsable(req);
    const body = (await req.json().catch(() => ({}))) as { employe_id?: string; nature?: string; heures?: unknown; date_effet?: string; note?: string };
    const id = await employeDe(etabId, body.employe_id);
    if (body.nature !== "initial" && body.nature !== "correction") return NextResponse.json({ error: "Nature attendue : solde de départ ou correction." }, { status: 400 });
    const heures = Math.round(Number(body.heures) * 100) / 100;
    if (!Number.isFinite(heures) || Math.abs(heures) > 2000 || (body.nature === "correction" && heures === 0) || (body.nature === "initial" && heures < 0)) return NextResponse.json({ error: "Nombre d'heures attendu." }, { status: 400 });
    const date = body.date_effet ?? "";
    if (!JOUR.test(date) || date > aujourdhui()) return NextResponse.json({ error: "Date attendue, aujourd'hui au plus tard." }, { status: 400 });
    if (body.nature === "initial") {
      const { count } = await supabaseAdmin.from("repos_compensateurs").select("id", { count: "exact", head: true }).eq("etablissement_id", etabId).eq("employe_id", id).eq("nature", "initial");
      if ((count ?? 0) > 0) return NextResponse.json({ error: "Un solde de départ existe déjà : retirez-le d'abord, ou saisissez une correction." }, { status: 409 });
    }
    const { error } = await supabaseAdmin.from("repos_compensateurs").insert({ etablissement_id: etabId, employe_id: id, nature: body.nature, heures, date_effet: date, note: String(body.note ?? "").trim().slice(0, 300) || null, cree_par: userId });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  } catch (e) { return refus(e); }
}

export async function DELETE(req: NextRequest) {
  try {
    const { etabId } = await responsable(req);
    const id = req.nextUrl.searchParams.get("id") ?? "";
    const { error, count } = await supabaseAdmin.from("repos_compensateurs").delete({ count: "exact" }).eq("id", id).eq("etablissement_id", etabId).in("nature", ["initial", "correction"]);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    if (!count) return NextResponse.json({ error: "Ligne introuvable, ou acquise dans une paie." }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (e) { return refus(e); }
}
