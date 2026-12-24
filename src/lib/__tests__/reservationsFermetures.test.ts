import { describe, expect, it } from "vitest";
import { creneaux, fermetureALEnvers, fermetureCouvre, fermetureDuJour, fermetureEnClair, jourFerme, lireReglages, ouverture, verifierFermetures, type Fermeture } from "@/lib/reservations";
import { creneauxLibres, repondre, type ContexteDispo } from "@/lib/reservationsDispo";
import { doitRappeler, joursProposables } from "@/lib/reservationsPublic";
import { FERMETURE_VIDE, brouillonsDe, changerFermeture, controlerCadre, corpsCadre, reprendreSaisie, texteSaisie } from "@/lib/reservationsReglages";
import { PLAN_BELLO_MIO } from "@/lib/reservationsPlan";

const conges: Fermeture = { du: "2099-12-24", duService: "soir", au: "2100-01-04", auService: "midi", motif: "Congés" };
const r = lireReglages({ fermetures: [conges], enLigne: { ouvert: true } });

describe("fermeture au service près", () => {
  it("couvre du premier service au dernier, bornes comprises", () => {
    const vus = ([["2099-12-23", "soir"], ["2099-12-24", "midi"], ["2099-12-24", "soir"], ["2099-12-30", "midi"], ["2100-01-04", "midi"], ["2100-01-04", "soir"]] as const).map(([j, s]) => fermetureCouvre(conges, j, s));
    expect(vus).toEqual([false, false, true, true, true, false]);
  });
  it("sans ses services (déjà enregistrée), elle vaut du midi du premier jour au soir du dernier", () => {
    const [f] = lireReglages({ fermetures: [{ du: "2099-12-24", au: "2099-12-25", motif: "" }] }).fermetures;
    expect(f).toMatchObject({ duService: "midi", auService: "soir" });
    expect(fermetureCouvre({ du: "2099-12-24", au: "2099-12-24", motif: "" }, "2099-12-24", "midi")).toBe(true);
    expect(fermetureCouvre({ du: "2099-12-24", au: "2099-12-24", motif: "" }, "2099-12-24", "soir")).toBe(true);
  });
  it("la fin avant le début est refusée, le même service aux deux bouts est permis", () => {
    const f = (duService: "midi" | "soir", auService: "midi" | "soir"): Fermeture => ({ du: "2099-12-24", duService, au: "2099-12-24", auService, motif: "" });
    expect([f("soir", "midi"), f("soir", "soir"), f("midi", "midi"), f("midi", "soir")].map(fermetureALEnvers)).toEqual([true, false, false, false]);
    expect(verifierFermetures([f("soir", "midi")])).toMatch(/du soir au midi/);
    expect(verifierFermetures([{ du: "2099-12-24", au: "", motif: "" }])).toMatch(/ses deux dates/);
    expect(verifierFermetures([{ ...conges, duService: "brunch" }])).toMatch(/service illisible/);
    expect(verifierFermetures([conges])).toBeNull();
    expect(lireReglages({ fermetures: [f("soir", "midi")] }).fermetures).toEqual([]);
  });
  it("un jour à moitié fermé n'est pas un jour fermé : l'en-tête dit le service", () => {
    expect(["2099-12-24", "2099-12-25", "2100-01-04"].map((j) => jourFerme(j, r))).toEqual([false, true, false]);
    expect(fermetureDuJour("2099-12-24", r)).toBe("fermeture exceptionnelle le soir (Congés)");
    expect(fermetureDuJour("2099-12-25", r)).toBe("fermeture exceptionnelle (Congés)");
    expect(fermetureDuJour("2100-01-04", r)).toBe("fermeture exceptionnelle le midi (Congés)");
    expect(fermetureDuJour("2099-12-23", r)).toBeNull();
    // Le midi fermé par la semaine type, le soir par la fermeture : la journée entière
    expect(fermetureDuJour("2099-12-24", { ...r, ouverture: r.ouverture.map((o) => ({ ...o, midi: false })) })).toBe("fermeture exceptionnelle (Congés)");
    expect(ouverture("2099-12-24", "midi", r)).toEqual({ ouvert: true });
    expect(ouverture("2099-12-24", "soir", r)).toEqual({ ouvert: false, motif: "fermeture exceptionnelle (Congés)" });
    expect(creneaux("midi", r, "2099-12-24").length).toBeGreaterThan(0);
  });
  it("la phrase se lit comme on la dirait", () => {
    expect(fermetureEnClair({ ...conges, auService: "soir" })).toBe("Du 24 décembre, soir, au 4 janvier, soir");
    expect(fermetureEnClair(conges, "2099")).toBe("Du 24 décembre, soir, au 4 janvier 2100, midi");
    expect(fermetureEnClair({ du: "2099-12-24", duService: "soir", au: "2099-12-24", auService: "soir", motif: "" })).toBe("Le 24 décembre, soir seulement");
    expect(fermetureEnClair({ du: "2099-12-24", au: "2099-12-24", motif: "" })).toBe("Le 24 décembre, toute la journée");
    expect(fermetureEnClair(FERMETURE_VIDE)).toBe("");
  });
  it("en ligne : le midi se réserve, le soir non, et la date reste proposée", () => {
    const c: ContexteDispo = { plan: PLAN_BELLO_MIO, liste: [], reglages: lireReglages({ fermetures: [conges], enLigne: { ouvert: true, avanceMaxJours: null } }), maintenant: { jour: "2099-12-23", heure: "10:00" } };
    expect(repondre({ jour: "2099-12-24", heure: "20:00", couverts: 2 }, c)).toMatchObject({ refus: "ferme", message: "Le restaurant est fermé ce jour-là pour le service du soir." });
    expect(repondre({ jour: "2099-12-25", heure: "20:00", couverts: 2 }, c)).toMatchObject({ refus: "ferme", message: "Le restaurant est fermé à cette date." });
    expect(new Set(creneauxLibres("2099-12-24", 2, c).map((x) => x.service))).toEqual(new Set(["midi"]));
    const jours = joursProposables(c.reglages, c.maintenant);
    expect(jours).toContain("2099-12-24");
    expect(jours).not.toContain("2099-12-25");
  });
  it("aucun rappel « confirmez votre venue » pour un service fermé", () => {
    const c = { rappelActif: true, email: "essai@exemple.fr", origine: "telephone", statut: "confirmee", jour: "2099-12-24", maintenant: { jour: "2099-12-23" } };
    expect([doitRappeler(c), doitRappeler({ ...c, ferme: true })]).toEqual([true, false]);
  });
});

