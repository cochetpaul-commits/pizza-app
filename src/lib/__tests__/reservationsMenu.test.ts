import { describe, expect, it } from "vitest";
import { LIBELLE_STATUT, STATUTS, etatsProposes, verrouillee, fusionnerTelephoneRestaurant, lireReglages, reglagesDefaut, type StatutResa } from "@/lib/reservations";
import { ADRESSE_CONTACT, ERREUR_GENERIQUE, avecTelephone, telephonePublic, texteAnnulation, texteConfirmation, texteRappel } from "@/lib/reservationsPublic";
import { BORD_ECRAN, ECART_MENU, LARGEUR_MENU, LIGNE_MENU, hauteurMenu, placerMenu } from "@/lib/menuFlottant";
import { MODULES_PARAMETRES, chercherReglages } from "@/lib/parametres";

/** Numéros inventés, dans la plage réservée aux numéros fictifs (06 39 98 xx xx) */
const TEL = "06 39 98 00 01", TEL_NORMALISE = "+33639980001";
const AUJOURDHUI = "2026-12-23", DEMAIN = "2026-12-24", HIER = "2026-12-22";
const vers = (statut: StatutResa, jour = AUJOURDHUI) => etatsProposes({ statut, jour }, AUJOURDHUI).map((e) => e.vers);

describe("etatsProposes : les états du menu de la pastille", () => {
  it("le jour même : Arrivé, Assis, À l'addition, Terminé, puis Annulé et No-show, dans cet ordre", () => {
    expect(vers("confirmee")).toEqual(["arrivee", "assise", "addition", "terminee", "annulee", "no_show"]);
    expect(etatsProposes({ statut: "confirmee", jour: AUJOURDHUI }, AUJOURDHUI).map((e) => e.libelle)).toEqual(["Arrivé", "Assis", "À l'addition", "Terminé", "Annulé", "No-show"]);
  });
  it("jamais l'état actuel, quel qu'il soit et quel que soit le jour", () => {
    for (const statut of STATUTS) for (const jour of [HIER, AUJOURDHUI, DEMAIN]) expect(vers(statut, jour)).not.toContain(statut);
    expect(vers("assise")).toEqual(["arrivee", "addition", "terminee", "annulee", "no_show"]);
    expect(vers("no_show")).toEqual(["arrivee", "assise", "addition", "terminee", "annulee"]);
  });
  it("un jour à venir : seulement Annulé", () => {
    for (const statut of ["confirmee", "a_reconfirmer", "reconfirmee"] as StatutResa[]) expect(vers(statut, DEMAIN)).toEqual(["annulee"]);
    expect(vers("annulee", DEMAIN)).toEqual([]);
  });
  it("une demande en attente : « Confirmer » d'abord, aujourd'hui comme pour un jour à venir", () => {
    expect(etatsProposes({ statut: "en_attente", jour: DEMAIN }, AUJOURDHUI)).toEqual([{ vers: "confirmee", libelle: "Confirmer" }, { vers: "annulee", libelle: "Annulé" }]);
    expect(vers("en_attente")).toEqual(["confirmee", "arrivee", "assise", "addition", "terminee", "annulee", "no_show"]);
    // « Confirmer » ne se propose que pour une demande en attente
    for (const statut of STATUTS.filter((s) => s !== "en_attente")) expect(vers(statut)).not.toContain("confirmee");
  });
  it("un jour passé se régularise comme le jour même", () => {
    expect(vers("confirmee", HIER)).toEqual(vers("confirmee"));
  });
  it("la liste d'attente ne se quitte que par la fiche : le menu ne propose que Annulé", () => {
    expect(vers("liste_attente")).toEqual(["annulee"]);
    expect(vers("liste_attente", DEMAIN)).toEqual(["annulee"]);
  });
  it("un client de passage n'a pas réservé : ni Arrivé ni No-show", () => {
    expect(etatsProposes({ statut: "assise", jour: AUJOURDHUI, origine: "sur_place" }, AUJOURDHUI).map((e) => e.vers)).toEqual(["addition", "terminee", "annulee"]);
    expect(etatsProposes({ statut: "terminee", jour: AUJOURDHUI, origine: "sur_place" }, AUJOURDHUI).map((e) => e.vers)).toEqual([]);
    // Une réservation prise sur place et pas encore là reste une réservation ; une réservation par téléphone, assise, aussi
    expect(etatsProposes({ statut: "confirmee", jour: AUJOURDHUI, origine: "sur_place" }, AUJOURDHUI).map((e) => e.vers)).toEqual(vers("confirmee"));
    expect(etatsProposes({ statut: "assise", jour: AUJOURDHUI, origine: "telephone" }, AUJOURDHUI).map((e) => e.vers)).toEqual(vers("assise"));
  });
  it("une réservation terminée est verrouillée : aucun état proposé, aujourd'hui comme un autre jour", () => {
    expect(vers("terminee")).toEqual([]);
    expect(vers("terminee", DEMAIN)).toEqual([]);
    expect(etatsProposes({ statut: "terminee", jour: AUJOURDHUI, origine: "telephone" }, AUJOURDHUI)).toEqual([]);
    expect(verrouillee({ statut: "terminee" })).toBe(true);
    // Rouverte par un responsable : les états reviennent, sauf le sien
    expect(etatsProposes({ statut: "terminee", jour: AUJOURDHUI }, AUJOURDHUI, true).map((e) => e.vers)).toEqual(["arrivee", "assise", "addition", "annulee", "no_show"]);
    expect(etatsProposes({ statut: "confirmee", jour: AUJOURDHUI }, AUJOURDHUI, true)).toEqual(etatsProposes({ statut: "confirmee", jour: AUJOURDHUI }, AUJOURDHUI));
    for (const statut of STATUTS) if (statut !== "terminee") expect(verrouillee({ statut })).toBe(false);
  });
  it("chaque ligne porte le nom de l'état, sauf « Confirmer »", () => {
    for (const statut of STATUTS) for (const e of etatsProposes({ statut, jour: AUJOURDHUI }, AUJOURDHUI)) {
      expect(e.libelle).toBe(e.vers === "confirmee" ? "Confirmer" : LIBELLE_STATUT[e.vers]);
    }
  });
});

