import { beforeEach, describe, expect, it, vi } from "vitest";
import { createHash } from "node:crypto";
import { APPAREILS_MAX, avecAppareil, lireAppareils, premierQuiSonne, sansAppareil, texteAlerte } from "@/lib/reservationsAppelsAlerte";

/** La notification d'un appel, application fermée : ce qu'elle dit, à qui elle part, et qu'elle ne part qu'une fois. */
const C1 = "00000000-0000-4000-8000-000000000001", C2 = "00000000-0000-4000-8000-000000000002", C3 = "00000000-0000-4000-8000-000000000003";
const ETAB = "00000000-0000-4000-8000-0000000000e1", TEL = "+33639980001";
const h = (s: string) => createHash("sha256").update(s).digest("hex");

const base = vi.hoisted(() => ({ tables: {} as Record<string, { data: unknown; error: unknown }>, envois: [] as { ids: string[]; payload: Record<string, unknown>; gardes: string[] }[], abonnements: [] as { user_id: string; endpoint: string }[], perms: {} as Record<string, Record<string, boolean>>, connu: null as unknown, panne: false }));
vi.mock("@/lib/supabaseAdmin", () => {
  const chaine = (table: string) => {
    const c: Record<string, unknown> = {};
    for (const m of ["select", "eq", "in", "gte", "limit"]) c[m] = () => c;
    c.maybeSingle = async () => { const r = base.tables[table] ?? { data: null, error: null }; return { data: Array.isArray(r.data) ? r.data[0] ?? null : r.data, error: r.error }; };
    c.then = (ok: (v: unknown) => unknown) => Promise.resolve(base.tables[table] ?? { data: [], error: null }).then(ok);
    return c;
  };
  return { supabaseAdmin: { from: chaine } };
});
vi.mock("@/lib/pushNotify", () => ({
  notifyUsers: async (ids: string[], payload: Record<string, unknown>, garder?: (u: string, e: string) => boolean) => {
    base.envois.push({ ids, payload, gardes: base.abonnements.filter((s) => ids.includes(s.user_id) && (!garder || garder(s.user_id, s.endpoint))).map((s) => s.endpoint) });
  },
}));
vi.mock("@/lib/commandeEnvoi", () => ({ permissionsEmploye: async (id: string) => base.perms[id] ?? {} }));
vi.mock("@/app/api/reservations/telephone", () => ({ reconnaitre: async (_: string, numeros: string[]) => { if (base.panne) throw new Error(`57014 Durand ${numeros[0]}`); return new Map(base.connu ? [[numeros[0], base.connu]] : []); } }));
vi.mock("@/app/api/reservations/acces", () => ({ lireReglagesEtab: async () => ({ habitues: [{ nom: "Habitué", des: 5, couleur: "or" }, { nom: "Ami de la maison", des: 20, couleur: "or" }] }) }));
import { prevenirAppel } from "@/app/api/reservations/alerteAppel";

describe("règles de la notification d'appel", () => {
  it("le texte ne porte que le nom et le numéro", () => {
    expect(texteAlerte({ nom: "Durand", prenom: "Sacha" }, TEL)).toEqual({ title: "Sacha Durand appelle", body: "06 39 98 00 01" });
    expect(texteAlerte({ nom: "Durand", prenom: "Sacha", statut: "Habitué", frequence: "Régulier" }, TEL).body).toBe("06 39 98 00 01 · Habitué · Régulier");
    expect(texteAlerte(null, TEL)).toEqual({ title: "Appel entrant", body: "06 39 98 00 01" });
    expect(texteAlerte({ nom: "Durand", prenom: null }, TEL, true).title).toBe("Essai : Durand appelle");
  });
  it("la liste enregistrée est nettoyée : formes fausses et doublons écartés", () => {
    const bon = { compte: C1, empreinte: h("a"), le: "2026-12-25T10:00:00.000Z" };
    expect(lireAppareils({ appareils: [bon, bon, { compte: "x", empreinte: h("a") }, { compte: C1, empreinte: "https://adresse" }, null, 3] })).toEqual([bon]);
    expect(lireAppareils(null)).toEqual([]);
    expect(lireAppareils({ appareils: "non" })).toEqual([]);
  });
  it("ajout sans doublon, plafonné ; retrait de ce seul appareil", () => {
    const a = { compte: C1, empreinte: h("a"), le: "x" }, b = { compte: C2, empreinte: h("a"), le: "x" };
    expect(avecAppareil([a], { ...a, le: "y" })).toEqual([{ ...a, le: "y" }]);
    expect(sansAppareil([a, b], C1, h("a"))).toEqual([b]);
    const pleine = Array.from({ length: APPAREILS_MAX }, (_, i) => ({ compte: C1, empreinte: h(`n${i}`), le: "x" }));
    expect(avecAppareil(pleine, b)).toBeNull();
  });
  it("plusieurs postes sonnent pour le même numéro : seul le premier prévient", () => {
    const lignes = [{ appel_id: "b", sonne_le: "2026-12-25T10:00:01Z" }, { appel_id: "a", sonne_le: "2026-12-25T10:00:00Z" }];
    expect(premierQuiSonne(lignes, "a")).toBe(true);
    expect(premierQuiSonne(lignes, "b")).toBe(false);
    expect(premierQuiSonne([{ appel_id: "b", sonne_le: "t" }, { appel_id: "a", sonne_le: "t" }], "b")).toBe(false);
    expect(premierQuiSonne([], "a")).toBe(true);
  });
});

