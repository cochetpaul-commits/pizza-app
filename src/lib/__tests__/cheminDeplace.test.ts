import { describe, expect, it } from "vitest";
import { cheminDeplace } from "@/lib/cheminDeplace";

describe("cheminDeplace", () => {
  it("garde le dossier et l'extension, ajoute un suffixe", () => {
    expect(cheminDeplace("cuisine/arancini-al-tartufo-ef02c3eb.pdf", () => "ab12cd34")).toBe("cuisine/arancini-al-tartufo-ef02c3eb-ab12cd34.pdf");
  });
  it("fichier sans extension", () => {
    expect(cheminDeplace("dossier.v2/fiche", () => "zz")).toBe("dossier.v2/fiche-zz");
  });
  it("donne un nom différent de l'ancien", () => {
    expect(cheminDeplace("pizza/calabrese-4d74ada4.pdf")).not.toBe("pizza/calabrese-4d74ada4.pdf");
  });
});
