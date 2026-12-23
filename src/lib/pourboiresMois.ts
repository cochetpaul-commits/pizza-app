import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { COMBO_LOCATIONS, getPlannings } from "@/lib/combo/api";
import { servicesPourboires } from "@/lib/planning/presences";
import { chargerShifts, debutPlanning } from "@/lib/planning/presencesServeur";
import { ajouterJours } from "@/lib/planning/semaine";
import { compterPresences, repartir, type Absence, type Ajustement, type Service } from "@/lib/pourboires";

/**
 * Pourboires d'un mois pour un établissement (calcul sorti de /api/pourboires le 24/12/2026, sans changement de règle,
 * pour que l'écran Paie et l'export comptable reprennent exactement les mêmes parts).
 * Côté serveur seulement. Renvoie toutes les lignes : c'est la route qui décide ce que chacun peut voir.
 */
const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[-']/g, " ").replace(/\s+/g, " ").trim();
const jourParis = (d: Date) => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris" }).format(d);

export async function pourboiresDuMois(etabId: string, mois: string, mesIds: ReadonlySet<string> = new Set()) {
  const debut = `${mois}-01`;
  const finMois = new Date(Date.UTC(Number(mois.slice(0, 4)), Number(mois.slice(5, 7)), 0)).toISOString().slice(0, 10);
  // Jusqu'à hier : le planning du jour n'est pas encore une présence
  const hier = new Date(Date.now() - 24 * 3600e3);
  const aJour = finMois < jourParis(hier) ? finMois : jourParis(hier);

  const [{ data: etab }, { data: employes }, { data: clotures }, { data: absences }, { data: ajustements }] = await Promise.all([
    supabaseAdmin.from("etablissements").select("slug").eq("id", etabId).maybeSingle(),
    supabaseAdmin.from("employes").select("id, prenom, nom, matricule, poste_id, participe_pourboires, postes(nom, equipe), contrats(type, date_fin)")
      // Actifs, et partis pendant ou après le mois (03/11/2026 : Élise, partie le 31/10, garde sa part d'octobre)
      .or(`etablissement_id.eq.${etabId},etablissements_ids.cs.{${etabId}}`).or(`actif.eq.true,date_sortie.gte.${debut}`),
    supabaseAdmin.from("clotures").select("jour, statut, pourboires_paie, pourboires_especes").eq("etablissement_id", etabId).gte("jour", debut).lte("jour", finMois),
    supabaseAdmin.from("absences").select("employe_id, date_debut, date_fin, type").eq("statut", "valide").lte("date_debut", finMois).gte("date_fin", debut),
    supabaseAdmin.from("pourboires_ajustements").select("id, employe_id, montant, motif, type, created_at").eq("etablissement_id", etabId).eq("mois", debut).order("created_at"),
  ]);

  // Présences : le planning de l'appli, service par service (20/12/2026). Les jours d'avant le premier service tenu
  // dans l'appli viennent encore de Combo, en historique.
  const location = String(etab?.slug ?? "").includes("piccola") ? COMBO_LOCATIONS.piccola : COMBO_LOCATIONS.bello_mio;
  // La direction (participe_pourboires = faux) n'entre ni dans les jours ni dans la répartition
  const tous = (employes ?? []) as unknown as { id: string; prenom: string; nom: string; matricule: string | null; participe_pourboires: boolean | null; postes: { nom: string; equipe: string | null } | null; contrats: { type: string | null; date_fin: string | null }[] | null }[];
  const emps = tous.filter((e) => e.participe_pourboires !== false);
  const horsPot = new Set(tous.filter((e) => e.participe_pourboires === false).map((e) => e.id));
  const parMatricule = new Map(tous.filter((e) => e.matricule).map((e) => [String(e.matricule), e.id]));
  const parNom = new Map(tous.map((e) => [`${norm(e.prenom)} ${norm(e.nom)}`, e.id]));
  const services: Service[] = [];
  const inconnus = new Set<string>();
  let avertissement: string | null = null;
  let debutApp: string | null = null;
  if (aJour >= debut) {
    try {
      debutApp = await debutPlanning(etabId);
      if (debutApp && aJour >= debutApp) {
        const shifts = await chargerShifts(etabId, debut > debutApp ? debut : debutApp, aJour);
        const ids = shifts.map((x) => x.id);
        const { data: pointages } = ids.length ? await supabaseAdmin.from("pointages").select("shift_id").eq("etablissement_id", etabId).eq("type", "arrivee").in("shift_id", ids) : { data: [] as { shift_id: string | null }[] };
        const pointes = new Set((pointages ?? []).map((x) => String(x.shift_id)));
        const connus = new Set(tous.map((e) => e.id));
        for (const x of servicesPourboires(shifts, pointes)) if (connus.has(x.employeId) && !horsPot.has(x.employeId)) services.push(x);
      }
    } catch (e) {
      avertissement = `Planning illisible : ${e instanceof Error ? e.message : "erreur"}. Les jours de présence ne sont pas calculés.`;
    }
  }
  const finHisto = debutApp ? ajouterJours(debutApp, -1) : aJour;
  const historique = !avertissement && aJour >= debut && finHisto >= debut;
  if (historique) {
    try {
      for (const p of await getPlannings(location, debut, finHisto)) {
        const date = jourParis(new Date(p.starts_at));
        if (date < debut || date > finHisto) continue;
        const employeId = (p.employee_number && parMatricule.get(p.employee_number)) || parNom.get(`${norm(p.firstname)} ${norm(p.lastname)}`) || parNom.get(`${norm(p.lastname)} ${norm(p.firstname)}`);
        if (!employeId) { inconnus.add(`${p.firstname} ${p.lastname}`.trim()); continue; }
        if (horsPot.has(employeId)) continue;
        const minutes = Math.max(0, (new Date(p.ends_at).getTime() - new Date(p.starts_at).getTime()) / 60000 - (p.break_duration || 0));
        services.push({ employeId, date, minutes, pointe: (p.events ?? []).some((ev) => ev.event_type === "clock_in") });
      }
    } catch (e) {
      const jusqua = new Date(`${finHisto}T12:00:00Z`).toLocaleDateString("fr-FR", { day: "numeric", month: "long", timeZone: "UTC" });
      avertissement = `Historique Combo indisponible (${e instanceof Error ? e.message : "erreur"}) : les jours de présence jusqu'au ${jusqua} ne sont pas comptés.`;
    }
  }
  const abs: Absence[] = (absences ?? []).map((x) => ({ employeId: x.employe_id as string, debut: x.date_debut as string, fin: x.date_fin as string, type: String(x.type ?? "") }));
  // « Ne pas compter » : la personne sort du mois (ni jours au dénominateur, ni part), comme Teddy en août dans le fichier de Paul
  const exclus = new Set((ajustements ?? []).filter((x) => x.type === "exclu").map((x) => x.employe_id as string));
  const presences = compterPresences(services.filter((x) => !exclus.has(x.employeId)), abs);
  // Compteur de présence corrigé par la direction : le nombre de jours forcé pour le mois (type « jours »)
  const joursForces = new Map((ajustements ?? []).filter((x) => x.type === "jours" && x.employe_id).map((x) => [x.employe_id as string, { id: x.id as string, jours: Number(x.montant) || 0, motif: String(x.motif ?? "") }]));
  const joursCombo = new Map([...presences.entries()].map(([id, p]) => [id, p.jours]));
  for (const [id, f] of joursForces) { if (exclus.has(id)) continue; const p = presences.get(id); if (p) p.jours = f.jours; else presences.set(id, { jours: f.jours, detail: {} }); }
  const ajs: Ajustement[] = (ajustements ?? []).filter((x) => x.type === "montant").map((x) => ({ employeId: x.employe_id as string, montant: Number(x.montant) || 0, motif: String(x.motif ?? "") }));

  const r2 = (n: number) => Math.round(n * 100) / 100;
  // Complément du pot : pourboires carte des jours sans clôture dans l'app (relevés sur le rapport du TPE)
  const complements = (ajustements ?? []).filter((x) => x.type === "pot").map((x) => ({ id: x.id as string, montant: Number(x.montant) || 0, motif: String(x.motif ?? "") }));
  const carte = r2((clotures ?? []).reduce((t, c) => t + (Number(c.pourboires_paie) || 0), 0) + complements.reduce((t, c) => t + c.montant, 0));
  const especes = r2((clotures ?? []).reduce((t, c) => t + (Number(c.pourboires_especes) || 0), 0));
  const rep = repartir(carte + especes, presences, ajs);
  const joursOuverture = new Set(services.map((s) => s.date)).size;

  const parId = new Map(emps.map((e) => [e.id, e]));
  // Les exclus restent visibles, à 0, avec leurs jours au planning pour mémoire
  const presencesBrutes = compterPresences(services, abs);
  const parts = [...rep.parts, ...[...exclus].filter((id) => parId.has(id)).map((id) => ({ employeId: id, jours: 0, part: 0, ajustements: [], net: 0 }))];
  const lignes = parts.map((p) => {
    const e = parId.get(p.employeId);
    const contrat = (e?.contrats ?? []).filter((c) => !c.date_fin || c.date_fin >= debut).sort((x, y) => String(y.date_fin ?? "9999").localeCompare(String(x.date_fin ?? "9999")))[0]?.type ?? null;
    return {
      employe_id: p.employeId, prenom: e?.prenom ?? "?", nom: e?.nom ?? "", matricule: e?.matricule ?? null, poste: e?.postes?.nom ?? null, equipe: e?.postes?.equipe ?? null, contrat,
      jours: p.jours, jours_absents: r2(Math.max(0, joursOuverture - p.jours)), detail: presences.get(p.employeId)?.detail ?? {},
      jours_combo: joursCombo.get(p.employeId) ?? 0, jours_force: joursForces.get(p.employeId) ?? null,
      part: p.part, net: p.net, moi: mesIds.has(p.employeId),
      exclu: exclus.has(p.employeId) ? { id: (ajustements ?? []).find((x) => x.type === "exclu" && x.employe_id === p.employeId)?.id ?? null, jours_planning: presencesBrutes.get(p.employeId)?.jours ?? 0 } : null,
      ajustements: (ajustements ?? []).filter((x) => x.employe_id === p.employeId && x.type === "montant").map((x) => ({ id: x.id, montant: Number(x.montant), motif: x.motif })),
    };
  });
  return {
    mois, a_jour: aJour,
    pot: { carte, especes, total: rep.pot, complements }, jours_ouverture: joursOuverture,
    jours_sans_cloture: [...new Set(services.map((s) => s.date))].filter((d) => !(clotures ?? []).some((c) => c.jour === d)).sort(), total_jours: rep.totalJours, valeur_jour: rep.valeurJour,
    nb_clotures: (clotures ?? []).length, soirs_cagnotte: (clotures ?? []).filter((c) => c.pourboires_especes != null).map((c) => c.jour).sort(),
    lignes, nb_personnes: lignes.length,
    inconnus: [...inconnus], avertissement,
    source: historique ? (debutApp && aJour >= debutApp ? "mixte" : "combo") : "app", debut_planning: debutApp,
  };
}
