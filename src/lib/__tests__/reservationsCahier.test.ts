import { describe, expect, it } from "vitest";
import { reglagesDefaut, type Reservation } from "@/lib/reservations";
import { chercherResas, choixTient, dansOnglet, decalerMois, groupesCreneaux, horsTotal, joursDuMois, serviceDuJour, servicesVus, sortieOnglet } from "@/lib/reservationsCahier";
import { compteursService } from "@/lib/reservationsPrise";

const JOUR = "2026-12-26"; // un samedi
let n = 0;
const resa = (p: Partial<Reservation>): Reservation => ({
  id: `r${++n}`, jour: JOUR, heure: "19:00", service: "soir", couverts: 2, nom: "Essai", prenom: null, civilite: null, pris_par: null, telephone: null, email: null,
  zone: "salle", table_label: null, statut: "confirmee", origine: "telephone", notes: null, client_id: null, ...p,
});
const R = reglagesDefaut();

describe("le service montré au départ", () => {
  const fermeLe = (s: "midi" | "soir") => ({ ...R, fermetures: [{ du: JOUR, duService: s, au: JOUR, auService: s, motif: "" }] });
  it("celui de l'heure qu'il est aujourd'hui, le midi un autre jour", () => {
    expect(serviceDuJour(JOUR, { jour: JOUR, heure: "11:00" }, [], R)).toBe("midi");
    expect(serviceDuJour(JOUR, { jour: JOUR, heure: "18:00" }, [], R)).toBe("soir");
    expect(serviceDuJour("2026-12-27", { jour: JOUR, heure: "18:00" }, [], R)).toBe("midi");
  });
  it("midi fermé et vide : le soir ; mais des réservations du midi restent montrées", () => {
    expect(serviceDuJour(JOUR, { jour: JOUR, heure: "11:00" }, [], fermeLe("midi"))).toBe("soir");
    expect(serviceDuJour(JOUR, { jour: "2026-12-20", heure: "20:00" }, [], fermeLe("midi"))).toBe("soir");
    expect(serviceDuJour(JOUR, { jour: JOUR, heure: "11:00" }, [resa({ service: "midi", heure: "12:00" })], fermeLe("midi"))).toBe("midi");
  });
  it("le soir fermé ne ramène pas au midi passé ; tout fermé, rien ne change", () => {
    expect(serviceDuJour(JOUR, { jour: JOUR, heure: "19:00" }, [], fermeLe("soir"))).toBe("soir");
    expect(serviceDuJour(JOUR, { jour: "2026-12-20", heure: "10:00" }, [], { ...R, fermetures: [{ du: JOUR, au: JOUR, motif: "" }] })).toBe("midi");
  });
});

it("le service choisi à la main : aujourd'hui jusqu'au changement de moment, un autre jour jusqu'au lendemain", () => {
  const demain = "2026-12-27";
  expect(choixTient(`${JOUR}|midi`, `${JOUR}|midi`, JOUR, JOUR)).toBe(true);
  expect(choixTient(`${JOUR}|midi`, `${JOUR}|soir`, JOUR, JOUR)).toBe(false);
  expect(choixTient(`${JOUR}|midi`, `${JOUR}|soir`, demain, JOUR)).toBe(true);
  expect(choixTient(`${JOUR}|soir`, `${demain}|midi`, "2026-12-28", demain)).toBe(false);
});

describe("les onglets", () => {
  const liste = [resa({}), resa({ statut: "a_reconfirmer" }), resa({ statut: "assise" }), resa({ statut: "en_attente" }), resa({ statut: "terminee" }), resa({ statut: "annulee" }), resa({ statut: "annulee" }), resa({ statut: "no_show" }), resa({ statut: "liste_attente" })];
  it("chaque onglet montre exactement ce que son compteur compte", () => {
    const c = compteursService(liste, "soir");
    for (const o of ["aVenir", "enSalle", "enAttente", "terminees"] as const) expect(liste.filter((r) => dansOnglet(r.statut, o)).length).toBe(c[o].reservations);
  });
  it("Total montre tout, et dit ce qu'il ne compte pas", () => {
    expect(liste.every((r) => dansOnglet(r.statut, "total"))).toBe(true);
    expect(horsTotal(liste)).toBe("1 en liste d'attente, 2 annulées, 1 no-show");
    expect(horsTotal([resa({})])).toBeNull();
  });
  it("une ligne qui sort de l'onglet dit où la retrouver", () => {
    expect(sortieOnglet(resa({ prenom: "Ana", statut: "arrivee" }), "aVenir")).toBe("Ana Essai : arrivé. À retrouver dans « En salle ».");
    expect(sortieOnglet(resa({ statut: "annulee" }), "aVenir")).toContain("« Total »");
    expect(sortieOnglet(resa({ statut: "arrivee" }), "enSalle")).toBeNull();
    expect(sortieOnglet(resa({ statut: "arrivee" }), "total")).toBeNull();
  });
});

