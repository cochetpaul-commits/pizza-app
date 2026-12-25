import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";

/** Qui peut demander qu'un appareil soit prévenu des appels : les responsables, par leur compte ou par leur code sur la tablette. */
const ETAB = "00000000-0000-4000-8000-0000000000e1", TABLETTE = "00000000-0000-4000-8000-0000000000a1", PAUL = "00000000-0000-4000-8000-0000000000a2";
const base = vi.hoisted(() => ({ acces: null as unknown, jeton: null as unknown, employe: null as unknown, profil: null as unknown, abonne: true, liste: [] as unknown[], ecrits: [] as unknown[] }));
vi.mock("@/lib/supabaseAdmin", () => {
  const chaine = (table: string) => {
    const c: Record<string, unknown> = {};
    for (const m of ["select", "eq", "limit"]) c[m] = () => c;
    c.maybeSingle = async () => ({ data: table === "employes" ? base.employe : table === "profiles" ? base.profil : null, error: null });
    c.then = (ok: (v: unknown) => unknown) => Promise.resolve({ data: table === "push_subscriptions" && base.abonne ? [{ id: "s1" }] : [], error: null }).then(ok);
    return c;
  };
  return { supabaseAdmin: { from: chaine } };
});
vi.mock("@/lib/tablette/jeton", () => ({ verifierJeton: (j: string | null) => (j ? base.jeton : null) }));
vi.mock("@/app/api/reservations/acces", () => ({
  accesReservations: async () => base.acces ?? { erreur: NextResponse.json({ error: "Non authentifié" }, { status: 401 }) },
  ecrireParam: async (_e: string, _u: string, _c: string, valeur: unknown) => { base.ecrits.push(valeur); return "ok"; },
}));
vi.mock("@/app/api/reservations/alerteAppel", () => ({ empreinteAppareil: (a: string) => `h${a.length}`, lireAppareilsEtab: async () => ({ appareils: base.liste, version: null }) }));
import { POST } from "@/app/api/reservations/appels/appareil/route";

const ADRESSE = "https://push.exemple/tablette";
const envoyer = async (corps: unknown, code = false) => {
  const r = await POST(new NextRequest("http://exemple.fr/api/reservations/appels/appareil", { method: "POST", body: JSON.stringify(corps), headers: code ? { "x-employe-tablette": "jeton" } : {} }));
  return { status: r.status, corps: (await r.json()) as { actif?: boolean; peut?: boolean; error?: string } };
};

describe("POST /api/reservations/appels/appareil", () => {
  beforeEach(() => {
    base.acces = { etabId: ETAB, userId: TABLETTE, manager: false, direction: false };
    base.jeton = { employe_id: "emp-paul", etab_id: ETAB, exp: 0 }; base.employe = { auth_user_id: PAUL };
    base.profil = { role: "group_admin", etablissements_access: [], desactive_le: null }; base.abonne = true; base.liste = []; base.ecrits = [];
  });

  it("sans le cahier : refusé", async () => {
    base.acces = null;
    expect((await envoyer({ action: "activer", adresse: ADRESSE })).status).toBe(401);
  });
  it("un équipier ne peut pas activer, et rien n'est écrit", async () => {
    expect(await envoyer({ action: "etat" })).toEqual({ status: 200, corps: { actif: false, peut: false } });
    expect((await envoyer({ action: "activer", adresse: ADRESSE })).status).toBe(403);
    expect(base.ecrits).toHaveLength(0);
  });
  it("un responsable active par son compte ; l'appareil est inscrit sous le compte connecté, par son empreinte", async () => {
    base.acces = { etabId: ETAB, userId: PAUL, manager: true, direction: true };
    expect((await envoyer({ action: "activer", adresse: ADRESSE })).corps).toEqual({ actif: true, peut: true });
    expect(base.ecrits).toHaveLength(1);
    expect(JSON.stringify(base.ecrits[0])).toContain(`"compte":"${PAUL}","empreinte":"h${ADRESSE.length}"`);
    expect(JSON.stringify(base.ecrits[0])).not.toContain("https://");
  });
  it("tablette partagée : le code d'un responsable permet d'activer, sous le compte de la tablette", async () => {
    expect((await envoyer({ action: "etat" }, true)).corps.peut).toBe(true);
    expect((await envoyer({ action: "activer", adresse: ADRESSE }, true)).corps.actif).toBe(true);
    expect(JSON.stringify(base.ecrits[0])).toContain(`"compte":"${TABLETTE}"`);
  });
  it("tablette partagée : code d'un équipier, d'un autre établissement, d'une fiche sans compte ou d'un compte désactivé : refusé", async () => {
    const cas: (() => void)[] = [
      () => { base.profil = { role: "equipier", etablissements_access: [ETAB], desactive_le: null }; },
      () => { base.profil = { role: "manager", etablissements_access: ["un-autre"], desactive_le: null }; },
      () => { base.jeton = { employe_id: "emp-paul", etab_id: "un-autre", exp: 0 }; },
      () => { base.employe = { auth_user_id: null }; },
      () => { base.employe = null; },
      () => { base.profil = { role: "group_admin", etablissements_access: [], desactive_le: "2026-12-01" }; },
    ];
    for (const poser of cas) {
      base.jeton = { employe_id: "emp-paul", etab_id: ETAB, exp: 0 }; base.employe = { auth_user_id: PAUL }; base.profil = { role: "group_admin", etablissements_access: [], desactive_le: null };
      poser();
      expect((await envoyer({ action: "activer", adresse: ADRESSE }, true)).status).toBe(403);
    }
    expect(base.ecrits).toHaveLength(0);
  });
  it("un appareil qui n'est pas abonné sous ce compte ne peut pas être inscrit", async () => {
    base.acces = { etabId: ETAB, userId: PAUL, manager: true, direction: true }; base.abonne = false;
    expect((await envoyer({ action: "activer", adresse: ADRESSE })).status).toBe(409);
    expect(base.ecrits).toHaveLength(0);
  });
  it("tout le monde peut arrêter son appareil", async () => {
    base.liste = [{ compte: TABLETTE, empreinte: `h${ADRESSE.length}`, le: "x" }];
    expect((await envoyer({ action: "arreter", adresse: ADRESSE })).corps.actif).toBe(false);
    expect(base.ecrits[0]).toEqual({ appareils: [] });
  });
  it("envoi illisible : refusé", async () => {
    for (const c of [{ action: "activer" }, { action: "activer", adresse: "javascript:1" }, { action: "autre", adresse: ADRESSE }, null]) expect((await envoyer(c)).status).toBe(400);
  });
});
