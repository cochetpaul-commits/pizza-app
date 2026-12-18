import { describe, expect, it } from "vitest";
import { minutesPauses, normaliserPauses, normaliserRepas, pauseProposeeAuMilieu, problemePauses, resumeRepas } from "../planning/pauses";

describe("pauses à heure choisie", () => {
  it("additionne les pauses", () => {
    expect(minutesPauses([{ debut: "11:30", fin: "12:00" }, { debut: "15:00", fin: "15:15" }])).toBe(45);
    expect(minutesPauses([])).toBe(0);
  });
  it("accepte une pause dans le shift, même après minuit", () => {
    expect(problemePauses([{ debut: "11:30", fin: "12:00" }], "09:30", "14:15")).toBeNull();
    expect(problemePauses([{ debut: "23:45", fin: "00:15" }], "18:00", "01:00")).toBeNull();
  });
  it("refuse une pause hors du shift, à l'envers ou qui en chevauche une autre", () => {
    expect(problemePauses([{ debut: "14:00", fin: "14:30" }], "09:30", "14:15")).toContain("dépasse");
    expect(problemePauses([{ debut: "08:00", fin: "08:30" }], "09:30", "14:15")).not.toBeNull();
    expect(problemePauses([{ debut: "12:00", fin: "11:30" }], "09:30", "14:15")).toContain("finir après");
    expect(problemePauses([{ debut: "11:00", fin: "11:30" }, { debut: "11:15", fin: "11:45" }], "09:30", "14:15")).toContain("chevauchent");
  });
  it("propose une pause au milieu du shift", () => {
    expect(pauseProposeeAuMilieu("10:00", "14:30")).toEqual({ debut: "12:00", fin: "12:30" });
    expect(pauseProposeeAuMilieu("18:00", "23:00")).toEqual({ debut: "20:15", fin: "20:45" });
  });
  it("nettoie ce qui vient de la base", () => {
    expect(normaliserPauses([{ debut: "11:30:00", fin: "12:00:00" }, { debut: "x" }, null])).toEqual([{ debut: "11:30", fin: "12:00" }]);
    expect(normaliserPauses(null)).toEqual([]);
    expect(normaliserRepas(["AN", "ZZ", 3])).toEqual(["AN"]);
  });
  it("résume les repas", () => {
    expect(resumeRepas([])).toBeNull();
    expect(resumeRepas(["AN"])).toBe("1 repas (avantage en nature)");
    expect(resumeRepas(["AN", "TR"])).toBe("2 repas");
  });
});
