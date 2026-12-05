import donnees from "./rayonsData.json";
import { CAT_COLORS, type Category } from "@/types/ingredients";

/**
 * Rayons du magasin Metro (05/12/2026, demande de Paul) : pour faire les courses dans l'ordre du magasin, la liste
 * Metro (commande et repas du personnel) se range par rayon Metro et non par catégorie de fiche. À part des rayons
 * de commande de l'appli, qui servent aux autres fournisseurs et à l'inventaire.
 *
 * Le rayon d'un produit vient du relevé des factures Metro fourni par Paul (rayonsData.json : 619 références, par
 * numéro d'article puis par désignation). Un produit absent du relevé prend le rayon qui correspond à sa catégorie.
 * L'ordre est celui d'un passage en magasin : le sec et le non alimentaire d'abord, le frais puis le surgelé à la fin.
 */
export type RayonMetro = { code: string; libelle: string; ordre: number; couleur: Category };

export const RAYONS_METRO: RayonMetro[] = [
  { code: "ustensiles", libelle: "Arts de la table, ustensiles", ordre: 1, couleur: "emballage" },
  { code: "materiel", libelle: "Matériel", ordre: 2, couleur: "emballage" },
  { code: "bureau", libelle: "Bureau, mobilier, divers", ordre: 3, couleur: "autre" },
  { code: "droguerie", libelle: "Droguerie", ordre: 4, couleur: "emballage" },
  { code: "entretien", libelle: "Brosserie, entretien", ordre: 5, couleur: "emballage" },
  { code: "epicerie_seche", libelle: "Épicerie sèche", ordre: 6, couleur: "epicerie_salee" },
  { code: "epicerie_sucree", libelle: "Épicerie sucrée", ordre: 7, couleur: "epicerie_sucree" },
  { code: "brasserie", libelle: "Brasserie (softs, bières)", ordre: 8, couleur: "soft" },
  { code: "cave", libelle: "Cave, champagnes", ordre: 9, couleur: "vins" },
  { code: "spiritueux", libelle: "Spiritueux", ordre: 10, couleur: "spiritueux" },
  { code: "fruits_legumes", libelle: "Fruits et légumes", ordre: 11, couleur: "legumes_herbes" },
  { code: "cremerie", libelle: "Beurre, œufs, crèmerie", ordre: 12, couleur: "cremerie_fromage" },
  { code: "fromage", libelle: "Fromage", ordre: 13, couleur: "cremerie_fromage" },
  { code: "charcuterie", libelle: "Charcuterie", ordre: 14, couleur: "charcuterie_viande" },
  { code: "traiteur", libelle: "Traiteur", ordre: 15, couleur: "antipasti" },
  { code: "boucherie", libelle: "Boucherie", ordre: 16, couleur: "charcuterie_viande" },
  { code: "maree", libelle: "Marée", ordre: 17, couleur: "maree" },
  { code: "surgeles", libelle: "Surgelés", ordre: 18, couleur: "surgele" },
  { code: "autres", libelle: "Autres (rayon inconnu)", ordre: 99, couleur: "autre" },
];
const PAR_CODE = new Map(RAYONS_METRO.map((r) => [r.code, r]));
const AUTRES = PAR_CODE.get("autres") as RayonMetro;

/** Rayon d'un produit absent du relevé, d'après la catégorie de sa fiche */
const PAR_CATEGORIE: Partial<Record<Category, string>> = {
  cremerie_fromage: "cremerie", charcuterie_viande: "boucherie", legumes_herbes: "fruits_legumes", fruit: "fruits_legumes",
  epicerie_salee: "epicerie_seche", sauce: "epicerie_seche", antipasti: "traiteur", epicerie_sucree: "epicerie_sucree",
  maree: "maree", surgele: "surgeles", emballage: "droguerie", soft: "brasserie", sirops: "brasserie", biere: "brasserie",
  cafeteria: "epicerie_sucree", vins: "cave", liqueurs: "spiritueux", spiritueux: "spiritueux",
};

const SKU = donnees.sku as Record<string, string>;
const NOM = donnees.nom as Record<string, string>;
const cle = (s: string | null | undefined) => String(s ?? "").toUpperCase().replace(/\s+/g, " ").trim();

export type ProduitMetro = { supplier_sku?: string | null; name?: string | null; import_name?: string | null; category?: string | null };

export function rayonMetro(p: ProduitMetro): RayonMetro {
  const code = SKU[String(p.supplier_sku ?? "").trim()] ?? NOM[cle(p.import_name)] ?? NOM[cle(p.name)] ?? PAR_CATEGORIE[p.category as Category];
  return (code && PAR_CODE.get(code)) || AUTRES;
}

/** Le produit est-il dans le relevé (rayon sûr), ou rangé d'après sa catégorie ? */
export const rayonMetroConnu = (p: ProduitMetro) => !!(SKU[String(p.supplier_sku ?? "").trim()] ?? NOM[cle(p.import_name)] ?? NOM[cle(p.name)]);

export const estFournisseurMetro = (nom: string | null | undefined) => /^metro\b/i.test(String(nom ?? "").trim());
export const couleurRayonMetro = (r: RayonMetro) => CAT_COLORS[r.couleur] ?? CAT_COLORS.autre;

/** Clé de groupe d'une liste rangée par rayon Metro (« metro:boucherie ») et lecture de cette clé */
export const cleRayonMetro = (r: RayonMetro) => `metro:${r.code}`;
export const rayonDeCle = (k: string | null | undefined): RayonMetro | null => (k?.startsWith("metro:") ? PAR_CODE.get(k.slice(6)) ?? AUTRES : null);
