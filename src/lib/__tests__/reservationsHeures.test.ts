import { describe, expect, it } from "vitest";
import { cadresChanges, lireReglages, reglagesDefaut, type ReglagesResa, type Reservation, type ZoneResa } from "@/lib/reservations";
import { BORNES_HEURES, joursEnClair, lireHeuresTables, lireOrdreZones, nettoyerRegles, phraseRegle, phrasesFermees, plagesHorsService, plagesOuvertes, regleVide, tableOuverte, validerHeuresTables, type RegleHeures } from "@/lib/reservationsHeures";
import { PLAN_BELLO_MIO, lirePlan, ordreParZone, planAvec, proposerTables, rangerZone, reperesDe, tablesRenouvelees, toutesTables, type PlanSalle, type SallePlan, type TablePlan } from "@/lib/reservationsPlan";
import { attribuerTables, confirmerAttribution, motifSansTable, phrasesHorsHeures } from "@/lib/reservationsPlacement";
import { avecPlacees, creneauxLibres, repondre } from "@/lib/reservationsDispo";
import { brouillonsDe, controlerCadre, corpsCadre, reprendreSaisie, sujetsDesCadres, texteSaisie } from "@/lib/reservationsReglages";

/** Mercredi 10 juin 2099 */
const JOUR = "2099-06-10";
const R = reglagesDefaut([]);
const pour = (couverts: number, heure = "20:00") => ({ jour: JOUR, service: "soir" as const, heure, couverts });
const regle = (p: Partial<RegleHeures>): RegleHeures => ({ zone: null, tables: [], service: "soir", plages: [{ debut: "19:45", fin: "20:30" }], jours: [0, 1, 2, 3, 4, 5, 6], ...p });
const avec = (heuresTables: RegleHeures[], plus: Partial<ReglagesResa> = {}): ReglagesResa => ({ ...R, heuresTables, ...plus });
const resa = (table_label: string | null, p: Partial<Reservation> = {}): Reservation => ({ id: `r-${table_label}-${p.heure ?? ""}`, ...pour(2), nom: "Essai", statut: "confirmee", zone: null, table_label, ...p }) as Reservation;
const t = (nom: string, max: number, plus: Partial<TablePlan> = {}): TablePlan => ({ id: `t${nom}`, nom, min: 1, max, forme: "carre", l: 70, p: 70, x: 1, y: 1, enLigne: true, ...plus });
const salle = (zone: ZoneResa, tables: TablePlan[]): SallePlan => ({ id: zone, nom: zone, zone, largeur: 8, profondeur: 4, decors: [], tables: tables.map((x, i) => ({ ...x, x: 1 + i })) });
const plan = (s: TablePlan[], p: TablePlan[], j: TablePlan[] = [], plus: Partial<PlanSalle> = {}): PlanSalle => ({ salles: [salle("salle", s), salle("pergolas", p), salle("jardin", j)], groupes: [], ordre: [], ...plus });
const nom = (x: { tables: string[] } | null) => x?.tables.join(" + ") ?? null;

