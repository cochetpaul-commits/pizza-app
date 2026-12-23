import { describe, expect, it } from "vitest";
import {
  AGE_MAX_PREVISION_HEURES, dansSaison, estJourMois, forcerJardin, jardinDefaut, jardinDu, jourMoisEnClair, lireJardin, lireReglages, meteoManquante, occupation, previsionFraiche, sansPrevisionsPassees, reglagesDefaut, texteZone, totalService, typePluie,
  type PrevisionsJardin, type ReglageJardin, type ReglagesResa, type Reservation,
} from "@/lib/reservations";
import { PLAN_BELLO_MIO, proposerTables, toutesTables } from "@/lib/reservationsPlan";

/** Le jardin (23/12/2026) : trois positions, la saison, la pluie annoncée, et la main du restaurateur */
const JOUR = "2027-06-15";
const avec = (jardin: Partial<ReglageJardin>, services: PrevisionsJardin["services"] | null = null): ReglagesResa => ({
  ...reglagesDefaut(), jardin: { ...jardinDefaut(), ...jardin },
  ...(services ? { previsions: { du: JOUR, au: JOUR, lue: true, services } } : {}),
});
const PLUIE = { icone: "10d", description: "pluie modérée" };
const ETE = { du: "05-01", au: "09-30" };

describe("réglage du jardin", () => {
  it("lit les anciens réglages sans perte : vrai = ouvert, faux = fermé", () => {
    expect(lireReglages({ jardinOuvert: true }).jardin.position).toBe("ouvert");
    expect(lireReglages({ jardinOuvert: false }).jardin.position).toBe("ferme");
    expect(lireReglages({}).jardin).toEqual(jardinDefaut());
    // Le nouveau réglage l'emporte sur l'ancien resté à côté
    expect(lireReglages({ jardinOuvert: false, jardin: { position: "ouvert" } }).jardin.position).toBe("ouvert");
    // Rien n'est allumé ni daté d'office
    expect(jardinDefaut()).toMatchObject({ position: "ouvert", saison: null, pluie: { actif: false } });
  });

  it("ne garde « selon la saison » qu'avec ses deux dates", () => {
    expect(lireJardin({ position: "saison", saison: ETE })).toMatchObject({ position: "saison", saison: ETE });
    expect(lireJardin({ position: "saison" }).position).toBe("ouvert");
    expect(lireJardin({ position: "saison", saison: { du: "05-01", au: "" } })).toMatchObject({ position: "ouvert", saison: null });
    expect(lireJardin({ position: "saison", saison: { du: "02-30", au: "09-30" } }).position).toBe("ouvert");
    // Les dates restent en mémoire quand on repasse sur Ouvert ou Fermé
    expect(lireJardin({ position: "ferme", saison: ETE })).toMatchObject({ position: "ferme", saison: ETE });
    expect(estJourMois("02-29")).toBe(true);
    expect(estJourMois("13-01")).toBe(false);
    expect(estJourMois("2027-05-01")).toBe(false);
    expect(jourMoisEnClair("05-01")).toBe("1er mai");
    expect(jourMoisEnClair("09-30")).toBe("30 septembre");
  });

  it("nettoie l'option pluie et la liste des services rouverts", () => {
    expect(lireJardin({ pluie: { actif: "oui", types: ["orage", "grele"] } }).pluie).toEqual({ actif: false, types: ["orage"] });
    expect(lireJardin({ pluie: { actif: true, types: [] } }).pluie).toEqual({ actif: true, types: ["averses", "pluie", "orage", "neige"] });
    expect(lireJardin({ malgrePluie: [{ jour: JOUR, service: "soir" }, { jour: JOUR, service: "soir" }, { jour: "2027-02-30", service: "midi" }, { jour: JOUR, service: "nuit" }] }).malgrePluie)
      .toEqual([{ jour: JOUR, service: "soir" }]);
  });
});