describe("la recherche dans la journée", () => {
  const ana = resa({ prenom: "Élodie", nom: "Le Bidon-Test", telephone: "+33639980012" }), bob = resa({ prenom: "Bob", nom: "Cœur", telephone: "+447911123456", service: "midi", heure: "12:00" });
  const noms = (t: string) => chercherResas([ana, bob], t).map((r) => r.prenom);
  it("par le nom ou le prénom, sans accents, dans n'importe quel ordre", () => {
    for (const t of ["elodie", "ÉLO", "bidon elo", "test"]) expect(noms(t)).toEqual(["Élodie"]);
    expect(noms("coeur")).toEqual(["Bob"]);
    expect(noms("don")).toEqual([]);
  });
  it("par le numéro, français ou avec l'indicatif, espacé ou non", () => {
    for (const t of ["0639", "06 39 98", "+33 6 39", "0012"]) expect(noms(t)).toEqual(["Élodie"]);
    expect(noms("7911")).toEqual(["Bob"]);
  });
  it("rien de tapé, un seul chiffre ou des signes : rien", () => { for (const t of ["", "  ", "6", "+", "?"]) expect(noms(t)).toEqual([]); });
});

describe("l'en-tête d'un créneau", () => {
  const capacites = { salle: 40, pergolas: 20, jardin: null }, instant = { jour: "2026-12-20", heure: "10:00" };
  const liste = [resa({ couverts: 4, client_id: "a" }), resa({ couverts: 3, statut: "annulee" }), resa({ heure: "19:30", couverts: 2, client_id: "b" }), resa({ heure: "12:00", service: "midi", couverts: 9 })];
  const base = { duJour: liste, service: "soir" as const, jour: JOUR, reglages: { ...R, maxParCreneau: 12 }, capacites, instant, chargees: liste, avant: { a: 0, b: 3 } };
  it("compte ceux qui arrivent face à la limite, ceux à table face aux places, et les nouveaux", () => {
    const [a, b] = groupesCreneaux(base);
    expect(a).toMatchObject({ heure: "19:00", reservations: 1, arrivent: 4, limite: 12, presents: 4, places: 60, nouveaux: 1 });
    expect(b).toMatchObject({ heure: "19:30", arrivent: 2, presents: 6, nouveaux: 0 });
    expect(a.lignes).toHaveLength(2);
  });
  it("un créneau écoulé garde à table ceux qui ont fini depuis ; à venir, leur table est libre", () => {
    const finie = [resa({ couverts: 4, statut: "terminee" }), resa({ heure: "20:30", couverts: 2 })], g = (heure: string, jour = JOUR) => groupesCreneaux({ ...base, duJour: finie, instant: { jour, heure } }).map((x) => x.presents);
    expect(g("19:50")).toEqual([4, 2]);
    expect(g("10:00")).toEqual([0, 2]);
    expect(g("10:00", "2026-12-27")[0]).toBe(4);
  });
  it("filtrée, la liste garde les chiffres du créneau entier et tait les créneaux vides", () => {
    const g = groupesCreneaux({ ...base, montrer: (r) => r.statut === "annulee" });
    expect(g).toHaveLength(1);
    expect(g[0]).toMatchObject({ heure: "19:00", arrivent: 4 });
    expect(g[0].lignes).toHaveLength(1);
  });
});

it("« Total » montre midi puis soir", () => { expect(servicesVus("jour")).toEqual(["midi", "soir"]); expect(servicesVus("soir")).toEqual(["soir"]); });

describe("le mois du calendrier", () => {
  it("des semaines entières, du lundi au dimanche", () => {
    const d = joursDuMois("2026-12");
    expect([d[0], d[d.length - 1], d.length]).toEqual(["2026-11-30", "2027-01-03", 35]);
    expect(joursDuMois("2027-02")).toHaveLength(28);
    expect(joursDuMois("2027-03")[0]).toBe("2027-03-01");
  });
  it("passe d'une année à l'autre", () => { expect(decalerMois("2026-12", 1)).toBe("2027-01"); expect(decalerMois("2026-01", -1)).toBe("2025-12"); });
});
