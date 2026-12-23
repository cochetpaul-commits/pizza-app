import { afterEach, describe, expect, it } from "vitest";
import { gardePosee, peutSortir, poserGarde } from "@/lib/sortieGardee";

afterEach(() => poserGarde(null));

describe("garde de sortie", () => {
  it("sans garde, on sort toujours", () => {
    expect(gardePosee()).toBe(false);
    expect(peutSortir()).toBe(true);
  });

  it("un refus retient la sortie et laisse la garde en place", () => {
    let demandes = 0;
    poserGarde(() => { demandes++; return false; });
    expect(peutSortir()).toBe(false);
    expect(peutSortir()).toBe(false);
    expect(demandes).toBe(2);
    expect(gardePosee()).toBe(true);
  });

  it("une sortie acceptée lève la garde : la question n'est pas posée deux fois", () => {
    let demandes = 0;
    poserGarde(() => { demandes++; return true; });
    expect(peutSortir()).toBe(true);
    expect(gardePosee()).toBe(false);
    expect(peutSortir()).toBe(true);
    expect(demandes).toBe(1);
  });

  it("la page retire sa garde en partant", () => {
    poserGarde(() => false);
    poserGarde(null);
    expect(peutSortir()).toBe(true);
  });
});
