import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getContracts, getPlannings, getRests, COMBO_LOCATIONS } from "@/lib/combo/api";
import { estRepos, periodeRest } from "@/lib/combo/rests";
import { trouverEmploye, type EmployeMiroir } from "@/lib/planning/miroirCombo";
import { comparer, semaineIso, type Comparaison, type EntreeAppli, type EntreeCombo } from "@/lib/planning/comparaisonCombo";
import { ajouterJours, heuresNettes } from "@/lib/planning/semaine";
import { heuresAbsenceSemaine } from "@/lib/planning/absences";
import { ecartContrat, nomComplet } from "@/lib/planning/affichage";
import { CLE_HORAIRES, joursFermes, normaliserHoraires } from "@/lib/planning/config";

/**
 * Compare la semaine d'un établissement entre Combo et l'appli (18/12/2026). Lecture seule. Des contrats
 * Combo, seuls le nom, le matricule et les heures hebdomadaires sont lus : ni salaire ni numéro de
 * sécurité sociale ne sortent d'ici.
 */
const r2 = (n: number) => Math.round(n * 100) / 100;

export async function comparerSemaineCombo(etabId: string, lundi: string): Promise<Comparaison> {
  const dimanche = ajouterJours(lundi, 6);
  const { data: etab } = await supabaseAdmin.from("etablissements").select("id, slug, jours_fermeture").eq("id", etabId).maybeSingle();
  if (!etab) throw new Error("Établissement introuvable");
  const loc = String(etab.slug).includes("piccola") ? COMBO_LOCATIONS.piccola : COMBO_LOCATIONS.bello_mio;

  const [contratsLundi, contratsDimanche, plannings, rests, { data: emps }, { data: shifts }, { data: param }] = await Promise.all([
    getContracts(loc, lundi), getContracts(loc, dimanche), getPlannings(loc, lundi, dimanche), getRests(loc, ajouterJours(lundi, -7), ajouterJours(dimanche, 2)),
    supabaseAdmin.from("employes").select("id, prenom, nom, matricule, combo_contract_id").contains("etablissements_ids", [etabId]),
    supabaseAdmin.from("shifts").select("employe_id, heure_debut, heure_fin, pause_minutes, statut").eq("etablissement_id", etabId).gte("date", lundi).lte("date", dimanche).neq("statut", "brouillon"),
    supabaseAdmin.from("etablissement_params").select("valeur").eq("etablissement_id", etabId).eq("cle", CLE_HORAIRES).maybeSingle(),
  ]);
  const fiches = (emps ?? []) as EmployeMiroir[];
  const ids = fiches.map((e) => e.id);
  const [{ data: contrats }, { data: absences }] = await Promise.all([
    ids.length ? supabaseAdmin.from("contrats").select("employe_id, heures_semaine, jours_semaine").in("employe_id", ids).eq("actif", true) : Promise.resolve({ data: [] }),
    ids.length ? supabaseAdmin.from("absences").select("employe_id, date_debut, date_fin, heures, nb_jours").in("employe_id", ids).eq("statut", "valide").lte("date_debut", dimanche).gte("date_fin", lundi) : Promise.resolve({ data: [] }),
  ]);
  const fermes = new Set<number>(param?.valeur ? joursFermes(normaliserHoraires(param.valeur, [])) : ((etab.jours_fermeture as number[] | null) ?? []));

  // ── Côté Combo ──
  type Personne = EntreeCombo;
  const personnes = new Map<string, Personne>();
  const parContrat = new Map<string, string>();
  const personne = (c: { contract_id?: string | null; employee_number?: string | null; firstname: string; lastname: string }): Personne => {
    const employeId = trouverEmploye({ contract_id: c.contract_id ?? null, employee_number: c.employee_number ?? null, firstname: c.firstname, lastname: c.lastname }, fiches);
    const nom = nomComplet(c.firstname, c.lastname);
    const cle = employeId ?? `combo:${nom.toLowerCase()}`;
    let p = personnes.get(cle);
    if (!p) { p = { cle, nom, employe_id: employeId, contrat: null, planifie: 0, absenceJours: 0, absenceHeuresSaisies: null }; personnes.set(cle, p); }
    return p;
  };
  for (const c of [...contratsLundi, ...contratsDimanche]) {
    const p = personne({ contract_id: c.id, employee_number: c.employee_number, firstname: c.firstname, lastname: c.lastname });
    if (typeof c.contract_time === "number") p.contrat = c.contract_time;
    parContrat.set(c.id, p.cle);
    if (c.original_contract_id) parContrat.set(c.original_contract_id, p.cle);
  }
  for (const s of plannings) {
    const p = (s.contract_id && personnes.get(parContrat.get(s.contract_id) ?? "")) || personne(s);
    const heures = (new Date(s.ends_at).getTime() - new Date(s.starts_at).getTime()) / 3_600_000 - (Number(s.break_duration) || 0) / 60;
    p.planifie = r2(p.planifie + Math.max(0, heures));
  }
  const semaine = semaineIso(lundi);
  for (const r of rests) {
    if (estRepos(r.rest_type)) continue;
    const p = personnes.get(parContrat.get(r.contract_id) ?? "");
    if (!p) continue;
    const periode = periodeRest(r);
    const jours = Object.entries(periode.parJour).filter(([j]) => j >= lundi && j <= dimanche).reduce((t, [, v]) => t + v, 0);
    if (jours === 0) continue;
    p.absenceJours = r2(p.absenceJours + jours);
    const saisies = periode.parSemaine[semaine] ?? periode.dureeHeures;
    if (saisies != null) p.absenceHeuresSaisies = r2((p.absenceHeuresSaisies ?? 0) + saisies);
  }

  // ── Côté appli ──
  const contratDe = new Map((contrats ?? []).map((c) => [c.employe_id as string, c]));
  const appli: EntreeAppli[] = fiches.map((e) => {
    const contrat = contratDe.get(e.id);
    const heuresContrat = contrat?.heures_semaine != null ? Number(contrat.heures_semaine) : null;
    const joursContrat = contrat?.jours_semaine != null ? Number(contrat.jours_semaine) : null;
    const planifie = r2((shifts ?? []).filter((s) => s.employe_id === e.id).reduce((t, s) => t + heuresNettes({ heure_debut: s.heure_debut as string, heure_fin: s.heure_fin as string, pause_minutes: Number(s.pause_minutes) || 0 }), 0));
    const abs = (absences ?? []).filter((x) => x.employe_id === e.id);
    let absenceJours = 0, absenceHeures = 0;
    let saisies: number | null = null;
    for (const x of abs) {
      const debut = x.date_debut as string, fin = x.date_fin as string;
      const heures = x.heures != null ? Number(x.heures) : null;
      const entiere = debut >= lundi && fin <= dimanche;
      let jours = 0;
      for (let j = debut > lundi ? debut : lundi; j <= (fin < dimanche ? fin : dimanche); j = ajouterJours(j, 1)) jours++;
      absenceJours += entiere && x.nb_jours != null ? Number(x.nb_jours) : jours;
      const comptees = heuresAbsenceSemaine({ date_debut: debut, date_fin: fin, heures }, lundi, heuresContrat, joursContrat, fermes);
      absenceHeures += comptees;
      if (heures != null) saisies = (saisies ?? 0) + comptees;
    }
    return {
      employe_id: e.id, nom: nomComplet(e.prenom, e.nom), contrat: heuresContrat, planifie,
      absenceJours: r2(absenceJours), absenceHeures: r2(absenceHeures), absenceHeuresSaisies: saisies == null ? null : r2(saisies),
      ecart: ecartContrat(planifie, r2(absenceHeures), heuresContrat)?.heures ?? null,
    };
  });

  return comparer([...personnes.values()], appli);
}