describe("choix de la table : l'ordre des zones", () => {
  const deux = plan([t("A", 2), t("B", 4, { min: 3 })], [t("P", 2), t("Q", 4, { min: 3 })]);
  const avecJardin = plan([t("A", 2)], [], [t("J", 2)]);
  it("sans préférence, la première zone réglée qui a la bonne taille ; avec une zone demandée, elle seule", () => {
    expect(nom(proposerTables(deux, [], pour(2), R))).toBe("A");
    expect(nom(proposerTables(deux, [], pour(2), avec([], { ordreZones: ["pergolas", "salle", "jardin"] })))).toBe("P");
    expect(nom(proposerTables(deux, [], pour(2), R, { zone: "pergolas" }))).toBe("P");
    expect(proposerTables(deux, [resa("P"), resa("Q")], pour(2), R, { zone: "pergolas" })).toBeNull();
  });
  it("la bonne taille dans une autre zone passe avant une table plus grande que nécessaire", () => {
    expect(nom(proposerTables(deux, [resa("A")], pour(2), R))).toBe("P");
    // Plus rien à la bonne taille : la plus grande, dans le même ordre de zones
    expect(nom(proposerTables(deux, [resa("A"), resa("P")], pour(2), R))).toBe("B");
    expect(nom(proposerTables(deux, [resa("A"), resa("P")], pour(2), avec([], { ordreZones: ["pergolas", "salle", "jardin"] })))).toBe("Q");
  });
  it("un groupe à la bonne taille aussi passe avant une table trop grande", () => {
    const p = plan([t("A", 2), t("B", 2), t("G", 8, { min: 7 })], [], [], { groupes: [{ id: "ab", nom: "AB", salle: "salle", tables: ["A", "B"], min: 3, max: 4, enLigne: true }] });
    expect(nom(proposerTables(p, [], pour(4), R))).toBe("A + B");
    expect(nom(proposerTables(p, [resa("A")], pour(4), R))).toBe("G");
  });
  it("le jardin, même en tête, seulement quand il est ouvert ; une zone fermée sur le service jamais", () => {
    const jardinDabord = { ordreZones: ["jardin", "salle", "pergolas"] as ZoneResa[] };
    const ferme = avec([], { ...jardinDabord, jardin: { ...R.jardin, position: "ferme" } }), ouvert = avec([], { ...jardinDabord, jardin: { ...R.jardin, position: "ouvert" } });
    expect(nom(proposerTables(avecJardin, [], pour(2), ferme))).toBe("A");
    expect(nom(proposerTables(avecJardin, [], pour(2), ouvert))).toBe("J");
    const zones = { ...R.enLigne.zones, soir: { ...R.enLigne.zones.soir, salle: "fermee" as const } };
    expect(nom(proposerTables(deux, [], pour(2), avec([], { enLigne: { ...R.enLigne, zones } })))).toBe("P");
  });
  it("les tables voisines réunies viennent en dernier, zone par zone", () => {
    const p = plan([t("A", 2), t("B", 2)], [t("P", 4), t("Q", 2)]);
    expect(nom(proposerTables(p, [], pour(4), R))).toBe("P");
    expect(nom(proposerTables(p, [resa("P")], pour(4), R))).toBe("A + B");
  });
});

describe("regrouper le deuxième service", () => {
  const p = plan([t("1", 2), t("2", 2), t("3", 2), t("4", 4)], []);
  // Deux couverts : la durée de départ dit quand la table se libère
  const duree = R.durees[0];
  const arrivee = (libre: number) => { const m = 21 * 60 + 30 - libre - duree; return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; };
  it("à taille égale, la table qui se libère juste avant, jusqu'à 45 minutes ; éteint, l'ordre seul", () => {
    for (const [libre, attendue] of [[0, "3"], [45, "3"], [46, "1"]] as const) expect(nom(proposerTables(p, [resa("3", { heure: arrivee(libre) })], pour(2, "21:30"), R)), String(libre)).toBe(attendue);
    expect(nom(proposerTables(p, [resa("3", { heure: arrivee(15) })], pour(2, "21:30"), avec([], { regrouperServices: false })))).toBe("1");
    // Moins de places vides passe toujours devant
    expect(nom(proposerTables(p, [resa("4", { heure: arrivee(15) })], pour(2, "21:30"), R))).toBe("1");
  });
  it("une annulée, un autre service, la réservation elle-même ne comptent pas ; un groupe, si toutes ses tables se libèrent", () => {
    const h = arrivee(15), set = (l: Reservation[], sauf?: string) => [...tablesRenouvelees(l, pour(2, "21:30"), R, sauf)];
    expect(set([resa("3", { heure: h, statut: "annulee" })])).toEqual([]);
    expect(set([resa("3", { heure: h, service: "midi" })])).toEqual([]);
    expect(set([resa("3", { heure: h })], `r-3-${h}`)).toEqual([]);
    expect(set([resa("1 + 3", { heure: h })])).toEqual(["1", "3"]);
    const duos = plan([t("1", 2), t("2", 2), t("3", 2), t("4", 2)], [], [], { groupes: [{ id: "a", nom: "A", salle: "salle", tables: ["1", "2"], min: 3, max: 4, enLigne: true }, { id: "b", nom: "B", salle: "salle", tables: ["3", "4"], min: 3, max: 4, enLigne: true }] });
    expect(nom(proposerTables(duos, [resa("3", { heure: h })], pour(4, "21:30"), R))).toBe("1 + 2");
    expect(nom(proposerTables(duos, [resa("3 + 4", { heure: h })], pour(4, "21:30"), R))).toBe("3 + 4");
  });
});

