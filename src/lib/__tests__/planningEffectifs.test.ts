import { describe, expect, it } from "vitest";
import { creneaux, effectifs, libelleCreneau, pic, plageJour, presentSur } from "@/lib/planning/effectifs";

const s = (debut: string, fin: string, pauses: { debut: string; fin: string }[] = []) => ({ heure_debut: `${debut}:00`, heure_fin: `${fin}:00`, pauses });

describe("planning : effectifs par demi-heure", () => {
  it("cale la plage sur la demi-heure, du premier début au dernier départ", () => {
    expect(plageJour([])).toBeNull();
    const p = plageJour([s("09:45", "14:15"), s("18:00", "23:10")]);
    expect(p).toEqual({ debut: 570, fin: 1410 });
    expect(creneaux(p).length).toBe(28);
    expect(creneaux(null)).toEqual([]);
  });
  it("suit un service qui passe minuit", () => {
    const p = plageJour([s("18:30", "00:30")]);
    expect(p).toEqual({ debut: 1110, fin: 1470 });
    expect(presentSur(s("18:30", "00:30"), 1440)).toBe(true);
    expect(libelleCreneau(1440)).toBe("0 h");
    expect(libelleCreneau(570)).toBe("9 h 30");
  });
  it("compte une personne dès quinze minutes de travail dans le créneau", () => {
    expect(presentSur(s("09:45", "14:15"), 570)).toBe(true);
    expect(presentSur(s("09:50", "14:15"), 570)).toBe(false);
    expect(presentSur(s("09:30", "14:10"), 840)).toBe(false);
    expect(presentSur(s("09:30", "14:15"), 840)).toBe(true);
  });
  it("retire une pause horodatée", () => {
    const x = s("09:00", "17:00", [{ debut: "13:00", fin: "13:30" }]);
    expect(presentSur(x, 780)).toBe(false);
    expect(presentSur(x, 810)).toBe(true);
  });
  it("compte chaque personne une fois, même en coupure, et trouve le pic", () => {
    const personnes = [[s("10:00", "14:30"), s("18:00", "23:00")], [s("09:30", "14:30")], [s("18:00", "23:00")]];
    const d = creneaux(plageJour(personnes.flat()));
    const c = effectifs(personnes, d);
    expect(c[0]).toBe(1);
    expect(c[d.indexOf(600)]).toBe(2);
    expect(c[d.indexOf(900)]).toBe(0);
    expect(c[d.indexOf(1080)]).toBe(2);
    expect(pic(c, d)).toEqual({ effectif: 2, heure: "10 h" });
    expect(pic([0, 0], [600, 630])).toBeNull();
  });
});
