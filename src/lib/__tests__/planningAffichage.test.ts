import { describe, expect, it } from "vitest";
import { ecartContrat, fonce, heuresAbsence, initiales, nomComplet, nomPropre, teinte, trierCartes } from "../planning/affichage";

describe("noms du planning", () => {
  it("remet les noms en capitales en forme, particules en minuscules", () => {
    expect(nomPropre("SOTÈS DU CASTEL")).toBe("Sotès du Castel");
    expect(nomPropre("LE GALL")).toBe("Le Gall");
    expect(nomPropre("MARTIN-DUPONT")).toBe("Martin-Dupont");
    expect(nomPropre("D'ANGELO")).toBe("D'Angelo");
  });
  it("assemble prénom et nom, et les initiales", () => {
    expect(nomComplet("Jacques", "TESSIER")).toBe("Jacques Tessier");
    expect(nomComplet("Chiara", null)).toBe("Chiara");
    expect(nomComplet("", "")).toBe("Sans nom");
    expect(initiales("Jacques", "TESSIER")).toBe("JT");
    expect(initiales("élodie", null)).toBe("É");
  });
});

describe("écart au contrat", () => {
  it("compte un jour d'absence au prorata du contrat", () => {
    expect(heuresAbsence(1, 35, 5)).toBe(7);
    expect(heuresAbsence(2, 39, 5)).toBe(15.6);
    expect(heuresAbsence(7, 35, 5)).toBe(35);
    expect(heuresAbsence(1, 35, null)).toBe(7);
    expect(heuresAbsence(1, null, 5)).toBe(0);
  });
  it("donne zéro, un manque ou un dépassement", () => {
    expect(ecartContrat(39, 0, 39)).toEqual({ heures: 0, libelle: "0 h", ton: "ok" });
    expect(ecartContrat(38.75, 0, 39)).toMatchObject({ libelle: "−0 h 15", ton: "moins" });
    expect(ecartContrat(36.5, 0, 35)).toMatchObject({ libelle: "+1 h 30", ton: "plus" });
    expect(ecartContrat(27.5, 7, 35)).toMatchObject({ libelle: "−0 h 30", ton: "moins" });
    expect(ecartContrat(42, 0, 39)).toMatchObject({ libelle: "+3 h", ton: "plus" });
    expect(ecartContrat(20, 0, null)).toBeNull();
  });
});

describe("tri des cartes du jour", () => {
  const cartes = [
    { debut: "10:30", nom: "Ebrima Jallow", etiquette: "Plonge" },
    { debut: "09:30", nom: "Théo Poulard", etiquette: "Chaud" },
    { debut: "09:30", nom: "Gwendal Barbot", etiquette: null },
    { debut: "08:45", nom: "Jacques Tessier", etiquette: "Chaud" },
  ];
  it("par heure puis par nom", () => {
    expect(trierCartes(cartes, "heure").map((c) => c.nom)).toEqual(["Jacques Tessier", "Gwendal Barbot", "Théo Poulard", "Ebrima Jallow"]);
  });
  it("de A à Z", () => {
    expect(trierCartes(cartes, "nom").map((c) => c.nom)).toEqual(["Ebrima Jallow", "Gwendal Barbot", "Jacques Tessier", "Théo Poulard"]);
  });
  it("par étiquette, les shifts sans étiquette en dernier", () => {
    expect(trierCartes(cartes, "etiquette").map((c) => c.nom)).toEqual(["Jacques Tessier", "Théo Poulard", "Ebrima Jallow", "Gwendal Barbot"]);
  });
});

describe("teintes", () => {
  it("fond la couleur dans le blanc et l'assombrit", () => {
    expect(teinte("#000000", 0.2)).toBe("rgb(204, 204, 204)");
    expect(fonce("#E8A87C")).toBe("rgb(116, 84, 62)");
    expect(teinte("pas une couleur", 0.2)).toBe("pas une couleur");
  });
});

import { ecartReelMinutes, formatEcartMinutes, heuresComptees, type ShiftPlan as SP } from "../planning/semaine";

describe("heures comptées comme dans Combo", () => {
  const base: SP = { id: "s", employe_id: "e", poste_id: null, date: "2026-12-14", heure_debut: "16:45", heure_fin: "22:20", pause_minutes: 30, note: null, statut: "publié" };
  it("compte le planifié tant que le service n'est pas validé", () => {
    expect(heuresComptees(base)).toBeCloseTo(5 + 5 / 60);
    expect(ecartReelMinutes(base)).toBeNull();
  });
  it("compte le réel d'un service validé", () => {
    const s: SP = { ...base, statut: "validé", heures_reelles_debut: "16:45:00", heures_reelles_fin: "21:55:00", pause_reelle_minutes: 30 };
    expect(heuresComptees(s)).toBeCloseTo(4 + 40 / 60);
    expect(ecartReelMinutes(s)).toBe(-25);
    expect(formatEcartMinutes(-25)).toBe("−25 mn");
    expect(formatEcartMinutes(70)).toBe("+1 h 10");
  });
});
