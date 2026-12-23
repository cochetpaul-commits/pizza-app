import { describe, it, expect } from "vitest";
import { bornesMois, debutDonnees, fichierSilae, normaliserCodes, semainesCloses, valeurSilae, variablesPaie } from "@/lib/planning/exportPaie";
import type { ShiftPlan } from "@/lib/planning/semaine";

let n = 0;
const s = (date: string, debut: string, fin: string, plus: Partial<ShiftPlan> = {}): ShiftPlan => ({ id: `s${++n}`, employe_id: "e", poste_id: null, date, heure_debut: debut, heure_fin: fin, pause_minutes: 0, note: null, statut: "validé", ...plus } as ShiftPlan);
const jour = (lundi: string, k: number) => { const d = new Date(`${lundi}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + k); return d.toISOString().slice(0, 10); };
/** Cinq jours, deux services par jour, pour un total hebdomadaire donné (en minutes). */
const semaine = (lundi: string, minutes: number) => [0, 1, 2, 3, 4].flatMap((k) => {
  const soir = Math.round(minutes / 5) - 240 + (k === 4 ? minutes - Math.round(minutes / 5) * 5 : 0);
  return [s(jour(lundi, k), "10:00", "14:00"), s(jour(lundi, k), "18:00", `${String(18 + Math.floor(soir / 60)).padStart(2, "0")}:${String(soir % 60).padStart(2, "0")}`)];
});
const FERMES = new Set([0, 6]);
const base = { du: "2026-12-01", au: "2026-12-11", codes: normaliserCodes(null), fermes: FERMES, absences: [] };

describe("variables de paie, au format du fichier SILAE de Combo", () => {
  it("ne compte que les semaines qui se terminent dans la période", () => {
    expect(bornesMois("2026-12")).toEqual({ debut: "2026-12-01", fin: "2026-12-31" });
    // du 1er au 11 décembre : la semaine du 30/11 se termine le 6, celle du 7 se termine le 13 (hors période)
    expect(semainesCloses("2026-12-01", "2026-12-11").map((x) => x.lundi)).toEqual(["2026-11-30"]);
    expect(debutDonnees("2026-12-01", "2026-12-11")).toBe("2026-11-30");
    expect(semainesCloses("2026-12-01", "2026-12-31").map((x) => x.lundi)).toEqual(["2026-11-30", "2026-12-07", "2026-12-14", "2026-12-21"]);
  });
  it("retrouve l'export Combo d'un 35 h : 38 h 40 puis 38 h 25 → 3,67 h à 10 %, la seconde semaine attend", () => {
    const shifts = [...semaine("2026-11-30", 2320), ...semaine("2026-12-07", 2305)];
    const v = variablesPaie({ ...base, employe: { id: "e", nom: "Rémy Ghestin", matricule: "32" }, contrat: { type: "CDI", heures_semaine: 35, convention: "HCR_1979", present: true, jours_semaine: 5 }, shifts });
    expect(v.hs10).toBe(3.67); expect(v.hs20).toBe(0); expect(v.manquantes).toBe(0);
    expect(v.jours).toBe(9); expect(v.repas).toBe(18); expect(v.repasEstimes).toBe(true);
    expect(v.lignes.map((l) => `${l.matricule};${l.code};${l.valeur}`)).toEqual(["00032;EV-A01;18", "00032;HS-HS10;3.67", "00032;Nombre total de jours travailles;9", `00032;Heures travaillees;${valeurSilae(v.heures)}`]);
    expect(v.lignes[0]).toMatchObject({ date_debut: "01/12/2026", date_fin: "11/12/2026" });
  });
  it("au-delà d'un contrat de 39 h, les heures partent à 20 %", () => {
    const v = variablesPaie({ ...base, employe: { id: "e", nom: "Gwendal Barbot", matricule: "46" }, contrat: { type: "CDI", heures_semaine: 39, convention: "HCR_1979", present: true }, shifts: semaine("2026-11-30", 2370) });
    expect(v.hs20).toBe(0.5); expect(v.hs10).toBe(0);
    expect(v.lignes.find((l) => l.code === "HS-HS20")?.valeur).toBe("0.5");
  });
  it("sous le contrat, compte des heures manquantes, sans les compenser avec une autre semaine", () => {
    const v = variablesPaie({ ...base, au: "2026-12-13", employe: { id: "e", nom: "Jacques Tessier", matricule: "1" }, contrat: { type: "CDI", heures_semaine: 43, convention: "HCR_1979", present: true }, shifts: [...semaine("2026-11-30", 2520), ...semaine("2026-12-07", 2640)] });
    expect(v.manquantes).toBe(1); // 42 h la première semaine
    expect(v.hs50).toBe(1); // 44 h la seconde
    expect(v.lignes.find((l) => l.code === "Heures manquantes au contrat")?.valeur).toBe("1");
  });
  it("les heures d'absence comblent le contrat ; le congé payé sort en jours sous AB-300", () => {
    // 32 h 25 travaillées + une demi-journée de congé comptée 4 h 15 par Combo = 36 h 40 → 2,33 h manquantes sur 39 h
    const v = variablesPaie({ ...base, employe: { id: "e", nom: "Ebrima Jallow", matricule: "43" }, contrat: { type: "CDI", heures_semaine: 39, convention: "HCR_1979", present: true, jours_semaine: 5 }, shifts: semaine("2026-11-30", 1945),
      absences: [{ type: "CP", date_debut: "2026-12-03", date_fin: "2026-12-03", nb_jours: 0.5, heures: 4.25 }] });
    expect(v.manquantes).toBe(2.33);
    expect(v.lignes.at(-1)).toEqual({ matricule: "00043", code: "AB-300", valeur: "0.5", date_debut: "03/12/2026", date_fin: "03/12/2026" });
  });
  it("prend les heures réelles d'un service validé, les heures prévues sinon, et le signale", () => {
    const v = variablesPaie({ ...base, employe: { id: "e", nom: "X", matricule: "9" }, contrat: { type: "CDI", heures_semaine: 39, convention: "HCR_1979", present: true }, shifts: [
      s("2026-12-07", "09:00", "17:00", { heures_reelles_debut: "09:00", heures_reelles_fin: "17:30", pause_reelle_minutes: 30 }), s("2026-12-08", "09:00", "17:00", { statut: "publié", pause_minutes: 30 }),
    ] });
    expect(v.heures).toBe(15.5);
    expect(v.points.some((x) => x.includes("1 service non validé"))).toBe(true);
  });
  it("compte les repas saisis quand il y en a, et sort les autres absences en heures", () => {
    const v = variablesPaie({ ...base, employe: { id: "e", nom: "X", matricule: "9" }, contrat: { type: "CDI", heures_semaine: 35, convention: "HCR_1979", present: true, jours_semaine: 5 },
      shifts: [s("2026-12-07", "09:00", "17:00", { repas: ["AN"] }), s("2026-12-08", "09:00", "17:00", { repas: ["AN", "TR"] }), s("2026-12-09", "09:00", "17:00")],
      absences: [{ type: "maladie", date_debut: "2026-11-27", date_fin: "2026-12-02" }, { type: "formation", date_debut: "2026-12-10", date_fin: "2026-12-10" }] });
    expect(v.repas).toBe(2); expect(v.autresRepas).toBe(1); expect(v.repasEstimes).toBe(false);
    expect(v.absences.map((a) => `${a.type} ${a.du}>${a.au} ${a.valeur} ${a.unite}`)).toEqual(["maladie 2026-12-01>2026-12-02 14 heures", "formation 2026-12-10>2026-12-10 7 heures"]);
    expect(v.lignes.some((l) => l.code.startsWith("AB-"))).toBe(false);
    expect(v.points.some((x) => x.includes("sans code SILAE"))).toBe(true);
  });
  it("laisse hors du fichier une personne sans matricule, et écrit le fichier comme Combo", () => {
    const sans = variablesPaie({ ...base, employe: { id: "e", nom: "Juliette Duteil", matricule: null }, contrat: { type: "CDD", heures_semaine: 35, convention: "HCR_1979", present: true }, shifts: semaine("2026-11-30", 2330) });
    expect(sans.lignes).toEqual([]); expect(sans.hs10).toBe(3.83);
    const avec = variablesPaie({ ...base, employe: { id: "e", nom: "Théo", matricule: "00045" }, contrat: { type: "CDI", heures_semaine: 39, convention: "HCR_1979", present: true }, shifts: semaine("2026-11-30", 2310) });
    const f = fichierSilae([sans, avec]).split("\n");
    expect(f[0]).toBe("Matricule;Code;Valeur;Date debut;Date fin");
    expect(f[2]).toBe("00045;Heures manquantes au contrat;0.5;01/12/2026;11/12/2026");
    expect(f.at(-1)).toBe("");
  });
  it("ne compte ni heures supplémentaires ni heures manquantes au forfait jour", () => {
    const v = variablesPaie({ ...base, employe: { id: "e", nom: "Gérant", matricule: "7" }, contrat: { type: "CDI", heures_semaine: 39, convention: "HCR_1979", present: true, forfait: true }, shifts: semaine("2026-11-30", 1700) });
    expect(v.manquantes).toBe(0); expect(v.hs10 + v.hs20 + v.hs50).toBe(0); expect(v.jours).toBe(4);
  });
  it("lit les codes enregistrés par-dessus celui par défaut", () => {
    expect(normaliserCodes({ maladie: "AB-200", CP: "" })).toEqual({ maladie: "AB-200" });
    expect(valeurSilae(17)).toBe("17"); expect(valeurSilae(4.3433)).toBe("4.34");
  });
  it("heures mises en repos compensateur : retirées des heures à payer et du fichier, bornées à celles de la période", () => {
    const shifts = [...semaine("2026-11-30", 2320)];
    const contrat = { type: "CDI" as const, heures_semaine: 35, convention: "HCR_1979" as const, present: true, jours_semaine: 5 };
    const sans = variablesPaie({ ...base, employe: { id: "e", nom: "Rémy Ghestin", matricule: "32" }, contrat, shifts });
    expect(sans.hs10).toBe(3.67); expect(sans.creditRepos).toBe(0);
    const avec = variablesPaie({ ...base, employe: { id: "e", nom: "Rémy Ghestin", matricule: "32" }, contrat, shifts, enRepos: { hs10: 2, hs50: 5 } });
    expect(avec.hs10).toBe(1.67); expect(avec.enRepos).toEqual({ hs10: 2, hs20: 0, hs25: 0, hs50: 0 });
    expect(avec.creditRepos).toBe(2.2);
    expect(avec.lignes.find((l) => l.code === "HS-HS10")?.valeur).toBe("1.67");
    expect(avec.points.some((x) => x.includes("repos compensateur"))).toBe(true);
    const tout = variablesPaie({ ...base, employe: { id: "e", nom: "Rémy Ghestin", matricule: "32" }, contrat, shifts, enRepos: { hs10: 99 } });
    expect(tout.hs10).toBe(0); expect(tout.enRepos?.hs10).toBe(3.67);
    expect(tout.lignes.some((l) => l.code === "HS-HS10")).toBe(false);
  });
});
