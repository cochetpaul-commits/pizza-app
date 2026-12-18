import { describe, expect, it } from "vitest";
import { horairesParDefaut, joursFermes, normaliserHoraires, normaliserShiftsTypes, resumeJour, serviceValide } from "@/lib/planning/config";

describe("configuration du planning", () => {
  it("part des jours de fermeture connus", () => {
    const h = horairesParDefaut([0, 6]);
    expect(h[6].ouvert).toBe(false);
    expect(h[1].services.map((s) => s.nom)).toEqual(["Midi", "Soir"]);
    expect(joursFermes(h)).toEqual([0, 6]);
  });
  it("remet en forme une valeur enregistrée et écarte les services invalides", () => {
    const h = normaliserHoraires({ 1: { ouvert: true, services: [{ nom: "Midi", debut: "11:30", fin: "14:00" }, { nom: "", debut: "19:00", fin: "22:00" }, { nom: "Soir", debut: "25:00", fin: "22:00" }] }, 2: { ouvert: false, services: [] } }, []);
    expect(h[1].services).toEqual([{ nom: "Midi", debut: "11:30", fin: "14:00" }]);
    expect(h[2].ouvert).toBe(false);
    expect(h[3].ouvert).toBe(true);
    expect(joursFermes(h)).toEqual([2]);
    expect(normaliserHoraires(null, [0])[0].ouvert).toBe(false);
  });
  it("valide un service et résume une journée", () => {
    expect(serviceValide({ nom: "Midi", debut: "12:00", fin: "12:00" })).toBe(false);
    expect(resumeJour({ ouvert: true, services: [{ nom: "Midi", debut: "12:00", fin: "14:30" }] })).toBe("Midi 12:00 – 14:30");
    expect(resumeJour({ ouvert: false, services: [] })).toBe("Fermé");
  });
  it("ne garde que les shifts types complets", () => {
    expect(normaliserShiftsTypes([{ nom: "Midi cuisine", debut: "09:30", fin: "14:15", equipe: "Cuisine" }, { nom: "x", debut: "", fin: "" }, null])).toEqual([{ nom: "Midi cuisine", debut: "09:30", fin: "14:15", equipe: "Cuisine", poste_id: null, pause: null, pauses: [], repas: [] }]);
    expect(normaliserShiftsTypes("x")).toEqual([]);
  });
});
