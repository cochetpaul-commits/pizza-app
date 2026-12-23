import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getEtablissement, EtabError } from "@/lib/getEtablissement";
import { hasPermission } from "@/lib/permissions";
import { permissionsEmploye } from "@/lib/commandeEnvoi";
import { estJour, normaliserTelephone, validerSaisie, type SaisieResa } from "@/lib/reservations";

export const runtime = "nodejs";

/**
 * Cahier de réservations (23/12/2026). Les tables n'ont aucune règle de lecture côté navigateur
 * (données personnelles des clients) : tout passe ici, avec l'autorisation « Cahier de réservations ».
 * GET ?du=AAAA-MM-JJ&au=AAAA-MM-JJ : les réservations de la période et les places de l'établissement.
 * GET ?telephone=… : le client connu sous ce numéro, ses venues, sa dernière visite.
 * POST { jour, heure, couverts, nom, … } : nouvelle réservation. PATCH { id, … } : modification ou statut.
 * DELETE ?id=… : suppression (erreur de saisie ; une annulation se note par le statut).
 */
const COLONNES = "id, jour, heure, service, couverts, nom, telephone, email, zone, table_label, statut, origine, notes, client_id";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function acces(req: NextRequest): Promise<{ etabId: string; userId: string } | { erreur: NextResponse }> {
  let a: { etabId: string; userId: string };
  try { a = await getEtablissement(req); } catch (e) {
    if (e instanceof EtabError) return { erreur: NextResponse.json({ error: e.message }, { status: e.status }) };
    throw e;
  }
  const [{ data: profil }, perms] = await Promise.all([
    supabaseAdmin.from("profiles").select("role").eq("id", a.userId).maybeSingle(),
    permissionsEmploye(a.userId),
  ]);
  if (!hasPermission(String(profil?.role ?? ""), "salle.reservations", perms)) {
    return { erreur: NextResponse.json({ error: "Accès réservé : autorisation « Cahier de réservations » sur la fiche employé." }, { status: 403 }) };
  }
  return a;
}

const heureCourte = <T extends { heure: string }>(r: T): T => ({ ...r, heure: String(r.heure).slice(0, 5) });

/** Places de la salle et du jardin : les mêmes réglages que le taux de remplissage (Objectifs) */
async function capacites(etabId: string): Promise<{ salle: number | null; jardin: number | null }> {
  const { data } = await supabaseAdmin.from("objectifs").select("cle, valeur").eq("etablissement_id", etabId).in("cle", ["capacite_salle", "capacite_midi", "capacite_jardin"]);
  const m = new Map((data ?? []).map((o) => [o.cle as string, Number(o.valeur)]));
  const nombre = (v: number | undefined) => (v != null && Number.isFinite(v) && v > 0 ? v : null);
  return { salle: nombre(m.get("capacite_salle") ?? m.get("capacite_midi")), jardin: nombre(m.get("capacite_jardin")) };
}

/** Le client de ce numéro : créé s'il est nouveau, complété sinon. Renvoie son identifiant. */
async function rattacherClient(etabId: string, telephone: string, nom: string, email: string | null, noteClient: string | null | undefined): Promise<string | null> {
  const { data: connu } = await supabaseAdmin.from("reservation_clients").select("id, email").eq("etablissement_id", etabId).eq("telephone", telephone).maybeSingle();
  if (connu) {
    const maj: Record<string, unknown> = { nom, updated_at: new Date().toISOString() };
    if (email) maj.email = email;
    if (noteClient !== undefined) maj.notes = noteClient;
    await supabaseAdmin.from("reservation_clients").update(maj).eq("id", connu.id);
    return connu.id as string;
  }
  const { data: cree } = await supabaseAdmin.from("reservation_clients")
    .insert({ etablissement_id: etabId, nom, telephone, email, notes: noteClient ?? null }).select("id").maybeSingle();
  return (cree?.id as string | undefined) ?? null;
}

const noteClientDe = (corps: Record<string, unknown>): string | null | undefined => {
  if (!("note_client" in corps)) return undefined;
  const s = typeof corps.note_client === "string" ? corps.note_client.trim().slice(0, 500) : "";
  return s || null;
};

