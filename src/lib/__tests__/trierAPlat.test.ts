import { describe, expect, it } from "vitest";
import { trierAPlat } from "@/lib/commandeTri";

const items = [{ n: "Tomate", f: 2 }, { n: "ail", f: 9 }, { n: "Crème", f: 2 }, { n: "Basilic", f: 0 }];
const noms = (t: "frequence" | "alpha") => trierAPlat(items, t, (i) => i.n, (i) => i.f).map((i) => i.n);

describe("trierAPlat", () => {
  it("les plus commandés d'abord, alphabétique à égalité", () => {
    expect(noms("frequence")).toEqual(["ail", "Crème", "Tomate", "Basilic"]);
  });
  it("alphabétique sans casse ni accents", () => {
    expect(noms("alpha")).toEqual(["ail", "Basilic", "Crème", "Tomate"]);
  });
  it("ne modifie pas la liste d'origine", () => {
    expect(items[0].n).toBe("Tomate");
  });
});
