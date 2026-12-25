import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { lireReglages, type ReglagesResa } from "@/lib/reservations";
import { PLAN_BELLO_MIO } from "@/lib/reservationsPlan";

/** La route des réglages, avec une fausse base : ce qu'elle garde, refuse et nettoie pour l'ordre et les heures des tables. */
const base = vi.hoisted(() => ({ reglages: null as unknown, ecrit: null as unknown, direction: false }));
vi.mock("@/lib/supabaseAdmin", () => {
  const chaine = (): unknown => new Proxy({}, { get: (_, cle: string) => (cle === "then" ? (ok: (v: unknown) => unknown) => Promise.resolve({ data: null, error: null }).then(ok) : () => chaine()) });
  return { supabaseAdmin: { from: () => chaine() } };
});
vi.mock("@/app/api/reservations/acces", async (original) => ({
  ...(await original<object>()),
  accesReservations: async () => ({ etabId: "00000000-0000-4000-8000-000000000001", userId: "u", manager: true, direction: base.direction }),
  lireReglagesVersion: async () => ({ reglages: base.reglages, version: "v1" }),
  lireCapacites: async () => ({ salle: 40, pergolas: 20, jardin: null }),
  lirePlanEtab: async () => ({ plan: PLAN_BELLO_MIO, enregistre: true, version: "p1" }),
  ecrireReglages: async (_e: string, _u: string, valeur: unknown) => { base.ecrit = valeur; return "ok"; },
}));
import { PUT } from "@/app/api/reservations/reglages/route";

const regle = (tables: string[], plages = [{ debut: "19:45", fin: "20:30" }]) => ({ zone: null, tables, service: "soir", plages, jours: [0, 1, 2, 3, 4, 5, 6] });
const envoyer = async (reglages: Record<string, unknown>, cadre?: string) => {
  const r = await PUT(new NextRequest("http://exemple.fr/api/reservations/reglages", { method: "PUT", body: JSON.stringify({ reglages, cadre, vu: null }) }));
  return { status: r.status, corps: (await r.json()) as { error?: string; reglages?: ReglagesResa } };
};
const avant = lireReglages({ ordreZones: ["pergolas", "salle"], regrouperServices: false, heuresTables: [regle(["salle-50", "partie"])] });
beforeEach(() => { base.reglages = avant; base.ecrit = null; base.direction = false; });

describe("réglages : ordre des zones, deuxième service, heures des tables", () => {
  it("une page restée sur l'ancienne version n'en parle pas : tout est gardé", async () => {
    expect((await envoyer({ pas: 30 })).status).toBe(200);
    expect(base.ecrit).toMatchObject({ pas: 30, ordreZones: ["pergolas", "salle", "jardin"], regrouperServices: false, heuresTables: avant.heuresTables });
  });
  it("une table retirée du plan sort de sa règle à l'enregistrement, qui est daté", async () => {
    const r = await envoyer({ heuresTables: [regle(["salle-50", "partie"], [{ debut: "19:00", fin: "20:00" }])] }, "heures-tables");
    expect(r.corps.reglages?.heuresTables).toEqual([regle(["salle-50"], [{ debut: "19:00", fin: "20:00" }])]);
    expect(r.corps.reglages?.modifs["heures-tables"]?.le).toBeTruthy();
  });
  it("table inconnue ou plage à l'envers : refusé, rien n'est écrit", async () => {
    const inconnue = await envoyer({ heuresTables: [regle(["inventee"])] }, "heures-tables");
    expect([inconnue.status, inconnue.corps.error]).toEqual([400, "Une table choisie n'est plus dans les plans de salle. Rechargez la page, puis enlevez-la de la règle. Rien n'est enregistré."]);
    const envers = await envoyer({ heuresTables: [regle(["salle-50"], [{ debut: "20:30", fin: "19:45" }])] }, "heures-tables");
    expect([envers.status, envers.corps.error]).toEqual([400, "Règle 1 : la plage de 20:30 à 19:45 finit avant de commencer. Rien n'est enregistré."]);
    expect(base.ecrit).toBeNull();
  });
});

