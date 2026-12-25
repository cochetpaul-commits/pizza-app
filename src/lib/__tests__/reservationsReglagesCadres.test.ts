import { describe, expect, it } from "vitest";
import { ANCIENS_CADRES, CADRES_REGLAGES, CADRE_D_AVANT, ancienCadreDepasse, cadresChanges, estAncienCadre, lireModifs, lireReglages, miseAJourDuCadre, miseAJourEnClair, type CadreReglages, type Capacites, type ReglagesResa } from "@/lib/reservations";
import { ANCRES_REGLAGES, SAISIE_VIDE, SUJETS_REGLAGES, apresEnregistrement, brouillonsDe, cleOrdreGarde, cleSaisieGardee, controlerCadre, corpsCadre, creneauxProposes, estAncreReglages, lienReglagesCahier, memeBrouillon, poserBrouillon, reprendreOrdre, reprendreSaisie, retirerBrouillon, sujetDemande, sujetsDesCadres, sujetsVisibles, texteOrdre, texteSaisie, type Brouillons, type ContexteReglages } from "@/lib/reservationsReglages";
import { MODULES_PARAMETRES } from "@/lib/parametres";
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
  telephoneRestaurant: "02 99 00 00 00", raccourcis: ["addition", "no_show"], suites: { absence: true, avis: true, lienAvis: "https://g.page/r/exemple/review" },
  habitues: [{ nom: "Niveau A", des: 3, couleur: "bleu" }, { nom: "Niveau B", des: 9, couleur: "violet" }],
  // Une trace d'avant les sous-menus (cadre « Horaires et jours d'ouverture ») et une d'aujourd'hui
  modifs: { horaires: { le: "2026-12-20T10:00:00.000Z", par: "Camille" }, ouverture: { le: "2026-12-22T10:00:00.000Z", par: "Paul" } },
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
    const enLigne = (c: "zones" | "regles-en-ligne" | "emails") => Object.keys(corpsCadre(c, base[c] as never, ctx).reglages.enLigne as object).sort();
    expect(cles("heures")).toEqual(["horaires"]);
    expect(cles("ouverture")).toEqual(["ouverture"]);
    expect(cles("ecart")).toEqual(["maxParCreneau", "pas"]);
    expect(cles("durees")).toEqual(["durees"]);
    expect(cles("par-creneau")).toEqual(["creneaux"]);
    // Les places vont à Objectifs (et la part des pergolas avec elles) : aucun réglage du cahier ne part avec
    expect(cles("capacites")).toEqual([]);
    expect(cles("jardin")).toEqual(["jardin"]);
    expect(cles("zones")).toEqual(["enLigne"]);
    expect(enLigne("zones")).toEqual(["zones"]);
    expect(cles("prise")).toEqual(["groupeMax", "maxParReservation", "obligatoires", "retardMinutes"]);
    expect(cles("exceptions-service")).toEqual(["exceptions"]);
    expect(cles("fermetures")).toEqual(["fermetures"]);
    expect(cles("regles-en-ligne")).toEqual(["enLigne"]);
    expect(enLigne("regles-en-ligne")).toEqual(["avanceMaxJours", "confirmationAuto", "delaiMinutes", "ouvert"]);
    expect(cles("emails")).toEqual(["enLigne"]);
    expect(enLigne("emails")).toEqual(["emails", "rappel"]);
    expect(cles("telephone")).toEqual(["telephoneRestaurant"]);
    expect(cles("habitues")).toEqual(["habitues"]);
    expect(cles("raccourcis")).toEqual(["raccourcis"]);
    // Aucun cadre ne touche aux places d'Objectifs tant qu'elles n'ont pas changé à l'écran, pas même celui des places
    for (const c of CADRES_REGLAGES) expect(corpsCadre(c, base[c] as never, ctx).capacites, c).toBeUndefined();
  });

  /** Les cadres dont les champs se posent tels quels sur les réglages (ceux de `enLigne` et du jardin sont fusionnés par la route) */
  const DIRECTS = ["heures", "ouverture", "ecart", "durees", "par-creneau", "prise", "exceptions-service", "fermetures", "telephone", "habitues", "raccourcis", "suites"] as const;
  it("renvoyé sans changement, un cadre ne change rien aux réglages", () => {
    for (const c of DIRECTS) {
      const apres = fusion(corpsCadre(c, base[c] as never, ctx).reglages);
      expect(apres, c).toEqual(reglages);
      expect(cadresChanges(reglages, apres, capacites, capacites), c).toEqual([]);
    }
  });

  it("enregistrer un cadre laisse les autres tels quels, y compris son voisin de sous-menu", () => {
    const essais: { [C in CadreReglages]?: Brouillons[C] } = {
      heures: { horaires: { ...base.heures.horaires, midi: { debut: "12:00", fin: "14:00" } } },
      ouverture: { ouverture: base.ouverture.ouverture.map((o, j) => (j === 3 ? { midi: false, soir: false } : o)) },
      ecart: { ...base.ecart, maxParCreneau: "18" },
      durees: { durees: [90, 90, 120, 150, 180, 180] },
      "par-creneau": { parCreneau: { ...base["par-creneau"].parCreneau, midi: { "12:30": { enLigne: false, maxResa: "", maxCouverts: "", durees: [null, null, null, null, null, null] } } } },
      prise: { ...base.prise, groupeMax: "", retard: "", obligatoires: { ...base.prise.obligatoires, email: true } },
      "exceptions-service": { exceptions: [] },
      fermetures: { fermetures: [...base.fermetures.fermetures, { du: "2027-02-01", au: "2027-02-02", motif: "" }] },
      telephone: { tel: "" }, raccourcis: { etats: ["terminee"] }, suites: { ...base.suites, avis: false },
      habitues: { niveaux: [{ nom: "Niveau C", des: "4", couleur: "vert" }] },
    };
    expect(Object.keys(essais).sort()).toEqual([...DIRECTS].sort());
    for (const c of Object.keys(essais) as (keyof typeof essais)[]) {
      const b = essais[c] as never;
      expect(memeBrouillon(c, b, base[c] as never), c).toBe(false);
      expect(controlerCadre(c, b, ctx), c).toBeNull();
      const apres = fusion(corpsCadre(c, b, ctx).reglages);
      expect(cadresChanges(reglages, apres, capacites, capacites), c).toEqual([c]);
    }
  });

  it("les deux cadres de la réservation en ligne envoient chacun leur part, sans le champ de l'autre", () => {
    const regles = corpsCadre("regles-en-ligne", { ...base["regles-en-ligne"], ouvert: false, delai: "90" }, ctx).reglages.enLigne as Record<string, unknown>;
    expect(regles).toEqual({ ouvert: false, confirmationAuto: 4, avanceMaxJours: 60, delaiMinutes: 90 });
    const emails = corpsCadre("emails", { emails: false, rappel: false }, ctx).reglages.enLigne as Record<string, unknown>;
    expect(emails).toEqual({ emails: false, rappel: false });
  });

  it("changer l'écart n'envoie que l'écart ; les réglages des créneaux qu'il ne propose plus tombent d'eux-mêmes, et le cadre « Créneau par créneau » le dit", () => {
    const corps = corpsCadre("ecart", { ...base.ecart, pas: 20 }, ctx).reglages;
    expect(corps).toEqual({ pas: 20, maxParCreneau: 24 });
    const apres = fusion(corps);
    expect(Object.keys(apres.creneaux.soir)).toEqual([]);
    expect(cadresChanges(reglages, apres, capacites, capacites)).toEqual(["ecart", "par-creneau"]);
  });

  it("le cadre « Créneau par créneau » n'envoie que les créneaux des horaires et de l'écart enregistrés", () => {
    const ajoute: Brouillons["par-creneau"] = { parCreneau: { ...base["par-creneau"].parCreneau, midi: { "12:20": { enLigne: false, maxResa: "", maxCouverts: "", durees: [null, null, null, null, null, null] }, "13:00": { enLigne: true, maxResa: "4", maxCouverts: "", durees: [null, null, null, null, null, null] } } } };
    const corps = corpsCadre("par-creneau", ajoute, ctx).reglages as { creneaux: { midi: Record<string, unknown>; soir: Record<string, unknown> } };
    expect(Object.keys(corps.creneaux.midi)).toEqual(["13:00"]);
    expect(Object.keys(corps.creneaux.soir)).toEqual(["19:30"]);
    expect(controlerCadre("par-creneau", { parCreneau: { ...ajoute.parCreneau, midi: { "13:00": { enLigne: true, maxResa: "0", maxCouverts: "", durees: [null, null, null, null, null, null] } } } }, ctx)).toMatch(/Créneau de 13:00/);
  });

  it("un créneau touché puis remis comme le service n'est pas un changement, et ne part pas", () => {
    const touche: Brouillons["par-creneau"] = { parCreneau: { ...base["par-creneau"].parCreneau, midi: { "12:30": { enLigne: true, maxResa: " ", maxCouverts: "", durees: [null, null, null, null, null, null] } } } };
    expect(memeBrouillon("par-creneau", touche, base["par-creneau"])).toBe(true);
    expect((corpsCadre("par-creneau", touche, ctx).reglages as { creneaux: { midi: object } }).creneaux.midi).toEqual({});
  });

  it("dit ce qui ne tient pas debout avant l'envoi, dans le cadre qui porte le champ", () => {
    expect(controlerCadre("heures", { horaires: { ...base.heures.horaires, midi: { debut: "12:00", fin: "16:30" } } }, ctx)).toMatch(/avant 16 h/);
    expect(controlerCadre("ecart", { ...base.ecart, maxParCreneau: "0" }, ctx)).toMatch(/Couverts par créneau/);
    expect(controlerCadre("capacites", { ...base.capacites, salle: "" }, ctx)).toMatch(/places en salle/);
    expect(controlerCadre("jardin", { ...base.jardin, saisonAu: "" }, ctx)).toMatch(/saison/);
    expect(controlerCadre("jardin", { ...base.jardin, typesPluie: [] }, ctx)).toMatch(/au moins un temps/);
    // Une saison incomplète n'empêche pas d'enregistrer les places, ni l'inverse : chacun son cadre
    expect(controlerCadre("capacites", { ...base.capacites, jardin: "36" }, ctx)).toBeNull();
    expect(controlerCadre("prise", { ...base.prise, groupeMax: "1" }, ctx)).toMatch(/Seuil de groupe/);
    expect(controlerCadre("regles-en-ligne", { ...base["regles-en-ligne"], avanceMax: "0" }, ctx)).toMatch(/365 jours/);
    expect(controlerCadre("telephone", { tel: "abc" }, ctx)).toMatch(/pas reconnu/);
    expect(controlerCadre("fermetures", { fermetures: [{ du: "2027-03-02", au: "2027-03-01", motif: "" }] }, ctx)).toMatch(/finit avant/);
    expect(controlerCadre("exceptions-service", { exceptions: [{ ...base["exceptions-service"].exceptions[0], au: "" }] }, ctx)).toMatch(/deux dates/);
  });
});

