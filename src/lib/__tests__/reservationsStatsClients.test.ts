import { describe, expect, it } from "vitest";
import { MEILLEURS_MAX, statsFichier, type FicheStat } from "@/lib/reservationsStatsClients";
import { NIVEAUX_DEPART } from "@/lib/reservationsNiveaux";
import { CATALOGUE_DEPART } from "@/lib/reservationsEtiquettes";

const f = (id: string, x: Partial<FicheStat> = {}): FicheStat => ({ id, importees: 0, importeLe: "2026-12-24T10:00:00Z", bloque: false, etiquettes: [], jours: [], ...x });
const S = (fiches: FicheStat[]) => statsFichier(fiches, NIVEAUX_DEPART, CATALOGUE_DEPART, "2027-01-15");

describe("statsFichier", () => {
  it("classe par visites, ancien outil et cahier ensemble ; un client bloqué ou jamais venu n'y est pas", () => {
    const s = S([f("a", { importees: 10 }), f("b", { importees: 9, jours: ["2027-01-02", "2027-01-08"] }), f("c", { importees: 50, bloque: true }), f("d")]);
    expect(s.meilleurs.map((m) => [m.id, m.visites, m.derniere])).toEqual([["b", 11, "2027-01-08"], ["a", 10, null]]);
    expect([s.total, s.bloques]).toEqual([4, 1]);
  });
  it("à visites égales, le plus récemment vu d'abord ; trente au plus", () => {
    expect(S([f("a", { importees: 2 }), f("b", { importees: 1, jours: ["2027-01-02"] })]).meilleurs.map((m) => m.id)).toEqual(["b", "a"]);
    expect(S(Array.from({ length: 40 }, (_, i) => f(`c${i}`, { importees: 1 }))).meilleurs).toHaveLength(MEILLEURS_MAX);
  });
  it("chaque client a un statut et un seul, et une fréquence connue ou non", () => {
    const s = S([f("a"), f("b", { importees: 2 }), f("c", { importees: 8 }), f("d", { importees: 9 }), f("e", { jours: ["2027-01-02", "2027-01-08"] })]);
    expect([s.aucun, ...s.statuts.map((x) => x.clients)]).toEqual([1, 2, 1, 1]);
    expect(s.frequences.reduce((n, x) => n + x.clients, 0) + s.frequenceInconnue).toBe(5);
    expect(s.frequences.find((x) => x.cle === "tres_regulier")?.clients).toBe(1);
  });
  it("les étiquettes par catégorie, sans casse ni doublon ; hors catalogue en dernier", () => {
    const s = S([f("a", { etiquettes: ["VIP 1", "vip 1"] }), f("b", { etiquettes: ["VIP 1", "Malouin", "Perso", "Perso 2", "Perso 3"] }), f("c", { etiquettes: ["VIP 2", " "] }), f("d", { etiquettes: [" "] })]);
    expect(s.avecEtiquette).toBe(3);
    expect(s.etiquettes[0]).toMatchObject({ categorie: "vip", clients: 3 });
    expect(s.etiquettes[0].liste.map((e) => e.clients)).toEqual([2, 1]);
    expect(s.etiquettes[s.etiquettes.length - 1].categorie).toBe("autres");
  });
});
