import { describe, expect, it } from "vitest";
import { PLAN_BELLO_MIO, aMontrer, bornerGroupe, compterTables, dansSalle, ecrireTables, lirePlan, nomPropre, nomsPerdus, occupationTables, placesDes, plageDe, planAvec, proposerTables, relibeller, reperesDe, reprendreReleve, suivreTables, tablesPrises, renommages, rezoner, sansTable, zonesChangees, tablesDe, tablesInconnues, tablesRetirees, tailleHabituelle, toutesTables, verifierGroupes, type PlanSalle, type TablePlan } from "@/lib/reservationsPlan";
import { champManquant, estPassage, nomComplet } from "@/lib/reservations";
import { ETAPE_SUIVANTE, STATUTS, compte, creneauEnCours, type StatutResa } from "@/lib/reservations";
import { DUREES_DEFAUT, dureeTexte, enRetard, finPrevue, reglesCreneau, trancheDe } from "@/lib/reservations";
import { estJour, occupation, reglesDu, repartirPlaces, zoneComptee } from "@/lib/reservations";
import { afficherTelephone, couvertsParCreneau, creneaux, fermetureDu, jourFerme, lireReglages, ouverture, reglagesDefaut, decalerJour, lireHeure, normaliserTelephone, semaineDe, serviceDe, totalService, trier, validerSaisie, type Reservation } from "@/lib/reservations";

const resa = (p: Partial<Reservation>): Reservation => ({
  id: "x", jour: "2026-12-23", heure: "12:30", service: "midi", couverts: 2, nom: "Martin", prenom: null, civilite: null, pris_par: null, telephone: null, email: null,
  zone: null, table_label: null, statut: "confirmee", origine: "telephone", notes: null, client_id: null, ...p,
});

