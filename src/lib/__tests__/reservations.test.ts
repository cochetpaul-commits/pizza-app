import { describe, expect, it } from "vitest";
import { afficherTelephone, creneaux, decalerJour, lireHeure, normaliserTelephone, semaineDe, serviceDe, totalService, trier, validerSaisie, type Reservation } from "@/lib/reservations";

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
});
