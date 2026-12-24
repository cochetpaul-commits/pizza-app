import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

/** La route des changements de table, avec une fausse base qui respecte les filtres : noms inventés, aucun e-mail. */
type Ligne = Record<string, unknown>;
const base = vi.hoisted(() => ({ lignes: [] as Record<string, unknown>[], tables: [] as string[], ecrits: [] as Record<string, unknown>[], avantEcriture: null as null | ((n: number) => void | "panne"), baux: [] as string[], acces: true, pluie: false }));
vi.mock("@/lib/supabaseAdmin", () => {
  const chaine = (table: string, geste = "select", valeurs?: Ligne, filtres: [string, unknown][] = [], une = false): unknown => new Proxy({}, {
    get: (_, cle: string) => {
      if (cle === "then") return (ok: (v: unknown) => unknown) => {
        if (table !== "reservations") { base.tables.push(table); return Promise.resolve({ data: une ? null : [], error: null }).then(ok); }
        const panne = geste === "update" ? base.avantEcriture?.(base.ecrits.length) : undefined;
        if (geste === "update") base.ecrits.push(valeurs!);
        if (panne === "panne") return Promise.resolve({ data: null, error: { message: "muette" } }).then(ok);
        const vues = base.lignes.filter((l) => filtres.every(([c, v]) => (l[c] ?? null) === v));
        if (geste === "update") for (const l of vues) Object.assign(l, valeurs);
        return Promise.resolve({ data: une ? { ...vues[0] } : vues.map((l) => ({ ...l })), error: null }).then(ok);
      };
      return (a?: unknown, b?: unknown) => (cle === "update" ? chaine(table, cle, a as Ligne, filtres, une) : chaine(table, geste, valeurs, cle === "eq" || cle === "is" ? [...filtres, [a as string, b]] : filtres, une || cle === "maybeSingle"));
    },
  });
  return { supabaseAdmin: { from: (t: string) => chaine(t), rpc: async (nom: string) => { base.baux.push(nom); return { data: true, error: null }; } } };
});
vi.mock("@/app/api/reservations/acces", async (original) => {
  const { NextResponse } = await import("next/server");
  return { ...(await original<object>()),
    accesReservations: async () => (base.acces ? { etabId: ETAB, userId: "u", manager: false, direction: false } : { erreur: NextResponse.json({ error: "Accès réservé" }, { status: 403 }) }),
    lireReglagesAvecMeteo: async (_: string, du: string, au: string) => {
      const { clePrevision, lireReglages } = await import("@/lib/reservations"), r = lireReglages({ jardin: { position: "ouvert", pluie: { actif: true, types: ["pluie"] } } });
      return { ...r, previsions: { du, au, lue: true, services: base.pluie ? { [clePrevision(du, "soir")]: { icone: "10d", description: "pluie modérée" } } : {} } };
    } };
});
import { POST } from "@/app/api/reservations/tables/route";

const ETAB = "00000000-0000-4000-8000-000000000001", A = "00000000-0000-4000-8000-0000000000aa", B = "00000000-0000-4000-8000-0000000000bb", JOUR = "2099-06-10";
const ligne = (id: string, table_label: string | null, plus: Ligne = {}): Ligne => ({ id, etablissement_id: ETAB, jour: JOUR, heure: "20:00:00", service: "soir", couverts: 2, nom: "Essai", prenom: id === A ? "Ana" : "Bob", zone: "salle", table_label, statut: "confirmee", email: "essai@exemple.fr", proposition_jour: "2099-06-12", ...plus });
const mvt = (id: string, de: string | null, vers: string | null, plus: Ligne = {}) => ({ id, attendu: { table_label: de, heure: "20:00", couverts: 2 }, table_label: vers, ...plus });
const envoyer = async (corps: Ligne) => {
  const r = await POST(new NextRequest("http://exemple.fr/api/reservations/tables", { method: "POST", body: JSON.stringify({ jour: JOUR, ...corps }) }));
  return { status: r.status, corps: (await r.json()) as { error?: string; reservations?: Ligne[] } };
};
const tables = () => base.lignes.map((l) => l.table_label);
const echange = { action: "interchanger", mouvements: [mvt(A, "1", "140"), mvt(B, "140", "1")] };
beforeEach(() => { vi.spyOn(console, "error").mockImplementation(() => {}); Object.assign(base, { lignes: [ligne(A, "1"), ligne(B, "140", { zone: "pergolas" })], tables: [], ecrits: [], avantEcriture: null, baux: [], acces: true, pluie: false }); });

