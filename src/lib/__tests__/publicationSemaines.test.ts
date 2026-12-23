import { describe, expect, it } from "vitest";
import { lundisSuivants, resumerSemaines } from "@/lib/planning/publicationSemaines";

const s = (id: string, employe_id: string, date: string, statut: string) => ({ id, employe_id, date, statut });
const equipes = new Map([["e1", "Cuisine"], ["e2", "Salle"]]);
const shifts = [
  s("a", "e1", "2026-12-28", "brouillon"), s("b", "e1", "2027-01-03", "publié"), s("c", "e2", "2026-12-29", "brouillon"),
  s("d", "e2", "2027-01-04", "brouillon"), s("e", "e1", "2027-01-05", "validé"), s("f", "e9", "2026-12-30", "brouillon"),
];

describe("publication sur plusieurs semaines", () => {
  it("donne les lundis qui se suivent", () => {
    expect(lundisSuivants("2026-12-28", 3)).toEqual(["2026-12-28", "2027-01-04", "2027-01-11"]);
  });
  it("range chaque service dans sa semaine, dimanche compris", () => {
    const r = resumerSemaines(shifts, lundisSuivants("2026-12-28", 2), equipes, new Set(["Cuisine", "Salle"]), false);
    expect(r[0]).toEqual({ lundi: "2026-12-28", aPublier: ["a", "c"], publies: ["b"], valides: 0 });
    expect(r[1]).toEqual({ lundi: "2027-01-04", aPublier: ["d"], publies: [], valides: 1 });
  });
  it("ne garde que les équipes cochées", () => {
    const r = resumerSemaines(shifts, ["2026-12-28"], equipes, new Set(["Cuisine"]), false);
    expect(r[0].aPublier).toEqual(["a"]);
    expect(r[0].publies).toEqual(["b"]);
  });
  it("une personne sans équipe connue n'est prise que si on le demande", () => {
    expect(resumerSemaines(shifts, ["2026-12-28"], equipes, new Set(["Cuisine", "Salle"]), true)[0].aPublier).toEqual(["a", "c", "f"]);
    expect(resumerSemaines(shifts, ["2026-12-28"], equipes, new Set(["Salle"]), false)[0].aPublier).toEqual(["c"]);
  });
  it("un service validé n'est ni publié ni dépublié", () => {
    const r = resumerSemaines(shifts, ["2027-01-04"], equipes, new Set(["Cuisine"]), false)[0];
    expect(r.aPublier).toEqual([]);
    expect(r.publies).toEqual([]);
    expect(r.valides).toBe(1);
  });
});