describe("cahier de réservations", () => {
  it("un même numéro, quelle que soit la façon de l'écrire", () => {
    for (const brut of ["06 12 34 56 78", "0612345678", "+33 6 12 34 56 78", "0033612345678", "+33 (0)6 12 34 56 78", "06.12.34.56.78", "612345678"]) {
      expect(normaliserTelephone(brut)).toBe("+33612345678");
    }
    expect(normaliserTelephone("+44 20 7946 0958")).toBe("+442079460958");
    expect(normaliserTelephone("12 34")).toBeNull();
    expect(normaliserTelephone("")).toBeNull();
    expect(afficherTelephone("+33612345678")).toBe("06 12 34 56 78");
    expect(afficherTelephone("+442079460958")).toBe("+442079460958");
  });

  it("lit les heures comme on les tape", () => {
    expect(lireHeure("19:30:00")).toBe("19:30");
    expect(lireHeure("19h30")).toBe("19:30");
    expect(lireHeure("19h")).toBe("19:00");
    expect(lireHeure("1930")).toBe("19:30");
    expect(lireHeure("9")).toBe("09:00");
    expect(lireHeure("25:00")).toBeNull();
    expect(lireHeure("midi")).toBeNull();
    expect(serviceDe("13:45")).toBe("midi");
    expect(serviceDe("19:00")).toBe("soir");
  });

  it("un créneau par quart d'heure, bornes comprises", () => {
    expect(creneaux("midi")).toEqual(["12:00", "12:15", "12:30", "12:45", "13:00", "13:15", "13:30", "13:45", "14:00"]);
    expect(creneaux("soir")[0]).toBe("19:00");
    expect(creneaux("soir").at(-1)).toBe("22:00");
  });

  it("les annulées et les pas venues ne prennent pas de place", () => {
    const liste = [
      resa({ couverts: 4 }), resa({ couverts: 2, statut: "arrivee", zone: "jardin" }), resa({ couverts: 6, statut: "annulee" }),
      resa({ couverts: 3, statut: "no_show" }), resa({ couverts: 5, zone: "pergolas" }), resa({ couverts: 8, service: "soir", heure: "20:00" }),
    ];
    expect(totalService(liste, "midi")).toEqual({ reservations: 3, couverts: 11, attendus: 9, arrives: 2, salle: 4, pergolas: 5, jardin: 2 });
    expect(totalService(liste, "soir").couverts).toBe(8);
  });

  it("trie par heure puis par nom", () => {
    const t = trier([resa({ heure: "13:00", nom: "A" }), resa({ heure: "12:00", nom: "Zoé" }), resa({ heure: "12:00", nom: "Éric" })]);
    expect(t.map((r) => r.nom)).toEqual(["Éric", "Zoé", "A"]);
  });

  it("refuse les dates qui n'existent pas", () => {
    expect(estJour("2026-12-23")).toBe(true);
    expect(estJour("2028-02-29")).toBe(true);
    expect(estJour("2026-02-31")).toBe(false);
    expect(estJour("2026-04-31")).toBe(false);
    expect(estJour("2026-13-01")).toBe(false);
    expect(estJour("23/12/2026")).toBe(false);
    expect(validerSaisie({ jour: "2026-02-30", heure: "20:00", couverts: 2, nom: "D" }, true)).toEqual({ erreur: "La date n'est pas valide." });
  });

  it("les pergolas se comptent à part seulement quand elles ont leurs places", () => {
    const liste = [resa({ couverts: 4 }), resa({ couverts: 5, zone: "pergolas" }), resa({ couverts: 2, zone: "jardin" })];
    const t = totalService(liste, "midi");
    const ensemble = repartirPlaces(67, 50, null), apart = repartirPlaces(67, 50, 20);
    expect(ensemble).toEqual({ salle: 67, pergolas: null, jardin: 50 });
    expect(apart).toEqual({ salle: 47, pergolas: 20, jardin: 50 });
    expect(repartirPlaces(67, 50, 80)).toEqual(ensemble);
    expect(occupation(t, ensemble)).toEqual([{ zone: "salle", pris: 9, places: 67 }, { zone: "jardin", pris: 2, places: 50 }]);
    expect(occupation(t, apart)).toEqual([{ zone: "salle", pris: 4, places: 47 }, { zone: "pergolas", pris: 5, places: 20 }, { zone: "jardin", pris: 2, places: 50 }]);
    expect(zoneComptee("pergolas", ensemble)).toBe("salle");
    expect(zoneComptee("pergolas", apart)).toBe("pergolas");
    expect(zoneComptee(null, apart)).toBe("salle");
  });

  it("une exception change un service pour un jour ou une période", () => {
    const r = lireReglages({
      maxParCreneau: 12,
      ouverture: [{ midi: false, soir: false }, {}, {}, {}, {}, {}, {}],
      fermetures: [{ du: "2026-12-25", au: "2026-12-27", motif: "Noël" }],
      exceptions: [
        { du: "2026-12-24", au: "2026-12-24", service: "soir", ferme: false, debut: "19:00", fin: "20:30", maxParCreneau: 30, motif: "Réveillon" },
        { du: "2026-12-28", au: "2027-01-03", service: "midi", ferme: true, motif: "Travaux" },
        { du: "2026-12-31", au: "2026-12-31", service: "midi", ferme: false, debut: "12:00", fin: "17:00" },
        { du: "2027-01-03", au: "2027-01-03", service: "soir", ferme: false },
        { du: "2026-12-26", au: "2026-12-26", service: "soir", ferme: false },
        { du: "2026-12-30", au: "2026-12-29", service: "soir", ferme: true },
        { du: "2026-12-30", au: "2026-12-30", service: "brunch", ferme: true },
      ],
    });
    expect(r.exceptions).toHaveLength(5);
    // Le soir du 24 : autres horaires, autre limite
    expect(reglesDu("2026-12-24", "soir", r)).toMatchObject({ ouvert: true, debut: "19:00", fin: "20:30", maxParCreneau: 30 });
    expect(creneaux("soir", r, "2026-12-24")).toEqual(["19:00", "19:15", "19:30", "19:45", "20:00", "20:15", "20:30"]);
    expect(creneaux("soir", r, "2026-12-23")[12]).toBe("22:00");
    expect(reglesDu("2026-12-24", "midi", r)).toMatchObject({ ouvert: true, debut: "12:00", fin: "14:00", maxParCreneau: 12, exception: null });
    // Période fermée le midi, le soir reste ouvert
    expect(ouverture("2026-12-29", "midi", r)).toEqual({ ouvert: false, motif: "fermé le midi ce jour-là (Travaux)" });
    expect(ouverture("2026-12-29", "soir", r)).toEqual({ ouvert: true });
    // Dans la période, l'exception d'un seul jour l'emporte ; ses horaires hors du midi sont écartés
    expect(reglesDu("2026-12-31", "midi", r)).toMatchObject({ ouvert: true, debut: "12:00", fin: "14:00" });
    // Un dimanche habituellement fermé, ouvert le soir par exception
    expect(ouverture("2027-01-03", "soir", r)).toEqual({ ouvert: true });
    expect(jourFerme("2027-01-03", r)).toBe(false);
    // La fermeture de tout le restaurant passe avant une exception
    expect(ouverture("2026-12-26", "soir", r).ouvert).toBe(false);
  });

  it("un créneau peut avoir ses propres limites et ses propres durées", () => {
    const r = lireReglages({
      pas: 5, maxParCreneau: 12, maxParReservation: 10, durees: [135, 150, 150, 180, 180, 180], retardMinutes: 20,
      creneaux: { soir: {
        "20:00": { maxResa: 6, maxCouverts: 6 },
        "20:45": { enLigne: false },
        "21:15": { maxResa: 2, durees: [75, 90, 105, 120, 120, 120] },
        "19:00": {}, "12:00": { maxResa: 4 }, "n'importe": { maxResa: 4 },
      } },
      exceptions: [{ du: "2026-12-24", au: "2026-12-24", service: "soir", ferme: false, maxParCreneau: 30 }],
    });
    expect(r.pas).toBe(5);
    expect(Object.keys(r.creneaux.soir).sort()).toEqual(["20:00", "20:45", "21:15"]);
    expect(reglesCreneau("2026-12-22", "soir", "19:00", r)).toEqual({ enLigne: true, maxResa: 10, maxCouverts: 12, durees: [135, 150, 150, 180, 180, 180] });
    expect(reglesCreneau("2026-12-22", "soir", "20:00", r)).toMatchObject({ maxResa: 6, maxCouverts: 6 });
    expect(reglesCreneau("2026-12-22", "soir", "20:45", r).enLigne).toBe(false);
    expect(reglesCreneau("2026-12-22", "soir", "21:15", r).durees).toEqual([75, 90, 105, 120, 120, 120]);
    // Des durées enregistrées avec les quatre anciennes tranches : les deux nouvelles prennent la la dernière enregistrée
    expect(lireReglages({ durees: [90, 90, 135, 150] }).durees).toEqual([90, 90, 135, 150, 150, 150]);
    expect(lireReglages({ creneaux: { soir: { "19:00": { durees: [null, null, null, 120] } } } }).creneaux.soir["19:00"].durees).toEqual([null, null, null, 120, 120, 120]);
    // L'exception datée remplace la limite du service ; face à celle d'un créneau, la plus stricte vaut
    expect(reglesCreneau("2026-12-24", "soir", "19:00", r).maxCouverts).toBe(30);
    expect(reglesCreneau("2026-12-24", "soir", "20:00", r)).toMatchObject({ maxResa: 6, maxCouverts: 6 });
    // Écart passé à 20 minutes : les réglages des créneaux qui n'existent plus tombent
    expect(Object.keys(lireReglages({ ...r, pas: 20 }).creneaux.soir)).toEqual(["20:00"]);
    // 2 personnes à 19:00 : fin prévue à 21:15
    expect(finPrevue("19:00", reglesCreneau("2026-12-22", "soir", "19:00", r).durees[trancheDe(2)])).toBe("21:15");
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 25].map(trancheDe)).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5]);
    expect(finPrevue("22:30", 180)).toBe("01:30");
    expect(dureeTexte(135)).toBe("2h15");
    // Réglages anciens : durées et retard par défaut
    expect(lireReglages({}).durees).toEqual(DUREES_DEFAUT);
    expect(lireReglages({}).retardMinutes).toBe(15);
    expect(lireReglages({ retardMinutes: null }).retardMinutes).toBeNull();
  });

  it("une réservation attendue passe en retard après le délai réglé", () => {
    const r = lireReglages({ retardMinutes: 15 });
    const a = resa({ jour: "2026-12-23", heure: "12:30" });
    expect(enRetard(a, "2026-12-23", "12:44", r)).toBe(false);
    expect(enRetard(a, "2026-12-23", "12:45", r)).toBe(true);
    expect(enRetard(a, "2026-12-24", "12:45", r)).toBe(false);
    expect(enRetard({ ...a, statut: "arrivee" }, "2026-12-23", "13:30", r)).toBe(false);
    expect(enRetard({ ...a, statut: "en_attente" }, "2026-12-23", "13:30", r)).toBe(true);
    expect(enRetard({ ...a, statut: "liste_attente" }, "2026-12-23", "13:30", r)).toBe(false);
    // Passé minuit, une réservation tardive reste signalée
    expect(enRetard(resa({ jour: "2026-12-23", heure: "23:50" }), "2026-12-24", "00:10", r)).toBe(true);
    expect(enRetard(resa({ jour: "2026-12-22", heure: "12:30" }), "2026-12-23", "12:50", r)).toBe(false);
  });

  it("les onze états : ce qui prend une place, ce qui est venu, l'étape suivante", () => {
    expect(STATUTS).toHaveLength(11);
    expect(STATUTS.filter((statut) => !compte({ statut }))).toEqual(["annulee", "no_show", "liste_attente"]);
    const liste = [resa({ couverts: 2, statut: "en_attente" }), resa({ couverts: 3, statut: "assise" }), resa({ couverts: 4, statut: "terminee" }), resa({ couverts: 5, statut: "liste_attente" })];
    expect(totalService(liste, "midi")).toMatchObject({ reservations: 3, couverts: 9, attendus: 2, arrives: 7 });
    // Chaque étape proposée mène à un état connu, et la chaîne va de la demande à la table libérée
    let s: StatutResa = "en_attente";
    const chemin: StatutResa[] = [s];
    while (ETAPE_SUIVANTE[s]) { s = ETAPE_SUIVANTE[s]!.vers; chemin.push(s); }
    expect(chemin).toEqual(["en_attente", "confirmee", "arrivee", "assise", "addition", "terminee"]);
    expect(validerSaisie({ statut: "assise" }, false)).toEqual({ valeurs: { statut: "assise" } });
    expect(validerSaisie({ statut: "en_attente_interieur" }, false)).toEqual({ erreur: "Le statut n'est pas reconnu." });
  });

  it("un client de passage tombe dans le créneau en cours, quel que soit l'écart", () => {
    const r25 = lireReglages({ pas: 25 });
    expect(creneaux("soir", r25).slice(0, 5)).toEqual(["19:00", "19:25", "19:50", "20:15", "20:40"]);
    expect(creneauEnCours("20:20", "2026-12-23", r25)).toBe("20:15");
    expect(creneauEnCours("20:45", "2026-12-23", r25)).toBe("20:40");
    expect(creneauEnCours("12:07", "2026-12-23", lireReglages({}))).toBe("12:00");
    // Avant l'ouverture ou après le dernier créneau : l'heure réelle
    expect(creneauEnCours("18:40", "2026-12-23", r25)).toBe("18:40");
    expect(creneauEnCours("14:40", "2026-12-23", lireReglages({}))).toBe("14:40");
    expect(enRetard(resa({ jour: "2026-12-23", heure: "12:30" }), "2026-12-23", "13:30", lireReglages({ retardMinutes: null }))).toBe(false);
  });

  it("champs obligatoires : le membre du personnel par défaut, rien pour un client de passage", () => {
    const o = lireReglages({}).obligatoires;
    expect(o).toEqual({ prenom: false, telephone: false, email: false, prisPar: true });
    expect(champManquant({ pris_par: null }, o, false)).toBe("Indiquez qui prend la réservation.");
    expect(champManquant({ pris_par: "Léa" }, o, false)).toBeNull();
    expect(champManquant({ pris_par: null }, o, estPassage("sur_place", "assise"))).toBeNull();
    // Prise au comptoir pour plus tard : ce n'est pas un client de passage
    expect(estPassage("sur_place", "confirmee")).toBe(false);
    expect(estPassage("telephone", "assise")).toBe(false);
    expect(ETAPE_SUIVANTE.liste_attente).toBeNull();
    const tout = lireReglages({ obligatoires: { prenom: true, telephone: true, email: true, prisPar: false, autre: true } }).obligatoires;
    expect(tout).toEqual({ prenom: true, telephone: true, email: true, prisPar: false });
    expect(champManquant({ prenom: "Anna", telephone: null, email: "a@b.fr" }, tout, false)).toBe("Le numéro de téléphone est obligatoire.");
    // Modification partielle : seul ce qui est envoyé est contrôlé
    expect(champManquant({ notes: "x" }, tout, false, true)).toBeNull();
    expect(champManquant({ email: null }, tout, false, true)).toBe("L'adresse e-mail est obligatoire.");
    expect(validerSaisie({ prenom: "  Anna ", civilite: "mme", pris_par: "Léa" }, false)).toEqual({ valeurs: { prenom: "Anna", civilite: "mme", pris_par: "Léa" } });
    expect(validerSaisie({ civilite: "dr" }, false)).toEqual({ erreur: "La civilité n'est pas reconnue." });
    expect(nomComplet({ nom: "Morvan", prenom: "Anna" })).toBe("Anna Morvan");
    expect(nomComplet({ nom: "Morvan", prenom: null })).toBe("Morvan");
  });

  it("plans de salle : les 42 tables relevées, les tables réunies, qui occupe quoi", () => {
    const toutes = toutesTables(PLAN_BELLO_MIO);
    expect(toutes).toHaveLength(42);
    expect(new Set(toutes.map((t) => t.nom)).size).toBe(42);
    expect(new Set(toutes.map((t) => t.id)).size).toBe(42);
    const places = (z: string) => toutes.filter((t) => t.zone === z).reduce((n, t) => n + t.max, 0);
    expect([places("salle"), places("pergolas"), places("jardin")]).toEqual([47, 20, 50]);
    // Le jardin et les tables hors ligne ne sont pas proposés en ligne
    expect(toutes.filter((t) => !t.enLigne && t.zone !== "jardin").map((t) => t.nom).sort()).toEqual(["1", "101", "102", "110", "160", "170"]);
    expect(toutes.some((t) => t.zone === "jardin" && t.enLigne)).toBe(false);
    // Le plan de départ tient dans ses salles et se relit sans rien perdre
    for (const s of PLAN_BELLO_MIO.salles) for (const t of s.tables) {
      expect(t.x - t.l / 200).toBeGreaterThanOrEqual(0); expect(t.x + t.l / 200).toBeLessThanOrEqual(s.largeur);
      expect(t.y - t.p / 200).toBeGreaterThanOrEqual(0); expect(t.y + t.p / 200).toBeLessThanOrEqual(s.profondeur);
    }
    expect(lirePlan(PLAN_BELLO_MIO)).toEqual(PLAN_BELLO_MIO);
    expect(tablesDe("50 + 60")).toEqual(["50", "60"]);
    expect(tablesDe("7")).toEqual(["7"]);
    expect(tablesDe("Bar et Cave")).toEqual(["Bar et Cave"]);
    expect(tablesDe(null)).toEqual([]);
    expect(tablesDe(ecrireTables(["50", "60"]))).toEqual(["50", "60"]);
    const liste = [
      resa({ id: "a", heure: "12:15", table_label: "50 + 60", couverts: 6 }), resa({ id: "b", heure: "13:30", table_label: "50" }),
      resa({ id: "c", heure: "12:30", table_label: "7", statut: "annulee" }), resa({ id: "d", heure: "12:45", table_label: null }),
      resa({ id: "e", heure: "20:00", service: "soir", table_label: "7" }), resa({ id: "f", heure: "13:00", table_label: "3 + 999" }),
    ];
    const o = occupationTables(liste, "2026-12-23", "midi");
    expect(o.get("50")!.map((r) => r.id)).toEqual(["a", "b"]);
    expect(o.get("60")!.map((r) => r.id)).toEqual(["a"]);
    expect(o.has("7")).toBe(false);
    // Sur la table : les clients présents d'abord, sinon la prochaine ; tout le monde reparti, elle est libre
    expect(aMontrer([{ ...liste[0], statut: "terminee" }, liste[1]])!.id).toBe("b");
    expect(aMontrer([liste[0], { ...liste[1], statut: "assise" }])!.id).toBe("b");
    expect(aMontrer([{ ...liste[0], statut: "terminee" }])).toBeNull();
    // Sans table : aucune table, ou une table inconnue du plan
    expect(sansTable(liste, "2026-12-23", "midi", PLAN_BELLO_MIO).map((r) => r.id)).toEqual(["d", "f"]);
    expect(tablesInconnues("50-60", PLAN_BELLO_MIO)).toEqual(["50-60"]);
  });

  it("souhait du jardin : oui seulement si c'est dit", () => {
    const base = { jour: "2026-12-23", heure: "12:30", couverts: 2, nom: "Martin" };
    const lu = (j: unknown) => { const v = validerSaisie({ ...base, jardin_souhaite: j }, true); return "valeurs" in v ? v.valeurs.jardin_souhaite : v; };
    expect([lu(true), lu(false), lu("oui")]).toEqual([true, false, false]);
    const sans = validerSaisie(base, true);
    expect("valeurs" in sans && "jardin_souhaite" in sans.valeurs).toBe(false);
  });

  it("attribution des tables : libre pendant le temps de table, la plus juste, sinon des voisines réunies", () => {
    const r = lireReglages(null, []);
    const pour = (heure: string, couverts: number, service: "midi" | "soir" = "midi") => ({ jour: "2026-12-23", service, heure, couverts });
    // 2 personnes à 12:30 gardent leur table 1 h 45
    expect(plageDe(pour("12:30", 2), r)).toEqual({ debut: 750, fin: 855 });
    const liste = [resa({ id: "a", heure: "12:30", table_label: "2" }), resa({ id: "b", heure: "12:00", table_label: "4", statut: "terminee" }), resa({ id: "c", heure: "20:00", service: "soir", table_label: "6" })];
    // Prise si les temps de table se chevauchent ; libérée si terminée ; le soir ne gêne pas le midi
    expect([...tablesPrises(liste, pour("13:00", 2), r).keys()]).toEqual(["2"]);
    expect(tablesPrises(liste, pour("14:15", 2), r).size).toBe(0);
    expect(tablesPrises(liste, pour("13:00", 2), r, "a").size).toBe(0);
    // Deux personnes : une table de deux, pas la 2 qui est prise, ni une table d'une place
    const p2 = proposerTables(PLAN_BELLO_MIO, liste, pour("13:00", 2), r)!;
    expect(p2.tables).toHaveLength(1);
    const t2 = toutesTables(PLAN_BELLO_MIO).find((t) => t.nom === p2.tables[0])!;
    expect([t2.max, t2.nom !== "2"]).toEqual([2, true]);
    // Quatre personnes : une table de 3 à 4 ; cinq : la 20 (4 à 5)
    expect(toutesTables(PLAN_BELLO_MIO).find((t) => t.nom === proposerTables(PLAN_BELLO_MIO, [], pour("12:30", 4), r)!.tables[0])!.max).toBe(4);
    expect(proposerTables(PLAN_BELLO_MIO, [], pour("12:30", 5), r)).toEqual({ tables: ["20"], zone: "salle" });
    // Sans aucun groupe défini dans le plan, des tables voisines se réunissent d'elles-mêmes
    const SANS_GROUPES: PlanSalle = { ...PLAN_BELLO_MIO, groupes: [], ordre: [] };
    // Huit : aucune table seule en salle, deux tables voisines réunies qui offrent au moins 8 places
    const p8 = proposerTables(SANS_GROUPES, [], pour("12:30", 8), r, { zone: "salle" })!;
    expect(p8.tables).toHaveLength(2);
    expect(placesDes(p8.tables, PLAN_BELLO_MIO)).toBeGreaterThanOrEqual(8);
    // Zone demandée respectée ; jardin fermé jamais proposé sans le demander ; trop grand : rien
    expect(proposerTables(PLAN_BELLO_MIO, [], pour("12:30", 2), r, { zone: "pergolas" })!.zone).toBe("pergolas");
    const ferme = { ...r, jardin: { ...r.jardin, position: "ferme" as const } };
    const tout = toutesTables(PLAN_BELLO_MIO).filter((t) => t.zone !== "jardin").map((t, i) => resa({ id: `p${i}`, heure: "12:30", table_label: t.nom }));
    expect(proposerTables(PLAN_BELLO_MIO, tout, pour("12:30", 2), ferme)).toBeNull();
    expect(proposerTables(PLAN_BELLO_MIO, tout, pour("12:30", 2), r)!.zone).toBe("jardin");
    // Un groupe de 8 quand la salle a déjà réuni deux tables : encore à l'abri, pas au jardin
    const deja = [resa({ id: "g", heure: "12:30", couverts: 8, table_label: ecrireTables(p8.tables) })];
    expect(proposerTables(SANS_GROUPES, deja, pour("12:30", 8), r)!.zone).not.toBe("jardin");
    // Des clients encore assis après leur fin prévue gardent la table ; une fois terminée, elle est libre
    const tard = [resa({ id: "t", heure: "19:00", service: "soir", table_label: "1", statut: "assise" })];
    const a21 = pour("21:00", 2, "soir"), mnt = { jour: "2026-12-23", heure: "21:00" };
    expect(tablesPrises(tard, a21, r).size).toBe(0);
    expect([...tablesPrises(tard, a21, r, null, mnt).keys()]).toEqual(["1"]);
    expect(tablesPrises([{ ...tard[0], statut: "terminee" }], a21, r, null, mnt).size).toBe(0);
    // Douze en salle : trois tables, pas quatre ; vingt-cinq : six tables voisines
    expect(proposerTables(SANS_GROUPES, [], pour("12:30", 12), r, { zone: "salle" })!.tables).toHaveLength(3);
    expect(placesDes(proposerTables(SANS_GROUPES, [], pour("12:30", 25), r, { zone: "salle" })!.tables, PLAN_BELLO_MIO)).toBeGreaterThanOrEqual(25);
    // Deux tables libres à huit mètres l'une de l'autre ne se réunissent pas
    const sauf = (noms: string[]) => toutesTables(PLAN_BELLO_MIO).filter((t) => t.zone === "salle" && !noms.includes(t.nom)).map((t, i) => resa({ id: `s${i}`, heure: "12:30", table_label: t.nom }));
    expect(proposerTables(SANS_GROUPES, sauf(["101", "20"]), pour("12:30", 6), r, { zone: "salle" })).toBeNull();
    expect(tablesDe("20 + 20")).toEqual(["20"]);
    expect(proposerTables(PLAN_BELLO_MIO, [], pour("12:30", 200), r)).toBeNull();
    expect(placesDes(["50", "60"], PLAN_BELLO_MIO)).toBe(6);
    expect(placesDes(["999"], PLAN_BELLO_MIO)).toBeNull();
  });

  it("groupes de tables, ordre d'attribution et tables bloquées", () => {
    const r = lireReglages(null, []);
    const pour = (couverts: number) => ({ jour: "2026-12-23", service: "midi" as const, heure: "12:30", couverts });
    const t = (nom: string, max: number, x: number, plus: Partial<TablePlan> = {}): TablePlan => ({ id: `t${nom}`, nom, min: 1, max, forme: "carre", l: 70, p: 70, x, y: 1, enLigne: true, ...plus });
    // Une salle de quatre tables côte à côte : A et B (2 places), C et D (4 places)
    const plan = (plus: Partial<PlanSalle> = {}, tables = [t("A", 2, 1), t("B", 2, 2), t("C", 4, 3), t("D", 4, 4)]): PlanSalle => ({
      salles: [{ id: "s", nom: "Salle", zone: "salle", largeur: 8, profondeur: 4, decors: [], tables }],
      groupes: [{ id: "cd", nom: "Grande", salle: "s", tables: ["C", "D"], min: 5, max: 8, enLigne: true }], ordre: [], ...plus,
    });
    const prise = (nom: string) => resa({ id: `p${nom}`, heure: "12:30", table_label: nom });
    // Aucune table seule ne suffit pour six : le groupe, avec les noms de ses tables
    expect(proposerTables(plan(), [], pour(6), r)).toEqual({ tables: ["C", "D"], zone: "salle" });
    // Hors de son mini et de son maxi, le groupe ne sert pas
    expect(proposerTables(plan(), [], pour(4), r)!.tables).toEqual(["C"]);
    expect(proposerTables(plan(), [], pour(13), r)).toBeNull();
    // Une de ses tables prise, ou bloquée : le groupe est ignoré
    expect(proposerTables(plan(), [prise("D")], pour(6), r)).toBeNull();
    expect(proposerTables(plan({}, [t("A", 2, 1), t("B", 2, 2), t("C", 4, 3), t("D", 4, 4, { bloquee: true })]), [], pour(6), r)).toBeNull();
    // Pour un nombre de couverts qu'un groupe couvre (5 à 8), plus de réunion par voisinage : B et C sont voisines
    // et offrent 6 places, mais seul le groupe C + D réunit pour six
    expect(proposerTables(plan({ groupes: [] }), [prise("D")], pour(6), r)!.tables).toEqual(["B", "C"]);
    // … sauf pour situer une réservation que l'équipe placera à la main
    expect(proposerTables(plan(), [prise("D")], pour(6), r, { voisines: true })!.tables).toEqual(["B", "C"]);
    // Un nombre de couverts qu'aucun groupe ne couvre se réunit encore par voisinage, groupes ou pas
    expect(proposerTables(plan(), [prise("C"), prise("D")], pour(3), r)!.tables).toEqual(["A", "B"]);
    expect(proposerTables(plan({ groupes: [] }), [prise("C"), prise("D")], pour(3), r)!.tables).toEqual(["A", "B"]);
    expect(proposerTables(plan(), [], pour(9), r)!.tables).toEqual(["B", "C", "D"]);
    // La règle vaut pour tout le plan : une seconde salle sans groupe ne réunit pas non plus pour six
    const deuxSalles = plan();
    deuxSalles.salles.push({ id: "s2", nom: "Fond", zone: "salle", largeur: 8, profondeur: 4, decors: [], tables: [t("E", 4, 1), t("F", 4, 2)] });
    expect(proposerTables(deuxSalles, [prise("D")], pour(6), r)).toBeNull();
    // Le moins de places vides d'abord ; à égalité, l'ordre de priorité ; sans ordre, celui du plan
    expect(proposerTables(plan(), [], pour(2), r)!.tables).toEqual(["A"]);
    expect(proposerTables(plan({ ordre: ["b", "a"] }), [], pour(2), r)!.tables).toEqual(["B"]);
    expect(proposerTables(plan({ ordre: ["d"] }), [], pour(2), r)!.tables).toEqual(["A"]);
    // Un groupe et une table à égalité de places vides : la table seule passe avant, même si le groupe est mieux rangé
    const egal = (ordre: string[]) => plan({ ordre, groupes: [{ id: "ab", nom: "Duo", salle: "s", tables: ["A", "B"], min: 3, max: 4, enLigne: true }] });
    expect(proposerTables(egal([]), [], pour(4), r)!.tables).toEqual(["C"]);
    expect(proposerTables(egal(["g:ab", "c"]), [], pour(4), r)!.tables).toEqual(["C"]);
    expect(proposerTables(egal(["d", "g:ab"]), [], pour(4), r)!.tables).toEqual(["D"]);
    expect(proposerTables(egal(["g:ab"]), [prise("C"), prise("D")], pour(4), r)!.tables).toEqual(["A", "B"]);
    // Entre deux groupes à égalité, l'ordre tranche
    const duos = (ordre: string[]) => plan({ ordre, groupes: [{ id: "ab", nom: "Duo", salle: "s", tables: ["A", "B"], min: 3, max: 4, enLigne: true }, { id: "ba", nom: "Autre", salle: "s", tables: ["B", "A"], min: 3, max: 4, enLigne: true }] });
    expect(proposerTables(duos(["g:ba", "g:ab"]), [prise("C"), prise("D")], pour(4), r)!.tables).toEqual(["B", "A"]);
    // Les places vides d'un groupe sont celles de ses tables, pas son maxi déclaré : une table de 6 à 8 et un groupe de deux
    // tables de 4 réglé de 5 à 6 laissent chacun deux places vides pour six, et la table seule passe
    const serre = plan({ ordre: ["g:bc", "a"], groupes: [{ id: "bc", nom: "BC", salle: "s", tables: ["B", "C"], min: 5, max: 6, enLigne: true }] }, [t("A", 8, 1, { min: 6 }), t("B", 4, 2), t("C", 4, 3)]);
    expect(proposerTables(serre, [], pour(6), r)!.tables).toEqual(["A"]);
    expect(proposerTables(serre, [prise("A")], pour(6), r)!.tables).toEqual(["B", "C"]);
    // Une table bloquée n'est jamais proposée, même seule à convenir et première dans l'ordre
    const bloquee = plan({ ordre: ["a"] }, [t("A", 2, 1, { bloquee: true }), t("B", 2, 2), t("C", 4, 3), t("D", 4, 4)]);
    expect(proposerTables(bloquee, [], pour(2), r)!.tables).toEqual(["B"]);
    expect(proposerTables(bloquee, [prise("B"), prise("C"), prise("D")], pour(2), r)).toBeNull();
    // Le plan de départ : GR6PAX (50 + 60) pour six, 120-130 pour trois à quatre, et sans préférence la salle d'abord ; les pergolas en tête, leur ordre relevé commence par la 180
    expect(proposerTables(PLAN_BELLO_MIO, [], pour(6), r)).toEqual({ tables: ["50", "60"], zone: "salle" });
    expect(proposerTables(PLAN_BELLO_MIO, [], pour(2), r)).toEqual({ tables: ["1"], zone: "salle" });
    expect(proposerTables(PLAN_BELLO_MIO, [], pour(2), { ...r, ordreZones: ["pergolas", "salle", "jardin"] })).toEqual({ tables: ["180"], zone: "pergolas" });
    expect(proposerTables(PLAN_BELLO_MIO, [], pour(3), r, { zone: "pergolas" })!.tables).toEqual(["160"]);
    expect(proposerTables(PLAN_BELLO_MIO, [prise("160"), prise("150")], pour(3), r, { zone: "pergolas" })!.tables).toEqual(["120", "130"]);
    // Aucun groupe du plan de départ ne couvre 5, 7, 8 ou 10 couverts : ces tailles se réunissent encore par voisinage
    for (const n of [7, 8, 10]) expect(placesDes(proposerTables(PLAN_BELLO_MIO, [], pour(n), r)!.tables, PLAN_BELLO_MIO)).toBeGreaterThanOrEqual(n);
    expect(proposerTables(PLAN_BELLO_MIO, [], pour(8), r, { zone: "salle" })!.tables).toHaveLength(2);
    // Cinq couverts, la 20 prise : jardin fermé, deux tables réunies en salle ; jardin ouvert, sa table à la bonne taille passe avant
    const jardin = (position: "ferme" | "ouvert") => ({ ...r, jardin: { ...r.jardin, position } });
    expect(proposerTables(PLAN_BELLO_MIO, [prise("20")], pour(5), jardin("ouvert"))!.zone).toBe("jardin");
    const cinq = proposerTables(PLAN_BELLO_MIO, [prise("20")], pour(5), jardin("ferme"))!;
    expect([cinq.zone, cinq.tables.length]).toEqual(["salle", 2]);
    // Six couverts sont couverts par GR6PAX : la 50 prise, la salle ne réunit rien d'autre pour six
    expect(proposerTables(PLAN_BELLO_MIO, [prise("50")], pour(6), r, { zone: "salle" })).toBeNull();
    // Quatre couverts, les deux tables de 4 des pergolas prises : une table de 4 libre en salle avant le groupe 120-130
    expect(proposerTables(PLAN_BELLO_MIO, [prise("150"), prise("160")], pour(4), r)).toEqual({ tables: ["3"], zone: "salle" });
    for (const g of PLAN_BELLO_MIO.groupes) expect(placesDes(g.tables, PLAN_BELLO_MIO)).toBe(g.max);
    expect(verifierGroupes(PLAN_BELLO_MIO, PLAN_BELLO_MIO)).toBeNull();

    // Un plan enregistré avant les groupes reste valable : ni groupe, ni ordre, aucune table bloquée
    const ancien = lirePlan({ salles: PLAN_BELLO_MIO.salles });
    expect([ancien.groupes, ancien.ordre]).toEqual([[], []]);
    expect(toutesTables(ancien)).toHaveLength(42);
    expect(toutesTables(ancien).some((x) => x.bloquee)).toBe(false);
    expect(proposerTables(ancien, [], pour(8), r, { zone: "salle" })!.tables).toHaveLength(2);
    // Lecture tolérante : ce qui ne tient pas debout est écarté, le reste gardé
    const lu = lirePlan({ ...plan({}, [t("A", 2, 1, { bloquee: true }), t("B", 2, 2), t("C", 4, 3), t("D", 4, 4)]), ordre: ["D", "g:cd", "zz", "d", 7, "g:seul"], groupes: [
      { id: "cd", nom: " Grande ", salle: "s", tables: ["c", "D", "C"], min: 9, max: 2 }, { id: "seul", nom: "Seul", salle: "s", tables: ["A"] },
      { id: "cd", nom: "Doublon", salle: "s", tables: ["A", "B"] }, { id: "x", nom: "Ailleurs", salle: "cave", tables: ["A", "B"] }, { id: "ab", tables: ["A", "B"], salle: "s", enLigne: false },
    ] });
    expect(lu.groupes).toEqual([
      { id: "cd", nom: "Grande", salle: "s", tables: ["C", "D"], min: 9, max: 9, enLigne: true },
      { id: "ab", nom: "A-B", salle: "s", tables: ["A", "B"], min: 1, max: 4, enLigne: false },
    ]);
    expect(lu.ordre).toEqual(["d", "g:cd"]);
    expect(lu.salles[0].tables.map((x) => x.bloquee)).toEqual([true, undefined, undefined, undefined]);
    expect(lirePlan(lu)).toEqual(lu);

    // À l'enregistrement, on refuse plutôt que d'écarter en silence
    const refus = (g: Record<string, unknown>, ordre: unknown[] = []) => verifierGroupes({ groupes: [{ id: "g1", nom: "G", salle: "salle", tables: ["50", "60"], min: 6, max: 6, enLigne: true, ...g }], ordre }, PLAN_BELLO_MIO);
    expect(refus({})).toBeNull();
    expect(refus({}, ["g:g1", "180"])).toBeNull();
    expect(refus({ tables: ["50"] })).toMatch(/au moins deux tables/);
    expect(refus({ tables: ["50", "50"] })).toMatch(/deux fois la table 50/);
    expect(refus({ tables: ["50", "999"] })).toMatch(/pas dans le plan/);
    expect(refus({ tables: ["50", "120"] })).toMatch(/salles différentes/);
    expect(refus({ salle: "cave" })).toMatch(/salle qui n'existe plus/);
    expect(refus({ min: 7 })).toMatch(/mini et maxi/);
    expect(refus({ max: 61 })).toMatch(/mini et maxi/);
    expect(refus({ nom: " " })).toMatch(/pas de nom/);
    expect(refus({}, ["180", "180"])).toMatch(/deux fois/);
    expect(refus({}, ["g:inconnu"])).toMatch(/n'existe pas/);
    expect(verifierGroupes({ groupes: [PLAN_BELLO_MIO.groupes[0], { ...PLAN_BELLO_MIO.groupes[1], nom: "gr6pax" }] }, PLAN_BELLO_MIO)).toMatch(/s'appellent/);
    expect(verifierGroupes({ groupes: [PLAN_BELLO_MIO.groupes[0], PLAN_BELLO_MIO.groupes[0]] }, PLAN_BELLO_MIO)).not.toBeNull();

    // Renommer la 50 en 51 : le groupe GR6PAX suit ; renommer la 180 : sa place dans l'ordre suit
    const renomme = PLAN_BELLO_MIO.salles.map((s) => ({ ...s, tables: s.tables.map((x) => (x.nom === "50" ? { ...x, nom: "51" } : x.nom === "180" ? { ...x, nom: "Vue Mer" } : x)) }));
    const suivi = suivreTables(PLAN_BELLO_MIO, renomme);
    expect(suivi.groupes.map((g) => g.tables)).toEqual([["51", "60"], ["120", "130"]]);
    expect(suivi.ordre.slice(0, 2)).toEqual(["vue mer", "110"]);
    expect(verifierGroupes(suivi, suivi)).toBeNull();
    expect(lirePlan(suivi)).toEqual(suivi);
    // Retirer la 130 : elle quitte l'ordre, et le groupe 120-130, qui n'a plus deux tables, disparaît de l'ordre aussi
    const retire = suivreTables(PLAN_BELLO_MIO, PLAN_BELLO_MIO.salles.map((s) => ({ ...s, tables: s.tables.filter((x) => x.nom !== "130") })));
    expect(retire.groupes.map((g) => g.id)).toEqual(["gr6pax"]);
    expect(retire.ordre).toEqual(["180", "110", "170", "140", "120", "160", "150", "g:gr6pax"]);
    // Échange de noms entre deux tables : chaque repère garde sa table, pas son nom
    const echange = suivreTables(PLAN_BELLO_MIO, PLAN_BELLO_MIO.salles.map((s) => ({ ...s, tables: s.tables.map((x) => (x.nom === "50" ? { ...x, nom: "60" } : x.nom === "60" ? { ...x, nom: "50" } : x)) })));
    expect(echange.groupes[0].tables).toEqual(["60", "50"]);
    // Un groupe de trois qui perd une table reste un groupe de deux ; une salle retirée emporte ses groupes
    const trois = reperesDe({ ...PLAN_BELLO_MIO, groupes: [{ ...PLAN_BELLO_MIO.groupes[0], tables: ["50", "60", "70"] }] });
    expect(planAvec(PLAN_BELLO_MIO.salles.map((s) => ({ ...s, tables: s.tables.filter((x) => x.nom !== "60") })), trois).groupes[0].tables).toEqual(["50", "70"]);
    expect(suivreTables(PLAN_BELLO_MIO, PLAN_BELLO_MIO.salles.filter((s) => s.id !== "pergolas"))).toMatchObject({ groupes: [{ id: "gr6pax" }], ordre: ["g:gr6pax"] });
    // Un groupe qui perd une table est ramené aux places qui lui restent : 3 + 7 + 10 (12 places, de 9 à 12) sans la 10 → 8 places
    const douze = reperesDe({ ...PLAN_BELLO_MIO, groupes: [{ id: "g12", nom: "Douze", salle: "salle", tables: ["3", "7", "10"], min: 9, max: 12, enLigne: true }] });
    const sansLa10 = PLAN_BELLO_MIO.salles.map((s) => ({ ...s, tables: s.tables.filter((x) => x.nom !== "10") }));
    expect(planAvec(sansLa10, douze).groupes[0]).toMatchObject({ tables: ["3", "7"], min: 8, max: 8 });
    // Sans table perdue, un maxi réglé au-dessus des places (on serre) n'est pas touché
    const serres = reperesDe({ ...PLAN_BELLO_MIO, groupes: [{ ...PLAN_BELLO_MIO.groupes[0], max: 7 }] });
    expect(planAvec(PLAN_BELLO_MIO.salles, serres).groupes[0]).toMatchObject({ min: 6, max: 7 });
    expect(bornerGroupe({ min: 3, max: 4 }, 6)).toEqual({ min: 3, max: 4 });
    expect(bornerGroupe({ min: 5, max: 9 }, 4)).toEqual({ min: 4, max: 4 });

    // Un nom de table ne porte pas « : » : « g:x » ne peut pas se confondre avec le groupe x dans l'ordre
    expect(nomPropre("g:x")).toBe("gx");
    const confus = lirePlan({ ...plan({}, [t("g:cd", 2, 1), t("B", 2, 2), t("C", 4, 3), t("D", 4, 4)]), ordre: ["g:cd", "gcd"] });
    expect(toutesTables(confus).map((x) => x.nom)).toEqual(["gcd", "B", "C", "D"]);
    expect(confus.ordre).toEqual(["g:cd", "gcd"]);

    // Reprendre le relevé sur un plan enregistré sans groupes : les tables sont retrouvées par leur nom, salle et identifiants d'aujourd'hui
    const enregistre = lirePlan({ salles: PLAN_BELLO_MIO.salles.map((s) => ({ ...s, id: `x-${s.id}`, tables: s.tables.map((x) => ({ ...x, id: `x-${x.id}` })) })) });
    const repris = reprendreReleve(enregistre.salles, PLAN_BELLO_MIO);
    expect(repris.ecartes).toEqual([]);
    expect(planAvec(enregistre.salles, repris.reperes)).toMatchObject({ groupes: [{ id: "gr6pax", salle: "x-salle", tables: ["50", "60"], min: 6, max: 6 }, { id: "120-130", salle: "x-pergolas", tables: ["120", "130"] }], ordre: PLAN_BELLO_MIO.ordre });
    expect(verifierGroupes(planAvec(enregistre.salles, repris.reperes), enregistre)).toBeNull();
    // Une table du relevé retirée depuis (la 130) : son groupe est laissé de côté et nommé, sa place dans l'ordre aussi ;
    // une table passée dans une autre salle (la 60) : pareil ; des places réduites (la 50 à une place) : le maxi suit
    const change = enregistre.salles.map((s) => ({ ...s, tables: s.tables.filter((x) => x.nom !== "130") }));
    const sans130 = reprendreReleve(change, PLAN_BELLO_MIO);
    expect([sans130.ecartes, sans130.reperes.groupes.map((g) => g.id)]).toEqual([["120-130"], ["gr6pax"]]);
    expect(planAvec(change, sans130.reperes).ordre).toEqual(["180", "110", "170", "140", "120", "160", "150", "g:gr6pax"]);
    const la60 = enregistre.salles[0].tables.find((x) => x.nom === "60")!;
    const deplacee = enregistre.salles.map((s, i) => (i === 0 ? { ...s, tables: s.tables.filter((x) => x !== la60) } : i === 1 ? { ...s, tables: [...s.tables, la60] } : s));
    expect(reprendreReleve(deplacee, PLAN_BELLO_MIO).ecartes).toEqual(["GR6PAX"]);
    const reduite = enregistre.salles.map((s) => ({ ...s, tables: s.tables.map((x) => (x.nom === "50" ? { ...x, max: 1 } : x)) }));
    expect(reprendreReleve(reduite, PLAN_BELLO_MIO).reperes.groupes[0]).toMatchObject({ id: "gr6pax", min: 5, max: 5 });
  });

  it("plans de salle : lecture bornée, tables gardées dans la salle, renommage suivi", () => {
    const p = lirePlan({ salles: [
      { id: "s", nom: "Salle", zone: "salle", largeur: 500, profondeur: 1, tables: [
        { id: "t1", nom: "A", min: 2, max: 1, forme: "rond", l: 100, p: 40, x: 999, y: -5 }, { id: "t1", nom: "a" }, { id: "t3", nom: "B+C", forme: "rectangle", l: 10, p: 9000, x: 1, y: 1 }] },
      { nom: "Cave", zone: "cave", tables: [{ nom: "Z" }] },
    ] });
    expect(p.salles).toHaveLength(1);
    expect(p.salles[0]).toMatchObject({ largeur: 60, profondeur: 2 });
    // Ronde : une seule dimension ; ramenée dans la salle ; nom en double écarté ; séparateur retiré du nom
    expect(p.salles[0].tables).toEqual([
      { id: "t1", nom: "A", min: 2, max: 2, forme: "rond", l: 100, p: 100, x: 59.5, y: 0.5, enLigne: true },
      { id: "t3", nom: "BC", min: 1, max: 1, forme: "rectangle", l: 30, p: 600, x: 1, y: 1, enLigne: true },
    ]);
    expect(compterTables({ salles: [{ tables: [1, 2] }, { tables: [3] }] })).toBe(3);
    // Renommer 50 en 51 et retirer la 7 : les libellés suivent, la table retirée est signalée
    const apres = { salles: PLAN_BELLO_MIO.salles.map((s) => ({ ...s, tables: s.tables.filter((t) => t.nom !== "7").map((t) => (t.nom === "50" ? { ...t, nom: "51" } : t)) })) };
    const changes = renommages(PLAN_BELLO_MIO, apres);
    expect([...changes]).toEqual([["50", "51"]]);
    expect(tablesRetirees(PLAN_BELLO_MIO, apres)).toEqual(["7"]);
    expect(relibeller("50 + 60", changes)).toBe("51 + 60");
    expect(relibeller("60", changes)).toBeNull();
    // Donner le nom d'une table retirée à une table existante : ses réservations seraient confondues, le nom reste perdu
    const [t50, t60] = ["50", "60"].map((n) => toutesTables(PLAN_BELLO_MIO).find((t) => t.nom === n)!);
    const repris = { salles: PLAN_BELLO_MIO.salles.map((s) => ({ ...s, tables: s.tables.filter((t) => t.id !== t50.id).map((t) => (t.id === t60.id ? { ...t, nom: "50" } : t)) })) };
    expect(nomsPerdus(PLAN_BELLO_MIO, repris)).toEqual(["50"]);
    // Le même nom donné à une table nouvelle : rien n'est perdu
    const neuve = { salles: repris.salles.map((s, i) => (i === 0 ? { ...s, tables: [...s.tables.map((t) => (t.id === t60.id ? t60 : t)), { ...t50, id: "neuve" }] } : s)) };
    expect(nomsPerdus(PLAN_BELLO_MIO, neuve)).toEqual([]);
    // Échange de noms : chaque libellé est réécrit une seule fois
    const echange = new Map([["50", "60"], ["60", "50"]]);
    expect(relibeller("50 + 60", echange)).toBe("60 + 50");
    // Une salle qui change de zone emmène les réservations de ses tables
    const zones = zonesChangees(PLAN_BELLO_MIO, { salles: PLAN_BELLO_MIO.salles.map((s) => (s.id === "pergolas" ? { ...s, zone: "salle" as const } : s)) });
    expect(rezoner("110 + 120", "pergolas", zones)).toBe("salle");
    expect(rezoner("110 + 50", "pergolas", zones)).toBeNull();
    expect(rezoner("110", "jardin", zones)).toBeNull();
    // Jamais au-delà du mur, même après arrondi au décimètre
    expect(dansSalle(99, 99, 70, 70, { largeur: 10, profondeur: 8 })).toEqual({ x: 9.6, y: 7.6 });
    expect(tailleHabituelle(2, "rond")).toEqual({ l: 70, p: 70 });
    expect(dansSalle(0, 20, 100, 100, { largeur: 10, profondeur: 8 })).toEqual({ x: 0.5, y: 7.5 });
  });

  it("la semaine va du lundi au dimanche", () => {
    expect(semaineDe("2026-12-23")).toEqual(["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25", "2026-12-26", "2026-12-27"]);
    expect(semaineDe("2026-12-27")[0]).toBe("2026-12-21");
    expect(decalerJour("2026-12-31", 1)).toBe("2027-01-01");
  });

  it("contrôle une création", () => {
    const ok = validerSaisie({ jour: "2026-12-24", heure: "20h15", couverts: 4, nom: "  Dupont ", telephone: "06 12 34 56 78", zone: "" }, true);
    expect(ok).toEqual({ valeurs: { jour: "2026-12-24", heure: "20:15", service: "soir", couverts: 4, nom: "Dupont", telephone: "+33612345678", zone: null } });
    expect(validerSaisie({ jour: "2026-12-24", heure: "20:15", couverts: 0, nom: "Dupont" }, true)).toEqual({ erreur: "Le nombre de couverts doit être entre 1 et 200." });
    expect(validerSaisie({ jour: "2026-12-24", heure: "20:15", couverts: 2 }, true)).toEqual({ erreur: "Le nom est obligatoire." });
    expect(validerSaisie({ jour: "2026-12-24", heure: "20:15", couverts: 2, nom: "D", telephone: "123" }, true)).toEqual({ erreur: "Le numéro de téléphone n'est pas reconnu." });
  });

  it("une modification ne touche que les champs envoyés", () => {
    expect(validerSaisie({ statut: "arrivee" }, false)).toEqual({ valeurs: { statut: "arrivee" } });
    expect(validerSaisie({ statut: "partie" }, false)).toEqual({ erreur: "Le statut n'est pas reconnu." });
    expect(validerSaisie({ heure: "12:30" }, false)).toEqual({ valeurs: { heure: "12:30", service: "midi" } });
  });

  it("réglages de départ : ouvert sauf les jours de fermeture de l'établissement", () => {
    const r = reglagesDefaut([0, 6]);
    expect(r.ouverture[0]).toEqual({ midi: false, soir: false });
    expect(r.ouverture[3]).toEqual({ midi: true, soir: true });
    expect(creneaux("midi", r)).toEqual(creneaux("midi"));
    expect(lireReglages(null, [0, 6])).toEqual(r);
    expect(lireReglages("n'importe quoi")).toEqual(reglagesDefaut());
  });

  it("des réglages abîmés reprennent les valeurs de départ, champ par champ", () => {
    const r = lireReglages({
      horaires: { midi: { debut: "11h45", fin: "14:30" }, soir: { debut: "22:00", fin: "19:00" } },
      ouverture: [{ midi: true, soir: false }, {}, {}, {}, {}, {}, { midi: "oui" }],
      pas: 30, maxParCreneau: "20", groupeMax: 0,
      fermetures: [{ du: "2027-01-10", au: "2027-01-03", motif: "à l'envers" }, { du: "2027-02-01", au: "2027-02-14", motif: " Congés " }, { du: "2026-12-24", au: "2026-12-25" }],
    });
    expect(r.horaires.midi).toEqual({ debut: "11:45", fin: "14:30" });
    expect(r.horaires.soir).toEqual({ debut: "19:00", fin: "22:00" });
    expect(r.ouverture[0]).toEqual({ midi: true, soir: false });
    expect(r.ouverture[6]).toEqual({ midi: true, soir: true });
    expect(r.pas).toBe(30);
    expect(r.maxParCreneau).toBe(20);
    expect(r.groupeMax).toBeNull();
    expect(r.fermetures).toEqual([{ du: "2026-12-24", duService: "midi", au: "2026-12-25", auService: "soir", motif: "" }, { du: "2027-02-01", duService: "midi", au: "2027-02-14", auService: "soir", motif: "Congés" }]);
    expect(creneaux("midi", r)).toEqual(["11:45", "12:15", "12:45", "13:15", "13:45", "14:15"]);
  });

  it("un service du soir ne peut pas commencer avant 16 h", () => {
    expect(lireReglages({ horaires: { soir: { debut: "15:00", fin: "22:00" }, midi: { debut: "12:00", fin: "16:30" } } }).horaires).toEqual(reglagesDefaut().horaires);
  });

  it("ouvert ou fermé, avec la raison", () => {
    const r = lireReglages({ ouverture: [{ midi: false, soir: false }, { midi: true, soir: false }, {}, {}, {}, {}, {}], fermetures: [{ du: "2026-12-24", au: "2026-12-25", motif: "Noël" }] });
    expect(ouverture("2026-12-23", "soir", r)).toEqual({ ouvert: true });
    expect(ouverture("2026-12-21", "midi", r)).toEqual({ ouvert: true });
    expect(ouverture("2026-12-21", "soir", r)).toEqual({ ouvert: false, motif: "fermé le soir ce jour-là" });
    expect(ouverture("2026-12-24", "midi", r)).toEqual({ ouvert: false, motif: "fermeture exceptionnelle (Noël)" });
    expect(fermetureDu("2026-12-26", "midi", r)).toBeNull();
    expect(jourFerme("2026-12-20", r)).toBe(true);
    expect(jourFerme("2026-12-21", r)).toBe(false);
    expect(jourFerme("2026-12-25", r)).toBe(true);
  });

  it("couverts déjà pris par créneau", () => {
    const liste = [resa({ id: "a", heure: "12:30", couverts: 4 }), resa({ id: "b", heure: "12:30", couverts: 6 }), resa({ id: "c", heure: "12:30", couverts: 9, statut: "annulee" }), resa({ id: "d", heure: "13:00", couverts: 2, jour: "2026-12-24" })];
    expect(couvertsParCreneau(liste, "2026-12-23").get("12:30")).toBe(10);
    expect(couvertsParCreneau(liste, "2026-12-23", "a").get("12:30")).toBe(6);
    expect(couvertsParCreneau(liste, "2026-12-23").has("13:00")).toBe(false);
  });
});
