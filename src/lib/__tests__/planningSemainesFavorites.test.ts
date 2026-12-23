import { describe, it, expect } from "vitest";
import { appliquerSemaine, normaliserSemainesFavorites, resumeSemaine, semaineDepuisShifts } from "@/lib/planning/semainesFavorites";
import type { ShiftPlan } from "@/lib/planning/semaine";

const L = "2026-12-14"; // lundi
const s = (date: string, debut: string, fin: string, plus: Partial<ShiftPlan> = {}): ShiftPlan => ({ id: date + debut, employe_id: "e", poste_id: "q1", date, heure_debut: debut, heure_fin: fin, pause_minutes: 30, note: null, statut: "publié", ...plus } as ShiftPlan);

describe("semaines favorites", () => {
  const fav = semaineDepuisShifts("Semaine chaud", [s("2026-12-14", "09:30:00", "14:30:00"), s("2026-12-14", "18:00:00", "23:00:00"), s("2026-12-16", "09:30:00", "14:30:00", { repas: ["AN"] }), s("2026-12-21", "09:00:00", "12:00:00")], L)!;
  it("garde la semaine d'une personne, sans les autres semaines", () => {
    expect(fav.shifts.map((x) => `${x.jour} ${x.debut}`)).toEqual(["0 09:30", "0 18:00", "2 09:30"]);
    expect(fav.shifts[2].repas).toEqual(["AN"]);
    expect(resumeSemaine(fav)).toBe("2 jours · 13 h 30");
    expect(semaineDepuisShifts("Vide", [], L)).toBeNull();
  });
  it("s'applique à une autre semaine", () => {
    const r = appliquerSemaine(fav, "2026-12-21", { fermes: new Set(), absent: () => false, existants: [] });
    expect(r.creations.map((x) => `${x.date} ${x.heure_debut}`)).toEqual(["2026-12-21 09:30:00", "2026-12-21 18:00:00", "2026-12-23 09:30:00"]);
    expect(r.sautes).toEqual([]);
  });
  it("saute les jours fermés, les absences et ce qui chevauche, sans rien écraser", () => {
    const r = appliquerSemaine(fav, "2026-12-21", { fermes: new Set([3]), absent: () => false, existants: [{ date: "2026-12-21", heure_debut: "10:00:00", heure_fin: "15:00:00" }] });
    expect(r.creations.map((x) => `${x.date} ${x.heure_debut}`)).toEqual(["2026-12-21 18:00:00"]);
    expect(r.sautes).toEqual([{ date: "2026-12-21", raison: "déjà planifié" }, { date: "2026-12-23", raison: "fermé" }]);
    expect(appliquerSemaine(fav, "2026-12-21", { fermes: new Set(), absent: (d) => d === "2026-12-23", existants: [] }).sautes).toEqual([{ date: "2026-12-23", raison: "absence" }]);
  });
  it("écarte les modèles illisibles", () => {
    expect(normaliserSemainesFavorites([{ nom: "", shifts: [{ jour: 0, debut: "09:00", fin: "12:00" }] }, { nom: "X", shifts: [{ jour: 9, debut: "09:00", fin: "12:00" }] }, "n'importe quoi"])).toEqual([]);
    expect(normaliserSemainesFavorites(null)).toEqual([]);
  });
});
