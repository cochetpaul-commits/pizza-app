import { describe, expect, it } from "vitest";
import { lireReglages, type Reservation } from "@/lib/reservations";
import { PLAN_BELLO_MIO, type PlanSalle } from "@/lib/reservationsPlan";
import { autreTable, controlerMouvements, dejaLa, demandeDeplacer, demandeInterchanger, demandeRemettre, destinations, echangeEntre, type Destination, type Echange } from "@/lib/reservationsDeplacement";

const JOUR = "2099-06-10";
const reglages = lireReglages({});
/** Salle : 1 et 2 (2 places), 7 et 10 (4), 50 (2) et 60 (4), groupe GR6PAX = 50 + 60 pour 6 */
const plan: PlanSalle = PLAN_BELLO_MIO;
const resa = (id: string, table_label: string | null, plus: Partial<Reservation> = {}): Reservation =>
  ({ id, jour: JOUR, service: "soir", heure: "20:00", couverts: 2, nom: "Essai", prenom: id.toUpperCase(), statut: "confirmee", zone: "salle", table_label, ...plus }) as Reservation;
const pergolasFermees = { ...reglages, enLigne: { ...reglages.enLigne, zones: { ...reglages.enLigne.zones, soir: { ...reglages.enLigne.zones.soir, pergolas: "fermee" as const } } } };
const vers = (r: Reservation, table: string, autres: Reservation[] = [], p = plan, regl = reglages): Destination => destinations(p, [r, ...autres], r, regl)(table);
const bloquer = (nom: string): PlanSalle => ({ ...plan, salles: plan.salles.map((s) => ({ ...s, tables: s.tables.map((t) => (t.nom === nom ? { ...t, bloquee: true } : t)) })) });

