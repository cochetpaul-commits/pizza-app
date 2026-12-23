import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { notifyUsers } from "@/lib/pushNotify";
import { ajouterJours } from "@/lib/planning/semaine";
import { avisPublication, type ShiftPublie } from "@/lib/planning/publication";
import { equipeDe, gereesDuCompte, peutGerer } from "@/lib/planning/equipesGerees";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * POST /api/planning/publier — un responsable publie les shifts en brouillon d'une semaine
 * (tous, ou seulement ceux de la liste `ids` pour publier une équipe), puis chaque salarié
 * concerné reçoit une notification vers « Mon planning ».
 * body : { etablissement_id, lundi: "AAAA-MM-JJ", ids?: string[] }
 */
export async function POST(req: NextRequest) {
  const token = (req.headers.get("authorization") ?? "").replace("Bearer ", "");
  if (!token) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  const { data: auth } = await supabaseAdmin.auth.getUser(token);
  if (!auth?.user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  const { data: caller } = await supabaseAdmin.from("profiles").select("role, display_name").eq("id", auth.user.id).maybeSingle();
  if (caller?.role !== "group_admin" && caller?.role !== "manager") {
    return NextResponse.json({ error: "Réservé aux responsables" }, { status: 403 });
  }

  const { etablissement_id, lundi, ids, alertes_forcees } = (await req.json()) as { etablissement_id?: string; lundi?: string; ids?: string[] | null; alertes_forcees?: unknown };
  // Publier malgré une alerte bloquante : réservé aux administrateurs, et noté au journal.
  const forcees = Array.isArray(alertes_forcees) ? alertes_forcees.filter((a): a is string => typeof a === "string").slice(0, 40).map((a) => a.slice(0, 160)) : [];
  if (forcees.length > 0 && caller?.role !== "group_admin") {
    return NextResponse.json({ error: "Seul un administrateur peut publier malgré une alerte bloquante" }, { status: 403 });
  }
  if (!etablissement_id || !lundi || !/^\d{4}-\d{2}-\d{2}$/.test(lundi)) {
    return NextResponse.json({ error: "etablissement_id et lundi requis" }, { status: 400 });
  }
  const dimanche = ajouterJours(lundi, 6);

  const { data: semaine, error: lecture } = await supabaseAdmin
    .from("shifts").select("id, employe_id, statut")
    .eq("etablissement_id", etablissement_id).gte("date", lundi).lte("date", dimanche);
  if (lecture) return NextResponse.json({ error: lecture.message }, { status: 500 });

  const demandes = Array.isArray(ids) && ids.length > 0 ? new Set(ids) : null;
  let candidats = ((semaine ?? []) as ShiftPublie[]).filter((s) => s.statut === "brouillon" && (!demandes || demandes.has(s.id)));
  // Un responsable limité à certaines équipes ne publie que les services de ces équipes
  if (caller?.role !== "group_admin" && candidats.length > 0) {
    const { data: moi } = await supabaseAdmin.from("employes").select("equipes_gerees").eq("auth_user_id", auth.user.id);
    const gerees = gereesDuCompte((moi ?? []) as { equipes_gerees?: unknown }[]);
    if (gerees) {
      const { data: gens } = await supabaseAdmin.from("employes").select("id, equipes_access, postes(equipe)").in("id", [...new Set(candidats.map((s) => s.employe_id))]);
      const equipes = new Map(((gens ?? []) as unknown as { id: string; equipes_access: string[] | null; postes: { equipe: string | null } | { equipe: string | null }[] | null }[])
        .map((g) => [g.id, equipeDe(Array.isArray(g.postes) ? g.postes[0]?.equipe : g.postes?.equipe, g.equipes_access)]));
      candidats = candidats.filter((s) => peutGerer(gerees, equipes.get(s.employe_id)));
    }
  }
  const aPublier = candidats.map((s) => s.id);
  if (aPublier.length === 0) return NextResponse.json({ ok: true, publies: 0, prevenus: 0 });

  const { error } = await supabaseAdmin.from("shifts").update({ statut: "publié" }).in("id", aPublier);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  // Prévenir les salariés : la publication est faite, un souci d'envoi ne doit pas la faire échouer.
  let prevenus = 0;
  try {
    const { data: etab } = await supabaseAdmin.from("etablissements").select("nom").eq("id", etablissement_id).maybeSingle();
    const avis = avisPublication((semaine ?? []) as ShiftPublie[], aPublier, lundi, etab?.nom ?? "Planning");
    if (avis.length > 0) {
      const { data: emps } = await supabaseAdmin.from("employes").select("id, auth_user_id").in("id", avis.map((a) => a.employe_id));
      const compte = new Map((emps ?? []).filter((e) => e.auth_user_id).map((e) => [e.id as string, e.auth_user_id as string]));
      const lignes = avis.filter((a) => compte.has(a.employe_id)).map((a) => ({ user_id: compte.get(a.employe_id)!, type: "planning", titre: a.titre, corps: a.corps, lien: a.lien }));
      if (lignes.length > 0) {
        await supabaseAdmin.from("notifications").insert(lignes);
        prevenus = lignes.length;
        await Promise.allSettled(lignes.map((l) => notifyUsers([l.user_id], { title: l.titre, body: l.corps ?? "", url: l.lien })));
      }
    }
  } catch (e) {
    console.error("[planning] notification de publication :", e instanceof Error ? e.message : e);
  }

  // Trace au journal d'activité (la publication passe par le serveur : les déclencheurs ne voient pas son auteur)
  await supabaseAdmin.from("journal_activite").insert({ etablissement_id, acteur_id: auth.user.id, acteur_nom: (caller as { display_name?: string | null }).display_name ?? null, domaine: "publication", action: "planning_publie", detail: { lundi, services: aPublier.length, prevenus, partiel: !!demandes, ...(forcees.length > 0 ? { alertes_forcees: forcees } : {}) } });

  return NextResponse.json({ ok: true, publies: aPublier.length, prevenus });
}
