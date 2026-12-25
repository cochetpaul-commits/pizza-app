import { execFileSync } from "node:child_process";
import path from "node:path";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { aRappeler, lireEvenement, regrouperAppels, type LigneAppel } from "@/lib/reservationsAppels";

/**
 * Un appel rejoué de bout en bout : le message d'Ubefone (lireEvenement), la règle de la base (noter_appel_reservation,
 * migration 20261228120000), puis ce que montre l'écran (regrouperAppels).
 * Il faut une base PostgreSQL JETABLE, jamais la vraie : le test y crée ses tables et les vide. Sans elle, il est sauté.
 *   BASE_ESSAI_APPELS="postgresql://postgres@localhost:5432/essai" npx vitest run src/lib/__tests__/reservationsAppelsBase.test.ts
 * La base doit être vide ou déjà préparée par ce test ; `psql` doit être installé.
 */
const BASE = process.env.BASE_ESSAI_APPELS ?? "";
const ETAB = "00000000-0000-0000-0000-000000000001";
const sql = (texte: string): string => execFileSync("psql", [BASE, "-X", "-q", "-A", "-t", "-v", "ON_ERROR_STOP=1", "-c", texte], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
const fichier = (chemin: string) => execFileSync("psql", [BASE, "-X", "-q", "-v", "ON_ERROR_STOP=1", "-f", path.resolve(__dirname, "../../..", chemin)], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
const texte = (v: string | null) => (v == null ? "null" : `'${v.replace(/'/g, "''")}'`);

const maintenant = () => new Date(sql("select to_char(now() at time zone 'utc', 'YYYY-MM-DD\"T\"HH24:MI:SS.MS\"Z\"')"));
/** Le message type de la documentation d'Ubefone, numéro inventé */
const message = (d: Record<string, unknown>) => ({ type: "call_event", data: { answer_at: null, call_at: null, called_number: "4680", called_object_id: 6, called_object_type: "user", called_user_id: 6, caller_number: "+33639980001", caller_user_id: null, cti_context: [], id: 2548, original_called_number: "+33639980099", state: "ringing", user_id: 6, xfer_call_id: null, ...d } });
/** Ubefone envoie une étape : rend vrai si les écrans sont réveillés */
function envoyer(d: Record<string, unknown>): boolean {
  const e = lireEvenement(message(d), maintenant());
  if (!e) throw new Error("message laissé de côté");
  return sql(`select public.noter_appel_reservation('${ETAB}', ${texte(e.appel)}, ${texte(e.telephone)}, ${texte(e.etat)}, ${texte(e.sonneLe)}, ${texte(e.decrocheLe)})`) === "t";
}
/** Le temps passe : toutes les heures notées reculent d'autant */
const attendre = (secondes: number) => sql(`update public.reservation_appels set sonne_le = sonne_le - interval '${secondes} seconds', decroche_le = decroche_le - interval '${secondes} seconds', fini_le = fini_le - interval '${secondes} seconds', recu_le = recu_le - interval '${secondes} seconds', maj_le = maj_le - interval '${secondes} seconds'`);
const ecran = () => {
  const lignes = JSON.parse(sql("select coalesce(json_agg(a), '[]') from (select id, appel_id, telephone, etat, sonne_le, decroche_le, fini_le, maj_le, rappele_le from public.reservation_appels) a")) as LigneAppel[];
  return regrouperAppels(lignes, maintenant());
};
const decroche = () => ({ state: "answered", answer_at: maintenant().toISOString() });

describe.skipIf(!BASE)("un appel, du message d'Ubefone à l'écran, par la règle de la base", () => {
  beforeAll(() => {
    if (sql("select to_regclass('public.etablissements') is null") === "t") {
      sql("do $$ begin create role anon; exception when duplicate_object then null; end $$; do $$ begin create role authenticated; exception when duplicate_object then null; end $$; do $$ begin create role service_role; exception when duplicate_object then null; end $$");
      sql("create schema if not exists auth; create table if not exists auth.users (id uuid primary key default gen_random_uuid()); create table public.etablissements (id uuid primary key default gen_random_uuid(), nom text)");
    }
    sql(`insert into public.etablissements (id, nom) values ('${ETAB}', 'Essai') on conflict do nothing`);
    fichier("supabase/migrations/20261228120000_reservation_appels.sql");
  });
  beforeEach(() => { sql("truncate public.reservation_appels"); });

  it("sonne, décroché, puis une fin qui ne redit pas l'heure du décroché : répondu, et non « en ligne » une heure", () => {
    expect(envoyer({})).toBe(true);
    expect(ecran()[0].situation).toBe("sonne");
    attendre(8);
    expect(envoyer(decroche())).toBe(true);
    expect(ecran()[0].situation).toBe("en_ligne");
    attendre(120);
    expect(envoyer({ state: "completed" })).toBe(true);
    const [a] = ecran();
    expect(a.situation).toBe("repondu");
    expect(a.finiLe).not.toBeNull();
  });

  it("la fin désigne le menu vocal ou un groupe, pas une personne : répondu quand même", () => {
    envoyer({}); envoyer(decroche()); attendre(90);
    expect(envoyer({ state: "completed", called_object_type: "ivr", called_user_id: null, user_id: null })).toBe(true);
    expect(ecran()[0].situation).toBe("repondu");
  });

  it("la fin redit l'heure du décroché : répondu, même deux secondes après", () => {
    envoyer({}); const d = decroche(); envoyer(d); attendre(2);
    envoyer({ state: "completed", answer_at: d.answer_at });
    expect(ecran()[0].situation).toBe("repondu");
  });

  it("un autre poste cesse de sonner juste après le décroché : la conversation continue, puis finit", () => {
    envoyer({}); envoyer(decroche()); attendre(3);
    expect(envoyer({ state: "completed" })).toBe(false);
    expect(ecran()[0].situation).toBe("en_ligne");
    attendre(200);
    expect(envoyer({ state: "completed" })).toBe(true);
    expect(ecran()[0].situation).toBe("repondu");
  });

  it("conversation de trois secondes sans autre nouvelle : finie au bout de cinq minutes au plus", () => {
    envoyer({}); envoyer(decroche()); attendre(3);
    envoyer({ state: "completed" });
    attendre(4 * 60);
    expect(ecran()[0].situation).toBe("en_ligne");
    attendre(2 * 60);
    expect(ecran()[0].situation).toBe("repondu");
  });

  it("mise en attente puis reprise : en ligne ; un doublon de fin ne réveille plus les écrans", () => {
    envoyer({}); const d = decroche(); envoyer(d); attendre(30);
    expect(envoyer({ state: "hold", answer_at: d.answer_at })).toBe(true);
    expect(ecran()[0].situation).toBe("en_ligne");
    expect(envoyer({ state: "answered", answer_at: d.answer_at })).toBe(true);
    attendre(30);
    expect(envoyer({ state: "completed" })).toBe(true);
    expect(envoyer({ state: "completed" })).toBe(false);
    expect(envoyer({ state: "ringing" })).toBe(false);
    expect(ecran()[0].situation).toBe("repondu");
  });

  it("personne ne décroche : manqué, à rappeler ; un autre poste qui sonne ensuite reprend l'appel", () => {
    envoyer({}); attendre(20);
    expect(envoyer({ state: "completed" })).toBe(true);
    let appels = ecran();
    expect(appels[0].situation).toBe("manque");
    expect(aRappeler(appels[0], appels)).toBe(true);
    attendre(3);
    expect(envoyer({ state: "ringing" })).toBe(true);
    expect(ecran()[0].situation).toBe("sonne");
    envoyer(decroche()); attendre(40); envoyer({ state: "completed" });
    appels = ecran();
    expect(appels).toHaveLength(1);
    expect(appels[0].situation).toBe("repondu");
  });

  it("le menu vocal « décroche » : l'appel sonne toujours, et sa fin en fait un appel manqué", () => {
    envoyer({ called_object_type: "ivr", called_user_id: null, user_id: null });
    envoyer({ ...decroche(), called_object_type: "ivr", called_user_id: null, user_id: null });
    expect(ecran()[0].situation).toBe("sonne");
    attendre(15);
    envoyer({ state: "completed", called_object_type: "ivr", called_user_id: null, user_id: null });
    expect(ecran()[0].situation).toBe("manque");
  });

  it("soixante appels nouveaux dans la minute : les suivants sont laissés de côté", () => {
    sql(`select public.noter_appel_reservation('${ETAB}', 'a' || i, '+3363998' || (1000 + i), 'sonne', now(), null) from generate_series(1, 61) i`);
    expect(sql("select count(*) from public.reservation_appels")).toBe("60");
  });

  it("les appels de plus de quatorze jours s'effacent au premier appel suivant", () => {
    envoyer({ id: 1 }); attendre(15 * 86_400);
    envoyer({ id: 2 });
    expect(sql("select string_agg(appel_id, ',') from public.reservation_appels")).toBe("2");
  });

  it("ni un visiteur ni un compte connecté ne lit la table ni n'appelle la fonction", () => {
    for (const role of ["anon", "authenticated"]) {
      expect(() => sql(`set role ${role}; select count(*) from public.reservation_appels`)).toThrow();
      expect(() => sql(`set role ${role}; select public.noter_appel_reservation('${ETAB}', 'x', null, 'sonne', now(), null)`)).toThrow();
    }
  });
});
