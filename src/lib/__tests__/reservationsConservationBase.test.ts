import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * La durée de conservation et l'effacement à la demande, sur une base JETABLE (jamais la vraie) servie par PostgREST,
 * avec les migrations du cahier et des clients fictifs. Sans elle, le test est sauté.
 *   REST_ESSAI_CAHIER="http://127.0.0.1:54330" REST_ESSAI_SECRET="<secret JWT de ce PostgREST>" npx vitest run src/lib/__tests__/reservationsConservationBase.test.ts
 * Le test vide les tables du cahier de cette base avant chaque cas.
 */
const URL_REST = process.env.REST_ESSAI_CAHIER ?? "", SECRET = process.env.REST_ESSAI_SECRET ?? "";

vi.mock("@/lib/supabaseAdmin", async () => {
  const { PostgrestClient } = await import("@supabase/postgrest-js"), { createHmac } = await import("node:crypto");
  const b64 = (v: string | Buffer) => Buffer.from(v).toString("base64url");
  const t = `${b64(JSON.stringify({ alg: "HS256", typ: "JWT" }))}.${b64(JSON.stringify({ role: "service_role" }))}`;
  const jeton = `${t}.${b64(createHmac("sha256", process.env.REST_ESSAI_SECRET ?? "").update(t).digest())}`;
  return { supabaseAdmin: new PostgrestClient(process.env.REST_ESSAI_CAHIER ?? "http://localhost:1", { headers: { Authorization: `Bearer ${jeton}` } }) };
});
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { compterPurge, effacerClient, informationDe, purger } from "@/app/api/reservations/conservation";
import { NOM_EFFACE, donneesDefaut } from "@/lib/reservationsDonnees";

const ETAB = "00000000-0000-4000-8000-000000000001", AUTRE = "00000000-0000-4000-8000-000000000002";
const LIMITE = "2027-01-15", AUJOURDHUI = "2030-01-15", VIEUX = "2026-03-01T10:00:00Z", RECENT = "2029-06-01T10:00:00Z";
const ok = <T,>(r: { data: T; error: unknown }): T => { if (r.error) throw new Error(JSON.stringify(r.error)); return r.data; };
const fiche = async (nom: string, telephone: string, quand = VIEUX, plus: Record<string, unknown> = {}, etab = ETAB) =>
  (ok(await supabaseAdmin.from("reservation_clients").insert({ etablissement_id: etab, nom, prenom: "Camille", telephone, email: `${nom.toLowerCase()}@exemple.fr`, notes: "note d'essai", created_at: quand, updated_at: quand, ...plus }).select("id").single()) as { id: string }).id;
const resa = async (jour: string, plus: Record<string, unknown> = {}, etab = ETAB) =>
  (ok(await supabaseAdmin.from("reservations").insert({ etablissement_id: etab, jour, heure: "20:00", service: "soir", couverts: 2, nom: "Essai", prenom: "Camille", telephone: "+33639980001", email: "essai@exemple.fr", notes: "allergie aux noix", etiquettes: ["Allergie"], jeton: crypto.randomUUID(), statut: "terminee", ...plus }).select("id").single()) as { id: string }).id;
const lire = async (id: string) => ok(await supabaseAdmin.from("reservations").select("nom, prenom, telephone, email, notes, etiquettes, jeton, jour, heure, couverts, statut, client_id, table_label").eq("id", id).single()) as Record<string, unknown>;
const fichesRestantes = async (etab = ETAB) => (ok(await supabaseAdmin.from("reservation_clients").select("nom").eq("etablissement_id", etab).order("nom")) as { nom: string }[]).map((f) => f.nom);

