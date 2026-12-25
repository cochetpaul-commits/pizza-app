import { describe, expect, it } from "vitest";
import { ALERTES_DEFAUT, alertesPersonne, normaliserAlertes, type ServiceAlerte } from "@/lib/planning/alertes";

const s = (date: string, debut: string, fin: string, pause = 30): ServiceAlerte => ({ date, heure_debut: debut, heure_fin: fin, pause_minutes: pause });
const types = (l: { type: string }[]) => l.map((a) => a.type).sort();

describe("planning : alertes réglables", () => {
  it("reprend les seuils par défaut et borne les valeurs enregistrées", () => {
    expect(ALERTES_DEFAUT.amplitude).toEqual({ actif: true, seuil: 13, bloquante: false });
    expect(ALERTES_DEFAUT.journee.seuil).toBe(11);
    const r = normaliserAlertes({ amplitude: { seuil: 99, bloquante: true }, repos: { actif: false }, pause: { seuil: "x" } });
    expect(r.amplitude).toEqual({ actif: true, seuil: 16, bloquante: true });
    expect(r.repos.actif).toBe(false);
    expect(r.pause.seuil).toBe(6);
    expect(normaliserAlertes(null)).toEqual(ALERTES_DEFAUT);
  });
  it("ne signale rien sur une journée ordinaire en coupure", () => {
    expect(alertesPersonne([s("2027-01-05", "10:00", "14:30"), s("2027-01-05", "18:30", "23:00")], [])).toEqual([]);
  });
  it("signale l'amplitude au-delà de 13 h, et suit le seuil réglé", () => {
    const jour = [s("2027-01-05", "09:00", "14:00"), s("2027-01-05", "18:00", "22:30")];
    expect(types(alertesPersonne(jour, []))).toEqual(["amplitude"]);
    expect(alertesPersonne(jour, [], normaliserAlertes({ amplitude: { seuil: 14 } }))).toEqual([]);
    expect(alertesPersonne(jour, [], normaliserAlertes({ amplitude: { actif: false } }))).toEqual([]);
  });
  it("marque l'alerte bloquante quand la règle l'est", () => {
    const a = alertesPersonne([s("2027-01-05", "09:00", "14:00"), s("2027-01-05", "18:00", "22:30")], [], normaliserAlertes({ amplitude: { bloquante: true } }));
    expect(a[0].bloquante).toBe(true);
  });
  it("signale un service de plus de 6 h sans pause", () => {
    expect(types(alertesPersonne([s("2027-01-05", "09:00", "15:30", 0)], []))).toEqual(["pause"]);
    expect(alertesPersonne([s("2027-01-05", "09:00", "15:00", 0)], [])).toEqual([]);
    expect(alertesPersonne([s("2027-01-05", "09:00", "15:30", 30)], [])).toEqual([]);
  });
  it("signale plus de 11 h de travail dans la journée", () => {
    expect(types(alertesPersonne([s("2027-01-05", "08:00", "14:30", 0), s("2027-01-05", "15:00", "20:30", 0)], [], normaliserAlertes({ pause: { actif: false } })))).toEqual(["journee"]);
  });
  it("contrôle le repos de nuit, y compris après un service fini après minuit", () => {
    const a = alertesPersonne([s("2027-01-05", "18:00", "01:00"), s("2027-01-06", "09:00", "14:00")], []);
    expect(types(a)).toEqual(["repos"]);
    expect(a[0].date).toBe("2027-01-06");
    expect(a[0].libelle).toBe("Repos 8 h");
  });
  it("compte la semaine au-delà de 48 h", () => {
    const sem = ["04", "05", "06", "07", "08"].map((j) => s(`2027-01-${j}`, "09:00", "19:30"));
    expect(types(alertesPersonne(sem, []))).toEqual(["semaine"]);
  });
  it("signale le septième jour d'affilée, dimanche précédent compris", () => {
    const sem = ["04", "05", "06", "07", "08", "09"].map((j) => s(`2027-01-${j}`, "10:00", "15:00"));
    expect(alertesPersonne(sem, [])).toEqual([]);
    const a = alertesPersonne(sem, [s("2027-01-03", "10:00", "15:00")]);
    expect(types(a)).toEqual(["consecutifs"]);
    expect(a[0].date).toBe("2027-01-09");
  });
  it("compte une série commencée avant le lundi, jusqu'à un plafond de 8 jours", () => {
    const regles = normaliserAlertes({ consecutifs: { seuil: 8 } });
    expect(regles.consecutifs.seuil).toBe(8);
    const avant = ["27", "28", "29", "30", "31"].map((j) => s(`2026-12-${j}`, "10:00", "15:00")).concat(["01", "02", "03"].map((j) => s(`2027-01-${j}`, "10:00", "15:00")));
    // 8 jours avant le lundi : le lundi est le 9e jour d'affilée
    const a = alertesPersonne([s("2027-01-04", "10:00", "15:00"), s("2027-01-05", "10:00", "15:00")], avant, regles);
    expect(types(a)).toEqual(["consecutifs"]);
    expect(a[0].date).toBe("2027-01-04");
    expect(a[0].libelle).toBe("9e jour d'affilée");
    // 7 jours avant : le lundi est le 8e, encore permis ; le mardi est le 9e
    const b = alertesPersonne([s("2027-01-04", "10:00", "15:00"), s("2027-01-05", "10:00", "15:00")], avant.slice(1), regles);
    expect(b.map((x) => x.date)).toEqual(["2027-01-05"]);
    // un jour de repos casse la série
    expect(alertesPersonne([s("2027-01-04", "10:00", "15:00")], avant.filter((x) => x.date !== "2027-01-02"), regles)).toEqual([]);
  });
  it("signale une série déjà trop longue avant le lundi, une seule fois", () => {
    const avant = ["28", "29", "30", "31"].map((j) => s(`2026-12-${j}`, "10:00", "15:00")).concat(["01", "02", "03"].map((j) => s(`2027-01-${j}`, "10:00", "15:00")));
    const a = alertesPersonne([s("2027-01-04", "10:00", "15:00"), s("2027-01-05", "10:00", "15:00")], avant);
    expect(a.map((x) => [x.type, x.date, x.libelle])).toEqual([["consecutifs", "2027-01-04", "8e jour d'affilée"]]);
  });
  it("signale un brouillon à moins du délai de prévenance, jamais un service publié ni passé", () => {
    const b = (date: string, statut: string) => ({ ...s(date, "10:00", "14:30"), statut });
    const sem = [b("2027-01-04", "brouillon"), b("2027-01-06", "brouillon"), b("2027-01-07", "publié"), b("2027-01-08", "brouillon")];
    expect(alertesPersonne(sem, [])).toEqual([]);
    const a = alertesPersonne(sem, [], undefined, "2027-01-05");
    expect(a.map((x) => [x.type, x.date, x.libelle])).toEqual([["prevenance", "2027-01-06", "Prévenance 1 j"], ["prevenance", "2027-01-08", "Prévenance 3 j"]]);
    expect(alertesPersonne(sem, [], normaliserAlertes({ prevenance: { seuil: 2 } }), "2027-01-05").length).toBe(1);
    expect(alertesPersonne(sem, [], undefined, "2026-12-20")).toEqual([]);
    expect(alertesPersonne([b("2027-01-05", "brouillon")], [], undefined, "2027-01-05")[0].libelle).toBe("Prévenance : le jour même");
  });
});

