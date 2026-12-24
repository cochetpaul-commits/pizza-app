import { describe, expect, it } from "vitest";
import { lireReglages, type Reservation } from "@/lib/reservations";
import { PLAN_BELLO_MIO, proposerTables, toutesTables, type PlanSalle } from "@/lib/reservationsPlan";
import { avecPlacees, creneauxLibres, filtreEnLigne, repondre, type ContexteDispo } from "@/lib/reservationsDispo";

/** Les réglages relevés dans l'ancien outil de réservation (audit du 23/12/2026) */
const ouvert = (midi: boolean, soir: boolean) => ({ midi, soir });
const REGLAGES = lireReglages({
  horaires: { midi: { debut: "12:00", fin: "13:30" }, soir: { debut: "19:00", fin: "21:30" } },
  // dimanche, lundi, mardi … samedi : midi du mardi au vendredi, soir du lundi au vendredi
  ouverture: [ouvert(false, false), ouvert(false, true), ouvert(true, true), ouvert(true, true), ouvert(true, true), ouvert(true, true), ouvert(false, false)],
  pas: 15, maxParCreneau: 12,
  durees: [135, 135, 150, 180, 180, 180],
  fermetures: [{ du: "2026-12-25", au: "2027-01-04", motif: "Congés de Noël" }],
  creneaux: { midi: {}, soir: {
    "20:00": { enLigne: true, maxResa: 6, maxCouverts: null, durees: [] },
    "20:45": { enLigne: false, maxResa: null, maxCouverts: null, durees: [] },
    "21:00": { enLigne: false, maxResa: null, maxCouverts: null, durees: [] },
    "21:15": { enLigne: true, maxResa: 2, maxCouverts: null, durees: [] },
  } },
  jardinOuvert: true,
  enLigne: { confirmationAuto: 6 },
});
const MERCREDI = "2026-12-16";
const resa = (p: Partial<Reservation>): Reservation => ({
  id: "x", jour: MERCREDI, heure: "19:30", service: "soir", couverts: 2, nom: "Martin", prenom: null, civilite: null, pris_par: null, telephone: null, email: null,
  zone: null, table_label: null, statut: "confirmee", origine: "en_ligne", notes: null, client_id: null, ...p,
});
const ctx = (liste: Reservation[] = [], maintenant = { jour: "2026-12-10", heure: "10:00" }): ContexteDispo => ({ reglages: REGLAGES, plan: PLAN_BELLO_MIO, liste, maintenant });

