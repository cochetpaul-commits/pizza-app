import { CAT_COLORS, type Category } from "@/types/ingredients";

/**
 * Rayons de l'épicerie et de la cave de Piccola Mia (07/12/2026, liste arrêtée avec Paul et Pierre). Les mêmes
 * rayons sont à créer dans la caisse Kezia, pour que les achats (commandes Sum et autres fournisseurs d'épicerie)
 * et les ventes se lisent rayon par rayon. Le rayon est gardé sur la fiche (ingredients.rayon_epicerie) et se
 * corrige à la main ; à la création d'une fiche par une facture, il est deviné d'après la catégorie et le nom.
 */
export type RayonEpicerie = { code: string; libelle: string; ordre: number; couleur: Category };

export const RAYONS_EPICERIE: RayonEpicerie[] = [
  { code: "pates_riz", libelle: "Pâtes, riz et céréales", ordre: 1, couleur: "epicerie_salee" },
  { code: "tomates", libelle: "Tomates et conserves", ordre: 2, couleur: "legumes_herbes" },
  { code: "sauces", libelle: "Sauces, pestos et crèmes à tartiner", ordre: 3, couleur: "sauce" },
  { code: "antipasti", libelle: "Antipasti et conserves de légumes", ordre: 4, couleur: "antipasti" },
  { code: "huiles", libelle: "Huiles, vinaigres et condiments", ordre: 5, couleur: "epicerie_salee" },
  { code: "aperitif", libelle: "Apéritif (chips, taralli, fruits secs)", ordre: 6, couleur: "epicerie_salee" },
  { code: "fromages", libelle: "Fromages", ordre: 7, couleur: "cremerie_fromage" },
  { code: "charcuterie", libelle: "Charcuterie", ordre: 8, couleur: "charcuterie_viande" },
  { code: "biscuits", libelle: "Biscuits, panettones et confiserie", ordre: 9, couleur: "epicerie_sucree" },
  { code: "douceurs", libelle: "Chocolat, confitures et douceurs", ordre: 10, couleur: "epicerie_sucree" },
  { code: "cave_vins", libelle: "Cave : vins", ordre: 11, couleur: "vins" },
  { code: "cave_spiritueux", libelle: "Cave : spiritueux", ordre: 12, couleur: "spiritueux" },
  { code: "cave_sans_alcool", libelle: "Cave : boissons sans alcool", ordre: 13, couleur: "soft" },
];
const PAR_CODE = new Map(RAYONS_EPICERIE.map((r) => [r.code, r]));
export const RAYON_EPICERIE_AUTRES: RayonEpicerie = { code: "autres", libelle: "Épicerie : sans rayon", ordre: 99, couleur: "autre" };

export const rayonEpicerie = (code: string | null | undefined): RayonEpicerie => PAR_CODE.get(code ?? "") ?? RAYON_EPICERIE_AUTRES;
export const couleurRayonEpicerie = (r: RayonEpicerie) => CAT_COLORS[r.couleur] ?? CAT_COLORS.autre;
/** Clé de groupe d'une liste rangée par rayon d'épicerie (« epi:pates_riz ») et lecture de cette clé */
export const cleRayonEpicerie = (r: RayonEpicerie) => `epi:${r.code}`;
export const rayonEpicerieDeCle = (k: string | null | undefined): RayonEpicerie | null => (k?.startsWith("epi:") ? rayonEpicerie(k.slice(4)) : null);

/** Rayon probable d'une nouvelle fiche d'épicerie, d'après sa catégorie, sa sous-catégorie et son nom */
export function devinerRayonEpicerie(p: { category?: string | null; sub_category?: string | null; name?: string | null }): string | null {
  const c = String(p.category ?? ""), sc = String(p.sub_category ?? ""), n = String(p.name ?? "");
  if (c === "vins" || c === "biere") return "cave_vins";
  if (c === "spiritueux" || c === "liqueurs") return "cave_spiritueux";
  if (c === "soft" || c === "sirops" || c === "cafeteria") return "cave_sans_alcool";
  if (sc === "Pâtes, riz & céréales" || sc === "Farines & levures" || /\b(pasta|risotto|conchiglioni|fettuccine|spaghett\w*|penne|farine)\b/i.test(n)) return "pates_riz";
  if (sc === "Tomates & conserves" || /\b(pomodor\w*|passata|polpa)\b/i.test(n)) return "tomates";
  if (c === "antipasti") return "antipasti";
  if (c === "sauce") return "sauces";
  if (sc === "Huiles & vinaigres" || sc === "Condiments & épices") return "huiles";
  if (c === "cremerie_fromage") return "fromages";
  if (c === "charcuterie_viande") return "charcuterie";
  if (sc === "Biscuits & pâtisserie" || sc === "Brioche" || /\b(panettone|colomba|coffret|biscuits?|amaretti)\b/i.test(n)) return "biscuits";
  if (c === "epicerie_salee") return "aperitif";
  if (c === "epicerie_sucree" || c === "fruit") return "douceurs";
  return null;
}
