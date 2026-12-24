import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

/** La route du cahier et les tables, avec une fausse base : noms et numéros inventés, aucun e-mail, rien de réel. */
type Ligne = Record<string, unknown>;
const base = vi.hoisted(() => ({ jour: [] as Record<string, unknown>[], resa: null as Record<string, unknown> | null, ecrits: [] as Record<string, unknown>[], panne: false, bail: true, baux: [] as string[] }));
vi.mock("@/lib/supabaseAdmin", () => {
  const chaine = (table: string, geste = "select", valeurs?: Ligne, une = false): unknown => new Proxy({}, {
    get: (_, cle: string) => {
      if (cle === "then") return (ok: (v: unknown) => unknown) => {
        if (table !== "reservations") return Promise.resolve({ data: une ? null : [], error: null }).then(ok);
        if (geste === "select") return Promise.resolve(une ? { data: base.resa, error: null } : { data: base.jour, error: base.panne ? { message: "muette" } : null }).then(ok);
        base.ecrits.push(valeurs!);
        base.resa = { id: ID, ...base.resa, ...valeurs };
        return Promise.resolve({ data: base.resa, error: null }).then(ok);
      };
      return (a?: unknown) => (["insert", "update", "delete"].includes(cle) ? chaine(table, cle, a as Ligne, une) : chaine(table, geste, valeurs, une || cle === "single" || cle === "maybeSingle"));
    },
  });
  return { supabaseAdmin: { from: (t: string) => chaine(t), rpc: async (nom: string) => { base.baux.push(nom); return base.bail ? { data: true, error: null } : { data: null, error: { message: "absente" } }; } } };
});
vi.mock("@/app/api/reservations/acces", async (original) => ({
  ...(await original<object>()),
  accesReservations: async () => ({ etabId: "00000000-0000-4000-8000-000000000001", userId: "u", manager: true, direction: false }),
  lireReglagesEtab: async () => { const { reglagesDefaut } = await import("@/lib/reservations"); return { ...reglagesDefaut(), obligatoires: {} }; },
}));
import { PATCH, POST } from "@/app/api/reservations/route";

const ID = "00000000-0000-4000-8000-0000000000aa";
const SAISIE = { jour: "2099-06-10", heure: "20:00", couverts: 4, nom: "Essai", origine: "telephone", statut: "confirmee" };
const appeler = async (f: typeof POST, corps: Ligne) => {
  const r = await f(new NextRequest("http://exemple.fr/api/reservations", { method: "POST", body: JSON.stringify(corps) }));
  return { status: r.status, corps: (await r.json()) as Ligne };
};
const autre = (table_label: string) => ({ id: "b", jour: SAISIE.jour, heure: "20:00:00", service: "soir", couverts: 4, zone: "salle", table_label, statut: "confirmee" });

beforeEach(() => { vi.spyOn(console, "error").mockImplementation(() => {}); Object.assign(base, { jour: [], resa: null, ecrits: [], panne: false, bail: true, baux: [] }); });

describe("création", () => {
  it("table attribuée encore libre : gardée, sous le bail de la journée, rendu ensuite", async () => {
    const r = await appeler(POST, { ...SAISIE, table_label: "7", zone: "salle", attribution_auto: true });
    expect(r).toMatchObject({ status: 200, corps: { attribution: { table_label: "7", zone: "salle" } } });
    expect(base.baux).toEqual(["prendre_verrou_reservation", "rendre_verrou_reservation"]);
  });
  it("prise entre-temps : une autre est écrite, et la réponse le dit", async () => {
    base.jour = [autre("7")];
    const r = await appeler(POST, { ...SAISIE, table_label: "7", zone: "salle", attribution_auto: true });
    const retenue = (r.corps.attribution as { table_label: string }).table_label;
    expect(retenue).toBeTruthy();
    expect(retenue).not.toBe("7");
    expect(base.ecrits[0]).toMatchObject({ table_label: retenue });
    expect(base.ecrits[0]).not.toHaveProperty("attribution_auto");
  });
  it("rien ne convient : enregistrée sans table", async () => {
    expect(await appeler(POST, { ...SAISIE, couverts: 150, attribution_auto: true })).toMatchObject({ status: 200, corps: { attribution: { table_label: null } } });
  });
  it("bail impossible : l'équipe enregistre quand même, une seule fois", async () => {
    base.bail = false;
    expect((await appeler(POST, { ...SAISIE, attribution_auto: true })).status).toBe(200);
    expect(base.ecrits).toHaveLength(1);
  });
  it("cahier illisible : rien n'est écrit, et c'est dit", async () => {
    base.panne = true;
    expect((await appeler(POST, { ...SAISIE, attribution_auto: true })).status).toBe(500);
    expect(base.ecrits).toHaveLength(0);
  });
  it("8 sur une table de 2 choisie à la main : refusé, sauf « Placer quand même »", async () => {
    const trop = { ...SAISIE, couverts: 8, table_label: "1" };
    const r = await appeler(POST, trop);
    expect(r.status).toBe(400);
    expect(r.corps.error).toContain("La table 1 a 2 places");
    expect(base.ecrits).toHaveLength(0);
    expect(await appeler(POST, { ...trop, placer_quand_meme: true })).toMatchObject({ status: 200, corps: { attribution: null } });
  });
  it("choix à la main sur une table déjà prise : jamais remplacé", async () => {
    base.jour = [autre("7")];
    await appeler(POST, { ...SAISIE, table_label: "7" });
    expect(base.ecrits[0]).toMatchObject({ table_label: "7" });
  });
  it("table hors du plan, liste d'attente : pas de blocage", async () => {
    expect((await appeler(POST, { ...SAISIE, couverts: 8, table_label: "Terrasse 9" })).status).toBe(200);
    expect((await appeler(POST, { ...SAISIE, couverts: 8, table_label: "1", statut: "liste_attente" })).status).toBe(200);
  });
});

describe("modification d'une réservation déjà trop serrée", () => {
  beforeEach(() => { base.resa = { id: ID, ...SAISIE, couverts: 8, table_label: "1", zone: "salle", service: "soir", client_id: null, telephone: null, email: null }; });
  it("note et état passent", async () => {
    expect((await appeler(PATCH, { id: ID, notes: "Poussette" })).status).toBe(200);
    expect((await appeler(PATCH, { id: ID, statut: "arrivee", statut_avant: "confirmee" })).status).toBe(200);
  });
  it("couverts ou table changés : contrôlés, avec le même geste explicite", async () => {
    expect((await appeler(PATCH, { id: ID, couverts: 9 })).status).toBe(400);
    expect((await appeler(PATCH, { id: ID, table_label: "2" })).status).toBe(400);
    expect((await appeler(PATCH, { id: ID, couverts: 9, placer_quand_meme: true })).status).toBe(200);
    expect((await appeler(PATCH, { id: ID, couverts: 2 })).status).toBe(200);
    expect((await appeler(PATCH, { id: ID, table_label: null, couverts: 12 })).status).toBe(200);
  });
});