describe("téléphone du restaurant : le réglage", () => {
  it("vide au départ, et aucun numéro n'est écrit dans le code", () => {
    expect(reglagesDefaut().telephoneRestaurant).toBe("");
    expect(lireReglages(null).telephoneRestaurant).toBe("");
    expect(lireReglages({}).telephoneRestaurant).toBe("");
  });
  it("normalisé à la lecture ; ce qui n'est pas un numéro ne se garde pas", () => {
    expect(lireReglages({ telephoneRestaurant: TEL }).telephoneRestaurant).toBe(TEL_NORMALISE);
    expect(lireReglages({ telephoneRestaurant: "+33 (0)6 39 98 00 01" }).telephoneRestaurant).toBe(TEL_NORMALISE);
    for (const v of ["12", "appelez-moi", 639980001, null, {}, ["x"]]) expect(lireReglages({ telephoneRestaurant: v }).telephoneRestaurant).toBe("");
  });
  it("PUT : pas envoyé, l'ancien numéro reste ; vide, il est effacé ; lisible, il remplace", () => {
    expect(fusionnerTelephoneRestaurant(TEL_NORMALISE, undefined)).toEqual({ valeur: TEL_NORMALISE });
    expect(fusionnerTelephoneRestaurant(TEL_NORMALISE, "")).toEqual({ valeur: "" });
    expect(fusionnerTelephoneRestaurant(TEL_NORMALISE, "   ")).toEqual({ valeur: "" });
    expect(fusionnerTelephoneRestaurant(TEL_NORMALISE, null)).toEqual({ valeur: "" });
    expect(fusionnerTelephoneRestaurant("", TEL)).toEqual({ valeur: TEL_NORMALISE });
    expect(fusionnerTelephoneRestaurant(TEL_NORMALISE, "06 39 98 00 02")).toEqual({ valeur: "+33639980002" });
  });
  it("PUT : un numéro illisible est refusé, rien n'est remplacé", () => {
    for (const v of ["06 39 98", "numéro", 42, {}, true]) {
      const r = fusionnerTelephoneRestaurant(TEL_NORMALISE, v);
      expect("erreur" in r && r.erreur).toContain("n'est pas reconnu");
    }
  });
  it("le réglage se trouve dans Paramètres en cherchant « téléphone »", () => {
    const trouves = chercherReglages(MODULES_PARAMETRES, "téléphone").filter((m) => m.id === "reservations").flatMap((m) => m.reglages);
    expect(trouves.some((r) => r.href.includes("reglage=telephone"))).toBe(true);
  });
});

