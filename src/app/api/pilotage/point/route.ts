import { NextRequest, NextResponse } from "next/server";
import { toutesLesPages } from "@/lib/supabaseChunks";
import { ecrireCache, lireCache } from "@/lib/cacheCourt";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { etabAccessDenied } from "@/lib/getEtablissement";
import { chargesParMois, dernierJourMois, moisPlus } from "@/lib/analyse/chargesParMois";
import { fusionnerReglages, seuilsCroisiere, type Reglages } from "@/lib/objectifs";
import { exercice, moisAnneeCivile, moisExercice } from "@/lib/exercice";
import { additionnerJours, jourPlus, lireMois, lireSemaine, resultatMois, type JourVente, type LectureMois, type MoisAnnee, type Semaine } from "@/lib/pilotage/point";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/pilotage/point?etablissement_id=X[,Y][&mois=AAAA-MM]   (08/12/2026)
 * La vue d'ensemble d'un restaurant : la dernière journée, la semaine en cours, le mois jour par jour avec son cumul
 * (charges du mois couvertes le…), l'année mois par mois. Ventes de la caisse et événementiel facturé, charges
 * Pennylane, repères d'Objectifs. Administrateurs et managers. Plusieurs établissements séparés par une virgule :
 * les deux restaurants additionnés (chacun garde son taux de matière et ses charges).
 */
export type ReponsePoint = {
  aujourdhui: string;
  /** Dernière journée vendue avant aujourd'hui */
  dernierJour: JourVente | null;
  /** Ventes déjà remontées pour aujourd'hui */
  jourEnCours: JourVente | null;
  semaine: Semaine;
  mois: string;
  moisClos: boolean;
  lecture: LectureMois;
  /** Même mois un an plus tôt ; pour un mois en cours, seulement jusqu'au même jour */
  caAnDernier: number;
  /** Hypothèses de lecture du mois (part de matière en %, équipe et charges en €), null sans historique suffisant */
  reperes: { tauxMatiere: number; equipe: number; exploitation: number } | null;
  /** Établissements sans historique suffisant pour estimer leurs charges (leurs ventes comptent, pas leurs charges) */
  sansReperes: string[];
  /** Dernier mois clos dont la paie est connue : parts réelles du CA HT */
  ratios: { mois: string; matiere: number; masse: number; prime: number } | null;
  objectifs: { matiere: number; masse: number };
  annee: MoisAnnee[];
  /** Découpage de l'année affichée : exercice (octobre → septembre, par défaut) ou année civile, et son titre */
  anneeMode: "exercice" | "civile";
  anneeLibelle: string;
};

type MoisRef = { mois: string; ca_ht: number; couverts: number; services: number; postes: Record<string, number>; paie_connue: boolean };
type Etab = { id: string; jours: JourVente[]; tauxMatiere: number; paliers: { cle: string; libelle: string; fixes: number }[]; reperes: ReponsePoint["reperes"]; reference: MoisRef[]; parMois: Map<string, { postes: Record<string, number>; paie_connue: boolean }>; reglages: Reglages };

const clos = (m: string, aujourdhui: string) => dernierJourMois(m) < aujourdhui;