describe("prevenirAppel", () => {
  const journal = vi.spyOn(console, "error").mockImplementation(() => {});
  const sonne = { appel: "a1", telephone: TEL, etat: "sonne" as const, sonneLe: "2026-12-25T10:00:00.000Z", decrocheLe: null };
  beforeEach(() => {
    journal.mockClear(); base.envois = []; base.perms = {}; base.panne = false;
    base.connu = { client: { id: "f1", nom: "Durand", prenom: "Sacha", visites: 7, frequence: "regulier", etiquettes: [{ nom: "Allergie aux noix", couleur: "rouge" }], bloque: true, absence: { jour: "2026-11-01" }, derniereVenue: "2026-12-05" }, prochaine: null };
    base.abonnements = [{ user_id: C1, endpoint: "https://push/tablette" }, { user_id: C1, endpoint: "https://push/telephone-perso" }, { user_id: C2, endpoint: "https://push/c2" }, { user_id: C3, endpoint: "https://push/c3" }];
    base.tables = {
      etablissement_params: { data: { valeur: { appareils: [{ compte: C1, empreinte: h("https://push/tablette"), le: "x" }, { compte: C2, empreinte: h("https://push/c2"), le: "x" }, { compte: C3, empreinte: h("https://push/c3"), le: "x" }] }, updated_at: "v1" }, error: null },
      reservation_appels: { data: [{ appel_id: "a1", sonne_le: sonne.sonneLe }], error: null },
      profiles: { data: [{ id: C1, role: "equipier", etablissements_access: [ETAB], desactive_le: null }, { id: C2, role: "equipier", etablissements_access: ["un-autre"], desactive_le: null }, { id: C3, role: "manager", etablissements_access: [ETAB], desactive_le: "2026-12-01" }], error: null },
    };
  });

  it("part vers l'appareil demandé seulement : ni l'autre appareil du compte, ni un autre établissement, ni un compte désactivé", async () => {
    await prevenirAppel(ETAB, sonne);
    expect(base.envois).toHaveLength(1);
    expect(base.envois[0].gardes).toEqual(["https://push/tablette"]);
    expect(base.envois[0].payload.title).toBe("Sacha Durand appelle");
    expect(base.envois[0].payload.body).toMatch(/^06 39 98 00 01 · Habitué · /);
    expect(base.envois[0].payload.url).toBe("/reservations/appels");
    // Ni allergie, ni « bloqué », ni absence, ni nombre de venues, ni date
    expect(JSON.stringify(base.envois[0].payload)).not.toMatch(/noix|bloqu|2026|\b7\b|pas venu/i);
  });
  it("le cahier retiré sur la fiche employé : plus de notification", async () => {
    base.perms[C1] = { "salle.reservations": false };
    await prevenirAppel(ETAB, sonne);
    expect(base.envois).toHaveLength(0);
  });
  it("rien pour un numéro masqué, une autre étape, un second poste qui sonne, ou sans appareil demandé", async () => {
    await prevenirAppel(ETAB, { ...sonne, telephone: null });
    await prevenirAppel(ETAB, { ...sonne, etat: "decroche" });
    base.tables.reservation_appels = { data: [{ appel_id: "a0", sonne_le: "2026-12-25T09:59:59.000Z" }, { appel_id: "a1", sonne_le: sonne.sonneLe }], error: null };
    await prevenirAppel(ETAB, sonne);
    base.tables.reservation_appels = { data: [], error: null };
    base.tables.etablissement_params = { data: null, error: null };
    await prevenirAppel(ETAB, sonne);
    expect(base.envois).toHaveLength(0);
  });
  it("inconnu du cahier : le numéro seul ; essai : marqué comme tel", async () => {
    base.connu = null;
    base.tables.reservation_appels = { data: [{ appel_id: "essai-1", sonne_le: sonne.sonneLe }], error: null };
    await prevenirAppel(ETAB, { ...sonne, appel: "essai-1" });
    expect(base.envois[0].payload).toEqual({ title: "Essai : Appel entrant", body: "06 39 98 00 01", url: "/reservations/appels" });
    base.envois = []; base.connu = { client: null, prochaine: { id: "r1", jour: "2026-12-30", heure: "20:00", couverts: 4, nom: "Martin", prenom: null } };
    await prevenirAppel(ETAB, { ...sonne, appel: "essai-1" });
    expect(base.envois[0].payload.title).toBe("Essai : Martin appelle");
  });
  it("base muette : aucune erreur levée, et ni nom ni numéro au journal", async () => {
    base.panne = true;
    await expect(prevenirAppel(ETAB, sonne)).resolves.toBeUndefined();
    expect(base.envois).toHaveLength(0);
    expect(JSON.stringify(journal.mock.calls)).not.toMatch(/Durand|3363998/);
  });
});
