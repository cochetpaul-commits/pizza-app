import { describe, expect, it } from "vitest";
import { STATUTS, type Reservation } from "@/lib/reservations";
import { COULEUR_ETAT, COULEUR_RETARD, chaisesDe, fondTable, largeurTexte, lignesInfo, lignesNom, partsTable } from "@/lib/reservationsSurTable";
import { lirePlan } from "@/lib/reservationsPlan";
import { SOMBRE } from "@/components/ui/charte";

const resa = (id: string, heure: string, statut: Reservation["statut"] = "confirmee") => ({ id, heure, statut, couverts: 2, nom: "Essai", prenom: "Camille" }) as Reservation;

describe("le nom sur une table du plan", () => {
  const r = { nom: "Démonstration", prenom: "Camille" };
  it("entier, puis sur deux lignes, puis l'initiale, puis le nom seul, puis des points de suspension", () => {
    expect(lignesNom(r, 200, 1, 10)).toEqual(["Camille Démonstration"]);
    expect(lignesNom(r, 85, 2, 10)).toEqual(["Camille", "Démonstration"]);
    expect(lignesNom(r, 95, 1, 10)).toEqual(["C. Démonstration"]);
    expect(lignesNom({ nom: "Durand", prenom: "Christophe" }, 40, 2, 10)).toEqual(["C.", "Durand"]);
    expect(lignesNom({ nom: "Durand", prenom: "Christophe" }, 40, 1, 10)).toEqual(["Durand"]);
    const [coupe] = lignesNom(r, 50, 2, 10);
    expect(coupe).toMatch(/^D.*…$/);
    expect(largeurTexte(coupe, 10)).toBeLessThanOrEqual(50);
  });
  it("sans prénom : le nom ; le prénom de la fiche sert à défaut", () => {
    expect(lignesNom({ nom: "Essai", prenom: null }, 100, 1, 10)).toEqual(["Essai"]);
    expect(lignesNom({ nom: "Essai", prenom: null, prenom_fiche: "Ana" }, 100, 1, 10)).toEqual(["Ana Essai"]);
  });
  it("l'heure et les couverts suivent la place", () => {
    expect(lignesInfo(resa("a", "20:00"), 100, 1, 10)).toEqual(["20:00 · 2 p"]);
    expect(lignesInfo(resa("a", "20:00"), 48, 1, 10)).toEqual(["20:00 · 2"]);
    expect(lignesInfo(resa("a", "20:00"), 30, 2, 10)).toEqual(["20:00", "2 p"]);
  });
});

it("une table partagée : deux au plus dans l'ordre de l'heure, le reste en « +1 », ceux qui sont partis n'y sont plus", () => {
  const p = partsTable([resa("c", "22:00"), resa("z", "18:30", "terminee"), resa("b", "21:00"), resa("a", "19:00", "assise")]);
  expect([p.parts.map((r) => r.id), p.reste]).toEqual([["a", "b"], 1]);
  expect(partsTable([resa("z", "19:00", "terminee")])).toMatchObject({ parts: [], reste: 0 });
});

it("une chaise par place, toutes hors de la table", () => {
  for (const [forme, l, p, max] of [["carre", 70, 70, 2], ["rectangle", 120, 75, 4], ["rectangle", 75, 160, 5], ["rectangle", 240, 90, 10], ["rond", 110, 110, 6]] as const) {
    const c = chaisesDe({ forme, l, p, max });
    expect(c).toHaveLength(max);
    for (const x of c) expect(forme === "rond" ? Math.hypot(x.x, x.y) > l / 2 : Math.abs(x.x) > l / 2 || Math.abs(x.y) > p / 2).toBe(true);
  }
});

it("tourner une table carrée met ses chaises à gauche et à droite, une ronde les décale, un rectangle suit son grand côté", () => {
  const carre = { forme: "carre" as const, l: 70, p: 70, max: 2 };
  expect(chaisesDe(carre).every((c) => c.x === 0 && c.angle === 0)).toBe(true);
  expect(chaisesDe({ ...carre, tournee: true }).every((c) => c.y === 0 && c.angle === 90)).toBe(true);
  const ronde = chaisesDe({ forme: "rond", l: 90, p: 90, max: 2, tournee: true });
  expect(ronde.every((c) => Math.abs(c.y) < 0.001 && Math.abs(c.x) > 45)).toBe(true);
  const rect = { forme: "rectangle" as const, l: 120, p: 80, max: 4 };
  expect(chaisesDe({ ...rect, tournee: true })).toEqual(chaisesDe(rect));
});

it("le sens d'une table s'enregistre avec le plan ; un plan d'avant se lit comme avant", () => {
  const table = { id: "t1", nom: "1", min: 1, max: 2, forme: "carre", l: 70, p: 70, x: 2, y: 2, enLigne: true };
  const lu = lirePlan({ salles: [{ id: "s", nom: "Salle", zone: "salle", largeur: 8, profondeur: 6, decors: [], tables: [{ ...table, tournee: true }, { ...table, id: "t2", nom: "2" }] }] });
  expect(lirePlan(JSON.parse(JSON.stringify(lu))).salles[0].tables.map((t) => t.tournee)).toEqual([true, undefined]);
});

it("le texte reste lisible sur chaque couleur d'état (contraste 4,5 au moins)", () => {
  const lum = (hex: string) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
  for (const s of STATUTS) expect((lum(fondTable(s)) + 0.05) / (lum(SOMBRE) + 0.05)).toBeGreaterThan(4.5);
});

describe("COULEUR_ETAT : l'état se lit à sa couleur dans la liste", () => {
  const tons = [...Object.values(COULEUR_ETAT), COULEUR_RETARD];
  it("Toutes différentes, retard compris", () => { expect(new Set(tons.map((c) => c.toLowerCase())).size).toBe(tons.length); });
  it("Le picto blanc se voit sur chacune (contraste de 3 au moins)", () => {
    const clair = (h: string) => { const [r, g, b] = [1, 3, 5].map((i) => { const v = parseInt(h.slice(i, i + 2), 16) / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    for (const c of tons) expect(1.05 / (clair(c) + 0.05), c).toBeGreaterThanOrEqual(3);
  });
});
