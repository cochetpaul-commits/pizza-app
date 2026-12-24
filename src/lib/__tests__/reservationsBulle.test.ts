import { describe, expect, it } from "vitest";
import { BORD_ECRAN, HAUTEUR_BULLE_MIN, LARGEUR_BULLE, memePoint, placerBulle } from "@/lib/menuFlottant";
import { avecPrenomFiche, nomComplet, prenomDeFiche, type Reservation } from "@/lib/reservations";
import { venuesEnBref } from "@/lib/reservationsImport";

/** Le pop-up d'une réservation, le prénom repris de la fiche client, et le bandeau en bref. Noms inventés. */
const resa = (r: Partial<Reservation>): Reservation => ({ id: "r1", nom: "Morvan", prenom: null, client_id: "c1", ...r }) as Reservation;
const fiches = { c1: { nom: "MORVAN", prenom: "Anna" }, c2: { nom: "Le Goff", prenom: "Yann" } };

describe("avecPrenomFiche : le prénom de la fiche, pour l'affichage seulement", () => {
  it("même nom de famille, casse et accents ignorés : « Prénom Nom », sans toucher au prénom de la réservation", () => {
    const r = avecPrenomFiche(resa({}), fiches);
    expect(nomComplet(r)).toBe("Anna Morvan");
    expect(r.prenom).toBeNull();
    expect(prenomDeFiche("Hélène  Durand", null, { nom: "helene durand", prenom: " Zoé " })).toBe("Zoé");
  });
  it("un autre nom, un prénom déjà noté, pas de client lié ou pas de fiche lue : rien n'est repris", () => {
    for (const r of [resa({ nom: "Durand" }), resa({ prenom: "Léa" }), resa({ client_id: null }), resa({ client_id: "c9" })]) expect(avecPrenomFiche(r, fiches)).toBe(r);
    expect(nomComplet(avecPrenomFiche(resa({ prenom: "Léa" }), fiches))).toBe("Léa Morvan");
    expect(prenomDeFiche("", null, { nom: "", prenom: "Anna" })).toBeNull();
    expect(prenomDeFiche("Morvan", null, { nom: null, prenom: "Anna" })).toBeNull();
  });
  it("deux civilités notées et différentes : ce n'est pas la même personne ; une seule notée ne suffit pas à écarter", () => {
    const anna = { c1: { nom: "Morvan", prenom: "Anna", civilite: "mme" } };
    expect(nomComplet(avecPrenomFiche(resa({ civilite: "m" }), anna))).toBe("Morvan");
    expect(nomComplet(avecPrenomFiche(resa({ civilite: "mme" }), anna))).toBe("Anna Morvan");
    expect(nomComplet(avecPrenomFiche(resa({ civilite: null }), anna))).toBe("Anna Morvan");
    expect(prenomDeFiche("Morvan", "m", { nom: "Morvan", prenom: "Anna", civilite: null })).toBe("Anna");
  });
});

describe("venuesEnBref", () => {
  it("l'année ne se dit que si ce n'est pas l'année en cours", () => {
    expect(venuesEnBref(3, "2026-12-24", "2026-12-28")).toBe("3 venues · dernière le 24 décembre");
    expect(venuesEnBref(1, "2025-01-01", "2026-12-28")).toBe("1 venue · dernière le 1er janvier 2025");
    expect(venuesEnBref(5, null, "2026-12-28")).toBe("5 venues");
    expect(venuesEnBref(0, null, "2026-12-28")).toBe("Pas encore venu");
  });
});

describe("memePoint : la souris a-t-elle bougé ?", () => {
  it("au pixel près ; sans position connue, elle a bougé", () => {
    expect(memePoint({ x: 300.4, y: 200 }, { x: 300, y: 200 })).toBe(true);
    expect(memePoint({ x: 300, y: 200 }, { x: 301, y: 200 })).toBe(false);
    expect(memePoint({ x: 300, y: 200 }, { x: 300, y: 198 })).toBe(false);
    expect(memePoint(null, { x: 0, y: 0 })).toBe(false);
  });
});

describe("placerBulle : jamais hors de l'écran, jamais sur sa ligne tant qu'il y a la place", () => {
  it("à droite du pointeur sous la ligne ; à gauche au bord droit ; au-dessus en bas de l'écran", () => {
    const e = { largeurEcran: 1280, hauteurEcran: 800 };
    expect(placerBulle({ x: 300, haut: 200, bas: 250, ...e })).toMatchObject({ left: 316, top: 256 });
    expect(placerBulle({ x: 1200, haut: 200, bas: 250, ...e }).left).toBe(1200 - 16 - LARGEUR_BULLE);
    const dessus = placerBulle({ x: 300, haut: 700, bas: 750, ...e });
    expect(dessus.top).toBeUndefined();
    expect(dessus.bottom).toBe(800 - 700 + 6);
  });
  it("toutes les positions et toutes les tailles d'écran", () => {
    for (const [largeurEcran, hauteurEcran] of [[320, 568], [390, 844], [844, 390], [820, 1180], [1180, 820], [1920, 1080]]) {
      for (let x = -20; x <= largeurEcran + 20; x += 37) for (let haut = -60; haut <= hauteurEcran + 20; haut += 41) {
        const p = placerBulle({ x, haut, bas: haut + 50, largeurEcran, hauteurEcran });
        expect(p.left).toBeGreaterThanOrEqual(BORD_ECRAN);
        expect(p.left + p.width).toBeLessThanOrEqual(largeurEcran - BORD_ECRAN);
        expect((p.top ?? 0) + (p.bottom ?? 0) + p.maxHeight).toBeLessThanOrEqual(hauteurEcran - BORD_ECRAN);
        expect(p.maxHeight).toBeGreaterThanOrEqual(HAUTEUR_BULLE_MIN);
      }
    }
  });
});
