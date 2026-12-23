import { describe, expect, it } from "vitest";
import { autrePeriode, borner, creditRepos, historique, joursPris, soldeRepos, type Mouvement } from "@/lib/planning/reposCompensateur";

const m = (o: Partial<Mouvement>): Mouvement => ({ id: "m", employe_id: "e", nature: "acquis", heures: 0, date_effet: "2026-12-31", periode_du: null, periode_au: null, ...o });
const AUCUN = new Set<number>();

describe("repos compensateur", () => {
  it("une heure mise en repos donne l'heure plus sa majoration", () => {
    expect(creditRepos({ hs25: 4 })).toBe(5);
    expect(creditRepos({ hs10: 4, hs20: 1, hs50: 2 })).toBe(8.6);
    expect(creditRepos({})).toBe(0);
  });

  it("on ne met jamais en repos plus que les heures supplémentaires de la période", () => {
    expect(borner({ hs25: 9, hs50: -2, hs10: "abc" }, { hs10: 3, hs20: 0, hs25: 4, hs50: 1 })).toEqual({ hs10: 0, hs20: 0, hs25: 4, hs50: 0 });
    expect(borner(null, { hs10: 3, hs20: 0, hs25: 0, hs50: 0 })).toEqual({ hs10: 0, hs20: 0, hs25: 0, hs50: 0 });
  });

  it("le compteur n'existe pas tant qu'aucun mouvement n'est saisi", () => {
    expect(soldeRepos([], [{ jour: "2026-12-10", heures: 7 }], "2026-12-31")).toBeNull();
    expect(soldeRepos([m({ nature: "initial", heures: 49.2, date_effet: "2026-12-11" })], [], "2026-12-01")).toBeNull();
  });

  it("solde = départ + acquis + corrections - repos pris après le départ", () => {
    const mouvements = [
      m({ id: "a", nature: "initial", heures: 49.2, date_effet: "2026-12-11" }),
      m({ id: "b", nature: "acquis", heures: 5, date_effet: "2026-12-31", periode_du: "2026-12-01", periode_au: "2026-12-31" }),
      m({ id: "c", nature: "correction", heures: -1.2, date_effet: "2026-12-20" }),
    ];
    const prises = [{ jour: "2026-12-10", heures: 7 }, { jour: "2026-12-11", heures: 7 }, { jour: "2026-12-18", heures: 7 }, { jour: "2027-01-04", heures: 7 }];
    // les 10 et 11 décembre sont déjà dans le solde repris ; le 4 janvier n'est pas encore passé
    expect(soldeRepos(mouvements, prises, "2026-12-31")).toBe(46);
    expect(soldeRepos(mouvements, prises, "2026-12-19")).toBe(42.2);
    expect(soldeRepos(mouvements, prises, "2027-01-31")).toBe(39);
  });

  it("repos pris : heures saisies réparties, sinon une journée de contrat, hors jours de fermeture", () => {
    expect(joursPris({ date_debut: "2026-12-14", date_fin: "2026-12-15" }, 35, 5, AUCUN)).toEqual([{ jour: "2026-12-14", heures: 7 }, { jour: "2026-12-15", heures: 7 }]);
    expect(joursPris({ date_debut: "2026-12-14", date_fin: "2026-12-15", heures: 5 }, 35, 5, AUCUN)).toEqual([{ jour: "2026-12-14", heures: 2.5 }, { jour: "2026-12-15", heures: 2.5 }]);
    // lundi 14 fermé (1 = lundi)
    expect(joursPris({ date_debut: "2026-12-14", date_fin: "2026-12-15" }, 39, 5, new Set([1]))).toEqual([{ jour: "2026-12-15", heures: 7.8 }]);
  });

  it("une période déjà répartie autrement est repérée", () => {
    const mouvements = [m({ periode_du: "2026-12-01", periode_au: "2026-12-31", heures: 5 })];
    expect(autrePeriode(mouvements, "2026-12-01", "2026-12-31")).toBeNull();
    expect(autrePeriode(mouvements, "2026-12-15", "2027-01-15")?.heures).toBe(5);
    expect(autrePeriode(mouvements, "2027-01-01", "2027-01-31")).toBeNull();
  });

  it("historique du plus récent au plus ancien, repos pris en négatif", () => {
    const mouvements = [m({ id: "a", nature: "initial", heures: 49.2, date_effet: "2026-12-11" })];
    const h = historique(mouvements, [{ date_debut: "2026-12-18", date_fin: "2026-12-18", prises: [{ jour: "2026-12-18", heures: 7 }] }, { date_debut: "2026-12-01", date_fin: "2026-12-01", prises: [{ jour: "2026-12-01", heures: 7 }] }]);
    expect(h.map((l) => [l.libelle, l.heures])).toEqual([["Repos pris le 18/12/2026", -7], ["Solde de départ", 49.2]]);
  });
});
