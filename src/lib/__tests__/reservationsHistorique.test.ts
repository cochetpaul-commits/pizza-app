import { describe, expect, it } from "vitest";
import { Cake, Fish, Tag, Wheat } from "lucide-react";
import { auteurDe, fil, lignesChangement, quandEnClair, reprisePossible, type Changement } from "@/lib/reservationsHistorique";
import { contexteService, hautContexte } from "@/lib/reservationsContexte";
import { reglagesDefaut, type Reservation } from "@/lib/reservations";
import { iconeEtiquette } from "@/components/reservations/IconesEtiquettes";

const c = (x: Partial<Changement>): Changement => ({ id: 1, fait_le: "2027-01-08T11:15:00Z", genre: "modification", champs: [], avant: {}, apres: {}, qui: "Léa", ...x });
const etat = (avant: string, apres: string, plus: Partial<Changement> = {}) => c({ champs: ["statut"], avant: { statut: avant }, apres: { statut: apres }, ...plus });

describe("l'historique d'une réservation", () => {
  it("dit chaque changement en clair, et jamais le contenu d'un champ personnel", () => {
    expect(lignesChangement(c({ champs: ["statut", "table_label", "heure", "couverts", "telephone"], avant: { statut: "confirmee", table_label: null, heure: "19:30:00", couverts: 1 }, apres: { statut: "assise", table_label: "12", heure: "20:00:00", couverts: 4 } }))).toEqual([
      { titre: "État", de: "Confirmé", vers: "Assis" }, { titre: "Table", de: "sans table", vers: "12" }, { titre: "Heure", de: "19:30", vers: "20:00" }, { titre: "Couverts", de: "1 couvert", vers: "4 couverts" }, { titre: "Téléphone modifié" },
    ]);
  });
  it("dit l'heure de Paris", () => { expect(quandEnClair("2027-01-08T23:15:00Z")).toBe("09/01 à 00:15"); expect(quandEnClair("hier")).toBe(""); });
  it("reconnaît le client, le rappel et l'équipe", () => {
    expect(auteurDe(etat("confirmee", "assise"), "telephone")).toBe("Léa");
    expect(auteurDe(etat("confirmee", "annulee", { qui: null }), "en_ligne")).toBe("Le client, depuis son lien");
    expect(auteurDe(etat("confirmee", "a_reconfirmer", { qui: null }), "telephone")).toBe("Rappel automatique");
    expect(auteurDe(c({ genre: "creation", qui: null }), "en_ligne")).toBe("Le client, en ligne");
    // Changer l'origine ensuite ne réécrit pas qui l'a créée
    expect(auteurDe(c({ genre: "creation", qui: null, apres: { origine: "telephone" } }), "en_ligne")).toBe("Équipe");
  });
  it("range les changements et les e-mails du plus récent au plus ancien", () => {
    const e = { type: "message" as const, issue: "envoye" as const, contenu: "Bonjour", qui: "Léa" };
    expect(fil({ changements: [c({ id: 1, fait_le: "2027-01-01T10:00:00Z" }), c({ id: 2, fait_le: "2027-01-03T10:00:00Z" })], envois: [{ ...e, id: 9, cree_le: "2027-01-02T10:00:00Z" }] }).map((x) => x.cle)).toEqual(["c2", "e9", "c1"]);
  });
  it("ne défait que le dernier geste de l'équipe, sur l'état ou la table, si rien n'a bougé depuis", () => {
    const r = { statut: "assise" as const, table_label: "12", zone: "salle" as const };
    expect(reprisePossible([etat("confirmee", "assise")], r)).toEqual({ id: 1, quoi: "statut", vers: "confirmee" });
    expect(reprisePossible([etat("confirmee", "assise")], { ...r, statut: "terminee" })).toBeNull();
    expect(reprisePossible([etat("en_attente", "confirmee")], { ...r, statut: "confirmee" })).toBeNull();
    expect(reprisePossible([etat("confirmee", "assise", { qui: null })], r)).toBeNull();
    expect(reprisePossible([etat("confirmee", "assise"), c({ id: 2, champs: ["notes"] })], r)).toBeNull();
    expect(reprisePossible([c({ champs: ["zone", "table_label"], avant: { zone: "pergolas", table_label: "110" }, apres: { zone: "salle", table_label: "12" } })], r)).toEqual({ id: 1, quoi: "table", table_label: "110", zone: "pergolas" });
    expect(reprisePossible([c({ champs: ["table_label"], avant: { table_label: null }, apres: { table_label: "12" } })], r)).toEqual({ id: 1, quoi: "table", table_label: null, zone: "salle" });
    expect(reprisePossible([c({ champs: ["heure"], avant: { heure: "19:00" }, apres: { heure: "20:00" } })], r)).toBeNull();
    // La table a changé de nom ou quitté le plan depuis
    const deplacee = c({ champs: ["table_label"], avant: { table_label: "11 + 13" }, apres: { table_label: "12" } });
    expect(reprisePossible([deplacee], r, new Set(["11", "12"]))).toBeNull();
    expect(reprisePossible([deplacee], r, new Set(["11", "12", "13"]))).toMatchObject({ table_label: "11 + 13" });
    expect(reprisePossible([], r)).toBeNull();
  });
});

describe("le contexte d'un créneau", () => {
  const reglages = reglagesDefaut([]), jour = "2027-01-08";
  const r = (x: Partial<Reservation>) => ({ id: "a", jour, heure: "19:30", service: "soir", couverts: 4, nom: "Essai", zone: null, table_label: null, statut: "confirmee", ...x }) as Reservation;
  it("montre tous les créneaux, compte les couverts et ignore les annulées, l'autre service et l'autre jour", () => {
    const l = contexteService([r({}), r({ couverts: 2 }), r({ statut: "annulee" }), r({ service: "midi", heure: "12:00" }), r({ jour: "2027-01-09" }), r({ heure: "19:37", couverts: 3 })], jour, "soir", reglages);
    expect(l.find((x) => x.heure === "19:30")).toMatchObject({ couverts: 6, reservations: 2 });
    expect(l.find((x) => x.heure === "19:37")).toMatchObject({ couverts: 3 });
    expect(l.find((x) => x.heure === "19:00")).toMatchObject({ couverts: 0 });
    expect(l.map((x) => x.heure)).toEqual([...l.map((x) => x.heure)].sort());
  });
  it("arrondit le haut du graphique et y fait tenir la limite", () => {
    const x = (heure: string, couverts: number, limite: number | null = null) => ({ heure, couverts, reservations: 1, limite });
    expect(hautContexte([x("19:00", 21)], "19:00")).toBe(30);
    expect(hautContexte([x("19:00", 3, 23)], "19:00")).toBe(30);
    expect(hautContexte([x("19:00", 3, 23), x("19:15", 3)], "19:15")).toBe(4);
  });
});

describe("le dessin d'une étiquette", () => {
  it("se reconnaît au nom, sans casse ni accent ; sinon une étiquette simple", () => {
    expect(iconeEtiquette("Gluten")).toBe(Wheat);
    expect(iconeEtiquette("ANNIVERSAIRE")).toBe(Cake);
    expect(iconeEtiquette("Allergie poisson")).toBe(Fish);
    expect(iconeEtiquette("Beaumanoir")).toBe(Tag);
    // « ble » (le blé) ne répond pas au milieu d'un autre mot
    expect(iconeEtiquette("Notable")).toBe(Tag);
  });
});
