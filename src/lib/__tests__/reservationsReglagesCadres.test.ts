import { describe, expect, it } from "vitest";
import { CADRES_REGLAGES, cadresChanges, lireModifs, lireReglages, miseAJourEnClair, type CadreReglages, type Capacites, type ReglagesResa } from "@/lib/reservations";
import { SAISIE_VIDE, apresEnregistrement, brouillonsDe, controlerCadre, corpsCadre, estAncreReglages, lienReglagesCahier, memeBrouillon, poserBrouillon, retirerBrouillon, type Brouillons, type ContexteReglages } from "@/lib/reservationsReglages";
import { canAccess } from "@/lib/rbac";

/** Des réglages où chaque cadre a quelque chose à perdre */
const reglages: ReglagesResa = lireReglages({
  horaires: { midi: { debut: "12:00", fin: "13:30" }, soir: { debut: "19:00", fin: "21:30" } },
  ouverture: Array.from({ length: 7 }, (_, j) => ({ midi: j !== 1, soir: j !== 0 })),
  pas: 30, maxParCreneau: 24, groupeMax: 8, maxParReservation: 12, retardMinutes: 20,
  fermetures: [{ du: "2027-01-04", au: "2027-01-10", motif: "congés" }],
  exceptions: [{ du: "2026-12-31", au: "2026-12-31", service: "soir", ferme: false, debut: "19:00", fin: "20:00", maxParCreneau: 30, motif: "réveillon" }],
  placesPergolas: 20, obligatoires: { prenom: true, telephone: true, email: false, prisPar: true },
  jardin: { position: "saison", saison: { du: "05-01", au: "09-30" }, pluie: { actif: true, types: ["pluie", "orage"] }, malgrePluie: [] },
  durees: [90, 105, 120, 150, 180, 180],
  creneaux: { soir: { "19:30": { enLigne: false, maxResa: 6, maxCouverts: 12, durees: [null, null, null, null, null, null] } } },
  enLigne: { zones: { midi: { salle: "en_ligne", pergolas: "main", jardin: "fermee" }, soir: { salle: "en_ligne", pergolas: "en_ligne", jardin: "main" } }, confirmationAuto: 4, avanceMaxJours: 60, delaiMinutes: 45, ouvert: true, emails: true, rappel: true },
  telephoneRestaurant: "02 99 00 00 00",
  modifs: { horaires: { le: "2026-12-20T10:00:00.000Z", par: "Camille" } },
});
const capacites: Capacites = { salle: 40, pergolas: 20, jardin: 30 };
const ctx: ContexteReglages = { reglages, capacites };
const base = brouillonsDe(ctx);
/** Ce que le serveur fait de l'envoi d'un cadre dont les champs se posent tels quels sur les réglages de la base */
const fusion = (corps: Record<string, unknown>) => lireReglages({ ...reglages, ...corps, modifs: reglages.modifs });

