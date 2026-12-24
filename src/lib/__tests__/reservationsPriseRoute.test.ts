import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

/**
 * La route du cahier avec une fausse base en mémoire : la prise enrichie est refusée tant que la migration n'est pas
 * appliquée, le reste marche comme avant, et aucun e-mail ne part sans choix. Rien ici ne touche à la vraie base ni
 * n'envoie d'e-mail : noms, numéros et adresses sont inventés.
 */
type Ligne = Record<string, unknown>;
type Op = { table: string; geste: string; colonnes: string; valeurs?: Ligne; filtres: [string, unknown][] };
const base = vi.hoisted(() => ({ migree: false, clientsMuets: false, resa: null as Record<string, unknown> | null, fiche: {} as Record<string, unknown>, ops: [] as unknown[], params: null as unknown }));
const manager = vi.hoisted(() => ({ oui: true }));
const envois = vi.hoisted(() => ({ liste: [] as { option?: unknown; sansCourriel: boolean }[] }));

vi.mock("@/lib/supabaseAdmin", () => {
  const repondre = (op: Op) => {
    const nouvelles = /etiquettes|couleur|option_jusqu_au/.test(op.colonnes) || !!op.valeurs && ["etiquettes", "couleur", "option_jusqu_au"].some((c) => c in op.valeurs!);
    if (op.table === "reservations" && nouvelles && !base.migree) return { data: null, error: { code: "42703", message: "colonne absente" } };
    if (op.geste !== "select") base.ops.push(op);
    if (op.table === "reservations") {
      if (op.geste === "insert") base.resa = { id: ID, statut: "confirmee", ...op.valeurs };
      if (op.geste === "update") {
        if (op.filtres.some(([c, v]) => (c === "updated_at" || c === "statut") && base.resa?.[c] !== v)) return { data: null, error: null };
        base.resa = { ...base.resa, ...op.valeurs };
      }
      return { data: base.resa, error: null };
    }
    if (op.table === "reservation_clients") {
      if (base.clientsMuets && (op.geste === "insert" || op.filtres.some(([c]) => c === "telephone"))) return { data: null, error: { code: "XX000", message: "muette" } };
      if (op.geste === "update") Object.assign(base.fiche, op.valeurs);
      return { data: base.fiche, error: null };
    }
    if (op.table === "etablissement_params") return { data: base.params, error: null };
    return { data: op.table === "reservations_courriels" ? [] : null, error: null };
  };
  const chaine = (op: Op): unknown => new Proxy({}, {
    get: (_, cle: string) => {
      if (cle === "then") return (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) => Promise.resolve(repondre(op)).then(ok, ko);
      return (...a: unknown[]) => {
        if (cle === "select") return chaine({ ...op, colonnes: String(a[0] ?? "") });
        if (["insert", "update", "delete", "upsert"].includes(cle)) return chaine({ ...op, geste: cle, valeurs: a[0] as Ligne });
        if (cle === "eq") return chaine({ ...op, filtres: [...op.filtres, a as [string, unknown]] });
        return chaine(op);
      };
    },
  });
  return { supabaseAdmin: { from: (table: string) => chaine({ table, geste: "select", colonnes: "", filtres: [] }) } };
});
vi.mock("@/app/api/reservations/acces", async (original) => ({
  ...(await original<object>()),
  accesReservations: async () => ({ etabId: "00000000-0000-4000-8000-000000000001", userId: "u", manager: manager.oui, direction: false }),
  lireReglagesEtab: async () => { const { reglagesDefaut } = await import("@/lib/reservations"); const r = reglagesDefaut(); return { ...r, obligatoires: {}, enLigne: { ...r.enLigne, emails: true } }; },
}));
vi.mock("@/app/api/reservations/courriel", async (original) => ({
  ...(await original<object>()),
  envoyerConfirmation: async () => { envois.liste.push({ sansCourriel: false }); return "envoye"; },
}));
import { DELETE, PATCH, POST } from "@/app/api/reservations/route";
import { lireClientsPeriode } from "@/app/api/reservations/clients";
import { POST as RENOMMER } from "@/app/api/reservations/etiquettes/renommer/route";

const ID = "00000000-0000-4000-8000-0000000000aa";
const LIMITE = "2099-06-09T16:00:00.000Z";
const SAISIE = { jour: "2099-06-10", heure: "20:00", couverts: 4, nom: "Essai", telephone: "06 39 98 00 01", email: "claire@exemple.fr", origine: "telephone", statut: "confirmee" };
const appeler = async (f: typeof POST, corps: Ligne) => {
  const r = await f(new NextRequest("http://exemple.fr/api/reservations", { method: "POST", body: JSON.stringify(corps) }));
  return { status: r.status, corps: (await r.json()) as Ligne };
};
describe("lireClientsPeriode : le prénom des fiches vient avec les autres données du jour", () => {
  it("nom et prénom des seules fiches qui en ont un", async () => {
    const c = { visites_importees: 2, etiquettes: [], venues: [{ count: 1 }], avant: [{ count: 0 }] };
    base.fiche = [{ id: "c1", nom: "Morvan", prenom: " Anna ", civilite: "mme", ...c }, { id: "c2", nom: "Durand", prenom: null, ...c }] as unknown as Ligne;
    const lu = await lireClientsPeriode("e", "2099-06-08", "2099-06-14", null);
    expect(lu.fiches).toEqual({ c1: { nom: "Morvan", prenom: "Anna", civilite: "mme" } });
    expect(lu.venues).toEqual({ c1: 3, c2: 3 });
  });
});
const ecrits = (table: string) => (base.ops as Op[]).filter((o) => o.table === table);