describe("l'ordre des tables, une liste par zone", () => {
  it("un ordre déjà saisi se répartit par zone en gardant son rang, et rien ne manque", () => {
    const l = ordreParZone(PLAN_BELLO_MIO.salles, reperesDe(PLAN_BELLO_MIO)), noms = new Map(toutesTables(PLAN_BELLO_MIO).map((x) => [`t:${x.id}`, x.nom]));
    expect(l.pergolas.slice(0, 8).map((k) => noms.get(k))).toEqual(["180", "110", "170", "140", "120", "130", "160", "150"]);
    expect(l.pergolas).toContain("g:120-130");
    expect(l.salle).toContain("g:gr6pax");
    expect(l.salle.length + l.pergolas.length + l.jardin.length).toBe(toutesTables(PLAN_BELLO_MIO).length + PLAN_BELLO_MIO.groupes.length);
  });
  it("ranger une zone ne touche pas aux autres, compte dans le choix et survit à un aller-retour en base", () => {
    const r = reperesDe(PLAN_BELLO_MIO), avant = ordreParZone(PLAN_BELLO_MIO.salles, r), deux = toutesTables(PLAN_BELLO_MIO).find((x) => x.nom === "2")!;
    const ordre = rangerZone(PLAN_BELLO_MIO.salles, r, "salle", [`t:${deux.id}`, ...avant.salle.filter((k) => k !== `t:${deux.id}`)]);
    const apres = lirePlan(JSON.parse(JSON.stringify(planAvec(PLAN_BELLO_MIO.salles, { ...r, ordre }))));
    expect(ordreParZone(apres.salles, reperesDe(apres)).pergolas).toEqual(avant.pergolas);
    expect(nom(proposerTables(apres, [], pour(2), R))).toBe("2");
    expect(ordreParZone(apres.salles, { ...reperesDe(apres), ordre: rangerZone(apres.salles, reperesDe(apres), "salle", null) }).salle).toEqual(ordreParZone(apres.salles, { groupes: reperesDe(apres).groupes, ordre: [] }).salle);
  });
});

