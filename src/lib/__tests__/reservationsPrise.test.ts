import { describe, expect, it } from "vitest";
import { STATUTS, sousOption, type StatutResa } from "@/lib/reservations";
import {
  COMPTEUR_DE, MAX_ETIQUETTES_RESA, adresseRemplacee, compteursService, etatOption, limiteEnParis, limiteOption, limiteParDefaut, nouveauxClients, validerAccords, validerEnrichie,
} from "@/lib/reservationsPrise";
import {
  DEPART_RESERVATIONS, avecFamille, catalogueVisible, etiquettesEquipier, etiquettesVisibles, familleClients, familleReservations, lireCatalogue, validerCatalogue,
} from "@/lib/reservationsEtiquettes";
import { doitConfirmer, doitRappeler, etatSuivi } from "@/lib/reservationsPublic";
import { ecritureFicheClient, ficheDepassee, type FicheClientEnBase } from "@/lib/reservationsEchanges";

/** Rien ici ne touche à la base ni n'envoie d'e-mail : noms, numéros et adresses sont inventés. */
const LIMITE = "2026-12-24T17:00:00.000Z"; // 18:00 à Paris

describe("validerEnrichie : étiquettes, couleur, option", () => {
  it("La zone demandée par le client : une des trois, ou aucune préférence", () => {
    expect(validerEnrichie({ zone_souhaitee: "pergolas" })).toEqual({ valeurs: { zone_souhaitee: "pergolas" } });
    expect(validerEnrichie({ zone_souhaitee: null })).toEqual({ valeurs: { zone_souhaitee: null } });
    expect(validerEnrichie({ zone_souhaitee: "cave" })).toHaveProperty("erreur");
  });
  it("ne rend que ce qui est envoyé", () => {
    expect(validerEnrichie({ nom: "Essai" })).toEqual({ valeurs: {} });
    expect(validerEnrichie({ couleur: null, option_jusqu_au: null, etiquettes: [] })).toEqual({ valeurs: { couleur: null, option_jusqu_au: null, etiquettes: [] } });
  });
  it("nettoie les étiquettes, sans doublon, dix au plus", () => {
    expect(validerEnrichie({ etiquettes: [" Mariage ", "mariage", "Séminaire", ""] })).toEqual({ valeurs: { etiquettes: ["Mariage", "Séminaire"] } });
    const n = (k: number) => Array.from({ length: k }, (_, i) => `Etiquette ${i}`);
    expect(validerEnrichie({ etiquettes: n(MAX_ETIQUETTES_RESA) })).toHaveProperty("valeurs");
    expect(validerEnrichie({ etiquettes: n(MAX_ETIQUETTES_RESA + 1) })).toHaveProperty("erreur");
    for (const v of ["Mariage", [1], null]) expect(validerEnrichie({ etiquettes: v })).toHaveProperty("erreur");
  });
  it("refuse une couleur hors palette et une limite illisible", () => {
    for (const c of ["#ff0000", "fluo", 3]) expect(validerEnrichie({ couleur: c })).toHaveProperty("erreur");
    for (const o of ["demain", "", 12, "0001-01-01"]) expect(validerEnrichie({ option_jusqu_au: o })).toHaveProperty("erreur");
    expect(validerEnrichie({ option_jusqu_au: LIMITE })).toEqual({ valeurs: { option_jusqu_au: LIMITE } });
  });
});

