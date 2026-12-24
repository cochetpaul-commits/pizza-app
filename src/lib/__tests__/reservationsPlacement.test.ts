import { describe, expect, it } from "vitest";
import { ouEnBref, reglagesDefaut, type Reservation } from "@/lib/reservations";
import { PLAN_BELLO_MIO, type PlanSalle } from "@/lib/reservationsPlan";
import { attribuerTables, capaciteTables, confirmerAttribution, enumerer, occupeUneTable, phraseHorsZone, phraseTouchee, tablesHorsZone, tropPetit } from "@/lib/reservationsPlacement";

const JOUR = "2099-06-10";
const reglages = reglagesDefaut([]);
const pour = (couverts: number, heure = "20:00") => ({ jour: JOUR, service: "soir" as const, heure, couverts });
const resa = (table_label: string | null, plus: Partial<Reservation> = {}): Reservation => ({ id: `r-${table_label}`, ...pour(2), nom: "Essai", statut: "confirmee", zone: "salle", table_label, ...plus }) as Reservation;
/** Le plan de départ, plus un groupe autour de la table 1 (2 + 2 + 4 places) et un groupe où l'on serre */
const plan: PlanSalle = {
  ...PLAN_BELLO_MIO,
  groupes: [...PLAN_BELLO_MIO.groupes,
    { id: "g1", nom: "Angle", salle: "salle", tables: ["1", "50", "60"], min: 7, max: 8, enLigne: true },
    { id: "serre", nom: "Serré", salle: "salle", tables: ["70", "80"], min: 4, max: 5, enLigne: true }],
};

describe("capacité des tables choisies", () => {
  it("somme des places, ou maxi déclaré du groupe composé exactement de ces tables", () => {
    expect(capaciteTables("1", plan)).toBe(2);
    expect(capaciteTables("50 + 60", plan)).toBe(6);
    expect(capaciteTables("80 + 70", plan)).toBe(5);
    expect(capaciteTables("70 + 80 + 1", plan)).toBe(6);
  });
  it("8 sur une table de 2 : trop petit ; juste ce qu'il faut : non", () => {
    expect(tropPetit("1", 8, plan)).toBe(2);
    expect(tropPetit("70 + 80", 5, plan)).toBeNull();
    expect(tropPetit("70 + 80", 6, plan)).toBe(5);
  });
  it("sans table, ou table écrite à la main absente du plan : rien ne bloque", () => {
    for (const t of [null, "", "Terrasse 9", "1 + Terrasse 9"]) expect(tropPetit(t, 20, plan)).toBeNull();
  });
});

describe("zone demandée et tables choisies", () => {
  it("aucune des tables n'est dans la zone : elles sont signalées", () => {
    expect(tablesHorsZone("7", "pergolas", plan).map((t) => t.nom)).toEqual(["7"]);
    expect(phraseHorsZone("7", "pergolas", plan)).toBe("La table 7 est en salle, pas sous les pergolas.");
    expect(phraseHorsZone("50 + 60", "jardin", plan)).toBe("Les tables 50 et 60 sont en salle, pas au jardin.");
  });
  it("bonne zone, une table sur deux dans la zone, sans zone, sans table ou hors plan : rien", () => {
    for (const [t, z] of [["7", "salle"], ["7 + 110", "pergolas"], ["7", null], ["", "salle"], [null, "salle"], ["Terrasse 9", "salle"]] as const) {
      expect(tablesHorsZone(t, z, plan)).toEqual([]);
      expect(phraseHorsZone(t, z, plan)).toBeNull();
    }
  });
});

describe("attribution d'office", () => {
  it("dix couverts, aucune table touchée : des tables où dix tiennent, et leur zone", () => {
    const a = attribuerTables(plan, [], pour(10), reglages)!;
    expect(capaciteTables(a.tables.join(" + "), plan)).toBeGreaterThanOrEqual(10);
    expect(a.zone).toBe("salle");
  });
  it("la table touchée est gardée tant qu'on y tient", () => {
    expect(attribuerTables(plan, [], pour(2), reglages, { depart: "1" })).toEqual({ tables: ["1"], zone: "salle", touchee: true });
  });
  it("trop petite : le groupe du plan qui la contient, expliqué en une phrase", () => {
    const a = attribuerTables(plan, [], pour(8), reglages, { depart: "1" });
    expect(a).toEqual({ tables: ["1", "50", "60"], zone: "salle" });
    expect(phraseTouchee({ nom: "1", max: 2 }, 8, a)).toBe("La table 1 a 2 places : tables 1, 50 et 60 proposées pour 8.");
  });
  it("ce groupe est pris ou bloqué : la proposition habituelle, jamais une table prise", () => {
    const a = attribuerTables(plan, [resa("60")], pour(6), reglages, { depart: "1" })!;
    expect(a.tables).not.toContain("60");
    expect(attribuerTables(plan, [resa("60")], pour(8), reglages, { depart: "1" })?.tables ?? []).not.toContain("60");
    const bloque = { ...plan, salles: plan.salles.map((s) => ({ ...s, tables: s.tables.map((t) => (t.nom === "50" ? { ...t, bloquee: true } : t)) })) };
    expect(attribuerTables(bloque, [], pour(8), reglages, { depart: "1" })?.tables ?? []).not.toContain("50");
  });
  it("une autre zone demandée fait oublier la table touchée", () => {
    expect(attribuerTables(plan, [], pour(2), reglages, { depart: "1", zone: "pergolas" })!.zone).toBe("pergolas");
  });
  it("rien ne convient : null, et la phrase le dit", () => {
    expect(attribuerTables(plan, [], pour(150), reglages, { depart: "1" })).toBeNull();
    expect(phraseTouchee({ nom: "1", max: 2 }, 150, null)).toBe("La table 1 a 2 places, pas assez pour 150.");
  });
});

describe("à l'enregistrement", () => {
  it("encore libre : la même", () => {
    expect(confirmerAttribution(plan, [], pour(4), reglages, "7")).toEqual({ label: "7", zone: "salle" });
  });
  it("prise entre-temps par un autre poste : une autre, par la même règle", () => {
    const c = confirmerAttribution(plan, [resa("7")], pour(4), reglages, "7", { zone: "salle" });
    expect(c.label).not.toBeNull();
    expect(c.label).not.toBe("7");
    expect(tropPetit(c.label, 4, plan)).toBeNull();
  });
  it("prise à une autre heure : elle est gardée", () => {
    expect(confirmerAttribution(plan, [resa("7", { heure: "12:00", service: "midi" })], pour(4), reglages, "7").label).toBe("7");
  });
  it("plus rien : sans table, dans la zone demandée", () => {
    expect(confirmerAttribution(plan, [], pour(150), reglages, null, { zone: "pergolas" })).toEqual({ label: null, zone: "pergolas" });
  });
});

it("états qui n'occupent pas de table", () => {
  expect((["annulee", "no_show", "liste_attente", "terminee"] as const).some(occupeUneTable)).toBe(false);
  expect((["en_attente", "confirmee", "assise"] as const).every(occupeUneTable)).toBe(true);
});
it("textes", () => {
  expect(enumerer(["50", "60", "70"])).toBe("50, 60 et 70");
  expect([ouEnBref("pergolas", "110"), ouEnBref("salle", "50 + 60"), ouEnBref("salle", null), ouEnBref(null, "12"), ouEnBref(null, " ")]).toEqual(["Pergolas · 110", "Salle · 50 + 60", "Salle", "table 12", null]);
});
