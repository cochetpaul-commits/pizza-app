import { NextRequest, NextResponse } from "next/server";
import { EtabError, getEtablissement } from "@/lib/getEtablissement";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { ligneWeightG } from "@/components/fiche/ficheTypes";
import { calculerPesee } from "@/lib/fiche/pesee";
import { repercuterFiche } from "@/lib/fiche/recalculServeur";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * Pesée après cuisson (23/12/2026) : ouverte à toute personne connectée de l'établissement, cuisine comprise.
 * Aucun montant n'est renvoyé : le coût au kilo de la fiche et le coût des plats qui l'utilisent sont
 * recalculés côté serveur. `effacer: true` retire la pesée (retour au poids cru).
 */
export async function POST(req: NextRequest) {
  let etabId: string, userId: string;
  try { ({ etabId, userId } = await getEtablissement(req)); }
  catch (e) { return NextResponse.json({ error: e instanceof EtabError ? e.message : "Non authentifié" }, { status: e instanceof EtabError ? e.status : 401 }); }

  const corps = (await req.json().catch(() => null)) as { id?: string; depart_g?: number; obtenu_g?: number; effacer?: boolean } | null;
  const id = String(corps?.id ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: "Fiche inconnue" }, { status: 400 });

  const [{ data: fiche }, { data: etab }, { data: lignes }, { data: profil }] = await Promise.all([
    supabaseAdmin.from("kitchen_recipes").select("id, name, establishments, is_active").eq("id", id).maybeSingle(),
    supabaseAdmin.from("etablissements").select("slug").eq("id", etabId).maybeSingle(),
    supabaseAdmin.from("kitchen_recipe_lines").select("qty, unit").eq("recipe_id", id),
    supabaseAdmin.from("profiles").select("display_name").eq("id", userId).maybeSingle(),
  ]);
  if (!fiche || fiche.is_active === false) return NextResponse.json({ error: "Fiche inconnue" }, { status: 404 });
  const etabs = fiche.establishments as string[] | null;
  if (Array.isArray(etabs) && etabs.length > 0 && !etabs.includes(String(etab?.slug ?? ""))) return NextResponse.json({ error: "Cette fiche n'est pas à cet établissement" }, { status: 403 });

  const poidsCru = (lignes ?? []).reduce((a, l) => a + ligneWeightG({ quantite: Number(l.qty) || 0, unite: l.unit as string | null }), 0);
  let maj: Record<string, unknown>;
  let cuit: number | null = null, rendement: number | null = null;
  if (corps?.effacer) {
    maj = { cooked_weight_g: null, pesee_depart_g: null, pesee_obtenu_g: null, pesee_le: null, pesee_par: null };
  } else {
    const p = calculerPesee(poidsCru, Number(corps?.depart_g), Number(corps?.obtenu_g));
    if (!p) return NextResponse.json({ error: "Poids à vérifier : il faut le poids cru de départ et le poids obtenu, en grammes." }, { status: 400 });
    cuit = p.cuit_g; rendement = Math.round(p.rendement * 1000) / 10;
    maj = { cooked_weight_g: p.cuit_g, pesee_depart_g: Number(corps?.depart_g), pesee_obtenu_g: Number(corps?.obtenu_g), pesee_le: new Date().toISOString(), pesee_par: (profil?.display_name as string | null) ?? null };
  }
  const { error } = await supabaseAdmin.from("kitchen_recipes").update(maj).eq("id", id);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });

  let fichesRecalculees = 0;
  try { fichesRecalculees = (await repercuterFiche(id)).ecrites; }
  catch (e) { return NextResponse.json({ ok: true, cuit_g: cuit, rendement_pct: rendement, recalcul: false, avertissement: e instanceof Error ? e.message : "Recalcul impossible" }); }
  return NextResponse.json({ ok: true, cuit_g: cuit, rendement_pct: rendement, recalcul: true, fiches_recalculees: fichesRecalculees });
}
