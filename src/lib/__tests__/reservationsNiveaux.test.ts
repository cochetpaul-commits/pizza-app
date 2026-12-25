import { describe, expect, it } from "vitest";
import { BORNES_NIVEAUX, NIVEAUX_DEPART, lireNiveaux, niveauClient, dernierNiveau, validerNiveaux, venuesDuClient, venuesHorsVisite, niveauxActuels, visageDuNiveau, type NiveauHabitue } from "@/lib/reservationsNiveaux";
import { lireReglages, reglagesDefaut } from "@/lib/reservations";

/** Des noms et des seuils d'essai */
const A: NiveauHabitue = { nom: "Niveau A", des: 3, couleur: "bleu" }, B: NiveauHabitue = { nom: "Niveau B", des: 10, couleur: "violet" };

describe("niveauClient", () => {
  it("aucun niveau tant que rien n'est réglé", () => {
    for (const v of [0, 5, 500]) expect(niveauClient([], v)).toBeNull();
    expect(niveauClient(undefined, 50)).toBeNull();
    expect(reglagesDefaut().habitues).toEqual([...NIVEAUX_DEPART]);
  });
  it("le plus haut niveau atteint, quel que soit l'ordre de la liste", () => {
    for (const liste of [[A, B], [B, A]]) {
      expect([0, 2, 3, 9, 10, 400].map((v) => niveauClient(liste, v)?.nom ?? null)).toEqual([null, null, "Niveau A", "Niveau A", "Niveau B", "Niveau B"]);
    }
  });
  it("les venues du cahier et d'avant le cahier comptent ensemble", () => {
    expect(venuesDuClient(1, 2)).toBe(3);
    expect(venuesDuClient(4, null)).toBe(4);
    expect(venuesDuClient(2, -5)).toBe(2);
    expect(niveauClient([A], venuesDuClient(1, 2))).toEqual(A);
  });
  it("la visite de la ligne ne compte pas pour son propre niveau", () => {
    expect(venuesHorsVisite(1, true)).toBe(0);
    expect(niveauClient(NIVEAUX_DEPART, venuesHorsVisite(1, true)!)).toBeNull();
    expect(venuesHorsVisite(4, false)).toBe(4);
    expect(venuesHorsVisite(0, true)).toBe(0);
    expect(venuesHorsVisite(undefined, true)).toBeNull();
  });
  it("le seuil du plus haut niveau", () => {
    expect(dernierNiveau([B, A])).toBe(10);
    expect(dernierNiveau([])).toBeNull();
  });
});

describe("validerNiveaux", () => {
  const refuse = (v: unknown) => "erreur" in validerNiveaux(v);
  it("accepte une liste vide, nettoie les espaces et range par nombre de venues", () => {
    expect(validerNiveaux([])).toEqual({ niveaux: [] });
    expect(validerNiveaux([B, { ...A, nom: "  Niveau   A " }])).toEqual({ niveaux: [A, B] });
  });
  it("refuse noms et seuils en double, sans casse ni accents", () => {
    expect(validerNiveaux([{ ...A, nom: "Fidèle" }, { ...B, nom: "fidele" }])).toEqual({ erreur: "Deux statuts s'appellent « fidele »." });
    expect(validerNiveaux([A, { ...B, des: 3 }])).toEqual({ erreur: "« Niveau A » et « Niveau B » commencent au même nombre de visites." });
  });
  it("refuse un nom vide ou trop long, un seuil hors bornes, une couleur libre, plus de 8 niveaux", () => {
    for (const v of [null, {}, [null], [{ ...A, nom: " " }], [{ ...A, nom: "x".repeat(41) }], [{ ...A, des: 0 }], [{ ...A, des: 2.5 }], [{ ...A, des: "3" }], [{ ...A, des: 1001 }], [{ ...A, couleur: "#ff0000" }]]) expect(refuse(v), JSON.stringify(v)).toBe(true);
    const n = (k: number) => Array.from({ length: k }, (_, i) => ({ nom: `N${i}`, des: i + 1, couleur: "gris" }));
    expect(refuse(n(BORNES_NIVEAUX.niveaux))).toBe(false);
    expect(refuse(n(BORNES_NIVEAUX.niveaux + 1))).toBe(true);
  });
});

describe("lecture des niveaux enregistrés", () => {
  it("laisse de côté ce qui ne tient pas debout, sans perdre le reste", () => {
    expect(lireNiveaux([B, { nom: "" }, A, { ...A, nom: "Autre" }, 3])).toEqual([A, B]);
    expect(lireNiveaux("x")).toEqual([]);
    expect(lireReglages({ habitues: [B, A] }).habitues).toEqual([A, B]);
    expect(lireReglages({}).habitues).toEqual([...NIVEAUX_DEPART]);
  });
});

it("les noms de départ d'avant, enregistrés tels quels, se lisent comme ceux d'aujourd'hui ; un réglage changé reste à lui", () => {
  const avant = [{ nom: "Déjà venu", des: 1, couleur: "gris" }, { nom: "Régulier", des: 3, couleur: "bleu" }, { nom: "Habitué", des: 9, couleur: "violet" }];
  // Le serveur rend la liste telle quelle : une page restée ouverte sur la version d'avant ne connaît ni jaune ni orange
  expect(lireNiveaux(avant)).toEqual(avant);
  expect(niveauxActuels(lireNiveaux(avant))).toEqual([...NIVEAUX_DEPART]);
  expect(niveauxActuels(lireNiveaux(avant.map((n) => ({ ...n, des: n.des + 1 })))).map((n) => n.nom)).toEqual(["Déjà venu", "Régulier", "Habitué"]);
});
it("le visage suit le rang du statut", () => {
  const de = (v: number) => visageDuNiveau(NIVEAUX_DEPART, niveauClient(NIVEAUX_DEPART, v));
  expect([0, 1, 3, 9].map(de)).toEqual(["neutre", "sourire", "heureux", "etoiles"]);
});

describe("niveaux de départ", () => {
  it("suit les seuils et les noms de l'ancien outil", () => {
    expect([0, 1, 2, 3, 8, 9, 40].map((v) => niveauClient(NIVEAUX_DEPART, v)?.nom ?? null)).toEqual([null, "Bon client", "Bon client", "Très bon client", "Très bon client", "Excellent client", "Excellent client"]);
    expect(validerNiveaux([...NIVEAUX_DEPART])).toEqual({ niveaux: [...NIVEAUX_DEPART] });
  });
  it("s'applique tant que rien n'est enregistré, et une liste vidée exprès reste vide", () => {
    expect(lireReglages({}).habitues).toEqual([...NIVEAUX_DEPART]);
    expect(lireReglages({ habitues: [] }).habitues).toEqual([]);
  });
});
