import { describe, expect, it } from "vitest";
import { allergensIn, allergensOut } from "@/lib/ingredientsSheet";
import { lireAllergenesProduit } from "@/lib/fiche/allergenesFiche";

describe("Allergènes dans le classeur Excel de la Base produits", () => {
  it("une liste vide enregistrée (« vérifié, aucun ») survit à l'aller-retour", () => {
    expect(allergensOut("[]")).toBe("aucun");
    expect(allergensIn("aucun")).toBe("[]");
    expect(allergensIn("Aucun")).toBe("[]");
    expect(lireAllergenesProduit(allergensIn(allergensOut("[]")))).toEqual([]);
  });
  it("non renseigné reste non renseigné", () => {
    expect(allergensOut(null)).toBe("");
    expect(allergensIn("")).toBeNull();
    expect(lireAllergenesProduit(allergensIn(""))).toBeNull();
  });
  it("une liste remplie ne change pas", () => {
    expect(allergensOut('["Lait","Gluten"]')).toBe("Lait ; Gluten");
    expect(allergensIn("Lait ; Gluten")).toBe('["Lait","Gluten"]');
  });
});
