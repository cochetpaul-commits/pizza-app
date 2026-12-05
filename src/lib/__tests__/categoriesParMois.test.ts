import { describe, it, expect } from "vitest";
import { categoriesParMois, classementDeLaPeriode } from "@/lib/analyse/categoriesParMois";
import { regrouperDepenses, type LigneDepense } from "@/lib/analyse/depenses";

const l = (mois: string, poste: string, categorie: string, montant: number): LigneDepense => ({ mois: `${mois}-01`, date: `${mois}-10`, poste, categorie, fournisseur: "F", libelle: null, montant_ht: montant, type: "facture" });

describe("categoriesParMois", () => {
  const d = regrouperDepenses([
    l("2026-10", "energie", "Électricité", 900), l("2026-11", "energie", "Électricité", 1100), l("2026-11", "energie", "Électricité", 50),
    l("2026-11", "energie", "Gaz", 300), l("2026-10", "loyer", "Loyer", 2500), l("2026-11", "loyer", "Loyer", 2500),
  ], ["2026-10", "2026-11"], ["2026-08", "2026-09"], { energie: "Énergie", loyer: "Loyer & redevances" });
  const cats = categoriesParMois(d);

  it("donne le montant de chaque catégorie mois par mois", () => {
    expect(cats.map((c) => c.categorie)).toEqual(["Loyer", "Électricité", "Gaz"]);
    expect(cats.find((c) => c.categorie === "Électricité")?.parMois).toEqual({ "2026-10": 900, "2026-11": 1150 });
    expect(cats.find((c) => c.categorie === "Gaz")?.libellePoste).toBe("Énergie");
  });
  it("classe les catégories sur la période et les compare à la période d'avant", () => {
    const d2 = regrouperDepenses([
      l("2026-11", "energie", "Électricité", 1150), l("2026-10", "energie", "Électricité", 900),
      l("2026-11", "loyer", "Loyer", 2500), l("2026-10", "loyer", "Loyer", 2500), l("2026-10", "energie", "Gaz", 300),
    ], ["2026-11"], ["2026-10"], { energie: "Énergie", loyer: "Loyer & redevances" });
    const c = classementDeLaPeriode(categoriesParMois(d2));
    expect(c.map((x) => [x.categorie, x.montant, x.avant, x.ecart])).toEqual([["Loyer", 2500, 2500, 0], ["Électricité", 1150, 900, 250], ["Gaz", 0, 300, -300]]);
  });
});
