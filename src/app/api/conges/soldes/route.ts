import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getEtablissement, EtabError } from "@/lib/getEtablissement";
import { maintenantParis } from "@/lib/planning/pointage";
import { normaliserReprise, soldeConges, type AbsenceCP } from "@/lib/planning/soldesConges";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Soldes de congés payés (18/12/2026).
 * GET : pour un responsable, tous les employés de l'établissement ; pour un salarié, le sien seulement.
 * PUT { employe_id, reprise: { date, n1, n } | null } : le responsable cale le solde sur un bulletin de paie.
 */
type Emp = { id: string; prenom: string; nom: string | null; date_entree: string | null; date_sortie: string | null; cp_n_minus_1: Record<string, unknown> | null; equipes_access: string[] | null; auth_user_id: string | null; affichage_planning: boolean | null };

async function appelant(req: NextRequest) {
  const { etabId, userId } = await getEtablissement(req);
  const { data: prof } = await supabaseAdmin.from("profiles").select("role").eq("id", userId).maybeSingle();
  return { etabId, userId, responsable: prof?.role === "group_admin" || prof?.role === "manager" };
}

export async function GET(req: NextRequest) {
  try {
    const { etabId, userId, responsable } = await appelant(req);
    const { data, error } = await supabaseAdmin.from("employes").select("id, prenom, nom, date_entree, date_sortie, cp_n_minus_1, equipes_access, auth_user_id, affichage_planning").contains("etablissements_ids", [etabId]).eq("actif", true).order("prenom");
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    const emps = ((data ?? []) as Emp[]).filter((e) => (responsable ? e.affichage_planning !== false : e.auth_user_id === userId));
    if (!emps.length) return NextResponse.json({ responsable, soldes: [] });
    const { data: abs } = await supabaseAdmin.from("absences").select("employe_id, date_debut, date_fin, nb_jours").in("employe_id", emps.map((e) => e.id)).eq("type", "CP").eq("statut", "valide");
    const parEmploye = new Map<string, AbsenceCP[]>();
    for (const a of (abs ?? []) as (AbsenceCP & { employe_id: string })[]) parEmploye.set(a.employe_id, [...(parEmploye.get(a.employe_id) ?? []), a]);
    const aujourdhui = maintenantParis().jour;
    const soldes = emps.map((e) => {
      const reprise = normaliserReprise(e.cp_n_minus_1?.reprise);
      return { employe_id: e.id, prenom: e.prenom, nom: e.nom, equipe: e.equipes_access?.[0] ?? null, entree: e.date_entree, reprise, ...soldeConges({ entree: e.date_entree, sortie: e.date_sortie, absences: parEmploye.get(e.id) ?? [], reprise, aujourdhui }) };
    });
    return NextResponse.json({ responsable, aujourdhui, soldes });
  } catch (e) {
    if (e instanceof EtabError) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
}

export async function PUT(req: NextRequest) {
  try {
    const { etabId, responsable } = await appelant(req);
    if (!responsable) return NextResponse.json({ error: "Réservé aux responsables" }, { status: 403 });
    const body = (await req.json().catch(() => ({}))) as { employe_id?: string; reprise?: unknown };
    const reprise = body.reprise == null ? null : normaliserReprise(body.reprise);
    if (!body.employe_id || (body.reprise != null && !reprise)) return NextResponse.json({ error: "Date et soldes attendus" }, { status: 400 });
    if (reprise && reprise.date > maintenantParis().jour) return NextResponse.json({ error: "La date du bulletin ne peut pas être dans le futur." }, { status: 400 });
    const { data: e } = await supabaseAdmin.from("employes").select("id, cp_n_minus_1").eq("id", body.employe_id).contains("etablissements_ids", [etabId]).maybeSingle();
    if (!e) return NextResponse.json({ error: "Employé introuvable dans cet établissement" }, { status: 404 });
    const suite = { ...((e.cp_n_minus_1 as Record<string, unknown> | null) ?? {}) };
    if (reprise) suite.reprise = reprise; else delete suite.reprise;
    const { error } = await supabaseAdmin.from("employes").update({ cp_n_minus_1: suite }).eq("id", e.id);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  } catch (e) {
    if (e instanceof EtabError) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
}
