import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getEtablissement, EtabError } from "@/lib/getEtablissement";
import { ajouterJours, lundiDe, type ShiftPlan } from "@/lib/planning/semaine";
import { fusionnerReglages, type Reglages } from "@/lib/objectifs";
import { chargesParMois, moisPlus } from "@/lib/analyse/chargesParMois";
import { coutParContrat, mouvementsDuMois, paieDesMois, type MoisPaie, suiviSemaine, tauxParPersonne, totauxSuivi, type ContratCout, type ContratSuivi } from "@/lib/planning/suivi";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Tableau de bord de la semaine (20/12/2026), réservé aux responsables.
 * GET ?lundi=AAAA-MM-JJ : heures, chiffre d'affaires hors taxe, productivité et absences par jour, coût estimé
 * de l'équipe, entrées et sorties du mois,
 * fiches à compléter et dernières lignes du journal.
 * Coût : pour un administrateur, chaque heure au taux chargé du contrat de la personne (seuls le total et le
 * ratio de la semaine sortent, jamais un montant par personne ni par jour) ; pour un responsable, les heures
 * au taux horaire moyen chargé de l'établissement, sans lire aucun salaire.
 */
const SHIFT = "id, employe_id, poste_id, date, heure_debut, heure_fin, pause_minutes, note, statut, heures_reelles_debut, heures_reelles_fin, pause_reelle_minutes";

/** Chiffre d'affaires hors taxe par jour : lignes de caisse (Popina), sinon ventes journalières (Kezia). */
async function ventesParJour(etabId: string, du: string, au: string): Promise<Record<string, number>> {
  const ca: Record<string, number> = {};
  for (let depuis = 0; depuis < 40000; depuis += 1000) {
    const { data } = await supabaseAdmin.from("ventes_lignes").select("date_service, ht, ttc, annule")
      .eq("etablissement_id", etabId).eq("type_ligne", "Produit").gte("date_service", du).lte("date_service", au)
      .order("id").range(depuis, depuis + 999);
    for (const l of data ?? []) if (!l.annule && Number(l.ttc) > 0) ca[l.date_service] = (ca[l.date_service] ?? 0) + (Number(l.ht) || 0);
    if ((data?.length ?? 0) < 1000) break;
  }
  if (Object.keys(ca).length) return ca;
  const { data } = await supabaseAdmin.from("daily_sales").select("date, ca_ht, source").eq("etablissement_id", etabId)
    .not("source", "in", '("kezia_products","kezia_article_stats")').gte("date", du).lte("date", au);
  for (const l of data ?? []) ca[l.date] = (ca[l.date] ?? 0) + (Number(l.ca_ht) || 0);
  return ca;
}

/** Ventes hors taxe par mois (AAAA-MM), du premier mois inclus au mois `fin` exclu */
async function ventesDesMois(etabId: string, debut: string, fin: string): Promise<Record<string, number>> {
  const ca: Record<string, number> = {};
  for (let depuis = 0; depuis < 20000; depuis += 1000) {
    const { data } = await supabaseAdmin.rpc("ventes_services_periode", { p_etab: etabId, p_from: `${debut}-01`, p_to: `${fin}-01` }).order("date_service").order("service").range(depuis, depuis + 999);
    for (const l of (data ?? []) as { date_service: string; ca_ht: number }[]) { const m = String(l.date_service).slice(0, 7); if (m < fin) ca[m] = (ca[m] ?? 0) + (Number(l.ca_ht) || 0); }
    if ((data?.length ?? 0) < 1000) break;
  }
  return ca;
}

