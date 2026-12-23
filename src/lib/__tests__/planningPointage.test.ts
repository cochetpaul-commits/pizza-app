import { describe, it, expect } from "vitest";
import { etatPointage, finProvisoire, retardACommenter, ecartPointage, maintenantParis, type ShiftPointage } from "@/lib/planning/pointage";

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

import { distanceMetres, normaliserReglagePointage, positionAcceptee } from "@/lib/planning/pointage";
describe("contrôle de position", () => {
  const resto = { lat: 48.6361, lng: -2.0265, rayon: 150 };
  it("mesure une distance en mètres", () => {
    expect(distanceMetres(resto, resto)).toBe(0);
    const d = distanceMetres(resto, { lat: 48.6370, lng: -2.0265 });
    expect(d).toBeGreaterThan(95); expect(d).toBeLessThan(105);
  });
  it("accepte sur place, refuse à distance, tolère une imprécision plafonnée", () => {
    expect(positionAcceptee(resto, 48.6362, -2.0266, 10).ok).toBe(true);
    expect(positionAcceptee(resto, 48.6500, -2.0265, 10).ok).toBe(false);
    // à environ 220 m : refusé avec une bonne précision, accepté si le téléphone annonce 80 m d'imprécision
    expect(positionAcceptee(resto, 48.6381, -2.0265, 5).ok).toBe(false);
    expect(positionAcceptee(resto, 48.6381, -2.0265, 80).ok).toBe(true);
    // une imprécision énorme ne sert pas de passe-droit
    expect(positionAcceptee(resto, 48.6500, -2.0265, 5000).ok).toBe(false);
  });
  it("lit le réglage enregistré", () => {
    expect(normaliserReglagePointage(null)).toBeNull();
    expect(normaliserReglagePointage({ lat: "x", lng: 2 })).toBeNull();
    expect(normaliserReglagePointage({ lat: 48.6, lng: -2 })).toEqual({ lat: 48.6, lng: -2, rayon: 150 });
    expect(normaliserReglagePointage({ lat: 48.6, lng: -2, rayon: 300 })?.rayon).toBe(300);
  });

describe("pointage sans service prévu", () => {
  it("reste refusé par défaut, proposé quand le réglage l'autorise", () => {
    expect(etatPointage([], "2027-01-05", "10:02", "2027-01-04").action).toBeNull();
    const e = etatPointage([], "2027-01-05", "10:02", "2027-01-04", true);
    expect(e.action).toBe("arrivee");
    expect(e.shift).toBeNull();
  });
  it("pose une fin provisoire quatre heures après l'arrivée", () => {
    expect(finProvisoire("10:02")).toBe("14:02");
    expect(finProvisoire("21:30")).toBe("01:30");
  });
});

describe("commentaire à l'arrivée en retard", () => {
  it("se demande au-delà de la tolérance, et de cinq minutes au moins", () => {
    expect(retardACommenter("09:30:00", "09:35", 0)).toBe(false);
    expect(retardACommenter("09:30:00", "09:36", 0)).toBe(true);
    expect(retardACommenter("09:30:00", "09:40", 10)).toBe(false);
    expect(retardACommenter("09:30:00", "09:41", 10)).toBe(true);
    expect(retardACommenter("09:30:00", "09:10", 0)).toBe(false);
  });
});
});