describe("sous option", () => {
  const instant = { jour: "2026-12-24", heure: "12:00" };
  it("la limite se saisit et se relit à l'heure de Paris, été comme hiver", () => {
    expect(limiteOption("2026-12-24", "18:00")).toBe(LIMITE);
    expect(limiteEnParis(LIMITE)).toEqual({ jour: "2026-12-24", heure: "18:00" });
    expect(Date.parse(limiteOption("2026-07-10", "18:00")!)).toBe(Date.parse("2026-07-10T16:00:00Z"));
    expect(limiteOption("", "18:00")).toBeNull();
    expect(limiteOption("2026-12-24", "")).toBeNull();
  });
  it("propose la veille à 18:00, jamais une limite déjà passée", () => {
    expect(limiteParDefaut("2026-12-31", instant)).toEqual({ jour: "2026-12-30", heure: "18:00" });
    expect(limiteParDefaut("2026-12-24", instant)).toBeNull();
  });
  it("ne vaut que pour une réservation encore attendue", () => {
    const attendus = STATUTS.filter((statut) => sousOption({ statut, option_jusqu_au: LIMITE }));
    expect([...attendus].sort()).toEqual(["a_reconfirmer", "confirmee", "en_attente", "reconfirmee"]);
    expect(sousOption({ statut: "confirmee", option_jusqu_au: null })).toBe(false);
  });
  it("signale la limite passée, à la minute", () => {
    const r = { statut: "confirmee" as const, option_jusqu_au: LIMITE };
    expect(etatOption(r, instant)).toEqual({ texte: "Option jusqu'au 24/12 à 18:00", passee: false });
    expect(etatOption(r, { jour: "2026-12-24", heure: "17:59" })?.passee).toBe(false);
    expect(etatOption(r, { jour: "2026-12-24", heure: "18:00" })).toEqual({ texte: "Option dépassée depuis le 24/12 à 18:00", passee: true });
    expect(etatOption({ ...r, statut: "annulee" }, instant)).toBeNull();
  });
  it("aucun e-mail de confirmation ni de rappel, et le suivi ne dit pas « confirmée »", () => {
    const c = { emailsActifs: true, email: "claire@exemple.fr", origine: "telephone", statutApres: "confirmee", jour: "2026-12-31", maintenant: instant };
    expect(doitConfirmer(c)).toBe(true);
    expect(doitConfirmer({ ...c, option: LIMITE })).toBe(false);
    expect(doitConfirmer({ ...c, statutAvant: "en_attente", option: LIMITE })).toBe(false);
    const r = { rappelActif: true, email: "claire@exemple.fr", origine: "telephone", statut: "confirmee", jour: "2026-12-25", maintenant: instant };
    expect(doitRappeler(r)).toBe(true);
    expect(doitRappeler({ ...r, option: LIMITE })).toBe(false);
    const s = { statut: "confirmee", jour: "2026-12-31", heure: "20:00", maintenant: instant };
    expect(etatSuivi(s)).toBe("confirmée");
    expect(etatSuivi({ ...s, option: LIMITE })).toBe("en attente de confirmation");
    expect(etatSuivi({ ...s, statut: "annulee", option: LIMITE })).toBe("annulée");
  });
  it("une option levée ailleurs dépasse la fiche ouverte ; la même limite écrite autrement, non", () => {
    const r = { jour: "2026-12-31", heure: "20:00", table_label: null, statut: "confirmee" as const, option_jusqu_au: LIMITE };
    expect(ficheDepassee(r, { ...r, option_jusqu_au: null })).toBe(true);
    expect(ficheDepassee(r, { ...r, option_jusqu_au: "2026-12-24T17:00:00+00:00" })).toBe(false);
  });
});

describe("accords donnés à la prise", () => {
  it("seulement les cases touchées", () => {
    expect(validerAccords(undefined)).toEqual({ accords: null });
    expect(validerAccords({})).toEqual({ accords: null });
    expect(validerAccords({ email: true })).toEqual({ accords: { email: true } });
    expect(validerAccords({ sms: false })).toEqual({ accords: { sms: false } });
    for (const v of ["oui", [true], { email: "oui" }, { sms: 1 }]) expect(validerAccords(v)).toHaveProperty("erreur");
  });
  it("s'écrivent sur la fiche avec leur date ; un accord déjà donné garde la sienne ; pas d'accord e-mail sans adresse", () => {
    const fiche = { nom: "Essai", email: null, notes: null, optin_email: false, optin_email_le: null, optin_sms: true, optin_sms_le: "2026-01-05T10:00:00Z", source: null } as unknown as FicheClientEnBase;
    const le = "2026-12-24T10:00:00.000Z";
    expect(ecritureFicheClient(fiche, { optin_email: true, email: "claire@exemple.fr" }, le)).toMatchObject({ maj: { optin_email: true, optin_email_le: le } });
    expect(ecritureFicheClient(fiche, { optin_email: true }, le)).toHaveProperty("erreur");
    const sms = ecritureFicheClient(fiche, { optin_sms: true }, le);
    expect("maj" in sms && "optin_sms_le" in sms.maj).toBe(false);
  });
});

