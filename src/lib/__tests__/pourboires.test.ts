import { describe, expect, it } from "vitest";
import { compterPresences, repartir, valeurJour } from "@/lib/pourboires";
import { appliquerEchange, cagnotteApresEchange, composerFond, echangerCagnotte, FOND_IDEAL, FOND_IDEAL_LUNDI, idealPourJour, totalComptage } from "@/lib/fondCaisse";
import { calculerCloture, VIDE } from "@/lib/cloture";

describe("répartition des pourboires", () => {
  it("un service vaut 0,5, deux services ou 7 h font la journée", () => {
    expect(valeurJour(1, 5 * 60)).toBe(0.5);
    expect(valeurJour(2, 8 * 60)).toBe(1);
    expect(valeurJour(1, 7 * 60)).toBe(1);
    expect(valeurJour(0, 0)).toBe(0);
  });

  it("présences : un seul service compte un jour comme dans Combo, un congé payé 0", () => {
    const p = compterPresences([
      { employeId: "elise", date: "2026-10-05", minutes: 300 }, { employeId: "elise", date: "2026-10-05", minutes: 300 },
      { employeId: "elise", date: "2026-10-06", minutes: 420 },
      { employeId: "lou", date: "2026-10-05", minutes: 300 },
      { employeId: "remy", date: "2026-10-05", minutes: 480 },
    ], [{ employeId: "remy", debut: "2026-10-05", fin: "2026-10-05", type: "CP" }]);
    expect(p.get("elise")?.jours).toBe(2);
    expect(p.get("lou")?.jours).toBe(1);
    expect(p.get("remy")?.jours).toBe(0);
  });

  it("avril 2026 du fichier de Paul : 2 247,30 € pour 143 jours, 15,715 € le jour", () => {
    const presences = new Map([["barbot", { jours: 18, detail: {} }], ["basset", { jours: 19, detail: {} }], ["bodin", { jours: 14, detail: {} }], ["ghestin", { jours: 19, detail: {} }],
      ["jallow", { jours: 18, detail: {} }], ["poulard", { jours: 19, detail: {} }], ["rondeau", { jours: 17, detail: {} }], ["tessier", { jours: 19, detail: {} }]]);
    const r = repartir(2247.3, presences);
    expect(r.totalJours).toBe(143);
    expect(r.valeurJour).toBe(15.72);
    expect(r.parts.find((p) => p.employeId === "bodin")?.part).toBe(220.02);
    expect(Math.round(r.parts.reduce((t, p) => t + p.part, 0))).toBe(2247);
  });

  it("ajustements : acompte déduit, report du mois précédent", () => {
    const r = repartir(300, new Map([["theo", { jours: 10, detail: {} }], ["teddy", { jours: 5, detail: {} }]]),
      [{ employeId: "theo", montant: -400, motif: "Acompte" }, { employeId: "teddy", montant: 71, motif: "Report de juillet" }]);
    expect(r.parts.find((p) => p.employeId === "theo")?.net).toBe(-200);
    expect(r.parts.find((p) => p.employeId === "teddy")?.net).toBe(171);
  });
});

