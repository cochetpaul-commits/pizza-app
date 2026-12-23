import { heuresSupSemaine, type ContratInput } from "@/hooks/useConventionLegale";
import { normaliserRepas } from "@/lib/planning/pauses";
import { ajouterJours, heuresComptees, heuresNettes, lundiDe, type ShiftPlan } from "@/lib/planning/semaine";
import { joursDeConge } from "@/lib/planning/soldesConges";
import { heuresAbsenceSemaine, joursOuvres, libelleAbsence } from "@/lib/planning/absences";
import { joursFeries } from "./soldesConges";
import { detailNuit, dimanchesTravailles, type DetailNuit } from "./nuitDimanche";
import { borner, creditRepos, totalEnRepos, type CleHs, type EnRepos } from "./reposCompensateur";

/**
 * Variables de paie d'une période, au format du fichier SILAE que produit Combo (18/12/2026).
 * Règles retrouvées en recoupant l'export Combo du 1er au 11 décembre 2026 avec les heures réelles :
 * - Heures travaillées, jours travaillés et repas : sur les dates de la période.
 * - Heures supplémentaires et « heures manquantes au contrat » : par semaine entière (lundi → dimanche), pour les
 *   seules semaines qui se terminent dans la période ; une semaine à cheval part donc avec la période suivante.
 *   Écart de la semaine = heures travaillées + heures d'absence − contrat. Positif : heures supplémentaires au-delà
 *   du contrat. Négatif : heures manquantes. Les semaines ne se compensent pas entre elles.
 * - Repas en avantage en nature : ceux saisis sur les shifts, sinon un par service (c'est ce que compte Combo).
 * - Un service validé compte ses heures réelles ; un service seulement publié compte ses heures prévues (signalé).
 * - Seules les personnes qui ont un matricule sont dans le fichier, comme dans Combo.
 */
export const CLE_CODES_SILAE = "silae_codes";
/** Seul code d'absence vu dans un export réel : congé payé = AB-300. Un type sans code n'est pas exporté. */
export const CODES_DEFAUT: Record<string, string> = { CP: "AB-300" };
/** Absences comptées en jours dans SILAE ; les autres le sont en heures (comme dans la synthèse Combo). */
const EN_JOURS = new Set(["CP", "evenement_familial", "RTT"]);