describe("téléphone du restaurant : ce que lit le client", () => {
  it("telephonePublic : le numéro à lire et le lien d'appel ; rien sans numéro", () => {
    expect(telephonePublic(TEL_NORMALISE)).toEqual({ lisible: TEL, lien: `tel:${TEL_NORMALISE}` });
    expect(telephonePublic(TEL)).toEqual({ lisible: TEL, lien: `tel:${TEL_NORMALISE}` });
    for (const v of ["", null, undefined, "abc", 12]) expect(telephonePublic(v)).toBeNull();
  });
  it("avecTelephone : « appelez-nous » donne le numéro, majuscule ou non", () => {
    expect(avecTelephone(ERREUR_GENERIQUE, TEL_NORMALISE)).toBe(`Votre demande n'a pas pu être envoyée. Réessayez ou appelez-nous au ${TEL}.`);
    expect(avecTelephone("Il est trop tard pour réserver ce service en ligne. Appelez-nous.", TEL_NORMALISE)).toBe(`Il est trop tard pour réserver ce service en ligne. Appelez-nous au ${TEL}.`);
    expect(avecTelephone("Pour un groupe de cette taille, appelez-nous.", TEL_NORMALISE)).toBe(`Pour un groupe de cette taille, appelez-nous au ${TEL}.`);
  });
  it("avecTelephone : sans numéro le texte ne change pas, un message qui n'en parle pas non plus, et repasser ne double rien", () => {
    for (const vide of ["", null, undefined, "pas un numéro"]) expect(avecTelephone(ERREUR_GENERIQUE, vide)).toBe(ERREUR_GENERIQUE);
    expect(avecTelephone("Cet horaire est complet.", TEL_NORMALISE)).toBe("Cet horaire est complet.");
    const une = avecTelephone(ERREUR_GENERIQUE, TEL_NORMALISE);
    expect(avecTelephone(une, TEL_NORMALISE)).toBe(une);
  });
});

describe("téléphone du restaurant : les e-mails", () => {
  const base = { etabNom: "Bello Mio", prenom: "Claire", jour: "2026-12-30", heure: "19:30", couverts: 2 };
  const lien = "https://exemple.fr/reserver/suivi?r=00000000-0000-4000-8000-000000000000";
  const courriels = (telephone?: string | null) => [
    texteConfirmation({ ...base, statut: "confirmee", jardinSouhaite: false, telephone }),
    texteConfirmation({ ...base, statut: "confirmee", jardinSouhaite: false, lien, telephone }),
    texteConfirmation({ ...base, statut: "en_attente", jardinSouhaite: true, lien, telephone }),
    texteRappel({ ...base, lien, telephone }),
    texteAnnulation({ ...base, telephone }),
  ];
  it("avec le numéro : « appelez-nous au … » dans le texte et dans le html", () => {
    for (const c of courriels(TEL_NORMALISE)) {
      expect(c.texte).toContain(`répondez à ce mail, écrivez à ${ADRESSE_CONTACT} ou appelez-nous au ${TEL}.`);
      expect(c.html).toContain(`appelez-nous au ${TEL}.`);
    }
  });
  it("sans numéro : le texte d'avant, mot pour mot, sans « appelez-nous »", () => {
    for (const vide of [undefined, null, "", "illisible"]) {
      const [sansLien, avecLien, , rappel, annulation] = courriels(vide);
      expect(sansLien.texte).toContain(`Pour modifier ou annuler, répondez à ce mail ou écrivez à ${ADRESSE_CONTACT}.`);
      expect(avecLien.texte).toContain(`Pour changer l'heure ou le nombre de personnes, répondez à ce mail ou écrivez à ${ADRESSE_CONTACT}.`);
      expect(rappel.texte).toContain(`Pour changer l'heure ou le nombre de personnes, répondez à ce mail ou écrivez à ${ADRESSE_CONTACT}.`);
      expect(annulation.texte).toContain(`Pour réserver à nouveau, répondez à ce mail ou écrivez à ${ADRESSE_CONTACT}.`);
      for (const c of courriels(vide)) expect(c.texte).not.toContain("appelez-nous");
    }
  });
  it("pas de tiret de ponctuation dans ce que lit le client", () => {
    for (const c of courriels(TEL_NORMALISE)) expect(c.texte).not.toMatch(/ [-–—] /);
  });
});