describe("compteurs du service", () => {
  const r = (statut: StatutResa, couverts = 2, service: "midi" | "soir" = "soir") => ({ statut, couverts, service });
  it("range chacun des onze états", () => {
    expect(STATUTS).toHaveLength(11);
    expect(COMPTEUR_DE).toEqual({
      en_attente: "enAttente", confirmee: "aVenir", a_reconfirmer: "aVenir", reconfirmee: "aVenir", arrivee: "enSalle", assise: "enSalle", addition: "enSalle",
      terminee: "terminees", annulee: null, no_show: null, liste_attente: null,
    });
    const c = compteursService(STATUTS.map((s) => r(s)), "soir");
    expect(c).toEqual({
      total: { reservations: 8, couverts: 16 }, aVenir: { reservations: 3, couverts: 6 }, enSalle: { reservations: 3, couverts: 6 },
      terminees: { reservations: 1, couverts: 2 }, enAttente: { reservations: 1, couverts: 2 },
    });
  });
  it("un seul service à la fois, un état inconnu n'est compté nulle part", () => {
    const c = compteursService([r("confirmee", 4), r("confirmee", 6, "midi"), r("autre" as StatutResa, 9)], "soir");
    expect(c.total).toEqual({ reservations: 1, couverts: 4 });
  });
  it("« Total » : la journée entière, midi et soir, sans les annulées", () => {
    const c = compteursService([r("confirmee", 4), r("terminee", 6, "midi"), r("annulee", 9, "midi")], null);
    expect(c.total).toEqual({ reservations: 2, couverts: 10 });
    expect(c.terminees).toEqual({ reservations: 1, couverts: 6 });
  });
});

describe("adresse de la fiche client remplacée à l'enregistrement", () => {
  const depart = { email: "a@exemple.fr", telephone: "06 39 98 00 01", nom: "Essai" }, base = { fiche: "b@exemple.fr", saisie: depart, depart, rattachee: false };
  it("rien de touché, ou même adresse : la fiche garde la sienne", () => {
    expect(adresseRemplacee(base)).toBe(false);
    expect(adresseRemplacee({ ...base, fiche: " A@exemple.fr", saisie: { ...depart, nom: "Autre" } })).toBe(false);
    expect(adresseRemplacee({ ...base, saisie: { ...depart, email: " " } })).toBe(false);
  });
  it("création, ou e-mail, numéro, nom ou note touchés : remplacée", () => {
    expect(adresseRemplacee({ ...base, depart: null })).toBe(true);
    expect(adresseRemplacee({ ...base, rattachee: true })).toBe(true);
    for (const plus of [{ email: "c@exemple.fr" }, { telephone: "06 39 98 00 02" }, { nom: "Autre" }]) expect(adresseRemplacee({ ...base, saisie: { ...depart, ...plus } })).toBe(true);
  });
});

