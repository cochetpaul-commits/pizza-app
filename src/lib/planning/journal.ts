import { libelleAbsence } from "@/lib/planning/absences";

/**
 * Journal d'activité (18/12/2026) : met en phrases les lignes écrites par les déclencheurs de la base
 * (services validés, corrigés, supprimés, absences, contrats) et par la publication du planning.
 */
export type Domaine = "planning" | "absence" | "contrat" | "publication";
export type LigneJournal = { id: string; created_at: string; acteur_nom: string | null; domaine: Domaine; action: string; employe_id: string | null; detail: Record<string, unknown> | null };
export const DOMAINES: { cle: Domaine | "tout"; libelle: string }[] = [{ cle: "tout", libelle: "Tout" }, { cle: "planning", libelle: "Services" }, { cle: "publication", libelle: "Publications" }, { cle: "absence", libelle: "Absences" }, { cle: "contrat", libelle: "Contrats" }];

type Etat = { date?: string; debut?: string | null; fin?: string | null; pause?: number | null; reel_debut?: string | null; reel_fin?: string | null; reel_pause?: number | null };
type EtatAbsence = { type?: string; du?: string; au?: string; heures?: number | null; statut?: string };
const h = (t?: string | null) => (t ? t.slice(0, 5) : "?");
const jour = (j?: string) => (j ? `${j.slice(8, 10)}/${j.slice(5, 7)}` : "?");
const prevu = (e?: Etat) => (e ? `${h(e.debut)} – ${h(e.fin)}` : "");
const reel = (e?: Etat) => (e?.reel_debut && e.reel_fin ? `${h(e.reel_debut)} – ${h(e.reel_fin)}${e.reel_pause ? ` (pause ${e.reel_pause} mn)` : ""}` : "");
const periode = (a?: EtatAbsence) => (a ? (a.du === a.au ? `le ${jour(a.du)}` : `du ${jour(a.du)} au ${jour(a.au)}`) : "");
const heures = (n?: number | null) => (n != null ? `${String(Math.round(n * 100) / 100).replace(".", ",")} h` : "calcul automatique");

const CHAMPS: Record<string, string> = { type: "type", date_debut: "date de début", date_fin: "date de fin", remuneration: "rémunération", emploi: "emploi", qualification: "qualification", heures_semaine: "heures par semaine", jours_semaine: "jours par semaine", actif: "contrat actif", mesure_temps: "mesure du temps" };

/** Titre court et précision d'une ligne ; `qui` est la personne concernée (pas l'auteur). */
export function phraseJournal(l: Pick<LigneJournal, "action" | "detail">, qui: string | null): { titre: string; precision: string } {
  const d = l.detail ?? {};
  const avant = d.avant as Etat | undefined, apres = d.apres as Etat | undefined;
  const aAvant = d.avant as EtatAbsence | undefined, aApres = d.apres as EtatAbsence | undefined;
  const de = qui ? ` de ${qui}` : "";
  const pour = qui ? ` pour ${qui}` : "";
  switch (l.action) {
    case "service_valide": return { titre: `Service validé${pour}`, precision: `${jour(apres?.date)} · prévu ${prevu(apres)} · retenu ${reel(apres)}` };
    case "service_devalide": return { titre: `Service dévalidé${pour}`, precision: `${jour(apres?.date)} · ${prevu(apres)} · était retenu ${reel(avant)}` };
    case "service_valide_corrige": return { titre: `Heures validées corrigées${pour}`, precision: `${jour(apres?.date)} · ${reel(avant) || prevu(avant)} → ${reel(apres) || prevu(apres)}` };
    case "service_publie_modifie": return { titre: `Service publié modifié${pour}`, precision: `${jour(avant?.date)} ${prevu(avant)} → ${jour(apres?.date)} ${prevu(apres)}` };
    case "service_supprime": return { titre: `Service ${d.statut === "validé" ? "validé" : "publié"} supprimé${pour}`, precision: `${jour(avant?.date)} · ${prevu(avant)}` };
    case "echange_valide": { const sv = d.service as { date?: string; debut?: string; fin?: string } | undefined, rt = d.retour as { date?: string; debut?: string; fin?: string } | null | undefined; return { titre: `Échange de service validé${pour}`, precision: `${jour(sv?.date)} ${h(sv?.debut)} – ${h(sv?.fin)} ${rt ? `contre ${jour(rt.date)} ${h(rt.debut)} – ${h(rt.fin)}` : "cédé"} · avec ${String(d.avec ?? "?")}` }; }
    case "planning_publie": { const forcees = Array.isArray(d.alertes_forcees) ? (d.alertes_forcees as unknown[]).map(String) : []; const n = Number(d.services ?? 0), p = Number(d.prevenus ?? 0); return { titre: `Planning publié${d.partiel ? " (une équipe)" : ""}`, precision: `Semaine du ${jour(String(d.lundi ?? ""))} · ${n} service${n > 1 ? "s" : ""} · ${p} personne${p > 1 ? "s" : ""} prévenue${p > 1 ? "s" : ""}${forcees.length ? ` · publié malgré ${forcees.length} alerte${forcees.length > 1 ? "s" : ""} bloquante${forcees.length > 1 ? "s" : ""} : ${forcees.join(" ; ")}` : ""}` }; }
    case "absence_creee": case "absence_demandee": return { titre: `${libelleAbsence(aApres?.type ?? "")} ${l.action === "absence_creee" ? "ajouté(e)" : "demandé(e)"}${pour}`, precision: `${periode(aApres)} · ${heures(aApres?.heures)}` };
    case "absence_validee": case "absence_refusee": return { titre: `${libelleAbsence(aApres?.type ?? "")} ${l.action === "absence_validee" ? "accepté(e)" : "refusé(e)"}${pour}`, precision: periode(aApres) };
    case "absence_modifiee": return { titre: `Absence modifiée${pour}`, precision: `${libelleAbsence(aAvant?.type ?? "")} ${periode(aAvant)} · ${heures(aAvant?.heures)} → ${libelleAbsence(aApres?.type ?? "")} ${periode(aApres)} · ${heures(aApres?.heures)}` };
    case "absence_supprimee": return { titre: `${libelleAbsence(aAvant?.type ?? "")} supprimé(e)${pour}`, precision: periode(aAvant) };
    case "contrat_cree": return { titre: `Contrat créé${pour}`, precision: String(d.type ?? "") };
    case "contrat_supprime": return { titre: `Contrat supprimé${de}`, precision: String(d.type ?? "") };
    case "contrat_modifie": return { titre: `Contrat modifié${de}`, precision: ((d.champs as string[] | undefined) ?? []).map((c) => CHAMPS[c] ?? c).join(", ") };
    default: return { titre: l.action, precision: "" };
  }
}

const HEURE = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit", hour12: false });
const JOUR = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", weekday: "long", day: "numeric", month: "long" });
export const heureJournal = (iso: string) => HEURE.format(new Date(iso)).replace("h", ":").slice(0, 5);
export const jourJournal = (iso: string) => JOUR.format(new Date(iso));

/** Regroupe les lignes par jour (heure de Paris), dans l'ordre reçu. */
export function parJour<T extends { created_at: string }>(lignes: T[]): { jour: string; lignes: T[] }[] {
  const out: { jour: string; lignes: T[] }[] = [];
  for (const l of lignes) { const j = jourJournal(l.created_at); const dernier = out[out.length - 1]; if (dernier?.jour === j) dernier.lignes.push(l); else out.push({ jour: j, lignes: [l] }); }
  return out;
}
