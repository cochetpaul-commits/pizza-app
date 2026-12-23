/**
 * Pourboires dans la paie (24/12/2026) : les parts du mois, reprises telles quelles de la répartition des pourboires,
 * pour l'écran Paie et la feuille « Pourboires » de l'export comptable. Logique pure.
 * Les pourboires se répartissent par mois entier : une autre période n'a pas de répartition.
 */
export type Cellule = string | number | null;
export type PartPourboires = { nom: string; prenom: string; matricule: string | null; jours: number; part: number; ajustements: { montant: number; motif: string }[]; net: number; exclu: boolean };
export type PotPourboires = { carte: number; especes: number; total: number };

const r2 = (n: number) => Math.round(n * 100) / 100;

/** « 2026-12 » si la période va du premier au dernier jour d'un même mois, sinon null. */
export function moisEntier(du: string, au: string): string | null {
  if (!/^\d{4}-\d{2}-01$/.test(du) || du.slice(0, 7) !== au.slice(0, 7)) return null;
  const dernier = new Date(Date.UTC(Number(du.slice(0, 4)), Number(du.slice(5, 7)), 0)).toISOString().slice(0, 10);
  return au === dernier ? du.slice(0, 7) : null;
}

export const totalAjustements = (p: PartPourboires) => r2(p.ajustements.reduce((t, a) => t + a.montant, 0));

/** Feuille « Pourboires » du classeur : une ligne par personne, puis le total et le rappel du pot. */
export function feuillePourboires(mois: string, pot: PotPourboires, parts: PartPourboires[]): Cellule[][] {
  const tri = [...parts].sort((a, b) => a.nom.localeCompare(b.nom, "fr") || a.prenom.localeCompare(b.prenom, "fr"));
  const lignes: Cellule[][] = [["Nom", "Prénom", "Matricule", "Jours comptés", "Part du pot (€)", "Ajustements (€)", "Motif des ajustements", "Net à verser (€)"]];
  for (const p of tri) {
    const aj = totalAjustements(p);
    lignes.push([p.nom.toUpperCase(), p.prenom, p.matricule, p.exclu ? 0 : p.jours, p.part, aj || null, p.exclu ? "Non compté ce mois" : p.ajustements.map((a) => a.motif).filter(Boolean).join(" ; ") || null, p.net]);
  }
  lignes.push([null, "TOTAL", null, r2(tri.reduce((t, p) => t + (p.exclu ? 0 : p.jours), 0)), r2(tri.reduce((t, p) => t + p.part, 0)), r2(tri.reduce((t, p) => t + totalAjustements(p), 0)) || null, null, r2(tri.reduce((t, p) => t + p.net, 0))]);
  lignes.push([]);
  lignes.push([`Pot de ${mois.slice(5, 7)}/${mois.slice(0, 4)}`, null, null, null, pot.total, null, `Carte ${pot.carte} € + espèces ${pot.especes} €`, null]);
  lignes.push(["Les pourboires ne sont pas soumis à cotisations : ligne de rémunération non chargée, à confirmer par le cabinet."]);
  return lignes;
}
