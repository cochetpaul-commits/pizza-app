import { describe, it, expect } from "vitest";
import { bornesMois, evolution, moisDeComparaison, resumerMois, type ClotureDuMois } from "@/lib/clotureMois";

const jour = (j: string, p: Partial<NonNullable<ClotureDuMois["saisie"]>["popina"]>, extra: Partial<ClotureDuMois> = {}): ClotureDuMois => ({
  jour: j, statut: "validee",
  saisie: { z: { total: 100, amex: 0, conecs: 0, pourboires: 5, conecsPourboires: null, conecsNb: null }, popina: { cb: null, conecs: null, conecsNb: null, amex: null, especes: null, pourboires: null, pourboireAmexFacture: null, ...p } },
  pourboires_paie: 5, pourboires_especes: null, resultat: { enveloppe: p.especes ?? 0, ecartTiroir: 0 }, ...extra,
});

describe("resumerMois", () => {
  it("additionne les modes de paiement, les pourboires et les remises", () => {
    const r = resumerMois("2026-11", [
      jour("2026-11-02", { cb: 95, especes: 40 }),
      jour("2026-11-03", { cb: 95, especes: 10, zenchef: 60 }, { pourboires_especes: 20, statut: "en_cours", resultat: { enveloppe: 10, ecartTiroir: -1.5 } }),
      jour("2026-12-01", { cb: 999 }),
    ]);
    expect(r.nbJours).toBe(2);
    expect(r.nbNonValidees).toBe(1);
    expect(r.modes).toEqual([{ libelle: "Espèces", montant: 50 }, { libelle: "Carte de crédit", montant: 190 }, { libelle: "Carte cadeau Zenchef", montant: 60 }]);
    expect(r.totalEncaisse).toBe(300);
    expect(r.pourboires).toEqual({ carte: 10, especes: 20, total: 30 });
    expect(r.enveloppes).toBe(50);
    expect(r.tiroir).toEqual({ ecartCumule: -1.5, joursAvecEcart: 1 });
    expect(r.jours[1]).toMatchObject({ encaisse: 165, validee: false });
  });
  it("préfère les autres paiements lus sur le Z au contrôle de nuit", () => {
    const r = resumerMois("2026-11", [jour("2026-11-02", { cb: 10, especes: 0, zenchef: 60 }, { autres: [{ nom: "Cagnotte", montant: 23.8 }] })]);
    expect(r.modes.map((m) => m.libelle)).toEqual(["Espèces", "Carte de crédit", "Cagnotte"]);
  });
});

describe("comparaison", () => {
  it("calcule l'évolution en pourcentage", () => {
    expect(evolution(96612.73, 91653.8)).toBe(5.4);
    expect(evolution(50, 100)).toBe(-50);
    expect(evolution(50, 0)).toBeNull();
  });
  it("trouve le mois précédent et le même mois de l'an dernier", () => {
    expect(moisDeComparaison("2026-11")).toEqual({ precedent: "2026-10", anDernier: "2025-11" });
    expect(moisDeComparaison("2026-01")).toEqual({ precedent: "2025-12", anDernier: "2025-01" });
    expect(bornesMois("2026-02")).toEqual({ debut: "2026-02-01", fin: "2026-02-28" });
  });
});
