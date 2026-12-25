import { describe, expect, it } from "vitest";
import { lireReglages } from "@/lib/reservations";
import { clientsDeLaPeriode, graduations, grouper, lirePeriode, part, pasPour, periodeAvant, statistiques, tauxAnnulation, tauxNoShow, type LigneStat } from "@/lib/reservationsStatistiques";

const l = (jour: string, x: Partial<LigneStat> = {}): LigneStat => ({ jour, service: "soir", couverts: 2, statut: "terminee", origine: "telephone", zone: "salle", client_id: null, ...x });
// 2027-06-07 est un lundi. Fermé le dimanche ; mercredi 9 fermé exceptionnellement
const R = lireReglages({ ouverture: [0, 1, 2, 3, 4, 5, 6].map((j) => ({ midi: j !== 0, soir: j !== 0 })), fermetures: [{ du: "2027-06-09", au: "2027-06-09", motif: "" }] });
const CAP = { salle: 40, pergolas: 20, jardin: 50 };
const S = (lignes: LigneStat[], debut: string | null = "2027-06-07") => statistiques(lignes, "2027-06-07", "2027-06-13", R, CAP, debut);

describe("lirePeriode", () => {
  it("s'arrête à hier, un an au plus", () => {
    expect(lirePeriode("2027-06-01", "2027-06-30", "2027-06-14")).toEqual({ du: "2027-06-01", au: "2027-06-13" });
    for (const [a, b] of [["", "2027-06-01"], ["2027-02-30", "2027-06-01"], ["2027-06-05", "2027-06-01"], ["2027-06-14", "2027-06-14"], ["2026-01-01", "2027-06-01"]]) expect(lirePeriode(a, b, "2027-06-14")).toHaveProperty("erreur");
  });
  it("la période d'avant a la même longueur", () => expect(periodeAvant("2027-06-07", "2027-06-13")).toEqual({ du: "2027-05-31", au: "2027-06-06" }));
});

describe("statistiques", () => {
  it("un couvert compte comme dans le cahier ; no-show, annulée et liste d'attente à part", () => {
    const s = S([l("2027-06-07"), l("2027-06-07", { service: "midi", couverts: 4, statut: "confirmee", origine: "en_ligne" }), l("2027-06-08", { statut: "no_show", couverts: 6 }), l("2027-06-08", { statut: "annulee" }), l("2027-06-08", { statut: "liste_attente" }), l("2027-06-20")]);
    expect(s.total).toMatchObject({ reservations: 2, couverts: 6, noShow: 1, couvertsNoShow: 6, annulees: 1 });
    expect([s.midi.couverts, s.soir.couverts, s.listeAttente, s.sansSuite]).toEqual([4, 2, 1, 1]);
    expect(s.origines.filter((o) => o.reservations > 0)).toEqual([{ origine: "telephone", reservations: 1, couverts: 2 }, { origine: "en_ligne", reservations: 1, couverts: 4 }]);
    expect(Math.round(tauxNoShow(s.total)!)).toBe(33);
    expect(tauxAnnulation(s.total)).toBe(25);
  });
  it("le remplissage : les services ouverts depuis le début du cahier, places à l'abri, jardin à part", () => {
    // Lundi, mardi, jeudi, vendredi, samedi : dix services
    const s = S([l("2027-06-07", { couverts: 30 }), l("2027-06-07", { couverts: 10, zone: "jardin" })]);
    expect(s.total).toMatchObject({ services: 10, placesAbri: 600, abri: 30, jardin: 10, couverts: 40 });
    expect(part(s.total.abri, s.total.placesAbri!)).toBe(5);
    expect(S([l("2027-06-11")], "2027-06-11").total.services).toBe(4);
    // Des couverts un jour fermé : ce service a bien eu lieu
    expect(S([l("2027-06-13")]).total.services).toBe(11);
    expect(statistiques([], "2027-06-07", "2027-06-13", R, { salle: null, pergolas: null, jardin: null }, "2027-06-07").total.placesAbri).toBeNull();
  });
  it("une zone fermée dans les réglages n'offre pas de place, comme dans le cahier", () => {
    const r = { ...R, enLigne: { ...R.enLigne, zones: { ...R.enLigne.zones, midi: { ...R.enLigne.zones.midi, pergolas: "fermee" as const } } } };
    const s = statistiques([l("2027-06-07", { service: "midi", couverts: 40 }), l("2027-06-07", { service: "midi", couverts: 3, zone: "pergolas" })], "2027-06-07", "2027-06-07", r, CAP, "2027-06-07");
    expect(s.midi).toMatchObject({ couverts: 43, abri: 40, placesAbri: 40 });
    expect([s.soir.placesAbri, s.total.placesAbri]).toEqual([60, 100]);
  });
  it("les jours et la semaine", () => {
    const s = S([l("2027-06-07", { couverts: 8 })]);
    expect(s.jours).toHaveLength(7);
    expect(s.jours.map((j) => j.ouvert)).toEqual([true, true, false, true, true, true, false]);
    expect(s.semaine[0]).toEqual({ midi: { couverts: 0, services: 1 }, soir: { couverts: 8, services: 1 } });
    expect(s.jours.reduce((n, j) => n + j.midi + j.soir, 0)).toBe(s.total.couverts);
  });
});

it("clientsDeLaPeriode : un client compte une fois, nouveau s'il n'était jamais venu avant", () => {
  const lignes = [l("2027-06-07", { client_id: "a" }), l("2027-06-08", { client_id: "a" }), l("2027-06-08", { client_id: "b" }), l("2027-06-08"), l("2027-06-08", { client_id: "c", statut: "no_show" }), l("2027-06-01", { client_id: "d" })];
  expect(clientsDeLaPeriode(lignes, "2027-06-07", "2027-06-13", new Map([["a", 0], ["b", 3], ["c", 0]]))).toEqual({ nouveaux: 1, reviennent: 1, sansFiche: 1 });
});

it("grouper et graduations", () => {
  const jours = ["2027-06-05", "2027-06-06", "2027-06-07", "2027-07-01"].map((jour) => ({ jour, midi: 1, soir: 2, ouvert: true }));
  expect(grouper(jours, "semaine").map((g) => [g.du, g.midi, g.soir])).toEqual([["2027-06-05", 2, 4], ["2027-06-07", 1, 2], ["2027-07-01", 1, 2]]);
  expect(grouper(jours, "mois").map((g) => g.midi)).toEqual([3, 1]);
  expect([31, 32, 125, 126].map(pasPour)).toEqual(["jour", "semaine", "semaine", "mois"]);
  expect([graduations(0), graduations(2), graduations(47), graduations(1200)]).toEqual([[0], [0, 1, 2], [0, 20, 40, 60], [0, 500, 1000, 1500]]);
});
