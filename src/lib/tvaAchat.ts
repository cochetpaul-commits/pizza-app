/**
 * TVA à l'achat d'un produit (05/12/2026, demande de Paul) : on achète à 5,5 %, on transforme, on revend à 5,5, 10
 * ou 20 % selon le mode de vente. Le taux d'achat est gardé sur la fiche (ingredients.tva_achat) pour pouvoir
 * comparer la TVA payée et la TVA collectée par catégorie.
 *
 * Source : le taux lu sur la dernière facture ; à défaut, la catégorie de la fiche ; ou une saisie à la main
 * (tva_achat_source = « manuel »), que l'import ne remplace jamais.
 */
export const TAUX_TVA_ACHAT = [5.5, 10, 20, 2.1] as const;

/**
 * Taux lu sur une ligne de facture → taux français, ou null s'il n'est pas fiable. Certaines factures portent un
 * code au lieu du taux (Mael : 2 = 5,5 %, 5 = 20 %), et les fournisseurs étrangers leur TVA locale (21, 22) ou 0
 * (livraison intracommunautaire) : ceux-là ne disent pas le taux français, on ne les prend pas.
 */
export function normaliserTvaAchat(taux: number | string | null | undefined, fournisseur?: string | null): number | null {
  if (taux == null || taux === "") return null;
  const n = Number(String(taux).replace(",", "."));
  if (!Number.isFinite(n)) return null;
  if ((TAUX_TVA_ACHAT as readonly number[]).includes(n)) return n;
  const f = String(fournisseur ?? "").trim().toLowerCase();
  if (f === "mael") return n === 2 ? 5.5 : n === 5 ? 20 : null;
  if (f === "bar spirits" && n === 5) return 5.5;
  return null;
}

/** Taux probable d'après la catégorie de la fiche, quand aucune facture ne le donne */
export function tvaAchatParCategorie(categorie: string | null | undefined): number | null {
  const c = String(categorie ?? "");
  if (["vins", "spiritueux", "liqueurs", "biere", "emballage"].includes(c)) return 20;
  if (["cremerie_fromage", "charcuterie_viande", "legumes_herbes", "fruit", "epicerie_salee", "epicerie_sucree", "sauce", "antipasti", "maree", "surgele", "soft", "sirops", "cafeteria"].includes(c)) return 5.5;
  return null;
}
