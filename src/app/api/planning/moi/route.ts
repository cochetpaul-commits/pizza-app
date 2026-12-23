import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { ajouterJours, heuresNettes, lundiDe } from "@/lib/planning/semaine";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/planning/moi?lundi=AAAA-MM-JJ — la semaine de l'employé connecté : ses shifts publiés
 * (jamais les brouillons), ses absences, et qui travaille en même temps que lui.
 */
export async function GET(req: NextRequest) {
  const token = (req.headers.get("authorization") ?? "").replace("Bearer ", "");
  if (!token) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });
  const { data: auth } = await supabaseAdmin.auth.getUser(token);
  if (!auth?.user) return NextResponse.json({ error: "Non authentifié" }, { status: 401 });

  const { data: emps } = await supabaseAdmin.from("employes").select("id, prenom, etablissement_id, etablissements_ids").eq("auth_user_id", auth.user.id).eq("actif", true);
  if (!emps || emps.length === 0) return NextResponse.json({ error: "Aucune fiche employé liée", code: "sans_fiche" }, { status: 404 });
  const mesIds = emps.map((e) => e.id as string);

  const demande = req.nextUrl.searchParams.get("lundi") ?? "";
  const aujourdhui = new Date().toLocaleDateString("fr-CA", { timeZone: "Europe/Paris" });
  const lundi = /^\d{4}-\d{2}-\d{2}$/.test(demande) ? lundiDe(demande) : lundiDe(aujourdhui);
  const dimanche = ajouterJours(lundi, 6);

  const [{ data: shifts }, { data: absences }, { data: contrats }] = await Promise.all([
    supabaseAdmin.from("shifts").select("id, employe_id, etablissement_id, poste_id, date, heure_debut, heure_fin, pause_minutes, note, statut")
      .in("employe_id", mesIds).gte("date", lundi).lte("date", dimanche).neq("statut", "brouillon").order("date").order("heure_debut"),
    supabaseAdmin.from("absences").select("id, type, date_debut, date_fin, statut")
      .in("employe_id", mesIds).in("statut", ["valide", "en_attente"]).lte("date_debut", dimanche).gte("date_fin", lundi),
    supabaseAdmin.from("contrats").select("heures_semaine, date_debut, mesure_temps").in("employe_id", mesIds).eq("actif", true).order("date_debut", { ascending: false }).limit(1),
  ]);

  const miens = shifts ?? [];
  const etabIds = [...new Set(miens.map((s) => s.etablissement_id as string))];
  const dates = [...new Set(miens.map((s) => s.date as string))];
  const [{ data: etabs }, { data: autres }] = await Promise.all([
    etabIds.length ? supabaseAdmin.from("etablissements").select("id, nom").in("id", etabIds) : Promise.resolve({ data: [] as { id: string; nom: string }[] }),
    etabIds.length
      ? supabaseAdmin.from("shifts").select("employe_id, etablissement_id, date, heure_debut, heure_fin, poste_id")
          .in("etablissement_id", etabIds).in("date", dates).neq("statut", "brouillon").not("employe_id", "in", `(${mesIds.join(",")})`).order("heure_debut")
      : Promise.resolve({ data: [] as { employe_id: string; etablissement_id: string; date: string; heure_debut: string; heure_fin: string; poste_id: string | null }[] }),
  ]);

  // Notes du jour des établissements de l'employé (sa fiche, et ceux où il a un shift cette semaine)
  const etabsNotes = [...new Set([...etabIds, ...emps.flatMap((e) => [e.etablissement_id as string | null, ...((e.etablissements_ids as string[] | null) ?? [])])].filter(Boolean))] as string[];
  const { data: notes } = etabsNotes.length
    ? await supabaseAdmin.from("planning_notes").select("date, texte, etablissement_id").in("etablissement_id", etabsNotes).gte("date", lundi).lte("date", dimanche)
    : { data: [] as { date: string; texte: string; etablissement_id: string }[] };

  const posteIds = [...new Set([...miens, ...(autres ?? [])].map((s) => s.poste_id).filter(Boolean))] as string[];
  const collegueIds = [...new Set((autres ?? []).map((s) => s.employe_id as string))];
  const [{ data: postes }, { data: collegues }] = await Promise.all([
    posteIds.length ? supabaseAdmin.from("postes").select("id, nom, couleur, type").in("id", posteIds) : Promise.resolve({ data: [] as { id: string; nom: string; couleur: string; type: string }[] }),
    collegueIds.length ? supabaseAdmin.from("employes").select("id, prenom").in("id", collegueIds) : Promise.resolve({ data: [] as { id: string; prenom: string }[] }),
  ]);
  const poste = new Map((postes ?? []).map((p) => [p.id as string, p]));
  const prenom = new Map((collegues ?? []).map((c) => [c.id as string, c.prenom as string]));
  const nomEtab = new Map((etabs ?? []).map((e) => [e.id as string, e.nom as string]));
  const etiquette = (id: string | null) => { const p = id ? poste.get(id) : null; return p && p.type === "etiquette" ? { nom: p.nom as string, couleur: p.couleur as string } : null; };

  return NextResponse.json({
    prenom: emps[0].prenom,
    fiche: { id: emps[0].id as string, etablissement_id: ((emps[0].etablissement_id as string | null) ?? (emps[0].etablissements_ids as string[] | null)?.[0] ?? null) },
    lundi,
    contratHeures: contrats?.[0]?.mesure_temps === "forfait_jour" ? null : contrats?.[0]?.heures_semaine ?? null,
    plusieursEtablissements: etabIds.length > 1,
    shifts: miens.map((s) => ({
      id: s.id, date: s.date, debut: String(s.heure_debut).slice(0, 5), fin: String(s.heure_fin).slice(0, 5),
      pause: s.pause_minutes ?? 0, heures: heuresNettes(s), note: s.note, etablissement: nomEtab.get(s.etablissement_id as string) ?? "",
      etiquette: etiquette(s.poste_id as string | null),
    })),
    collegues: (autres ?? []).map((s) => ({
      date: s.date, etablissement: nomEtab.get(s.etablissement_id as string) ?? "", prenom: prenom.get(s.employe_id as string) ?? "?",
      debut: String(s.heure_debut).slice(0, 5), fin: String(s.heure_fin).slice(0, 5), etiquette: etiquette(s.poste_id as string | null)?.nom ?? null,
    })),
    absences: absences ?? [],
    notes: (notes ?? []).map((n) => ({ date: n.date as string, texte: n.texte as string })),
  });
}