describe("saison", () => {
  it("compte les bornes, chaque année", () => {
    expect(dansSaison("2027-05-01", ETE)).toBe(true);
    expect(dansSaison("2028-09-30", ETE)).toBe(true);
    expect(dansSaison("2027-04-30", ETE)).toBe(false);
    expect(dansSaison("2027-10-01", ETE)).toBe(false);
  });
  it("passe le 31 décembre", () => {
    const hiver = { du: "11-15", au: "03-15" };
    expect(dansSaison("2026-12-31", hiver)).toBe(true);
    expect(dansSaison("2027-01-01", hiver)).toBe(true);
    expect(dansSaison("2027-03-15", hiver)).toBe(true);
    expect(dansSaison("2027-03-16", hiver)).toBe(false);
    expect(dansSaison("2027-11-14", hiver)).toBe(false);
  });
});

describe("jardinDu : ouvert ou non, et pourquoi", () => {
  it("suit la position", () => {
    expect(jardinDu(JOUR, "midi", avec({}))).toEqual({ ouvert: true, raison: "ouvert", motif: "" });
    expect(jardinDu(JOUR, "midi", avec({ position: "ferme" }))).toMatchObject({ ouvert: false, raison: "ferme" });
    expect(jardinDu(JOUR, "soir", avec({ position: "saison", saison: ETE }))).toMatchObject({ ouvert: true, raison: "ouvert" });
    const hors = jardinDu("2027-01-10", "soir", avec({ position: "saison", saison: ETE }));
    expect(hors).toMatchObject({ ouvert: false, raison: "hors_saison" });
    expect(hors.motif).toBe("hors saison (ouvert du 1er mai au 30 septembre)");
  });

  it("ferme le service où la pluie est annoncée, seulement si l'option est allumée", () => {
    const services = { [`${JOUR}|soir`]: PLUIE };
    expect(jardinDu(JOUR, "soir", avec({}, services)).ouvert).toBe(true);
    const allume = avec({ pluie: { actif: true, types: ["averses", "pluie", "orage", "neige"] } }, services);
    expect(jardinDu(JOUR, "soir", allume)).toEqual({ ouvert: false, raison: "pluie", motif: "pluie annoncée (pluie modérée)" });
    // Le midi n'a pas de pluie annoncée ; le lendemain n'a pas de prévision : le jardin suit sa position
    expect(jardinDu(JOUR, "midi", allume).ouvert).toBe(true);
    expect(jardinDu("2027-06-16", "soir", allume).ouvert).toBe(true);
  });

  it("ne ferme que pour les temps cochés", () => {
    const pour = (icone: string, types: ReglageJardin["pluie"]["types"]) => jardinDu(JOUR, "midi", avec({ pluie: { actif: true, types } }, { [`${JOUR}|midi`]: { icone, description: "" } }));
    expect(pour("09d", ["pluie", "orage"]).ouvert).toBe(true);
    expect(pour("09d", ["averses"]).ouvert).toBe(false);
    expect(pour("11n", ["orage"])).toMatchObject({ ouvert: false, motif: "orage annoncé" });
    expect(pour("13d", ["neige"])).toMatchObject({ ouvert: false, motif: "neige annoncée" });
    // Soleil, nuages, brume, pictogramme inconnu : jamais de fermeture
    for (const icone of ["01d", "02n", "03d", "04d", "50d", "", "xx"]) expect(pour(icone, ["averses", "pluie", "orage", "neige"]).ouvert).toBe(true);
    expect(typePluie(undefined)).toBeNull();
    expect(typePluie("10n")).toBe("pluie");
  });

  it("sans prévision ou lecture en échec, suit la position", () => {
    const allume = { actif: true, types: ["pluie" as const] };
    expect(jardinDu(JOUR, "soir", avec({ pluie: allume })).ouvert).toBe(true);
    expect(jardinDu(JOUR, "soir", { ...avec({ pluie: allume }), previsions: { du: JOUR, au: JOUR, lue: false, services: {} } }).ouvert).toBe(true);
    // Fermé ou hors saison : la météo n'y change rien, même avec du soleil
    expect(jardinDu(JOUR, "soir", avec({ position: "ferme", pluie: allume }, { [`${JOUR}|soir`]: { icone: "01d", description: "ciel dégagé" } })).raison).toBe("ferme");
  });

  it("écarte une prévision trop vieille ou sans date de prise", () => {
    const maintenant = new Date("2027-06-15T10:00:00Z");
    expect(AGE_MAX_PREVISION_HEURES).toBe(36);
    expect(previsionFraiche("2027-06-15T07:00:00+00:00", maintenant)).toBe(true);
    // La prise de la veille tient encore (une prise manquée ne coupe pas tout), celle de l'avant-veille non
    expect(previsionFraiche("2027-06-14T07:00:00Z", maintenant)).toBe(true);
    expect(previsionFraiche("2027-06-13T07:00:00Z", maintenant)).toBe(false);
    // Sans date de prise lisible, on ne sait pas : écartée
    expect(previsionFraiche(null, maintenant)).toBe(false);
    expect(previsionFraiche(undefined, maintenant)).toBe(false);
    expect(previsionFraiche("hier", maintenant)).toBe(false);
  });

  it("ne garde pas la prévision d'un jour passé", () => {
    const p = { du: "2027-06-14", au: "2027-06-20", lue: true, services: { "2027-06-14|soir": PLUIE, [`${JOUR}|midi`]: PLUIE, "2027-06-16|soir": PLUIE } };
    expect(Object.keys(sansPrevisionsPassees(p, JOUR)!.services)).toEqual([`${JOUR}|midi`, "2027-06-16|soir"]);
    expect(sansPrevisionsPassees(p, JOUR)).toMatchObject({ du: "2027-06-14", au: "2027-06-20", lue: true });
    expect(sansPrevisionsPassees(undefined, JOUR)).toBeUndefined();
    // Hier, pluie annoncée : le cahier d'hier ne montre que le réglage du jardin
    const hier = { ...avec({ pluie: { actif: true, types: ["pluie"] } }), previsions: sansPrevisionsPassees(p, JOUR) };
    expect(jardinDu("2027-06-14", "soir", hier).ouvert).toBe(true);
    expect(jardinDu(JOUR, "midi", hier).raison).toBe("pluie");
  });

  it("dit quand la météo devait décider et qu'elle manque", () => {
    const allume = { actif: true, types: ["pluie" as const] };
    const sans = avec({ pluie: allume });
    const enEchec = { ...sans, previsions: { du: JOUR, au: JOUR, lue: false, services: {} } };
    expect(meteoManquante(JOUR, "soir", sans, JOUR)).toBe(true);
    expect(meteoManquante(JOUR, "soir", enEchec, JOUR)).toBe(true);
    // Une prévision est là, pluie ou soleil : rien à dire
    expect(meteoManquante(JOUR, "soir", avec({ pluie: allume }, { [`${JOUR}|soir`]: PLUIE }), JOUR)).toBe(false);
    expect(meteoManquante(JOUR, "midi", avec({ pluie: allume }, { [`${JOUR}|soir`]: PLUIE }), JOUR)).toBe(true);
    // Option éteinte, jardin fermé ou hors saison : la météo ne devait rien décider
    expect(meteoManquante(JOUR, "soir", avec({}), JOUR)).toBe(false);
    expect(meteoManquante(JOUR, "soir", avec({ pluie: allume, position: "ferme" }), JOUR)).toBe(false);
    expect(meteoManquante(JOUR, "soir", avec({ pluie: allume, position: "saison", saison: { du: "07-01", au: "08-31" } }), JOUR)).toBe(false);
    // Hier, et au-delà des jours que la prise du matin couvre toujours : aucune prévision n'est attendue
    expect(meteoManquante("2027-06-14", "soir", sans, JOUR)).toBe(false);
    expect(meteoManquante("2027-06-18", "soir", sans, JOUR)).toBe(true);
    expect(meteoManquante("2027-06-19", "soir", sans, JOUR)).toBe(false);
  });

  it("laisse la main au restaurateur : un service rouvert malgré la pluie reste ouvert", () => {
    const services = { [`${JOUR}|midi`]: PLUIE, [`${JOUR}|soir`]: PLUIE };
    const pluie = { actif: true, types: ["pluie" as const] };
    const force = forcerJardin({ ...jardinDefaut(), pluie, malgrePluie: [{ jour: "2027-06-01", service: "midi" }] }, JOUR, "soir", true, JOUR);
    // Les jours passés sortent de la liste
    expect(force.malgrePluie).toEqual([{ jour: JOUR, service: "soir" }]);
    expect(jardinDu(JOUR, "soir", avec(force, services))).toMatchObject({ ouvert: true, raison: "malgre_pluie" });
    expect(jardinDu(JOUR, "midi", avec(force, services))).toMatchObject({ ouvert: false, raison: "pluie" });
    // Revenir dessus
    expect(forcerJardin(force, JOUR, "soir", false, JOUR).malgrePluie).toEqual([]);
    // Rouvrir malgré la pluie n'ouvre pas un jardin fermé dans les réglages ou hors saison
    expect(jardinDu(JOUR, "soir", avec({ ...force, position: "ferme" }, services)).ouvert).toBe(false);
  });
});