describe("page des réglages du cahier : un cadre n'envoie que ses champs", () => {
  it("part de ce qui est enregistré : aucun cadre n'est changé à l'ouverture", () => {
    for (const c of CADRES_REGLAGES) expect(memeBrouillon(c, base[c] as never, brouillonsDe(ctx)[c] as never), c).toBe(true);
  });

  it("n'envoie que les clés de son cadre", () => {
    const cles = (c: CadreReglages) => Object.keys(corpsCadre(c, base[c] as never, ctx).reglages).sort();
    expect(cles("horaires")).toEqual(["horaires", "ouverture"]);
    expect(cles("creneaux")).toEqual(["creneaux", "durees", "maxParCreneau", "pas"]);
    expect(cles("places")).toEqual(["jardin"]);
    expect(cles("zones")).toEqual(["enLigne"]);
    expect(Object.keys(corpsCadre("zones", base.zones, ctx).reglages.enLigne as object)).toEqual(["zones"]);
    expect(cles("prise")).toEqual(["groupeMax", "maxParReservation", "obligatoires", "retardMinutes"]);
    expect(cles("exceptions")).toEqual(["exceptions", "fermetures"]);
    expect(cles("en-ligne")).toEqual(["enLigne"]);
    expect(Object.keys(corpsCadre("en-ligne", base["en-ligne"], ctx).reglages.enLigne as object).sort()).toEqual(["avanceMaxJours", "confirmationAuto", "delaiMinutes", "emails", "ouvert", "rappel"]);
    expect(cles("telephone")).toEqual(["telephoneRestaurant"]);
    // Aucun cadre ne touche aux places d'Objectifs tant qu'elles n'ont pas changé à l'écran, pas même celui des places
    for (const c of CADRES_REGLAGES) expect(corpsCadre(c, base[c] as never, ctx).capacites, c).toBeUndefined();
  });

  it("renvoyé sans changement, un cadre ne change rien aux réglages", () => {
    for (const c of ["horaires", "creneaux", "prise", "exceptions", "telephone"] as const) {
      const apres = fusion(corpsCadre(c, base[c] as never, ctx).reglages);
      expect(apres, c).toEqual(reglages);
      expect(cadresChanges(reglages, apres, capacites, capacites), c).toEqual([]);
    }
  });

  it("enregistrer un cadre laisse les autres tels quels", () => {
    const essais: { [C in CadreReglages]?: Brouillons[C] } = {
      horaires: { ...base.horaires, ouverture: base.horaires.ouverture.map((o, j) => (j === 3 ? { midi: false, soir: false } : o)) },
      creneaux: { ...base.creneaux, maxParCreneau: "18", durees: [90, 90, 120, 150, 180, 180] },
      prise: { ...base.prise, groupeMax: "", retard: "", obligatoires: { ...base.prise.obligatoires, email: true } },
      exceptions: { exceptions: [], fermetures: [...base.exceptions.fermetures, { du: "2027-02-01", au: "2027-02-02", motif: "" }] },
      telephone: { tel: "" },
    };
    for (const c of Object.keys(essais) as (keyof typeof essais)[]) {
      const b = essais[c] as never;
      expect(memeBrouillon(c, b, base[c] as never), c).toBe(false);
      expect(controlerCadre(c, b, ctx), c).toBeNull();
      const apres = fusion(corpsCadre(c, b, ctx).reglages);
      expect(cadresChanges(reglages, apres, capacites, capacites), c).toEqual([c]);
    }
  });

  it("changer l'écart ne garde que les réglages des créneaux encore proposés, et le dit pour le seul cadre des créneaux", () => {
    const corps = corpsCadre("creneaux", { ...base.creneaux, pas: 20 }, ctx).reglages as { creneaux: { soir: Record<string, unknown> } };
    expect(Object.keys(corps.creneaux.soir)).toEqual([]);
    expect(cadresChanges(reglages, fusion(corps), capacites, capacites)).toEqual(["creneaux"]);
  });

  it("un créneau touché puis remis comme le service n'est pas un changement, et ne part pas", () => {
    const touche: Brouillons["creneaux"] = { ...base.creneaux, parCreneau: { ...base.creneaux.parCreneau, midi: { "12:30": { enLigne: true, maxResa: " ", maxCouverts: "", durees: [null, null, null, null, null, null] } } } };
    expect(memeBrouillon("creneaux", touche, base.creneaux)).toBe(true);
    expect((corpsCadre("creneaux", touche, ctx).reglages as { creneaux: { midi: object } }).creneaux.midi).toEqual({});
  });

  it("dit ce qui ne tient pas debout avant l'envoi", () => {
    expect(controlerCadre("horaires", { ...base.horaires, horaires: { ...base.horaires.horaires, midi: { debut: "12:00", fin: "16:30" } } }, ctx)).toMatch(/avant 16 h/);
    expect(controlerCadre("places", { ...base.places, salle: "" }, ctx)).toMatch(/places en salle/);
    expect(controlerCadre("places", { ...base.places, saisonAu: "" }, ctx)).toMatch(/saison/);
    expect(controlerCadre("places", { ...base.places, typesPluie: [] }, ctx)).toMatch(/au moins un temps/);
    expect(controlerCadre("prise", { ...base.prise, groupeMax: "1" }, ctx)).toMatch(/Seuil de groupe/);
    expect(controlerCadre("en-ligne", { ...base["en-ligne"], avanceMax: "0" }, ctx)).toMatch(/365 jours/);
    expect(controlerCadre("telephone", { tel: "abc" }, ctx)).toMatch(/pas reconnu/);
    expect(controlerCadre("exceptions", { ...base.exceptions, fermetures: [{ du: "2027-03-02", au: "2027-03-01", motif: "" }] }, ctx)).toMatch(/finit avant/);
  });
});

