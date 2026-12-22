import { describe, expect, it } from "vitest";
import { empechement, phraseService, refusProposition, refusService, type ShiftEchange } from "@/lib/planning/echanges";

const s = (id: string, employe_id: string, date: string, d: string, f: string, statut = "publié"): ShiftEchange => ({ id, employe_id, etablissement_id: "E1", date, heure_debut: d, heure_fin: f, statut });
const base = { mesIds: ["moi"], cibleId: "lui", cibleActive: true, cibleEtabs: ["E1"], aujourdhui: "2026-12-22", pointes: new Set<string>(), enCours: new Set<string>(), retour: null, avecRetour: false };

describe("échange de services", () => {
  it("écrit le service en clair", () => {
    expect(phraseService({ date: "2026-12-24", heure_debut: "18:00:00", heure_fin: "23:00:00" })).toBe("jeudi 24 décembre, 18:00 – 23:00");
  });
  it("refuse un service brouillon, validé, passé ou pointé", () => {
    expect(refusService(null, "2026-12-22", false)).toMatch(/n'existe plus/);
    expect(refusService(s("a", "moi", "2026-12-24", "10:00", "14:00", "brouillon"), "2026-12-22", false)).toMatch(/pas encore publié/);
    expect(refusService(s("a", "moi", "2026-12-24", "10:00", "14:00", "validé"), "2026-12-22", false)).toMatch(/déjà validé/);
    expect(refusService(s("a", "moi", "2026-12-21", "10:00", "14:00"), "2026-12-22", false)).toMatch(/déjà passé/);
    expect(refusService(s("a", "moi", "2026-12-22", "10:00", "14:00"), "2026-12-22", true)).toMatch(/pointé/);
    expect(refusService(s("a", "moi", "2026-12-22", "10:00", "14:00"), "2026-12-22", false)).toBeNull();
  });
  it("accepte une cession simple et un échange dans le même établissement", () => {
    const mien = s("a", "moi", "2026-12-24", "10:00", "14:00"), sien = s("b", "lui", "2026-12-26", "18:00", "23:00");
    expect(refusProposition({ ...base, shift: mien })).toBeNull();
    expect(refusProposition({ ...base, shift: mien, retour: sien, avecRetour: true })).toBeNull();
  });
  it("refuse le service d'un autre, soi-même, un collègue d'ailleurs, une demande déjà en cours", () => {
    const mien = s("a", "moi", "2026-12-24", "10:00", "14:00");
    expect(refusProposition({ ...base, shift: s("a", "autre", "2026-12-24", "10:00", "14:00") })).toMatch(/pas le tien/);
    expect(refusProposition({ ...base, shift: mien, cibleId: "moi" })).toMatch(/collègue/);
    expect(refusProposition({ ...base, shift: mien, cibleEtabs: ["E2"] })).toMatch(/établissement/);
    expect(refusProposition({ ...base, shift: mien, cibleActive: false })).toMatch(/établissement/);
    expect(refusProposition({ ...base, shift: mien, enCours: new Set(["a"]) })).toMatch(/déjà en cours/);
  });
  it("contrôle le service demandé en échange", () => {
    const mien = s("a", "moi", "2026-12-24", "10:00", "14:00");
    expect(refusProposition({ ...base, shift: mien, avecRetour: true, retour: null })).toMatch(/en échange : ce service n'existe plus/);
    expect(refusProposition({ ...base, shift: mien, avecRetour: true, retour: s("b", "tiers", "2026-12-26", "18:00", "23:00") })).toMatch(/pas celui de ce collègue/);
    expect(refusProposition({ ...base, shift: mien, avecRetour: true, retour: { ...s("b", "lui", "2026-12-26", "18:00", "23:00"), etablissement_id: "E2" } })).toMatch(/même établissement/);
  });
  it("repère une absence ou un chevauchement, sans compter le service cédé", () => {
    const pris = s("a", "moi", "2026-12-24", "10:00", "14:00");
    const siens = [s("b", "lui", "2026-12-24", "12:00", "16:00"), s("c", "lui", "2026-12-25", "10:00", "14:00")];
    expect(empechement(pris, "lui", siens, [])).toBe("déjà en service de 12:00 à 16:00");
    expect(empechement(pris, "lui", siens, [], "b")).toBeNull();
    expect(empechement(pris, "lui", [siens[1]], [])).toBeNull();
    expect(empechement(pris, "lui", [], [{ employe_id: "lui", date_debut: "2026-12-23", date_fin: "2026-12-26", statut: "valide" }])).toBe("absence validée ce jour-là");
    expect(empechement(pris, "lui", [], [{ employe_id: "lui", date_debut: "2026-12-23", date_fin: "2026-12-26", statut: "en_attente" }])).toBeNull();
  });
});