beforeEach(() => {
  base.migree = false; base.clientsMuets = false; base.ops = []; base.params = null; manager.oui = true; envois.liste = [];
  base.resa = { id: ID, ...SAISIE, telephone: "+33639980001", heure: "20:00:00", service: "soir", client_id: "c1", updated_at: "2099-01-01T00:00:00Z" };
  base.fiche = { id: "c1", nom: "Essai", email: "claire@exemple.fr", notes: null, source: null, optin_email: false, optin_email_le: null, optin_sms: false, optin_sms_le: null };
});

describe("supprimer une réservation", () => {
  const supprimer = async () => {
    const r = await DELETE(new NextRequest(`http://exemple.fr/api/reservations?id=${ID}`, { method: "DELETE" }));
    return { status: r.status, corps: (await r.json()) as Ligne };
  };
  it("un équipier : 403, avec la marche à suivre, et rien n'est supprimé", async () => {
    manager.oui = false;
    expect(await supprimer()).toEqual({ status: 403, corps: { error: expect.stringContaining("« Annulé »") } });
    expect(base.ops).toEqual([]);
  });
  it("un manager ou la direction : cette réservation seulement, dans son établissement", async () => {
    expect((await supprimer()).status).toBe(200);
    expect(base.ops).toEqual([expect.objectContaining({ table: "reservations", geste: "delete", filtres: [["id", ID], ["etablissement_id", "00000000-0000-4000-8000-000000000001"]] })]);
  });
  it("un équipier garde « Annulé »", async () => {
    manager.oui = false;
    expect((await appeler(PATCH, { id: ID, statut: "annulee" })).status).toBe(200);
    expect(base.resa?.statut).toBe("annulee");
  });
});

describe("sans la migration", () => {
  it("une réservation simple s'enregistre et se modifie comme avant", async () => {
    expect((await appeler(POST, SAISIE)).status).toBe(200);
    expect((await appeler(PATCH, { id: ID, couverts: 6 })).status).toBe(200);
    expect(base.resa?.couverts).toBe(6);
  });
  it("étiquettes, couleur ou option : 409, et rien n'est écrit, pas même la fiche client", async () => {
    for (const plus of [{ etiquettes: ["Mariage"] }, { couleur: "prune" }, { option_jusqu_au: LIMITE }]) {
      for (const r of [await appeler(POST, { ...SAISIE, ...plus }), await appeler(PATCH, { id: ID, nom: "Autre", ...plus })]) {
        expect(r.status).toBe(409);
        expect(String(r.corps.error)).toContain("Rien n'est enregistré");
      }
    }
    expect(base.ops).toEqual([]);
  });
  it("les accords, eux, se notent sur la fiche, avec leur date, jamais sur la réservation", async () => {
    const r = await appeler(POST, { ...SAISIE, accords: { email: true, sms: true } });
    expect(r).toMatchObject({ status: 200, corps: { accords: null } });
    expect(base.fiche).toMatchObject({ optin_email: true, optin_sms: true });
    expect(base.fiche.optin_email_le).toEqual(expect.any(String));
    expect(JSON.stringify(ecrits("reservations"))).not.toMatch(/optin|accords/);
  });
  it("numéro changé sans que la fiche suive : l'accord n'est pas écrit chez l'ancien client, et c'est dit", async () => {
    base.clientsMuets = true;
    const r = await appeler(PATCH, { id: ID, telephone: "06 39 98 00 02", accords: { sms: true } });
    expect(r).toMatchObject({ status: 200, corps: { accords: expect.stringContaining("n'a pas pu être noté") } });
    expect(base.fiche.optin_sms).toBe(false);
  });
  it("renommer une étiquette de réservation : rien à faire, sans erreur", async () => {
    expect(await appeler(RENOMMER, { ancien: "Noces", nouveau: "Mariage", famille: "reservations" })).toEqual({ status: 200, corps: { renommees: 0, sautees: 0, apres: null, fini: true } });
  });
  it("case non touchée : aucun accord écrit ; sans numéro : refusé", async () => {
    await appeler(POST, SAISIE);
    expect(base.fiche.optin_email).toBe(false);
    expect((await appeler(POST, { ...SAISIE, telephone: null, accords: { sms: true } })).status).toBe(400);
  });
});