describe("page des réglages du cahier : qui a changé quoi", () => {
  it("garde les traces à la relecture, celles d'avant les sous-menus comprises, sans adresse e-mail, sans nom inconnu ni date illisible", () => {
    expect(reglages.modifs).toEqual({ horaires: { le: "2026-12-20T10:00:00.000Z", par: "Camille" }, ouverture: { le: "2026-12-22T10:00:00.000Z", par: "Paul" } });
    expect(lireModifs({ places: { le: "2026-12-23T08:00:00Z", par: "paul@exemple.fr" }, autre: { le: "2026-12-23T08:00:00Z", par: "X" }, zones: { le: "hier", par: "Y" }, prise: { le: "2026-12-23T08:00:00Z" }, jardin: { le: "2026-12-24T08:00:00Z", par: "Lina" } }))
      .toEqual({ places: { le: "2026-12-23T08:00:00Z", par: "" }, prise: { le: "2026-12-23T08:00:00Z", par: "" }, jardin: { le: "2026-12-24T08:00:00Z", par: "Lina" } });
    expect(lireReglages(null).modifs).toEqual({});
    expect(lireModifs("n'importe quoi")).toEqual({});
  });

  it("un cadre né de la découpe montre la trace de l'ancien cadre, dite comme telle, tant qu'il n'a pas la sienne", () => {
    expect(miseAJourDuCadre(reglages.modifs, "heures")).toBe("Mise à jour le 20/12/2026, par Camille, dans l'ancien cadre « Horaires et jours d'ouverture »");
    expect(miseAJourDuCadre(reglages.modifs, "ouverture")).toBe("Mise à jour le 22/12/2026, par Paul");
    expect(miseAJourDuCadre(reglages.modifs, "jardin")).toBeNull();
    expect(miseAJourDuCadre({ "en-ligne": { le: "2026-12-21T10:00:00.000Z", par: "" } }, "emails")).toBe("Mise à jour le 21/12/2026, dans l'ancien cadre « Réservation en ligne »");
    // Un cadre qui n'a pas été découpé n'hérite de rien
    expect(miseAJourDuCadre({ horaires: { le: "2026-12-20T10:00:00.000Z", par: "Camille" } }, "zones")).toBeNull();
    expect(miseAJourDuCadre(undefined, "heures")).toBeNull();
  });

  it("aucun nom d'ancien cadre n'est celui d'un cadre d'aujourd'hui, et chaque cadre découpé sait d'où il vient", () => {
    for (const a of ANCIENS_CADRES) expect((CADRES_REGLAGES as readonly string[]).includes(a), a).toBe(false);
    expect(Object.keys(CADRE_D_AVANT).sort()).toEqual(CADRES_REGLAGES.filter((c) => !["zones", "prise", "telephone", "habitues", "ordre-zones", "deuxieme-service", "heures-tables", "raccourcis", "suites", "donnees"].includes(c)).sort());
    for (const a of Object.values(CADRE_D_AVANT)) expect(ANCIENS_CADRES).toContain(a);
  });

  it("le garde-fou d'un cadre ne regarde que sa propre trace : celle de l'ancien cadre ne bloque rien", () => {
    // La date que la page envoie (`vu`) pour une saisie qui commence
    const h = { horaires: { ...base.heures.horaires, midi: { debut: "12:00", fin: "14:00" } } };
    expect(poserBrouillon(SAISIE_VIDE, "heures", h, base, reglages.modifs).vus.heures).toBeNull();
  });

  it("repère séparément les places, le jardin, les zones, les règles en ligne et les e-mails", () => {
    expect(cadresChanges(reglages, reglages, capacites, { ...capacites, jardin: 28 })).toEqual(["capacites"]);
    expect(cadresChanges(reglages, lireReglages({ ...reglages, placesPergolas: 10 }), capacites, capacites)).toEqual(["capacites"]);
    expect(cadresChanges(reglages, lireReglages({ ...reglages, jardin: { ...reglages.jardin, position: "ferme" } }), capacites, capacites)).toEqual(["jardin"]);
    const zones = lireReglages({ ...reglages, enLigne: { ...reglages.enLigne, zones: { ...reglages.enLigne.zones, midi: { ...reglages.enLigne.zones.midi, jardin: "main" } } } });
    expect(cadresChanges(reglages, zones, capacites, capacites)).toEqual(["zones"]);
    const ferme = lireReglages({ ...reglages, enLigne: { ...reglages.enLigne, ouvert: false } });
    expect(cadresChanges(reglages, ferme, capacites, capacites)).toEqual(["regles-en-ligne"]);
    const sansRappel = lireReglages({ ...reglages, enLigne: { ...reglages.enLigne, rappel: false } });
    expect(cadresChanges(reglages, sansRappel, capacites, capacites)).toEqual(["emails"]);
  });

  it("les niveaux d'habitués : datés quand ils changent, contrôlés avant l'envoi, relus dans l'onglet seulement s'ils sont lisibles", () => {
    expect(cadresChanges(reglages, { ...reglages, habitues: [] }, capacites, capacites)).toEqual(["habitues"]);
    const n = (nom: string, des: string) => ({ nom, des, couleur: "bleu" as const });
    expect(controlerCadre("habitues", { niveaux: [] }, ctx)).toBeNull();
    expect(controlerCadre("habitues", { niveaux: [n("A", "3"), n("B", "10")] }, ctx)).toBeNull();
    for (const niveaux of [[n("A", "")], [n("", "3")], [n("A", "3,5")], [n("A", "0")], [n("A", "3"), n("a", "4")], [n("A", "3"), n("B", "3")]]) expect(controlerCadre("habitues", { niveaux }, ctx), JSON.stringify(niveaux)).toBeTruthy();
    const garde = (niveaux: unknown) => reprendreSaisie(JSON.stringify({ v: 1, brouillons: { habitues: { niveaux } }, vus: { habitues: null } }), base).brouillons.habitues;
    expect(garde([n("A", "4")])).toEqual({ niveaux: [n("A", "4")] });
    expect(garde([{ nom: "A" }])).toBeUndefined();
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

describe("page des réglages du cahier : sous-menus et adresses", () => {
  it("range les sous-menus dans l'ordre demandé", () => {
    expect(SUJETS_REGLAGES.map((s) => s.titre)).toEqual(["Horaires", "Créneaux", "Places et jardin", "Zones par service", "Prise de réservation", "Exceptions et fermetures", "Réservation en ligne", "Téléphone", "Plans de salle", "Étiquettes", "Statut des clients", "Fichier clients"]);
    expect(SUJETS_REGLAGES.map((s) => s.cle)).toEqual([...ANCRES_REGLAGES]);
  });

  it("chaque cadre est dans un sous-menu et un seul", () => {
    expect(SUJETS_REGLAGES.flatMap((s) => s.cadres).sort()).toEqual([...CADRES_REGLAGES].sort());
    expect(SUJETS_REGLAGES.find((s) => s.cle === "creneaux")?.cadres).toEqual(["ecart", "durees", "par-creneau"]);
    expect(SUJETS_REGLAGES.find((s) => s.cle === "en-ligne")?.cadres).toEqual(["regles-en-ligne", "emails", "suites"]);
  });

  it("mène à un sous-menu par `?reglage=`", () => {
    expect(lienReglagesCahier()).toBe("/reservations/reglages");
    expect(lienReglagesCahier("en-ligne")).toBe("/reservations/reglages?reglage=en-ligne");
    expect(estAncreReglages("plans")).toBe(true);
    expect(estAncreReglages("reglages")).toBe(false);
  });

  it("sans clé, avec une clé inconnue ou un ancien lien : le premier sous-menu", () => {
    expect(sujetDemande(null, false)).toBe("horaires");
    expect(sujetDemande("", true)).toBe("horaires");
    expect(sujetDemande("reglages", true)).toBe("horaires");
    for (const cle of ANCRES_REGLAGES) expect(sujetDemande(cle, true), cle).toBe(cle);
  });

  it("la clé d'un cadre mène au sous-menu qui le montre", () => {
    expect(sujetDemande("jardin", false)).toBe("places");
    expect(sujetDemande("fermetures", false)).toBe("exceptions");
    expect(sujetDemande("emails", false)).toBe("en-ligne");
    expect(sujetDemande("par-creneau", false)).toBe("creneaux");
  });

  it("« Fichier clients » n'existe que pour la direction", () => {
    expect(sujetsVisibles(false).map((s) => s.cle)).not.toContain("clients");
    expect(sujetsVisibles(true).map((s) => s.cle)).toContain("clients");
    expect(sujetDemande("clients", true)).toBe("clients");
    expect(sujetDemande("clients", false)).toBe("horaires");
  });

  it("dit quels sous-menus ont une saisie non enregistrée, dans l'ordre de la liste", () => {
    expect(sujetsDesCadres([])).toEqual([]);
    expect(sujetsDesCadres(["emails", "jardin", "capacites"])).toEqual(["places", "en-ligne"]);
    expect(sujetsDesCadres(["telephone"])).toEqual(["telephone"]);
  });

  it("les tuiles de Paramètres ouvrent toutes un sous-menu qui existe", () => {
    const liens = MODULES_PARAMETRES.flatMap((m) => m.reglages.map((r) => r.href)).filter((h) => h.startsWith("/reservations/reglages"));
    expect(liens.length).toBeGreaterThanOrEqual(9);
    for (const h of liens) {
      const cle = new URL(h, "http://x").searchParams.get("reglage");
      expect(estAncreReglages(cle), h).toBe(true);
      expect(sujetDemande(cle, false), h).toBe(cle);
    }
  });
});

describe("page des réglages du cahier : les places ne partent que si elles ont changé", () => {
  it("changer le jardin (position, pluie) ne renvoie aucune place", () => {
    expect(corpsCadre("jardin", { ...base.jardin, position: "ferme" }, ctx).capacites).toBeUndefined();
    expect(corpsCadre("jardin", { ...base.jardin, typesPluie: ["pluie"] }, ctx).capacites).toBeUndefined();
  });
  it("changer les places n'envoie rien du jardin", () => {
    expect(corpsCadre("capacites", { ...base.capacites, salle: "44" }, ctx).reglages).toEqual({});
  });
  it("salle et pergolas partent ensemble, le jardin seul", () => {
    expect(corpsCadre("capacites", { ...base.capacites, salle: "44" }, ctx).capacites).toEqual({ salle: 44, pergolas: 20 });
    expect(corpsCadre("capacites", { ...base.capacites, pergolas: "" }, ctx).capacites).toEqual({ salle: 40, pergolas: null });
    expect(corpsCadre("capacites", { ...base.capacites, jardin: "36" }, ctx).capacites).toEqual({ jardin: 36 });
    expect(corpsCadre("capacites", { ...base.capacites, salle: "44", jardin: "36" }, ctx).capacites).toEqual({ salle: 44, pergolas: 20, jardin: 36 });
  });
  it("des places jamais réglées et laissées vides ne partent pas", () => {
    const vide: ContexteReglages = { reglages, capacites: { salle: null, pergolas: null, jardin: null } };
    expect(corpsCadre("capacites", brouillonsDe(vide).capacites, vide).capacites).toBeUndefined();
  });
});

describe("page des réglages du cahier : la saisie en cours", () => {
  const prise = { ...base.prise, groupeMax: "10" };
  /** Les mêmes réglages, relus après qu'un autre poste a changé un cadre */
  const relus = (cadre: "prise" | "ouverture", plus: Record<string, unknown>) => lireReglages({ ...reglages, ...plus, modifs: { ...reglages.modifs, [cadre]: { le: "2026-12-24T09:00:00.000Z", par: "Camille" } } });

  it("une saisie qui commence prend la date de modification lue à ce moment-là, null pour un cadre jamais changé", () => {
    expect(poserBrouillon(SAISIE_VIDE, "prise", prise, base, reglages.modifs).vus.prise).toBeNull();
    const o = { ouverture: base.ouverture.ouverture.map((x, j) => (j === 3 ? { midi: false, soir: false } : x)) };
    expect(poserBrouillon(SAISIE_VIDE, "ouverture", o, base, reglages.modifs).vus.ouverture).toBe("2026-12-22T10:00:00.000Z");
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
    const touche = { parCreneau: { ...base["par-creneau"].parCreneau, midi: { "12:00": { enLigne: true, maxResa: "", maxCouverts: "", durees: [null, null, null, null, null, null] } } } };
    expect(poserBrouillon(SAISIE_VIDE, "par-creneau", touche, base, reglages.modifs).brouillons["par-creneau"]).toBeUndefined();
  });

  it("une saisie qui repart d'un cadre affiché tel qu'il est enregistré prend la date du moment", () => {
    // Réponse perdue : le serveur avait écrit, la relecture rend la saisie égale à la base
    const s1 = poserBrouillon(SAISIE_VIDE, "prise", prise, base, reglages.modifs);
    const apres = relus("prise", { groupeMax: 10 });
    const s2 = poserBrouillon(s1, "prise", { ...prise, retard: "30" }, brouillonsDe({ reglages: apres, capacites }), apres.modifs);
    expect(s2.vus.prise).toBe("2026-12-24T09:00:00.000Z");
  });

  it("la saisie de plusieurs sous-menus tient ensemble : rien n'est perdu en passant de l'un à l'autre", () => {
    let s = poserBrouillon(SAISIE_VIDE, "prise", prise, base, reglages.modifs);
    s = poserBrouillon(s, "jardin", { ...base.jardin, position: "ferme" }, base, reglages.modifs);
    s = poserBrouillon(s, "emails", { emails: false, rappel: true }, base, reglages.modifs);
    const touches = CADRES_REGLAGES.filter((c) => s.brouillons[c] !== undefined);
    expect(touches).toEqual(["jardin", "prise", "emails"]);
    expect(sujetsDesCadres(touches)).toEqual(["places", "prise", "en-ligne"]);
    // Enregistrer l'un ne retire que le sien
    const apres = apresEnregistrement(s, "jardin", s.brouillons.jardin!, reglages.modifs);
    expect(sujetsDesCadres(CADRES_REGLAGES.filter((c) => apres.brouillons[c] !== undefined))).toEqual(["prise", "en-ligne"]);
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

describe("page des réglages du cahier : un enregistrement qui date aussi un autre cadre", () => {
  const T0 = "2026-12-23T08:00:00.000Z", T1 = "2026-12-24T09:00:00.000Z", T2 = "2026-12-24T10:00:00.000Z";
  const horsLigne = { parCreneau: { ...base["par-creneau"].parCreneau, midi: { "12:30": { enLigne: false, maxResa: "", maxCouverts: "", durees: [null, null, null, null, null, null] } } } };
  const ecart = { pas: 15, maxParCreneau: "24" };
  /** Saisies en attente dans « Créneau par créneau » et dans l'écart, commencées quand le premier portait la date `vu` */
  const enAttente = (vu: string | null) => {
    const modifs = vu ? { ...reglages.modifs, "par-creneau": { le: vu, par: "Paul" } } : reglages.modifs;
    return poserBrouillon(poserBrouillon(SAISIE_VIDE, "par-creneau", horsLigne, base, modifs), "ecart", ecart, base, modifs);
  };
  const apres = { ...reglages.modifs, ecart: { le: T2, par: "Paul" }, "par-creneau": { le: T2, par: "Paul" } };

  it("le même poste change l'écart, le serveur retire des créneaux : la saisie en attente dans « Créneau par créneau » suit la nouvelle date", () => {
    const s = apresEnregistrement(enAttente(T0), "ecart", ecart, apres, { ecart: null, "par-creneau": T0 });
    expect(s.brouillons.ecart).toBeUndefined();
    expect(s.brouillons["par-creneau"]).toEqual(horsLigne);
    expect(s.vus["par-creneau"]).toBe(T2);
    // Cadre jamais daté avant : même chose
    expect(apresEnregistrement(enAttente(null), "ecart", ecart, apres, { ecart: null, "par-creneau": null }).vus["par-creneau"]).toBe(T2);
  });

  it("un autre poste avait changé le cadre avant cet envoi : la saisie garde sa date, le serveur la refusera", () => {
    const s = apresEnregistrement(enAttente(T0), "ecart", ecart, apres, { ecart: null, "par-creneau": T1 });
    expect(s.vus["par-creneau"]).toBe(T0);
    // Né sur une date, daté depuis « jamais » ou l'inverse : pas la même date d'avant non plus
    expect(apresEnregistrement(enAttente(T0), "ecart", ecart, apres, { ecart: null, "par-creneau": null }).vus["par-creneau"]).toBe(T0);
    expect(apresEnregistrement(enAttente(null), "ecart", ecart, apres, { ecart: null, "par-creneau": T1 }).vus["par-creneau"]).toBeNull();
  });

  it("sans liste de cadres datés, ou pour un cadre sans saisie, rien ne bouge", () => {
    expect(apresEnregistrement(enAttente(T0), "ecart", ecart, apres).vus["par-creneau"]).toBe(T0);
    const seul = poserBrouillon(SAISIE_VIDE, "ecart", ecart, base, reglages.modifs);
    const s = apresEnregistrement(seul, "ecart", ecart, apres, { ecart: null, "par-creneau": null });
    expect(s.vus["par-creneau"]).toBeUndefined();
    expect(s.brouillons).toEqual({ ecart: undefined });
  });
});

describe("page des réglages du cahier : créneaux qui ne sont plus proposés", () => {
  const proposes = creneauxProposes(reglages);
  const ligne = { enLigne: false, maxResa: "", maxCouverts: "", durees: [null, null, null, null, null, null] };
  // 19:15 n'existe pas avec un écart de 30 minutes
  const orphelin = { parCreneau: { ...base["par-creneau"].parCreneau, soir: { ...base["par-creneau"].parCreneau.soir, "19:15": ligne } } };

  it("les créneaux proposés sont ceux des horaires et de l'écart enregistrés", () => {
    expect(proposes).toEqual({ midi: ["12:00", "12:30", "13:00", "13:30"], soir: ["19:00", "19:30", "20:00", "20:30", "21:00", "21:30"] });
  });

  it("une saisie sur un créneau qui n'est plus proposé ne compte pas comme un changement en attente", () => {
    expect(memeBrouillon("par-creneau", orphelin, base["par-creneau"])).toBe(false);
    expect(memeBrouillon("par-creneau", orphelin, base["par-creneau"], proposes)).toBe(true);
    expect(poserBrouillon(SAISIE_VIDE, "par-creneau", orphelin, base, reglages.modifs, proposes).brouillons["par-creneau"]).toBeUndefined();
    // Et rien n'en part
    expect(corpsCadre("par-creneau", orphelin, ctx).reglages.creneaux).toEqual({ midi: {}, soir: { "19:30": { enLigne: false, maxResa: 6, maxCouverts: 12, durees: [null, null, null, null, null, null] } } });
  });

  it("une saisie sur un créneau proposé compte toujours", () => {
    const vrai = { parCreneau: { ...orphelin.parCreneau, soir: { ...orphelin.parCreneau.soir, "20:00": ligne } } };
    expect(memeBrouillon("par-creneau", vrai, base["par-creneau"], proposes)).toBe(false);
    expect(poserBrouillon(SAISIE_VIDE, "par-creneau", vrai, base, reglages.modifs, proposes).brouillons["par-creneau"]).toEqual(vrai);
  });
});

describe("page des réglages du cahier : la saisie gardée dans l'onglet", () => {
  const prise = { ...base.prise, groupeMax: "10" };
  const saisie = poserBrouillon(poserBrouillon(SAISIE_VIDE, "prise", prise, base, reglages.modifs), "ouverture", { ouverture: base.ouverture.ouverture.map((x, j) => (j === 3 ? { midi: false, soir: false } : x)) }, base, reglages.modifs);

  it("une clé par établissement, et rien à garder quand il n'y a aucune saisie", () => {
    expect(cleSaisieGardee("a")).not.toBe(cleSaisieGardee("b"));
    expect(texteSaisie(SAISIE_VIDE)).toBeNull();
    expect(texteSaisie(retirerBrouillon(retirerBrouillon(saisie, "prise"), "ouverture"))).toBeNull();
  });

  it("revenir sur la page retrouve les saisies et leurs dates", () => {
    const repris = reprendreSaisie(texteSaisie(saisie), base);
    expect(repris.brouillons).toEqual({ prise, ouverture: saisie.brouillons.ouverture });
    expect(repris.vus).toEqual({ prise: null, ouverture: "2026-12-22T10:00:00.000Z" });
  });

  it("une saisie devenue égale à ce qui est enregistré entre-temps n'est pas reprise", () => {
    const depuis = brouillonsDe({ reglages: lireReglages({ ...reglages, groupeMax: 10 }), capacites });
    expect(Object.keys(reprendreSaisie(texteSaisie(saisie), depuis).brouillons)).toEqual(["ouverture"]);
  });

  it("l'ordre des tables gardé n'est repris que sur les plans d'où il est parti", () => {
    expect(cleOrdreGarde("a")).not.toBe(cleSaisieGardee("a"));
    expect(reprendreOrdre(texteOrdre(["x", "y"], "v1"), "v1")).toEqual(["x", "y"]);
    expect(reprendreOrdre(texteOrdre(["x"], null), null)).toEqual(["x"]);
    expect(reprendreOrdre(texteOrdre(["x"], "v1"), "v2")).toBeNull();
    for (const texte of [null, "", "{", "12", JSON.stringify({ liste: ["x"] }), JSON.stringify({ liste: [1], version: null })]) expect(reprendreOrdre(texte, null)).toBeNull();
  });

  it("un texte illisible, une autre version, un cadre inconnu, une forme qui a changé ou une date manquante : rien n'est repris", () => {
    for (const texte of [null, "", "{", "12", JSON.stringify({ v: 2, brouillons: { prise }, vus: { prise: null } }), JSON.stringify({ v: 1, brouillons: { prise } })]) {
      expect(reprendreSaisie(texte, base)).toEqual(SAISIE_VIDE);
    }
    const garde = (brouillons: Record<string, unknown>, vus: Record<string, unknown>) => reprendreSaisie(JSON.stringify({ v: 1, brouillons, vus }), base).brouillons;
    expect(garde({ autre: { x: 1 }, prise }, { autre: null, prise: null })).toEqual({ prise });
    expect(garde({ prise: { groupeMax: "10" } }, { prise: null })).toEqual({});
    expect(garde({ prise: { ...prise, groupeMax: 10 } }, { prise: null })).toEqual({});
    expect(garde({ prise }, {})).toEqual({});
    expect(garde({ prise }, { prise: 3 })).toEqual({});
    expect(garde({ "par-creneau": { parCreneau: { midi: { "12:00": { enLigne: false } }, soir: {} } } }, { "par-creneau": null })).toEqual({});
    expect(garde({ "exceptions-service": { exceptions: [{ du: "2027-01-01" }] } }, { "exceptions-service": null })).toEqual({});
  });
});

describe("page des réglages du cahier : une page restée ouverte sur la version d'avant les sous-menus", () => {
  const T0 = "2026-12-20T10:00:00.000Z";

  it("reconnaît les noms des anciens cadres, pas ceux d'aujourd'hui", () => {
    expect(ANCIENS_CADRES.every(estAncienCadre)).toBe(true);
    expect(CADRES_REGLAGES.some(estAncienCadre)).toBe(false);
    expect(estAncienCadre(undefined)).toBe(false);
  });

  it("passe tant qu'aucun cadre né de la découpe n'a été enregistré depuis sa lecture", () => {
    expect(ancienCadreDepasse({ horaires: { le: T0, par: "Camille" } }, "horaires", T0)).toBe(false);
    expect(ancienCadreDepasse({}, "creneaux", null)).toBe(false);
    // Un cadre d'aujourd'hui enregistré avant sa lecture, ou né d'un autre ancien cadre : pas un changement qu'elle ignore
    expect(ancienCadreDepasse({ horaires: { le: T0, par: "" }, heures: { le: "2026-12-19T10:00:00.000Z", par: "" }, durees: { le: "2026-12-24T10:00:00.000Z", par: "" } }, "horaires", T0)).toBe(false);
  });

  it("est refusée dès qu'un cadre né de la découpe a été enregistré depuis, ou que sa trace n'est plus celle qu'elle a lue", () => {
    // Le cas de la fixture : « Jours d'ouverture » enregistré le 22, la page avait lu « Horaires et jours d'ouverture » du 20
    expect(ancienCadreDepasse(reglages.modifs, "horaires", T0)).toBe(true);
    expect(ancienCadreDepasse({ durees: { le: "2026-12-24T10:00:00.000Z", par: "Paul" } }, "creneaux", null)).toBe(true);
    expect(ancienCadreDepasse({ horaires: { le: T0, par: "" } }, "horaires", null)).toBe(true);
    expect(ancienCadreDepasse({}, "places", T0)).toBe(true);
  });
});

describe("page des réglages du cahier : accès", () => {
  it("suit la permission du cahier, y compris quand elle est retirée sur la fiche d'un manager", () => {
    expect(canAccess("manager", "/reservations/reglages", () => false)).toBe(false);
    expect(canAccess("manager", "/reservations/reglages", (p) => p === "salle.reservations")).toBe(true);
    expect(canAccess("group_admin", "/reservations/reglages", () => false)).toBe(true);
  });
});
