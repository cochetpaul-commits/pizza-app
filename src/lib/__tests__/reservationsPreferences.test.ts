import { describe, expect, it } from "vitest";
import { reglagesDefaut, type ReglagesResa, type Reservation } from "@/lib/reservations";
import { PLAN_BELLO_MIO, proposerTables, type PlanSalle } from "@/lib/reservationsPlan";
import { ecritureFicheClient, validerFicheClient, type FicheClientEnBase } from "@/lib/reservationsEchanges";
import {
  NOTE_PLAT_MAX, PLATS_HABITUELS_MAX, TABLES_PREFEREES_MAX, chercherPlats, composerPlats, estPlatDeCarte, formePlatsHabituels, formeTablesPreferees, lirePlatsHabituels, lireTablesPreferees,
  marquerPlats, tablesHorsPlan, validerTablesPreferees, type PlatCarte, type PlatHabituel,
} from "@/lib/reservationsPreferences";

/** Les préférences d'un client (26/12/2026) : tables préférées et plats habituels. Carte et clients inventés. */
const CARTE: PlatCarte[] = [
  { id: "p-burrata", nom: "Burrata des Pouilles", type: "ANTIPASTI" },
  { id: "p-vitello", nom: "Vitello tonnato", type: "ANTIPASTI" },
  { id: "p-chianti", nom: "Chianti classico verre", type: "VINI" },
  { id: "p-margherita", nom: "Margherita", type: "PIZZE" },
  { id: "p-creme", nom: "Crème brûlée", type: "DOLCI" },
];

describe("tables préférées", () => {
  it("lit ce que la base porte : des noms, sans répétition, six au plus", () => {
    expect(lireTablesPreferees([" 50 ", "60", "50", 3, null, ""])).toEqual(["50", "60"]);
    expect(lireTablesPreferees(["1", "2", "3", "4", "6", "7", "8"])).toHaveLength(TABLES_PREFEREES_MAX);
    expect(lireTablesPreferees(null)).toEqual([]);
    expect(lireTablesPreferees("50")).toEqual([]);
  });
  it("contrôle la forme sans rien couper en silence", () => {
    expect(formeTablesPreferees([" 50 ", "60"])).toEqual({ tables: ["50", "60"] });
    expect(formeTablesPreferees([])).toEqual({ tables: [] });
    for (const brut of ["50", [50], ["50", ""], ["50", "50"], ["1", "2", "3", "4", "6", "7", "8"], null]) expect(formeTablesPreferees(brut)).toHaveProperty("erreur");
  });
  it("vérifie chaque table contre le plan de l'établissement et garde l'ordre choisi", () => {
    expect(validerTablesPreferees(["60", "180", "50"], PLAN_BELLO_MIO)).toEqual({ tables: ["60", "180", "50"] });
    expect(validerTablesPreferees(["60", "999"], PLAN_BELLO_MIO)).toEqual({ erreur: "La table 999 n'est pas (ou plus) dans le plan de salle : retirez-la des tables préférées." });
    expect(validerTablesPreferees([], PLAN_BELLO_MIO)).toEqual({ tables: [] });
  });
  it("rend le nom tel que le plan l'écrit", () => {
    const plan: Pick<PlanSalle, "salles"> = { salles: [{ ...PLAN_BELLO_MIO.salles[0], tables: [{ ...PLAN_BELLO_MIO.salles[0].tables[0], nom: "Ronde" }] }] };
    expect(validerTablesPreferees(["ronde"], plan)).toEqual({ tables: ["Ronde"] });
  });
  it("signale celles qui ne sont plus dans le plan", () => {
    expect(tablesHorsPlan(["60", "999", "50"], PLAN_BELLO_MIO)).toEqual(["999"]);
  });
});

