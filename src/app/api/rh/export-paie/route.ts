import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getEtablissement, EtabError } from "@/lib/getEtablissement";
import { recopierPlanningCombo } from "@/lib/combo/miroirPlanning";
import { syncRestsFromCombo } from "@/lib/combo/syncRests";
import { CLE_CODES_SILAE, debutDonnees, fichierSilae, normaliserCodes, periodeValide, semainesCloses, variablesPaie, type AbsencePaie } from "@/lib/planning/exportPaie";
import type { ShiftPlan } from "@/lib/planning/semaine";
import { pourboiresDuMois } from "@/lib/pourboiresMois";
import { feuillePourboires, moisEntier } from "@/lib/planning/paiePourboires";
import * as XLSX from "xlsx";
import { absencesHorsSynthese, feuillesComptables, miseEnPage, type Cellule, type FicheComptable, type LigneComptable } from "@/lib/planning/exportComptable";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Variables de paie d'une période et fichier SILAE (18/12/2026), réservé aux responsables.
 * GET ?du&au : le détail par personne et le contenu du fichier.
 * POST { du, au } : recopie d'abord le planning de Combo sur la période (tant que Combo reste la référence).
 * PUT { codes } : enregistre les codes d'absence SILAE de l'établissement.
 * Aucun salaire n'est lu ici : seulement les heures, les jours, les repas et les absences.
 */
const SHIFT = "id, employe_id, poste_id, date, heure_debut, heure_fin, pause_minutes, note, statut, heures_reelles_debut, heures_reelles_fin, pause_reelle_minutes, pauses, repas, source";

async function responsable(req: NextRequest) {
  const { etabId, userId } = await getEtablissement(req);
  const { data: prof } = await supabaseAdmin.from("profiles").select("role").eq("id", userId).maybeSingle();
  if (prof?.role !== "group_admin" && prof?.role !== "manager") throw new EtabError("Réservé aux responsables", 403);
  return etabId;
}
const refus = (e: unknown) => { if (e instanceof EtabError) return NextResponse.json({ error: e.message }, { status: e.status }); throw e; };

