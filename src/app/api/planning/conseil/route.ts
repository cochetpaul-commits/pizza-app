import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getEtablissement, EtabError } from "@/lib/getEtablissement";
import { ajouterJours, lundiDe } from "@/lib/planning/semaine";
import { CLE_POINTEUSE, normaliserPointeuse } from "@/lib/planning/controle";
import { compte, type StatutResa } from "@/lib/reservations";
import { conseilSemaine, rythmes, type CouvertsService, type ShiftConseil } from "@/lib/planning/conseilEffectif";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Conseil d'effectif de la semaine (24/12/2026), réservé aux responsables. Lecture seule.
 * GET ?lundi=AAAA-MM-JJ : par jour et par service, les couverts attendus (moyenne des huit dernières semaines de caisse,
 * jamais sous les réservations déjà prises), les personnes planifiées par équipe (brouillons compris) et le nombre
 * conseillé d'après le rythme habituel de l'équipe (couverts par personne sur les services passés, publiés ou validés).
 * Aucun salaire, aucun nom : seulement des comptes.
 */
const SEMAINES = 8;
type Ligne = { date_service: string; service: string; couverts: number | null };

export async function GET(req: NextRequest) {
  try {
    const { etabId, userId } = await getEtablissement(req);
    const { data: prof } = await supabaseAdmin.from("profiles").select("role").eq("id", userId).maybeSingle();
    if (prof?.role !== "group_admin" && prof?.role !== "manager") throw new EtabError("Réservé aux responsables", 403);
    const demande = req.nextUrl.searchParams.get("lundi") ?? "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(demande)) return NextResponse.json({ error: "Semaine attendue." }, { status: 400 });
    const lundi = lundiDe(demande), dimanche = ajouterJours(lundi, 6);
    const aujourdhui = new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris" }).format(new Date());
    // L'historique s'arrête à la veille : ni la semaine préparée ni le jour en cours ne servent de référence
    const finHisto = ajouterJours(lundi < aujourdhui ? lundi : aujourdhui, -1), debutHisto = ajouterJours(finHisto, -(SEMAINES * 7 - 1));

    const [{ data: etab }, { data: emps }, { data: param }, { data: ventes }, { data: resas }, { data: passes }, { data: semaine, error }] = await Promise.all([
      supabaseAdmin.from("etablissements").select("jours_fermeture").eq("id", etabId).maybeSingle(),
      supabaseAdmin.from("employes").select("id, affichage_planning, postes(equipe)").contains("etablissements_ids", [etabId]),
      supabaseAdmin.from("etablissement_params").select("valeur").eq("etablissement_id", etabId).eq("cle", CLE_POINTEUSE).maybeSingle(),
      supabaseAdmin.rpc("ventes_services_periode", { p_etab: etabId, p_from: debutHisto, p_to: ajouterJours(finHisto, 1) }).order("date_service").order("service").range(0, 999),
      supabaseAdmin.from("reservations").select("jour, service, couverts, statut").eq("etablissement_id", etabId).gte("jour", lundi).lte("jour", dimanche),
      supabaseAdmin.from("shifts").select("employe_id, date, heure_debut, heure_fin").eq("etablissement_id", etabId).neq("statut", "brouillon").gte("date", debutHisto).lte("date", finHisto).order("date").order("id").range(0, 3999),
      supabaseAdmin.from("shifts").select("employe_id, date, heure_debut, heure_fin").eq("etablissement_id", etabId).gte("date", lundi).lte("date", dimanche),
    ]);
    if (error) return NextResponse.json({ error: "Le planning n'a pas pu être lu." }, { status: 500 });

    const gens = ((emps ?? []) as unknown as { id: string; affichage_planning: boolean | null; postes: { equipe: string | null } | null }[]).filter((e) => e.affichage_planning !== false);
    const equipe = new Map(gens.map((e) => [e.id, e.postes?.equipe ?? null]));
    const equipeDe = (id: string) => equipe.get(id) ?? null;
    const equipes = [...new Set(gens.map((e) => e.postes?.equipe).filter((x): x is string => !!x))].sort((a, b) => a.localeCompare(b, "fr"));
    const debutSoir = normaliserPointeuse(param?.valeur).debutSoir;
    const histo: CouvertsService[] = ((ventes ?? []) as Ligne[]).filter((l) => l.date_service >= debutHisto && l.date_service <= finHisto).map((l) => ({ date: String(l.date_service), service: l.service, couverts: Number(l.couverts) || 0 }));
    const reservations: CouvertsService[] = (resas ?? []).filter((r) => compte({ statut: r.statut as StatutResa })).map((r) => ({ date: String(r.jour), service: String(r.service ?? ""), couverts: Number(r.couverts) || 0 }));
    const r = rythmes(histo, (passes ?? []) as ShiftConseil[], equipeDe, debutSoir);
    const jours = Array.from({ length: 7 }, (_, i) => ajouterJours(lundi, i));
    const fermes = new Set<number>(((etab?.jours_fermeture as number[] | null) ?? []).map(Number));
    return NextResponse.json({
      lundi, semaines: SEMAINES, du: debutHisto, au: finHisto, caisse: histo.length > 0, rythmes: r,
      jours: conseilSemaine({ jours, histo, reservations, shiftsSemaine: (semaine ?? []) as ShiftConseil[], rythmes: r, equipes, equipeDe, debutSoir, fermes }),
    });
  } catch (e) {
    if (e instanceof EtabError) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
}
