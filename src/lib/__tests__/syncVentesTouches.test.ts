import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabaseAdmin", () => ({ supabaseAdmin: {} }));

import { choisirTouches, type Touche } from "@/lib/stock/syncVentes";

const t = (id: string, name: string, active: boolean, lie = true): Touche => ({ id, name, active, ingredient_id: null, kitchen_recipe_id: lie ? `fiche-${id}` : null });

describe("choisirTouches", () => {
  it("garde une touche retirée de la caisse quand aucune touche active ne porte ce nom", () => {
    expect(choisirTouches([t("a", "Osso buco", false)]).map((x) => x.id)).toEqual(["a"]);
  });
  it("préfère la touche active, quel que soit l'ordre", () => {
    expect(choisirTouches([t("a", "Tiramisu", false), t("b", " tiramisu ", true)]).map((x) => x.id)).toEqual(["b"]);
    expect(choisirTouches([t("b", "Tiramisu", true), t("a", "Tiramisu", false)]).map((x) => x.id)).toEqual(["b"]);
  });
  it("à égalité, préfère la touche reliée ; ignore les noms vides", () => {
    expect(choisirTouches([t("a", "Spritz", true, false), t("b", "Spritz", true), t("c", "  ", true)]).map((x) => x.id)).toEqual(["b"]);
  });
});
