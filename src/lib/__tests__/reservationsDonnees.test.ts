import { describe, expect, it } from "vitest";
import {
  CONTACT_REFUSE, DUREE_REFUSEE, donneesDefaut, dureeLisible, fichesAEffacer, fusionnerDonnees, informationComplete, jourLimite, lireDonnees, lireInformation, texteInformation,
} from "@/lib/reservationsDonnees";
import { cadresChanges, lireReglages, reglagesDefaut } from "@/lib/reservations";
import { brouillonsDe, controlerCadre, corpsCadre, sujetsVisibles } from "@/lib/reservationsReglages";

const PLACES = { salle: 40, pergolas: 0, jardin: 20 };

describe("les données des clients : réglages", () => {
  it("au départ : rien de saisi, trois ans, et aucun effacement", () => {
    expect(donneesDefaut()).toEqual({ responsable: "", contact: "", dureeMois: 36, purge: false });
    expect(lireReglages(null).donnees).toEqual(donneesDefaut());
    expect(informationComplete(donneesDefaut())).toBe(false);
  });
  it("seul un vrai franc allume l'effacement ; ce qui est illisible reprend sa valeur de départ", () => {
    expect(lireDonnees({ purge: "true", dureeMois: 3, contact: "pas une adresse", responsable: "  Société  d'essai <b> " })).toEqual({ responsable: "Société d'essai b", contact: "", dureeMois: 36, purge: false });
    expect(lireDonnees({ purge: true, dureeMois: 60, contact: "donnees@exemple.fr", responsable: "Société d'essai" })).toEqual({ responsable: "Société d'essai", contact: "donnees@exemple.fr", dureeMois: 60, purge: true });
  });
  it("un enregistrement partiel garde le reste, une adresse ou une durée de travers est refusée", () => {
    const avant = lireDonnees({ responsable: "Société d'essai", contact: "donnees@exemple.fr", dureeMois: 36 });
    expect(fusionnerDonnees(avant, undefined)).toEqual({ valeur: avant });
    expect(fusionnerDonnees(avant, { purge: true })).toEqual({ valeur: { ...avant, purge: true } });
    expect(fusionnerDonnees(avant, { contact: "x" })).toEqual({ erreur: CONTACT_REFUSE });
    for (const d of [6, 121, 36.5, "36", null]) expect(fusionnerDonnees(avant, { dureeMois: d })).toEqual({ erreur: DUREE_REFUSEE });
    expect(fusionnerDonnees(avant, { contact: "" })).toEqual({ valeur: { ...avant, contact: "" } });
  });
  it("le cadre « Données des clients » : dans « Fichier clients », direction seulement, daté quand il change", () => {
    expect(sujetsVisibles(false).some((s) => s.cadres.includes("donnees"))).toBe(false);
    expect(sujetsVisibles(true).find((s) => s.cadres.includes("donnees"))?.cle).toBe("clients");
    const avant = reglagesDefaut(), ctx = { reglages: avant, capacites: PLACES }, b = brouillonsDe(ctx).donnees;
    expect(b).toEqual({ responsable: "", contact: "", purge: false, ans: "3" });
    expect(controlerCadre("donnees", { ...b, ans: "0" }, ctx)).toBe(DUREE_REFUSEE);
    expect(controlerCadre("donnees", { ...b, contact: "a@b" }, ctx)).toBe(CONTACT_REFUSE);
    expect(controlerCadre("donnees", { ...b, ans: "5", contact: " donnees@exemple.fr " }, ctx)).toBeNull();
    expect(corpsCadre("donnees", { ...b, ans: "5", responsable: " Société d'essai " }, ctx)).toEqual({ reglages: { donnees: { responsable: "Société d'essai", contact: "", dureeMois: 60, purge: false } } });
    expect(cadresChanges(avant, { ...avant, donnees: { ...avant.donnees, purge: true } }, PLACES, PLACES)).toEqual(["donnees"]);
  });
});

describe("la durée de conservation", () => {
  it("le jour limite recule de la durée, sans jamais descendre sous un an", () => {
    expect(jourLimite("2030-01-15", 36)).toBe("2027-01-15");
    expect(jourLimite("2030-03-31", 13)).toBe("2029-02-28");
    expect(jourLimite("2028-02-29", 12)).toBe("2027-02-28");
    for (const d of [0, 1, 11, NaN, -5]) expect(jourLimite("2030-06-10", d) <= "2029-06-10").toBe(true);
  });
  it("dit la durée en clair", () => {
    expect([12, 18, 24, 36, 30].map(dureeLisible)).toEqual(["1 an", "18 mois", "2 ans", "3 ans", "2 ans et 6 mois"]);
  });
  it("une fiche ne s'efface que sans réservation récente, et ni créée, ni modifiée, ni importée depuis la limite", () => {
    const vieux = "2026-01-10T10:00:00Z", recent = "2027-06-01T10:00:00Z", limite = "2027-01-15";
    const fiches = [
      { id: "ancienne", created_at: vieux, updated_at: vieux, importe_le: null },
      { id: "revenue", created_at: vieux, updated_at: vieux, importe_le: null },
      { id: "modifiee", created_at: vieux, updated_at: recent, importe_le: null },
      { id: "importee", created_at: vieux, updated_at: vieux, importe_le: recent },
      { id: "nouvelle", created_at: recent, updated_at: recent, importe_le: null },
      { id: "du-jour-limite", created_at: "2027-01-15T00:00:00Z", updated_at: "2027-01-15T00:00:00Z", importe_le: null },
    ];
    expect(fichesAEffacer(fiches, new Set(["revenue"]), limite)).toEqual(["ancienne"]);
  });
});

describe("l'information donnée au client", () => {
  const i = { responsable: "Société d'essai", contact: "donnees@exemple.fr", dureeMois: 36, appels: true };
  it("dit qui, pourquoi, combien de temps, et où écrire", () => {
    const t = texteInformation("Le Restaurant", i), tout = t.map((p) => `${p.titre} ${p.texte}`).join(" ");
    expect(t.map((p) => p.titre)).toEqual(["Qui garde vos données", "Ce que nous gardons, et pourquoi", "Quand vous nous appelez", "Qui les voit", "Combien de temps", "Vos droits"]);
    for (const mot of ["Société d'essai", "Le Restaurant", "3 ans", "14 jours", "donnees@exemple.fr", "CNIL"]) expect(tout).toContain(mot);
  });
  it("sans téléphone branché, pas de ligne sur les appels", () => {
    expect(texteInformation("", { ...i, appels: false }).some((p) => p.titre === "Quand vous nous appelez")).toBe(false);
  });
  it("relue par la page : rien si elle est incomplète", () => {
    expect(lireInformation(i)).toEqual(i);
    for (const x of [null, {}, { ...i, responsable: " " }, { ...i, contact: "x" }]) expect(lireInformation(x)).toBeNull();
    expect(lireInformation({ ...i, dureeMois: "x", appels: undefined })).toEqual({ ...i, dureeMois: 36, appels: true });
  });
});
