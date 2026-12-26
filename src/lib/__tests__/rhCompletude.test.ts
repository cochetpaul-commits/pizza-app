import { describe, expect, it } from "vitest";
import { erreursContrat, manquesFiche, resumeManques, valeursContrat, type SaisieContrat } from "@/lib/rh/completude";

const complete = { email: "a@b.fr", auth_user_id: "u1", matricule: "12", poste_id: "p1", equipes_access: ["Salle"], date_entree: "2026-01-05", affichage_planning: true };
const cdi = { type: "CDI", date_fin: null, heures_semaine: 39, mesure_temps: "heures" };
const cles = (m: ReturnType<typeof manquesFiche>) => m.map((x) => x.cle);

describe("manquesFiche", () => {
  it("ne dit rien d'une fiche complète", () => {
    expect(manquesFiche(complete, cdi, true)).toEqual([]);
  });
  it("signale l'absence de contrat comme bloquante, et la range en premier", () => {
    const m = manquesFiche({ ...complete, auth_user_id: null }, null, true);
    expect(cles(m)).toEqual(["contrat", "compte"]);
    expect(m[0].niveau).toBe("bloquant");
    expect(m[0].bloque).toContain("35 heures");
  });
  it("ne dit rien du contrat quand il n'a pas été lu", () => {
    expect(manquesFiche(complete, undefined)).toEqual([]);
  });
  it("refuse un matricule qui n'est pas un numéro", () => {
    expect(manquesFiche({ ...complete, matricule: "cmb_88" }, cdi, true)[0].titre).toBe("Le matricule n'est pas un numéro");
    expect(manquesFiche({ ...complete, matricule: " " }, cdi, true)[0].titre).toBe("Pas de matricule de paie");
  });
  it("distingue : ni métier ni équipe, pas de métier, pas d'équipe enregistrée", () => {
    expect(cles(manquesFiche({ ...complete, poste_id: null, equipes_access: [] }, cdi, true))).toEqual(["equipe"]);
    expect(cles(manquesFiche({ ...complete, poste_id: null }, cdi, true))).toEqual(["metier"]);
    expect(cles(manquesFiche({ ...complete, equipes_access: null }, cdi, true))).toEqual(["equipe_liste"]);
  });
  it("demande un e-mail avant l'invitation", () => {
    expect(manquesFiche({ ...complete, auth_user_id: null, email: "" }, cdi, true)[0].titre).toBe("Ni compte ni e-mail");
  });
  it("ne parle du code tablette que si on sait qu'il manque", () => {
    expect(cles(manquesFiche(complete, cdi, false))).toEqual(["code"]);
    expect(manquesFiche(complete, cdi)).toEqual([]);
  });
  it("contrat à durée limitée sans fin, contrat sans heures, forfait jour sans heures", () => {
    expect(cles(manquesFiche(complete, { type: "CDD", date_fin: null, heures_semaine: 35 }, true))).toEqual(["fin_contrat"]);
    expect(cles(manquesFiche(complete, { type: "CDI", heures_semaine: 0 }, true))).toEqual(["heures"]);
    expect(manquesFiche(complete, { type: "CDI", heures_semaine: 0, mesure_temps: "forfait_jour" }, true)).toEqual([]);
  });
  it("une fiche masquée du planning : on le dit, et on ne réclame ni matricule ni équipe ni code", () => {
    const m = manquesFiche({ affichage_planning: false, auth_user_id: "u" }, null, false);
    expect(cles(m)).toEqual(["contrat", "masquee"]);
    expect(m[0].niveau).toBe("a_completer");
    expect(resumeManques(m)).toEqual({ bloquants: 0, aCompleter: 1 });
  });
});

const saisie: SaisieContrat = { type: "CDI", date_debut: "2026-12-01", date_fin: "", date_fin_essai: "", heures_semaine: "39", jours_semaine: "5", mesure_temps: "heures", emploi: " Serveur ", qualification: "", remuneration: "" };

describe("contrat saisi", () => {
  it("accepte un CDI simple et nettoie les valeurs", () => {
    expect(erreursContrat(saisie)).toEqual([]);
    expect(valeursContrat(saisie)).toEqual({ type: "CDI", date_debut: "2026-12-01", date_fin: null, date_fin_essai: null, heures_semaine: 39, jours_semaine: 5, mesure_temps: "heures", emploi: "Serveur", qualification: null });
  });
  it("lit une virgule dans les heures", () => {
    expect(valeursContrat({ ...saisie, heures_semaine: "17,5" }).heures_semaine).toBe(17.5);
  });
  it("refuse les dates à l'envers, les heures et les jours hors bornes", () => {
    expect(erreursContrat({ ...saisie, date_debut: "" })).toHaveLength(1);
    expect(erreursContrat({ ...saisie, date_fin: "2026-11-01" })).toHaveLength(1);
    expect(erreursContrat({ ...saisie, date_fin_essai: "2026-11-01" })).toHaveLength(1);
    expect(erreursContrat({ ...saisie, heures_semaine: "" })).toHaveLength(1);
    expect(erreursContrat({ ...saisie, heures_semaine: "60" })).toHaveLength(1);
    expect(erreursContrat({ ...saisie, jours_semaine: "8" })).toHaveLength(1);
    expect(erreursContrat({ ...saisie, remuneration: "abc" })).toHaveLength(1);
  });
  it("au forfait jour, les heures ne sont pas demandées", () => {
    const f = { ...saisie, mesure_temps: "forfait_jour", heures_semaine: "" };
    expect(erreursContrat(f)).toEqual([]);
    expect(valeursContrat(f)).toMatchObject({ mesure_temps: "forfait_jour", heures_semaine: 35 });
  });
});
