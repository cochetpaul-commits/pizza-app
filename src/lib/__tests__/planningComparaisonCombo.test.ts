import { describe, expect, it } from "vitest";
import { comparer, semaineIso, type EntreeAppli, type EntreeCombo } from "../planning/comparaisonCombo";

const c = (v: Partial<EntreeCombo>): EntreeCombo => ({ cle: v.employe_id ?? "x", nom: "Combo", employe_id: null, contrat: 35, planifie: 35, absenceJours: 0, absenceHeuresSaisies: null, ...v });
const a = (v: Partial<EntreeAppli>): EntreeAppli => ({ employe_id: "e1", nom: "Appli", contrat: 35, planifie: 35, absenceJours: 0, absenceHeures: 0, absenceHeuresSaisies: null, ecart: 0, ...v });

describe("comparaison Combo / appli", () => {
  it("ne signale rien quand tout concorde", () => {
    const r = comparer([c({ employe_id: "e1" })], [a({})]);
    expect(r.identiques).toBe(1);
    expect(r.differents).toBe(0);
    expect(r.lignes[0].nom).toBe("Appli");
  });

  it("signale contrat, planifié, absence et heures saisies", () => {
    const r = comparer(
      [c({ employe_id: "e1", contrat: 39, planifie: 32.5, absenceJours: 1, absenceHeuresSaisies: 7.5 })],
      [a({ contrat: 35, planifie: 30, absenceJours: 2, absenceHeures: 14 })],
    );
    expect(r.differents).toBe(1);
    expect(r.lignes[0].differences).toHaveLength(4);
    expect(r.lignes[0].differences[0]).toContain("Contrat");
    expect(r.lignes[0].differences[3]).toContain("saisies dans Combo");
  });

  it("liste les personnes présentes d'un seul côté, les écarts en premier", () => {
    const r = comparer(
      [c({ employe_id: "e1" }), c({ cle: "combo:Chiara", nom: "Chiara Rossi", employe_id: null })],
      [a({}), a({ employe_id: "e2", nom: "Zoé", planifie: 8 }), a({ employe_id: "e3", nom: "Sans rien", planifie: 0 })],
    );
    expect(r.lignes.map((l) => l.nom)).toEqual(["Chiara Rossi", "Zoé", "Appli"]);
    expect(r.differents).toBe(2);
  });

  it("ignore une personne sans shift ni absence des deux côtés", () => {
    expect(comparer([c({ employe_id: "e1", planifie: 0 })], [a({ planifie: 0 })]).lignes).toHaveLength(0);
  });

  it("donne la semaine ISO au format de Combo", () => {
    expect(semaineIso("2026-12-14")).toBe("2026-W51");
    expect(semaineIso("2026-12-28")).toBe("2026-W53");
    expect(semaineIso("2027-01-04")).toBe("2027-W01");
  });
});
