import { describe, expect, it } from "vitest";
import { aAfficher, concerne, gene, indisposDuJour, ligneSaisie, problemeSaisie, resumeIndispo, type Indisponibilite } from "@/lib/planning/indisponibilites";

const i = (plus: Partial<Indisponibilite>): Indisponibilite => ({ id: "x", employe_id: "e1", jour_semaine: null, date: null, heure_debut: null, heure_fin: null, note: null, ...plus });

describe("planning : indisponibilités", () => {
  it("vaut chaque semaine le même jour, ou à une date précise", () => {
    const mardi = i({ jour_semaine: 2 });
    expect(concerne(mardi, "2027-01-05")).toBe(true);
    expect(concerne(mardi, "2027-01-06")).toBe(false);
    expect(concerne(i({ date: "2027-01-06" }), "2027-01-06")).toBe(true);
    expect(indisposDuJour([mardi, i({ employe_id: "e2", jour_semaine: 2 })], "e1", "2027-01-05").length).toBe(1);
  });
  it("se résume en une phrase", () => {
    expect(resumeIndispo(i({ jour_semaine: 2 }))).toBe("Tous les mardis, toute la journée");
    expect(resumeIndispo(i({ date: "2026-12-24", heure_debut: "18:00:00", heure_fin: "23:00:00" }))).toBe("Le 24/12/2026, 18:00 – 23:00");
  });
  it("gêne un service seulement si les heures se croisent", () => {
    const soir = i({ jour_semaine: 2, heure_debut: "18:00:00", heure_fin: "23:00:00" });
    expect(gene(soir, "10:00", "14:30")).toBe(false);
    expect(gene(soir, "17:00", "18:00")).toBe(false);
    expect(gene(soir, "17:00", "18:30")).toBe(true);
    expect(gene(soir, "22:00", "01:00")).toBe(true);
    expect(gene(i({ jour_semaine: 2 }), "10:00", "14:30")).toBe(true);
  });
  it("range les récurrentes du lundi au dimanche puis les dates, sans les dates passées", () => {
    const l = aAfficher([i({ id: "d", date: "2027-01-10" }), i({ id: "vieux", date: "2026-12-01" }), i({ id: "dim", jour_semaine: 0 }), i({ id: "lun", jour_semaine: 1 })], "2026-12-19");
    expect(l.map((x) => x.id)).toEqual(["lun", "dim", "d"]);
  });
  it("contrôle la saisie et prépare la ligne", () => {
    const base = { mode: "semaine" as const, jour_semaine: 3, date: "", journee: true, heure_debut: "", heure_fin: "", note: " cours " };
    expect(problemeSaisie(base, "2026-12-19")).toBeNull();
    expect(ligneSaisie(base)).toEqual({ jour_semaine: 3, date: null, heure_debut: null, heure_fin: null, note: "cours" });
    expect(problemeSaisie({ ...base, mode: "date" }, "2026-12-19")).toBe("Choisis la date.");
    expect(problemeSaisie({ ...base, mode: "date", date: "2026-12-01" }, "2026-12-19")).toBe("Cette date est passée.");
    expect(problemeSaisie({ ...base, journee: false, heure_debut: "18:00", heure_fin: "18:00" }, "2026-12-19")).not.toBeNull();
    expect(ligneSaisie({ ...base, mode: "date", date: "2027-01-02", journee: false, heure_debut: "18:00", heure_fin: "23:00", note: "" })).toEqual({ jour_semaine: null, date: "2027-01-02", heure_debut: "18:00", heure_fin: "23:00", note: null });
  });
});