describe("ce qui passe par la règle", () => {
  const resa = (p: Partial<Reservation>): Reservation => ({
    id: "x", jour: JOUR, heure: "12:30", service: "midi", couverts: 2, nom: "Martin", prenom: null, civilite: null, pris_par: null, telephone: null, email: null,
    zone: null, table_label: null, statut: "confirmee", origine: "telephone", notes: null, client_id: null, ...p,
  });
  it("proposerTables : pas de jardin le service où il pleut, le jardin sur demande quand même", () => {
    const abriPlein = toutesTables(PLAN_BELLO_MIO).filter((t) => t.zone !== "jardin").map((t, i) => resa({ id: `p${i}`, table_label: t.nom }));
    const pour = { jour: JOUR, service: "midi" as const, heure: "12:30", couverts: 2 };
    const r = avec({ pluie: { actif: true, types: ["pluie"] } }, { [`${JOUR}|midi`]: PLUIE });
    expect(proposerTables(PLAN_BELLO_MIO, abriPlein, pour, r)).toBeNull();
    expect(proposerTables(PLAN_BELLO_MIO, abriPlein, pour, avec({}))!.zone).toBe("jardin");
    // L'équipe qui demande le jardin l'obtient : le cahier prévient, il ne refuse pas
    expect(proposerTables(PLAN_BELLO_MIO, abriPlein, pour, r, { zone: "jardin" })!.zone).toBe("jardin");
    // Hors saison, même chose
    const hiver = abriPlein.map((x) => ({ ...x, jour: "2027-01-10" }));
    expect(proposerTables(PLAN_BELLO_MIO, hiver, { ...pour, jour: "2027-01-10" }, avec({ position: "saison", saison: ETE }))).toBeNull();
    expect(proposerTables(PLAN_BELLO_MIO, abriPlein, pour, avec({ position: "saison", saison: ETE }))!.zone).toBe("jardin");
  });

  it("texteZone : la capacité d'été avec le jardin, celle d'hiver sans", () => {
    const cap = { salle: 60, pergolas: null, jardin: 40 };
    const vide = occupation(totalService([], "midi"), cap), jardinVide = vide.find((z) => z.zone === "jardin")!;
    expect(texteZone(vide[0], { ouvert: true })).toBe("Salle 0 / 60");
    expect(texteZone(jardinVide, { ouvert: true })).toBe("Jardin 0 / 40");
    expect(texteZone(jardinVide, { ouvert: false })).toBeNull();
    // Une réservation déjà placée au jardin reste comptée et signalée
    const pris = occupation(totalService([resa({ zone: "jardin", couverts: 4 })], "midi"), cap).find((z) => z.zone === "jardin")!;
    expect(texteZone(pris, { ouvert: false })).toBe("Jardin 4 (fermé)");
    expect(texteZone(pris, { ouvert: true })).toBe("Jardin 4 / 40");
    expect(texteZone({ zone: "jardin", pris: 0, places: null }, { ouvert: true })).toBeNull();
  });
});
