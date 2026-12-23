import { describe, expect, it } from "vitest";
import { ajuster, bornesService, hhmmDe, pausesApres, plageFrise } from "@/lib/planning/frise";

const P = { debut: 480, fin: 1440 };
describe("frise horaire du jour", () => {
  it("bornes et heures, minuit compris", () => {
    expect(bornesService({ heure_debut: "18:30:00", heure_fin: "00:30:00" })).toEqual({ d: 1110, f: 1470 });
    expect(hhmmDe(1470)).toBe("00:30");
    expect(hhmmDe(570)).toBe("09:30");
  });
  it("axe de 8 h à minuit, élargi autour des services", () => {
    expect(plageFrise([])).toEqual({ debut: 480, fin: 1440 });
    expect(plageFrise([{ heure_debut: "07:00", heure_fin: "09:00" }, { heure_debut: "18:30", heure_fin: "00:30" }])).toEqual({ debut: 360, fin: 1560 });
  });
  it("déplacer garde la durée et se cale sur le quart d'heure", () => {
    expect(ajuster(600, 870, "deplacer", 22, P)).toEqual({ d: 615, f: 885 });
    expect(ajuster(600, 870, "deplacer", -7, P)).toEqual({ d: 600, f: 870 });
  });
  it("déplacer reste dans l'axe", () => {
    expect(ajuster(600, 870, "deplacer", -500, P)).toEqual({ d: 480, f: 750 });
    expect(ajuster(1080, 1380, "deplacer", 500, P)).toEqual({ d: 1140, f: 1440 });
  });
  it("étirer : au moins 30 minutes", () => {
    expect(ajuster(600, 870, "fin", 60, P)).toEqual({ d: 600, f: 930 });
    expect(ajuster(600, 870, "fin", -600, P)).toEqual({ d: 600, f: 630 });
    expect(ajuster(600, 870, "debut", 600, P)).toEqual({ d: 840, f: 870 });
    expect(ajuster(600, 870, "debut", -45, P)).toEqual({ d: 555, f: 870 });
  });
  it("les pauses suivent un service déplacé, et bloquent un étirement qui les laisse dehors", () => {
    const pauses = [{ debut: "12:00", fin: "12:30" }];
    expect(pausesApres(pauses, { d: 600, f: 870 }, { d: 660, f: 930 }, "deplacer")).toEqual([{ debut: "13:00", fin: "13:30" }]);
    expect(pausesApres(pauses, { d: 600, f: 870 }, { d: 600, f: 780 }, "fin")).toEqual(pauses);
    expect(pausesApres(pauses, { d: 600, f: 870 }, { d: 600, f: 735 }, "fin")).toBeNull();
    expect(pausesApres([], { d: 600, f: 870 }, { d: 600, f: 700 }, "fin")).toEqual([]);
  });
});