describe("fond du lundi et cagnotte", () => {
  it("le fond du lundi fait 100 € et ne vaut que le lundi", () => {
    expect(totalComptage(Object.fromEntries(Object.entries(FOND_IDEAL_LUNDI).map(([k, n]) => [k, n])))).toBe(10000);
    expect(idealPourJour("2026-10-26")).toBe(FOND_IDEAL_LUNDI); // lundi
    expect(idealPourJour("2026-10-27")).toBe(FOND_IDEAL);
  });

  it("échange : le plus de pièces possible de la cagnotte contre des billets du tiroir, par tranches de 5 € (Paul, 02/11)", () => {
    // tiroir pauvre en pièces de 1 € (il en manque 8 pour le fond du lundi), cagnotte pleine de pièces : 21 € de pièces, on en échange 20
    const tiroir = { "2000": 6, "1000": 5, "500": 3, "200": 10, "100": 12, "50": 14, "20": 10, "10": 8, "5": 3, "2": 2, "1": 1 };
    const cagnotte = { "2000": 2, "100": 15, "50": 10, "20": 5 };
    const e = echangerCagnotte(cagnotte, tiroir, FOND_IDEAL_LUNDI);
    expect(e).not.toBeNull();
    expect(e!.montant).toBe(2000);
    expect(e!.pieces["100"]).toBeGreaterThanOrEqual(8);
    expect(totalComptage(e!.pieces)).toBe(2000);
    expect(totalComptage(e!.billets)).toBe(2000);
    // La cagnotte repart en billets, avec le reste de pièces sous 5 €
    const reste = cagnotteApresEchange(cagnotte, e);
    expect(totalComptage(reste)).toBe(totalComptage(cagnotte));
    expect(totalComptage(Object.fromEntries(Object.entries(reste).filter(([k]) => Number(k) < 500)))).toBeLessThan(500);
    const apres = appliquerEchange(tiroir, e!);
    expect(totalComptage(apres)).toBe(totalComptage(tiroir));
    const f = composerFond(apres, 100, FOND_IDEAL_LUNDI);
    expect(f.totalLaisse).toBe(10000);
    expect(f.laisser["100"]).toBe(20);
  });

  it("pas d'échange sans pièces dans la cagnotte, ni sans billets au tiroir", () => {
    expect(echangerCagnotte({ "2000": 3 }, { "1000": 5, "100": 10 })).toBeNull();
    expect(echangerCagnotte({ "100": 10 }, { "100": 10, "50": 4 })).toBeNull();
  });

  it("clôture du vendredi : la cagnotte comptée entre dans le récap, le fond du lundi n'est pas appliqué", () => {
    const s = { ...VIDE, z: { ...VIDE.z, total: 1000, pourboires: 20 }, popina: { ...VIDE.popina, cb: 980, especes: 150 },
      tiroir: { fond: 100, compte: null, coupures: { "2000": 10, "1000": 3, "500": 2, "200": 5 } }, cagnotte: { total: null, coupures: { "500": 4, "200": 10, "100": 10 } } };
    const r = calculerCloture(s, "2026-10-23"); // vendredi
    expect(r.pourboiresEspeces).toBe(50);
    expect(r.echange?.montant).toBe(3000); // 30 € de pièces contre 30 € de billets
    expect(totalComptage(r.cagnotteCoupures)).toBe(5000);
    expect(Object.keys(r.cagnotteCoupures ?? {}).every((k) => Number(k) >= 500)).toBe(true);
    expect(r.fondCaisse?.totalLaisse).toBe(10000);
    const lundi = calculerCloture({ ...s, cagnotte: null }, "2026-10-26");
    expect(lundi.echange).toBeNull();
    expect(lundi.pourboiresEspeces).toBeNull();
  });
});

describe("service pointé sous une absence", () => {
  it("compte le service pointé, pas celui qui ne l'est pas", () => {
    const services = [
      { employeId: "v", date: "2026-11-24", minutes: 270, pointe: true },   // matin travaillé avant le congé
      { employeId: "v", date: "2026-11-25", minutes: 240, pointe: true },   // retour le soir
      { employeId: "b", date: "2026-11-02", minutes: 270, pointe: false },  // au planning, pas venu
      { employeId: "j", date: "2026-11-11", minutes: 300, pointe: true },
      { employeId: "j", date: "2026-11-11", minutes: 270, pointe: true },
    ];
    const absences = [
      { employeId: "v", debut: "2026-11-24", fin: "2026-11-25", type: "CP" },
      { employeId: "b", debut: "2026-11-02", fin: "2026-11-02", type: "conge_special" },
      { employeId: "j", debut: "2026-11-10", fin: "2026-11-11", type: "CP" },
    ];
    const p = compterPresences(services, absences);
    expect(p.get("v")?.jours).toBe(1);
    expect(p.get("b")?.jours).toBe(0);
    expect(p.get("j")?.jours).toBe(1);
  });
  it("un lundi pointé sous un arrêt compte un jour (le lundi n'a qu'un service)", () => {
    const p = compterPresences([{ employeId: "r", date: "2026-11-09", minutes: 270, pointe: true }], [{ employeId: "r", debut: "2026-11-05", fin: "2026-11-09", type: "maladie" }]);
    expect(p.get("r")?.jours).toBe(1);
  });
});
