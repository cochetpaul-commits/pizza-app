import { describe, expect, it } from "vitest";
import { aRappeler, appelsAuBandeau, etapeInconnue, lireEvenement, regrouperAppels, type LigneAppel } from "@/lib/reservationsAppels";

const T = new Date("2027-01-05T18:00:00.000Z"), a = (s: number) => new Date(T.getTime() + s * 1000).toISOString();
// L'exemple de la documentation d'Ubefone, avec un numéro inventé
const message = (d: Record<string, unknown> = {}) => ({ type: "call_event", data: { answer_at: null, call_at: a(-1), called_number: "4680", called_object_id: 6, called_object_type: "user", called_user_id: 6, caller_number: "+33639980001", caller_user_id: null, cti_context: [], id: 2548, original_called_number: "+33639980099", state: "ringing", user_id: 6, xfer_call_id: null, ...d } });

describe("un message d'Ubefone", () => {
  it("un appel de l'extérieur qui sonne, puis décroché, puis fini", () => {
    expect(lireEvenement(message(), T)).toEqual({ appel: "2548", telephone: "+33639980001", etat: "sonne", sonneLe: a(-1), decrocheLe: null });
    expect(lireEvenement(message({ state: "answered", answer_at: a(0) }), T)).toMatchObject({ etat: "decroche", decrocheLe: a(0) });
    expect(lireEvenement(message({ state: "completed" }), T)).toMatchObject({ etat: "fini", decrocheLe: null });
  });
  it("laisse de côté l'équipe qui appelle, les appels entre postes et le reste", () => {
    expect(lireEvenement(message({ caller_user_id: 6 }), T)).toBeNull();
    expect(lireEvenement(message({ caller_number: "4681" }), T)).toBeNull();
    expect(lireEvenement(message({ state: "autre" }), T)).toBeNull();
    expect(lireEvenement(message({ id: "a b" }), T)).toBeNull();
    for (const x of [null, "x", {}, { type: "call_event" }, { type: "autre", data: {} }]) expect(lireEvenement(x, T)).toBeNull();
  });
  it("un numéro masqué reste un appel, sans numéro", () => {
    for (const n of [null, "", "anonymous"]) expect(lireEvenement(message({ caller_number: n }), T)).toMatchObject({ telephone: null });
  });
  it("le menu vocal ou le répondeur ne décroche pas à la place de l'équipe", () => {
    expect(lireEvenement(message({ state: "answered", answer_at: a(0), called_object_type: "ivr", called_user_id: null }), T)).toMatchObject({ etat: "sonne", decrocheLe: null });
  });
  it("un groupe de postes : décroché par une personne", () => {
    expect(lireEvenement(message({ state: "answered", answer_at: a(0), called_object_type: "group", called_user_id: 6 }), T)).toMatchObject({ etat: "decroche" });
  });
  it("une heure illisible ou lointaine devient l'heure de réception", () => {
    expect(lireEvenement(message({ call_at: "2022-04-21T10:04:27.000Z" }), T)?.sonneLe).toBe(T.toISOString());
    // Une heure à venir passerait devant tous les vrais appels ; sans fuseau, elle serait lue de travers
    for (const h of [a(3600), a(-60).replace("Z", "")]) expect(lireEvenement(message({ call_at: h }), T)?.sonneLe).toBe(T.toISOString());
    expect(lireEvenement(message({ call_at: a(60) }), T)?.sonneLe).toBe(a(60));
  });
  it("la mise en attente, et la fin qui redit l'heure du décroché", () => {
    expect(lireEvenement(message({ state: "hold", answer_at: a(-20) }), T)).toMatchObject({ etat: "attente", decrocheLe: a(-20) });
    expect(lireEvenement(message({ state: "completed", answer_at: a(-20) }), T)).toMatchObject({ etat: "fini", decrocheLe: a(-20) });
  });
  it("une étape inconnue se dit dans les journaux, un mot piégé ne casse rien", () => {
    for (const x of ["constructor", "__proto__", "toString"]) expect(lireEvenement(message({ state: x }), T)).toBeNull();
    expect(etapeInconnue(message({ state: "voicemail" }))).toBe("voicemail");
    expect(etapeInconnue(message({ state: "06 39 98 00 01" }))).toBe("illisible");
    expect(etapeInconnue(message())).toBeNull();
    expect(etapeInconnue(null)).toBeNull();
  });
  it("un numéro étranger sans son « + »", () => {
    expect(lireEvenement(message({ caller_number: "447700900123" }), T)?.telephone).toBe("+447700900123");
  });
});