describe("temps partiel", () => {
  const sv = (date: string, d: string, f: string, pause = 0) => ({ date, heure_debut: d, heure_fin: f, pause_minutes: pause });
  const jours = ["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25"];
  const semaine = (heuresParJour: number) => jours.map((j) => sv(j, "10:00", `${String(10 + heuresParJour).padStart(2, "0")}:00`));
  const partiel = (l: ReturnType<typeof semaine>, contrat: number | null, regles = ALERTES_DEFAUT) => alertesPersonne(l, [], regles, undefined, contrat).filter((a) => a.type === "partiel");
  it("ne dit rien pour un temps plein, un contrat inconnu ou un temps partiel dans ses heures", () => {
    expect(partiel(semaine(5), 35)).toHaveLength(0);
    expect(partiel(semaine(5), null)).toHaveLength(0);
    expect(partiel(semaine(4), 20)).toHaveLength(0);
  });
  it("tolère 10 % d'heures complémentaires, pas plus", () => {
    expect(partiel([...semaine(4), sv("2026-12-26", "10:00", "12:00")], 20)).toHaveLength(0); // 22 h pour 20 h
    const a = partiel([...semaine(4), sv("2026-12-26", "10:00", "13:00")], 20); // 23 h
    expect(a).toHaveLength(1);
    expect(a[0].libelle).toBe("Temps partiel +3 h");
    expect(a[0].date).toBe("2026-12-26");
  });
  it("alerte dès 35 h, quel que soit le seuil", () => {
    const a = partiel(semaine(7), 30, { ...ALERTES_DEFAUT, partiel: { actif: true, seuil: 33, bloquante: true } });
    expect(a[0].libelle).toBe("Temps partiel à 35 h");
    expect(a[0].bloquante).toBe(true);
  });
  it("se coupe comme les autres règles", () => {
    expect(partiel(semaine(7), 20, { ...ALERTES_DEFAUT, partiel: { actif: false, seuil: 10, bloquante: false } })).toHaveLength(0);
  });
});
