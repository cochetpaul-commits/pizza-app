import { describe, it, expect } from "vitest";
import { heureJournal, parJour, phraseJournal } from "@/lib/planning/journal";

const etat = { date: "2026-12-17", debut: "18:15:00", fin: "23:00:00", pause: 30, reel_debut: null, reel_fin: null, reel_pause: null };

describe("journal d'activité", () => {
  it("raconte une validation, une correction et une suppression de service", () => {
    expect(phraseJournal({ action: "service_valide", detail: { avant: etat, apres: { ...etat, reel_debut: "18:15:00", reel_fin: "23:25:00", reel_pause: 30 } } }, "Théo Poulard"))
      .toEqual({ titre: "Service validé pour Théo Poulard", precision: "17/12 · prévu 18:15 – 23:00 · retenu 18:15 – 23:25 (pause 30 mn)" });
    expect(phraseJournal({ action: "service_publie_modifie", detail: { avant: etat, apres: { ...etat, fin: "23:45:00" } } }, null))
      .toEqual({ titre: "Service publié modifié", precision: "17/12 18:15 – 23:00 → 17/12 18:15 – 23:45" });
    expect(phraseJournal({ action: "service_supprime", detail: { avant: etat, statut: "validé" } }, "Théo").titre).toBe("Service validé supprimé pour Théo");
  });
  it("raconte une publication, une absence et un contrat sans montrer de salaire", () => {
    expect(phraseJournal({ action: "planning_publie", detail: { lundi: "2026-12-14", services: 42, prevenus: 1, partiel: true } }, null))
      .toEqual({ titre: "Planning publié (une équipe)", precision: "Semaine du 14/12 · 42 services · 1 personne prévenue" });
    expect(phraseJournal({ action: "absence_creee", detail: { apres: { type: "retard", du: "2026-12-17", au: "2026-12-17", heures: 0.5, statut: "valide" } } }, "Rémy"))
      .toEqual({ titre: "Retard ajouté(e) pour Rémy", precision: "le 17/12 · 0,5 h" });
    expect(phraseJournal({ action: "contrat_modifie", detail: { type: "CDI", champs: ["heures_semaine", "remuneration"] } }, "Rémy"))
      .toEqual({ titre: "Contrat modifié de Rémy", precision: "heures par semaine, rémunération" });
    expect(phraseJournal({ action: "inconnue", detail: null }, null).titre).toBe("inconnue");
  });
  it("regroupe par jour à l'heure de Paris", () => {
    expect(heureJournal("2026-12-18T22:30:00Z")).toBe("23:30");
    const g = parJour([{ created_at: "2026-12-18T23:30:00Z" }, { created_at: "2026-12-18T23:05:00Z" }, { created_at: "2026-12-18T21:00:00Z" }]);
    expect(g.map((x) => x.lignes.length)).toEqual([2, 1]);
    expect(g[0].jour).toContain("19 décembre");
  });
  it("dit quand un planning a été publié malgré une alerte bloquante", () => {
    const l = phraseJournal({ action: "planning_publie", detail: { lundi: "2026-12-14", services: 3, prevenus: 2, alertes_forcees: ["Jacques Tessier (Amplitude 14 h)"] } }, null);
    expect(l.precision).toContain("publié malgré 1 alerte bloquante : Jacques Tessier (Amplitude 14 h)");
  });
});