describe("page des réglages du cahier : qui a changé quoi", () => {
  it("garde les traces à la relecture, sans adresse e-mail, sans cadre inconnu ni date illisible", () => {
    expect(reglages.modifs).toEqual({ horaires: { le: "2026-12-20T10:00:00.000Z", par: "Camille" } });
    expect(lireModifs({ places: { le: "2026-12-23T08:00:00Z", par: "paul@exemple.fr" }, autre: { le: "2026-12-23T08:00:00Z", par: "X" }, zones: { le: "hier", par: "Y" }, prise: { le: "2026-12-23T08:00:00Z" } }))
      .toEqual({ places: { le: "2026-12-23T08:00:00Z", par: "" }, prise: { le: "2026-12-23T08:00:00Z", par: "" } });
    expect(lireReglages(null).modifs).toEqual({});
  });

  it("repère le cadre des places quand seules les places changent, et celui des zones ou de la réservation en ligne séparément", () => {
    expect(cadresChanges(reglages, reglages, capacites, { ...capacites, jardin: 28 })).toEqual(["places"]);
    const zones = lireReglages({ ...reglages, enLigne: { ...reglages.enLigne, zones: { ...reglages.enLigne.zones, midi: { ...reglages.enLigne.zones.midi, jardin: "main" } } } });
    expect(cadresChanges(reglages, zones, capacites, capacites)).toEqual(["zones"]);
    const ferme = lireReglages({ ...reglages, enLigne: { ...reglages.enLigne, ouvert: false } });
    expect(cadresChanges(reglages, ferme, capacites, capacites)).toEqual(["en-ligne"]);
  });

  it("ne compte pas un service rouvert à la main malgré la pluie comme un changement de cadre", () => {
    const rouvert = { ...reglages, jardin: { ...reglages.jardin, malgrePluie: [{ jour: "2026-12-24", service: "soir" as const }] } };
    expect(cadresChanges(reglages, rouvert, capacites, capacites)).toEqual([]);
  });

  it("écrit la date de Paris et le prénom, ou rien pour un cadre jamais changé", () => {
    expect(miseAJourEnClair({ le: "2026-12-23T23:30:00.000Z", par: "Camille" })).toBe("Mise à jour le 24/12/2026, par Camille");
    expect(miseAJourEnClair({ le: "2026-12-23T10:00:00.000Z", par: "" })).toBe("Mise à jour le 23/12/2026");
    expect(miseAJourEnClair(undefined)).toBeNull();
  });
});

describe("page des réglages du cahier : adresses", () => {
  it("mène à un cadre par `?reglage=`", () => {
    expect(lienReglagesCahier()).toBe("/reservations/reglages");
    expect(lienReglagesCahier("en-ligne")).toBe("/reservations/reglages?reglage=en-ligne");
    expect(estAncreReglages("plans")).toBe(true);
    expect(estAncreReglages("reglages")).toBe(false);
  });
});

describe("page des réglages du cahier : les places ne partent que si elles ont changé", () => {
  it("changer seulement le jardin (position, pluie) ne renvoie aucune place", () => {
    expect(corpsCadre("places", { ...base.places, position: "ferme" }, ctx).capacites).toBeUndefined();
    expect(corpsCadre("places", { ...base.places, typesPluie: ["pluie"] }, ctx).capacites).toBeUndefined();
  });
  it("salle et pergolas partent ensemble, le jardin seul", () => {
    expect(corpsCadre("places", { ...base.places, salle: "44" }, ctx).capacites).toEqual({ salle: 44, pergolas: 20 });
    expect(corpsCadre("places", { ...base.places, pergolas: "" }, ctx).capacites).toEqual({ salle: 40, pergolas: null });
    expect(corpsCadre("places", { ...base.places, jardin: "36" }, ctx).capacites).toEqual({ jardin: 36 });
    expect(corpsCadre("places", { ...base.places, salle: "44", jardin: "36" }, ctx).capacites).toEqual({ salle: 44, pergolas: 20, jardin: 36 });
  });
  it("des places jamais réglées et laissées vides ne partent pas", () => {
    const vide: ContexteReglages = { reglages, capacites: { salle: null, pergolas: null, jardin: null } };
    expect(corpsCadre("places", brouillonsDe(vide).places, vide).capacites).toBeUndefined();
  });
});

