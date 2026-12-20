import { describe, expect, it } from "vitest";
import { ajouterJours, bilanPersonne, etatSemaine, formatDuree, heuresNettes, joursSemaine, jourSemaine, lundiDe, numeroSemaine, pauseProposee, seChevauchent, type ShiftPlan } from "@/lib/planning/semaine";

const shift = (date: string, debut: string, fin: string, pause = 0, statut = "brouillon"): ShiftPlan => ({
  id: `${date}-${debut}`, employe_id: "e1", poste_id: null, date, heure_debut: debut, heure_fin: fin, pause_minutes: pause, note: null, statut,
});
const contrat = { type: "CDI", heures_semaine: 39, convention: "HCR_1979" as const };

describe("planning : dates", () => {
  it("retrouve le lundi et les sept jours", () => {
    expect(lundiDe("2027-01-07")).toBe("2027-01-04");
    expect(lundiDe("2027-01-10")).toBe("2027-01-04");
    expect(lundiDe("2027-01-04")).toBe("2027-01-04");
    expect(joursSemaine("2027-01-04")).toEqual(["2027-01-04", "2027-01-05", "2027-01-06", "2027-01-07", "2027-01-08", "2027-01-09", "2027-01-10"]);
    expect(ajouterJours("2026-12-28", 7)).toBe("2027-01-04");
  });
  it("numérote les semaines et les jours", () => {
    expect(numeroSemaine("2027-01-04")).toBe(1);
    expect(numeroSemaine("2026-12-28")).toBe(53);
    expect(jourSemaine("2027-01-10")).toBe(0);
    expect(jourSemaine("2027-01-09")).toBe(6);
  });
});

describe("planning : durées", () => {
  it("déduit la pause et passe minuit", () => {
    expect(heuresNettes(shift("2027-01-05", "10:00", "14:30", 30))).toBe(4);
    expect(heuresNettes(shift("2027-01-05", "18:30:00", "00:30:00"))).toBe(6);
    expect(formatDuree(4.5)).toBe("4 h 30");
    expect(formatDuree(5)).toBe("5 h");
  });
  it("propose la pause de l'établissement à partir de la durée minimale", () => {
    const reglage = { pause_defaut_minutes: 30, duree_min_shift_pause: "03:00:00", pause_auto_creation: true };
    expect(pauseProposee("10:00", "14:30", reglage)).toBe(30);
    expect(pauseProposee("10:00", "12:00", reglage)).toBe(0);
    expect(pauseProposee("10:00", "14:30", { ...reglage, pause_auto_creation: false })).toBe(0);
  });
  it("repère deux shifts qui se chevauchent", () => {
    expect(seChevauchent({ heure_debut: "10:00", heure_fin: "14:30" }, { heure_debut: "14:00", heure_fin: "18:00" })).toBe(true);
    expect(seChevauchent({ heure_debut: "10:00", heure_fin: "14:30" }, { heure_debut: "14:30", heure_fin: "18:00" })).toBe(false);
  });
});

describe("planning : bilan d'une personne", () => {
  it("additionne les heures de la semaine", () => {
    const b = bilanPersonne([shift("2027-01-05", "10:00", "14:30"), shift("2027-01-05", "18:00", "23:00")], [], contrat, "e1");
    expect(b.heures).toBe(9.5);
    expect(b.alertes).toEqual([]);
  });
  it("signale une amplitude trop longue et un repos trop court", () => {
    const b = bilanPersonne([
      shift("2027-01-09", "09:00", "14:30"), shift("2027-01-09", "18:00", "23:30"),
      shift("2027-01-10", "07:00", "12:00"),
    ], [], contrat, "e1");
    expect(b.alertes.map((a) => a.type).sort()).toEqual(["amplitude", "repos"]);
    expect(b.alertes.find((a) => a.type === "amplitude")?.libelle).toBe("Amplitude 14 h 30");
    expect(b.alertes.find((a) => a.type === "repos")?.date).toBe("2027-01-10");
  });
  it("contrôle le repos entre le dimanche précédent et le lundi", () => {
    const b = bilanPersonne([shift("2027-01-04", "07:00", "12:00")], [shift("2027-01-03", "18:00", "23:30")], contrat, "e1");
    expect(b.heures).toBe(5);
    expect(b.alertes.map((a) => a.type)).toEqual(["repos"]);
  });
});

describe("planning : publication", () => {
  it("distingue brouillon, publié et modifié", () => {
    expect(etatSemaine([])).toBe("vide");
    expect(etatSemaine([shift("2027-01-05", "10:00", "14:00")])).toBe("brouillon");
    expect(etatSemaine([shift("2027-01-05", "10:00", "14:00", 0, "publié")])).toBe("publie");
    expect(etatSemaine([shift("2027-01-05", "10:00", "14:00", 0, "publié"), shift("2027-01-06", "10:00", "14:00")])).toBe("modifie");
  });
});

describe("signature de la validation", () => {
  it("donne le signataire et le moment à l'heure de Paris", async () => {
    const { signatureValidation } = await import("../planning/semaine");
    expect(signatureValidation({ statut: "validé", valide_par_nom: "Paul Cochet", valide_le: "2026-12-19T08:12:00Z" })).toBe("par Paul Cochet le 19 décembre à 09:12");
    expect(signatureValidation({ statut: "validé", valide_par_nom: null, valide_le: "2026-07-01T21:30:00Z" })).toBe("le 1 juillet à 23:30");
  });
  it("ne signe ni un service non validé ni une validation venue de Combo", async () => {
    const { signatureValidation } = await import("../planning/semaine");
    expect(signatureValidation({ statut: "publié", valide_par_nom: "Paul Cochet", valide_le: "2026-12-19T08:12:00Z" })).toBeNull();
    expect(signatureValidation({ statut: "validé", valide_par_nom: null, valide_le: null })).toBeNull();
  });
});
