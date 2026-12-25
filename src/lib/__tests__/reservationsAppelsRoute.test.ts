import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

/** La route ouverte des appels, avec une fausse base : ce qu'elle répond tant que la migration manque, et après. */
const base = vi.hoisted(() => ({ lecture: { data: null as unknown, error: null as unknown }, notes: [] as Record<string, unknown>[], lectures: 0 }));
vi.mock("@/lib/supabaseAdmin", () => ({
  supabaseAdmin: {
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => { base.lectures++; return base.lecture; } }) }) }),
    rpc: async (_: string, p: Record<string, unknown>) => { base.notes.push(p); return { data: false, error: null }; },
  },
}));
import { POST } from "@/app/api/public/appels/route";

const CODE = "A".repeat(43);
const corps = { type: "call_event", data: { id: 2548, state: "ringing", caller_number: "+33639980001", caller_user_id: null, called_object_type: "user", called_user_id: 6, call_at: null, answer_at: null } };
const envoyer = (cle: string | null, c: unknown = corps) => POST(new NextRequest(`http://exemple.fr/api/public/appels${cle ? `?cle=${cle}` : ""}`, { method: "POST", body: JSON.stringify(c) }));

describe("POST /api/public/appels", () => {
  const journal = vi.spyOn(console, "error").mockImplementation(() => {});
  beforeEach(() => { base.lecture = { data: null, error: null }; base.notes = []; base.lectures = 0; journal.mockClear(); });

  it("sans code ou code mal formé : 404, sans rien lire en base", async () => {
    for (const cle of [null, "court", `${CODE}!`]) expect((await envoyer(cle)).status).toBe(404);
    expect(base.lectures).toBe(0);
  });
  it("migration pas encore appliquée : 404 comme une adresse inconnue, sans ligne au journal de l'hébergeur", async () => {
    for (const code of ["PGRST205", "42P01"]) {
      base.lecture = { data: null, error: { code } };
      expect((await envoyer(CODE)).status).toBe(404);
    }
    expect(journal).not.toHaveBeenCalled();
    expect(base.notes).toHaveLength(0);
  });
  it("code inconnu : 404, rien n'est noté", async () => {
    expect((await envoyer(CODE)).status).toBe(404);
    expect(base.notes).toHaveLength(0);
  });
  it("base muette : 500, et le journal ne porte que le code de l'erreur", async () => {
    base.lecture = { data: null, error: { code: "57014", message: "+33639980001" } };
    expect((await envoyer(CODE)).status).toBe(500);
    expect(JSON.stringify(journal.mock.calls)).not.toContain("3363998");
  });
  it("code connu : l'appel est noté pour l'établissement du code, la réponse ne dit rien", async () => {
    base.lecture = { data: { etablissement_id: "etab-du-code", canal: "appels-x" }, error: null };
    const r = await envoyer(CODE, { ...corps, data: { ...corps.data, etablissement_id: "un-autre" } });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ ok: true });
    expect(base.notes).toEqual([expect.objectContaining({ p_etab: "etab-du-code", p_appel: "2548", p_telephone: "+33639980001", p_etat: "sonne" })]);
  });
  it("message d'un autre genre ou illisible : accepté, rien n'est noté", async () => {
    base.lecture = { data: { etablissement_id: "e", canal: "c" }, error: null };
    for (const c of [{ type: "autre" }, "texte", { type: "call_event", data: { ...corps.data, caller_user_id: 6 } }]) expect((await envoyer(CODE, c)).status).toBe(200);
    expect(base.notes).toHaveLength(0);
  });
});
