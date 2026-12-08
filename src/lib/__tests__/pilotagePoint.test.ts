import { describe, expect, it } from "vitest";
import { additionnerJours, lireMois, lireSemaine, lundiDe, numeroSemaine, resultatMois } from "@/lib/pilotage/point";

const j = (date: string, ca_ht: number, couverts = 100) => ({ date, ca_ht, ca_ttc: ca_ht * 1.1, couverts });

describe("lecture du mois", () => {
  const paliers = [{ cle: "exploitation", libelle: "Le restaurant tient", fixes: 7000 }, { cle: "direction", libelle: "Il paie la direction", fixes: 14000 }];
  const mois = lireMois([j("2026-12-03", 5000), j("2026-12-01", 4000), j("2026-12-02", 3000), j("2026-12-04", 0, 0)], 30, paliers);
  it("le cumul part des charges du mois et remonte de la marge de chaque jour", () => {
    expect(mois.jours.map((x) => x.date)).toEqual(["2026-12-01", "2026-12-02", "2026-12-03"]);
    expect(mois.jours.map((x) => x.marge)).toEqual([2800, 2100, 3500]);
    expect(mois.jours.map((x) => x.cumul)).toEqual([-4200, -2100, 1400]);
    expect(mois.reste).toBe(1400);
  });
  it("le jour où les charges sont couvertes, palier par palier", () => {
    expect(mois.paliers[0].atteintLe).toBe("2026-12-03");
    expect(mois.paliers[1].atteintLe).toBeNull();
  });
  it("totaux et ticket moyen", () => {
    expect(mois.ca_ht).toBe(12000);
    expect(mois.couverts).toBe(300);
    expect(mois.ticket).toBe(40);
  });
});

describe("semaine", () => {
  it("lundi et numéro de semaine", () => {
    expect(lundiDe("2026-12-08")).toBe("2026-12-07");
    expect(lundiDe("2026-12-13")).toBe("2026-12-07");
    expect(numeroSemaine("2026-12-08")).toBe(50);
    expect(numeroSemaine("2026-08-30")).toBe(35);
    expect(numeroSemaine("2027-01-01")).toBe(53);
  });
  it("compare aux mêmes jours de la semaine d'avant", () => {
    const s = lireSemaine([j("2026-11-30", 1000), j("2026-12-01", 1000), j("2026-12-02", 9000), j("2026-12-07", 1500), j("2026-12-08", 1500)], "2026-12-08", 30);
    expect(s.ca_ht).toBe(3000);
    expect(s.jours).toBe(2);
    expect(s.moyenneJour).toBe(1500);
    expect(s.ca_precedent).toBe(2000);
    expect(s.marge).toBe(2100);
  });
});

describe("résultat d'un mois clos", () => {
  it("CA moins tous les postes", () => {
    expect(resultatMois(100000, { achats_matieres: 30000, masse_salariale: 31000, loyer: 4300 })).toBe(34700);
  });
});

describe("deux restaurants additionnés", () => {
  it("chaque journée garde la marge de chaque restaurant à son propre taux", () => {
    const jours = additionnerJours([{ jours: [j("2026-12-01", 4000), j("2026-12-02", 2000)], tauxMatiere: 30 }, { jours: [j("2026-12-01", 1000, 0)], tauxMatiere: 50 }]);
    expect(jours.map((x) => [x.date, x.ca_ht, x.couverts, x.marge])).toEqual([["2026-12-01", 5000, 100, 3300], ["2026-12-02", 2000, 100, 1400]]);
    const mois = lireMois(jours, 0, [{ cle: "exploitation", libelle: "", fixes: 4000 }]);
    expect(mois.jours.map((x) => x.cumul)).toEqual([-700, 700]);
    expect(mois.paliers[0].atteintLe).toBe("2026-12-02");
  });
});