describe("moteur de disponibilité : les dix cas de l'audit", () => {
  it("les réglages de l'audit sont bien lus", () => {
    expect(REGLAGES.horaires.soir).toEqual({ debut: "19:00", fin: "21:30" });
    expect(REGLAGES.creneaux.soir["21:15"].maxResa).toBe(2);
    expect(REGLAGES.enLigne.zones.soir).toEqual({ salle: "en_ligne", pergolas: "en_ligne", jardin: "main" });
  });

  it("1. deux personnes à 19:00 : acceptées, table rendue à 21:15", () => {
    expect(repondre({ jour: MERCREDI, heure: "19:00", couverts: 2 }, ctx())).toMatchObject({ ok: true, statut: "confirmee", fin: "21:15" });
  });

  it("2. sept personnes à 20:00 : refusées, six au plus à cet horaire", () => {
    expect(repondre({ jour: MERCREDI, heure: "20:00", couverts: 7 }, ctx())).toMatchObject({ ok: false, refus: "trop_nombreux" });
    expect(repondre({ jour: MERCREDI, heure: "20:00", couverts: 6 }, ctx())).toMatchObject({ ok: true });
  });

  it("3. trois personnes à 21:15 : refusées, deux au plus", () => {
    expect(repondre({ jour: MERCREDI, heure: "21:15", couverts: 3 }, ctx())).toMatchObject({ ok: false, refus: "trop_nombreux" });
    expect(repondre({ jour: MERCREDI, heure: "21:15", couverts: 2 }, ctx())).toMatchObject({ ok: true });
  });

  it("4. 20:45 et 21:00 ne sont pas proposés en ligne", () => {
    const heures = creneauxLibres(MERCREDI, 2, ctx()).filter((c) => c.service === "soir").map((c) => c.heure);
    expect(heures).toEqual(["19:00", "19:15", "19:30", "19:45", "20:00", "20:15", "20:30", "21:15", "21:30"]);
    expect(repondre({ jour: MERCREDI, heure: "20:45", couverts: 2 }, ctx())).toMatchObject({ ok: false, refus: "pas_en_ligne" });
  });

  it("5. huit personnes à 19:00 : acceptées, en attente d'une réponse, par voisinage puis par le groupe défini pour huit", () => {
    // Le plan de départ ne connaît que GR6PAX et 120-130 : la composition des groupes de huit et de dix de l'ancien outil
    // n'a pas été relevée. Tant qu'aucun groupe ne couvre sept, huit ou dix, le site réunit des tables voisines, comme avant.
    for (const couverts of [7, 8, 10]) expect(repondre({ jour: MERCREDI, heure: "19:00", couverts }, ctx())).toMatchObject({ ok: true, statut: "en_attente" });
    // Cinq couverts, la 20 prise : deux tables réunies en salle, pas un refus
    expect(repondre({ jour: MERCREDI, heure: "19:00", couverts: 5 }, ctx([resa({ id: "v", heure: "19:00", table_label: "20" })]))).toMatchObject({ ok: true, zone: "salle" });
    expect(repondre({ jour: MERCREDI, heure: "19:00", couverts: 6 }, ctx())).toMatchObject({ statut: "confirmee", tables: ["50", "60"] });
    // Composition d'essai, pour le test seulement : elle ne vient pas du relevé
    const c = { ...ctx(), plan: { ...PLAN_BELLO_MIO, groupes: [...PLAN_BELLO_MIO.groupes, { id: "essai8", nom: "Essai 8", salle: "salle", tables: ["30", "40"], min: 7, max: 8, enLigne: true }] } };
    expect(repondre({ jour: MERCREDI, heure: "19:00", couverts: 8 }, c)).toMatchObject({ ok: true, statut: "en_attente", tables: ["30", "40"] });
    expect(repondre({ jour: MERCREDI, heure: "19:00", couverts: 7 }, c)).toMatchObject({ ok: true, statut: "en_attente" });
    expect(repondre({ jour: MERCREDI, heure: "19:00", couverts: 8 }, { ...c, reglages: { ...REGLAGES, enLigne: { ...REGLAGES.enLigne, confirmationAuto: null } } })).toMatchObject({ statut: "confirmee" });
    // Un plan sans aucun groupe réunit encore des tables voisines, comme avant
    expect(repondre({ jour: MERCREDI, heure: "19:00", couverts: 8 }, { ...ctx(), plan: { ...PLAN_BELLO_MIO, groupes: [], ordre: [] } })).toMatchObject({ ok: true, statut: "en_attente" });
  });

  it("6. dix couverts déjà à 19:30, trois de plus : refusés, douze au plus par horaire", () => {
    const deja = [resa({ id: "a", couverts: 6, table_label: "20 + 60" }), resa({ id: "b", couverts: 4, table_label: "3" })];
    expect(repondre({ jour: MERCREDI, heure: "19:30", couverts: 3 }, ctx(deja))).toMatchObject({ ok: false, refus: "creneau_plein" });
    expect(repondre({ jour: MERCREDI, heure: "19:30", couverts: 2 }, ctx(deja))).toMatchObject({ ok: true });
    // Une réservation annulée ne compte plus
    expect(repondre({ jour: MERCREDI, heure: "19:30", couverts: 3 }, ctx([deja[0], { ...deja[1], statut: "annulee" }]))).toMatchObject({ ok: true });
  });

  it("7. une table du jardin n'est jamais proposée en ligne, mais l'équipe peut y placer", () => {
    const abri = toutesTables(PLAN_BELLO_MIO).filter((t) => t.zone !== "jardin");
    // Tout l'abri pris à 19:00 par des tables de un, pour rester sous la limite de douze couverts par horaire
    const plein = abri.map((t, i) => resa({ id: `p${i}`, heure: i % 2 ? "19:15" : "19:00", couverts: 1, table_label: t.nom }));
    const leger = { ...ctx(plein), reglages: { ...REGLAGES, maxParCreneau: null } };
    expect(repondre({ jour: MERCREDI, heure: "19:30", couverts: 2 }, leger)).toMatchObject({ ok: false, refus: "complet" });
    expect(proposerTables(PLAN_BELLO_MIO, plein, { jour: MERCREDI, service: "soir", heure: "19:30", couverts: 2 }, REGLAGES)!.zone).toBe("jardin");
    // La zone décide aussi, pas seulement la table : jardin en ligne sur le plan, mais zone « à la main » ou jardin fermé
    const planJardin = { ...PLAN_BELLO_MIO, salles: PLAN_BELLO_MIO.salles.map((sl) => (sl.zone === "jardin" ? { ...sl, tables: sl.tables.map((t) => ({ ...t, enLigne: true })) } : sl)) };
    const soir = (jardin: "en_ligne" | "main", jardinOuvert = true) => ({ ...REGLAGES, maxParCreneau: null, jardin: { ...REGLAGES.jardin, position: jardinOuvert ? "ouvert" as const : "ferme" as const }, enLigne: { ...REGLAGES.enLigne, zones: { ...REGLAGES.enLigne.zones, soir: { salle: "en_ligne" as const, pergolas: "en_ligne" as const, jardin } } } });
    const auJardin = (reglages: typeof REGLAGES) => repondre({ jour: MERCREDI, heure: "19:30", couverts: 2 }, { ...ctx(plein), plan: planJardin, reglages });
    expect(auJardin(soir("main"))).toMatchObject({ ok: false, refus: "complet" });
    expect(auJardin(soir("en_ligne", false))).toMatchObject({ ok: false, refus: "complet" });
    expect(auJardin(soir("en_ligne"))).toMatchObject({ ok: true, zone: "jardin" });
    // Pluie annoncée ce soir-là, option allumée : le site ne propose plus le jardin ; le midi (sans pluie) n'y change rien
    const pluie = (services: Record<string, { icone: string; description: string }>) => ({ ...soir("en_ligne"), jardin: { ...REGLAGES.jardin, pluie: { actif: true, types: ["pluie" as const] } }, previsions: { du: MERCREDI, au: MERCREDI, lue: true, services } });
    expect(auJardin(pluie({ [`${MERCREDI}|soir`]: { icone: "10n", description: "pluie modérée" } }))).toMatchObject({ ok: false, refus: "complet" });
    expect(auJardin(pluie({ [`${MERCREDI}|midi`]: { icone: "10d", description: "pluie modérée" } }))).toMatchObject({ ok: true, zone: "jardin" });
    // Rouvert à la main malgré la pluie : proposé de nouveau
    const force = pluie({ [`${MERCREDI}|soir`]: { icone: "10n", description: "pluie modérée" } });
    expect(auJardin({ ...force, jardin: { ...force.jardin, malgrePluie: [{ jour: MERCREDI, service: "soir" as const }] } })).toMatchObject({ ok: true, zone: "jardin" });
    // Les tables hors ligne de l'abri (1, 101, 102, 110, 160, 170) ne sont pas proposées non plus
    const horsLigne = abri.filter((t) => t.enLigne).map((t, i) => resa({ id: `h${i}`, heure: "19:00", couverts: 1, table_label: t.nom }));
    expect(repondre({ jour: MERCREDI, heure: "19:30", couverts: 1 }, { ...ctx(horsLigne), reglages: { ...REGLAGES, maxParCreneau: null } })).toMatchObject({ ok: false, refus: "complet" });
  });

  it("8. du 25 décembre au 4 janvier : aucun horaire", () => {
    for (const jour of ["2026-12-25", "2026-12-29", "2027-01-04"]) {
      expect(creneauxLibres(jour, 2, ctx())).toEqual([]);
      expect(repondre({ jour, heure: "19:30", couverts: 2 }, ctx())).toMatchObject({ ok: false, refus: "ferme" });
    }
    expect(creneauxLibres("2027-01-05", 2, ctx()).length).toBeGreaterThan(0);
  });

  it("9. samedi, dimanche et lundi midi : aucun horaire", () => {
    expect(creneauxLibres("2026-12-12", 2, ctx())).toEqual([]);
    expect(creneauxLibres("2026-12-13", 2, ctx())).toEqual([]);
    const lundi = creneauxLibres("2026-12-14", 2, ctx());
    expect(lundi.some((c) => c.service === "midi")).toBe(false);
    expect(lundi.some((c) => c.service === "soir")).toBe(true);
    expect(creneauxLibres("2026-12-15", 2, ctx()).filter((c) => c.service === "midi").map((c) => c.heure)).toEqual(["12:00", "12:15", "12:30", "12:45", "13:00", "13:15", "13:30"]);
  });

  it("10. deux demandes pour la dernière table : la seconde, traitée après la première, est refusée", () => {
    const enLigne = toutesTables(PLAN_BELLO_MIO).filter((t) => t.zone !== "jardin" && t.enLigne);
    const derniere = enLigne.find((t) => t.max >= 2)!;
    const prises = enLigne.filter((t) => t !== derniere).map((t, i) => resa({ id: `d${i}`, heure: "19:00", couverts: 1, table_label: t.nom }));
    const c = { ...ctx(prises), reglages: { ...REGLAGES, maxParCreneau: null } };
    const premiere = repondre({ jour: MERCREDI, heure: "19:30", couverts: 2 }, c);
    expect(premiere).toMatchObject({ ok: true, tables: [derniere.nom] });
    const apres = [...prises, resa({ id: "gagnante", heure: "19:30", table_label: derniere.nom })];
    expect(repondre({ jour: MERCREDI, heure: "19:30", couverts: 2 }, { ...c, liste: apres })).toMatchObject({ ok: false, refus: "complet" });
  });

  it("des réservations sans table occupent quand même la salle", () => {
    // Quarante-deux réservations de deux, aucune placée : chacune prend une table, il ne reste rien à proposer en ligne
    const nonPlacees = Array.from({ length: 42 }, (_, i) => resa({ id: `n${i}`, heure: ["19:00", "19:15", "19:45"][i % 3], couverts: 2 }));
    const c = { ...ctx(nonPlacees), reglages: { ...REGLAGES, maxParCreneau: null } };
    expect(repondre({ jour: MERCREDI, heure: "19:30", couverts: 2 }, c)).toMatchObject({ ok: false, refus: "complet" });
    expect(repondre({ jour: MERCREDI, heure: "19:30", couverts: 2 }, { ...c, liste: nonPlacees.slice(0, 3) })).toMatchObject({ ok: true });
    // Huit personnes sans table : aucun groupe défini pour huit, mais l'équipe réunira des tables à la main. On leur garde la place.
    const huit = avecPlacees(ctx([resa({ id: "h", heure: "19:00", couverts: 8 })]));
    expect(huit).toHaveLength(1);
    expect(huit[0].table_label!.split(" + ").length).toBeGreaterThanOrEqual(2);
  });

  it("une réservation sans table notée « jardin » compte à l'abri quand le jardin est fermé", () => {
    // Tout l'abri pris sauf une table, et une réservation de deux notée « jardin », sans table
    const deux = { jour: MERCREDI, heure: "19:30", couverts: 2 };
    const vide = repondre(deux, ctx());
    const libre = vide.ok ? vide.tables : [];
    expect(libre).toHaveLength(1);
    const abri = toutesTables(PLAN_BELLO_MIO).filter((t) => t.zone !== "jardin");
    const prises = abri.filter((t) => t.nom !== libre[0]).map((t, i) => resa({ id: `p${i}`, heure: "19:00", couverts: 1, table_label: t.nom }));
    const auJardin = resa({ id: "j", heure: "19:00", couverts: 2, zone: "jardin" });
    const avecJardin = (position: "ouvert" | "ferme", extra: Partial<typeof REGLAGES> = {}) => ({ ...ctx([...prises, auJardin]), reglages: { ...REGLAGES, maxParCreneau: null, ...extra, jardin: { ...REGLAGES.jardin, ...extra.jardin, position } } });
    const zoneDe = (c: ContexteDispo) => toutesTables(c.plan).find((t) => t.nom === avecPlacees(c).find((x) => x.id === "j")?.table_label)?.zone;
    // Jardin ouvert : elle est gardée au jardin, la dernière table à l'abri reste au site
    expect(zoneDe(avecJardin("ouvert"))).toBe("jardin");
    expect(repondre(deux, avecJardin("ouvert"))).toMatchObject({ ok: true });
    // Jardin fermé : l'équipe la mettra à l'abri, il ne reste donc rien à proposer
    expect(zoneDe(avecJardin("ferme"))).not.toBe("jardin");
    expect(zoneDe(avecJardin("ferme"))).toBeDefined();
    expect(repondre(deux, avecJardin("ferme"))).toMatchObject({ ok: false, refus: "complet" });
    // Pareil quand c'est la pluie annoncée qui le ferme ce soir-là
    const pluie = avecJardin("ouvert", { jardin: { ...REGLAGES.jardin, pluie: { actif: true, types: ["pluie"] } }, previsions: { du: MERCREDI, au: MERCREDI, lue: true, services: { [`${MERCREDI}|soir`]: { icone: "10n", description: "pluie modérée" } } } });
    expect(zoneDe(pluie)).not.toBe("jardin");
    expect(repondre(deux, pluie)).toMatchObject({ ok: false, refus: "complet" });
  });

  it("groupes de tables en ligne : le groupe et toutes ses tables doivent être en ligne", () => {
    const six = { jour: MERCREDI, heure: "19:30", couverts: 6 };
    const avec = (plan: PlanSalle) => repondre(six, { ...ctx(), plan });
    // Six couverts : aucune table seule à l'abri, le groupe GR6PAX (50 + 60) est proposé
    expect(avec(PLAN_BELLO_MIO)).toMatchObject({ ok: true, tables: ["50", "60"], zone: "salle" });
    // Le groupe réservé au téléphone : refusé par le site, toujours proposé à l'équipe
    const horsLigne = { ...PLAN_BELLO_MIO, groupes: PLAN_BELLO_MIO.groupes.map((g) => ({ ...g, enLigne: false })) };
    expect(avec(horsLigne)).toMatchObject({ ok: false, refus: "complet" });
    const pour = { jour: MERCREDI, service: "soir" as const, heure: "19:30", couverts: 6 };
    expect(proposerTables(horsLigne, [], pour, REGLAGES)!.tables).toEqual(["50", "60"]);
    expect(proposerTables(horsLigne, [], pour, REGLAGES, { filtre: filtreEnLigne(MERCREDI, "soir", REGLAGES) })).toBeNull();
    // Le groupe en ligne, mais une de ses tables au téléphone seulement, ou bloquée : refusé aussi
    const table = (nom: string, plus: { enLigne?: boolean; bloquee?: boolean }) => ({ ...PLAN_BELLO_MIO, salles: PLAN_BELLO_MIO.salles.map((s) => ({ ...s, tables: s.tables.map((t) => (t.nom === nom ? { ...t, ...plus } : t)) })) });
    expect(avec(table("60", { enLigne: false }))).toMatchObject({ ok: false, refus: "complet" });
    expect(avec(table("50", { bloquee: true }))).toMatchObject({ ok: false, refus: "complet" });
    // Pergolas d'abord. Une table bloquée n'est jamais proposée en ligne : la 180 bloquée, la suivante en ligne dans l'ordre est la 140
    const pergolasDabord = { ...REGLAGES, ordreZones: ["pergolas" as const, "salle" as const, "jardin" as const] };
    expect(repondre({ ...six, couverts: 2 }, { ...ctx(), reglages: pergolasDabord })).toMatchObject({ ok: true, tables: ["180"] });
    expect(repondre({ ...six, couverts: 2 }, { ...ctx(), reglages: pergolasDabord, plan: table("180", { bloquee: true }) })).toMatchObject({ ok: true, tables: ["140"] });
    // Aucun groupe défini pour huit : le site réunit encore des tables voisines en ligne
    expect(repondre({ ...six, couverts: 8 }, { ...ctx(), reglages: { ...REGLAGES, enLigne: { ...REGLAGES.enLigne, confirmationAuto: null } } })).toMatchObject({ ok: true, statut: "confirmee" });
    // Un groupe défini pour sept à huit, réservé au téléphone : le site ne réunit rien d'autre pour huit
    const auTelephone = { ...PLAN_BELLO_MIO, groupes: [{ id: "essai8", nom: "Essai 8", salle: "salle", tables: ["30", "40"], min: 7, max: 8, enLigne: false }], ordre: [] };
    expect(repondre({ ...six, couverts: 8 }, { ...ctx(), plan: auTelephone })).toMatchObject({ ok: false, refus: "complet" });
  });

  it("un créneau réglé à part suit ses propres limites et durées", () => {
    const reglages = { ...REGLAGES, creneaux: { ...REGLAGES.creneaux, soir: { ...REGLAGES.creneaux.soir, "20:00": { enLigne: true, maxResa: null, maxCouverts: 8, durees: [100, 110, 120, 130, 140, 150] } } } };
    const deja = [resa({ id: "a", heure: "20:00", couverts: 4, table_label: "3" }), resa({ id: "b", heure: "20:00", couverts: 3, table_label: "7" })];
    expect(repondre({ jour: MERCREDI, heure: "20:00", couverts: 2 }, { ...ctx(deja), reglages })).toMatchObject({ ok: false, refus: "creneau_plein" });
    expect(repondre({ jour: MERCREDI, heure: "20:00", couverts: 1 }, { ...ctx(deja), reglages })).toMatchObject({ ok: true, fin: "21:40" });
    expect(repondre({ jour: MERCREDI, heure: "20:00", couverts: 5 }, { ...ctx(), reglages })).toMatchObject({ ok: true, fin: "22:00" });
  });

  it("délais : ni dans le passé, ni plus d'un mois à l'avance, ni moins de trente minutes avant le service", () => {
    expect(repondre({ jour: "2026-12-09", heure: "19:30", couverts: 2 }, ctx())).toMatchObject({ ok: false, refus: "passe" });
    expect(repondre({ jour: "2027-01-12", heure: "19:30", couverts: 2 }, ctx())).toMatchObject({ ok: false, refus: "trop_tot" });
    expect(repondre({ jour: MERCREDI, heure: "19:30", couverts: 2 }, ctx([], { jour: MERCREDI, heure: "18:30" }))).toMatchObject({ ok: true });
    expect(repondre({ jour: MERCREDI, heure: "19:30", couverts: 2 }, ctx([], { jour: MERCREDI, heure: "18:31" }))).toMatchObject({ ok: false, refus: "trop_tard" });
    expect(repondre({ jour: MERCREDI, heure: "19:10", couverts: 2 }, ctx())).toMatchObject({ ok: false, refus: "hors_creneau" });
    // Un long délai compte aussi la veille ; d'autres valeurs que celles par défaut
    const regle = (enLigne: Record<string, number>) => ({ ...REGLAGES, enLigne: { ...REGLAGES.enLigne, ...enLigne } });
    const jeudiMidi = { jour: "2026-12-17", heure: "12:00", couverts: 2 };
    expect(repondre(jeudiMidi, { ...ctx([], { jour: MERCREDI, heure: "23:59" }), reglages: regle({ delaiMinutes: 1440 }) })).toMatchObject({ ok: false, refus: "trop_tard" });
    expect(repondre(jeudiMidi, { ...ctx([], { jour: MERCREDI, heure: "12:00" }), reglages: regle({ delaiMinutes: 1440 }) })).toMatchObject({ ok: true });
    expect(repondre({ jour: MERCREDI, heure: "19:30", couverts: 2 }, { ...ctx([], { jour: MERCREDI, heure: "17:01" }), reglages: regle({ delaiMinutes: 120 }) })).toMatchObject({ ok: false, refus: "trop_tard" });
    expect(repondre({ jour: "2026-12-24", heure: "19:30", couverts: 2 }, { ...ctx(), reglages: regle({ avanceMaxJours: 14 }) })).toMatchObject({ ok: true });
    expect(repondre({ jour: "2027-01-05", heure: "19:30", couverts: 2 }, { ...ctx(), reglages: regle({ avanceMaxJours: 14 }) })).toMatchObject({ ok: false, refus: "trop_tot" });
    // La proposition de l'équipe évite seule une zone fermée ; les pergolas en tête de l'ordre des zones, c'est la 180, la première de leur liste
    const a1930 = { jour: MERCREDI, service: "soir" as const, heure: "19:30", couverts: 2 };
    expect(proposerTables(PLAN_BELLO_MIO, [], a1930, { ...REGLAGES, ordreZones: ["pergolas", "salle", "jardin"] })).toEqual({ tables: ["180"], zone: "pergolas" });
    const sansLesPergolas = { ...REGLAGES, enLigne: { ...REGLAGES.enLigne, zones: { ...REGLAGES.enLigne.zones, soir: { salle: "en_ligne" as const, pergolas: "fermee" as const, jardin: "main" as const } } } };
    expect(proposerTables(PLAN_BELLO_MIO, [], a1930, sansLesPergolas)!.zone).toBe("salle");
    // Une zone fermée sur le service n'est proposée ni en ligne ni par la proposition de l'équipe
    const sansPergolas = { ...REGLAGES, enLigne: { ...REGLAGES.enLigne, zones: { ...REGLAGES.enLigne.zones, soir: { salle: "fermee" as const, pergolas: "en_ligne" as const, jardin: "main" as const } } } };
    expect(repondre({ jour: MERCREDI, heure: "19:30", couverts: 2 }, { ...ctx(), reglages: sansPergolas })).toMatchObject({ ok: true, zone: "pergolas" });
    expect(proposerTables(PLAN_BELLO_MIO, [], a1930, sansPergolas)!.zone).toBe("pergolas");
  });
});