describe("avec la migration", () => {
  beforeEach(() => { base.migree = true; });
  it("sous option : enregistrée, sans e-mail de confirmation", async () => {
    const r = await appeler(POST, { ...SAISIE, option_jusqu_au: LIMITE, couleur: "prune", etiquettes: ["Mariage"] });
    expect(r).toMatchObject({ status: 200, corps: { courriel: "aucun" } });
    expect(base.resa).toMatchObject({ option_jusqu_au: LIMITE, couleur: "prune", etiquettes: ["Mariage"] });
    expect(envois.liste).toEqual([]);
  });
  it("sans option, la confirmation part comme avant", async () => {
    await appeler(POST, SAISIE);
    expect(envois.liste).toHaveLength(1);
  });
  it("lever l'option n'écrit au client que si l'équipe l'a choisi", async () => {
    base.resa = { ...base.resa, option_jusqu_au: LIMITE };
    expect((await appeler(PATCH, { id: ID, option_jusqu_au: null })).corps.courriel).toBe("aucun");
    expect(envois.liste).toEqual([]);
    base.resa = { ...base.resa, option_jusqu_au: LIMITE };
    expect((await appeler(PATCH, { id: ID, option_jusqu_au: null, avec_courriel: true })).corps.courriel).toBe("envoye");
    expect(envois.liste).toHaveLength(1);
  });
  it("mise sous option : la confirmation déjà partie sort du journal, pour pouvoir repartir à la levée", async () => {
    const retirees = () => ecrits("reservation_journal").filter((o) => o.geste === "delete" && o.filtres.some(([c, v]) => c === "type" && v === "confirmation"));
    await appeler(PATCH, { id: ID, couverts: 5 });
    expect(retirees()).toHaveLength(0);
    await appeler(PATCH, { id: ID, option_jusqu_au: LIMITE });
    expect(retirees()).toHaveLength(1);
    await appeler(PATCH, { id: ID, couverts: 6 });
    expect(retirees()).toHaveLength(1);
  });
  it("option levée ailleurs entre-temps : le refus d'e-mail tient quand même", async () => {
    base.resa = { ...base.resa, statut: "en_attente", option_jusqu_au: null };
    expect((await appeler(PATCH, { id: ID, option_jusqu_au: null, statut: "confirmee", statut_avant: "en_attente", sans_courriel: true })).corps.courriel).toBe("aucun");
    expect(envois.liste).toEqual([]);
  });
  it("une demande en attente confirmée sans lever l'option n'écrit pas au client, même demandé", async () => {
    base.resa = { ...base.resa, statut: "en_attente", option_jusqu_au: LIMITE };
    await appeler(PATCH, { id: ID, statut: "confirmee", avec_courriel: true });
    expect(envois.liste).toEqual([]);
  });
  it("un équipier : étiquettes ouvertes seulement, celles qu'il ne voit pas sont gardées et signalées", async () => {
    manager.oui = false;
    base.resa = { ...base.resa, etiquettes: ["Mariage", "Hors catalogue"] };
    const r = await appeler(PATCH, { id: ID, etiquettes: ["Baptême"], etiquettes_depart: ["Mariage"] });
    expect(r.status).toBe(200);
    expect([...(base.resa?.etiquettes as string[])].sort()).toEqual(["Baptême", "Hors catalogue"]);
    expect(r.corps.reservation).toMatchObject({ etiquettes: ["Baptême"], etiquettes_masquees: true });
    expect((await appeler(PATCH, { id: ID, etiquettes: ["Inventée"] })).status).toBe(403);
  });
  it("étiquettes changées ailleurs depuis l'ouverture : 409, rien n'est écrasé", async () => {
    base.resa = { ...base.resa, etiquettes: ["Séminaire"] };
    expect((await appeler(PATCH, { id: ID, etiquettes: ["Baptême"], etiquettes_depart: [] })).status).toBe(409);
    expect(base.resa?.etiquettes).toEqual(["Séminaire"]);
  });
});

describe("le temps à table : l'heure d'installation suit l'état", () => {
  it("notée au passage à « Assis », absente d'une modification sans changement d'état", async () => {
    const { maintenantParis } = await import("@/lib/reservationsPublic");
    base.migree = true; base.params = null; base.ops = [];
    base.resa = { id: ID, ...SAISIE, jour: maintenantParis(new Date()).jour, service: "soir", client_id: null, table_label: null };
    const assis = await appeler(PATCH as typeof POST, { id: ID, statut: "assise" });
    expect(assis.status).toBe(200);
    expect(typeof (assis.corps.reservation as Ligne).assise_le).toBe("string");
    const ecrits = (base.ops as Op[]).filter((o) => o.table === "etablissement_params");
    expect(ecrits.map((o) => [o.geste, o.valeurs?.cle])).toEqual([["insert", "reservations_assises"]]);
    base.ops = [];
    const note = await appeler(PATCH as typeof POST, { id: ID, notes: "Poussette" });
    expect("assise_le" in (note.corps.reservation as Ligne)).toBe(false);
    expect((base.ops as Op[]).some((o) => o.table === "etablissement_params")).toBe(false);
  });
});
