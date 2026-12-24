import { describe, expect, it } from "vitest";
import { lireAssises, suivreAssise, tempsATable } from "@/lib/reservationsAssises";
import { lignesInfo } from "@/lib/reservationsSurTable";

// 19:00 UTC en décembre : 20:00 à Paris
const T = new Date("2026-12-24T19:00:00.000Z"), JOUR = "2026-12-24";
describe("l'heure d'installation", () => {
  it("notée au premier passage à table, gardée à l'addition et au retour, effacée si on revient avant", () => {
    const a = suivreAssise({}, { id: "x", jour: JOUR, statut: "assise" }, T)!;
    expect(a).toEqual({ x: T.toISOString() });
    for (const statut of ["assise", "addition", "terminee"] as const) expect(suivreAssise(a, { id: "x", jour: JOUR, statut }, new Date("2026-12-24T20:00:00Z"))).toBeNull();
    for (const statut of ["arrivee", "confirmee", "annulee", "no_show"] as const) expect(suivreAssise({ ...a, y: "z" }, { id: "x", jour: JOUR, statut }, T)).toEqual({ y: "z" });
    expect(suivreAssise({}, { id: "x", jour: JOUR, statut: "arrivee" }, T)).toBeNull();
  });
  it("le jour même, ou la nuit qui suit ; la correction d'un autre jour ne note rien", () => {
    expect(suivreAssise({}, { id: "x", jour: "2026-12-23", statut: "assise" }, T)).toBeNull();
    expect(suivreAssise({}, { id: "x", jour: "2026-12-25", statut: "assise" }, T)).toBeNull();
    expect(suivreAssise({}, { id: "x", jour: JOUR, statut: "assise" }, new Date("2026-12-24T23:30:00Z"))).not.toBeNull();
  });
  it("oubliée après 36 heures, valeurs illisibles écartées", () => {
    expect(lireAssises({ a: T.toISOString(), b: "2026-12-20T19:00:00Z", c: 3, d: "?" }, T)).toEqual({ a: T.toISOString() });
    for (const x of [null, [], "x"]) expect(lireAssises(x, T)).toEqual({});
  });
});
it("le temps à table : minutes, heures, passage de minuit, horloge en retard, oubli", () => {
  const r = { statut: "assise" as const, assise_le: T.toISOString() }, a = (jour: string, heure: string) => tempsATable(r, { jour, heure });
  expect([a(JOUR, "20:12"), a(JOUR, "21:36"), a("2026-12-25", "00:05"), a(JOUR, "19:58"), a("2026-12-25", "12:00")]).toEqual(["12 min", "1h36", "4h05", "0 min", null]);
  expect(tempsATable({ ...r, statut: "terminee" }, { jour: JOUR, heure: "21:00" })).toBeNull();
  expect(tempsATable({ statut: "assise", assise_le: null }, { jour: JOUR, heure: "21:00" })).toBeNull();
  expect(lignesInfo({ heure: "20:00", couverts: 4 }, 100, 1, 10, "1h36")).toEqual(["1h36 · 4 p"]);
});