let n = 0;
const ligne = (p: Partial<LigneAppel>): LigneAppel => ({ id: `l${++n}`, appel_id: `${n}`, telephone: "+33639980001", etat: "sonne", sonne_le: a(-10), decroche_le: null, fini_le: null, maj_le: p.fini_le ?? p.decroche_le ?? p.sonne_le ?? a(-10), rappele_le: null, ...p });
const fini = { etat: "fini" as const };

describe("les appels à l'écran", () => {
  it("un poste qui sonne et l'autre qui décroche : un seul appel, en ligne", () => {
    const g = regrouperAppels([ligne({}), ligne({ sonne_le: a(-9), etat: "decroche", decroche_le: a(-2) })], T);
    expect(g).toHaveLength(1);
    expect(g[0]).toMatchObject({ situation: "en_ligne", finiLe: null });
    expect(g[0].ids).toHaveLength(2);
  });
  it("sans personne au bout : manqué, montré une minute, à rappeler", () => {
    const g = regrouperAppels([ligne({ ...fini, fini_le: a(-5) })], T);
    expect(g[0].situation).toBe("manque");
    expect(appelsAuBandeau(g, T)).toHaveLength(1);
    expect(appelsAuBandeau(g, new Date(T.getTime() + 61_000))).toHaveLength(0);
    expect(aRappeler(g[0], g)).toBe(true);
  });
  it("il rappelle après avoir raccroché : deux appels, et le premier n'est plus à rappeler", () => {
    const g = regrouperAppels([ligne({ ...fini, sonne_le: a(-50), fini_le: a(-40) }), ligne({ ...fini, sonne_le: a(-20), decroche_le: a(-15), fini_le: a(-3) })], T);
    expect(g.map((x) => x.situation)).toEqual(["repondu", "manque"]);
    expect(aRappeler(g[1], g)).toBe(false);
  });
  it("le poste sonne vingt secondes après le menu vocal : le même appel", () => {
    expect(regrouperAppels([ligne({ sonne_le: a(-30) }), ligne({ sonne_le: a(-10) })], T)).toHaveLength(1);
  });
  it("coupé, il rappelle aussitôt : un nouvel appel, qui sonne", () => {
    const g = regrouperAppels([ligne({ ...fini, sonne_le: a(-30), decroche_le: a(-25), fini_le: a(-4) }), ligne({ sonne_le: a(-30) }), ligne({ sonne_le: a(-1) })], T);
    expect(g.map((x) => x.situation)).toEqual(["sonne", "repondu"]);
  });
  it("la fin jamais reçue n'occupe pas l'écran pour toujours", () => {
    const g = regrouperAppels([ligne({ sonne_le: a(-600), maj_le: a(-600) })], T);
    expect(g[0].situation).toBe("manque");
    expect(appelsAuBandeau(g, T)).toHaveLength(0);
  });
  it("numéros masqués : jamais réunis, ni montrés, ni à rappeler", () => {
    const g = regrouperAppels([ligne({ telephone: null }), ligne({ telephone: null, ...fini, fini_le: a(-5) })], T);
    expect(g).toHaveLength(2);
    expect(appelsAuBandeau(g, T)).toHaveLength(0);
    expect(g.some((x) => aRappeler(x, g))).toBe(false);
  });
  it("un « fini » juste après le décroché : en ligne, puis terminé bien avant une heure", () => {
    const l = [ligne({ etat: "decroche", sonne_le: a(-20), decroche_le: a(-10), fini_le: a(-8) })];
    expect(regrouperAppels(l, T)[0].situation).toBe("en_ligne");
    expect(regrouperAppels(l, new Date(T.getTime() + 6 * 60_000))[0].situation).toBe("repondu");
  });
  it("un essai ne touche pas au vrai appel du même numéro, et s'arrête vite", () => {
    const l = [ligne({ ...fini, sonne_le: a(-50), fini_le: a(-40) }), ligne({ appel_id: "essai-9", sonne_le: a(-10) })], g = regrouperAppels(l, T);
    expect(g.map((x) => [x.essai, x.situation])).toEqual([[true, "sonne"], [false, "manque"]]);
    expect(aRappeler(g[1], g)).toBe(true);
    expect(regrouperAppels(l, new Date(T.getTime() + 25_000))[0].situation).toBe("manque");
  });
  it("noté rappelé, ou un essai : plus à rappeler", () => {
    const g = regrouperAppels([ligne({ ...fini, fini_le: a(-5), rappele_le: a(-1) }), ligne({ ...fini, fini_le: a(-5), telephone: "+33639980002", appel_id: "essai-1" })], T);
    expect(g.filter((x) => aRappeler(x, g))).toHaveLength(0);
  });
});
