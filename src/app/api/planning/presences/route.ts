import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { etabAccessDenied } from "@/lib/getEtablissement";
import { presencesParSemaine, semainesDe, type PresenceSemaine } from "@/lib/planning/presences";
import { chargerPersonnes, chargerShifts } from "@/lib/planning/presencesServeur";
import { ajouterJours } from "@/lib/planning/semaine";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/planning/presences?etablissement_id=X&from=YYYY-MM-DD&to=YYYY-MM-DD   (20/12/2026)
 *
 * Heures de l'équipe par personne et par semaine, pour la masse salariale. Une semaine appartient à la
 * période quand son dimanche y tombe. Chaque semaine vient du planning de l'appli dès qu'il y a des
 * services publiés ou validés ; sinon de l'archive des présences Combo (figée depuis le 20/12/2026).
 * Réponse : { presences, semaines: [{ lundi, source: "app" | "archive" | "vide" }] }.
 */
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const etabId = searchParams.get("etablissement_id");
  const from = searchParams.get("from");
  const to = searchParams.get("to");
  if (!etabId || !from || !to || !/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to) || from > to) {
    return NextResponse.json({ error: "etablissement_id, from, to requis" }, { status: 400 });
  }
  if ((new Date(to).getTime() - new Date(from).getTime()) / 86400000 > 100) return NextResponse.json({ error: "100 jours au plus" }, { status: 400 });
  const denied = await etabAccessDenied(req, etabId, ["group_admin", "manager"]);
  if (denied) return denied;

  const lundis = semainesDe(from, to);
  if (lundis.length === 0) return NextResponse.json({ presences: [], semaines: [] });
  const debut = lundis[0], fin = ajouterJours(lundis[lundis.length - 1], 6);
  const hier = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris" }).format(new Date(Date.now() - 24 * 3600e3));
  try {
    const [shifts, personnes, { data: archive, error }] = await Promise.all([
      chargerShifts(etabId, debut, fin),
      chargerPersonnes(etabId),
      supabaseAdmin.from("combo_presences")
        .select("periode_debut, periode_fin, combo_nom, equipe, employe_id, matched, heures_planifiees, heures_travaillees, heures_contrat, nb_repas, nb_jours_travailles, ecart_total")
        .eq("etablissement_id", etabId).gte("periode_fin", from).lte("periode_fin", to),
    ]);
    if (error) throw new Error(error.message);
    const calculees = presencesParSemaine(shifts, personnes, hier);
    const semainesApp = new Set(calculees.map((p) => p.periode_debut));
    // Même nom qu'en archive pour une même personne : un mois à cheval ne la compte pas deux fois
    const nomArchive = new Map<string, string>();
    for (const a of archive ?? []) if (a.employe_id) nomArchive.set(a.employe_id as string, a.combo_nom as string);
    const presences: PresenceSemaine[] = calculees.map((p) => ({ ...p, combo_nom: (p.employe_id && nomArchive.get(p.employe_id)) || p.combo_nom }));
    // Archive : seulement les semaines que l'appli ne tient pas (et jamais une ligne « mois entier » qui en recouvre une)
    const jours = (a: { periode_debut: string; periode_fin: string }) => (new Date(a.periode_fin).getTime() - new Date(a.periode_debut).getTime()) / 86400000;
    const lignes = ((archive ?? []) as unknown as PresenceSemaine[]).filter((a) => ![...semainesApp].some((l) => l <= a.periode_fin && ajouterJours(l, 6) >= a.periode_debut));
    const hebdo = lignes.filter((a) => jours(a) <= 7);
    presences.push(...lignes.filter((a) => jours(a) <= 7 || !hebdo.some((w) => w.periode_debut <= a.periode_fin && w.periode_fin >= a.periode_debut)).map((a) => ({
      ...a, heures_planifiees: Number(a.heures_planifiees) || 0, heures_travaillees: Number(a.heures_travaillees) || 0, heures_contrat: Number(a.heures_contrat) || 0,
      nb_repas: Number(a.nb_repas) || 0, nb_jours_travailles: Number(a.nb_jours_travailles) || 0, ecart_total: Number(a.ecart_total) || 0,
    })));
    const semainesArchive = new Set(hebdo.map((a) => a.periode_debut));
    return NextResponse.json({
      presences,
      semaines: lundis.map((lundi) => ({ lundi, source: semainesApp.has(lundi) ? "app" : semainesArchive.has(lundi) ? "archive" : "vide" })),
    });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Présences illisibles" }, { status: 500 });
  }
}
