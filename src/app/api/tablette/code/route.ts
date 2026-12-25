import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { appelantActif, etabOuvert, RESPONSABLES } from "@/lib/permissionServeur";
import { CODE_VALIDE, hacherCode, verifierCode } from "@/lib/tablette/codePin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Responsable appelant et employé visé (25/12/2026) : un manager ne lit et ne fixe que le code d'une personne
 * de ses établissements ; les administrateurs, de tout le monde. Un employé d'ailleurs est « introuvable ».
 */
async function cible(req: NextRequest, employeId: string) {
  const a = await appelantActif(req);
  if (a instanceof NextResponse) return a;
  if (!RESPONSABLES.includes(a.role)) return NextResponse.json({ error: "Accès réservé" }, { status: 403 });
  if (!employeId) return NextResponse.json({ error: "employe_id requis" }, { status: 400 });
  const { data: emp } = await supabaseAdmin.from("employes").select("id, etablissement_id, etablissements_ids, code_pin_hash, code_pin").eq("id", employeId).maybeSingle();
  if (!emp || !etabOuvert(a, [emp.etablissement_id as string | null, ...((emp.etablissements_ids as string[] | null) ?? [])])) return NextResponse.json({ error: "Employé introuvable" }, { status: 404 });
  return emp;
}

/** GET /api/tablette/code?employe_id=… — l'employé a-t-il un code, et lequel (responsables seulement, 03/11/2026) */
export async function GET(req: NextRequest) {
  const data = await cible(req, req.nextUrl.searchParams.get("employe_id") ?? "");
  if (data instanceof NextResponse) return data;
  return NextResponse.json({ defini: !!data?.code_pin_hash, code: data?.code_pin_hash ? (data?.code_pin ?? null) : null });
}

/**
 * POST /api/tablette/code { employe_id, code } — fixe (ou retire, code vide) le code tablette d'un employé.
 * Réservé aux admins et managers. Le code doit être unique parmi les employés actifs du même établissement.
 */
export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => ({}))) as { employe_id?: string; code?: string };
  const employeId = String(body.employe_id ?? "");
  const code = String(body.code ?? "").trim();
  const emp = await cible(req, employeId);
  if (emp instanceof NextResponse) return emp;
  if (code && !CODE_VALIDE.test(code)) return NextResponse.json({ error: "Le code doit faire 4 chiffres" }, { status: 400 });
  if (code) {
    const { data: autres } = await supabaseAdmin.from("employes").select("id, code_pin_hash").eq("etablissement_id", emp.etablissement_id).eq("actif", true).neq("id", employeId).not("code_pin_hash", "is", null);
    if ((autres ?? []).some((a) => verifierCode(code, a.code_pin_hash as string))) return NextResponse.json({ error: "Ce code est déjà pris par quelqu'un d'autre : choisis-en un autre" }, { status: 409 });
  }
  const { error } = await supabaseAdmin.from("employes").update({ code_pin_hash: code ? hacherCode(code) : null, code_pin: code || null }).eq("id", employeId);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true, defini: !!code });
}
