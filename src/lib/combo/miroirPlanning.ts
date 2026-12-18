import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { getLocations, getPlannings, COMBO_LOCATIONS } from "@/lib/combo/api";
import { PALETTE } from "@/lib/planning/config";
import { planMiroir, trouverEmploye, versLigne, type EmployeMiroir, type ShiftCombo, type ShiftExistant, type ValeursMiroir } from "@/lib/planning/miroirCombo";

/**
 * Recopie le planning Combo d'une période dans la table `shifts` (18/12/2026), établissement par
 * établissement. Seuls les shifts `source = 'combo'` sont écrits, corrigés ou retirés : un shift créé
 * dans l'appli n'est jamais touché. Les étiquettes Combo inconnues sont créées.
 */
export type ResultatMiroir = { inseres: number; misAJour: number; retires: number; sansFiche: string[]; etiquettesCreees: string[] };

const aujourdhuiParis = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris" }).format(new Date());
const cle = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();

export async function recopierPlanningCombo(du: string, au: string, seulementEtab?: string): Promise<ResultatMiroir> {
  const res: ResultatMiroir = { inseres: 0, misAJour: 0, retires: 0, sansFiche: [], etiquettesCreees: [] };
  const [locations, { data: etabs }] = await Promise.all([getLocations(), supabaseAdmin.from("etablissements").select("id, slug")]);
  const etabDe: Record<string, string> = {};
  for (const e of etabs ?? []) etabDe[String(e.slug).includes("piccola") ? COMBO_LOCATIONS.piccola : COMBO_LOCATIONS.bello_mio] = e.id as string;
  const jour = aujourdhuiParis();
  const sansFiche = new Set<string>();

  for (const loc of locations) {
    const etabId = etabDe[loc.id];
    if (!etabId || (seulementEtab && etabId !== seulementEtab)) continue;

    const [plannings, { data: emps }, { data: postes }, { data: existants }] = await Promise.all([
      getPlannings(loc.id, du, au) as Promise<ShiftCombo[]>,
      supabaseAdmin.from("employes").select("id, prenom, nom, matricule, combo_contract_id").contains("etablissements_ids", [etabId]),
      supabaseAdmin.from("postes").select("id, nom, equipe, type").eq("etablissement_id", etabId).eq("type", "etiquette"),
      supabaseAdmin.from("shifts").select("id, combo_id, employe_id, poste_id, date, heure_debut, heure_fin, pause_minutes, note, statut, heures_reelles_debut, heures_reelles_fin, pause_reelle_minutes")
        .eq("etablissement_id", etabId).eq("source", "combo").gte("date", du).lte("date", au),
    ]);

    const etiquettes = new Map((postes ?? []).map((p) => [cle(p.nom as string), p.id as string]));
    const lignes: ValeursMiroir[] = [];
    for (const c of plannings) {
      const employeId = trouverEmploye(c, (emps ?? []) as EmployeMiroir[]);
      if (!employeId) { sansFiche.add(`${c.firstname} ${c.lastname}`.trim()); continue; }
      const l = versLigne(c, employeId, jour);
      if (l.date < du || l.date > au) continue;
      let posteId: string | null = null;
      if (l.etiquette) {
        posteId = etiquettes.get(cle(l.etiquette)) ?? null;
        if (!posteId) {
          const { data: cree } = await supabaseAdmin.from("postes")
            .insert({ etablissement_id: etabId, nom: l.etiquette, equipe: l.equipe ?? "Autres", type: "etiquette", actif: true, couleur: PALETTE[etiquettes.size % PALETTE.length] })
            .select("id").single();
          if (cree?.id) { posteId = cree.id as string; etiquettes.set(cle(l.etiquette), posteId); res.etiquettesCreees.push(l.etiquette); }
        }
      }
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { etiquette, equipe, ...valeurs } = l;
      lignes.push({ ...valeurs, poste_id: posteId });
    }

    const plan = planMiroir(lignes, (existants ?? []) as ShiftExistant[]);
    for (let i = 0; i < plan.insertions.length; i += 100) {
      const { error } = await supabaseAdmin.from("shifts").insert(plan.insertions.slice(i, i + 100).map((v) => ({ ...v, etablissement_id: etabId, source: "combo" })));
      if (error) throw new Error(`Recopie Combo (ajout) : ${error.message}`);
    }
    for (const m of plan.misesAJour) {
      const { error } = await supabaseAdmin.from("shifts").update(m.valeurs).eq("id", m.id);
      if (error) throw new Error(`Recopie Combo (correction) : ${error.message}`);
    }
    if (plan.suppressions.length > 0) {
      const { error } = await supabaseAdmin.from("shifts").delete().in("id", plan.suppressions).eq("source", "combo");
      if (error) throw new Error(`Recopie Combo (retrait) : ${error.message}`);
    }
    res.inseres += plan.insertions.length;
    res.misAJour += plan.misesAJour.length;
    res.retires += plan.suppressions.length;
  }
  res.sansFiche = [...sansFiche].sort((a, b) => a.localeCompare(b, "fr"));
  return res;
}
