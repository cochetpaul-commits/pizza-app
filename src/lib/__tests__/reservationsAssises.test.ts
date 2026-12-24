import { describe, expect, it } from "vitest";
import { lireAssises, suivreAssise, tempsATable } from "@/lib/reservationsAssises";
import type { StatutResa } from "@/lib/reservations";
import { lignesInfo } from "@/lib/reservationsSurTable";

// 19:00 UTC en décembre : 20:00 à Paris
const T = new Date("2026-12-24T19:00:00.000Z"), JOUR = "2026-12-24";
describe("l'heure d'installation", () => {
  const vers = (statut: StatutResa, avant: StatutResa | null, reprise = false, jour = JOUR) => ({ id: "x", jour, statut, avant, reprise });
  it("notée au passage à « Assis », gardée ensuite, notée de nouveau si on repart d'avant", () => {
    for (const avant of ["arrivee", "confirmee", null] as const) expect(suivreAssise({}, vers("assise", avant), T)).toEqual({ x: T.toISOString() });
    for (const avant of ["assise", "addition", "terminee"] as const) expect(suivreAssise({ x: "avant" }, vers("assise", avant), T)).toBeNull();
    expect(suivreAssise({ x: "avant" }, vers("assise", "arrivee"), T)).toEqual({ x: T.toISOString() });
  });
  it("un mauvais appui repris ne remet pas le temps à zéro, et l'addition ne l'invente pas", () => {
    for (const s of ["arrivee", "annulee", "no_show", "terminee", "addition"] as const) expect(suivreAssise({ x: "avant" }, vers(s, "assise"), T)).toBeNull();
    expect(suivreAssise({ x: "avant" }, vers("assise", "no_show", true), T)).toBeNull();
    expect(suivreAssise({}, vers("addition", "arrivee"), T)).toBeNull();
  });
  it("le jour même, ou la nuit qui suit ; la correction d'un autre jour ne note rien", () => {
    expect(suivreAssise({}, vers("assise", "arrivee", false, "2026-12-23"), T)).toBeNull();
    expect(suivreAssise({}, vers("assise", "arrivee", false, "2026-12-25"), T)).toBeNull();
    expect(suivreAssise({}, vers("assise", "arrivee"), new Date("2026-12-24T23:30:00Z"))).not.toBeNull();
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