describe("proposerTables avec les tables préférées du client", () => {
  const JOUR = "2027-03-10";
  const r: ReglagesResa = reglagesDefaut();
  const pour = { jour: JOUR, service: "soir" as const, heure: "20:00", couverts: 2 };
  const resa = (p: Partial<Reservation>): Reservation => ({
    id: "x", jour: JOUR, heure: "20:00", service: "soir", couverts: 2, nom: "Essai", prenom: null, civilite: null, pris_par: null, telephone: null, email: null,
    zone: null, table_label: null, statut: "confirmee", origine: "telephone", notes: null, client_id: null, ...p,
  });
  const habituelle = proposerTables(PLAN_BELLO_MIO, [], pour, r)!;

  it("propose d'abord la première table préférée libre, et le dit", () => {
    expect(habituelle.preferee).toBeUndefined();
    expect(proposerTables(PLAN_BELLO_MIO, [], pour, r, { preferees: ["60", "50"] })).toEqual({ tables: ["60"], zone: "salle", preferee: true });
  });
  it("passe à la suivante quand la première est prise, dans l'ordre du client", () => {
    const liste = [resa({ id: "a", table_label: "60" })];
    expect(proposerTables(PLAN_BELLO_MIO, liste, pour, r, { preferees: ["60", "50", "40"] })).toEqual({ tables: ["50"], zone: "salle", preferee: true });
    // La réservation que l'on modifie ne se gêne pas elle-même
    expect(proposerTables(PLAN_BELLO_MIO, liste, pour, r, { preferees: ["60"], sauf: "a" })).toMatchObject({ tables: ["60"], preferee: true });
  });
  it("revient à la règle habituelle quand aucune ne convient : prise, trop petite, bloquée, inconnue", () => {
    const liste = [resa({ id: "a", table_label: "60" })];
    expect(proposerTables(PLAN_BELLO_MIO, liste, pour, r, { preferees: ["60"] })).toEqual(proposerTables(PLAN_BELLO_MIO, liste, pour, r));
    // La 50 a deux places : trop petite pour quatre
    const quatre = { ...pour, couverts: 4 };
    expect(proposerTables(PLAN_BELLO_MIO, [], quatre, r, { preferees: ["50"] })).toEqual(proposerTables(PLAN_BELLO_MIO, [], quatre, r));
    expect(proposerTables(PLAN_BELLO_MIO, [], quatre, r, { preferees: ["50", "60"] })).toMatchObject({ tables: ["60"], preferee: true });
    const bloque: PlanSalle = { ...PLAN_BELLO_MIO, salles: PLAN_BELLO_MIO.salles.map((s) => ({ ...s, tables: s.tables.map((t) => (t.nom === "60" ? { ...t, bloquee: true } : t)) })) };
    expect(proposerTables(bloque, [], pour, r, { preferees: ["60"] })?.preferee).toBeUndefined();
    expect(proposerTables(PLAN_BELLO_MIO, [], pour, r, { preferees: ["999"] })).toEqual(habituelle);
    expect(proposerTables(PLAN_BELLO_MIO, [], pour, r, { preferees: [] })).toEqual(habituelle);
    expect(proposerTables(PLAN_BELLO_MIO, [], pour, r, { preferees: null })).toEqual(habituelle);
  });
  it("ne sort pas de la zone demandée, ni vers une zone fermée sur ce service", () => {
    // La 180 est sous les pergolas : en salle demandée, elle n'est pas proposée
    expect(proposerTables(PLAN_BELLO_MIO, [], pour, r, { preferees: ["180"], zone: "salle" })?.preferee).toBeUndefined();
    expect(proposerTables(PLAN_BELLO_MIO, [], pour, r, { preferees: ["180"], zone: "pergolas" })).toEqual({ tables: ["180"], zone: "pergolas", preferee: true });
    const pergolasFermees: ReglagesResa = { ...r, enLigne: { ...r.enLigne, zones: { ...r.enLigne.zones, soir: { ...r.enLigne.zones.soir, pergolas: "fermee" } } } };
    expect(proposerTables(PLAN_BELLO_MIO, [], pour, pergolasFermees, { preferees: ["180"] })?.preferee).toBeUndefined();
  });
  it("ne propose une table préférée du jardin que si le jardin est ouvert", () => {
    const ouvert: ReglagesResa = { ...r, jardin: { ...r.jardin, position: "ouvert" } }, ferme: ReglagesResa = { ...r, jardin: { ...r.jardin, position: "ferme" } };
    expect(proposerTables(PLAN_BELLO_MIO, [], pour, ouvert, { preferees: ["201"] })).toEqual({ tables: ["201"], zone: "jardin", preferee: true });
    expect(proposerTables(PLAN_BELLO_MIO, [], pour, ferme, { preferees: ["201"] })?.preferee).toBeUndefined();
  });
  it("respecte le filtre de l'appelant", () => {
    const filtre = { table: (t: { nom: string }) => t.nom !== "60" };
    expect(proposerTables(PLAN_BELLO_MIO, [], pour, r, { preferees: ["60"], filtre })?.preferee).toBeUndefined();
  });
});

