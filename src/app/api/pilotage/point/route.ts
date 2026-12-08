import { NextRequest, NextResponse } from "next/server";
import { toutesLesPages } from "@/lib/supabaseChunks";
import { ecrireCache, lireCache } from "@/lib/cacheCourt";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { etabAccessDenied } from "@/lib/getEtablissement";
import { chargesParMois, dernierJourMois, moisPlus } from "@/lib/analyse/chargesParMois";
import { fusionnerReglages, seuilsCroisiere, type Reglages, type SeuilsCroisiere } from "@/lib/objectifs";
import { jourPlus, lireMois, lireSemaine, resultatMois, type JourVente, type LectureMois, type MoisAnnee, type Semaine } from "@/lib/pilotage/point";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/pilotage/point?etablissement_id=X[&mois=AAAA-MM]   (08/12/2026)
 * La vue d'ensemble d'un restaurant : la dernière journée, la semaine en cours, le mois jour par jour avec son cumul
 * (charges du mois couvertes le…), l'année mois par mois. Ventes de la caisse et événementiel facturé, charges
 * Pennylane, repères d'Objectifs. Administrateurs et managers.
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
  /** Hypothèses de lecture (taux de matière, équipe, charges), null sans historique suffisant */
  seuils: SeuilsCroisiere | null;
  /** Dernier mois clos dont la paie est connue : parts réelles du CA HT */
  ratios: { mois: string; matiere: number; masse: number; prime: number } | null;
  objectifs: { matiere: number; masse: number };
  annee: MoisAnnee[];
};

