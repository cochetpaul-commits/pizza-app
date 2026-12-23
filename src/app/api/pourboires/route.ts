import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getEtablissement, EtabError } from "@/lib/getEtablissement";
import { hasPermission } from "@/lib/permissions";
import { permissionsEmploye } from "@/lib/commandeEnvoi";
import { pourboiresDuMois } from "@/lib/pourboiresMois";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Pourboires de l'équipe (26/10/2026).
 * GET ?mois=AAAA-MM : le pot du mois (carte + espèces, clôtures jusqu'à J-1), les jours comptés par personne
 *     d'après le planning de l'appli (services publiés ou validés ; avant le premier service tenu dans l'appli,
 *     l'historique Combo), la part de chacun et les ajustements. Un équipier ne voit que sa ligne ;
 *     la direction (« Émargement de l'équipe ») voit tout le monde.
 * POST { employe_id, mois, montant, motif } : ajustement (acompte, report, « ne pas compter ») — direction.
 * DELETE ?id= : retire un ajustement — direction.
 */
const MOIS = /^\d{4}-\d{2}$/;
const jourParis = (d: Date) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris" }).format(d);

async function acces(req: NextRequest) {
  let a: { etabId: string; userId: string };
  try { a = await getEtablissement(req); } catch (e) {
    if (e instanceof EtabError) return { erreur: NextResponse.json({ error: e.message }, { status: e.status }) };
    throw e;
  }
  const [{ data: profil }, perms, { data: user }] = await Promise.all([
    supabaseAdmin.from("profiles").select("role").eq("id", a.userId).maybeSingle(),
    permissionsEmploye(a.userId),
    supabaseAdmin.auth.admin.getUserById(a.userId),
  ]);
  const direction = hasPermission(String(profil?.role ?? ""), "heures.edit_team", perms);
  // Fiches employé de l'appelant (compte relié, sinon même adresse mail)
  let { data: miens } = await supabaseAdmin.from("employes").select("id").eq("auth_user_id", a.userId).eq("actif", true);
  if (!miens?.length && user?.user?.email) ({ data: miens } = await supabaseAdmin.from("employes").select("id").ilike("email", user.user.email).eq("actif", true));
  return { ...a, direction, mesIds: new Set((miens ?? []).map((e) => e.id as string)) };
}

export async function GET(req: NextRequest) {
  const a = await acces(req);
  if ("erreur" in a) return a.erreur;
  const aujourdhui = jourParis(new Date());
  const mois = req.nextUrl.searchParams.get("mois") ?? aujourdhui.slice(0, 7);
  if (!MOIS.test(mois)) return NextResponse.json({ error: "mois requis (AAAA-MM)" }, { status: 400 });
  const d = await pourboiresDuMois(a.etabId, mois, a.mesIds);
  // Un équipier ne voit que sa ligne (et le pot) ; ses collègues restent anonymes
  return NextResponse.json({ ...d, direction: a.direction, lignes: a.direction ? d.lignes : d.lignes.filter((l) => l.moi), inconnus: a.direction ? d.inconnus : [] });
}

export async function POST(req: NextRequest) {
  const a = await acces(req);
  if ("erreur" in a) return a.erreur;
  if (!a.direction) return NextResponse.json({ error: "Réservé à la direction." }, { status: 403 });
  const body = await req.json().catch(() => null) as { employe_id?: string; mois?: string; montant?: number; motif?: string; exclu?: boolean; pot?: boolean; jours?: number | null } | null;
  if (!body?.mois || !MOIS.test(body.mois)) return NextResponse.json({ error: "mois requis" }, { status: 400 });
  if (body.pot) {
    if (typeof body.montant !== "number" || !Number.isFinite(body.montant) || !body.motif?.trim()) return NextResponse.json({ error: "montant et motif requis" }, { status: 400 });
    const { data, error } = await supabaseAdmin.from("pourboires_ajustements")
      .insert({ etablissement_id: a.etabId, employe_id: null, mois: `${body.mois}-01`, montant: Math.round(body.montant * 100) / 100, motif: body.motif.trim().slice(0, 200), type: "pot", created_by: a.userId }).select("id").single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ id: data.id });
  }
  if (!body.employe_id) return NextResponse.json({ error: "employe_id requis" }, { status: 400 });
  // Compteur de présence : jours forcés pour le mois (null : retour au planning)
  if ("jours" in body) {
    await supabaseAdmin.from("pourboires_ajustements").delete().eq("etablissement_id", a.etabId).eq("employe_id", body.employe_id).eq("mois", `${body.mois}-01`).eq("type", "jours");
    if (body.jours == null) return NextResponse.json({ ok: true });
    if (typeof body.jours !== "number" || !Number.isFinite(body.jours) || body.jours < 0) return NextResponse.json({ error: "jours invalide" }, { status: 400 });
    const { data, error } = await supabaseAdmin.from("pourboires_ajustements")
      .insert({ etablissement_id: a.etabId, employe_id: body.employe_id, mois: `${body.mois}-01`, montant: Math.round(body.jours * 2) / 2, motif: body.motif?.trim().slice(0, 200) || "Compteur corrigé par la direction", type: "jours", created_by: a.userId }).select("id").single();
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ id: data.id });
  }
  if (!body.exclu && (typeof body.montant !== "number" || !Number.isFinite(body.montant) || !body.motif?.trim())) {
    return NextResponse.json({ error: "montant et motif requis" }, { status: 400 });
  }
  const { data, error } = await supabaseAdmin.from("pourboires_ajustements")
    .insert(body.exclu
      ? { etablissement_id: a.etabId, employe_id: body.employe_id, mois: `${body.mois}-01`, montant: 0, motif: body.motif?.trim().slice(0, 200) || "Ne pas compter ce mois", type: "exclu", created_by: a.userId }
      : { etablissement_id: a.etabId, employe_id: body.employe_id, mois: `${body.mois}-01`, montant: Math.round((body.montant as number) * 100) / 100, motif: (body.motif as string).trim().slice(0, 200), created_by: a.userId })
    .select("id").single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ id: data.id });
}

export async function DELETE(req: NextRequest) {
  const a = await acces(req);
  if ("erreur" in a) return a.erreur;
  if (!a.direction) return NextResponse.json({ error: "Réservé à la direction." }, { status: 403 });
  const id = req.nextUrl.searchParams.get("id");
  if (!id) return NextResponse.json({ error: "id requis" }, { status: 400 });
  const { error } = await supabaseAdmin.from("pourboires_ajustements").delete().eq("id", id).eq("etablissement_id", a.etabId);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
