import { describe, expect, it } from "vitest";
import { estRepos, heuresSaisies, periodeRest, typeAbsenceCombo } from "../combo/rests";

describe("absences Combo", () => {
  it("une fin à minuit est exclue : un jour, pas deux", () => {
    const p = periodeRest({ rest_type: "paid_leave", starts_at: "2026-12-17T00:00:00.000+01:00", ends_at: "2026-12-18T00:00:00.000+01:00", custom_value: [{ "2026-W51": 7.5, incomplete_week: true }] });
    expect(p.date_debut).toBe("2026-12-17");
    expect(p.date_fin).toBe("2026-12-17");
    expect(p.jours).toBe(1);
    expect(p.heuresSaisies).toBe(7.5);
    expect(p.dureeHeures).toBeNull();
  });

  it("un début à midi vaut une demi-journée", () => {
    const p = periodeRest({ rest_type: "paid_leave", starts_at: "2026-12-24T12:00:00.000+01:00", ends_at: "2026-12-27T00:00:00.000+01:00", custom_value: [] });
    expect(p.date_fin).toBe("2026-12-26");
    expect(p.jours).toBe(2.5);
    expect(p.parJour["2026-12-24"]).toBe(0.5);
    expect(p.heuresSaisies).toBeNull();
  });

  it("une semaine entière jusqu'au dimanche minuit compte six jours", () => {
    const p = periodeRest({ rest_type: "paid_leave", starts_at: "2026-12-28T00:00:00.000+01:00", ends_at: "2027-01-03T00:00:00.000+01:00" });
    expect(p.date_fin).toBe("2027-01-02");
    expect(p.jours).toBe(6);
  });

  it("quelques heures dans la journée gardent leur durée", () => {
    const p = periodeRest({ rest_type: "unjustified", starts_at: "2026-12-07T17:00:00.000+01:00", ends_at: "2026-12-07T22:30:00.000+01:00", custom_value: [] });
    expect(p.date_debut).toBe("2026-12-07");
    expect(p.date_fin).toBe("2026-12-07");
    expect(p.dureeHeures).toBe(5.5);
    expect(p.jours).toBe(0.5);
  });

  it("lit les heures saisies par semaine et ignore le reste", () => {
    expect(heuresSaisies([{ "2026-W51": 7.5, incomplete_week: true }, { "2026-W52": 14 }])).toEqual({ "2026-W51": 7.5, "2026-W52": 14 });
    expect(heuresSaisies([])).toEqual({});
    expect(heuresSaisies(null)).toEqual({});
  });

  it("traduit les types et écarte les repos", () => {
    expect(typeAbsenceCombo("formation")).toBe("formation");
    expect(typeAbsenceCombo("compensatory_rest")).toBe("repos_compensateur");
    expect(typeAbsenceCombo("unjustified")).toBe("absence_injustifiee");
    expect(typeAbsenceCombo("justified")).toBe("absence_justifiee");
    expect(estRepos("weekly_rest")).toBe(true);
    expect(estRepos("paid_leave")).toBe(false);
  });
});