describe("heures d'ouverture : lecture et contrôle", () => {
  it("rien d'enregistré : ouvert à toute heure, Salle puis Pergolas puis Jardin, aide allumée ; aucune heure n'est écrite d'avance", () => {
    expect([R.heuresTables, R.ordreZones, R.regrouperServices]).toEqual([[], ["salle", "pergolas", "jardin"], true]);
    expect(lireOrdreZones(["pergolas", "cave", "pergolas"])).toEqual(["pergolas", "salle", "jardin"]);
    expect(lireReglages({ regrouperServices: false }).regrouperServices).toBe(false);
    expect(regleVide().plages).toEqual([{ debut: "", fin: "" }]);
    expect(tableOuverte({ id: "x", zone: "salle" }, pour(2, "23:00"), R)).toBe(true);
  });
  it("une règle illisible est laissée de côté en entier : la table reste ouverte", () => {
    expect(lireHeuresTables([regle({ tables: ["t50"] }), regle({ tables: ["t50"], plages: [{ debut: "19:45", fin: "20:30" }, { debut: "21:00", fin: "20:00" }] }), { zone: "cave" }, null])).toHaveLength(1);
    expect(lireHeuresTables([{ ...regle({ zone: "pergolas" }), jours: undefined }])[0].jours).toHaveLength(7);
  });
  it("les refus sont dits, règle par règle", () => {
    const dit = (p: Partial<RegleHeures>) => { const v = validerHeuresTables([regle({ zone: "salle" }), regle({ tables: ["a"], ...p })]); return "erreur" in v ? v.erreur : null; };
    expect(dit({})).toBeNull();
    expect(dit({ plages: [{ debut: "20:30", fin: "19:45" }] })).toBe("Règle 2 : la plage de 20:30 à 19:45 finit avant de commencer.");
    expect(dit({ plages: [{ debut: "19:45", fin: "" }] })).toContain("deux heures");
    expect(dit({ plages: [{ debut: "12:00", fin: "13:00" }] })).toContain("pas du soir");
    expect(dit({ plages: [] })).toContain("au moins une plage");
    expect(dit({ tables: [] })).toContain("une zone, ou au moins une table");
    expect(dit({ jours: [] })).toContain("au moins un jour");
    // Des plages qui se chevauchent, ou d'une seule minute, sont acceptées
    expect(dit({ plages: [{ debut: "19:00", fin: "20:00" }, { debut: "19:30", fin: "20:30" }, { debut: "21:00", fin: "21:00" }] })).toBeNull();
    expect("erreur" in validerHeuresTables(Array.from({ length: BORNES_HEURES.regles + 1 }, () => regle({ zone: "salle" })))).toBe(true);
  });
  it("une plage hors des horaires du service est signalée", () => {
    const h = { ...R.horaires, soir: { debut: "19:00", fin: "21:30" } };
    expect(plagesHorsService(regle({}), h)).toBeNull();
    expect(plagesHorsService(regle({ plages: [{ debut: "18:00", fin: "19:30" }] }), h)).toBe("Arrivées de 18:00 à 19:30 : cela dépasse les horaires de réservation du soir (19:00 à 21:30).");
  });
  it("table retirée : elle sort de sa règle sans rien fermer d'autre ; table inconnue : refusée", () => {
    const anciennes = [regle({ tables: ["a", "b"] }), regle({ tables: ["b"] }), regle({ zone: "salle" })];
    expect(nettoyerRegles(anciennes, new Set(["a"]), anciennes)).toEqual({ regles: [regle({ tables: ["a"] }), regle({ zone: "salle" })] });
    expect(nettoyerRegles([regle({ tables: ["z"] })], new Set(["a"]), anciennes)).toHaveProperty("erreur");
    expect(tableOuverte({ id: "c", zone: "pergolas" }, pour(2, "22:00"), avec(anciennes))).toBe(true);
  });
});

describe("heures d'ouverture : la règle", () => {
  const a = { id: "a", zone: "salle" as const };
  const ouverte = (r: ReglagesResa, heure: string, plus: { jour?: string; service?: "midi" | "soir" } = {}) => tableOuverte(a, { jour: JOUR, service: "soir", heure, ...plus }, r);
  it("bornes comprises, sur son service et ses jours seulement", () => {
    const r = avec([regle({ tables: ["a"], jours: [3] })]);
    expect(["19:44", "19:45", "20:30", "20:31"].map((h) => ouverte(r, h))).toEqual([false, true, true, false]);
    expect(ouverte(r, "12:30", { service: "midi" })).toBe(true);
    expect(ouverte(r, "22:00", { jour: "2099-06-11" })).toBe(true);
  });
  it("mêmes cibles : les plages s'ajoutent ; table et zone : ouverte pour les deux", () => {
    const deux = avec([regle({ tables: ["a"] }), regle({ tables: ["a", "b"], plages: [{ debut: "21:30", fin: "22:00" }] })]);
    expect(plagesOuvertes(a, JOUR, "soir", deux)).toEqual([{ debut: "19:45", fin: "20:30" }, { debut: "21:30", fin: "22:00" }]);
    const zone = avec([regle({ tables: ["a"] }), regle({ zone: "salle", plages: [{ debut: "20:00", fin: "22:00" }] })]);
    expect(plagesOuvertes(a, JOUR, "soir", zone)).toEqual([{ debut: "20:00", fin: "20:30" }]);
    expect(plagesOuvertes(a, JOUR, "soir", avec([regle({ tables: ["a"] }), regle({ zone: "salle", plages: [{ debut: "21:00", fin: "22:00" }] })]))).toEqual([]);
  });
  it("les phrases", () => {
    const noms = new Map([["a", "50"], ["b", "60"], ["c", "70"], ["d", "80"]]);
    expect(phraseRegle(regle({ tables: ["d", "a", "b", "c"] }), noms)).toBe("50, 60, 70 et 80, le soir : arrivées de 19:45 à 20:30");
    expect(phraseRegle(regle({ zone: "pergolas", jours: [5, 6] }), noms)).toBe("Pergolas, le soir, vendredi et samedi : arrivées de 19:45 à 20:30");
    expect(joursEnClair([0, 6, 5])).toBe("du vendredi au dimanche");
    const t50 = { id: "a", nom: "50", zone: "salle" as const }, t60 = { id: "b", nom: "60", zone: "salle" as const };
    const r = avec([regle({ tables: ["a", "b"] })]), tard = { jour: JOUR, service: "soir" as const, heure: "21:00" };
    expect(phrasesFermees([t50], tard, r)).toEqual(["La table 50 n'est ouverte que pour les arrivées de 19:45 à 20:30"]);
    expect(phrasesFermees([t50, t60], tard, r)).toEqual(["Les tables 50 et 60 ne sont ouvertes que pour les arrivées de 19:45 à 20:30"]);
    expect(phrasesFermees([t50], { ...tard, heure: "20:00" }, r)).toEqual([]);
  });
});

