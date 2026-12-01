import { describe, it, expect } from "vitest";
import { choisirCommande, libelleUniteFacture } from "@/lib/stock/receptionFacture";
import { versUniteStock } from "@/lib/stock/unites";

describe("libelleUniteFacture", () => {
  it("garde les unités de mesure", () => {
    expect(libelleUniteFacture("kg", "ROND GITE DE VEAU")).toBe("kg");
  });
  it("lit le contenu d'une pièce dans le libellé", () => {
    const u = libelleUniteFacture("pc", "FIGUE LAYERS 500G METRO CHEF");
    expect(versUniteStock(2, u, { default_unit: "g" }).quantite).toBeCloseTo(1);
  });
  it("lit un colis", () => {
    const u = libelleUniteFacture("pc", "LAIT DEMI ECREME 6X1L");
    expect(versUniteStock(2, u, { default_unit: "pc", piece_volume_ml: 1000 }).quantite).toBeCloseTo(12);
  });
  it("prend le poids du libellé pour la pièce facturée, pas le nombre du sachet", () => {
    expect(versUniteStock(1, libelleUniteFacture("pc", "PAIN AU LAIT X10 LC 350G ROCH"), { default_unit: "g", piece_weight_g: 350 }).quantite).toBeCloseTo(0.35);
    expect(versUniteStock(6, libelleUniteFacture("pc", "CONFITURES D'ABRICOTS EXTRA - 335GR"), { default_unit: "g" }).quantite).toBeCloseTo(2.01);
  });
  it("laisse une bouteille à la pièce", () => {
    const u = libelleUniteFacture("pc", "LIQ ITALICUS 20°");
    expect(u).toBe("pc");
    expect(versUniteStock(2, u, { default_unit: "pc", piece_volume_ml: 700 }).quantite).toBe(2);
  });
  it("une bouteille de 75 cl facturée à la pièce reste une bouteille", () => {
    const u = libelleUniteFacture("pc", "NOVAIA, DOC VALPOLICELLA CLASSICO, 2024, 75 CL, ROUGE");
    expect(versUniteStock(12, u, { default_unit: "pc", piece_volume_ml: 750 }).quantite).toBeCloseTo(12);
  });
});

describe("choisirCommande", () => {
  const c = (id: string, jour: string, ingredients: string[], status = "envoyee") => ({ id, status, created_at: `${jour}T08:00:00Z`, ingredients });
  it("prend la commande qui partage le plus de produits", () => {
    const r = choisirCommande([c("a", "2026-11-20", ["x", "y", "z"]), c("b", "2026-11-22", ["x", "q", "r", "s"])], ["x", "y", "z", "w"], "2026-11-24");
    expect(r?.id).toBe("a");
  });
  it("à égalité, prend la plus proche de la facture", () => {
    const r = choisirCommande([c("a", "2026-11-13", ["x", "y"]), c("b", "2026-11-22", ["x", "y"])], ["x", "y"], "2026-11-24");
    expect(r?.id).toBe("b");
  });
  it("ne rattache rien sans produit en commun", () => {
    expect(choisirCommande([c("a", "2026-11-20", ["q"])], ["x"], "2026-11-24")).toBeNull();
    expect(choisirCommande([c("a", "2026-11-20", ["x"])], [], "2026-11-24")).toBeNull();
  });
  it("écarte une commande qui ne partage qu'une petite part", () => {
    expect(choisirCommande([c("a", "2026-11-20", ["x", "b", "c", "d", "e"])], ["x", "m", "n", "o", "p"], "2026-11-24")).toBeNull();
  });
});