export async function GET(req: NextRequest) {
  const a = await acces(req);
  if ("erreur" in a) return a.erreur;
  const q = req.nextUrl.searchParams;

  const brut = q.get("telephone");
  if (brut != null) {
    const telephone = normaliserTelephone(brut);
    if (!telephone) return NextResponse.json({ client: null });
    const { data: client } = await supabaseAdmin.from("reservation_clients").select("id, nom, telephone, email, notes").eq("etablissement_id", a.etabId).eq("telephone", telephone).maybeSingle();
    if (!client) return NextResponse.json({ client: null });
    const { data: passees } = await supabaseAdmin.from("reservations").select("jour, statut").eq("client_id", client.id).order("jour", { ascending: false }).limit(500);
    const venues = (passees ?? []).filter((r) => r.statut === "arrivee");
    return NextResponse.json({
      client: {
        ...client, visites: venues.length, derniere: (venues[0]?.jour as string | undefined) ?? null,
        absences: (passees ?? []).filter((r) => r.statut === "no_show").length,
      },
    });
  }

  const du = q.get("du"), au = q.get("au") ?? du;
  if (!estJour(du) || !estJour(au) || au < du) return NextResponse.json({ error: "Période requise : du et au (AAAA-MM-JJ)." }, { status: 400 });
  const [{ data, error }, places] = await Promise.all([
    supabaseAdmin.from("reservations").select(COLONNES).eq("etablissement_id", a.etabId).gte("jour", du).lte("jour", au).order("jour").order("heure").limit(5000),
    capacites(a.etabId),
  ]);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ reservations: (data ?? []).map(heureCourte), capacites: places });
}

export async function POST(req: NextRequest) {
  const a = await acces(req);
  if ("erreur" in a) return a.erreur;
  const corps = (await req.json().catch(() => null)) as (SaisieResa & Record<string, unknown>) | null;
  if (!corps) return NextResponse.json({ error: "Saisie illisible." }, { status: 400 });
  const v = validerSaisie(corps, true);
  if ("erreur" in v) return NextResponse.json({ error: v.erreur }, { status: 400 });
  const ligne: Record<string, unknown> = { ...v.valeurs, etablissement_id: a.etabId, created_by: a.userId, updated_by: a.userId };
  if (typeof ligne.telephone === "string") {
    ligne.client_id = await rattacherClient(a.etabId, ligne.telephone, ligne.nom as string, (ligne.email as string | null | undefined) ?? null, noteClientDe(corps));
  }
  const { data, error } = await supabaseAdmin.from("reservations").insert(ligne).select(COLONNES).single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ reservation: heureCourte(data) });
}

export async function PATCH(req: NextRequest) {
  const a = await acces(req);
  if ("erreur" in a) return a.erreur;
  const corps = (await req.json().catch(() => null)) as (SaisieResa & Record<string, unknown>) | null;
  const id = typeof corps?.id === "string" ? corps.id : "";
  if (!corps || !UUID.test(id)) return NextResponse.json({ error: "Réservation introuvable." }, { status: 400 });
  const v = validerSaisie(corps, false);
  if ("erreur" in v) return NextResponse.json({ error: v.erreur }, { status: 400 });
  const { data: avant } = await supabaseAdmin.from("reservations").select("id, nom, telephone, email").eq("id", id).eq("etablissement_id", a.etabId).maybeSingle();
  if (!avant) return NextResponse.json({ error: "Réservation introuvable." }, { status: 404 });

  const maj: Record<string, unknown> = { ...v.valeurs, updated_by: a.userId, updated_at: new Date().toISOString() };
  // Numéro, nom ou note du client touchés : la fiche client suit (ou se détache si le numéro est retiré)
  const note = noteClientDe(corps);
  if ("telephone" in maj || "nom" in maj || "email" in maj || note !== undefined) {
    const telephone = ("telephone" in maj ? maj.telephone : avant.telephone) as string | null;
    const nom = ((maj.nom as string | undefined) ?? avant.nom) as string;
    const email = ("email" in maj ? maj.email : avant.email) as string | null;
    maj.client_id = telephone ? await rattacherClient(a.etabId, telephone, nom, email, note) : null;
  }
  const { data, error } = await supabaseAdmin.from("reservations").update(maj).eq("id", id).eq("etablissement_id", a.etabId).select(COLONNES).single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ reservation: heureCourte(data) });
}

export async function DELETE(req: NextRequest) {
  const a = await acces(req);
  if ("erreur" in a) return a.erreur;
  const id = req.nextUrl.searchParams.get("id") ?? "";
  if (!UUID.test(id)) return NextResponse.json({ error: "Réservation introuvable." }, { status: 400 });
  const { error } = await supabaseAdmin.from("reservations").delete().eq("id", id).eq("etablissement_id", a.etabId);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
