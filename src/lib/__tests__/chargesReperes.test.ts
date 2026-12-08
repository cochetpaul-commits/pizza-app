import { describe, expect, it } from "vitest";
import { etatCharge, libelleRepere, profilRepere } from "@/lib/analyse/charges";

describe("état d'un poste de charges", () => {
  it("situe la part du CA face au repère", () => {
    expect(etatCharge("loyer", 4300, 100000, false)).toEqual({ etat: "dans", part: 4.3 });
    expect(etatCharge("masse_salariale", 50925, 106000, false).etat).toBe("au_dessus");
    expect(etatCharge("energie", 921, 106000, false).etat).toBe("en_dessous");
  });
  it("un mois en cours ne se juge pas", () => {
    expect(etatCharge("achats_matieres", 5000, 30000, true).etat).toBe("incomplet");
  });
  it("sans repère ou sans chiffre d'affaires : pas d'état", () => {
    expect(etatCharge("remuneration_gerants", 13900, 100000, false).etat).toBe("sans");
    expect(etatCharge("loyer", 4300, 0, false)).toEqual({ etat: "sans", part: null });
  });
  it("à catégoriser : à ranger dès qu'il reste un montant", () => {
    expect(etatCharge("a_categoriser", 376, 100000, false).etat).toBe("a_ranger");
    expect(etatCharge("a_categoriser", 0, 100000, false).etat).toBe("sans");
  });
  it("libellé du repère", () => {
    expect(libelleRepere("assurances")).toBe("0,5 à 1,5 %");
    expect(libelleRepere("remuneration_gerants")).toBe("");
  });
  it("Piccola Mia : repères traiteur, épicerie fine et événementiel", () => {
    expect(profilRepere("piccola")).toBe("traiteur_epicerie");
    expect(profilRepere("bello_mio")).toBe("restaurant");
    expect(etatCharge("achats_matieres", 7708, 16000, false, "traiteur_epicerie").etat).toBe("dans");
    expect(etatCharge("achats_matieres", 7708, 16000, false, "restaurant").etat).toBe("au_dessus");
    expect(libelleRepere("masse_salariale", "traiteur_epicerie")).toBe("20 à 30 %");
  });
});