describe("où va une réservation lâchée sur une table", () => {
  it("libre et assez grande : placée, avec la zone de la table", () => {
    expect(vers(resa("a", "1"), "7")).toEqual({ etat: "libre", cible: { tables: ["7"], zone: "salle" } });
    expect(vers(resa("a", "1"), "140")).toEqual({ etat: "libre", cible: { tables: ["140"], zone: "pergolas" } });
    expect(vers(resa("a", "1"), "1")).toEqual({ etat: "meme" });
    expect(vers(resa("a", "1"), "999").etat).toBe("refus");
  });
  it("trop petite, bloquée, fermée à cette heure : l'équipe est prévenue et peut forcer", () => {
    expect(vers(resa("a", "7", { couverts: 4 }), "1")).toEqual({ etat: "petite", cible: { tables: ["1"], zone: "salle" }, raison: "La table 1 a 2 places, pas assez pour 4." });
    expect(vers(resa("a", "1"), "7", [], bloquer("7"))).toMatchObject({ etat: "fermee", raison: "La table 7 est bloquée sur le plan." });
    const heures = lireReglages({ heuresTables: [{ zone: null, tables: ["salle-7"], service: "soir", plages: [{ debut: "21:30", fin: "22:00" }] }] });
    const f = vers(resa("a", "1"), "7", [], plan, heures);
    expect(f.etat).toBe("fermee");
    expect((f as { raison: string }).raison).toMatch(/table 7.*21:30/i);
  });
  it("zone fermée sur ce service (réglage ou jardin) : prévenue, jamais annoncée libre ; ouverte à l'autre service, rien à dire", () => {
    const jardin = lireReglages({ jardin: { position: "ferme" } });
    expect(vers(resa("a", "1"), "201", [], plan, jardin)).toMatchObject({ etat: "fermee", raison: "Le jardin est fermé sur ce service : réglage du cahier." });
    expect(vers(resa("a", "1"), "140", [], plan, pergolasFermees)).toMatchObject({ etat: "fermee", raison: "Pergolas : zone fermée le soir (réglage « Zones par service »)." });
    expect(vers(resa("a", "1", { service: "midi", heure: "12:00" }), "140", [], plan, pergolasFermees).etat).toBe("libre");
    const a = resa("a", "1"), d = { tables: ["201"], zone: "jardin" as const };
    expect(controlerMouvements(demandeDeplacer(a, d), plan, [a], jardin)).toHaveProperty("refus");
    expect(controlerMouvements(demandeDeplacer(a, d, true), plan, [a], jardin)).toMatchObject({ ecrire: [{ table_label: "201", zone: "jardin" }] });
  });
  it("un client encore à table après sa fin prévue ne va pas chez quelqu'un d'assis", () => {
    const a = resa("a", "1", { heure: "19:00", statut: "assise" }), b = resa("b", "7", { heure: "21:15", statut: "assise" }), maintenant = { jour: JOUR, heure: "21:30" };
    expect(destinations(plan, [a, b], a, reglages, maintenant)("7").etat).toBe("prise");
    expect(controlerMouvements(demandeDeplacer(a, { tables: ["7"], zone: "salle" }), plan, [a, b], reglages, maintenant)).toHaveProperty("refus");
    expect(destinations(plan, [a, b], { ...a, statut: "confirmee" }, reglages, maintenant)("7").etat).toBe("libre");
  });
  it("prise pendant son temps de table : la phrase dit par qui ; avant ou après, la table est libre", () => {
    expect(vers(resa("a", "1"), "7", [resa("b", "7", { heure: "20:15" })])).toMatchObject({ etat: "prise", raison: "La table 7 est prise par B Essai (2) à 20:15.", reserve: null });
    expect(vers(resa("a", "1", { heure: "19:00" }), "7", [resa("b", "7", { heure: "22:00" })]).etat).toBe("libre");
    expect(vers(resa("a", "1"), "7", [resa("b", "7", { statut: "annulee" }), resa("c", "7", { statut: "terminee" })]).etat).toBe("libre");
  });
  it("plusieurs tables, d'un bloc : le groupe du plan, sinon la table si elle suffit, sinon des voisines, sinon refus", () => {
    const bloc = (couverts: number) => resa("a", "1 + 2 + 4", { couverts });
    expect(vers(bloc(6), "60")).toMatchObject({ etat: "libre", cible: { tables: ["50", "60"] } });
    expect(vers(bloc(4), "7")).toMatchObject({ etat: "libre", cible: { tables: ["7"] } });
    const voisines = vers(bloc(5), "7");
    expect(voisines.etat).toBe("libre");
    expect((voisines as { cible: { tables: string[] } }).cible.tables).toContain("7");
    expect((voisines as { cible: { tables: string[] } }).cible.tables.length).toBeGreaterThan(1);
    const refus = vers(bloc(60), "7");
    expect(refus).toMatchObject({ etat: "refus" });
    expect((refus as { raison: string }).raison).toMatch(/La table 7 a 4 places, pas assez pour 60/);
  });
  it("un groupe dont une table est prise laisse la place à une solution libre", () => {
    const d = vers(resa("a", "1 + 2 + 4", { couverts: 6 }), "60", [resa("b", "50")]);
    expect(d.etat).toBe("libre");
    expect((d as { cible: { tables: string[] } }).cible.tables).not.toContain("50");
  });
  it("sans table : la table visée si elle suffit, sinon le groupe, sinon la table seule à forcer", () => {
    expect(vers(resa("a", null), "50")).toMatchObject({ etat: "libre", cible: { tables: ["50"] } });
    expect(vers(resa("a", null, { couverts: 6 }), "50")).toMatchObject({ etat: "libre", cible: { tables: ["50", "60"] } });
    expect(vers(resa("a", null, { couverts: 60 }), "50")).toMatchObject({ etat: "petite", cible: { tables: ["50"] } });
  });
});

