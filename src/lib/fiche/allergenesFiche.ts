import { ALLERGENS } from "@/lib/allergens";
import { detectAllergensFromName } from "@/lib/invoices/allergenDetector";

/**
 * Allergènes d'une fiche (24/12/2026) : une seule règle, pour la Carte de la salle et pour le formulaire.
 *
 * - On descend dans toutes les sous-préparations. Si plusieurs fiches produisent le même ingrédient,
 *   on les suit TOUTES (avant : la dernière seulement, parfois une fiche vide).
 * - Un produit acheté dont les allergènes ne sont pas renseignés (vide en base) n'est PAS « sans allergène » :
 *   la fiche est alors incomplète. Seule une liste enregistrée, même vide (« [] »), vaut « vérifié ».
 * - Une préparation sans aucune ligne rend aussi la fiche incomplète.
 * On n'affiche donc jamais « aucun allergène » tant que `complet` est faux.
 */
export type ProduitAllergenes = { id: string; name: string; allergens: unknown };
export type ContexteAllergenes = {
  /** Lignes de chaque fiche : identifiants d'ingrédient */
  lignesParFiche: ReadonlyMap<string, readonly (string | null)[]>;
  /** Fiches qui produisent un ingrédient (une préparation maison utilisée comme ingrédient) */
  fichesParSortie: ReadonlyMap<string, readonly string[]>;
  produits: ReadonlyMap<string, ProduitAllergenes>;
};
export type AllergenesFiche = {
  /** Déclarés sur les produits, sous-préparations comprises */
  declares: string[];
  /** Devinés d'après le nom d'un produit mais pas déclarés */
  aVerifier: string[];
  /** Produits achetés dont les allergènes ne sont pas renseignés */
  sansInfo: string[];
  /** Préparations utilisées qui n'ont aucune ligne */
  preparationsVides: string[];
  complet: boolean;
};

/** null : non renseigné. Une liste, même vide : renseigné. */
export function lireAllergenesProduit(brut: unknown): string[] | null {
  let v: unknown = brut;
  if (typeof v === "string") { if (!v.trim()) return null; try { v = JSON.parse(v); } catch { return null; } }
  return Array.isArray(v) ? v.filter((a): a is string => typeof a === "string") : null;
}

/** « noix de muscade » et « noix de coco » ne sont pas des fruits à coque au sens des 14 allergènes */
export const allergenesDevines = (nom: string): string[] =>
  detectAllergensFromName(nom).filter((a) => !(a === "Fruits à coque" && /noix de (muscade|coco)/i.test(nom) && !/(amande|noisette|pistache|cajou|p[ée]can|pignon)/i.test(nom)));

const ordre = (s: Set<string>) => [...(ALLERGENS as readonly string[]).filter((a) => s.has(a)), ...[...s].filter((a) => !(ALLERGENS as readonly string[]).includes(a)).sort()];

export function calculerAllergenes(ingredientIds: readonly (string | null)[], ctx: ContexteAllergenes, options: { pizza?: boolean } = {}): AllergenesFiche {
  const declares = new Set<string>(), devines = new Set<string>(), sansInfo = new Set<string>(), vides = new Set<string>();
  const vus = new Set<string>();
  let lignes = 0, inconnus = 0;
  const visiter = (ids: readonly (string | null)[]) => {
    for (const id of ids) {
      if (!id) continue;
      lignes++;
      if (vus.has(id)) continue;
      vus.add(id);
      const produit = ctx.produits.get(id);
      const sous = ctx.fichesParSortie.get(id) ?? [];
      // Ce qui est déclaré sur le produit lui-même compte toujours, préparation ou non
      const lus = produit ? lireAllergenesProduit(produit.allergens) : null;
      for (const a of lus ?? []) declares.add(a);
      if (sous.length > 0) {
        let avecLignes = false;
        for (const f of sous) { const l = ctx.lignesParFiche.get(f) ?? []; if (l.some(Boolean)) { avecLignes = true; visiter(l); } }
        if (!avecLignes) vides.add(produit?.name?.trim() || "Préparation sans nom");
        continue;
      }
      if (!produit) { inconnus++; continue; }
      // Une liste vide enregistrée à la main vaut « vérifié, aucun » : on ne devine plus rien d'après le nom
      if (!(lus && lus.length === 0)) for (const a of allergenesDevines(produit.name)) devines.add(a);
      if (lus === null) sansInfo.add(produit.name.trim());
    }
  };
  visiter(ingredientIds);
  if (options.pizza) declares.add("Gluten"); // la pâte n'est pas une ligne de la fiche d'une pizza
  for (const a of declares) devines.delete(a);
  const tri = (s: Set<string>) => [...s].sort((a, b) => a.localeCompare(b, "fr"));
  return {
    declares: ordre(declares), aVerifier: ordre(devines), sansInfo: tri(sansInfo), preparationsVides: tri(vides),
    complet: lignes > 0 && inconnus === 0 && sansInfo.size === 0 && vides.size === 0 && devines.size === 0,
  };
}

/** Index des fiches par ingrédient produit : toutes les fiches, pas seulement la dernière */
export function indexerSorties(fiches: readonly { id: string; output_ingredient_id?: string | null; is_active?: boolean | null }[]): Map<string, string[]> {
  const m = new Map<string, string[]>();
  for (const f of fiches) {
    if (!f.output_ingredient_id || f.is_active === false) continue;
    const l = m.get(f.output_ingredient_id); if (l) l.push(f.id); else m.set(f.output_ingredient_id, [f.id]);
  }
  return m;
}

export const MENTION_A_VERIFIER = "Allergènes à vérifier avec la cuisine";
