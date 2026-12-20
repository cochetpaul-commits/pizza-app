import { describe, expect, it } from "vitest";
import { mouvementsDuMois, suiviSemaine, totauxSuivi } from "../planning/suivi";
import type { ShiftPlan } from "../planning/semaine";

const s = (date: string, debut: string, fin: string, statut = "publié", extra: Partial<ShiftPlan> = {}): ShiftPlan => ({ id: `${date}${debut}${extra.employe_id ?? ""}`, employe_id: "e1", poste_id: null, date, heure_debut: debut, heure_fin: fin, pause_minutes: 30, note: null, statut, ...extra });

describe("tableau de bord de la semaine", () => {
  const shifts = [
    s("2026-12-14", "10:00", "14:30"),
    s("2026-12-14", "18:00", "23:00", "validé", { heures_reelles_debut: "18:00", heures_reelles_fin: "23:30" }),
    s("2026-12-15", "10:00", "14:30", "brouillon", { employe_id: "e2" }),
  ];
  const jours = suiviSemaine("2026-12-14", shifts, [{ employe_id: "e3", date_debut: "2026-12-15", date_fin: "2026-12-16", statut: "valide" }, { employe_id: "e4", date_debut: "2026-12-15", date_fin: "2026-12-15", statut: "refuse" }], { "2026-12-14": 900, "2026-12-16": 500 });

  it("compte les heures réelles d'un service validé et les heures planifiées sinon", () => {
    expect(jours).toHaveLength(7);
    expect(jours[0]).toMatchObject({ date: "2026-12-14", heures: 9, heuresValidees: 5, services: 2, ca: 900, productivite: 100 });
    expect(jours[6].date).toBe("2026-12-20");
  });

  it("laisse la productivité vide sans vente connue ou sans heures", () => {
    expect(jours[1]).toMatchObject({ heures: 4, ca: null, productivite: null, absents: 1 });
    expect(jours[2]).toMatchObject({ heures: 0, ca: 500, productivite: null, absents: 1 });
  });

  it("calcule la productivité et le poids de l'équipe sur les seuls jours vendus", () => {
    const t = totauxSuivi(jours, 20);
    expect(t).toMatchObject({ heures: 13, heuresValidees: 5, ca: 1400, cout: 260, absences: 2 });
    expect(t.productivite).toBe(155.6); // 1400 € pour 9 h (lundi), le mardi sans vente ne compte pas
    expect(t.ratio).toBe(12.9); // 9 h × 20 € = 180 € pour 1400 €
  });

  it("ne donne ni chiffre d'affaires ni ratio sans aucune vente", () => {
    const t = totauxSuivi(suiviSemaine("2026-12-14", shifts, [], {}), 20);
    expect(t).toMatchObject({ ca: null, productivite: null, ratio: null, cout: 260 });
  });
});

describe("entrées et sorties du mois", () => {
  it("prend le premier contrat pour l'entrée et la dernière fin pour la sortie", () => {
    const m = mouvementsDuMois([
      { employe_id: "a", date_debut: "2026-12-07", date_fin: null },
      { employe_id: "b", date_debut: "2025-03-01", date_fin: "2026-06-30" }, { employe_id: "b", date_debut: "2026-12-01", date_fin: null }, // avenant : pas une entrée
      { employe_id: "c", date_debut: "2026-09-01", date_fin: "2026-12-11" },
      { employe_id: "d", date_debut: "2026-01-01", date_fin: "2026-12-31" }, { employe_id: "d", date_debut: "2027-01-01", date_fin: null }, // renouvelé : pas une sortie
    ], "2026-12");
    expect(m.entrees).toEqual([{ employe_id: "a", date: "2026-12-07" }]);
    expect(m.sorties).toEqual([{ employe_id: "c", date: "2026-12-11" }]);
  });
});
