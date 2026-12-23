import { describe, expect, it, vi } from "vitest";
import fs from "fs";
vi.mock("@/lib/supabaseAdmin", () => ({ supabaseAdmin: {} }));
import { calculerDepuis, majRecalcul } from "@/lib/fiche/recalculServeur";

const chemin = process.env.COPIE_FICHES ?? "";
describe.skipIf(!chemin)("recalcul complet sur une copie des fiches", () => {
  it("aucun poids ne change", () => {
    const d = JSON.parse(fs.readFileSync(chemin, "utf8"));
    const avant = new Map<string, number | null>(d.recs.map((r: { id: string; yield_grams: number | null }) => [r.id, r.yield_grams]));
    const copie = new Map<string, Record<string, unknown>>(d.recs.map((r: Record<string, unknown>) => [r.id as string, { ...r }]));
    const { couts, changements } = calculerDepuis(d.ings, d.offres ?? [], d.recs, d.lignes);
    const colonnes = new Set<string>();
    for (const ch of changements.filter((c) => !c.ignoree)) {
      const maj = majRecalcul(copie.get(ch.id) as { sell_price: number | null }, couts.get(ch.id)!);
      Object.keys(maj).forEach((k) => colonnes.add(k));
      Object.assign(copie.get(ch.id)!, maj);
    }
    const differences = [...copie.values()].filter((r) => r.yield_grams !== avant.get(r.id as string));
    const ancien = d.recs.map((r: { id: string; name: string; yield_grams: number | null; cooked_weight_g: number | null }) => {
      const c = couts.get(r.id)!; const ref = Number(r.cooked_weight_g) > 0 ? Number(r.cooked_weight_g) : c.poids_cru;
      return { nom: r.name, enregistre: Number(r.yield_grams ?? 0), ancien_code: ref > 0 ? Math.round(ref) : 0 };
    }).filter((x: { enregistre: number; ancien_code: number }) => x.enregistre !== x.ancien_code);
    fs.writeFileSync(process.env.SORTIE as string, JSON.stringify({ fiches: d.recs.length, poids_releves: avant.size, differences_poids: differences.length, colonnes_ecrites: [...colonnes].sort(), changements, ancien_code_aurait_change: ancien }, null, 1));
    expect(differences).toEqual([]);
    expect([...colonnes].some((k) => /yield|weight|qty|portions/.test(k))).toBe(false);
  });
});
