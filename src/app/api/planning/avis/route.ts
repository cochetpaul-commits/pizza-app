import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { jourEnClair, prevenirComptes } from "@/lib/notifier";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Avis aux salariés après une action du responsable sur le planning (23/12/2026).
 * POST { type: "service_supprime", etablissement_id, employe_id, date, heure_debut, heure_fin }
 *      → prévient la personne dont un service publié vient d'être supprimé
 * POST { type: "note", etablissement_id, date }
 *      → prévient les personnes qui travaillent ce jour-là qu'une note du jour les attend
 * Réservé aux responsables de l'établissement et aux administrateurs. Rien n'est envoyé pour une date passée.
 */
const erreur = (message: string, status = 400) => NextResponse.json({ error: message }, { status });
const DATE = /^\d{4}-\d{2}-\d{2}$/, HEURE = /^\d{2}:\d{2}/;

export async function POST(req: NextRequest) {
  const token = (req.headers.get("authorization") ?? "").replace("Bearer ", "");
  if (!token) return erreur("Non connecté", 401);
  const { data: auth } = await supabaseAdmin.auth.getUser(token);
  if (!auth?.user) return erreur("Non connecté", 401);
  const b = (await req.json().catch(() => ({}))) as Record<string, unknown>;
  const etab = typeof b.etablissement_id === "string" ? b.etablissement_id : "";
  const date = typeof b.date === "string" && DATE.test(b.date) ? b.date : "";
  if (!etab || !date) return erreur("Demande incomplète");

  const { data: profil } = await supabaseAdmin.from("profiles").select("role, etablissements_access").eq("id", auth.user.id).maybeSingle();
  const role = (profil?.role as string | undefined) ?? "";
  const autorise = role === "group_admin" || (role === "manager" && ((profil?.etablissements_access as string[] | null) ?? []).includes(etab));
  if (!autorise) return erreur("Réservé aux responsables", 403);

  const aujourdhui = new Date().toLocaleDateString("fr-CA", { timeZone: "Europe/Paris" });
  if (date < aujourdhui) return NextResponse.json({ ok: true, prevenus: 0 });

  if (b.type === "service_supprime") {
    const employe = typeof b.employe_id === "string" ? b.employe_id : "";
    const debut = typeof b.heure_debut === "string" && HEURE.test(b.heure_debut) ? b.heure_debut.slice(0, 5) : "";
    const fin = typeof b.heure_fin === "string" && HEURE.test(b.heure_fin) ? b.heure_fin.slice(0, 5) : "";
    if (!employe || !debut || !fin) return erreur("Demande incomplète");
    const { data: e } = await supabaseAdmin.from("employes").select("auth_user_id").eq("id", employe).maybeSingle();
    const compte = e?.auth_user_id as string | null | undefined;
    if (!compte || compte === auth.user.id) return NextResponse.json({ ok: true, prevenus: 0 });
    const prevenus = await prevenirComptes([compte], "planning", "Service supprimé", `Ton service du ${jourEnClair(date)}, ${debut} – ${fin}, a été retiré du planning.`, "/mon-planning");
    return NextResponse.json({ ok: true, prevenus });
  }

  if (b.type === "note") {
    const [{ data: note }, { data: services }] = await Promise.all([
      supabaseAdmin.from("planning_notes").select("texte").eq("etablissement_id", etab).eq("date", date).maybeSingle(),
      supabaseAdmin.from("shifts").select("employe_id").eq("etablissement_id", etab).eq("date", date).neq("statut", "brouillon"),
    ]);
    const texte = ((note?.texte as string | null) ?? "").trim();
    const ids = [...new Set((services ?? []).map((s) => s.employe_id as string))];
    if (!texte || !ids.length) return NextResponse.json({ ok: true, prevenus: 0 });
    const { data: emps } = await supabaseAdmin.from("employes").select("auth_user_id").in("id", ids);
    const comptes = (emps ?? []).map((e) => e.auth_user_id as string | null).filter((c): c is string => !!c && c !== auth.user.id);
    const prevenus = await prevenirComptes(comptes, "planning", `Note du ${jourEnClair(date)}`, texte.length > 140 ? `${texte.slice(0, 137)}…` : texte, "/mon-planning");
    return NextResponse.json({ ok: true, prevenus });
  }
  return erreur("Type d'avis inconnu");
}
