import { describe, expect, it } from "vitest";
import { placesOuvertes, reglagesDefaut, remplissage, resumeReservation, zoneComptee, type Reservation } from "@/lib/reservations";
import { couvertsPresents } from "@/lib/reservationsPlan";

const JOUR = "2026-12-26";
const resa = (p: Partial<Reservation>): Reservation => ({
  id: "x", jour: JOUR, heure: "19:00", service: "soir", couverts: 2, nom: "Essai", prenom: null, civilite: null, pris_par: null, telephone: null, email: null,
  zone: null, table_label: null, statut: "confirmee", origine: "telephone", notes: null, client_id: null, ...p,
});
const R = reglagesDefaut();

describe("remplissage d'un créneau", () => {
  it("presque plein à partir de 80 % de la limite, plein à la limite et au-delà", () => {
    expect(remplissage(0, 20)).toBe("libre");
    expect(remplissage(15, 20)).toBe("libre");
    expect(remplissage(16, 20)).toBe("presque");
    expect(remplissage(19, 20)).toBe("presque");
    expect(remplissage(20, 20)).toBe("plein");
    expect(remplissage(25, 20)).toBe("plein");
  });
  it("sans limite, jamais plein", () => { expect(remplissage(300, null)).toBe("libre"); });
});

describe("places d'un service", () => {
  const OUVERTES = { salle: "en_ligne", pergolas: "en_ligne", jardin: "en_ligne" } as const;
  it("l'abri, et le jardin seulement quand il est ouvert", () => {
    expect(placesOuvertes({ salle: 40, pergolas: 20, jardin: 30 }, true, OUVERTES)).toEqual({ places: 90, zones: ["salle", "pergolas", "jardin"] });
    expect(placesOuvertes({ salle: 40, pergolas: 20, jardin: 30 }, false, OUVERTES)).toEqual({ places: 60, zones: ["salle", "pergolas"] });
  });
  it("un jardin sans places réglées n'est pas compté, ses couverts non plus", () => {
    const cap = { salle: 60, pergolas: null, jardin: null }, { places, zones } = placesOuvertes(cap, true, OUVERTES);
    const liste = [resa({ id: "a", couverts: 35 }), resa({ id: "p", couverts: 5, zone: "pergolas" }), resa({ id: "j", couverts: 25, zone: "jardin" })];
    expect(places).toBe(60);
    expect(couvertsPresents(liste.filter((r) => zones.includes(zoneComptee(r.zone, cap))), JOUR, "19:00", R)).toBe(40);
  });
  it("une zone réglée « fermée » sur le service n'est pas comptée", () => {
    expect(placesOuvertes({ salle: 40, pergolas: 20, jardin: 30 }, true, { ...OUVERTES, pergolas: "fermee" })).toEqual({ places: 70, zones: ["salle", "jardin"] });
    expect(placesOuvertes({ salle: 40, pergolas: 20, jardin: 30 }, true, { ...OUVERTES, jardin: "fermee" })).toEqual({ places: 60, zones: ["salle", "pergolas"] });
  });
  it("pergolas sans places propres : elles restent avec la salle", () => {
    expect(placesOuvertes({ salle: 60, pergolas: null, jardin: 30 }, false, { ...OUVERTES, pergolas: "fermee" })).toEqual({ places: 60, zones: ["salle"] });
    expect(placesOuvertes({ salle: 60, pergolas: null, jardin: 30 }, true, { ...OUVERTES, salle: "fermee", pergolas: "fermee" })).toEqual({ places: 30, zones: ["jardin"] });
  });
  it("inconnues tant que l'abri n'est pas réglé : tous les couverts comptent", () => {
    expect(placesOuvertes({ salle: null, pergolas: null, jardin: 30 }, true, OUVERTES)).toEqual({ places: null, zones: ["salle", "pergolas", "jardin"] });
  });
});

describe("couverts présents à une heure", () => {
  it("compte ceux qui arrivent et ceux dont le temps de table n'est pas fini", () => {
    // 2 couverts : 1h45 de table (19:00 à 20:45) ; 4 couverts : 2h (20:00 à 22:00)
    const liste = [resa({ id: "a" }), resa({ id: "b", heure: "20:00", couverts: 4 })];
    expect(couvertsPresents(liste, JOUR, "18:45", R)).toBe(0);
    expect(couvertsPresents(liste, JOUR, "19:00", R)).toBe(2);
    expect(couvertsPresents(liste, JOUR, "20:30", R)).toBe(6);
    expect(couvertsPresents(liste, JOUR, "20:45", R)).toBe(4);
    expect(couvertsPresents(liste, JOUR, "22:00", R)).toBe(0);
  });
  it("suit la durée propre au créneau", () => {
    const r = { ...R, creneaux: { midi: {}, soir: { "19:00": { enLigne: true, maxResa: null, maxCouverts: null, durees: [60, null, null, null, null, null] } } } };
    expect(couvertsPresents([resa({})], JOUR, "20:15", r)).toBe(0);
  });
  it("écarte l'autre jour, la réservation modifiée, et ce qui n'occupe pas de table", () => {
    const liste = [resa({ id: "a", jour: "2026-12-27" }), resa({ id: "moi" }), ...(["annulee", "no_show", "liste_attente", "terminee"] as const).map((statut) => resa({ id: statut, statut }))];
    expect(couvertsPresents(liste, JOUR, "19:00", R, "moi")).toBe(0);
  });
  it("des clients restés après leur fin prévue sont encore là", () => {
    const liste = [resa({ statut: "assise" })];
    expect(couvertsPresents(liste, JOUR, "21:00", R)).toBe(0);
    expect(couvertsPresents(liste, JOUR, "21:00", R, null, { jour: JOUR, heure: "20:50" })).toBe(2);
    expect(couvertsPresents(liste, JOUR, "21:15", R, null, { jour: JOUR, heure: "20:50" })).toBe(0);
  });
});

describe("résumé d'une réservation", () => {
  it("se lit d'une traite", () => {
    expect(resumeReservation({ couverts: 4, jour: JOUR, heure: "20:00", zone: "salle" }, "2026-12-24")).toBe("4 couverts, samedi 26 décembre, 20:00, Salle");
    expect(resumeReservation({ couverts: 1, jour: JOUR, heure: "20:00", zone: null, table: "12 + 13" }, "2026-12-24")).toBe("1 couvert, samedi 26 décembre, 20:00, table 12 + 13");
  });
  it("tait ce qui n'est pas choisi, et dit l'année quand elle change", () => {
    expect(resumeReservation({ couverts: 2, jour: null, heure: null, zone: null, table: " " }, "2026-12-24")).toBe("2 couverts");
    expect(resumeReservation({ couverts: null, jour: "2027-01-02", heure: null, zone: null }, "2026-12-24")).toBe("samedi 2 janvier 2027");
  });
});