describe("changer de table", () => {
  it("n'écrit que la table et la zone, sous le bail, et rend la ligne à jour", async () => {
    const r = await envoyer({ action: "deplacer", mouvements: [mvt(A, "1", "130")] });
    expect(r).toMatchObject({ status: 200, corps: { reservations: [{ id: A, table_label: "130", zone: "pergolas", statut: "confirmee", heure: "20:00" }] } });
    expect(Object.keys(base.ecrits[0]).sort()).toEqual(["table_label", "updated_at", "updated_by", "zone"]);
    expect(base.lignes[0]).toMatchObject({ statut: "confirmee", heure: "20:00:00", proposition_jour: "2099-06-12" });
    expect(base.baux).toEqual(["prendre_verrou_reservation", "rendre_verrou_reservation"]);
  });
  it("sans autorisation, ou demande bancale : rien", async () => {
    expect((await envoyer({ action: "interchanger", mouvements: [mvt(A, "1", "2")] })).status).toBe(400);
    expect((await envoyer({ action: "deplacer", mouvements: [{ ...mvt(A, "1", "2"), id: "x" }] })).status).toBe(400);
    base.acces = false;
    expect((await envoyer({ action: "deplacer", mouvements: [mvt(A, "1", "2")] })).status).toBe(403);
    expect(base.ecrits).toHaveLength(0);
  });
  it("changée sur un autre poste, avant la lecture ou juste avant l'écriture : 409, rien n'est écrasé", async () => {
    expect((await envoyer({ action: "deplacer", mouvements: [mvt(A, "2", "3")] })).status).toBe(409);
    expect(base.ecrits).toHaveLength(0);
    base.avantEcriture = () => { base.lignes[0].table_label = "8"; };
    expect((await envoyer({ action: "deplacer", mouvements: [mvt(A, "1", "3")] })).status).toBe(409);
    expect(tables()).toEqual(["8", "140"]);
  });
  it("la table prise entre-temps est refusée, avec le nom", async () => {
    const r = await envoyer({ action: "deplacer", forcer: true, mouvements: [mvt(A, "1", "140")] });
    expect([r.status, r.corps.error]).toEqual([409, "La table 140 est prise par Bob Essai (2) à 20:00. Rien n'est changé."]);
  });
  it("jardin fermé pour la pluie annoncée : refusé, sauf si l'équipe place quand même", async () => {
    base.pluie = true;
    const r = await envoyer({ action: "deplacer", mouvements: [mvt(A, "1", "201")] });
    expect([r.status, r.corps.error]).toEqual([409, expect.stringMatching(/Le jardin est fermé sur ce service : pluie annoncée/)]);
    expect((await envoyer({ action: "deplacer", forcer: true, mouvements: [mvt(A, "1", "201")] })).status).toBe(200);
  });
  it("base muette : « Rien n'est changé » seulement si c'est vérifié", async () => {
    base.avantEcriture = (n) => (n === 0 ? "panne" : undefined);
    expect((await envoyer({ action: "deplacer", mouvements: [mvt(A, "1", "2")] })).corps.error).toMatch(/Rien n'est changé/);
    // La réponse se perd après l'enregistrement : le changement est défait
    base.ecrits = [];
    base.avantEcriture = (n) => { if (n > 0) return; Object.assign(base.lignes[0], { table_label: "2" }); return "panne"; };
    expect((await envoyer({ action: "deplacer", mouvements: [mvt(A, "1", "2")] })).corps.error).toMatch(/Rien n'est changé/);
    expect(tables()[0]).toBe("1");
    base.avantEcriture = () => "panne";
    const r = await envoyer({ action: "deplacer", mouvements: [mvt(A, "1", "2")] });
    expect([r.status, r.corps.error]).toEqual([500, "Le changement n'a pas pu être vérifié : regardez les tables dans le cahier."]);
  });
  it("« Annuler » vers une table déjà partagée ; liste bancale refusée", async () => {
    base.lignes[1].table_label = "1"; base.lignes[0].table_label = "2";
    const m = mvt(A, "2", "1", { zone: "salle" });
    expect((await envoyer({ action: "remettre", mouvements: [m] })).status).toBe(409);
    expect((await envoyer({ action: "remettre", mouvements: [{ ...m, avec: ["x"] }] })).status).toBe(400);
    expect((await envoyer({ action: "remettre", mouvements: [{ ...m, avec: [B] }] })).status).toBe(200);
  });
  it("un autre établissement ne se touche pas", async () => {
    base.lignes[0].etablissement_id = "autre";
    expect((await envoyer({ action: "deplacer", mouvements: [mvt(A, "1", "2")] })).status).toBe(409);
  });
});

describe("interchanger", () => {
  it("chacune prend la table et la zone de l'autre, puis « Annuler » remet les deux", async () => {
    expect((await envoyer(echange)).status).toBe(200);
    expect(base.lignes).toMatchObject([{ table_label: "140", zone: "pergolas" }, { table_label: "1", zone: "salle" }]);
    const r = await envoyer({ action: "remettre", mouvements: [mvt(A, "140", "1", { zone: "salle" }), mvt(B, "1", "140", { zone: "pergolas" })] });
    expect(r.status).toBe(200);
    expect(base.lignes).toMatchObject([{ table_label: "1", zone: "salle" }, { table_label: "140", zone: "pergolas" }]);
  });
  it("la seconde écriture échoue (panne, ou changée au même instant) : la première est remise", async () => {
    base.avantEcriture = (n) => (n === 1 ? "panne" : undefined);
    expect((await envoyer(echange)).status).toBe(500);
    expect(tables()).toEqual(["1", "140"]);
    expect(base.lignes[0].zone).toBe("salle");
    base.ecrits = [];
    base.avantEcriture = (n) => { if (n === 1) base.lignes[1].couverts = 3; };
    expect((await envoyer(echange)).status).toBe(409);
    expect(tables()).toEqual(["1", "140"]);
  });
  it("la remise échoue aussi : le message dit de vérifier", async () => {
    base.avantEcriture = (n) => (n >= 1 ? "panne" : undefined);
    const r = await envoyer(echange);
    expect(r.status).toBe(500);
    expect(r.corps.error).toMatch(/arrêté à moitié/);
  });
});
