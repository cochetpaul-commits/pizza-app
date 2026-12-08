import { describe, expect, it } from "vitest";
import { analyserTarif, GRILLE_VINS_DEFAUT, lireGrille, moisEntre, prixBouteille, prixBouteilleOffre, prixPichet, prixVerre } from "@/lib/cave/grilleTarifs";

/** Tableau « Prix carte Hiver 27 » de la grille du 08/12/2026 : achat HT, bouteille, verre, pichet */
const CARTE: [string, number, number, number?, number?][] = [
  ["Prosecco Edoardo Rota", 6.02, 30, 7], ["Lambrusco Cavicchioli", 4.63, 30, 7], ["Lugana", 9.2, 36], ["Barivel", 9.5, 37],
  ["Valentine", 19.95, 56], ["Tre Sorelle", 7.5, 33, 7, 23], ["Procanico", 12, 41], ["Pecorino Murola", 7.15, 32],
  ["Incastro Bianco", 6.8, 31, 7, 22], ["Greco di Tufo", 9.35, 37, 8, 26], ["Su'Aro", 12.05, 41], ["Etna Bianco", 19.65, 55],
  ["Timpa", 7.75, 34, 8, 24], ["Rosato dell'Estate", 3.43, 30, 7, 21], ["Rose di Adele", 7.9, 34, 8, 24], ["Allegretto", 8.35, 35],
  ["Mezzopiano", 12.1, 41], ["Pianissimo", 24.4, 64], ["Le Querce", 9.5, 37, 8, 26], ["Mugiot", 11, 40], ["Lodoli", 7.95, 34, 8, 24],
  ["Bricdelbaio", 11.75, 41], ["Barolo Scrimaglio", 18.2, 52], ["Vallegrande", 22.95, 61], ["Barolo Suoi", 28.2, 71],
  ["Emidio Pepe", 59, 122], ["Zaccagnini", 7.3, 33], ["Villamagna", 18.95, 54], ["Solaia", 186, 298], ["Le Tre Vigne", 11.05, 40],
  ["Chianti Riserva", 17.1, 50], ["Ornellaia", 140, 236], ["Sassicaia", 319, 475], ["Calimaia", 17.1, 50], ["Lucente", 16.35, 49],
  ["Rosso di Montalcino", 14.2, 45], ["Case Basse", 335, 497], ["Solu", 7.5, 33, 7, 23], ["Auru", 9.95, 38], ["Su'Anima", 10.1, 38, 9, 27],
  ["Etna Rosso Murgo", 10.53, 39], ["Lagnusa", 7.75, 34], ["Pra Donè", 9.5, 37, 8],
];

describe("grille des vins : bouteille 75 cl", () => {
  it.each(CARTE)("%s : %d € d'achat", (_nom, achat, bouteille, verre, pichet) => {
    const b = prixBouteille(achat)!;
    expect(b).toBe(bouteille);
    if (verre != null) expect(prixVerre(b)).toBe(verre);
    if (pichet != null) expect(prixPichet(b)).toBe(pichet);
  });
  it("Terre di Elio : la formule donne 41 € (le tableau du 08/12 affiche 40 €, alors que le Procanico à 12,00 € sort à 41 €)", () => {
    expect(prixBouteille(11.95)).toBe(41);
  });
  it("au delà de 400 € d'achat, la dernière pente continue", () => {
    expect(prixBouteille(400)).toBe(583);
    expect(prixBouteille(500)).toBe(716);
  });
  it("jamais d'inversion : un vin plus cher à l'achat n'est pas moins cher à la carte", () => {
    let avant = 0;
    for (let a = 0.5; a <= 450; a += 0.5) { const p = prixBouteille(a)!; expect(p).toBeGreaterThanOrEqual(avant); avant = p; }
  });
  it("sans prix d'achat, pas de prix", () => {
    expect(prixBouteille(0)).toBeNull();
  });
});