describe("plats habituels", () => {
  it("contrôle la forme : identifiants sans répétition, douze au plus, note courte", () => {
    expect(formePlatsHabituels([{ id: "p-burrata", note: "  sans   basilic " }, { id: "p-chianti", note: "" }, { id: "p-creme", note: null, nom: "ignoré" }])).toEqual({ plats: [{ id: "p-burrata", note: "sans basilic" }, { id: "p-chianti" }, { id: "p-creme" }] });
    expect(formePlatsHabituels([])).toEqual({ plats: [] });
    for (const brut of ["x", [null], [{ id: 3 }], [{ id: "a b" }], [{ id: "a" }, { id: "a" }], [{ id: "a", note: 3 }], [{ id: "a", note: "x".repeat(NOTE_PLAT_MAX + 1) }]]) expect(formePlatsHabituels(brut)).toHaveProperty("erreur");
    expect(formePlatsHabituels(Array.from({ length: PLATS_HABITUELS_MAX }, (_, i) => ({ id: `p${i}` })))).toHaveProperty("plats");
    expect(formePlatsHabituels(Array.from({ length: PLATS_HABITUELS_MAX + 1 }, (_, i) => ({ id: `p${i}` })))).toHaveProperty("erreur");
  });
  it("prend le nom et le type dans la carte, jamais dans ce que l'écran envoie", () => {
    expect(composerPlats([{ id: "p-burrata", note: "sans basilic" }, { id: "p-chianti" }], [], CARTE)).toEqual({ plats: [
      { id: "p-burrata", nom: "Burrata des Pouilles", type: "ANTIPASTI", note: "sans basilic" }, { id: "p-chianti", nom: "Chianti classico verre", type: "VINI" },
    ] });
  });
  it("garde l'instantané d'un plat déjà sur la fiche, même s'il a quitté la carte, et refuse un plat inconnu", () => {
    const ancien: PlatHabituel = { id: "p-osso", nom: "Osso buco", type: "CUCINA", note: "bien cuit" };
    expect(composerPlats([{ id: "p-osso" }, { id: "p-creme" }], [ancien], CARTE)).toEqual({ plats: [{ id: "p-osso", nom: "Osso buco", type: "CUCINA" }, { id: "p-creme", nom: "Crème brûlée", type: "DOLCI" }] });
    // Un plat renommé à la carte garde sur la fiche le nom du jour où il a été choisi
    expect(composerPlats([{ id: "p-burrata" }], [{ id: "p-burrata", nom: "Burrata", type: "ANTIPASTI" }], CARTE)).toEqual({ plats: [{ id: "p-burrata", nom: "Burrata", type: "ANTIPASTI" }] });
    expect(composerPlats([{ id: "p-inconnu" }], [], CARTE)).toHaveProperty("erreur");
  });
  it("marque « plus à la carte » ce qui n'y est plus, par l'identifiant puis par le nom", () => {
    const plats: PlatHabituel[] = [
      { id: "p-burrata", nom: "Burrata des Pouilles", type: "ANTIPASTI" },
      { id: "p-osso", nom: "Osso buco", type: "CUCINA" },
      // La caisse a changé l'identifiant, pas le plat
      { id: "ancien-id", nom: "CREME BRULEE", type: "DOLCI" },
    ];
    expect(marquerPlats(plats, CARTE).map((p) => p.plusALaCarte)).toEqual([false, true, false]);
    expect(marquerPlats(plats, []).every((p) => p.plusALaCarte)).toBe(true);
  });
  it("lit ce que la base porte en écartant l'illisible, dans une forme stable", () => {
    expect(lirePlatsHabituels([{ type: "VINI", note: "", nom: " Chianti ", id: "p-chianti" }, { id: "p-chianti", nom: "Doublon" }, { id: "x", nom: "" }, null, "x", { id: "p-creme", nom: "Crème brûlée", note: "deux cuillères" }]))
      .toEqual([{ id: "p-chianti", nom: "Chianti", type: "VINI" }, { id: "p-creme", nom: "Crème brûlée", type: "", note: "deux cuillères" }]);
    expect(lirePlatsHabituels(null)).toEqual([]);
  });
});