describe("heures d'ouverture : les effets", () => {
  const id = (n: string) => toutesTables(PLAN_BELLO_MIO).find((x) => x.nom === n)!.id;
  const p = plan([t("50", 2), t("60", 2), t("7", 2)], [], [], { groupes: [{ id: "g", nom: "G", salle: "salle", tables: ["50", "60"], min: 3, max: 4, enLigne: true }] });
  const r = avec([regle({ tables: ["t50"] })]);
  it("jamais attribuée d'office hors de ses heures, même préférée ; un groupe suit toutes ses tables", () => {
    expect(nom(proposerTables(p, [], pour(2, "20:00"), r))).toBe("50");
    expect(nom(proposerTables(p, [], pour(2, "21:00"), r))).toBe("60");
    expect(proposerTables(p, [], pour(2, "21:00"), r, { preferees: ["50", "7"] })).toMatchObject({ tables: ["7"], preferee: true });
    expect(nom(proposerTables(p, [], pour(4, "20:00"), r))).toBe("50 + 60");
    expect(proposerTables(p, [], pour(4, "21:00"), r)).toBeNull();
    expect(nom(proposerTables(p, [], pour(4, "21:00"), r, { horsHeures: true }))).toBe("50 + 60");
  });
  it("touchée sur le plan : gardée, avec l'avertissement ; un groupe fermé ne s'ajoute pas tout seul", () => {
    expect(attribuerTables(p, [], pour(2, "21:00"), r, { depart: "50" })).toMatchObject({ tables: ["50"], touchee: true });
    expect(phrasesHorsHeures("50", p, pour(2, "21:00"), r)).toEqual(["La table 50 n'est ouverte que pour les arrivées de 19:45 à 20:30."]);
    expect(attribuerTables(p, [], pour(4, "21:00"), r, { depart: "60" })).toBeNull();
  });
  it("rien d'ouvert : la raison est citée ; simplement complet : elle ne l'est pas", () => {
    expect(motifSansTable(p, [resa("60"), resa("7")], pour(2, "21:00"), r)).toEqual({ constat: "Aucune table libre et ouverte pour 2 à 21:00", raison: "La table 50 n'est ouverte que pour les arrivées de 19:45 à 20:30." });
    expect(motifSansTable(p, [resa("50"), resa("60"), resa("7")], pour(2, "20:00"), r).raison).toBeNull();
  });
  it("à la revérification du serveur, une table attribuée puis fermée est remplacée", () => {
    expect(confirmerAttribution(p, [], pour(2, "20:00"), r, "50").label).toBe("50");
    expect(confirmerAttribution(p, [], pour(2, "21:00"), r, "50").label).toBe("60");
  });
  it("table renommée : sa règle suit ; un autre jour, un autre numéro, rien ne se ferme", () => {
    const renomme = plan([t("50", 2, { nom: "500" }), t("50", 2, { id: "neuve" })], []);
    expect(nom(proposerTables(renomme, [], pour(2, "21:00"), r))).toBe("50");
    expect(phrasesHorsHeures("500", renomme, pour(2, "21:00"), r)[0]).toContain("La table 500 n'est ouverte que");
  });
  const enLigne = (heuresTables: RegleHeures[]) => lireReglages({ horaires: { midi: { debut: "12:00", fin: "13:30" }, soir: { debut: "19:00", fin: "21:30" } }, ouverture: Array.from({ length: 7 }, () => ({ midi: true, soir: true })), pas: 15, heuresTables, enLigne: { avanceMaxJours: 14 } });
  const ctx = (heuresTables: RegleHeures[], liste: Reservation[] = []) => ({ reglages: enLigne(heuresTables), plan: PLAN_BELLO_MIO, liste, maintenant: { jour: "2099-06-05", heure: "10:00" } });
  it("en ligne : un créneau sans table ouverte n'est pas proposé", () => {
    const zones = ["salle", "pergolas", "jardin"].map((z) => regle({ zone: z as ZoneResa }));
    expect(repondre({ jour: JOUR, heure: "21:00", couverts: 2 }, ctx([]))).toMatchObject({ ok: true });
    expect(repondre({ jour: JOUR, heure: "21:00", couverts: 2 }, ctx(zones))).toMatchObject({ ok: false, refus: "complet" });
    expect(repondre({ jour: JOUR, heure: "20:00", couverts: 2 }, ctx(zones))).toMatchObject({ ok: true });
    expect(JSON.stringify(creneauxLibres(JOUR, 2, ctx(zones)))).not.toEqual(JSON.stringify(creneauxLibres(JOUR, 2, ctx([]))));
  });
  it("une réservation sans table se situe sur une table ouverte, et à défaut quelque part quand même", () => {
    const sans = resa(null, { heure: "21:00", zone: "salle" });
    const place = (l: RegleHeures[]) => avecPlacees(ctx(l, [sans]))[0].table_label;
    const seule = place([]);
    expect(seule).toBeTruthy();
    expect(place([regle({ tables: [id(seule!)] })])).not.toBe(seule);
    expect(place(["salle", "pergolas", "jardin"].map((z) => regle({ zone: z as ZoneResa })))).toBeTruthy();
  });
});

