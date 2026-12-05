import { describe, it, expect } from "vitest";
import { normaliserTvaAchat, tvaAchatParCategorie } from "@/lib/tvaAchat";

describe("normaliserTvaAchat", () => {
  it("garde les taux français", () => {
    expect(normaliserTvaAchat(5.5)).toBe(5.5);
    expect(normaliserTvaAchat("20")).toBe(20);
    expect(normaliserTvaAchat("5,5")).toBe(5.5);
  });
  it("traduit les codes de Mael", () => {
    expect(normaliserTvaAchat(2, "Mael")).toBe(5.5);
    expect(normaliserTvaAchat(5, "MAEL")).toBe(20);
  });
  it("écarte ce qui n'est pas un taux français", () => {
    expect(normaliserTvaAchat(22, "My Spirits")).toBeNull();
    expect(normaliserTvaAchat(0, "La Via del Tè")).toBeNull();
    expect(normaliserTvaAchat(35, "Sdpf")).toBeNull();
    expect(normaliserTvaAchat(2, "Metro")).toBeNull();
    expect(normaliserTvaAchat(null)).toBeNull();
  });
});

describe("tvaAchatParCategorie", () => {
  it("donne 20 % à l'alcool et aux emballages, 5,5 % à l'alimentaire", () => {
    expect(tvaAchatParCategorie("vins")).toBe(20);
    expect(tvaAchatParCategorie("emballage")).toBe(20);
    expect(tvaAchatParCategorie("legumes_herbes")).toBe(5.5);
    expect(tvaAchatParCategorie("autre")).toBeNull();
  });
});
