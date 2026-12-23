import { describe, expect, it } from "vitest";
import { deplacerDansOrdre, joursCalendaires, libelleJours, normaliserOrdre, segmentsAbsence, trierSelonOrdre } from "@/lib/planning/grille";

const semaine = ["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25", "2026-12-26", "2026-12-27"];
const a = (id: string, du: string, au: string, statut = "valide", employe_id = "e1") => ({ id, employe_id, date_debut: du, date_fin: au, statut, type: "CP" });

describe("grille du planning", () => {
  it("compte les jours de calendrier", () => {
    expect(joursCalendaires(a("x", "2026-12-24", "2026-12-24"))).toBe(1);
    expect(joursCalendaires(a("x", "2026-12-24", "2026-12-27"))).toBe(4);
    expect(libelleJours(1)).toBe("1 jour");
    expect(libelleJours(2.5)).toBe("2,5 jours");
  });
  it("fait une seule bande pour plusieurs jours d'affilée", () => {
    const s = segmentsAbsence([a("x", "2026-12-24", "2026-12-26")], "e1", semaine);
    expect(s.get("2026-12-24")).toMatchObject({ debut: true, longueur: 3, total: 3 });
    expect(s.get("2026-12-25")).toMatchObject({ debut: false });
    expect(s.get("2026-12-26")).toMatchObject({ debut: false });
    expect(s.has("2026-12-23")).toBe(false);
    expect(s.has("2026-12-27")).toBe(false);
  });
  it("coupe la bande aux bords de la semaine mais garde le total", () => {
    const s = segmentsAbsence([a("x", "2026-12-19", "2026-12-22"), a("y", "2026-12-27", "2027-01-03")], "e1", semaine);
    expect(s.get("2026-12-21")).toMatchObject({ debut: true, longueur: 2, total: 4 });
    expect(s.get("2026-12-27")).toMatchObject({ debut: true, longueur: 1, total: 8 });
  });
  it("sépare deux absences qui se suivent, et ignore celles des autres", () => {
    const s = segmentsAbsence([a("x", "2026-12-22", "2026-12-23"), a("y", "2026-12-24", "2026-12-24"), a("z", "2026-12-21", "2026-12-27", "valide", "e2")], "e1", semaine);
    expect(s.get("2026-12-22")).toMatchObject({ debut: true, longueur: 2 });
    expect(s.get("2026-12-24")).toMatchObject({ debut: true, longueur: 1 });
    expect(s.has("2026-12-21")).toBe(false);
  });
  it("fait passer l'absence validée devant la demande en attente", () => {
    const s = segmentsAbsence([a("x", "2026-12-22", "2026-12-22", "en_attente"), a("y", "2026-12-22", "2026-12-22")], "e1", semaine);
    expect(s.get("2026-12-22")?.absence.id).toBe("y");
  });
  it("range selon l'ordre choisi, les inconnus après par nom", () => {
    const l = [{ id: "a", nom: "Zoé" }, { id: "b", nom: "Anne" }, { id: "c", nom: "Marc" }];
    expect(trierSelonOrdre(l, ["c"]).map((x) => x.id)).toEqual(["c", "b", "a"]);
    expect(trierSelonOrdre(l, []).map((x) => x.id)).toEqual(["b", "c", "a"]);
  });
  it("monte et descend d'un cran dans l'équipe", () => {
    expect(deplacerDansOrdre(["a", "b", "c"], ["x", "a"], "b", -1)).toEqual(["x", "b", "a", "c"]);
    expect(deplacerDansOrdre(["a", "b", "c"], [], "c", 1)).toEqual([]);
    expect(deplacerDansOrdre(["a", "b", "c"], [], "a", 1)).toEqual(["b", "a", "c"]);
    expect(normaliserOrdre(["a", 3, "a", "b"])).toEqual(["a", "b"]);
    expect(normaliserOrdre(null)).toEqual([]);
  });
});