describe("nouveaux clients d'un créneau", () => {
  const r = (id: string, client_id: string | null, plus: object = {}) => ({ id, client_id, jour: "2026-12-24", heure: "20:00", statut: "confirmee" as StatutResa, couverts: 2, ...plus });
  it("aucune venue avant, dans le cahier ni l'ancien outil", () => {
    const g = [r("1", "a"), r("2", "b"), r("3", null), r("4", "c", { statut: "annulee" })];
    expect(nouveauxClients(g, g, { a: 0, b: 12, c: 0 })).toBe(1);
  });
  it("une venue plus tôt dans la période lue compte ; une venue plus tard, non", () => {
    const g = [r("1", "a")];
    expect(nouveauxClients(g, [...g, r("0", "a", { jour: "2026-12-22", statut: "terminee" })], { a: 0 })).toBe(0);
    expect(nouveauxClients(g, [...g, r("0", "a", { jour: "2026-12-22", statut: "no_show" })], { a: 0 })).toBe(1);
    expect(nouveauxClients(g, [...g, r("9", "a", { jour: "2026-12-26", statut: "terminee" })], { a: 0 })).toBe(1);
  });
  it("compté une fois ; numéro inconnu du site compté ; venues illisibles ou client non lu : rien n'est affirmé", () => {
    const g = [r("1", "a"), r("2", "a")];
    expect(nouveauxClients(g, g, { a: 0 })).toBe(1);
    expect(nouveauxClients([r("5", null, { origine: "en_ligne", telephone: "+33639980001" })], [], {})).toBe(1);
    expect(nouveauxClients(g, g, null)).toBeNull();
    expect(nouveauxClients(g, g, {})).toBe(0);
  });
});

describe("la famille d'étiquettes « pour les réservations »", () => {
  const clients = [{ id: "vip", nom: "VIP", couleur: "ocre" as const, reservee: true, etiquettes: ["Habitué"] }];
  it("un catalogue enregistré sans elle reçoit celle de départ, sans rien perdre", () => {
    const lu = lireCatalogue({ categories: clients });
    expect(lu.reservations).toBeUndefined();
    expect(familleReservations(lu).categories).toEqual(DEPART_RESERVATIONS);
    expect(DEPART_RESERVATIONS[0].etiquettes).toEqual(["Anniversaire", "Mariage", "Séminaire", "Repas de famille", "Repas d'affaires", "Enterrement", "Baptême"]);
    expect(familleClients(lu).categories.map((c) => c.id)).toContain("vip");
  });
  it("une famille vidée exprès reste vide", () => expect(familleReservations(lireCatalogue({ categories: clients, reservations: [] })).categories).toEqual([]));
  it("un même nom peut servir dans les deux familles, pas deux fois dans la même ; un identifiant ne sert qu'une fois", () => {
    const resa = { id: "evenement", nom: "Occasion", couleur: "prune", reservee: false, etiquettes: ["Habitué"] };
    expect(validerCatalogue({ categories: clients, reservations: [resa] })).toHaveProperty("catalogue.reservations.0.etiquettes", ["Habitué"]);
    expect(validerCatalogue({ categories: clients, reservations: [resa, { ...resa, id: "x", nom: "Autre" }] })).toHaveProperty("erreur");
    expect(validerCatalogue({ categories: clients, reservations: [{ ...resa, id: "vip" }] })).toHaveProperty("erreur");
  });
  it("remplacer une famille laisse l'autre", () => {
    const c = { categories: clients, reservations: DEPART_RESERVATIONS };
    expect(avecFamille(c, "reservations", [])).toEqual({ categories: clients, reservations: [] });
    expect(avecFamille(c, "clients", [])).toEqual({ categories: [], reservations: DEPART_RESERVATIONS });
  });
  it("le rôle s'applique comme pour les clients", () => {
    const c = { categories: clients, reservations: [...DEPART_RESERVATIONS, { id: "direction", nom: "Direction", couleur: "ocre" as const, reservee: true, etiquettes: ["Invité maison"] }] };
    expect(catalogueVisible(c, false)).toEqual({ categories: [], reservations: DEPART_RESERVATIONS });
    const f = familleReservations(c);
    expect(etiquettesVisibles(f, ["Mariage", "Invité maison", "Libre"], false)).toEqual(["Mariage"]);
    const e = etiquettesEquipier(f, ["Mariage", "Invité maison"], ["Baptême"], MAX_ETIQUETTES_RESA);
    expect("etiquettes" in e && [...e.etiquettes].sort()).toEqual(["Baptême", "Invité maison"]);
  });
});
