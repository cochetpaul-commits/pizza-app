import { describe, it, expect } from "vitest";
import { etatPointage, ecartPointage, maintenantParis, type ShiftPointage } from "@/lib/planning/pointage";

const s = (id: string, date: string, debut: string, fin: string, plus: Partial<ShiftPointage> = {}): ShiftPointage =>
  ({ id, date, heure_debut: debut, heure_fin: fin, statut: "publié", heures_reelles_debut: null, heures_reelles_fin: null, ...plus });
const J = "2026-12-18", V = "2026-12-17";

describe("badgeuse", () => {
  it("propose l'arrivée sur le service du jour", () => {
    const e = etatPointage([s("a", J, "09:30:00", "14:15:00")], J, "09:24", V);
    expect(e.action).toBe("arrivee"); expect(e.shift?.id).toBe("a"); expect(e.message).toContain("09:30");
  });
  it("propose le départ quand l'arrivée est pointée", () => {
    const e = etatPointage([s("a", J, "09:30:00", "14:15:00", { heures_reelles_debut: "09:28:00" })], J, "14:20", V);
    expect(e.action).toBe("depart"); expect(e.message).toContain("09:28");
  });
  it("en coupure, choisit le service le plus proche de l'heure", () => {
    const midi = s("m", J, "10:00:00", "14:30:00"), soir = s("s", J, "18:00:00", "23:00:00");
    expect(etatPointage([midi, soir], J, "17:50", V).shift?.id).toBe("s");
    expect(etatPointage([midi, soir], J, "10:05", V).shift?.id).toBe("m");
    const fait = { ...midi, heures_reelles_debut: "10:00:00", heures_reelles_fin: "14:35:00" };
    expect(etatPointage([fait, soir], J, "14:40", V)).toMatchObject({ action: "arrivee", shift: { id: "s" } });
  });
  it("ignore les brouillons et ne touche pas un service validé", () => {
    expect(etatPointage([s("b", J, "09:00:00", "12:00:00", { statut: "brouillon" })], J, "09:00", V).action).toBeNull();
    const v = etatPointage([s("v", J, "09:00:00", "12:00:00", { statut: "validé", heures_reelles_debut: "09:00:00", heures_reelles_fin: "12:00:00" })], J, "12:05", V);
    expect(v.action).toBeNull(); expect(v.message).toContain("terminé");
  });
  it("garde ouvert le service de la veille qui passe minuit", () => {
    const nuit = s("n", V, "18:30:00", "00:30:00", { heures_reelles_debut: "18:25:00" });
    expect(etatPointage([nuit], J, "00:40", V)).toMatchObject({ action: "depart", shift: { id: "n" } });
    expect(etatPointage([nuit], J, "09:00", V).action).toBeNull();
  });
  it("dit quand tout est pointé", () => {
    const e = etatPointage([s("a", J, "09:30:00", "14:15:00", { heures_reelles_debut: "09:28:00", heures_reelles_fin: "14:20:00" })], J, "15:00", V);
    expect(e.action).toBeNull(); expect(e.message).toContain("14:20");
  });
  it("calcule l'écart, y compris autour de minuit", () => {
    expect(ecartPointage("09:30", "09:42")).toBe(12);
    expect(ecartPointage("09:30", "09:20")).toBe(-10);
    expect(ecartPointage("00:30", "23:50")).toBe(-40);
  });
  it("donne le jour et la veille de Paris", () => {
    const m = maintenantParis(new Date("2026-12-18T23:30:00Z"));
    expect(m).toEqual({ jour: "2026-12-19", heure: "00:30", veille: "2026-12-18" });
  });
});