export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const etabId = searchParams.get("etablissement_id");
  if (!etabId) return NextResponse.json({ error: "etablissement_id requis" }, { status: 400 });
  const denied = await etabAccessDenied(req, etabId, ["group_admin", "manager"]);
  if (denied) return denied;
  const aujourdhui = new Date().toISOString().slice(0, 10);
  const moisCourant = aujourdhui.slice(0, 7);
  const demande = searchParams.get("mois");
  const mois = demande && /^\d{4}-\d{2}$/.test(demande) && demande <= moisCourant ? demande : moisCourant;
  const cle = `point|${etabId}|${mois}`;
  const enMemoire = searchParams.get("fresh") === "1" ? null : lireCache<object>(cle);
  if (enMemoire) return NextResponse.json(enMemoire);

  // De janvier de l'année précédente à aujourd'hui : l'année affichée, le même mois un an plus tôt, les douze mois des seuils
  const annee = Number(mois.slice(0, 4));
  const debut = `${Math.min(annee, Number(moisCourant.slice(0, 4))) - 1}-01`;
  const moisListe: string[] = [];
  for (let m = debut; m <= moisCourant && moisListe.length < 36; m = moisPlus(m, 1)) moisListe.push(m);

  const [ventes, { data: evts }, { parMois, error }, { data: param }] = await Promise.all([
    toutesLesPages((de, a) => supabaseAdmin.rpc("ventes_services_periode", { p_etab: etabId, p_from: `${debut}-01`, p_to: aujourdhui }).order("date_service").order("service").range(de, a)),
    supabaseAdmin.from("evenementiel_pennylane").select("date, montant_ht, montant_ttc").eq("etablissement_id", etabId).eq("type", "facture").eq("archive", false).neq("statut", "cancelled").gte("date", `${debut}-01`).lte("date", aujourdhui),
    chargesParMois(etabId, moisListe),
    supabaseAdmin.from("etablissement_params").select("valeur").eq("etablissement_id", etabId).eq("cle", "objectifs").maybeSingle(),
  ]);
  if (ventes.error) return NextResponse.json({ error: ventes.error.message }, { status: 500 });
  if (error) return NextResponse.json({ error }, { status: 500 });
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
  const duMois = (m: string, jusqua?: string) => jours.filter((j) => j.date.startsWith(m) && (!jusqua || j.date <= jusqua));
  const somme = (l: JourVente[]) => l.reduce((t, j) => ({ ca_ht: t.ca_ht + j.ca_ht, couverts: t.couverts + j.couverts }), { ca_ht: 0, couverts: 0 });

  // Repères : les douze derniers mois clos avant le mois affiché, comme la page Objectifs
  const clos = (m: string) => dernierJourMois(m) < aujourdhui;
  const reference = moisListe.filter((m) => m < mois && clos(m)).slice(-12).map((m) => {
    const s = somme(duMois(m)), ch = parMois.get(m);
    return { mois: m, ca_ht: s.ca_ht, couverts: s.couverts, services: servicesParMois.get(m) ?? 0, postes: ch?.postes ?? {}, paie_connue: ch?.paie_connue ?? false };
  });
  const seuils = seuilsCroisiere(reference.filter((m) => m.ca_ht > 0), reglages);
  const tauxMatiere = seuils?.tauxMatiere ?? reglages.objectifs.achats_matieres ?? 30;
  const paliers = seuils ? [
    { cle: "exploitation", libelle: "Équipe et charges du mois couvertes", fixes: seuils.equipe + seuils.exploitation },
    { cle: "direction", libelle: "Direction payée", fixes: seuils.equipe + seuils.exploitation + seuils.direction },
    { cle: "emprunts", libelle: "Emprunts remboursés", fixes: seuils.equipe + seuils.exploitation + seuils.direction + seuils.emprunts },
  ] : [];

  const lecture = lireMois(duMois(mois), tauxMatiere, paliers);
  const moisClos = clos(mois);
  const hier = jourPlus(aujourdhui, -1);
  const memeMoisAvant = moisPlus(mois, -12);
  const borneAvant = moisClos ? undefined : `${memeMoisAvant}-${hier.startsWith(mois) ? hier.slice(8, 10) : "00"}`;

  const dernierRatio = [...reference].reverse().find((m) => m.paie_connue && m.ca_ht > 0 && (m.postes.achats_matieres ?? 0) > 0);
  const pc = (v: number, ca: number) => Math.round((v / ca) * 1000) / 10;
  const ratios = dernierRatio ? {
    mois: dernierRatio.mois, matiere: pc(dernierRatio.postes.achats_matieres ?? 0, dernierRatio.ca_ht), masse: pc(dernierRatio.postes.masse_salariale ?? 0, dernierRatio.ca_ht),
    prime: pc((dernierRatio.postes.achats_matieres ?? 0) + (dernierRatio.postes.masse_salariale ?? 0), dernierRatio.ca_ht),
  } : null;

  const anneeMois: MoisAnnee[] = Array.from({ length: 12 }, (_, i) => {
    const m = `${annee}-${String(i + 1).padStart(2, "0")}`, ch = parMois.get(m), ca = Math.round(somme(duMois(m)).ca_ht);
    const complet = clos(m) && !!ch?.paie_connue && ca > 0;
    return { mois: m, ca_ht: ca, resultat: complet ? resultatMois(ca, ch!.postes) : null, clos: clos(m), paie_connue: !!ch?.paie_connue };
  });

  const reponse: ReponsePoint = {
    aujourdhui,
    dernierJour: [...jours].reverse().find((j) => j.date < aujourdhui && j.ca_ht > 0) ?? null,
    jourEnCours: parJour.get(aujourdhui) ?? null,
    semaine: lireSemaine(jours, hier, tauxMatiere),
    mois, moisClos, lecture,
    caAnDernier: Math.round(somme(duMois(memeMoisAvant, borneAvant)).ca_ht),
    seuils, ratios,
    objectifs: { matiere: reglages.objectifs.achats_matieres ?? 28, masse: reglages.objectifs.masse_salariale ?? 31 },
    annee: anneeMois,
  };
  return NextResponse.json(ecrireCache(cle, reponse));
}