export function normaliserCodes(v: unknown): Record<string, string> {
  const out = { ...CODES_DEFAUT };
  if (v && typeof v === "object") for (const [k, c] of Object.entries(v as Record<string, unknown>)) { const code = String(c ?? "").trim().slice(0, 40); if (code) out[k] = code; else delete out[k]; }
  return out;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
export const periodeValide = (du: string, au: string) => DATE.test(du) && DATE.test(au) && du <= au && ajouterJours(du, 100) >= au;
export function bornesMois(mois: string): { debut: string; fin: string } {
  const [a, m] = mois.split("-").map(Number);
  return { debut: `${mois}-01`, fin: new Date(Date.UTC(a, m, 0, 12)).toISOString().slice(0, 10) };
}
/** Les semaines (lundi → dimanche) dont le dimanche tombe dans la période. */
export function semainesCloses(du: string, au: string): { lundi: string; dimanche: string }[] {
  const out: { lundi: string; dimanche: string }[] = [];
  for (let l = lundiDe(du); l <= au; l = ajouterJours(l, 7)) { const d = ajouterJours(l, 6); if (d >= du && d <= au) out.push({ lundi: l, dimanche: d }); }
  return out;
}
/** Première date dont on a besoin : le lundi de la première semaine comptée, s'il précède la période. */
export const debutDonnees = (du: string, au: string) => { const s = semainesCloses(du, au)[0]; return s && s.lundi < du ? s.lundi : du; };

export type LigneSilae = { matricule: string; code: string; valeur: string; date_debut: string; date_fin: string };
export type AbsencePaie = { type: string; date_debut: string; date_fin: string; nb_jours?: number | null; heures?: number | null };
export type LigneAbsence = { type: string; libelle: string; code: string | null; du: string; au: string; valeur: number; unite: "jours" | "heures" };
export type VariablesPaie = {
  employe_id: string; nom: string; matricule: string | null;
  heures: number; jours: number; repas: number; repasEstimes: boolean; autresRepas: number;
  /** heures prévues au planning sur la période, et repas par nature (AN, IR, TR, PP) */
  planifiees: number; repasNature: Record<string, number>;
  /** dates des lignes, resserrées sur l'entrée et la sortie */
  du: string; au: string;
  /** hs10 et hs20 : HCR ; hs25 : restauration rapide. Ce sont les heures à payer, une fois retirées celles mises en repos */
  hs10: number; hs20: number; hs25: number; hs50: number; comp10: number; comp25: number; manquantes: number;
  absences: LigneAbsence[];
  /** heures supplémentaires de la période mises en repos compensateur, repos acquis en échange, et solde à la fin de la période (null : compteur pas ouvert) */
  enRepos?: EnRepos; creditRepos?: number; soldeRepos?: number | null;
  /** heures passées entre 22 h et 7 h, et dimanches travaillés de la période */
  nuit: number; nuitDetail: DetailNuit[]; dimanches: string[];
  /** jours fériés travaillés de la période (un service qui commence ce jour-là) */
  feries: string[];
  /** ce qu'il faut regarder avant d'envoyer */
  points: string[];
  lignes: LigneSilae[];
};

/** Le matricule SILAE est un numéro, sur cinq chiffres. Tout autre contenu (identifiant importé…) ne compte pas. */
export const matriculeSilae = (m: string | null | undefined) => { const t = (m ?? "").trim(); return /^\d{1,8}$/.test(t) ? t.padStart(5, "0") : null; };
const r2 = (n: number) => Math.round(n * 100) / 100;
const fr = (j: string) => `${j.slice(8, 10)}/${j.slice(5, 7)}/${j.slice(0, 4)}`;
/** Comme Combo : « 17 », « 3.67 », « 0.5 » — pas de zéro inutile. */
export const valeurSilae = (v: number) => String(r2(v));
const jourCal = (du: string, au: string) => { let n = 0; for (let j = du, g = 0; j <= au && g < 400; j = ajouterJours(j, 1), g++) n++; return n; };

export function variablesPaie(p: {
  du: string; au: string;
  employe: { id: string; nom: string; matricule: string | null; entree?: string | null; sortie?: string | null };
  contrat: ContratInput & { present: boolean; jours_semaine?: number | null; forfait?: boolean };
  /** shifts non brouillons de la personne, de debutDonnees(du, au) jusqu'à la fin de la période */
  shifts: ShiftPlan[];
  /** absences validées de la personne */
  absences: AbsencePaie[];
  codes: Record<string, string>;
  /** jours de fermeture de l'établissement (0 = dimanche) */
  fermes: ReadonlySet<number>;
  /** heures supplémentaires à mettre en repos au lieu de les payer, bornées à celles de la période */
  enRepos?: Partial<Record<CleHs, unknown>> | null;
}): VariablesPaie {
  const { du, au } = p;
  const dansPeriode = p.shifts.filter((s) => s.date >= du && s.date <= au);
  const heures = r2(dansPeriode.reduce((t, s) => t + heuresComptees(s), 0));
  const jours = new Set(dansPeriode.map((s) => s.date)).size;
  const saisis = dansPeriode.flatMap((s) => normaliserRepas(s.repas));
  const repasEstimes = saisis.length === 0 && dansPeriode.length > 0;
  const repas = repasEstimes ? dansPeriode.length : saisis.filter((c) => c === "AN").length;
  const autresRepas = saisis.filter((c) => c !== "AN").length;
  const repasNature: Record<string, number> = repasEstimes ? { AN: repas } : {};
  if (!repasEstimes) for (const c of saisis) repasNature[c] = (repasNature[c] ?? 0) + 1;
  const planifiees = r2(dansPeriode.reduce((t, s) => t + heuresNettes(s), 0));
  const joursContrat = p.contrat.jours_semaine ?? null;

  let hs10 = 0, hs20 = 0, hs25 = 0, hs50 = 0, comp10 = 0, comp25 = 0, manquantes = 0;
  // Forfait jour : pas d'heures supplémentaires ni d'heures manquantes
  for (const sem of p.contrat.forfait ? [] : semainesCloses(du, au)) {
    // Une semaine d'avant l'entrée ou d'après la sortie ne doit rien
    if ((p.employe.entree && p.employe.entree > sem.dimanche) || (p.employe.sortie && p.employe.sortie < sem.lundi)) continue;
    const travail = p.shifts.filter((s) => s.date >= sem.lundi && s.date <= sem.dimanche).reduce((t, s) => t + heuresComptees(s), 0);
    const absence = p.absences.reduce((t, a) => t + heuresAbsenceSemaine(a, sem.lundi, p.contrat.heures_semaine, joursContrat, p.fermes), 0);
    const total = r2(travail + absence);
    if (total < p.contrat.heures_semaine - 0.005) {
      // Entrée ou sortie en cours de semaine : le manque vient du contrat, pas de la personne (ligne « Entrée / Sortie » de Combo)
      const partielle = (p.employe.entree && p.employe.entree > sem.lundi) || (p.employe.sortie && p.employe.sortie < sem.dimanche);
      if (p.contrat.present && p.contrat.type !== "extra" && !partielle) manquantes += p.contrat.heures_semaine - total;
      continue;
    }
    const b = heuresSupSemaine(total, p.contrat);
    hs10 += b.heures_supp_10; hs20 += b.heures_supp_20; hs25 += b.heures_supp_25; hs50 += b.heures_supp_50; comp10 += b.heures_comp_10; comp25 += b.heures_comp_25;
  }

  // Repos compensateur : ce qui est mis en repos n'est plus à payer
  const enRepos = borner(p.enRepos, { hs10, hs20, hs25, hs50 });
  hs10 -= enRepos.hs10; hs20 -= enRepos.hs20; hs25 -= enRepos.hs25; hs50 -= enRepos.hs50;

  const taux = p.contrat.heures_semaine / (joursContrat && joursContrat > 0 ? joursContrat : 5);
  const absences: LigneAbsence[] = p.absences.filter((a) => a.date_fin >= du && a.date_debut <= au).map((a) => {
    const d = a.date_debut < du ? du : a.date_debut, f = a.date_fin > au ? au : a.date_fin;
    const entiere = d === a.date_debut && f === a.date_fin;
    let valeur: number, unite: "jours" | "heures";
    if (EN_JOURS.has(a.type)) {
      unite = "jours";
      valeur = a.type === "CP" ? [...joursDeConge(a)].filter(([j]) => j >= d && j <= f).reduce((t, [, w]) => t + w, 0) : jourCal(d, f);
    } else {
      unite = "heures";
      const ouvres = joursOuvres(a, p.fermes, d, f).length, tous = joursOuvres(a, p.fermes).length;
      valeur = a.heures != null ? (entiere || tous === 0 ? Number(a.heures) : Number(a.heures) * ouvres / tous) : ouvres * taux;
    }
    return { type: a.type, libelle: libelleAbsence(a.type), code: p.codes[a.type] ?? null, du: d, au: f, valeur: r2(valeur), unite };
  }).filter((a) => a.valeur > 0).sort((a, b) => a.du.localeCompare(b.du));

  const nuitDetail = detailNuit(p.shifts, du, au);
  const nuit = r2(nuitDetail.reduce((t, d) => t + d.heures, 0));
  const dimanches = dimanchesTravailles(p.shifts, du, au);
  const feries = [...new Set(p.shifts.map((x) => x.date).filter((j) => j >= du && j <= au && joursFeries(Number(j.slice(0, 4))).has(j)))].sort();

  const points: string[] = [];
  const matricule = matriculeSilae(p.employe.matricule);
  if (!matricule) points.push(p.employe.matricule ? "Le matricule de la fiche n'est pas un numéro : la personne n'est pas dans le fichier." : "Pas de matricule sur la fiche : la personne n'est pas dans le fichier.");
  if (!p.contrat.present) points.push("Pas de contrat actif : heures supplémentaires calculées sur 35 h, sans heures manquantes.");
  const nonValides = dansPeriode.filter((s) => s.statut !== "validé").length;
  if (nonValides) points.push(`${nonValides} service${nonValides > 1 ? "s" : ""} non validé${nonValides > 1 ? "s" : ""} : compté${nonValides > 1 ? "s" : ""} aux heures prévues.`);
  if (autresRepas) points.push(`${autresRepas} repas d'une autre nature (indemnité, panier, titre) : pas dans le fichier.`);
  if (comp10 + comp25 > 0) points.push(`${valeurSilae(comp10 + comp25)} h complémentaires (temps partiel) : pas dans le fichier, code SILAE à demander au cabinet.`);
  const sansCode = [...new Set(absences.filter((a) => !a.code).map((a) => a.libelle))];
  if (sansCode.length) points.push(`Absence sans code SILAE, pas dans le fichier : ${sansCode.join(", ")}.`);
  const mouvement = (p.employe.entree && p.employe.entree > du && p.employe.entree <= au) || (p.employe.sortie && p.employe.sortie >= du && p.employe.sortie < au);
  if (totalEnRepos(enRepos) > 0) points.push(`${valeurSilae(totalEnRepos(enRepos))} h supplémentaires mises en repos compensateur : elles ne sont pas dans les heures à payer.`);
  if (mouvement) points.push("Entrée ou sortie dans la période : la ligne « Entrée / Sortie » n'est pas calculée, à voir avec le cabinet.");

  // Dates des lignes : celles de la période, resserrées sur l'entrée et la sortie (comme Combo)
  const duReel = p.employe.entree && p.employe.entree > du ? p.employe.entree : du, auReel = p.employe.sortie && p.employe.sortie < au ? p.employe.sortie : au;
  const dd = fr(duReel), df = fr(auReel);
  const lignes: LigneSilae[] = [];
  if (matricule) {
    const mat = matricule;
    const ajouter = (code: string, v: number) => { if (v > 0.004) lignes.push({ matricule: mat, code, valeur: valeurSilae(v), date_debut: dd, date_fin: df }); };
    ajouter("EV-A01", repas);
    ajouter("HS-HS10", hs10); ajouter("HS-HS20", hs20); ajouter("HS-HS25", hs25); ajouter("HS-HS50", hs50);
    ajouter("Heures manquantes au contrat", manquantes);
    ajouter("Nombre total de jours travailles", jours);
    ajouter(p.contrat.type === "extra" ? "Heures travaillees (extra)" : "Heures travaillees", heures);
    for (const a of absences) if (a.code) lignes.push({ matricule: mat, code: a.code, valeur: valeurSilae(a.valeur), date_debut: fr(a.du), date_fin: fr(a.au) });
  }
  return { employe_id: p.employe.id, nom: p.employe.nom, matricule, heures, jours, repas, repasEstimes, autresRepas, planifiees, repasNature, nuit, nuitDetail, dimanches, feries, du: duReel, au: auReel, enRepos, creditRepos: creditRepos(enRepos), hs10: r2(hs10), hs20: r2(hs20), hs25: r2(hs25), hs50: r2(hs50), comp10: r2(comp10), comp25: r2(comp25), manquantes: r2(manquantes), absences, points, lignes };
}

/** Le fichier tel que Combo le produit : en-tête, une ligne par variable, saut de ligne final. */
export function fichierSilae(variables: VariablesPaie[]): string {
  const lignes = variables.flatMap((v) => v.lignes).map((l) => `${l.matricule};${l.code};${l.valeur};${l.date_debut};${l.date_fin}`);
  return ["Matricule;Code;Valeur;Date debut;Date fin", ...lignes].join("\n") + "\n";
}
