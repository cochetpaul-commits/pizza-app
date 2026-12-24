import { describe, expect, it } from "vitest";
import type { Reservation } from "@/lib/reservations";
import { dateFeuille, editionFeuille, feuilleService, totalFeuille } from "@/lib/reservationsFeuille";

/** Noms et numéros inventés */
const JOUR = "2026-12-24", INSTANT = { jour: JOUR, heure: "18:30" };
let n = 0;
const resa = (p: Partial<Reservation>): Reservation => ({
  id: `r${++n}`, jour: JOUR, heure: "19:00", service: "soir", couverts: 2, nom: "Essai", prenom: null, civilite: null, pris_par: null, telephone: null, email: null,
  zone: null, table_label: null, statut: "confirmee", origine: "telephone", notes: null, client_id: null, ...p,
});
const feuille = (duJour: Reservation[], vip = {}) => feuilleService({ duJour, service: "soir", instant: INSTANT, vip });

describe("les lignes de la feuille de service", () => {
  it("le service demandé seulement, par heure puis par nom", () => {
    const f = feuille([resa({ heure: "20:30", nom: "Morvan" }), resa({ heure: "19:00", nom: "Tanguy" }), resa({ heure: "19:00", nom: "Briand" }), resa({ heure: "12:30", service: "midi", nom: "Midi" })]);
    expect(f.lignes.map((l) => `${l.heure} ${l.nom}`)).toEqual(["19:00 Briand", "19:00 Tanguy", "20:30 Morvan"]);
  });
  it("une ligne complète : prénom, table, zone, numéro lisible, notes", () => {
    const [l] = feuille([resa({ id: "a", prenom: "Anna", nom: "Morvan", couverts: 4, zone: "salle", table_label: "50 + 60", telephone: "+33639980001", notes: " Allergie aux noix " })]).lignes;
    expect(l).toEqual({ id: "a", heure: "19:00", nom: "Anna Morvan", couverts: 4, zone: "Salle", table: "50 + 60", telephone: "06 39 98 00 01", notes: "Allergie aux noix", reperes: [] });
  });
  it("le prénom de la fiche client sert quand la réservation n'en a pas ; sans table ni numéro, les cases restent vides", () => {
    expect(feuille([resa({ nom: "Durand", prenom_fiche: "Louise" })]).lignes[0]).toMatchObject({ nom: "Louise Durand", zone: "", table: "", telephone: "", notes: "" });
  });
  it("annulées et no-show exclues ; demandes et liste d'attente à part", () => {
    const f = feuille([resa({ statut: "annulee" }), resa({ statut: "no_show" }), resa({ nom: "Demande", statut: "en_attente", couverts: 3 }), resa({ nom: "Attente", statut: "liste_attente", couverts: 8 }), resa({ nom: "Partie", statut: "terminee", couverts: 5 })]);
    expect(f.lignes.map((l) => l.nom)).toEqual(["Partie"]);
    expect(f.demandes.map((l) => l.nom)).toEqual(["Demande"]);
    expect(f.listeAttente.map((l) => l.nom)).toEqual(["Attente"]);
    // Le total est celui du cahier : la demande compte, la liste d'attente non
    expect(f).toMatchObject({ reservations: 2, couverts: 8 });
    expect(totalFeuille(f)).toBe("2 réservations, 8 couverts (dont 1 demande en attente, 3 couverts)");
  });
  it("service vide", () => {
    const f = feuille([]);
    expect(f).toEqual({ reservations: 0, couverts: 0, lignes: [], demandes: [], listeAttente: [] });
    expect(totalFeuille(f)).toBe("0 réservation, 0 couvert");
  });
});

describe("les repères", () => {
  const reperes = (p: Partial<Reservation>, vip = {}) => feuille([resa(p)], vip).lignes[0].reperes;
  it("jardin souhaité, sauf si la table y est déjà", () => {
    expect(reperes({ jardin_souhaite: true, zone: "salle" })).toEqual(["Jardin si beau"]);
    expect(reperes({ jardin_souhaite: true, zone: "jardin" })).toEqual([]);
  });
  it("étiquettes de la réservation et VIP du client, sans doublon", () => {
    expect(reperes({ client_id: "c1", etiquettes: ["Anniversaire", "vip", "Allergie arachide"] }, { c1: [{ nom: "VIP" }] })).toEqual(["VIP", "Anniversaire", "Allergie arachide"]);
  });
  it("des étiquettes réservées : dit, sans les nommer", () => {
    expect(reperes({ etiquettes_masquees: true })).toEqual(["Autres informations : voir un manager"]);
  });
  it("l'état quand il change le service, et l'option", () => {
    expect(reperes({ statut: "assise" })).toHaveLength(1);
    expect(reperes({ statut: "a_reconfirmer" })).toHaveLength(1);
    expect(reperes({ statut: "reconfirmee" })).toEqual([]);
    expect(reperes({ option_jusqu_au: "2026-12-24T18:00:00.000Z" })).toEqual(["Option jusqu'au 24/12 à 19:00"]);
  });
});

describe("l'en-tête", () => {
  it("la date en toutes lettres", () => { expect(dateFeuille(JOUR)).toBe("jeudi 24 décembre 2026"); });
  it("l'heure d'édition et la dernière lecture du cahier, avec sa date si ce n'est pas le même jour", () => {
    expect(editionFeuille(INSTANT, { jour: JOUR, heure: "18:12" })).toBe("Édité le 24/12/2026 à 18:30, cahier lu à 18:12");
    expect(editionFeuille(INSTANT, { jour: "2026-12-23", heure: "23:50" })).toBe("Édité le 24/12/2026 à 18:30, cahier lu le 23/12/2026 à 23:50");
    expect(editionFeuille(INSTANT, null)).toBe("Édité le 24/12/2026 à 18:30");
  });
});
