import { describe, expect, it } from "vitest";
import { frequenceClient, moisAvant } from "@/lib/reservationsFrequence";

const J = "2027-12-15";
const f = (jours: string[], x: Partial<Parameters<typeof frequenceClient>[0]> = {}) => frequenceClient({ jours, importees: 0, importeLe: null, aujourdhui: J, ...x });
// Une date par trimestre à rebours : le dernier, puis les trois d'avant, puis plus d'un an
const T1 = "2027-11-01", T1B = "2027-12-01", T2 = "2027-08-01", T3 = "2027-05-01", T4 = "2027-01-20", VIEUX = "2026-10-01";

describe("frequenceClient : les règles du document de l'ancien outil", () => {
  it("client connu du seul cahier", () => {
    expect(f([])).toBe("nouveau");
    expect(f([T1])).toBe("recent");
    expect(f([T1, T1B])).toBe("tres_regulier");
    expect(f([T1, T3])).toBe("tres_regulier");
    expect(f([T1, T2, T4])).toBe("habitue");
    expect(f([T2, T3, T4])).toBe("tres_regulier");
    expect(f([T2, T4])).toBe("regulier");
    expect(f([T3, T3])).toBe("a_reconquerir");
    expect(f([VIEUX])).toBe("perdu");
    expect(f([], { avant: true })).toBe("perdu");
  });
  it("la venue du jour ne compte pas encore, et un retour après plus d'un an n'est pas une première fois", () => {
    expect(f([J])).toBe("nouveau");
    expect(f([T1, VIEUX])).toBeNull();
  });
});

describe("frequenceClient : un client importé, dont les visites n'ont pas de date", () => {
  const importe = { importees: 30, importeLe: "2027-12-10T10:00:00Z" };
  it("rien tant qu'on ne peut pas savoir : ni « Récent » ni « Perdu » à tort", () => {
    expect(f([], importe)).toBeNull();
    expect(f(["2027-12-12"], importe)).toBeNull();
  });
  it("dès que c'est sûr, le tag sort", () => {
    expect(f([T1, T1B], importe)).toBe("tres_regulier");
    expect(f([T1, T2, T3], importe)).toBe("habitue");
    expect(f([], { importees: 30, importeLe: "2026-12-01" })).toBe("perdu");
    expect(f([T2, T3], { importees: 30, importeLe: "2026-12-01" })).toBe("regulier");
    // Repris il y a plus de trois mois, sans date connue : trois tags restent possibles
    expect(f([T2], { importees: 5, importeLe: "2027-07-01" })).toBeNull();
  });
});

it("moisAvant : le même jour, ou le dernier du mois", () => {
  expect(moisAvant("2027-05-31", 3)).toBe("2027-02-28");
  expect(moisAvant("2027-01-15", 12)).toBe("2026-01-15");
  expect(moisAvant("2027-02-10", 3)).toBe("2026-11-10");
});