describe("interchanger deux tables", () => {
  const e = (r: Reservation, autre: Reservation, tiers: Reservation[] = [], p = plan) => echangeEntre(p, [r, autre, ...tiers], r, [autre], reglages);
  const raison = (x: Echange) => (x.possible ? null : x.raison);
  it("chacun tient chez l'autre : chacun prend les tables de l'autre, et sa zone", () => {
    expect(e(resa("a", "1"), resa("b", "140", { zone: "pergolas" }))).toMatchObject({ possible: true, versR: { tables: ["140"], zone: "pergolas" }, versAutre: { tables: ["1"], zone: "salle" }, reserve: null });
    expect(e(resa("a", "50 + 60", { couverts: 4 }), resa("b", "7", { couverts: 4 }))).toMatchObject({ possible: true, versR: { tables: ["7"] }, versAutre: { tables: ["50", "60"] } });
  });
  it("impossible : la raison est dite", () => {
    expect(raison(e(resa("a", "1"), resa("b", "7", { couverts: 4 })))).toBe("B Essai (4) ne tient pas à la table 1 (2 places)");
    expect(raison(e(resa("a", null), resa("b", "7")))).toMatch(/pas encore de table/);
    expect(raison(e(resa("a", "1", { heure: "19:00" }), resa("b", "7", { heure: "20:15" }), [resa("c", "1", { heure: "21:15" })]))).toBe("La table 1 : aussi C Essai (2) à 21:15");
    expect(raison(echangeEntre(plan, [], resa("a", "1"), [resa("b", "7"), resa("c", "7")], reglages))).toMatch(/2 réservations/);
    expect(raison(e(resa("a", "1 + 2", { couverts: 4 }), resa("b", "2 + 4", { couverts: 4 })))).toBe("Elles partagent déjà la table 2");
  });
  it("table bloquée : possible, avec l'avertissement", () => {
    expect(e(resa("a", "1"), resa("b", "7"), [], bloquer("7"))).toMatchObject({ possible: true, reserve: "La table 7 est bloquée sur le plan." });
  });
});

it("attribution automatique : ni la table visée, ni celle qu'elle quitte, sa zone d'abord", () => {
  const r = resa("a", "1"), b = resa("b", "2");
  const c = autreTable(plan, [r, b], r, ["2"], reglages);
  expect(c?.zone).toBe("salle");
  expect(["1", "2"]).not.toContain(c?.tables[0]);
  expect(autreTable(plan, [r], { ...r, couverts: 150 }, ["2"], reglages)).toBeNull();
  // Sa zone est fermée ce soir : on ne l'y remet pas
  expect(autreTable(plan, [resa("p", "140", { zone: "pergolas" })], resa("p", "140", { zone: "pergolas" }), ["1"], pergolasFermees)?.zone).toBe("salle");
});

