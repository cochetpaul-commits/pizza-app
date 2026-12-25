import { describe, expect, it } from "vitest";
import { ajouterMois, estMois, heuresCase, joursDuMois, ligneMois, moisDe, refusDeplacementMois, sigleAbsence, titreMois } from "@/lib/planning/mois";
import type { ShiftPlan } from "@/lib/planning/semaine";

const s = (e: string, date: string, debut: string, fin: string, statut = "publié"): ShiftPlan => ({ id: `${e}${date}${debut}`, employe_id: e, poste_id: null, date, heure_debut: `${debut}:00`, heure_fin: `${fin}:00`, pause_minutes: 30, note: null, statut } as ShiftPlan);

describe("planning : vue mois", () => {
  it("navigue entre les mois et liste leurs jours", () => {
    expect(moisDe("2027-02-14")).toBe("2027-02");
    expect(ajouterMois("2026-12", 1)).toBe("2027-01");
    expect(ajouterMois("2027-01", -1)).toBe("2026-12");
    expect(joursDuMois("2027-02").length).toBe(28);
    expect(joursDuMois("2028-02").at(-1)).toBe("2028-02-29");
    expect(titreMois("2027-03")).toBe("mars 2027");
    expect(estMois("2027-13")).toBe(false);
    expect(estMois("2027-03")).toBe(true);
  });
  it("additionne les heures par jour et compte les jours travaillés", () => {
    const jours = joursDuMois("2027-01");
    const l = ligneMois("e1", [s("e1", "2027-01-05", "10:00", "14:30"), s("e1", "2027-01-05", "18:00", "23:00", "brouillon"), s("e1", "2027-01-06", "10:00", "14:30"), s("e2", "2027-01-06", "10:00", "14:30"), s("e1", "2027-02-01", "10:00", "14:30")], [], jours);
    expect(l.cases.get("2027-01-05")).toMatchObject({ heures: 8.5, services: 2, brouillon: true });
    expect(l.heures).toBe(12.5);
    expect(l.jours).toBe(2);
    expect(l.cases.has("2027-01-07")).toBe(false);
  });
  it("pose les absences sur leurs jours, bornées au mois", () => {
    const jours = joursDuMois("2027-01");
    const l = ligneMois("e1", [s("e1", "2027-01-04", "10:00", "14:30")], [{ employe_id: "e1", type: "CP", date_debut: "2026-12-28", date_fin: "2027-01-03", statut: "valide" }, { employe_id: "e2", type: "maladie", date_debut: "2027-01-10", date_fin: "2027-01-12", statut: "valide" }], jours);
    expect(l.absences).toBe(3);
    expect(l.cases.get("2027-01-02")?.absence?.type).toBe("CP");
    expect(l.cases.has("2027-01-10")).toBe(false);
  });
  it("écrit les heures et les sigles au plus court", () => {
    expect(heuresCase(7.5)).toBe("7,5");
    expect(heuresCase(8)).toBe("8");
    expect(heuresCase(4.75)).toBe("4,8");
    expect(sigleAbsence("CP")).toBe("CP");
    expect(sigleAbsence("formation")).toBe("ÉC");
    expect(sigleAbsence("conge_special")).toBe("ABS");
  });
  it("déplace une case du mois seulement si rien n'est validé et que rien ne se chevauche", () => {
    const midi = { ...s("e1", "2027-01-05", "10:00", "14:30"), id: "a" }, soir = { ...s("e1", "2027-01-05", "18:00", "23:00"), id: "b" };
    const autre = { ...s("e2", "2027-01-06", "12:00", "16:00"), id: "c" };
    const tous = [midi, soir, autre];
    expect(refusDeplacementMois([], "e1", "2027-01-07", tous)).toMatch(/aucun service/);
    expect(refusDeplacementMois([midi, soir], "e1", "2027-01-07", tous)).toBeNull();
    expect(refusDeplacementMois([midi, soir], "e2", "2027-01-06", tous)).toMatch(/chevauchent/);
    expect(refusDeplacementMois([soir], "e2", "2027-01-06", tous)).toBeNull();
    expect(refusDeplacementMois([{ ...midi, statut: "validé" }, soir], "e1", "2027-01-07", tous)).toMatch(/validé/);
  });
});
