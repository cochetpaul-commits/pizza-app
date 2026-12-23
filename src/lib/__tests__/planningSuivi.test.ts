import { describe, expect, it } from "vitest";
import { coutParContrat, mouvementsDuMois, paieDesMois, suiviSemaine, tauxParPersonne, totauxSuivi } from "../planning/suivi";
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

describe("coût de l'équipe par contrat", () => {
  const c = (employe_id: string, remuneration: number | null, heures_semaine: number | null, extra: object = {}) => ({ employe_id, remuneration, heures_semaine, jours_semaine: 5, mesure_temps: "heures", actif: true, date_debut: "2026-01-01", ...extra });
  const taux = tauxParPersonne([
    c("e1", 2600, 39), // 2600 × 1,35 / 169 h = 20,77 € de l'heure
    c("e1", 9999, 10, { actif: false, date_debut: "2020-01-01" }), // ancien contrat : ignoré
    c("e2", 4000, 39, { mesure_temps: "forfait_jour" }), // 5400 / 21,67 jours = 249,23 € par jour
    c("e3", null, 35), c("e4", 2000, 0),
  ], 35);

  it("tire le taux chargé du brut mensuel du contrat actif", () => {
    expect(Math.round((taux.e1 as { horaire: number }).horaire * 100) / 100).toBe(20.77);
    expect(Math.round((taux.e2 as { jour: number }).jour * 100) / 100).toBe(249.23);
    expect(taux.e3).toBeUndefined();
    expect(taux.e4).toBeUndefined();
  });

  it("compte chaque heure au taux de la personne, le forfait à la journée et les autres au taux moyen", () => {
    const shifts = [s("2026-12-14", "10:00", "14:30"), s("2026-12-14", "10:00", "14:30", "publié", { employe_id: "e2" }), s("2026-12-14", "18:00", "22:30", "publié", { employe_id: "e2" }), s("2026-12-15", "10:00", "14:30", "publié", { employe_id: "e3" })];
    const r = coutParContrat(shifts, taux, 10);
    expect(Math.round(r.parJour["2026-12-14"])).toBe(332); // 4 h × 20,77 + une seule journée de forfait
    expect(r.parJour["2026-12-15"]).toBe(40);
    expect(r.auTauxMoyen).toEqual(["e3"]);
    const t = totauxSuivi(suiviSemaine("2026-12-14", shifts, [], { "2026-12-14": 1000 }), 10, r.parJour);
    expect(t.cout).toBe(372);
    expect(t.ratio).toBe(33.2); // le mardi sans vente ne compte pas dans le ratio
  });
});

describe("paie réelle des mois", () => {
  it("ne donne un poids que si la paie et les ventes du mois sont connues", () => {
    expect(paieDesMois(["2026-09", "2026-10", "2026-11"], { "2026-09": 30500.4, "2026-10": 0, "2026-11": 29000 }, { "2026-09": 100000, "2026-10": 90000 }, "2027-01")).toEqual([
      { mois: "2026-09", masse: 30500, ca: 100000, ratio: 30.5, partielle: false },
      { mois: "2026-10", masse: null, ca: 90000, ratio: null, partielle: false },
      { mois: "2026-11", masse: 29000, ca: null, ratio: null, partielle: false },
    ]);
  });
});

describe("paie en cours d'écriture", () => {
  it("marque partielle la paie dont le mois d'écriture n'est pas fini", () => {
    const r = paieDesMois(["2026-10", "2026-11", "2026-12"], { "2026-10": 39000, "2026-11": 14000 }, { "2026-10": 120000, "2026-11": 110000, "2026-12": 60000 }, "2026-12");
    expect(r[0]).toMatchObject({ ratio: 32.5, partielle: false });
    expect(r[1]).toMatchObject({ masse: 14000, ratio: null, partielle: true });
    expect(r[2]).toMatchObject({ masse: null, partielle: false });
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