export async function GET(req: NextRequest) {
  try {
    const { etabId, userId } = await getEtablissement(req);
    const { data: prof } = await supabaseAdmin.from("profiles").select("role").eq("id", userId).maybeSingle();
    if (prof?.role !== "group_admin" && prof?.role !== "manager") throw new EtabError("Réservé aux responsables", 403);

    const demande = req.nextUrl.searchParams.get("lundi") ?? "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(demande)) return NextResponse.json({ error: "Semaine attendue." }, { status: 400 });
    const lundi = lundiDe(demande), dimanche = ajouterJours(lundi, 6), mois = lundi.slice(0, 7);

    const [{ data: etab }, { data: shifts, error }, { data: absences }, { data: emps }, { data: contrats }, { data: journal }, { data: param }, ca] = await Promise.all([
      supabaseAdmin.from("etablissements").select("taux_horaire_moyen, cotisations_patronales").eq("id", etabId).maybeSingle(),
      supabaseAdmin.from("shifts").select(SHIFT).eq("etablissement_id", etabId).gte("date", lundi).lte("date", dimanche),
      supabaseAdmin.from("absences").select("employe_id, date_debut, date_fin, statut").eq("etablissement_id", etabId).eq("statut", "valide").lte("date_debut", dimanche).gte("date_fin", lundi),
      supabaseAdmin.from("employes").select("id, prenom, nom, matricule, poste_id, equipes_access, date_entree, date_sortie, actif, affichage_planning").contains("etablissements_ids", [etabId]),
      supabaseAdmin.from("contrats").select("employe_id, date_debut, date_fin"),
      supabaseAdmin.from("journal_activite").select("id, created_at, acteur_nom, domaine, action, employe_id, detail").eq("etablissement_id", etabId).order("created_at", { ascending: false }).limit(6),
      supabaseAdmin.from("etablissement_params").select("valeur").eq("etablissement_id", etabId).eq("cle", "objectifs").maybeSingle(),
      ventesParJour(etabId, lundi, dimanche),
    ]);
    if (error) return NextResponse.json({ error: "Le planning n'a pas pu être lu." }, { status: 500 });

    const gens = emps ?? [];
    const noms = Object.fromEntries(gens.map((e) => [e.id, [e.prenom, e.nom ? e.nom.charAt(0).toUpperCase() + e.nom.slice(1).toLowerCase() : ""].filter(Boolean).join(" ")]));
    const ids = new Set(gens.map((e) => e.id));
    const actifs = gens.filter((e) => e.actif !== false && e.affichage_planning !== false);
    const visibles = new Set(actifs.map((e) => e.id));

    const duGroupe = ((shifts ?? []) as ShiftPlan[]).filter((s) => ids.has(s.employe_id));
    const jours = suiviSemaine(lundi, duGroupe, (absences ?? []).filter((a) => visibles.has(a.employe_id)), ca);
    const coutHeure = (Number(etab?.taux_horaire_moyen) || 0) * (1 + (Number(etab?.cotisations_patronales) || 0) / 100);

    // Entrées et sorties : dates de la fiche, sinon dates des contrats
    const parContrat = ((contrats ?? []) as ContratSuivi[]).filter((c) => ids.has(c.employe_id));
    const dates: ContratSuivi[] = gens.flatMap((e) => e.date_entree ? [{ employe_id: e.id, date_debut: e.date_entree, date_fin: e.date_sortie }] : parContrat.filter((c) => c.employe_id === e.id));
    const mouvements = mouvementsDuMois(dates, mois);

    const avecContrat = new Set(parContrat.map((c) => c.employe_id));
    const incomplets = actifs.map((e) => {
      const trous = [!e.poste_id && "métier", !avecContrat.has(e.id) && "contrat", !e.matricule && "matricule"].filter(Boolean) as string[];
      return trous.length ? { id: e.id, nom: noms[e.id], trous } : null;
    }).filter((x): x is { id: string; nom: string; trous: string[] } => !!x).sort((a, b) => a.nom.localeCompare(b.nom, "fr"));

    // Coût par contrat : réservé aux administrateurs (un jour à une seule personne révélerait son salaire)
    let detail: ReturnType<typeof coutParContrat> | null = null;
    if (prof?.role === "group_admin" && ids.size) {
      const { data: remus } = await supabaseAdmin.from("contrats").select("employe_id, remuneration, heures_semaine, jours_semaine, mesure_temps, actif, date_debut").in("employe_id", [...ids]);
      detail = coutParContrat(duGroupe, tauxParPersonne((remus ?? []) as ContratCout[], Number(etab?.cotisations_patronales) || 0), coutHeure);
    }
    // Paie réelle des quatre derniers mois (écritures de paie Pennylane), pour les administrateurs
    let paie: MoisPaie[] | null = null;
    if (prof?.role === "group_admin") {
      const liste = [-3, -2, -1, 0].map((n) => moisPlus(mois, n));
      const [{ parMois }, ventes] = await Promise.all([chargesParMois(etabId, liste), ventesDesMois(etabId, liste[0], moisPlus(mois, 1))]);
      paie = paieDesMois(liste, Object.fromEntries(liste.map((m) => [m, parMois.get(m)?.paie_connue ? parMois.get(m)?.postes.masse_salariale ?? null : null])), ventes, new Date().toISOString().slice(0, 7));
    }
    const reglages = fusionnerReglages((param?.valeur ?? null) as Partial<Reglages> | null);
    return NextResponse.json({
      objectifs: { productivite: reglages.productivite, masse: reglages.objectifs.masse_salariale ?? null },
      paie,
      lundi, jours, coutJours: detail?.parJour ?? null, totaux: totauxSuivi(jours, coutHeure, detail?.parJour), cout: { mode: detail ? "contrats" : "moyen", auTauxMoyen: (detail?.auTauxMoyen ?? []).map((id) => noms[id]).filter(Boolean).sort((a, b) => a.localeCompare(b, "fr")), cotisations: Number(etab?.cotisations_patronales) || 0 }, coutHeure: Math.round(coutHeure * 100) / 100,
      entrees: mouvements.entrees.map((m) => ({ ...m, nom: noms[m.employe_id] })), sorties: mouvements.sorties.map((m) => ({ ...m, nom: noms[m.employe_id] })),
      incomplets, journal: (journal ?? []).map((l) => ({ ...l, nom: l.employe_id ? noms[l.employe_id] ?? null : null })),
    });
  } catch (e) {
    if (e instanceof EtabError) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
}
