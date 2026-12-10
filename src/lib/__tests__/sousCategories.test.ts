import { describe, expect, it } from "vitest";
import { SANS_SOUS, grouperParSous, libelleSous } from "@/lib/analyse/sousCategories";

describe("sous-catégories de la caisse", () => {
  it("remet les noms Popina en casse normale", () => {
    expect(libelleSous("LIMONCELLI")).toBe("Limoncelli");
    expect(libelleSous("CREMA ALPINA")).toBe("Crema alpina");
    expect(libelleSous("CAFFE")).toBe("Caffè");
    expect(libelleSous("Succi Di Frutta")).toBe("Succi Di Frutta");
    expect(libelleSous("Carafe 50cl")).toBe("Carafe 50cl");
  });
  it("range « Aucune » et le vide sous « Sans sous-catégorie »", () => {
    expect(libelleSous("Aucune")).toBe(SANS_SOUS);
    expect(libelleSous("")).toBe(SANS_SOUS);
    expect(libelleSous(null)).toBe(SANS_SOUS);
  });
  it("regroupe, classe par CA et met « Sans sous-catégorie » en dernier", () => {
    const sous: Record<string, string> = { APEROL: "Spritz", UGO: "Spritz", MORETTI: "Birre", "Espresso mio": "Aucune" };
    const g = grouperParSous([
      { n: "APEROL", qty: 10, ca_ht: 80 }, { n: "UGO", qty: 5, ca_ht: 40 }, { n: "MORETTI", qty: 30, ca_ht: 90 }, { n: "Espresso mio", qty: 99, ca_ht: 999 },
    ], (n) => sous[n]);
    expect(g.map((x) => x.sous)).toEqual(["Spritz", "Birre", SANS_SOUS]);
    expect(g[0]).toMatchObject({ qty: 15, ht: 120 });
  });
  it("une seule sous-catégorie : pas de niveau intermédiaire", () => {
    expect(grouperParSous([{ n: "REGINA", qty: 1, ca_ht: 10 }, { n: "POLPO", qty: 1, ca_ht: 10 }], () => "Pizze")).toEqual([]);
    expect(grouperParSous([{ n: "PIATTO", qty: 1, ca_ht: 10 }, { n: "PIATTO 2", qty: 1, ca_ht: 10 }], (n) => (n === "PIATTO" ? "PIATTI" : "Piatti"))).toEqual([]);
  });
});
