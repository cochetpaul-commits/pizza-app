import { supabaseAdmin } from "@/lib/supabaseAdmin";
import type { PersonnePresence, ShiftPresence } from "./presences";

/**
 * Lecture serveur du planning de l'appli pour les écrans qui lisaient Combo (20/12/2026).
 * Seuls les services publiés ou validés sont lus : un brouillon n'est pas une présence.
 */
const COLONNES = "id, employe_id, poste_id, date, heure_debut, heure_fin, pause_minutes, statut, heures_reelles_debut, heures_reelles_fin, pause_reelle_minutes, repas";
const PUBLIES = ["publié", "validé"];

export async function chargerShifts(etabId: string, from: string, to: string): Promise<ShiftPresence[]> {
  const out: ShiftPresence[] = [];
  for (let debut = 0; ; debut += 1000) {
    const { data, error } = await supabaseAdmin.from("shifts").select(COLONNES).eq("etablissement_id", etabId).in("statut", PUBLIES)
      .gte("date", from).lte("date", to).order("date").order("id").range(debut, debut + 999);
    if (error) throw new Error(error.message);
    out.push(...((data ?? []) as unknown as ShiftPresence[]));
    if (!data || data.length < 1000) break;
  }
  return out;
}

/** Premier jour tenu dans le planning de l'appli (null : rien encore). Avant ce jour, seul l'historique Combo existe. */
export async function debutPlanning(etabId: string): Promise<string | null> {
  const { data } = await supabaseAdmin.from("shifts").select("date").eq("etablissement_id", etabId).in("statut", PUBLIES).order("date").limit(1);
  return (data?.[0]?.date as string | undefined) ?? null;
}

/** Les personnes de l'établissement (parties comprises), avec leur équipe et les heures de leur contrat. */
export async function chargerPersonnes(etabId: string): Promise<Map<string, PersonnePresence>> {
  const [{ data: emps }, { data: contrats }] = await Promise.all([
    supabaseAdmin.from("employes").select("id, prenom, nom, equipes_access, postes(equipe)").or(`etablissement_id.eq.${etabId},etablissements_ids.cs.{${etabId}}`),
    supabaseAdmin.from("contrats").select("employe_id, heures_semaine, actif, date_debut").order("actif", { ascending: false }).order("date_debut", { ascending: false }),
  ]);
  const heures = new Map<string, number>();
  for (const c of contrats ?? []) if (!heures.has(c.employe_id as string)) heures.set(c.employe_id as string, Number(c.heures_semaine) || 0);
  const out = new Map<string, PersonnePresence>();
  for (const e of (emps ?? []) as unknown as { id: string; prenom: string | null; nom: string | null; equipes_access: string[] | null; postes: { equipe: string | null } | null }[]) {
    out.set(e.id, { id: e.id, prenom: e.prenom ?? "", nom: e.nom ?? "", equipe: e.postes?.equipe ?? e.equipes_access?.[0] ?? null, heuresContrat: heures.get(e.id) ?? 0 });
  }
  return out;
}

/** Noms des étiquettes de shift (postes) de l'établissement. */
export async function chargerEtiquettes(etabId: string): Promise<Map<string, string>> {
  const { data } = await supabaseAdmin.from("postes").select("id, nom").eq("etablissement_id", etabId);
  return new Map((data ?? []).map((p) => [p.id as string, String(p.nom ?? "")]));
}