describe("ce que le serveur vérifie", () => {
  const a = resa("a", "1"), b = resa("b", "7");
  const refus = (c: ReturnType<typeof controlerMouvements>) => ("refus" in c ? c.refus : null);
  it("un déplacement libre : la zone suit la table", () => {
    expect(controlerMouvements(demandeDeplacer(a, { tables: ["140"], zone: "pergolas" }), plan, [a, b], reglages)).toEqual({ ecrire: [{ id: "a", table_label: "140", zone: "pergolas" }] });
  });
  it("table, heure ou couverts changés entre-temps, réservation partie ou annulée : refusé", () => {
    const d = demandeDeplacer(a, { tables: ["2"], zone: "salle" });
    for (const x of [{ table_label: "3" }, { heure: "20:15" }, { couverts: 3 }, { jour: "2099-06-11" }]) expect(controlerMouvements(d, plan, [{ ...a, ...x }], reglages)).toMatchObject({ change: true });
    expect(controlerMouvements(d, plan, [], reglages)).toMatchObject({ change: true });
    expect(refus(controlerMouvements(d, plan, [{ ...a, statut: "annulee" }], reglages))).toMatch(/n'occupe plus/);
  });
  it("une table prise n'est jamais forcée ; trop petite ou bloquée, oui", () => {
    expect(refus(controlerMouvements(demandeDeplacer(a, { tables: ["7"], zone: "salle" }, true), plan, [a, b], reglages))).toMatch(/La table 7 est prise par B Essai \(2\) à 20:00/);
    const gros = resa("a", "7", { couverts: 4 });
    expect(refus(controlerMouvements(demandeDeplacer(gros, { tables: ["1"], zone: "salle" }), plan, [gros], reglages))).toMatch(/pas assez pour 4/);
    expect(controlerMouvements(demandeDeplacer(gros, { tables: ["1"], zone: "salle" }, true), plan, [gros], reglages)).toHaveProperty("ecrire");
    expect(refus(controlerMouvements(demandeDeplacer(a, { tables: ["8"], zone: "salle" }), bloquer("8"), [a], reglages))).toMatch(/bloquée/);
    expect(refus(controlerMouvements(demandeDeplacer(a, { tables: ["999"], zone: "salle" }), plan, [a], reglages))).toMatch(/plus dans les plans/);
  });
  it("un échange passe d'un bloc, et « Annuler » remet les deux", () => {
    const e = echangeEntre(plan, [a, b], a, [b], reglages);
    if (!e.possible) throw new Error(e.raison);
    expect(controlerMouvements(demandeInterchanger(a, e), plan, [a, b], reglages)).toEqual({ ecrire: [{ id: "a", table_label: "7", zone: "salle" }, { id: "b", table_label: "1", zone: "salle" }] });
    const apres = [{ ...a, table_label: "7" }, { ...b, table_label: "1" }];
    expect(controlerMouvements(demandeRemettre([a, b], apres), plan, apres, reglages)).toEqual({ ecrire: [{ id: "a", table_label: "1", zone: "salle" }, { id: "b", table_label: "7", zone: "salle" }] });
    const tiers = resa("c", "2");
    expect(controlerMouvements({ ...demandeInterchanger(a, e), mouvements: [demandeInterchanger(a, e).mouvements[0], { id: "c", attendu: { table_label: "2", heure: "20:00", couverts: 2 }, table_label: "1" }] }, plan, [a, b, tiers], reglages)).toMatchObject({ change: true });
  });
  it("« Annuler » rend « sans table » et la zone demandée ; si la place a été prise depuis, il le dit", () => {
    const avant = resa("a", null, { zone: "jardin" }), apres = resa("a", "7");
    expect(controlerMouvements(demandeRemettre([avant], [apres]), plan, [apres], reglages)).toEqual({ ecrire: [{ id: "a", table_label: null, zone: "jardin" }] });
    expect(refus(controlerMouvements(demandeRemettre([a], [apres]), plan, [apres, resa("c", "1")], reglages))).toMatch(/La table 1 est prise par C Essai/);
  });
  it("« Annuler » retrouve une table déjà partagée avant le geste, mais pas une place prise depuis", () => {
    const x = resa("x", "7"), y = resa("y", "7"), apres = { ...x, table_label: "10" }, avec = { x: dejaLa([x, y], x, reglages) };
    expect(avec.x).toEqual(["y"]);
    expect(controlerMouvements(demandeRemettre([x], [apres], avec), plan, [apres, y], reglages)).toMatchObject({ ecrire: [{ id: "x", table_label: "7" }] });
    expect(refus(controlerMouvements(demandeRemettre([x], [apres], avec), plan, [apres, y, resa("z", "7")], reglages))).toMatch(/prise par Z Essai/);
    const force = demandeDeplacer(apres, { tables: ["7"], zone: "salle" }, true);
    expect(controlerMouvements({ ...force, mouvements: [{ ...force.mouvements[0], avec: ["y"] }] }, plan, [apres, y], reglages)).toHaveProperty("refus");
  });
});
