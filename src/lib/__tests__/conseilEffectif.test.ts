import { describe, expect, it } from "vitest";
import { conseilSemaine, personnesPour, presents, rythmes, servicesDuShift, type CouvertsService, type ShiftConseil } from "@/lib/planning/conseilEffectif";

const equipeDe = (id: string) => (id.startsWith("s") ? "Salle" : id.startsWith("c") ? "Cuisine" : null);
const shift = (employe_id: string, date: string, heure_debut: string, heure_fin: string): ShiftConseil => ({ employe_id, date, heure_debut, heure_fin });
// Quatre vendredis soir passés : 100, 120, 110, 130 couverts, 4 en salle et 3 en cuisine
const vendredis = ["2026-11-27", "2026-12-04", "2026-12-11", "2026-12-18"];
const histo: CouvertsService[] = vendredis.map((date, i) => ({ date, service: "soir", couverts: [100, 120, 110, 130][i] }));
const passes: ShiftConseil[] = vendredis.flatMap((d) => [...["s1", "s2", "s3", "s4"].map((e) => shift(e, d, "18:00", "23:30")), ...["c1", "c2", "c3"].map((e) => shift(e, d, "17:00", "23:00"))]);

describe("conseil d'effectif", () => {
  it("un shift tient le midi, le soir, ou les deux", () => {
    expect(servicesDuShift({ heure_debut: "10:00", heure_fin: "14:30" }, 16)).toEqual(["midi"]);
    expect(servicesDuShift({ heure_debut: "18:00", heure_fin: "00:30" }, 16)).toEqual(["soir"]);
    expect(servicesDuShift({ heure_debut: "10:00", heure_fin: "23:00" }, 16)).toEqual(["midi", "soir"]);
    expect(servicesDuShift({ heure_debut: "10:00", heure_fin: "16:30" }, 16)).toEqual(["midi"]);
  });
  it("compte des personnes, pas des shifts", () => {
    const s = [shift("s1", "2026-12-25", "18:00", "20:00"), shift("s1", "2026-12-25", "20:30", "23:00"), shift("s2", "2026-12-25", "18:00", "23:00"), shift("x9", "2026-12-25", "18:00", "23:00")];
    expect(presents(s, "2026-12-25", "soir", equipeDe, 16)).toEqual(new Map([["Salle", 2]]));
  });
  it("rythme : médiane des couverts par personne, à partir de trois services", () => {
    expect(rythmes(histo, passes, equipeDe, 16)).toEqual([{ equipe: "Cuisine", couvertsParPersonne: 38.3, services: 4 }, { equipe: "Salle", couvertsParPersonne: 28.8, services: 4 }]);
    expect(rythmes(histo.slice(0, 2), passes, equipeDe, 16)).toEqual([]);
  });
  it("arrondit au-dessus avec une petite tolérance", () => {
    expect(personnesPour(115, 28.8)).toBe(4);
    expect(personnesPour(90, 28.8)).toBe(3);
    expect(personnesPour(10, 28.8)).toBe(1);
    expect(personnesPour(100, 0)).toBeNull();
  });
  it("semaine : moyenne du même jour et du même service, jamais sous les réservations", () => {
    const r = rythmes(histo, passes, equipeDe, 16);
    const base = { histo, rythmes: r, equipes: ["Cuisine", "Salle"], equipeDe, debutSoir: 16, fermes: new Set([0]) };
    const [ven, sam, dim] = conseilSemaine({ ...base, jours: ["2026-12-25", "2026-12-26", "2026-12-27"], reservations: [], shiftsSemaine: [shift("s1", "2026-12-25", "18:00", "23:00"), shift("s2", "2026-12-25", "18:00", "23:00")] });
    expect(ven.services).toHaveLength(1);
    expect(ven.services[0]).toMatchObject({ service: "soir", attendus: 115, mini: 100, maxi: 130, observes: 4, reserves: 0 });
    expect(ven.services[0].equipes).toEqual([{ equipe: "Cuisine", planifies: 0, conseil: 3 }, { equipe: "Salle", planifies: 2, conseil: 4 }]);
    expect(sam.services).toEqual([]);
    expect(dim.services).toEqual([]);
    const [plein] = conseilSemaine({ ...base, jours: ["2026-12-25"], reservations: [{ date: "2026-12-25", service: "soir", couverts: 150 }], shiftsSemaine: [] });
    expect(plein.services[0]).toMatchObject({ attendus: 150, reserves: 150 });
    expect(plein.services[0].equipes[1]).toEqual({ equipe: "Salle", planifies: 0, conseil: 6 });
  });
  it("sans assez d'historique : pas de moyenne inventée", () => {
    const [j] = conseilSemaine({ jours: ["2026-12-25"], histo: histo.slice(0, 2), reservations: [], shiftsSemaine: [], rythmes: [], equipes: ["Salle"], equipeDe, debutSoir: 16, fermes: new Set() });
    expect(j.services[0]).toMatchObject({ attendus: null, observes: 2 });
    expect(j.services[0].equipes[0].conseil).toBeNull();
  });
});