describe("fermetures : le cadre des réglages", () => {
  const ctx = { reglages: r, capacites: { salle: 40, pergolas: null, jardin: null } }, base = brouillonsDe(ctx);
  it("envoie les services, et contrôle avant l'envoi", () => {
    expect(corpsCadre("fermetures", base.fermetures, ctx)).toEqual({ reglages: { fermetures: r.fermetures } });
    expect(controlerCadre("fermetures", { fermetures: [{ ...conges, au: "2099-12-24", auService: "midi" }] }, ctx)).toMatch(/du soir au midi/);
  });
  it("un même jour ne reste pas du soir au midi quand on change un bout", () => {
    const jour: Fermeture = { du: "2099-12-24", duService: "midi", au: "2099-12-24", auService: "midi", motif: "" };
    expect(changerFermeture(jour, { duService: "soir" })).toMatchObject({ duService: "soir", auService: "soir" });
    expect(changerFermeture({ ...jour, duService: "soir", auService: "soir" }, { auService: "midi" })).toMatchObject({ duService: "midi", auService: "midi" });
    expect(changerFermeture(FERMETURE_VIDE, { du: "2099-12-24" })).toMatchObject({ du: "2099-12-24", au: "2099-12-24" });
  });
  it("une saisie gardée par l'ancienne version, sans services, n'est pas reprise", () => {
    const garder = (fermetures: Fermeture[]) => reprendreSaisie(texteSaisie({ brouillons: { fermetures: { fermetures } }, vus: { fermetures: null } }), base).brouillons.fermetures;
    expect(garder([{ du: "2099-12-24", au: "2099-12-26", motif: "" }])).toBeUndefined();
    expect(garder([{ ...conges, motif: "Travaux" }])).toBeTruthy();
  });
});
