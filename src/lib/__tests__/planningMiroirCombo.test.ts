import { describe, expect, it } from "vitest";
import { heureParis, nomEtiquette, planMiroir, trouverEmploye, versLigne, type EmployeMiroir, type ShiftCombo, type ShiftExistant, type ValeursMiroir } from "../planning/miroirCombo";

const shift = (o: Partial<ShiftCombo> = {}): ShiftCombo => ({
  id: "c1", contract_id: "k1", starts_at: "2026-12-17T18:00:00.000+01:00", ends_at: "2026-12-17T22:30:00.000+01:00", break_duration: 30, note: "",
  firstname: "théo", lastname: "poulard", employee_number: "00045", team_name: "Cuisine", label_name: "Chaud 🍝", date: "2026-12-17",
  real_starts_at: "2026-12-17T18:00:00.000+01:00", real_ends_at: "2026-12-17T22:50:00.000+01:00", real_break_duration: 30, ...o,
});
const emps: EmployeMiroir[] = [
  { id: "theo", prenom: "Théo", nom: "POULARD", matricule: "00045", combo_contract_id: "k1" },
  { id: "val", prenom: "Valentine", nom: "SOTÈS DU CASTEL", matricule: null, combo_contract_id: null },
  { id: "jac", prenom: "Jacques", nom: "TESSIER", matricule: "00001", combo_contract_id: null },
];

describe("recopie du planning Combo", () => {
  it("lit les heures à l'heure de Paris, été comme hiver", () => {
    expect(heureParis("2026-12-17T18:00:00.000+01:00")).toBe("18:00:00");
    expect(heureParis("2026-07-14T22:30:00.000Z")).toBe("00:30:00");
    expect(heureParis("2026-12-17T23:00:00.000Z")).toBe("00:00:00");
  });

  it("retire les émojis des étiquettes", () => {
    expect(nomEtiquette("Chaud 🍝")).toBe("Chaud");
    expect(nomEtiquette("Froid 🥗🍰")).toBe("Froid");
    expect(nomEtiquette("Salle O. 🤵🏼‍♀️🤵🏽")).toBe("Salle O.");
    expect(nomEtiquette("🍕")).toBeNull();
    expect(nomEtiquette(null)).toBeNull();
  });

  it("retrouve la fiche par le contrat Combo, le matricule, puis le nom", () => {
    expect(trouverEmploye(shift(), emps)).toBe("theo");
    expect(trouverEmploye(shift({ contract_id: "autre", employee_number: "00001", firstname: "J", lastname: "T" }), emps)).toBe("jac");
    expect(trouverEmploye(shift({ contract_id: null, employee_number: null, firstname: "valentine", lastname: "Sotes du Castel" }), emps)).toBe("val");
    expect(trouverEmploye(shift({ contract_id: null, employee_number: null, firstname: "Inconnu", lastname: "Personne" }), emps)).toBeNull();
  });

  it("un service passé est validé avec ses horaires réels, un service à venir est publié", () => {
    const passe = versLigne(shift(), "theo", "2026-12-18");
    expect(passe).toMatchObject({ combo_id: "c1", date: "2026-12-17", heure_debut: "18:00:00", heure_fin: "22:30:00", pause_minutes: 30, note: null, statut: "validé", heures_reelles_debut: "18:00:00", heures_reelles_fin: "22:50:00", pause_reelle_minutes: 30, etiquette: "Chaud", equipe: "Cuisine" });
    const jour = versLigne(shift(), "theo", "2026-12-17");
    expect(jour).toMatchObject({ statut: "publié", heures_reelles_debut: null, heures_reelles_fin: null, pause_reelle_minutes: null });
  });

  it("garde les heures pointées dans l'appli quand Combo n'en porte pas", () => {
    const l: ValeursMiroir = { combo_id: "c1", employe_id: "theo", poste_id: "q1", date: "2026-12-18", heure_debut: "18:00:00", heure_fin: "22:30:00", pause_minutes: 30, note: null, statut: "publié", heures_reelles_debut: null, heures_reelles_fin: null, pause_reelle_minutes: null };
    const e: ShiftExistant = { id: "s1", combo_id: "c1", employe_id: "theo", poste_id: "q1", date: "2026-12-18", heure_debut: "18:00:00", heure_fin: "22:30:00", pause_minutes: 30, note: null, statut: "publié", heures_reelles_debut: "17:55", heures_reelles_fin: null, pause_reelle_minutes: null };
    expect(planMiroir([l], [e]).misesAJour).toEqual([]);
    const change = planMiroir([{ ...l, heure_fin: "23:00:00" }], [e]).misesAJour;
    expect(change[0].valeurs).toMatchObject({ heure_fin: "23:00:00", heures_reelles_debut: "17:55:00", heures_reelles_fin: null });
    // Combo a ses propres heures réelles : elles font foi
    const combo = planMiroir([{ ...l, statut: "validé", heures_reelles_debut: "18:00:00", heures_reelles_fin: "22:40:00", pause_reelle_minutes: 30 }], [e]).misesAJour;
    expect(combo[0].valeurs).toMatchObject({ heures_reelles_debut: "18:00:00", statut: "validé" });
  });
  it("n'écrit que ce qui a changé, et retire ce qui a disparu de Combo", () => {
    const valeurs = (o: Partial<ValeursMiroir> = {}): ValeursMiroir => ({ combo_id: "c1", employe_id: "theo", poste_id: "q1", date: "2026-12-17", heure_debut: "18:00:00", heure_fin: "22:30:00", pause_minutes: 30, note: null, statut: "validé", heures_reelles_debut: "18:00:00", heures_reelles_fin: "22:50:00", pause_reelle_minutes: 30, ...o });
    const existant = (o: Partial<ShiftExistant> = {}): ShiftExistant => ({ id: "s1", combo_id: "c1", employe_id: "theo", poste_id: "q1", date: "2026-12-17", heure_debut: "18:00:00", heure_fin: "22:30:00", pause_minutes: 30, note: null, statut: "validé", heures_reelles_debut: "18:00:00", heures_reelles_fin: "22:50:00", pause_reelle_minutes: 30, ...o });
    expect(planMiroir([valeurs()], [existant()])).toEqual({ insertions: [], misesAJour: [], suppressions: [] });
    const plan = planMiroir([valeurs({ heure_fin: "23:00:00" }), valeurs({ combo_id: "c2" }), valeurs({ combo_id: "c2" })], [existant(), existant({ id: "s9", combo_id: "c9" })]);
    expect(plan.misesAJour.map((m) => m.id)).toEqual(["s1"]);
    expect(plan.insertions.map((i) => i.combo_id)).toEqual(["c2"]);
    expect(plan.suppressions).toEqual(["s9"]);
  });
});
