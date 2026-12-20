import { describe, expect, it } from "vitest";
import { equipeDuJour, heuresParJour, presencesParSemaine, semainesDe, servicesPourboires, type PersonnePresence, type ShiftPresence } from "../planning/presences";

const shift = (o: Partial<ShiftPresence>): ShiftPresence => ({
  id: "s", employe_id: "e1", poste_id: null, date: "2026-12-14", heure_debut: "10:00:00", heure_fin: "14:30:00", pause_minutes: 30, statut: "publié",
  heures_reelles_debut: null, heures_reelles_fin: null, pause_reelle_minutes: null, repas: null, ...o,
});
const personnes = new Map<string, PersonnePresence>([
  ["e1", { id: "e1", prenom: "jacques", nom: "Tessier", equipe: "Cuisine", heuresContrat: 39 }],
  ["e2", { id: "e2", prenom: "Juliette", nom: "Duteil", equipe: "Salle", heuresContrat: 35 }],
]);

describe("présences tirées du planning de l'appli", () => {
  it("équipe du jour : services publiés du jour, triés, sans les brouillons", () => {
    const r = equipeDuJour([
      shift({ id: "a", employe_id: "e2", heure_debut: "18:00:00", heure_fin: "23:00:00", poste_id: "q1" }),
      shift({ id: "b" }),
      shift({ id: "c", statut: "brouillon" }),
      shift({ id: "d", date: "2026-12-15" }),
    ], "2026-12-14", personnes, new Map([["q1", "Bar"]]));
    expect(r).toEqual([
      { employe: "Jacques TESSIER", debut: "10:00", fin: "14:30", poste: "Cuisine" },
      { employe: "Juliette DUTEIL", debut: "18:00", fin: "23:00", poste: "Bar" },
    ]);
  });

  it("heures par jour : planifié net, par équipe, brouillons écartés", () => {
    const r = heuresParJour([shift({ id: "a" }), shift({ id: "b", employe_id: "e2", pause_minutes: 0 }), shift({ id: "c", statut: "brouillon" })], personnes);
    expect(r).toEqual([{ date: "2026-12-14", heures: 8.5, shifts: 2, par_equipe: { Cuisine: 4, Salle: 4.5 }, personnes: 2 }]);
  });

  it("pourboires : un service validé ou pointé prouve la présence", () => {
    const r = servicesPourboires([shift({ id: "a" }), shift({ id: "b", statut: "validé" }), shift({ id: "c" }), shift({ id: "d", statut: "brouillon" })], new Set(["c"]));
    expect(r.map((x) => x.pointe)).toEqual([false, true, true]);
    expect(r[0]).toMatchObject({ employeId: "e1", date: "2026-12-14", minutes: 240 });
  });

  it("semaine : planifié sur toute la semaine, travaillé au réel jusqu'à la veille", () => {
    const r = presencesParSemaine([
      shift({ id: "a", statut: "validé", heures_reelles_debut: "10:00:00", heures_reelles_fin: "15:30:00", pause_reelle_minutes: 30 }), // lundi : 4 h prévues, 5 h faites
      shift({ id: "b", date: "2026-12-15", repas: ["avantage_nature", "avantage_nature"] }),
      shift({ id: "c", date: "2026-12-18" }), // après la veille : planifié seulement
      shift({ id: "d", date: "2026-12-16", statut: "brouillon" }),
    ], personnes, "2026-12-16");
    expect(r).toEqual([{
      periode_debut: "2026-12-14", periode_fin: "2026-12-20", combo_nom: "jacques Tessier", equipe: "Cuisine", employe_id: "e1", matched: true,
      heures_planifiees: 12, heures_travaillees: 9, heures_contrat: 39, nb_repas: 3, nb_jours_travailles: 2, ecart_total: -3,
    }]);
  });

  it("une semaine appartient à la période quand son dimanche y tombe", () => {
    expect(semainesDe("2026-12-01", "2026-12-31")).toEqual(["2026-11-30", "2026-12-07", "2026-12-14", "2026-12-21"]);
    expect(semainesDe("2026-12-14", "2026-12-20")).toEqual(["2026-12-14"]);
  });
});
