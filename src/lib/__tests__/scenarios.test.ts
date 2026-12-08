import { describe, expect, it } from "vitest";
import { chiffrerPrestation, hausserPrix, ouvrirService, recruter, viserResultat, type Base } from "@/lib/scenarios";

const b: Base = { tauxMatiere: 30, ticketHt: 30, servicesMois: 40, caMois: 100000, couvertsMois: 3300, fixes: 56000 };

describe("questions simples du simulateur", () => {
  it("ouvrir un service : gain par ouverture et couverts qu'il faut", () => {
    const r = ouvrirService(b, { couverts: 40, ticketHt: 30, personnel: 300, autres: 60, ouvertures: 4 });
    expect(r.gain).toBe(480);
    expect(r.gainMois).toBe(1920);
    expect(r.couvertsMini).toBe(18);
  });
  it("hausse de prix à fréquentation égale", () => {
    expect(hausserPrix(b, 3)).toEqual({ caEnPlus: 3000, ticketAvant: 30, ticketApres: 30.9, parAn: 36000 });
  });
  it("recruter : le chiffre d'affaires et les couverts à trouver", () => {
    const r = recruter(b, 2800);
    expect(r.caEnPlus).toBe(4000);
    expect(r.couvertsMois).toBe(134);
    expect(r.couvertsService).toBe(3.3);
  });
  it("viser un résultat", () => {
    const r = viserResultat(b, 7000);
    expect(r.ca).toBe(90000);
    expect(r.couvertsMois).toBe(3000);
    expect(r.couvertsService).toBe(75);
    expect(r.ecart).toBe(-10000);
  });
  it("chiffrer une prestation : au taux, puis matière chiffrée à la main", () => {
    expect(chiffrerPrestation({ personnes: 30, prixHt: 45, tauxMatiere: 30, couts: 300 })).toEqual({ ca: 1350, matiere: 405, reste: 645, partRestante: 47.8, plancher: 14.29 });
    expect(chiffrerPrestation({ personnes: 30, prixHt: 45, tauxMatiere: 30, matiere: 500, couts: 300 }).plancher).toBe(26.67);
  });
});