describe("page des réglages du cahier : la saisie en cours", () => {
  const prise = { ...base.prise, groupeMax: "10" };
  /** Les mêmes réglages, relus après qu'un autre poste a changé un cadre */
  const relus = (cadre: "prise" | "horaires", plus: Record<string, unknown>) => lireReglages({ ...reglages, ...plus, modifs: { ...reglages.modifs, [cadre]: { le: "2026-12-24T09:00:00.000Z", par: "Camille" } } });

  it("une saisie qui commence prend la date de modification lue à ce moment-là, null pour un cadre jamais changé", () => {
    expect(poserBrouillon(SAISIE_VIDE, "prise", prise, base, reglages.modifs).vus.prise).toBeNull();
    const h = { ...base.horaires, ouverture: base.horaires.ouverture.map((o, j) => (j === 3 ? { midi: false, soir: false } : o)) };
    expect(poserBrouillon(SAISIE_VIDE, "horaires", h, base, reglages.modifs).vus.horaires).toBe("2026-12-20T10:00:00.000Z");
  });

  it("une saisie en cours garde sa date quand les réglages sont relus : le serveur verra qu'un autre poste est passé", () => {
    const s1 = poserBrouillon(SAISIE_VIDE, "prise", prise, base, reglages.modifs);
    const apres = relus("prise", { groupeMax: 6 });
    const s2 = poserBrouillon(s1, "prise", { ...prise, retard: "30" }, brouillonsDe({ reglages: apres, capacites }), apres.modifs);
    expect(s2.vus.prise).toBeNull();
    expect(s2.brouillons.prise?.retard).toBe("30");
  });

  it("une saisie redevenue égale à ce qui est enregistré n'est pas gardée, et ne revient pas quand la base change", () => {
    const s1 = poserBrouillon(SAISIE_VIDE, "prise", prise, base, reglages.modifs);
    const s2 = poserBrouillon(s1, "prise", base.prise, base, reglages.modifs);
    expect(s2.brouillons.prise).toBeUndefined();
    expect(s2.vus.prise).toBeUndefined();
    // Un créneau touché puis remis comme le service : pas de saisie gardée non plus
    const touche = { ...base.creneaux, parCreneau: { ...base.creneaux.parCreneau, midi: { "12:00": { enLigne: true, maxResa: "", maxCouverts: "", durees: [null, null, null, null, null, null] } } } };
    expect(poserBrouillon(SAISIE_VIDE, "creneaux", touche, base, reglages.modifs).brouillons.creneaux).toBeUndefined();
  });

  it("une saisie qui repart d'un cadre affiché tel qu'il est enregistré prend la date du moment", () => {
    // Réponse perdue : le serveur avait écrit, la relecture rend la saisie égale à la base
    const s1 = poserBrouillon(SAISIE_VIDE, "prise", prise, base, reglages.modifs);
    const apres = relus("prise", { groupeMax: 10 });
    const s2 = poserBrouillon(s1, "prise", { ...prise, retard: "30" }, brouillonsDe({ reglages: apres, capacites }), apres.modifs);
    expect(s2.vus.prise).toBe("2026-12-24T09:00:00.000Z");
  });

  it("abandonner un cadre retire sa saisie et sa date, sans toucher aux autres", () => {
    const s = poserBrouillon(poserBrouillon(SAISIE_VIDE, "prise", prise, base, reglages.modifs), "telephone", { tel: "02 99 11 11 11" }, base, reglages.modifs);
    const r = retirerBrouillon(s, "prise");
    expect(r.brouillons.prise).toBeUndefined();
    expect(r.vus.prise).toBeUndefined();
    expect(r.brouillons.telephone).toEqual({ tel: "02 99 11 11 11" });
    expect(r.vus.telephone).toBeNull();
  });

  it("après l'enregistrement : la saisie est finie, sauf ce qui a été tapé pendant l'envoi, qui repart de la nouvelle date", () => {
    const s = poserBrouillon(SAISIE_VIDE, "prise", prise, base, reglages.modifs);
    const apres = relus("prise", { groupeMax: 10 });
    expect(apresEnregistrement(s, "prise", prise, apres.modifs).brouillons.prise).toBeUndefined();
    const pendant = poserBrouillon(s, "prise", { ...prise, retard: "30" }, base, reglages.modifs);
    const suite = apresEnregistrement(pendant, "prise", prise, apres.modifs);
    expect(suite.brouillons.prise?.retard).toBe("30");
    expect(suite.vus.prise).toBe("2026-12-24T09:00:00.000Z");
  });
});

describe("page des réglages du cahier : accès", () => {
  it("suit la permission du cahier, y compris quand elle est retirée sur la fiche d'un manager", () => {
    expect(canAccess("manager", "/reservations/reglages", () => false)).toBe(false);
    expect(canAccess("manager", "/reservations/reglages", (p) => p === "salle.reservations")).toBe(true);
    expect(canAccess("group_admin", "/reservations/reglages", () => false)).toBe(true);
  });
});
