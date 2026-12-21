import { describe, expect, it } from "vitest";
import { conseilsDuPlat, platsDuVin, prixDuConseil, vinsAuVerre, type VinAccords } from "../cave/accords";

const vin = (o: Partial<VinAccords> & { id: string; nom: string }): VinAccords => ({ couleur: "blanc", pitch: null, prix: null, sur_carte: true, accords: [], ...o });
const acc = (plat_nom: string, type: string | null, ordre = type === "bouteille" ? 1 : 0, raison: string | null = "pourquoi") => ({ plat_nom, plat_popina_id: null, raison, ordre, type });

const greco = vin({ id: "greco", nom: "Greco di Tufo", prix: { b: 37, v: 8, d: 26 }, en_rupture: true, remplacant_id: "pecorino", accords: [acc("Risotto capesante", "verre"), acc("Pistacchio et gamberi", "bouteille")] });
const pecorino = vin({ id: "pecorino", nom: "Pecorino Muròla", prix: { b: 32, v: 7, d: 22 } });
const etna = vin({ id: "etna", nom: "Etna Bianco", prix: { b: 55 }, accords: [acc("Risotto capesante", "bouteille")] });
const barivel = vin({ id: "barivel", nom: "Barivel", prix: { b: 37, v: 8, d: 26 }, accords: [acc("Patata", "verre"), acc("Patata", "bouteille"), acc("Vieux plat", "verre", 11)] });
const valentine = vin({ id: "valentine", nom: "Valentine", prix: { b: 56 }, en_rupture: true, accords: [acc("Carbolova", "bouteille")] });
const tous = [greco, pecorino, etna, barivel, valentine];

describe("accords mets et vins", () => {
  it("le verre d'abord, puis la bouteille ; le remplaçant prend la place du vin en rupture", () => {
    const c = conseilsDuPlat(tous, { nom: "risotto  capesante" });
    expect(c.map((x) => [x.type, x.vin.nom, x.remplace])).toEqual([["verre", "Pecorino Muròla", "Greco di Tufo"], ["bouteille", "Etna Bianco", null]]);
    expect(prixDuConseil(c[0])).toBe("7 € le verre · 22 € le pichet");
    expect(prixDuConseil(c[1])).toBe("55 € la bouteille");
  });

  it("le même vin peut être conseillé au verre et à la bouteille", () => {
    expect(conseilsDuPlat(tous, { nom: "Patata" }).map((x) => x.type)).toEqual(["verre", "bouteille"]);
  });

  it("rupture sans remplaçant : le vin reste, marqué en rupture", () => {
    const [c] = conseilsDuPlat(tous, { nom: "Carbolova" });
    expect(c).toMatchObject({ rupture: true, remplace: null, vin: { nom: "Valentine" } });
  });

  it("les accords des cartes précédentes et les vins sortis de la carte ne sortent pas", () => {
    expect(conseilsDuPlat(tous, { nom: "Vieux plat" })).toEqual([]);
    expect(conseilsDuPlat([{ ...barivel, sur_carte: false }], { nom: "Patata" })).toEqual([]);
  });

  it("fiche du vin : un plat par ligne, avec verre et bouteille", () => {
    expect(platsDuVin(barivel)).toEqual([{ plat_nom: "Patata", plat_popina_id: null, raison: "pourquoi", types: ["verre", "bouteille"] }]);
  });

  it("vins au verre : rupture et remplaçant signalés", () => {
    const r = vinsAuVerre(tous);
    expect(r.map((x) => [x.vin.nom, x.statut])).toEqual([["Barivel", ""], ["Greco di Tufo", "En rupture, remplacé par Pecorino Muròla"], ["Pecorino Muròla", "Remplace Greco di Tufo"]]);
  });
});