describe("les cadres des réglages", () => {
  const ctx = { reglages: avec([regle({ zone: "pergolas" })]), capacites: { salle: 40, pergolas: 20, jardin: null } };
  const base = brouillonsDe(ctx);
  it("chacun n'envoie que ses champs, dans « Plans de salle »", () => {
    expect(corpsCadre("ordre-zones", { ordreZones: ["pergolas", "salle", "jardin"] }, ctx).reglages).toEqual({ ordreZones: ["pergolas", "salle", "jardin"] });
    expect(corpsCadre("deuxieme-service", { regrouper: false }, ctx).reglages).toEqual({ regrouperServices: false });
    expect(corpsCadre("heures-tables", base["heures-tables"], ctx).reglages).toEqual({ heuresTables: ctx.reglages.heuresTables });
    expect(sujetsDesCadres(["ordre-zones", "deuxieme-service", "heures-tables"])).toEqual(["plans"]);
    expect(controlerCadre("heures-tables", { regles: [regleVide()] }, ctx)).toContain("Règle 1");
    expect(cadresChanges(R, ctx.reglages, ctx.capacites, ctx.capacites)).toEqual(["heures-tables"]);
    expect(cadresChanges(R, { ...R, ordreZones: ["pergolas", "salle", "jardin"], regrouperServices: false }, ctx.capacites, ctx.capacites)).toEqual(["ordre-zones", "deuxieme-service"]);
  });
  it("une règle à moitié remplie est retrouvée après un aller-retour ; une saisie abîmée est laissée", () => {
    const garde = (regles: unknown) => reprendreSaisie(texteSaisie({ brouillons: { "heures-tables": { regles } }, vus: { "heures-tables": null } } as never), base).brouillons["heures-tables"];
    expect(garde([regleVide()])).toEqual({ regles: [regleVide()] });
    expect(garde([{ zone: null, tables: "50" }])).toBeUndefined();
  });
});
