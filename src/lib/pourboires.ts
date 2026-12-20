/**
 * Répartition des pourboires de l'équipe, Bello Mio (règles de Paul, fichier « Répartition des
 * pourboires » et réponses du 26/10/2026) :
 * - le pot du mois = pourboires carte (ticket Z du TPE, Conecs compris) + pourboires espèces (cagnotte
 *   vidée et comptée le vendredi soir à la clôture), du 1er au dernier jour du mois ;
 * - part = pot ÷ Σ jours de présence de l'équipe × jours de présence de la personne ;
 * - un jour travaillé compte 1, comme le « jours travaillés » de Combo, même avec un seul service (01/12/2026, Paul :
 *   le lundi n'a qu'un service, le compter 0,5 créait un écart avec Combo) ;
 * - congés payés, maladie, absence injustifiée : 0. Si la personne a quand même pointé ce jour-là (congé pris du
 *   soir au lendemain matin), le jour compte selon ce qu'elle a pointé : 1 pour deux services ou 7 h et plus, ou
 *   pour un lundi ; 0,5 pour un seul service. Les deux demi-journées autour d'un congé font ainsi un jour.
 *   Formation, visite médicale, RTT, récupération, férié travaillé : présence ;
 * - les ajustements par personne et par mois (acompte à déduire, report du mois précédent, « ne pas
 *   compter ») s'ajoutent à la part.
 * Logique pure : les présences viennent du planning de l'appli (lib/planning/presences), les absences et les ajustements de la base.
 */

/** pointe : la personne a pointé son arrivée sur ce service, ou un responsable l'a validé */
export type Service = { employeId: string; date: string; minutes: number; pointe?: boolean };
export type Absence = { employeId: string; debut: string; fin: string; type: string };
export type Ajustement = { employeId: string; montant: number; motif: string };

/** Types d'absence qui ne retirent pas la présence (le planning fait foi) */
export const ABSENCES_COMPTEES = new Set(["formation", "visite_medicale", "rtt", "recuperation", "recup", "ferie"]);

const r2 = (n: number) => Math.round(n * 100) / 100;

/** Valeur d'une journée entamée par une absence : 1 pour deux services ou un service de 7 h et plus, sinon 0,5 */
export function valeurJour(services: number, minutes: number): number {
  if (services <= 0) return 0;
  return services >= 2 || minutes >= 7 * 60 ? 1 : 0.5;
}

export type PresenceEmploye = { jours: number; detail: Record<string, number> };

/** Jours comptés par personne, d'après les services du planning et les absences validées */
export function compterPresences(services: Service[], absences: Absence[] = []): Map<string, PresenceEmploye> {
  const parJour = new Map<string, Map<string, { n: number; minutes: number; nPointes: number; minutesPointees: number }>>();
  for (const s of services) {
    const e = parJour.get(s.employeId) ?? new Map();
    const j = e.get(s.date) ?? { n: 0, minutes: 0, nPointes: 0, minutesPointees: 0 };
    const m = Math.max(0, s.minutes);
    j.n++; j.minutes += m;
    if (s.pointe) { j.nPointes++; j.minutesPointees += m; }
    e.set(s.date, j); parJour.set(s.employeId, e);
  }
  const absent = (employeId: string, date: string) =>
    absences.some((a) => a.employeId === employeId && !ABSENCES_COMPTEES.has(a.type.toLowerCase()) && a.debut <= date && date <= a.fin);
  const out = new Map<string, PresenceEmploye>();
  for (const [employeId, jours] of parJour) {
    const detail: Record<string, number> = {};
    let total = 0;
    for (const [date, j] of [...jours.entries()].sort(([a], [b]) => a.localeCompare(b))) {
      // Sous une absence, seuls les services pointés comptent : le pointage prouve la présence
      const lundi = new Date(`${date}T12:00:00Z`).getUTCDay() === 1;
      const v = !absent(employeId, date) ? (j.n > 0 ? 1 : 0)
        : j.nPointes > 0 && lundi ? 1 : valeurJour(j.nPointes, j.minutesPointees);
      detail[date] = v; total += v;
    }
    out.set(employeId, { jours: total, detail });
  }
  return out;
}

export type Part = { employeId: string; jours: number; part: number; ajustements: Ajustement[]; net: number };
export type Repartition = { pot: number; totalJours: number; valeurJour: number; parts: Part[] };

/** Le pot réparti au prorata des jours comptés, puis les ajustements */
export function repartir(pot: number, presences: Map<string, PresenceEmploye>, ajustements: Ajustement[] = []): Repartition {
  const totalJours = [...presences.values()].reduce((t, p) => t + p.jours, 0);
  const valeur = totalJours > 0 ? pot / totalJours : 0;
  const ids = new Set([...presences.keys(), ...ajustements.map((a) => a.employeId)]);
  const parts: Part[] = [...ids].map((employeId) => {
    const jours = presences.get(employeId)?.jours ?? 0;
    const part = r2(jours * valeur);
    const mes = ajustements.filter((a) => a.employeId === employeId);
    return { employeId, jours, part, ajustements: mes, net: r2(part + mes.reduce((t, a) => t + a.montant, 0)) };
  }).sort((a, b) => b.jours - a.jours || a.employeId.localeCompare(b.employeId));
  return { pot: r2(pot), totalJours, valeurJour: r2(valeur), parts };
}