describe("réglages : fermetures au service près", () => {
  const demie = { du: "2099-12-24", duService: "soir", au: "2100-01-04", auService: "soir", motif: "Congés" };
  it("les services sont gardés, et le cadre est daté quand seul un service change", async () => {
    base.reglages = lireReglages({ fermetures: [{ ...demie, duService: "midi" }] });
    const r = await envoyer({ fermetures: [demie] }, "fermetures");
    expect(r.corps.reglages?.fermetures).toEqual([demie]);
    expect(r.corps.reglages?.modifs.fermetures?.le).toBeTruthy();
  });
  it("une page d'avant, sans les services, n'élargit pas une fermeture en silence", async () => {
    base.reglages = lireReglages({ fermetures: [demie] });
    const r = await envoyer({ fermetures: [{ du: demie.du, au: demie.au, motif: "Congés de Noël" }] }, "fermetures");
    expect(r.status).toBe(409);
    expect(r.corps.error).toMatch(/rechargez la page/);
    expect(base.ecrit).toBeNull();
  });
  it("la même page passe tant qu'aucune fermeture enregistrée n'est au service près, et vaut la journée entière", async () => {
    base.reglages = lireReglages({ fermetures: [{ du: demie.du, au: demie.au, motif: "" }] });
    const r = await envoyer({ fermetures: [{ du: demie.du, au: demie.au, motif: "Congés" }] }, "fermetures");
    expect(r.corps.reglages?.fermetures).toEqual([{ ...demie, duService: "midi" }]);
  });
  it("la fin avant le début est refusée, même service compris", async () => {
    const r = await envoyer({ fermetures: [{ du: demie.du, duService: "soir", au: demie.du, auService: "midi", motif: "" }] }, "fermetures");
    expect([r.status, r.corps.error]).toEqual([400, "Une fermeture exceptionnelle finit avant de commencer : le même jour, elle ne peut pas aller du soir au midi. Rien n'est enregistré."]);
    expect(base.ecrit).toBeNull();
  });
});

describe("réglages : données des clients", () => {
  const complet = { responsable: "Société d'essai", contact: "donnees@exemple.fr" };
  it("un manager ne les change pas ; la direction oui, et le cadre est daté", async () => {
    expect((await envoyer({ donnees: { purge: true } }, "donnees")).status).toBe(403);
    expect(base.ecrit).toBeNull();
    base.direction = true;
    const r = await envoyer({ donnees: { ...complet, dureeMois: 48, purge: true } }, "donnees");
    expect(r.corps.reglages?.donnees).toEqual({ ...complet, dureeMois: 48, purge: true });
    expect(r.corps.reglages?.modifs.donnees?.le).toBeTruthy();
  });
  it("adresse ou durée de travers : refusé, rien n'est écrit", async () => {
    base.direction = true;
    for (const d of [{ contact: "pas une adresse" }, { dureeMois: 2 }]) expect((await envoyer({ donnees: d }, "donnees")).status).toBe(400);
    expect(base.ecrit).toBeNull();
  });
  it("la réservation en ligne ne s'ouvre pas sans la société et l'adresse", async () => {
    const r = await envoyer({ enLigne: { ouvert: true } }, "regles-en-ligne");
    expect(r.status).toBe(409);
    expect(r.corps.error).toContain("société responsable");
    expect(base.ecrit).toBeNull();
    base.reglages = lireReglages({ donnees: complet });
    expect((await envoyer({ enLigne: { ouvert: true } }, "regles-en-ligne")).corps.reglages?.enLigne.ouvert).toBe(true);
  });
  it("ouverte : l'information ne se vide plus, mais les autres cadres s'enregistrent toujours", async () => {
    base.direction = true;
    base.reglages = lireReglages({ donnees: complet, enLigne: { ouvert: true } });
    expect((await envoyer({ donnees: { contact: "" } }, "donnees")).status).toBe(409);
    expect((await envoyer({ pas: 30 })).status).toBe(200);
    // Déjà ouverte sans information (ouverte avant cette règle) : rien n'est bloqué, le cadre reste à remplir
    base.reglages = lireReglages({ enLigne: { ouvert: true } });
    expect((await envoyer({ pas: 30 })).status).toBe(200);
    expect((await envoyer({ donnees: { responsable: "Société d'essai" } }, "donnees")).status).toBe(200);
  });
  it("une page restée sur une version d'avant n'éteint ni ne change rien", async () => {
    base.reglages = lireReglages({ donnees: { ...complet, purge: true, dureeMois: 60 } });
    await envoyer({ pas: 30 });
    expect((base.ecrit as ReglagesResa).donnees).toEqual({ ...complet, purge: true, dureeMois: 60 });
  });
});