describe.skipIf(!URL_REST || !SECRET)("la conservation des données, sur une base d'essai", () => {
  beforeEach(async () => {
    ok(await supabaseAdmin.from("etablissements").upsert([{ id: ETAB, nom: "Essai", slug: "essai" }, { id: AUTRE, nom: "Autre", slug: "autre" }]));
    for (const t of ["reservation_journal", "reservation_appels", "reservation_telephonie", "reservations", "reservation_clients"]) ok(await supabaseAdmin.from(t).delete().not("etablissement_id", "is", null));
  });

  it("compte sans rien écrire, puis retire l'identité des vieilles réservations et garde le reste", async () => {
    const vieille = await resa("2026-12-30", { table_label: "12" }), limite = await resa(LIMITE), recente = await resa("2029-11-02"), ailleurs = await resa("2026-12-30", {}, AUTRE);
    expect(await compterPurge(ETAB, LIMITE)).toEqual({ limite: LIMITE, reservations: 1, fiches: 0, reste: false });
    expect((await lire(vieille)).nom).toBe("Essai");
    expect(await purger(ETAB, LIMITE)).toEqual({ limite: LIMITE, reservations: 1, fiches: 0, reste: false });
    expect(await lire(vieille)).toEqual({ nom: NOM_EFFACE, prenom: null, telephone: null, email: null, notes: null, etiquettes: [], jeton: null, jour: "2026-12-30", heure: "20:00:00", couverts: 2, statut: "terminee", client_id: null, table_label: "12" });
    for (const id of [limite, recente, ailleurs]) expect(await lire(id)).toMatchObject({ nom: "Essai", telephone: "+33639980001", notes: "allergie aux noix" });
    // Relancée : plus rien à faire
    expect(await purger(ETAB, LIMITE)).toMatchObject({ reservations: 0, fiches: 0 });
  });

  it("efface les fiches sans visite depuis la limite, et seulement celles-là", async () => {
    const partie = await fiche("Partie", "+33639980010"), revenue = await fiche("Revenue", "+33639980011");
    await fiche("Modifiee", "+33639980012", VIEUX, { updated_at: RECENT });
    await fiche("Importee", "+33639980013", VIEUX, { importe_le: RECENT });
    await fiche("Nouvelle", "+33639980014", RECENT);
    await fiche("Ailleurs", "+33639980015", VIEUX, {}, AUTRE);
    const ancienne = await resa("2026-06-01", { client_id: partie }), sienne = await resa("2026-06-01", { client_id: revenue });
    await resa("2029-10-10", { client_id: revenue });
    expect(await compterPurge(ETAB, LIMITE)).toMatchObject({ reservations: 2, fiches: 1 });
    expect(await purger(ETAB, LIMITE)).toMatchObject({ reservations: 2, fiches: 1, reste: false });
    expect(await fichesRestantes()).toEqual(["Importee", "Modifiee", "Nouvelle", "Revenue"]);
    expect(await fichesRestantes(AUTRE)).toEqual(["Ailleurs"]);
    expect(await lire(ancienne)).toMatchObject({ nom: NOM_EFFACE, client_id: null });
    // La cliente revenue garde sa fiche et le compte de ses venues ; son ancienne réservation ne porte plus son nom
    expect(await lire(sienne)).toMatchObject({ nom: NOM_EFFACE, client_id: revenue, telephone: null });
  });

  it("borné par nuit : les fiches attendent que toutes les vieilles réservations soient traitées", async () => {
    await fiche("Partie", "+33639980010");
    for (let i = 0; i < 5; i++) await resa(`2026-0${i + 1}-10`);
    expect(await purger(ETAB, LIMITE, 3)).toEqual({ limite: LIMITE, reservations: 3, fiches: 0, reste: true });
    expect(await fichesRestantes()).toEqual(["Partie"]);
    expect(await purger(ETAB, LIMITE, 3)).toEqual({ limite: LIMITE, reservations: 2, fiches: 1, reste: false });
    expect(await fichesRestantes()).toEqual([]);
  });

  it("à la demande d'un client : sa fiche, ses appels et l'identité de toutes ses réservations, pas celles des autres", async () => {
    const id = await fiche("Demande", "+33639980020", RECENT), voisin = await fiche("Voisin", "+33639980021", RECENT);
    const r1 = await resa("2029-05-01", { client_id: id, telephone: "+33639980020" }), r2 = await resa("2029-08-01", { telephone: "+33639980020" }), r3 = await resa("2029-08-01", { client_id: voisin, telephone: "+33639980021" });
    ok(await supabaseAdmin.from("reservation_appels").insert([{ etablissement_id: ETAB, appel_id: "a1", telephone: "+33639980020", etat: "fini", sonne_le: RECENT }, { etablissement_id: ETAB, appel_id: "a2", telephone: "+33639980021", etat: "fini", sonne_le: RECENT }]));
    ok(await supabaseAdmin.from("reservation_journal").insert({ reservation_id: r1, etablissement_id: ETAB, type: "message", issue: "envoye", contenu: "Bonjour Camille" }));
    expect(await effacerClient(AUTRE, id, AUJOURDHUI)).toMatchObject({ status: 404 });
    expect(await effacerClient(ETAB, id, AUJOURDHUI)).toEqual({ ok: true, reservations: 2 });
    expect(await fichesRestantes()).toEqual(["Voisin"]);
    for (const r of [r1, r2]) expect(await lire(r)).toMatchObject({ nom: NOM_EFFACE, telephone: null, email: null, notes: null, client_id: null });
    expect(await lire(r3)).toMatchObject({ nom: "Essai", telephone: "+33639980021", client_id: voisin });
    expect((ok(await supabaseAdmin.from("reservation_appels").select("appel_id")) as { appel_id: string }[]).map((a) => a.appel_id)).toEqual(["a2"]);
    expect(ok(await supabaseAdmin.from("reservation_journal").select("contenu").eq("reservation_id", r1).single())).toEqual({ contenu: null });
  });

  it("refusé tant que le client a une réservation à venir ; une réservation annulée ne retient pas", async () => {
    const id = await fiche("Attendue", "+33639980030", RECENT);
    const future = await resa("2030-02-01", { client_id: id, statut: "confirmee" });
    expect(await effacerClient(ETAB, id, AUJOURDHUI)).toMatchObject({ status: 409 });
    expect(await fichesRestantes()).toEqual(["Attendue"]);
    expect((await lire(future)).nom).toBe("Essai");
    ok(await supabaseAdmin.from("reservations").update({ statut: "annulee" }).eq("id", future));
    expect(await effacerClient(ETAB, id, AUJOURDHUI)).toEqual({ ok: true, reservations: 1 });
  });

  it("l'information publique : rien tant qu'elle est incomplète, la ligne des appels seulement si le téléphone est branché", async () => {
    const d = { ...donneesDefaut(), responsable: "Société d'essai", contact: "donnees@exemple.fr" };
    expect(await informationDe(ETAB, donneesDefaut())).toBeNull();
    expect(await informationDe(ETAB, d)).toEqual({ responsable: "Société d'essai", contact: "donnees@exemple.fr", dureeMois: 36, appels: false });
    ok(await supabaseAdmin.from("reservation_telephonie").insert({ etablissement_id: ETAB, empreinte: "x", canal: "c" }));
    expect((await informationDe(ETAB, d))?.appels).toBe(true);
  });
});
