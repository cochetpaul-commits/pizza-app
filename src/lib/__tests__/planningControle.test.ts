import { describe, it, expect } from "vitest";
import { serviceDe, arrondir5, normaliserPointeuse, dureeReelle, ecartPointe, etatControle, heureParis, pointesParShift, reelPropose, reelValide } from "@/lib/planning/controle";
import type { ShiftPlan } from "@/lib/planning/semaine";

const s = (plus: Partial<ShiftPlan> = {}): ShiftPlan => ({ id: "s1", employe_id: "e", poste_id: null, date: "2026-12-18", heure_debut: "09:30:00", heure_fin: "14:30:00", pause_minutes: 30, note: null, statut: "publié", ...plus } as ShiftPlan);

describe("contrôle du jour", () => {
  it("lit les pointages à l'heure de Paris, première arrivée et dernier départ", () => {
    expect(heureParis("2026-12-18T08:17:00Z")).toBe("09:17");
    expect(heureParis("2026-07-01T08:17:00Z")).toBe("10:17");
    const p = pointesParShift([
      { shift_id: "s1", type: "depart", horodatage: "2026-12-18T13:42:00Z" }, { shift_id: "s1", type: "arrivee", horodatage: "2026-12-18T08:17:00Z" },
      { shift_id: "s1", type: "arrivee", horodatage: "2026-12-18T08:20:00Z" }, { shift_id: null, type: "arrivee", horodatage: "2026-12-18T08:00:00Z" },
    ]);
    expect(p.get("s1")).toEqual({ arrivee: "09:17", depart: "14:42" });
    expect(p.size).toBe(1);
  });
  it("propose l'heure prévue pour une arrivée en avance, l'heure pointée pour un retard et pour le départ", () => {
    expect(reelPropose(s(), { arrivee: "09:17", depart: "14:42" })).toEqual({ debut: "09:30", fin: "14:42", pause: 30, origine: "pointage" });
    expect(reelPropose(s(), { arrivee: "09:48", depart: null })).toEqual({ debut: "09:48", fin: "14:30", pause: 30, origine: "pointage" });
    expect(reelPropose(s(), undefined)).toEqual({ debut: "09:30", fin: "14:30", pause: 30, origine: "planning" });
  });
  it("applique la tolérance d'arrivée et l'arrondi aux 5 minutes des réglages", () => {
    const r = { tolerance: 10, arrondi5: true };
    expect(reelPropose(s(), { arrivee: "09:38", depart: "14:42" }, r)).toEqual({ debut: "09:30", fin: "14:40", pause: 30, origine: "pointage" });
    expect(reelPropose(s(), { arrivee: "09:48", depart: "14:43" }, r)).toEqual({ debut: "09:50", fin: "14:45", pause: 30, origine: "pointage" });
    expect(reelPropose(s(), { arrivee: "09:38", depart: null }, { tolerance: 5, arrondi5: false }).debut).toBe("09:38");
    expect(arrondir5("23:58")).toBe("00:00");
    expect(normaliserPointeuse({ tolerance: 45, arrondi5: "oui" })).toMatchObject({ tolerance: 20, arrondi5: false });
    expect(normaliserPointeuse(null)).toEqual({ tolerance: 0, arrondi5: false, sansService: false, repasDefaut: false, debutSoir: 16, commentaireRetard: false });
    expect(normaliserPointeuse({ sansService: true, repasDefaut: true, debutSoir: 17 })).toMatchObject({ sansService: true, repasDefaut: true, debutSoir: 17 });
    expect(normaliserPointeuse({ debutSoir: 9 }).debutSoir).toBe(16);
    expect(serviceDe("15:30:00", 16)).toBe("midi");
    expect(serviceDe("16:00:00", 16)).toBe("soir");
  });
  it("garde les heures d'un service déjà validé", () => {
    expect(reelPropose(s({ statut: "validé", heures_reelles_debut: "09:30:00", heures_reelles_fin: "15:00:00", pause_reelle_minutes: 20 }), { arrivee: "09:00", depart: "14:00" })).toEqual({ debut: "09:30", fin: "15:00", pause: 20, origine: "valide" });
  });
  it("calcule la durée retenue, y compris après minuit", () => {
    expect(dureeReelle({ debut: "09:30", fin: "14:42", pause: 30 })).toBe(4.7);
    expect(dureeReelle({ debut: "18:00", fin: "00:30", pause: 0 })).toBe(6.5);
    expect(reelValide({ debut: "09:30", fin: "09:30", pause: 0 })).toBe(false);
    expect(reelValide({ debut: "09:30", fin: "10:00", pause: 45 })).toBe(false);
    expect(reelValide({ debut: "9h30", fin: "10:00", pause: 0 })).toBe(false);
  });
  it("donne l'état du service selon l'heure", () => {
    expect(etatControle(s(), "2026-12-18", "08:00")).toBe("a_venir");
    expect(etatControle(s(), "2026-12-18", "11:00")).toBe("en_cours");
    expect(etatControle(s(), "2026-12-18", "15:00")).toBe("a_traiter");
    expect(etatControle(s(), "2026-12-19", "07:00")).toBe("a_traiter");
    expect(etatControle(s({ heure_debut: "18:00", heure_fin: "00:30" }), "2026-12-18", "23:50")).toBe("en_cours");
    expect(etatControle(s({ statut: "validé" }), "2026-12-18", "08:00")).toBe("valide");
    expect(ecartPointe("09:17", "09:30:00")).toBe(-13);
    expect(ecartPointe(null, "09:30")).toBeNull();
  });
});
