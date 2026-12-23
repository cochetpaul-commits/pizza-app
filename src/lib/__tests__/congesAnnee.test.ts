import { describe, expect, it } from "vitest";
import { familleAbsence, joursAbsentsAnnee, joursDuMois, totauxAnnee } from "@/lib/conges/annee";

const a = (employe_id: string, date_debut: string, date_fin: string, statut = "valide", type = "CP") => ({ employe_id, type, date_debut, date_fin, statut });

describe("vue annuelle des congés", () => {
  it("couvre chaque jour de l'absence, bornes comprises", () => {
    const j = joursAbsentsAnnee([a("e1", "2027-03-30", "2027-04-02")], 2027).get("e1")!;
    expect([...j.keys()]).toEqual(["2027-03-30", "2027-03-31", "2027-04-01", "2027-04-02"]);
  });
  it("coupe une absence à cheval sur deux années", () => {
    const abs = [a("e1", "2026-12-28", "2027-01-03")];
    expect(totauxAnnee(joursAbsentsAnnee(abs, 2026).get("e1")).valides).toBe(4);
    expect(totauxAnnee(joursAbsentsAnnee(abs, 2027).get("e1")).valides).toBe(3);
  });
  it("ignore les demandes refusées, distingue celles en attente", () => {
    const r = joursAbsentsAnnee([a("e1", "2027-05-03", "2027-05-04", "refuse"), a("e1", "2027-06-01", "2027-06-02", "en_attente")], 2027).get("e1");
    expect(totauxAnnee(r)).toEqual({ valides: 0, enAttente: 2 });
  });
  it("une absence validée l'emporte sur une demande en attente le même jour", () => {
    const r = joursAbsentsAnnee([a("e1", "2027-06-01", "2027-06-02", "en_attente"), a("e1", "2027-06-02", "2027-06-02", "valide", "maladie")], 2027).get("e1")!;
    expect(r.get("2027-06-02")).toEqual({ type: "maladie", enAttente: false });
    expect(r.get("2027-06-01")?.enAttente).toBe(true);
  });
  it("personne sans absence : rien", () => {
    expect(totauxAnnee(joursAbsentsAnnee([], 2027).get("e9"))).toEqual({ valides: 0, enAttente: 0 });
  });
  it("jours du mois et familles", () => {
    expect(joursDuMois(2028, 1)).toBe(29);
    expect(joursDuMois(2027, 1)).toBe(28);
    expect(familleAbsence("CP")).toBe("conge");
    expect(familleAbsence("maladie")).toBe("arret");
    expect(familleAbsence("formation")).toBe("ecole");
    expect(familleAbsence("retard")).toBe("autre");
  });
});