describe("réponse du client à la question du jardin", () => {
  const salle = (id: string, zone: "salle" | "jardin", nom: string, min: number, max: number) => ({ ...PLAN_BELLO_MIO.salles[0], id, zone, tables: [{ ...PLAN_BELLO_MIO.salles[0].tables[0], id: `t-${nom}`, nom, min, max, enLigne: true, bloquee: false }] });
  const plan: PlanSalle = { ...PLAN_BELLO_MIO, salles: [salle("a", "salle", "S", 3, 4), salle("b", "jardin", "J", 1, 2)], groupes: [], ordre: [] };
  const reglages = { ...REGLAGES, enLigne: { ...REGLAGES.enLigne, zones: { ...REGLAGES.enLigne.zones, soir: { salle: "en_ligne" as const, pergolas: "en_ligne" as const, jardin: "en_ligne" as const } } } };
  const demande = { jour: MERCREDI, heure: "19:30", couverts: 2 };
  it("« Non » : à l'abri tant qu'il y reste une table, même plus grande ; sans réponse, l'ordre habituel", () => {
    const c = { ...ctx(), plan, reglages };
    expect(repondre({ ...demande, jardin: false }, c)).toMatchObject({ ok: true, tables: ["S"], zone: "salle" });
    for (const jardin of [true, null, undefined]) expect(repondre({ ...demande, jardin }, c)).toMatchObject({ ok: true, tables: ["J"], zone: "jardin" });
  });
  it("« Non » et plus rien à l'abri : le jardin, pour ne pas refuser un horaire affiché libre", () => {
    expect(repondre({ ...demande, jardin: false }, { ...ctx([resa({ table_label: "S" })]), plan, reglages })).toMatchObject({ ok: true, tables: ["J"] });
  });
});
