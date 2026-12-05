import { describe, it, expect } from "vitest";
import { RAYONS_METRO, cleRayonMetro, estFournisseurMetro, rayonDeCle, rayonMetro, rayonMetroConnu } from "@/lib/metro/rayons";

describe("rayonMetro", () => {
  it("trouve le rayon par le numéro d'article du relevé", () => {
    expect(rayonMetro({ supplier_sku: "2851947" }).code).toBe("ustensiles");
    expect(rayonMetroConnu({ supplier_sku: "2851947" })).toBe(true);
  });
  it("trouve le rayon par la désignation quand la fiche porte un code-barres", () => {
    expect(rayonMetro({ supplier_sku: "3439496800943", import_name: "mp 100 poche  patissier 30x46,5" }).code).toBe("ustensiles");
  });
  it("se rabat sur la catégorie de la fiche, puis sur « Autres »", () => {
    expect(rayonMetro({ name: "Produit inconnu", category: "maree" }).code).toBe("maree");
    expect(rayonMetro({ name: "Produit inconnu", category: "charcuterie_viande" }).code).toBe("boucherie");
    expect(rayonMetro({ name: "Produit inconnu" }).code).toBe("autres");
    expect(rayonMetroConnu({ name: "Produit inconnu", category: "maree" })).toBe(false);
  });
  it("garde l'ordre du magasin : le surgelé en dernier avant « Autres »", () => {
    const ordre = [...RAYONS_METRO].sort((a, b) => a.ordre - b.ordre).map((r) => r.code);
    expect(ordre.at(-2)).toBe("surgeles");
    expect(ordre.indexOf("epicerie_seche")).toBeLessThan(ordre.indexOf("boucherie"));
  });
  it("code et relit une clé de groupe", () => {
    const r = rayonMetro({ supplier_sku: "2851947" });
    expect(rayonDeCle(cleRayonMetro(r))?.code).toBe("ustensiles");
    expect(rayonDeCle("vins")).toBeNull();
  });
  it("reconnaît le fournisseur Metro", () => {
    expect(estFournisseurMetro("Metro")).toBe(true);
    expect(estFournisseurMetro("METRO Saint-Malo")).toBe(true);
    expect(estFournisseurMetro("Mael")).toBe(false);
  });
});