describe("grille des vins : autres formats", () => {
  it("50 cl : Zibibbo 23 € et verre à 8 €, Vin Santo 48 €", () => {
    expect(prixBouteille(5.55, 500)).toBe(23);
    expect(prixVerre(23, 500)).toBe(8);
    expect(prixBouteille(19.5, 500)).toBe(48);
  });
  it("magnum : deux fois la bouteille au même prix d'achat ramené à 75 cl", () => {
    expect(prixBouteille(40, 1500)).toBe(112);
  });
  it("le verre ne descend pas sous 6 €", () => {
    expect(prixVerre(20)).toBe(6);
  });
});

describe("réglage enregistré", () => {
  it("rien d'enregistré : la grille par défaut", () => {
    expect(lireGrille(null)).toEqual(GRILLE_VINS_DEFAUT);
  });
  it("un plancher changé s'applique, le reste ne bouge pas", () => {
    const g = lireGrille({ plancher: 32 });
    expect(prixBouteille(6.02, 750, g)).toBe(32);
    expect(prixBouteille(9.5, 750, g)).toBe(37);
  });
  it("des points d'ancrage invalides sont ignorés", () => {
    expect(lireGrille({ ancres: [[1, "x"]] }).ancres).toEqual(GRILLE_VINS_DEFAUT.ancres);
  });
});

describe("ce qui est à revoir", () => {
  const base = { achatDate: "2026-11-27", formatMl: 750, fixe: null, aujourdhui: "2026-12-08" };
  it("prix carte dans les 10 % : rien à signaler", () => {
    const t = analyserTarif({ ...base, achatHt: 7.75, carte: { b: 31, v: 7, d: 25 } });
    expect(t.suggere).toEqual({ b: 34, v: 8, d: 24 });
    expect(t.alertes).toEqual(["ecart"]);
    expect(t.ecarts).toEqual({ v: -0.125 });
    expect(analyserTarif({ ...base, achatHt: 7.75, carte: { b: 31, d: 25 } }).alertes).toEqual([]);
  });
  it("prix carte à plus de 10 % : écart", () => {
    const t = analyserTarif({ ...base, achatHt: 319, carte: { b: 375 } });
    expect(t.alertes).toEqual(["ecart"]);
    expect(t.ecarts.b).toBeCloseTo(-0.211, 3);
  });
  it("le prix fixé à la main prime sur la grille", () => {
    expect(analyserTarif({ ...base, achatHt: 21, carte: { b: 68 }, fixe: { b: 68 } }).alertes).toEqual([]);
    expect(analyserTarif({ ...base, achatHt: 186, carte: { b: 335 }, fixe: { b: 298 } }).alertes).toEqual(["hors_prix_fixe"]);
  });
  it("sans prix d'achat", () => {
    const t = analyserTarif({ ...base, achatHt: null, achatDate: null, carte: { b: 40 } });
    expect(t.suggere).toBeNull();
    expect(t.alertes).toEqual(["sans_achat"]);
  });
  it("prix d'achat de plus de six mois", () => {
    expect(analyserTarif({ ...base, achatHt: 10, achatDate: "2026-06-08", carte: null }).alertes).toEqual(["achat_ancien"]);
    expect(analyserTarif({ ...base, achatHt: 10, achatDate: "2026-06-09", carte: null }).alertes).toEqual([]);
    expect(moisEntre("2025-12-16", "2026-12-08")).toBe(11);
  });
  it("bouteille de 50 cl : pas de pichet", () => {
    expect(analyserTarif({ ...base, achatHt: 19.5, formatMl: 500, carte: { v: 11 }, fixe: { v: 11 } }).suggere).toEqual({ b: 48, v: 16 });
  });
});

describe("prix d'achat d'après l'offre fournisseur", () => {
  it("à la bouteille", () => {
    expect(prixBouteilleOffre({ price_kind: "unit", unit: "pc", unit_price: 7.75, price: 7.75 })).toBe(7.75);
  });
  it("au carton", () => {
    expect(prixBouteilleOffre({ price_kind: "pack_composed", pack_price: 126, pack_count: 6, price: 126 })).toBe(21);
  });
  it("au litre : on ne devine pas", () => {
    expect(prixBouteilleOffre({ price_kind: "unit", unit: "l", unit_price: 9 })).toBeNull();
  });
});
