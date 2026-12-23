import { describe, expect, it } from "vitest";
import { echeances, finEssaiEstimee } from "@/lib/rh/echeances";

const e = (id: string, visite: string | null = null, actif = true) => ({ id, prenom: "Anne", nom: id.toUpperCase(), actif, prochaine_visite_medicale: visite });
const c = (employe_id: string, type: string, date_debut: string, date_fin: string | null = null, date_fin_essai: string | null = null, actif = true) => ({ employe_id, type, date_debut, date_fin, date_fin_essai, actif });
const J = "2026-12-23";

describe("échéances RH", () => {
  it("estime la fin d'essai à deux mois, veille du jour anniversaire", () => {
    expect(finEssaiEstimee("2026-11-02")).toBe("2027-01-01");
    expect(finEssaiEstimee("2026-12-31")).toBe("2027-02-27");
  });
  it("signale la fin d'essai saisie, sinon l'estime pour un CDI", () => {
    const r = echeances([e("a"), e("b"), e("c")], [c("a", "CDI", "2026-11-10", null, "2027-01-05"), c("b", "CDI", "2026-11-02"), c("c", "CDI", "2024-01-01")], J);
    expect(r.map((x) => [x.employe_id, x.date, x.estimee])).toEqual([["b", "2027-01-01", true], ["a", "2027-01-05", false]]);
    expect(r[0].urgence).toBe("a_venir");
  });
  it("signale la fin de CDD dans les 30 jours, pas au-delà ni une fois passée", () => {
    const r = echeances([e("a"), e("b"), e("c")], [c("a", "CDD", "2026-06-01", "2026-12-28", "2026-06-15"), c("b", "CDD", "2026-06-01", "2027-03-01", "2026-06-15"), c("c", "CDD", "2026-06-01", "2026-12-01", "2026-06-15")], J);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ employe_id: "a", type: "fin_contrat", jours: 5, urgence: "proche", libelle: "Fin de CDD" });
  });
  it("garde une visite médicale dépassée, ignore les sortis et les contrats inactifs", () => {
    const r = echeances([e("a", "2026-12-01"), e("b", "2026-12-25", false), e("c")], [c("c", "CDD", "2026-06-01", "2026-12-28", null, false)], J);
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ employe_id: "a", type: "visite", urgence: "depassee", jours: -22 });
    expect(r[0].detail).toContain("depuis 22 jours");
  });
});
