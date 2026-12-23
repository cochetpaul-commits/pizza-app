/**
 * Présences tirées du planning de l'appli (20/12/2026). Depuis que Combo n'est plus lu au quotidien,
 * l'accueil, les pourboires, le CA par personne et la masse salariale partent des services de la table
 * `shifts` (publiés ou validés, jamais les brouillons). Logique pure, sans accès à la base.
 */
import { heuresComptees, heuresNettes, lundiDe, ajouterJours, type ShiftPlan } from "./semaine";

export type ShiftPresence = Pick<ShiftPlan, "id" | "employe_id" | "poste_id" | "date" | "heure_debut" | "heure_fin" | "pause_minutes" | "statut" | "heures_reelles_debut" | "heures_reelles_fin" | "pause_reelle_minutes" | "repas">;
export type PersonnePresence = { id: string; prenom: string; nom: string; equipe: string | null; heuresContrat: number };

const r2 = (n: number) => Math.round(n * 100) / 100;
const hhmm = (h: string) => h.slice(0, 5);
const capitalise = (s: string) => s.trim().toLowerCase().replace(/(^|[\s-])([a-zà-ÿ])/g, (m) => m.toUpperCase());
/** Un brouillon n'est pas une présence : seuls les services publiés ou validés comptent. */
export const estPublie = (s: { statut: string }) => s.statut === "publié" || s.statut === "validé";
const commeShift = (s: ShiftPresence) => s as unknown as ShiftPlan;

/** Équipe du jour de l'accueil : une ligne par service, triée par heure de début. */
export type ShiftJour = { employe: string; debut: string; fin: string; poste: string };
export function equipeDuJour(shifts: ShiftPresence[], date: string, personnes: Map<string, PersonnePresence>, etiquettes: Map<string, string>): ShiftJour[] {
  return shifts.filter((s) => s.date === date && estPublie(s))
    .sort((a, b) => a.heure_debut.localeCompare(b.heure_debut) || a.employe_id.localeCompare(b.employe_id))
    .map((s) => {
      const p = personnes.get(s.employe_id);
      return {
        employe: p ? `${capitalise(p.prenom)} ${p.nom.toUpperCase()}`.trim() : "?",
        debut: hhmm(s.heure_debut), fin: hhmm(s.heure_fin),
        poste: (s.poste_id && etiquettes.get(s.poste_id)) || p?.equipe || "",
      };
    });
}

/** Heures planifiées par jour et par équipe (page CA / personne). */
export type HeuresJour = { date: string; heures: number; shifts: number; par_equipe: Record<string, number>; personnes: number };
export function heuresParJour(shifts: ShiftPresence[], personnes: Map<string, PersonnePresence>): HeuresJour[] {
  const parJour = new Map<string, HeuresJour & { ids: Set<string> }>();
  for (const s of shifts) {
    if (!estPublie(s)) continue;
    const h = heuresNettes(s);
    const equipe = personnes.get(s.employe_id)?.equipe?.trim() || "Autre";
    let j = parJour.get(s.date);
    if (!j) { j = { date: s.date, heures: 0, shifts: 0, par_equipe: {}, personnes: 0, ids: new Set() }; parJour.set(s.date, j); }
    j.heures += h; j.shifts += 1; j.par_equipe[equipe] = (j.par_equipe[equipe] ?? 0) + h; j.ids.add(s.employe_id);
  }
  return [...parJour.values()].sort((a, b) => a.date.localeCompare(b.date))
    .map((j) => ({ date: j.date, heures: r2(j.heures), shifts: j.shifts, par_equipe: Object.fromEntries(Object.entries(j.par_equipe).map(([k, v]) => [k, r2(v)])), personnes: j.ids.size }));
}

/**
 * Services pour la répartition des pourboires. « pointe » prouve la présence sous une absence :
 * la personne a pointé son arrivée, ou un responsable a validé le service.
 */
export function servicesPourboires(shifts: ShiftPresence[], pointes: Set<string> = new Set()): { employeId: string; date: string; minutes: number; pointe: boolean }[] {
  return shifts.filter(estPublie).map((s) => ({
    employeId: s.employe_id, date: s.date, minutes: Math.round(heuresNettes(s) * 60),
    pointe: s.statut === "validé" || pointes.has(s.id),
  }));
}

/** Une ligne par personne et par semaine, au format des anciennes présences Combo (masse salariale). */
export type PresenceSemaine = {
  periode_debut: string; periode_fin: string; combo_nom: string; equipe: string | null; employe_id: string | null; matched: boolean;
  heures_planifiees: number; heures_travaillees: number; heures_contrat: number; nb_repas: number; nb_jours_travailles: number; ecart_total: number;
};
/**
 * Heures planifiées : tous les services de la semaine. Heures travaillées, repas et jours : jusqu'à `aJour`
 * (la veille), au réel validé quand il existe. Un service réel de 5 h et plus sans repas saisi compte un repas.
 */
export function presencesParSemaine(shifts: ShiftPresence[], personnes: Map<string, PersonnePresence>, aJour: string): PresenceSemaine[] {
  const lignes = new Map<string, PresenceSemaine & { jours: Set<string> }>();
  for (const s of shifts) {
    if (!estPublie(s)) continue;
    const lundi = lundiDe(s.date);
    const cle = `${lundi}|${s.employe_id}`;
    const p = personnes.get(s.employe_id);
    let l = lignes.get(cle);
    if (!l) {
      l = {
        periode_debut: lundi, periode_fin: ajouterJours(lundi, 6), combo_nom: p ? `${p.prenom} ${p.nom}`.trim() : "?", equipe: p?.equipe ?? null,
        employe_id: s.employe_id, matched: !!p, heures_planifiees: 0, heures_travaillees: 0, heures_contrat: p?.heuresContrat ?? 0,
        nb_repas: 0, nb_jours_travailles: 0, ecart_total: 0, jours: new Set(),
      };
      lignes.set(cle, l);
    }
    const planifie = heuresNettes(s);
    l.heures_planifiees += planifie;
    if (s.date <= aJour) {
      const reel = heuresComptees(commeShift(s));
      l.heures_travaillees += reel; l.jours.add(s.date);
      const repas = Array.isArray(s.repas) ? s.repas.length : 0;
      l.nb_repas += repas > 0 ? repas : reel >= 5 ? 1 : 0;
    }
  }
  return [...lignes.values()].sort((a, b) => a.periode_debut.localeCompare(b.periode_debut) || a.combo_nom.localeCompare(b.combo_nom, "fr"))
    .map(({ jours, ...l }) => ({
      ...l, heures_planifiees: r2(l.heures_planifiees), heures_travaillees: r2(l.heures_travaillees),
      nb_jours_travailles: jours.size, ecart_total: r2(l.heures_travaillees - l.heures_planifiees),
    }));
}

/** Les lundis des semaines dont le dimanche tombe dans la période (une semaine appartient au mois de son dimanche). */
export function semainesDe(from: string, to: string): string[] {
  const out: string[] = [];
  for (let lundi = lundiDe(from); lundi <= to; lundi = ajouterJours(lundi, 7)) {
    const dimanche = ajouterJours(lundi, 6);
    if (dimanche >= from && dimanche <= to) out.push(lundi);
  }
  return out;
}
