/**
 * Ouvrir la fiche d'un produit en volet, par-dessus la page en cours (10/12/2026, demande de Paul) :
 * depuis une fiche technique, corriger un prix ne fait plus changer de page.
 * Une page qui sait l'afficher monte <VoletProduitHote /> ; ailleurs, l'appelant garde son lien vers la Base produits.
 */
type Ouvreur = (id: string) => void;
let hote: Ouvreur | null = null;
const ecouteurs = new Set<(id: string) => void>();

/** Ouvre le volet si la page en cours en a un ; sinon renvoie false (l'appelant navigue vers la Base produits) */
export function ouvrirVoletProduit(id: string): boolean {
  if (!hote) return false;
  hote(id);
  return true;
}
export function declarerHoteVoletProduit(f: Ouvreur): () => void {
  hote = f;
  return () => { if (hote === f) hote = null; };
}
/** Prévenu quand un produit vient d'être enregistré dans le volet (prix à relire) */
export function quandProduitEnregistre(f: (id: string) => void): () => void {
  ecouteurs.add(f);
  return () => { ecouteurs.delete(f); };
}
export function signalerProduitEnregistre(id: string) {
  ecouteurs.forEach((f) => f(id));
}
