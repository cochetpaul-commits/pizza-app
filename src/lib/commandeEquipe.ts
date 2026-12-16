/**
 * Équipe d'un fournisseur (16/12/2026, Paul) : `suppliers.equipe` vaut « salle », « cuisine » ou « les_deux ».
 * Un équipier rattaché à la salle ou à la cuisine ne voit que les commandes des fournisseurs de son équipe
 * (pointer Cozigou ou Vinoflo sans faire défiler les commandes Mael). Managers et administrateurs voient
 * tout, comme un équipier sans équipe ou d'une autre équipe (Shop). C'est un tri d'affichage, pas un droit.
 */
export type EquipeFournisseur = "salle" | "cuisine" | "les_deux";

const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();

/** Équipes « salle » / « cuisine » de l'employé, d'après ses équipes de planning */
export function equipesCommande(equipes: readonly string[] | null | undefined): Set<"salle" | "cuisine"> {
  const out = new Set<"salle" | "cuisine">();
  for (const e of equipes ?? []) { const n = norm(e); if (n === "salle" || n === "cuisine") out.add(n); }
  return out;
}

export function voitFournisseur(role: string | null | undefined, equipes: readonly string[] | null | undefined, equipeFournisseur: string | null | undefined): boolean {
  if (role !== "equipier") return true;
  const miennes = equipesCommande(equipes);
  if (miennes.size === 0) return true;
  if (!equipeFournisseur || equipeFournisseur === "les_deux") return true;
  return miennes.has(equipeFournisseur as "salle" | "cuisine");
}
