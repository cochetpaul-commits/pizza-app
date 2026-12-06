import { describe, it, expect } from "vitest";
import { seuilsCroisiere, type MoisSeuil } from "@/lib/objectifs";

const m = (ca: number, ms: number, autres = 10000): MoisSeuil => ({ ca_ht: ca, couverts: Math.round(ca / 30), services: 37, postes: { achats_matieres: ca * 0.3, masse_salariale: ms, autres_charges: autres }, paie_connue: true });
const r = { objectifs: { achats_matieres: 28, masse_salariale: 31, loyer: 4300, remuneration_gerants: 13900 }, emprunts: 5150 };

describe("seuilsCroisiere", () => {
  it("donne les trois marches : exploitation, direction, emprunts", () => {
    const s = seuilsCroisiere([m(80000, 10000), m(100000, 38000), m(120000, 38000), m(100000, 38000)], r)!;
    expect(s.tauxMatiere).toBe(30);
    expect(s.equipe).toBe(38000); // les trois dernières paies, pas le mois incomplet
    expect(s.exploitation).toBe(14300);
    expect(s.seuils.map((x) => x.caHt)).toEqual([74714, 94571, 101929]);
    expect(s.seuils[0].couvertsService).toBe(67);
    expect(s.seuils.map((x) => x.moisAuDessus)).toEqual([4, 3, 1]);
  });
  it("se rabat sur les objectifs quand les achats ou la paie manquent", () => {
    const s = seuilsCroisiere([{ ca_ht: 100000, couverts: 3000, services: 37, postes: {} }], r)!;
    expect(s.tauxMatiere).toBe(28);
    expect(s.equipe).toBe(31000);
    expect(s.moisPaie).toBe(0);
  });
  it("ne calcule rien sans vente", () => {
    expect(seuilsCroisiere([], r)).toBeNull();
    expect(seuilsCroisiere([{ ca_ht: 0, couverts: 0, services: 0, postes: {} }], r)).toBeNull();
  });
});
