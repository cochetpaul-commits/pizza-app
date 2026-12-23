import { describe, expect, it } from "vitest";
import { TYPES_ABSENCE, heuresAbsenceSemaine, heuresAutomatiques, joursOuvres, libelleAbsence } from "../planning/absences";

const FERMES = new Set([0, 6]); // samedi et dimanche
const LUNDI = "2026-12-14";

describe("absences du planning", () => {
  it("connaît les types de la base, rangés par libellé", () => {
    expect(TYPES_ABSENCE).toHaveLength(16);
    const libelles = TYPES_ABSENCE.map((t) => t.libelle);
    expect(libelles).toEqual([...libelles].sort((a, b) => a.localeCompare(b, "fr")));
    expect(libelleAbsence("CP")).toBe("Congé payé");
    expect(libelleAbsence("inconnu")).toBe("Absence");
  });

  it("ne compte que les jours ouvrés", () => {
    expect(joursOuvres({ date_debut: "2026-12-17", date_fin: "2026-12-21" }, FERMES)).toEqual(["2026-12-17", "2026-12-18", "2026-12-21"]);
    expect(joursOuvres({ date_debut: "2026-12-10", date_fin: "2026-12-30" }, FERMES, LUNDI, "2026-12-20")).toHaveLength(5);
  });

  it("calcule automatiquement au prorata du contrat", () => {
    expect(heuresAbsenceSemaine({ date_debut: "2026-12-17", date_fin: "2026-12-17" }, LUNDI, 35, 5, FERMES)).toBe(7);
    expect(heuresAbsenceSemaine({ date_debut: "2026-12-17", date_fin: "2026-12-18" }, LUNDI, 39, 5, FERMES)).toBe(15.6);
    expect(heuresAbsenceSemaine({ date_debut: "2026-12-19", date_fin: "2026-12-20" }, LUNDI, 35, 5, FERMES)).toBe(0);
    expect(heuresAbsenceSemaine({ date_debut: "2026-12-21", date_fin: "2026-12-22" }, LUNDI, 35, 5, FERMES)).toBe(0);
  });

  it("retient la valeur saisie à la place du calcul", () => {
    expect(heuresAbsenceSemaine({ date_debut: "2026-12-17", date_fin: "2026-12-17", heures: 4 }, LUNDI, 35, 5, FERMES)).toBe(4);
    expect(heuresAbsenceSemaine({ date_debut: "2026-12-17", date_fin: "2026-12-17", heures: 0 }, LUNDI, 35, 5, FERMES)).toBe(0);
  });

  it("répartit une valeur saisie sur une absence à cheval sur deux semaines", () => {
    const a = { date_debut: "2026-12-17", date_fin: "2026-12-22", heures: 20 }; // jeu, ven, lun, mar
    expect(heuresAbsenceSemaine(a, LUNDI, 35, 5, FERMES)).toBe(10);
    expect(heuresAbsenceSemaine(a, "2026-12-21", 35, 5, FERMES)).toBe(10);
  });

  it("donne le total automatique d'une absence longue, plafonné au contrat de chaque semaine", () => {
    expect(heuresAutomatiques({ date_debut: "2026-12-14", date_fin: "2026-12-27" }, 35, 5, FERMES)).toBe(70);
    expect(heuresAutomatiques({ date_debut: "2026-12-14", date_fin: "2026-12-20" }, 35, 5, new Set())).toBe(35);
    expect(heuresAutomatiques({ date_debut: "2026-12-17", date_fin: "2026-12-17" }, null, 5, FERMES)).toBe(0);
  });
});
