import { describe, expect, it } from "vitest";
import { estJour } from "@/lib/reservations";
import { afficherTelephone, couvertsParCreneau, creneaux, fermetureDu, jourFerme, lireReglages, ouverture, reglagesDefaut, decalerJour, lireHeure, normaliserTelephone, semaineDe, serviceDe, totalService, trier, validerSaisie, type Reservation } from "@/lib/reservations";

const resa = (p: Partial<Reservation>): Reservation => ({
  id: "x", jour: "2026-12-23", heure: "12:30", service: "midi", couverts: 2, nom: "Martin", telephone: null, email: null,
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
    expect(totalService(liste, "midi")).toEqual({ reservations: 3, couverts: 11, attendus: 9, arrives: 2, salle: 9, jardin: 2 });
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
    expect(r.fermetures).toEqual([{ du: "2026-12-24", au: "2026-12-25", motif: "" }, { du: "2027-02-01", au: "2027-02-14", motif: "Congés" }]);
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
    expect(fermetureDu("2026-12-26", r)).toBeNull();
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
