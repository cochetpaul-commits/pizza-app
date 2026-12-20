import { describe, it, expect } from "vitest";
import { debutPeriode, formatJours, joursFeries, joursOuvrables, normaliserReprise, soldeConges } from "@/lib/planning/soldesConges";

describe("soldes de congés payés", () => {
  it("connaît les jours fériés, Pâques compris", () => {
    const f = joursFeries(2027);
    expect(f.has("2027-03-29")).toBe(true); // lundi de Pâques
    expect(f.has("2027-05-06")).toBe(true); // Ascension
    expect(f.has("2027-05-17")).toBe(true); // lundi de Pentecôte
    expect(f.size).toBe(11);
  });
  it("décompte en jours ouvrables : lundi à samedi, fériés compris, hors dimanches", () => {
    expect(joursOuvrables({ date_debut: "2026-10-19", date_fin: "2026-10-24" })).toBe(6); // lundi → samedi
    expect(joursOuvrables({ date_debut: "2026-10-19", date_fin: "2026-10-25" })).toBe(6); // le dimanche ne compte pas
    expect(joursOuvrables({ date_debut: "2026-12-28", date_fin: "2027-01-02" })).toBe(6); // le 1er janvier férié est décompté, comme dans Combo
    expect(joursOuvrables({ date_debut: "2026-12-24", date_fin: "2026-12-26", nb_jours: 2.5 })).toBe(2.5); // 24 midi, 25 férié, 26
    expect(joursOuvrables({ date_debut: "2027-01-04", date_fin: "2027-01-04", nb_jours: 0.5 })).toBe(0.5);
  });
  it("situe la période du 1er juin au 31 mai", () => {
    expect(debutPeriode("2026-12-18")).toBe("2026-06-01");
    expect(debutPeriode("2026-05-31")).toBe("2025-06-01");
  });
  it("part des chiffres du bulletin quand il y a une reprise", () => {
    const s = soldeConges({ entree: "2022-06-01", reprise: { date: "2026-11-30", n1: 8, n: 15 }, aujourdhui: "2026-12-18",
      absences: [{ date_debut: "2026-12-07", date_fin: "2026-12-08" }, { date_debut: "2026-12-28", date_fin: "2027-01-02" }, { date_debut: "2026-10-19", date_fin: "2026-10-24" }] });
    expect(s.estime).toBe(false);
    expect(s.n1).toBe(6); // 8 − 2 jours pris en décembre
    expect(s.n).toBeCloseTo(15 + 18 * 30 / 365, 1); // 18 jours d'acquisition depuis le bulletin
    expect(s.pris).toBe(8); // 6 en octobre (avant le bulletin) + 2 en décembre
    expect(s.aVenir).toBe(6); // 1er janvier compris
    expect(s.apres).toBeCloseTo(s.solde - 6, 2);
  });
  it("sans reprise, estime depuis l'entrée et le signale", () => {
    const s = soldeConges({ entree: "2026-10-12", reprise: null, aujourdhui: "2026-12-18", absences: [{ date_debut: "2026-11-24", date_fin: "2026-11-25" }] });
    expect(s.estime).toBe(true);
    expect(s.n1).toBe(0);
    expect(s.solde).toBeCloseTo(68 * 30 / 365 - 2, 1);
  });
  it("au 1er juin, l'acquis devient le reliquat", () => {
    const s = soldeConges({ entree: "2020-01-01", reprise: { date: "2026-05-31", n1: 0, n: 30 }, aujourdhui: "2026-06-10", absences: [] });
    expect(s.n1).toBe(30);
    expect(s.n).toBeCloseTo(10 * 30 / 365, 2);
  });
  it("ne compte qu'une fois un jour posé deux fois, et plafonne l'acquis à 30 jours par période", () => {
    const a = { date_debut: "2026-11-27", date_fin: "2026-11-28" };
    expect(soldeConges({ entree: "2020-01-01", reprise: { date: "2026-11-01", n1: 10, n: 0 }, aujourdhui: "2026-12-01", absences: [a, a] }).n1).toBe(8);
    expect(soldeConges({ entree: "2020-01-01", reprise: null, aujourdhui: "2026-05-31", absences: [] }).n).toBeLessThanOrEqual(30);
  });
  it("lit la reprise enregistrée et met en forme", () => {
    expect(normaliserReprise({ date: "2026-11-30", n1: "8", n: 15 })).toEqual({ date: "2026-11-30", n1: 8, n: 15 });
    expect(normaliserReprise({ date: "hier", n1: 1, n: 1 })).toBeNull();
    expect(formatJours(12.52)).toBe("12,5 j");
  });
});
