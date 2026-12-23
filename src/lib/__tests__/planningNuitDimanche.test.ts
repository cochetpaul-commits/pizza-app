import { describe, expect, it } from "vitest";
import { detailNuit, dimanchesTravailles, heuresNuit } from "@/lib/planning/nuitDimanche";

const s = (date: string, a: string, b: string, plus: Record<string, unknown> = {}) => ({ date, heure_debut: a, heure_fin: b, statut: "publié", ...plus });

describe("heures de nuit", () => {
  it("ne compte rien pour un service de journée", () => {
    expect(heuresNuit(s("2026-12-15", "09:30", "14:30"))).toBe(0);
  });
  it("compte le temps après 22 h", () => {
    expect(heuresNuit(s("2026-12-15", "18:00", "23:30"))).toBe(1.5);
  });
  it("suit un service qui passe minuit", () => {
    expect(heuresNuit(s("2026-12-15", "18:00", "01:00"))).toBe(3);
  });
  it("compte le temps avant 7 h le matin", () => {
    expect(heuresNuit(s("2026-12-15", "05:30", "12:00"))).toBe(1.5);
  });
  it("prend les heures réelles d'un service validé", () => {
    expect(heuresNuit(s("2026-12-15", "18:00", "22:00", { statut: "validé", heures_reelles_debut: "18:00", heures_reelles_fin: "22:40" }))).toBe(0.67);
  });
  it("retire une pause horodatée prise dans la plage, pas une pause de journée", () => {
    expect(heuresNuit(s("2026-12-15", "18:00", "00:00", { pauses: [{ debut: "22:30", fin: "23:00" }] }))).toBe(1.5);
    expect(heuresNuit(s("2026-12-15", "18:00", "00:00", { pauses: [{ debut: "20:00", fin: "20:30" }] }))).toBe(2);
  });
  it("liste les services concernés de la période", () => {
    const d = detailNuit([s("2026-12-15", "09:00", "14:00"), s("2026-12-16", "18:00", "23:00"), s("2026-11-30", "18:00", "23:00")], "2026-12-01", "2026-12-31");
    expect(d).toEqual([{ date: "2026-12-16", debut: "18:00", fin: "23:00", heures: 1 }]);
  });
});

describe("dimanches travaillés", () => {
  it("compte un service du dimanche, une seule fois", () => {
    expect(dimanchesTravailles([s("2026-12-13", "10:00", "14:00"), s("2026-12-13", "18:00", "22:00"), s("2026-12-14", "10:00", "14:00")], "2026-12-01", "2026-12-31")).toEqual(["2026-12-13"]);
  });
  it("compte le samedi soir fini après minuit, pas celui fini avant", () => {
    expect(dimanchesTravailles([s("2026-12-12", "18:00", "00:30")], "2026-12-01", "2026-12-31")).toEqual(["2026-12-13"]);
    expect(dimanchesTravailles([s("2026-12-12", "18:00", "23:30")], "2026-12-01", "2026-12-31")).toEqual([]);
  });
  it("ignore un dimanche hors période", () => {
    expect(dimanchesTravailles([s("2026-11-29", "10:00", "14:00")], "2026-12-01", "2026-12-31")).toEqual([]);
  });
});
