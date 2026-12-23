/**
 * Échéances RH (23/12/2026) : fin de période d'essai, fin de CDD, visite médicale. Une échéance apparaît
 * quand elle tombe dans les `horizon` jours à venir, ou qu'elle est dépassée (visite médicale seulement :
 * une fin d'essai ou de contrat passée n'appelle plus de décision).
 */
export type EmployeEcheance = { id: string; prenom: string; nom: string; actif?: boolean | null; prochaine_visite_medicale?: string | null };
export type ContratEcheance = { employe_id: string; type: string; date_debut: string | null; date_fin: string | null; date_fin_essai?: string | null; actif: boolean };
export type TypeEcheance = "essai" | "fin_contrat" | "visite";
export type Echeance = { employe_id: string; nom: string; type: TypeEcheance; date: string; jours: number; estimee: boolean; libelle: string; detail: string; urgence: "depassee" | "proche" | "a_venir" };

const jour = (d: string) => Date.parse(`${d.slice(0, 10)}T12:00:00Z`);
const ecart = (de: string, a: string) => Math.round((jour(a) - jour(de)) / 86400000);
const fr = (d: string) => `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}`;

/** Ajoute des mois sans déborder sur le mois suivant (31 janvier + 1 mois = 28 février), puis recule d'un jour : dernier jour de l'essai */
export function finEssaiEstimee(debut: string, mois = 2): string {
  const [a, m, j] = debut.slice(0, 10).split("-").map(Number);
  const cible = new Date(Date.UTC(a, m - 1 + mois, 1));
  const dernier = new Date(Date.UTC(cible.getUTCFullYear(), cible.getUTCMonth() + 1, 0)).getUTCDate();
  const d = new Date(Date.UTC(cible.getUTCFullYear(), cible.getUTCMonth(), Math.min(j, dernier)));
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

const dans = (n: number) => (n === 0 ? "aujourd'hui" : n === 1 ? "demain" : n > 1 ? `dans ${n} jours` : n === -1 ? "depuis hier" : `depuis ${-n} jours`);

export function echeances(employes: EmployeEcheance[], contrats: ContratEcheance[], aujourdhui: string, horizon = 30): Echeance[] {
  const out: Echeance[] = [];
  const poser = (e: EmployeEcheance, type: TypeEcheance, date: string, estimee: boolean, titre: string, passeAccepte: boolean) => {
    const n = ecart(aujourdhui, date);
    if (n > horizon || (n < 0 && !passeAccepte)) return;
    out.push({ employe_id: e.id, nom: `${e.prenom} ${e.nom}`.trim(), type, date, jours: n, estimee, libelle: titre, detail: `${titre} le ${fr(date)}, ${dans(n)}${estimee ? " (date estimée : 2 mois après le début, à préciser sur le contrat)" : ""}.`, urgence: n < 0 ? "depassee" : n <= 7 ? "proche" : "a_venir" });
  };
  for (const e of employes) {
    if (e.actif === false) continue;
    const actifs = contrats.filter((c) => c.employe_id === e.id && c.actif).sort((a, b) => (b.date_debut ?? "").localeCompare(a.date_debut ?? ""));
    const c = actifs[0];
    if (c) {
      if (c.date_fin_essai) poser(e, "essai", c.date_fin_essai, false, "Fin de période d'essai", false);
      else if (c.type === "CDI" && c.date_debut) poser(e, "essai", finEssaiEstimee(c.date_debut), true, "Fin de période d'essai", false);
      if (c.date_fin && c.type !== "CDI") poser(e, "fin_contrat", c.date_fin, false, c.type === "CDD" ? "Fin de CDD" : "Fin de contrat", false);
    }
    if (e.prochaine_visite_medicale) poser(e, "visite", e.prochaine_visite_medicale, false, "Visite médicale", true);
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.nom.localeCompare(b.nom, "fr"));
}