export async function GET(req: NextRequest) {
  try {
    const etabId = await responsable(req);
    const du = req.nextUrl.searchParams.get("du") ?? "", au = req.nextUrl.searchParams.get("au") ?? "";
    if (!periodeValide(du, au)) return NextResponse.json({ error: "Période attendue : deux dates, cent jours au plus." }, { status: 400 });
    const depuis = debutDonnees(du, au);

    const [{ data: etab }, { data: emps, error }, { data: param }] = await Promise.all([
      supabaseAdmin.from("etablissements").select("nom, convention, jours_fermeture, siret").eq("id", etabId).maybeSingle(),
      supabaseAdmin.from("employes").select("id, prenom, nom, matricule, date_entree, date_sortie, actif, affichage_planning").contains("etablissements_ids", [etabId]),
      supabaseAdmin.from("etablissement_params").select("valeur").eq("etablissement_id", etabId).eq("cle", CLE_CODES_SILAE).maybeSingle(),
    ]);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    const liste = (emps ?? []).filter((e) => e.affichage_planning !== false);
    const ids = liste.map((e) => e.id);
    const codes = normaliserCodes(param?.valeur);
    const vide = { du, au, semaines: semainesCloses(du, au), codes, variables: [], csv: fichierSilae([]), etablissement: etab?.nom ?? "" };
    if (!ids.length) return NextResponse.json(vide);

    // Les shifts se lisent par pages : une longue période dépasse la limite de 1 000 lignes
    const shifts: ShiftPlan[] = [];
    for (let de = 0; de < 20000; de += 1000) {
      const { data, error: e2 } = await supabaseAdmin.from("shifts").select(SHIFT).eq("etablissement_id", etabId).neq("statut", "brouillon").gte("date", depuis).lte("date", au).order("date").order("id").range(de, de + 999);
      if (e2) return NextResponse.json({ error: e2.message }, { status: 500 });
      shifts.push(...((data ?? []) as unknown as ShiftPlan[]));
      if ((data ?? []).length < 1000) break;
    }
    const [{ data: contrats }, { data: abs }] = await Promise.all([
      supabaseAdmin.from("contrats").select("employe_id, type, heures_semaine, jours_semaine, date_debut, mesure_temps, emploi").in("employe_id", ids).eq("actif", true).order("date_debut", { ascending: false }),
      supabaseAdmin.from("absences").select("employe_id, type, date_debut, date_fin, nb_jours, heures").in("employe_id", ids).eq("statut", "valide").lte("date_debut", au).gte("date_fin", depuis),
    ]);
    const convention = etab?.convention === "RAPIDE_1501" ? "RAPIDE_1501" : "HCR_1979";
    const fermes = new Set<number>(((etab?.jours_fermeture as number[] | null) ?? []).map(Number));

    const fiches = new Map<string, FicheComptable>();
    const variables = liste.map((e) => {
      const mesShifts = shifts.filter((s) => s.employe_id === e.id);
      const mesAbsences = ((abs ?? []) as (AbsencePaie & { employe_id: string })[]).filter((a) => a.employe_id === e.id);
      // Quelqu'un qui est parti et n'a rien sur la période n'a pas de ligne
      if (!e.actif && !mesShifts.length && !mesAbsences.length) return null;
      const c = (contrats ?? []).find((x) => x.employe_id === e.id);
      if (!c && !mesShifts.length && !mesAbsences.length) return null;
      fiches.set(e.id, { nom: e.nom ?? "", prenom: e.prenom ?? "", siret: (etab?.siret as string | null) ?? null, contrat: c?.type ?? "", entree: e.date_entree, sortie: e.date_sortie, poste: (c?.emploi as string | null) ?? null, heuresHebdo: c ? Number(c.heures_semaine) : null, forfait: c?.mesure_temps === "forfait_jour" });
      return variablesPaie({
        du, au, codes, fermes, shifts: mesShifts, absences: mesAbsences,
        employe: { id: e.id, nom: [e.prenom, e.nom].filter(Boolean).join(" "), matricule: e.matricule, entree: e.date_entree, sortie: e.date_sortie },
        contrat: { type: c?.type ?? "CDI", heures_semaine: Number(c?.heures_semaine ?? 35), convention, present: !!c, jours_semaine: c?.jours_semaine ?? null, forfait: c?.mesure_temps === "forfait_jour" },
      });
    }).filter((v): v is NonNullable<typeof v> => !!v).sort((a, b) => a.nom.localeCompare(b.nom, "fr"));

    const comptable: LigneComptable[] = variables.map((v) => ({ v, f: fiches.get(v.employe_id)! }));
    if (req.nextUrl.searchParams.get("format") === "nuit") {
      // Heures de nuit et dimanches travaillés : les deux exports que Combo fait à part
      const feuille = (lignes: Cellule[][], largeurs: number[]) => { const ws = XLSX.utils.aoa_to_sheet(lignes); ws["!cols"] = largeurs.map((wch) => ({ wch })); return ws; };
      const jourFr = (j: string) => `${j.slice(8, 10)}/${j.slice(5, 7)}/${j.slice(0, 4)}`;
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, feuille([["Personne", "Matricule", "Heures de nuit (22 h - 7 h)"], ...variables.filter((v) => v.nuit > 0).map((v) => [v.nom, v.matricule ?? "", v.nuit])], [28, 12, 26]), "Heures de nuit");
      XLSX.utils.book_append_sheet(wb, feuille([["Personne", "Matricule", "Date", "Début", "Fin", "Heures de nuit"], ...variables.flatMap((v) => v.nuitDetail.map((d) => [v.nom, v.matricule ?? "", jourFr(d.date), d.debut, d.fin, d.heures] as Cellule[]))], [28, 12, 12, 8, 8, 16]), "Détail par service");
      XLSX.utils.book_append_sheet(wb, feuille([["Personne", "Matricule", "Dimanches travaillés", "Dates"], ...variables.filter((v) => v.dimanches.length > 0).map((v) => [v.nom, v.matricule ?? "", v.dimanches.length, v.dimanches.map(jourFr).join(", ")])], [28, 12, 20, 60]), "Dimanches travaillés");
      const tiret = (j: string) => `${j.slice(8, 10)}-${j.slice(5, 7)}-${j.slice(0, 4)}`;
      const nom = `${etab?.nom ?? "export"} - ${tiret(du)} - ${tiret(au)} - nuit et dimanches.xlsx`;
      const octets = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
      return new NextResponse(new Uint8Array(octets), { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="nuit-et-dimanches.xlsx"; filename*=UTF-8''${encodeURIComponent(nom)}` } });
    }
    if (req.nextUrl.searchParams.get("format") === "xlsx") {
      const { evp, absences, synthese } = feuillesComptables(comptable, convention === "RAPIDE_1501");
      const feuille = (lignes: Cellule[][], largeurs: number[]) => { const ws = XLSX.utils.aoa_to_sheet(lignes); ws["!cols"] = largeurs.map((wch) => ({ wch })); return ws; };
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, feuille(evp, [22, 16, 12, 40, 10, 14, 14]), "Éléments Variables de Paie");
      XLSX.utils.book_append_sheet(wb, feuille(absences, [22, 16, 12, 36, 8, 14, 14, 10, 10]), "Absences");
      const mep = miseEnPage(convention === "RAPIDE_1501");
      const ws = feuille(synthese, mep.colonnes.map((c, i) => (i < 8 ? 20 : Math.min(34, Math.max(12, c.length + 2)))));
      ws["!merges"] = mep.groupes.map(([de, a]) => ({ s: { r: 0, c: de }, e: { r: 0, c: a } }));
      XLSX.utils.book_append_sheet(wb, ws, "Synthèse");
      // Pourboires : seulement pour un mois entier, avec les mêmes parts que l'écran Pourboires
      const mois = moisEntier(du, au);
      if (mois) {
        try {
          const p = await pourboiresDuMois(etabId, mois);
          const parts = p.lignes.map((l) => ({ nom: l.nom, prenom: l.prenom, matricule: l.matricule, jours: l.jours, part: l.part, ajustements: l.ajustements.map((a) => ({ montant: a.montant, motif: String(a.motif ?? "") })), net: l.net, exclu: !!l.exclu }));
          const lignes = feuillePourboires(mois, p.pot, parts);
          if (p.avertissement) lignes.push([p.avertissement]);
          XLSX.utils.book_append_sheet(wb, feuille(lignes, [24, 16, 12, 14, 16, 16, 40, 16]), "Pourboires");
        } catch {
          XLSX.utils.book_append_sheet(wb, feuille([["Les pourboires du mois n'ont pas pu être calculés : voir l'écran Pourboires."]], [80]), "Pourboires");
        }
      }
      const tiret = (j: string) => `${j.slice(8, 10)}-${j.slice(5, 7)}-${j.slice(0, 4)}`;
      const nom = `${etab?.nom ?? "export"} - ${tiret(du)} - ${tiret(au)} - export comptable.xlsx`;
      const octets = XLSX.write(wb, { type: "buffer", bookType: "xlsx" }) as Buffer;
      return new NextResponse(new Uint8Array(octets), { headers: { "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Content-Disposition": `attachment; filename="export-comptable.xlsx"; filename*=UTF-8''${encodeURIComponent(nom)}` } });
    }
    return NextResponse.json({ ...vide, rapide: convention === "RAPIDE_1501", horsSynthese: absencesHorsSynthese(comptable), variables, csv: fichierSilae([...variables].sort((a, b) => (a.matricule ?? "").localeCompare(b.matricule ?? ""))) });
  } catch (e) { return refus(e); }
}

export async function POST(req: NextRequest) {
  try {
    const etabId = await responsable(req);
    const { du, au } = (await req.json().catch(() => ({}))) as { du?: string; au?: string };
    if (!du || !au || !periodeValide(du, au)) return NextResponse.json({ error: "Période attendue" }, { status: 400 });
    try {
      const resultat = await recopierPlanningCombo(debutDonnees(du, au), au, etabId);
      // Depuis le 20/12/2026 plus rien n'est recopié tout seul : la recopie à la main ramène aussi les absences de Combo
      const absences = await syncRestsFromCombo().then((r) => r.synced).catch(() => null);
      return NextResponse.json({ ok: true, ...resultat, absences });
    } catch (e) {
      const message = e instanceof Error ? e.message : "erreur";
      console.error("[rh/export-paie]", message);
      return NextResponse.json({ error: `Combo n'a pas pu être recopié : ${message}` }, { status: 502 });
    }
  } catch (e) { return refus(e); }
}

export async function PUT(req: NextRequest) {
  try {
    const etabId = await responsable(req);
    const body = (await req.json().catch(() => ({}))) as { codes?: unknown };
    const brut = body.codes && typeof body.codes === "object" ? (body.codes as Record<string, unknown>) : {};
    // On garde aussi les codes vidés (chaîne vide) : c'est ce qui retire le code par défaut
    const valeur = Object.fromEntries(Object.entries(brut).map(([k, v]) => [k.slice(0, 40), String(v ?? "").trim().slice(0, 40)]));
    const { error } = await supabaseAdmin.from("etablissement_params").upsert({ etablissement_id: etabId, cle: CLE_CODES_SILAE, valeur }, { onConflict: "etablissement_id,cle" });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true, codes: normaliserCodes(valeur) });
  } catch (e) { return refus(e); }
}
