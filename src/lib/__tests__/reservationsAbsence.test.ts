import { describe, expect, it } from "vitest";
import { absenceAvant, absenceDe, absenceEnClair } from "@/lib/reservationsAbsence";

const r = (jour: string, statut: string, heure = "19:30:00") => ({ jour, heure, statut });
describe("absence en cours d'un client", () => {
  it("reste jusqu'à ce qu'il revienne", () => {
    expect(absenceDe([r("2026-12-12", "no_show"), r("2026-11-02", "terminee")], "2026-12-25")).toEqual({ jour: "2026-12-12", heure: "19:30" });
    expect(absenceDe([r("2026-12-12", "no_show"), r("2026-12-20", "assise")], "2026-12-25")).toBeNull();
  });
  it("réserver à nouveau, ou annuler, n'est pas revenir", () => {
    expect(absenceDe([r("2026-12-12", "no_show"), r("2026-12-30", "confirmee"), r("2026-12-18", "annulee")], "2026-12-25")?.jour).toBe("2026-12-12");
  });
  it("le même jour, l'heure départage ; le dernier no-show compte", () => {
    expect(absenceDe([r("2026-12-12", "terminee", "12:00"), r("2026-12-12", "no_show")], "2026-12-25")).not.toBeNull();
    expect(absenceDe([r("2026-12-12", "no_show", "12:00"), r("2026-12-12", "terminee")], "2026-12-25")).toBeNull();
    expect(absenceDe([r("2026-10-01", "no_show"), r("2026-11-01", "terminee"), r("2026-12-01", "no_show")], "2026-12-25")?.jour).toBe("2026-12-01");
  });
  it("sans no-show, rien ; la phrase dit le jour, et l'année si elle a changé", () => {
    expect(absenceDe([r("2026-12-12", "terminee")], "2026-12-25")).toBeNull();
    expect(absenceEnClair({ jour: "2026-12-12", heure: "19:30" }, "2026-12-25")).toBe("N'est pas venu le samedi 12 décembre. Aucune venue notée depuis.");
    expect(absenceEnClair({ jour: "2026-12-12", heure: "19:30" }, "2027-01-08")).toContain("2026");
  });
  it("un no-show déplacé à une date à venir ne compte pas, et ne cache pas le vrai", () => {
    expect(absenceDe([r("2027-01-02", "no_show"), r("2026-12-12", "no_show")], "2026-12-25")?.jour).toBe("2026-12-12");
  });
  it("ne se montre que sur une réservation d'après, ni annulée ni manquée elle-même", () => {
    const a = { jour: "2026-12-12", heure: "19:30" };
    expect(absenceAvant(a, r("2026-12-30", "confirmee"))).toEqual(a);
    for (const x of [r("2026-12-08", "terminee"), r("2026-12-12", "no_show"), r("2026-12-30", "annulee"), r("2026-12-12", "terminee", "12:00")]) expect(absenceAvant(a, x)).toBeNull();
  });
});
