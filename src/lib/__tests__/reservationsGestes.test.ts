import { afterEach, describe, expect, it, vi } from "vitest";
import { ETATS_MENU, RACCOURCIS_DEPART, lireRaccourcis, lireReglages } from "@/lib/reservations";
import { lienGeste, lireGeste } from "@/lib/reservationsPublic";
import { origineSuivi } from "@/app/api/reservations/courriel";

describe("boutons rapides de la liste", () => {
  it("jamais réglés : Assis, Terminé, Annulé ; une liste vide est un choix", () => {
    expect(lireReglages({}).raccourcis).toEqual(["assise", "terminee", "annulee"]);
    expect(lireRaccourcis([])).toEqual([]);
  });
  it("garde l'ordre, écarte l'inconnu et les doublons, trois au plus", () => {
    expect(lireRaccourcis(["no_show", "assise", "assise", "confirmee", 3, "arrivee", "addition"])).toEqual(["no_show", "assise", "arrivee"]);
    for (const s of RACCOURCIS_DEPART) expect(ETATS_MENU).toContain(s);
  });
});

describe("boutons des e-mails", () => {
  afterEach(() => vi.unstubAllEnvs());
  it("le geste s'ajoute au lien et se relit ; rien d'autre n'est reconnu", () => {
    expect(new URL(lienGeste("https://exemple.fr/reserver/suivi?r=abc", "annuler")).searchParams.get("geste")).toBe("annuler");
    expect(lireGeste("confirmer")).toBe("confirmer");
    expect(lireGeste("supprimer")).toBeNull();
  });
  it("sans adresse réglée à la main, les liens prennent celle de la vraie application donnée par l'hébergeur", () => {
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", ""); vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "exemple.vercel.app");
    expect(origineSuivi()).toBe("https://exemple.vercel.app");
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", "https://exemple.fr/");
    expect(origineSuivi()).toBe("https://exemple.fr");
    vi.stubEnv("NEXT_PUBLIC_SITE_URL", ""); vi.stubEnv("VERCEL_PROJECT_PRODUCTION_URL", "");
    expect(origineSuivi()).toBeNull();
  });
});
