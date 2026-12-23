import { describe, expect, it } from "vitest";
import { calculerAllergenes, indexerSorties, lireAllergenesProduit, type ContexteAllergenes } from "@/lib/fiche/allergenesFiche";

const p = (id: string, name: string, allergens: unknown) => [id, { id, name, allergens }] as const;
/** Le cas réel du 24/12 : Arancini → crème parmesan truffe → « crème parmesan », produite par deux fiches dont une vide */
const ctx: ContexteAllergenes = {
  lignesParFiche: new Map([
    ["arancini", ["prepArancini", "cremeTruffe"]],
    ["fPrep", ["riz", "vin"]],
    ["fCremeTruffe", ["truffe", "cremeParm"]],
    ["fCremeParm", ["creme", "parmesan"]],
    ["fCremeParmVide", []],
    ["fVide", []],
  ]),
  fichesParSortie: indexerSorties([
    { id: "fPrep", output_ingredient_id: "prepArancini" }, { id: "fCremeTruffe", output_ingredient_id: "cremeTruffe" },
    { id: "fCremeParm", output_ingredient_id: "cremeParm" }, { id: "fCremeParmVide", output_ingredient_id: "cremeParm" },
    { id: "fVide", output_ingredient_id: "prepVide" }, { id: "inactive", output_ingredient_id: "riz", is_active: false },
  ]),
  produits: new Map([
    p("prepArancini", "ARANCINI PREP", null), p("cremeTruffe", "CREME PARMESAN TRUFFE", null), p("cremeParm", "CRÈME PARMESAN", null), p("prepVide", "SAUCE VIDE", null),
    p("riz", "RIZ ARBORIO 1 KG", "[]"), p("vin", "VIN BLANC DE CUISINE", '["Sulfites"]'), p("truffe", "BRISURE DE TRUFFE", null),
    p("creme", "CREME LEGERE 18% 1 L", '["Lait"]'), p("parmesan", "PARMESAN REGGIANO", ["Lait"]), p("beurre", "BEURRE DOUX", null), p("sel", "SEL FIN", "[]"),
  ]),
};

describe("allergènes d'une fiche", () => {
  it("suit toutes les fiches qui produisent un ingrédient, pas seulement la dernière (vide)", () => {
    const r = calculerAllergenes(ctx.lignesParFiche.get("arancini")!, ctx);
    expect(r.declares).toEqual(["Lait", "Sulfites"]);
  });
  it("un produit non renseigné rend la fiche incomplète et il est nommé", () => {
    const r = calculerAllergenes(ctx.lignesParFiche.get("arancini")!, ctx);
    expect(r.complet).toBe(false);
    expect(r.sansInfo).toEqual(["BRISURE DE TRUFFE"]);
  });
  it("une liste vide enregistrée vaut « vérifié, aucun »", () => {
    expect(lireAllergenesProduit("[]")).toEqual([]);
    expect(lireAllergenesProduit(null)).toBeNull();
    expect(lireAllergenesProduit("")).toBeNull();
    const r = calculerAllergenes(["riz", "sel"], ctx);
    expect(r).toMatchObject({ declares: [], sansInfo: [], complet: true });
  });
  it("devine d'après le nom ce qui n'est pas déclaré, et la fiche reste incomplète", () => {
    const r = calculerAllergenes(["beurre", "sel"], ctx);
    expect(r.aVerifier).toEqual(["Lait"]);
    expect(r.complet).toBe(false);
  });
  it("une préparation sans ligne, une fiche sans ligne ou un produit inconnu : incomplet", () => {
    expect(calculerAllergenes(["prepVide", "sel"], ctx)).toMatchObject({ preparationsVides: ["SAUCE VIDE"], complet: false });
    expect(calculerAllergenes([], ctx).complet).toBe(false);
    expect(calculerAllergenes(["inconnu"], ctx).complet).toBe(false);
  });
  it("pizza : le gluten de la pâte s'ajoute d'office", () => {
    expect(calculerAllergenes(["sel"], ctx, { pizza: true }).declares).toEqual(["Gluten"]);
  });
  it("une fiche désactivée n'est pas suivie", () => {
    expect(ctx.fichesParSortie.has("riz")).toBe(false);
  });
});
