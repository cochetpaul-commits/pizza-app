import { seChevauchent } from "@/lib/planning/semaine";

/**
 * Échange de services entre salariés (22/12/2026). Un salarié propose un de ses services publiés à un collègue :
 * il le cède, ou l'échange contre un service de ce collègue. Le collègue accepte, puis un responsable valide.
 * Les services ne changent de personne qu'à la validation.
 */
export type StatutEchange = "propose" | "accepte" | "valide" | "refuse" | "annule";
export type ShiftEchange = { id: string; employe_id: string; etablissement_id: string; date: string; heure_debut: string; heure_fin: string; statut: string };
export type AbsenceEchange = { employe_id: string; date_debut: string; date_fin: string; statut: string };

const hm = (t: string) => t.slice(0, 5);
const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const JOURS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
/** « jeudi 24 décembre, 18:00 – 23:00 » */
export function phraseService(s: { date: string; heure_debut: string; heure_fin: string }): string {
  const j = new Date(`${s.date}T12:00:00Z`).getUTCDay();
  return `${JOURS[j]} ${Number(s.date.slice(8, 10))} ${MOIS[Number(s.date.slice(5, 7)) - 1]}, ${hm(s.heure_debut)} – ${hm(s.heure_fin)}`;
}

/** Un service peut-il encore changer de personne ? Publié, pas encore validé, pas passé, pas pointé. */
export function refusService(s: ShiftEchange | null | undefined, aujourdhui: string, pointe: boolean): string | null {
  if (!s) return "Ce service n'existe plus.";
  if (s.statut === "brouillon") return "Ce service n'est pas encore publié.";
  if (s.statut !== "publié") return "Ce service est déjà validé.";
  if (s.date < aujourdhui) return "Ce service est déjà passé.";
  if (pointe) return "Ce service a déjà été pointé.";
  return null;
}

/** La proposition est-elle recevable ? `mesIds` : les fiches du demandeur. */
export function refusProposition(p: { shift: ShiftEchange | null; retour: ShiftEchange | null; avecRetour: boolean; mesIds: string[]; cibleId: string; cibleActive: boolean; cibleEtabs: string[]; aujourdhui: string; pointes: Set<string>; enCours: Set<string> }): string | null {
  const non = refusService(p.shift, p.aujourdhui, !!p.shift && p.pointes.has(p.shift.id));
  if (non) return non;
  const s = p.shift as ShiftEchange;
  if (!p.mesIds.includes(s.employe_id)) return "Ce service n'est pas le tien.";
  if (p.mesIds.includes(p.cibleId)) return "Choisis un collègue.";
  if (!p.cibleActive || !p.cibleEtabs.includes(s.etablissement_id)) return "Ce collègue ne travaille pas dans cet établissement.";
  if (p.enCours.has(s.id)) return "Une demande est déjà en cours pour ce service.";
  if (p.avecRetour) {
    const nonRetour = refusService(p.retour, p.aujourdhui, !!p.retour && p.pointes.has(p.retour.id));
    if (nonRetour) return `Service demandé en échange : ${nonRetour.charAt(0).toLowerCase()}${nonRetour.slice(1)}`;
    const r = p.retour as ShiftEchange;
    if (r.employe_id !== p.cibleId) return "Le service demandé en échange n'est pas celui de ce collègue.";
    if (r.etablissement_id !== s.etablissement_id) return "Les deux services doivent être dans le même établissement.";
    if (p.enCours.has(r.id)) return "Une demande est déjà en cours pour le service demandé en échange.";
  }
  return null;
}

/**
 * Ce qui empêche une personne de prendre un service : une absence validée ce jour-là, ou un autre de ses services
 * qui le chevauche. `cedeId` : le service qu'elle donne en échange, qui ne compte donc pas.
 */
export function empechement(pris: ShiftEchange, employeId: string, sesShifts: ShiftEchange[], absences: AbsenceEchange[], cedeId?: string | null): string | null {
  if (absences.some((a) => a.employe_id === employeId && a.statut === "valide" && a.date_debut <= pris.date && a.date_fin >= pris.date)) return "absence validée ce jour-là";
  const autre = sesShifts.find((x) => x.employe_id === employeId && x.id !== pris.id && x.id !== cedeId && x.date === pris.date && seChevauchent(x, pris));
  return autre ? `déjà en service de ${hm(autre.heure_debut)} à ${hm(autre.heure_fin)}` : null;
}

export const LIBELLE_STATUT: Record<StatutEchange, string> = { propose: "En attente du collègue", accepte: "En attente du responsable", valide: "Validé", refuse: "Refusé", annule: "Annulé" };
