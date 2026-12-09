import { describe, expect, it } from "vitest";
import { anneeDebutExercice, exercice, moisAnneeCivile, moisExercice } from "@/lib/exercice";
import { decomposer } from "@/lib/tva";
import { correctionPour } from "@/lib/analyse/corrections";

describe("exercice du 1er octobre au 30 septembre", () => {
  it("décembre 2026 est dans l'exercice 2026-2027", () => {
    expect(anneeDebutExercice("2026-12-09")).toBe(2026);
    expect(exercice("2026-12-09")).toEqual({ from: "2026-10-01", to: "2027-09-30", libelle: "Exercice 2026-2027" });
  });
  it("septembre appartient encore à l'exercice commencé l'automne d'avant, octobre ouvre le suivant", () => {
    expect(exercice("2026-09-30").from).toBe("2025-10-01");
    expect(exercice("2026-10-01").from).toBe("2026-10-01");
    expect(exercice("2026-12-09", -1)).toEqual({ from: "2025-10-01", to: "2026-09-30", libelle: "Exercice 2025-2026" });
  });
  it("douze mois d'octobre à septembre", () => {
    const m = moisExercice("2027-03");
    expect(m).toHaveLength(12); expect(m[0]).toBe("2026-10"); expect(m[2]).toBe("2026-12"); expect(m[3]).toBe("2027-01"); expect(m[11]).toBe("2027-09");
    expect(moisAnneeCivile("2026-12")[0]).toBe("2026-01");
  });
});

describe("HT, TVA et TTC", () => {
  it("12 000 € TTC à 20 % font 10 000 € HT et 2 000 € de TVA", () => { expect(decomposer(12000, "ttc", 20)).toEqual({ ht: 10000, tva: 2000, ttc: 12000 }); });
  it("depuis le HT", () => { expect(decomposer(4300, "ht", 20)).toEqual({ ht: 4300, tva: 860, ttc: 5160 }); });
  it("HT + TVA = TTC au centime, même quand ça ne tombe pas rond", () => { const d = decomposer(1000, "ttc", 5.5); expect(d.ht).toBe(947.87); expect(Math.round((d.ht + d.tva) * 100) / 100).toBe(1000); });
  it("sans TVA", () => { expect(decomposer(12000, "ttc", 0)).toEqual({ ht: 12000, tva: 0, ttc: 12000 }); });
});

describe("corrections de charges", () => {
  const l = [
    { mois: "2026-10", poste: "remuneration_gerants", montant_ht: 10000, note: null, taux_tva: 20, recurrent: true, jusqua: null },
    { mois: "2026-12", poste: "remuneration_gerants", montant_ht: 8000, note: "prime", taux_tva: 20, recurrent: false, jusqua: null },
    { mois: "2026-06", poste: "loyer", montant_ht: 4300, note: null, taux_tva: null, recurrent: true, jusqua: "2026-08" },
  ];
  it("le montant du mois même l'emporte", () => { expect(correctionPour(l, "remuneration_gerants", "2026-12")?.montant_ht).toBe(8000); });
  it("un montant « tous les mois » vaut pour les mois suivants", () => {
    const c = correctionPour(l, "remuneration_gerants", "2027-01");
    expect(c?.montant_ht).toBe(10000); expect(c?.mois).toBe("2026-10");
    expect(correctionPour(l, "remuneration_gerants", "2026-09")).toBeNull();
  });
  it("et s'arrête à sa date de fin", () => { expect(correctionPour(l, "loyer", "2026-08")?.montant_ht).toBe(4300); expect(correctionPour(l, "loyer", "2026-09")).toBeNull(); });
});

import { futsDepuisLitres, parseCozigouInvoiceText } from "@/lib/invoices/cozigou";
describe("fûts Cozigou facturés au litre", () => {
  it("30 litres d'un fût de 30 L font un fût, 60 en font deux", () => { expect(futsDepuisLitres(30, 30)).toBe(1); expect(futsDepuisLitres(60, 30)).toBe(2); });
  it("une quantité déjà en fûts ne bouge pas", () => { expect(futsDepuisLitres(1, 30)).toBe(1); expect(futsDepuisLitres(2, 30)).toBe(2); });
  it("la ligne de facture du fût Moretti donne un fût à 120,27 €, pas 30 pièces à 4,01 €", () => {
    const l = parseCozigouInvoiceText("80911 1 30 FUT 30L MORETTI BLONDE 100 4.6 3.630 2 3.630 0.379 120.27 30.00 30.00 42 0.00\nORIGINALE 4.6°\n").lines;
    expect(l).toHaveLength(1);
    expect(l[0].quantity).toBe(1); expect(l[0].unit_price).toBe(120.27); expect(l[0].total_price).toBe(120.27);
  });
});

import { facteurSousFiche, etapesDepuisProcedure } from "@/lib/sousFiches";
describe("préparations maison dans une fiche", () => {
  it("67 g d'une préparation qui en donne 1 010 g : la recette est réduite d'autant", () => { expect(facteurSousFiche(67, "g", 1010)).toBeCloseTo(0.0663, 4); });
  it("mise à l'échelle depuis des kilos ou des centilitres", () => { expect(facteurSousFiche(2, "kg", 1000)).toBe(2); expect(facteurSousFiche(50, "cl", 1000)).toBe(0.5); });
  it("sans rendement ou en pièces, pas de mise à l'échelle", () => { expect(facteurSousFiche(67, "g", null)).toBeNull(); expect(facteurSousFiche(2, "pcs", 1000)).toBeNull(); });
  it("lit les étapes en liste ou en texte", () => { expect(etapesDepuisProcedure('["Cuire","Refroidir"]')).toEqual(["Cuire", "Refroidir"]); expect(etapesDepuisProcedure("Cuire\nRefroidir")).toEqual(["Cuire", "Refroidir"]); expect(etapesDepuisProcedure([])).toEqual([]); });
});