/** Ventes, charges et repères d'un établissement, de janvier de l'année précédente à aujourd'hui */
async function lireEtab(etabId: string, mois: string, moisListe: string[], aujourdhui: string): Promise<Etab | { erreur: string }> {
  const debut = moisListe[0];
  const [ventes, { data: evts }, { parMois, error }, { data: param }] = await Promise.all([
    toutesLesPages((de, a) => supabaseAdmin.rpc("ventes_services_periode", { p_etab: etabId, p_from: `${debut}-01`, p_to: aujourdhui }).order("date_service").order("service").range(de, a)),
    supabaseAdmin.from("evenementiel_pennylane").select("date, montant_ht, montant_ttc").eq("etablissement_id", etabId).eq("type", "facture").eq("archive", false).neq("statut", "cancelled").gte("date", `${debut}-01`).lte("date", aujourdhui),
    chargesParMois(etabId, moisListe),
    supabaseAdmin.from("etablissement_params").select("valeur").eq("etablissement_id", etabId).eq("cle", "objectifs").maybeSingle(),
  ]);
  if (ventes.error) return { erreur: ventes.error.message };
  if (error) return { erreur: error };
  const reglages: Reglages = fusionnerReglages((param?.valeur ?? null) as Partial<Reglages> | null);

  // Journées : la caisse par service, plus l'événementiel facturé à sa date
  type Ligne = { date_service: string; service: string; ca_ht: number; ca_ttc: number; couverts: number };
  const parJour = new Map<string, JourVente>();
  const servicesParMois = new Map<string, number>();
  const jour = (date: string) => { const x = parJour.get(date) ?? { date, ca_ht: 0, ca_ttc: 0, couverts: 0 }; parJour.set(date, x); return x; };
  for (const l of (ventes.data ?? []) as Ligne[]) {
    const date = String(l.date_service).slice(0, 10), x = jour(date);
    x.ca_ht += Number(l.ca_ht); x.ca_ttc += Number(l.ca_ttc); x.couverts += Number(l.couverts);
    if (Number(l.ca_ht) > 0) servicesParMois.set(date.slice(0, 7), (servicesParMois.get(date.slice(0, 7)) ?? 0) + 1);
  }
  for (const e of evts ?? []) { const x = jour(String(e.date).slice(0, 10)); x.ca_ht += Number(e.montant_ht ?? 0); x.ca_ttc += Number(e.montant_ttc ?? 0); }
  const jours = [...parJour.values()].sort((a, b) => a.date.localeCompare(b.date));

  // Repères : les douze derniers mois clos avant le mois affiché, comme la page Objectifs
  const reference: MoisRef[] = moisListe.filter((m) => m < mois && clos(m, aujourdhui)).slice(-12).map((m) => {
    const duMois = jours.filter((j) => j.date.startsWith(m)), ch = parMois.get(m);
    return { mois: m, ca_ht: duMois.reduce((t, j) => t + j.ca_ht, 0), couverts: duMois.reduce((t, j) => t + j.couverts, 0), services: servicesParMois.get(m) ?? 0, postes: ch?.postes ?? {}, paie_connue: ch?.paie_connue ?? false };
  });
  const seuils = seuilsCroisiere(reference.filter((m) => m.ca_ht > 0), reglages);
  const tauxMatiere = seuils?.tauxMatiere ?? reglages.objectifs.achats_matieres ?? 30;
  const base = seuils ? seuils.equipe + seuils.exploitation : 0;
  return {
    id: etabId, jours, tauxMatiere, reference, parMois, reglages,
    reperes: seuils ? { tauxMatiere, equipe: seuils.equipe, exploitation: seuils.exploitation } : null,
    paliers: seuils ? [
      { cle: "exploitation", libelle: "Équipe et charges du mois couvertes", fixes: base },
      { cle: "direction", libelle: "Direction payée", fixes: base + seuils.direction },
      { cle: "emprunts", libelle: "Emprunts remboursés", fixes: base + seuils.direction + seuils.emprunts },
    ] : [],
  };
}

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const ids = [...new Set((searchParams.get("etablissement_id") ?? "").split(",").map((x) => x.trim()).filter(Boolean))].slice(0, 4);
  if (!ids.length) return NextResponse.json({ error: "etablissement_id requis" }, { status: 400 });
  for (const id of ids) { const denied = await etabAccessDenied(req, id, ["group_admin", "manager"]); if (denied) return denied; }
  const aujourdhui = new Date().toISOString().slice(0, 10);
  const moisCourant = aujourdhui.slice(0, 7);
  const demande = searchParams.get("mois");
  const mois = demande && /^\d{4}-\d{2}$/.test(demande) && demande <= moisCourant ? demande : moisCourant;
  const anneeMode: "exercice" | "civile" = searchParams.get("annee") === "civile" ? "civile" : "exercice";
  const cle = `point|${ids.join("+")}|${mois}|${anneeMode}`;
  const enMemoire = searchParams.get("fresh") === "1" ? null : lireCache<object>(cle);
  if (enMemoire) return NextResponse.json(enMemoire);

  // De janvier de l'année précédente à aujourd'hui : l'année ou l'exercice affiché, le même mois un an plus tôt, les douze mois des repères
  const annee = Number(mois.slice(0, 4));
  const moisAffiches = anneeMode === "civile" ? moisAnneeCivile(mois) : moisExercice(mois);
  const debut = `${Math.min(annee, Number(moisCourant.slice(0, 4))) - 1}-01`;
  const moisListe: string[] = [];
  for (let m = debut; m <= moisCourant && moisListe.length < 36; m = moisPlus(m, 1)) moisListe.push(m);

  const [lus, { data: noms }] = await Promise.all([
    Promise.all(ids.map((id) => lireEtab(id, mois, moisListe, aujourdhui))),
    supabaseAdmin.from("etablissements").select("id, nom").in("id", ids),
  ]);
  const erreur = lus.find((x): x is { erreur: string } => "erreur" in x);
  if (erreur) return NextResponse.json({ error: erreur.erreur }, { status: 500 });
  const etabs = lus as Etab[];

  // Un ou plusieurs restaurants : journées additionnées (marge de chacun à son taux), charges additionnées
  const jours = additionnerJours(etabs);
  const avecReperes = etabs.filter((e) => e.reperes);
  const paliers = avecReperes.length ? avecReperes[0].paliers.map((p, i) => ({ ...p, fixes: avecReperes.reduce((t, e) => t + e.paliers[i].fixes, 0) })) : [];
  const duMois = (m: string, jusqua?: string) => jours.filter((j) => j.date.startsWith(m) && (!jusqua || j.date <= jusqua));
  const caDe = (l: JourVente[]) => l.reduce((t, j) => t + j.ca_ht, 0);
  const lecture = lireMois(duMois(mois), 0, paliers);
  const moisClos = clos(mois, aujourdhui);
  const hier = jourPlus(aujourdhui, -1);
  const memeMoisAvant = moisPlus(mois, -12);
  const borneAvant = moisClos ? undefined : `${memeMoisAvant}-${hier.startsWith(mois) ? hier.slice(8, 10) : "00"}`;
  // Part de matière d'ensemble : ce que les ventes des douze mois de référence laissent, tous restaurants confondus
  const caRef = etabs.reduce((t, e) => t + e.reference.reduce((s, m) => s + m.ca_ht, 0), 0);
  const tauxMatiere = caRef > 0 ? Math.round((etabs.reduce((t, e) => t + e.reference.reduce((s, m) => s + m.ca_ht, 0) * e.tauxMatiere, 0) / caRef) * 10) / 10 : etabs[0].tauxMatiere;

  // Ratios : le dernier mois clos dont la paie et les achats sont connus partout
  const moisRatio = [...(etabs[0].reference.map((m) => m.mois))].reverse().find((m) => etabs.every((e) => { const x = e.reference.find((r) => r.mois === m); return !!x && x.paie_connue && x.ca_ht > 0 && (x.postes.achats_matieres ?? 0) > 0; }));
  const pc = (v: number, ca: number) => Math.round((v / ca) * 1000) / 10;
  const ratios = moisRatio ? (() => {
    const l = etabs.map((e) => e.reference.find((r) => r.mois === moisRatio)!);
    const ca = l.reduce((t, m) => t + m.ca_ht, 0), achats = l.reduce((t, m) => t + (m.postes.achats_matieres ?? 0), 0), masse = l.reduce((t, m) => t + (m.postes.masse_salariale ?? 0), 0);
    return { mois: moisRatio, matiere: pc(achats, ca), masse: pc(masse, ca), prime: pc(achats + masse, ca) };
  })() : null;

  const anneeMois: MoisAnnee[] = moisAffiches.map((m) => {
    const ca = Math.round(caDe(duMois(m)));
    // Un restaurant sans vente ce mois-là n'empêche pas de lire le résultat des autres
    const actifs = etabs.filter((e) => e.jours.some((j) => j.date.startsWith(m) && j.ca_ht > 0));
    const paie = actifs.length > 0 && actifs.every((e) => !!e.parMois.get(m)?.paie_connue);
    const complet = clos(m, aujourdhui) && paie && ca > 0;
    const postes: Record<string, number> = {};
    if (complet) for (const e of etabs) for (const [k, v] of Object.entries(e.parMois.get(m)?.postes ?? {})) postes[k] = (postes[k] ?? 0) + v;
    return { mois: m, ca_ht: ca, resultat: complet ? resultatMois(ca, postes) : null, clos: clos(m, aujourdhui), paie_connue: paie };
  });

  const nomDe = new Map((noms ?? []).map((n) => [n.id as string, String(n.nom)]));
  const moyenne = (k: "achats_matieres" | "masse_salariale", defaut: number) => Math.round((etabs.reduce((t, e) => t + (e.reglages.objectifs[k] ?? defaut), 0) / etabs.length) * 10) / 10;
  const reponse: ReponsePoint = {
    aujourdhui,
    dernierJour: [...jours].reverse().find((j) => j.date < aujourdhui && j.ca_ht > 0) ?? null,
    jourEnCours: jours.find((j) => j.date === aujourdhui) ?? null,
    semaine: lireSemaine(jours, hier, tauxMatiere),
    mois, moisClos, lecture,
    caAnDernier: Math.round(caDe(duMois(memeMoisAvant, borneAvant))),
    reperes: avecReperes.length ? { tauxMatiere, equipe: avecReperes.reduce((t, e) => t + e.reperes!.equipe, 0), exploitation: avecReperes.reduce((t, e) => t + e.reperes!.exploitation, 0) } : null,
    sansReperes: etabs.filter((e) => !e.reperes).map((e) => nomDe.get(e.id) ?? "un établissement"),
    ratios,
    objectifs: { matiere: moyenne("achats_matieres", 28), masse: moyenne("masse_salariale", 31) },
    annee: anneeMois,
    anneeMode, anneeLibelle: anneeMode === "civile" ? `Année ${annee}` : exercice(`${mois}-01`).libelle,
  };
  return NextResponse.json(ecrireCache(cle, reponse));
}