describe("placerMenu : le menu ne sort jamais de l'écran", () => {
  const tel = { largeurEcran: 375, hauteurEcran: 667 };
  const dedans = (p: { top: number; left: number; width: number; maxHeight: number }, e: { largeurEcran: number; hauteurEcran: number }) => {
    expect(p.left).toBeGreaterThanOrEqual(BORD_ECRAN);
    expect(p.left + p.width).toBeLessThanOrEqual(e.largeurEcran - BORD_ECRAN);
    expect(p.top).toBeGreaterThanOrEqual(BORD_ECRAN);
    expect(p.top + p.maxHeight).toBeLessThanOrEqual(e.hauteurEcran - BORD_ECRAN);
  };
  it("sous le bouton, aligné à gauche, quand il y a la place", () => {
    const p = placerMenu({ haut: 100, bas: 120, gauche: 40, largeurEcran: 1280, hauteurEcran: 900 }, 300);
    expect(p).toEqual({ top: 124, left: 40, width: LARGEUR_MENU, maxHeight: 300 });
  });
  it("bouton en bas ou à droite de l'écran d'un téléphone : le menu est ramené dedans", () => {
    const hauteur = hauteurMenu(11, 1, true);
    for (const ancre of [{ haut: 620, bas: 640, gauche: 300 }, { haut: 10, bas: 30, gauche: 0 }, { haut: 300, bas: 320, gauche: 370 }, { haut: 900, bas: 920, gauche: -40 }]) {
      dedans(placerMenu({ ...ancre, ...tel }, hauteur), tel);
    }
  });
  it("écran plus petit que le menu : il prend la place du côté le plus grand (et défile), sans couvrir le bouton", () => {
    const petit = { largeurEcran: 240, hauteurEcran: 320 };
    const p = placerMenu({ haut: 200, bas: 220, gauche: 120, ...petit }, hauteurMenu(11, 1, true));
    dedans(p, petit);
    expect(p.width).toBe(240 - 2 * BORD_ECRAN);
    // Au-dessus du bouton : de la marge de l'écran jusqu'à l'écart avec le bouton
    expect(p).toMatchObject({ top: BORD_ECRAN, maxHeight: 200 - ECART_MENU - BORD_ECRAN });
  });
  it("ne recouvre jamais le bouton : dessous s'il tient, sinon du côté le plus grand", () => {
    // Le menu d'une réservation confirmée du jour avec un numéro : dix lignes, une séparation, un titre
    const hauteur = hauteurMenu(10, 1, true);
    for (const hauteurEcran of [568, 667, 700, 844, 1024]) for (let haut = 0; haut <= hauteurEcran - 30; haut += 13) {
      const ancre = { haut, bas: haut + 22, gauche: 60, largeurEcran: 390, hauteurEcran };
      const p = placerMenu(ancre, hauteur);
      dedans(p, ancre);
      const dessous = p.top >= ancre.bas + ECART_MENU, dessus = p.top + p.maxHeight <= ancre.haut - ECART_MENU;
      expect(dessous || dessus).toBe(true);
      // Jamais réduit à moins de deux lignes
      expect(p.maxHeight).toBeGreaterThanOrEqual(2 * LIGNE_MENU);
    }
    // Le cas relevé : pastille à mi-hauteur d'un écran de 700 px, le menu ne tient pas dessous et passe du côté le plus grand
    const p = placerMenu({ haut: 400, bas: 422, gauche: 60, largeurEcran: 390, hauteurEcran: 700 }, hauteur);
    expect(p.top + p.maxHeight).toBe(400 - ECART_MENU);
    expect(placerMenu({ haut: 200, bas: 222, gauche: 60, largeurEcran: 390, hauteurEcran: 700 }, hauteur)).toMatchObject({ top: 222 + ECART_MENU, maxHeight: 700 - BORD_ECRAN - 222 - ECART_MENU });
  });
  it("un bouton plus haut que l'écran : le menu prend l'écran", () => {
    const e = { largeurEcran: 390, hauteurEcran: 300 };
    dedans(placerMenu({ haut: -50, bas: 400, gauche: 10, ...e }, 600), e);
  });
  it("le menu complet (sept états et quatre actions) tient entier sur un téléphone courant", () => {
    expect(hauteurMenu(11, 1, true)).toBeLessThanOrEqual(667 - 2 * BORD_ECRAN);
  });
});