describe("recherche dans la carte", () => {
  it("cherche sans casse ni accents, dans le nom et le type, et ne rend que l'identifiant, le nom et le type", () => {
    expect(chercherPlats(CARTE, "creme").map((p) => p.id)).toEqual(["p-creme"]);
    expect(chercherPlats(CARTE, "ANTIPASTI").map((p) => p.nom)).toEqual(["Burrata des Pouilles", "Vitello tonnato"]);
    expect(chercherPlats(CARTE, "verre chianti").map((p) => p.id)).toEqual(["p-chianti"]);
    for (const p of chercherPlats(CARTE, "an")) expect(Object.keys(p).sort()).toEqual(["id", "nom", "type"]);
  });
  it("met d'abord les noms qui commencent par ce qui est tapé", () => {
    const carte: PlatCarte[] = [{ id: "1", nom: "Pizza Margherita", type: "PIZZE" }, { id: "2", nom: "Margherita", type: "PIZZE" }];
    expect(chercherPlats(carte, "marg").map((p) => p.id)).toEqual(["2", "1"]);
  });
  it("ne cherche rien sous deux lettres, et ne rend jamais plus de vingt résultats", () => {
    expect(chercherPlats(CARTE, "a")).toEqual([]);
    expect(chercherPlats(CARTE, "  ")).toEqual([]);
    expect(chercherPlats(CARTE, null)).toEqual([]);
    const grande = Array.from({ length: 60 }, (_, i) => ({ id: `v${i}`, nom: `Vin ${String(i).padStart(2, "0")}`, type: "VINI" }));
    expect(chercherPlats(grande, "vin")).toHaveLength(20);
    expect(chercherPlats(grande, "vin", 500)).toHaveLength(20);
    expect(chercherPlats(grande, "vin", 5)).toHaveLength(5);
  });
  it("écarte les messages de cuisine de la caisse", () => {
    expect(estPlatDeCarte({ nom: "Sans oignon", type: "MESSAGES" })).toBe(false);
    expect(estPlatDeCarte({ nom: "Margherita", type: "PIZZE" })).toBe(true);
    expect(estPlatDeCarte({ nom: " ", type: "PIZZE" })).toBe(false);
  });
});

describe("fiche client : contrôle et écriture des préférences", () => {
  const equipier = { manager: false };
  it("un équipier peut envoyer des tables préférées et des plats habituels ; la forme est contrôlée", () => {
    expect(validerFicheClient({ tables_preferees: [" 60 ", "50"], plats_habituels: [{ id: "p-burrata", note: " tiède " }] }, equipier)).toEqual({ valeurs: { tables_preferees: ["60", "50"], plats_habituels: [{ id: "p-burrata", note: "tiède" }] } });
    expect(validerFicheClient({ tables_preferees: ["60", "60"] }, equipier)).toHaveProperty("erreur");
    expect(validerFicheClient({ plats_habituels: [{ nom: "Burrata" }] }, equipier)).toHaveProperty("erreur");
  });
  const LE = "2026-12-26T10:00:00.000Z";
  const enBase = (plus: Partial<FicheClientEnBase> = {}): FicheClientEnBase => ({ nom: "Essai", email: null, notes: null, source: "zenchef", tables_preferees: ["60"], plats_habituels: [{ note: "tiède", type: "ANTIPASTI", nom: "Burrata des Pouilles", id: "p-burrata" }], ...plus });
  it("n'écrit que les préférences résolues par la route, et seulement si elles changent", () => {
    // Ce que la saisie brute porte n'est jamais écrit tel quel
    expect(ecritureFicheClient(enBase(), { tables_preferees: ["50"], plats_habituels: [{ id: "p-chianti" }] }, LE)).toEqual({ maj: {} });
    // Mêmes valeurs que la base, quel que soit l'ordre des champs rendu par la base : rien à écrire
    expect(ecritureFicheClient(enBase(), {}, LE, { tables_preferees: ["60"], plats_habituels: [{ id: "p-burrata", nom: "Burrata des Pouilles", type: "ANTIPASTI", note: "tiède" }] })).toEqual({ maj: {} });
    expect(ecritureFicheClient(enBase(), {}, LE, { tables_preferees: ["50", "60"] })).toEqual({ maj: { tables_preferees: ["50", "60"], source: null, updated_at: LE } });
    expect(ecritureFicheClient(enBase(), {}, LE, { plats_habituels: [] })).toEqual({ maj: { plats_habituels: [], source: null, updated_at: LE } });
  });
  it("lit une fiche sans les colonnes (migration non appliquée) comme une fiche sans préférence", () => {
    expect(ecritureFicheClient(enBase({ tables_preferees: undefined, plats_habituels: undefined }), {}, LE, { tables_preferees: [], plats_habituels: [] })).toEqual({ maj: {} });
  });
});
