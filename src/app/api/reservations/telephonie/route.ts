import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { normaliserTelephone } from "@/lib/reservations";
import { PREFIXE_ESSAI } from "@/lib/reservationsAppels";
import { accesReservations } from "../acces";
import { absentEnBase, origineSuivi } from "../courriel";
import { empreinteDe, noterAppel, nouveauCanal, nouveauCode } from "../telephone";
import { prevenirAppel } from "../alerteAppel";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Le branchement de la téléphonie (25/12/2026). Lecture : managers et direction. Écriture : direction seulement.
 * GET : { pret, branche, creeLe, dernierAppel, direction } ; `pret` faux : la base n'a pas encore les tables.
 * POST { action: "adresse" } : fabrique l'adresse à coller dans Ubefone et la rend une seule fois ; l'ancienne ne répond plus.
 * POST { action: "essai", telephone } : un faux appel sur les écrans de l'équipe, rien ne part chez Ubefone.
 * DELETE : débranche ; l'adresse ne répond plus et les appels notés sont effacés.
 * Une copie d'essai écrit dans la vraie base : dès que de vrais appels arrivent, l'adresse et l'essai y sont refusés.
 */
const json = (corps: unknown, status = 200) => NextResponse.json(corps, { status, headers: { "Cache-Control": "no-store" } });
const PANNE = "Le branchement n'a pas pu être enregistré. Réessayez.", PAS_PRET = "La base n'est pas encore prête pour les appels.";

const COPIE = "Le téléphone est déjà en service : faites-le depuis la vraie application, pas depuis une copie d'essai.";
/** Copie d'essai ou poste de développement, alors qu'Ubefone envoie déjà de vrais appels */
async function copieEnService(etabId: string): Promise<boolean> {
  if (process.env.VERCEL_ENV === "production") return false;
  const { data } = await supabaseAdmin.from("reservation_appels").select("id").eq("etablissement_id", etabId).not("appel_id", "like", `${PREFIXE_ESSAI}%`).limit(1);
  return (data ?? []).length > 0;
}

export async function GET(req: NextRequest) {
  const a = await accesReservations(req);
  if ("erreur" in a) return a.erreur;
  if (!a.manager) return json({ error: "Réservé aux managers et à la direction." }, 403);
  const [t, d] = await Promise.all([
    supabaseAdmin.from("reservation_telephonie").select("cree_le").eq("etablissement_id", a.etabId).maybeSingle(),
    supabaseAdmin.from("reservation_appels").select("sonne_le").eq("etablissement_id", a.etabId).not("appel_id", "like", `${PREFIXE_ESSAI}%`).order("sonne_le", { ascending: false }).limit(1),
  ]);
  const erreur = t.error ?? d.error;
  if (erreur && !absentEnBase(erreur)) return json({ error: "Le branchement n'a pas pu être lu." }, 500);
  return json({ pret: !erreur, branche: !!t.data, creeLe: t.data?.cree_le ?? null, dernierAppel: d.data?.[0]?.sonne_le ?? null, direction: a.direction });
}

export async function POST(req: NextRequest) {
  const a = await accesReservations(req);
  if ("erreur" in a) return a.erreur;
  if (!a.direction) return json({ error: "Réservé à la direction." }, 403);
  const c = (await req.json().catch(() => null)) as { action?: unknown; telephone?: unknown } | null;
  if ((c?.action === "adresse" || c?.action === "essai") && (await copieEnService(a.etabId))) return json({ error: COPIE }, 409);
  if (c?.action === "adresse") {
    // Sans adresse publique, celle de la page ouverte : une copie d'essai donnerait une adresse qu'Ubefone ne peut pas joindre
    const origine = origineSuivi() ?? req.nextUrl.origin, code = nouveauCode();
    const { error } = await supabaseAdmin.from("reservation_telephonie").upsert({ etablissement_id: a.etabId, empreinte: empreinteDe(code), canal: nouveauCanal(), cree_le: new Date().toISOString(), cree_par: a.userId }, { onConflict: "etablissement_id" });
    if (error) return json({ error: absentEnBase(error) ? PAS_PRET : PANNE }, absentEnBase(error) ? 409 : 500);
    return json({ adresse: `${origine}/api/public/appels?cle=${code}` });
  }
  if (c?.action === "essai") {
    const telephone = normaliserTelephone(c.telephone);
    if (!telephone) return json({ error: "Ce numéro n'est pas reconnu." }, 400);
    const { data, error } = await supabaseAdmin.from("reservation_telephonie").select("canal").eq("etablissement_id", a.etabId).maybeSingle();
    if (error) return json({ error: absentEnBase(error) ? PAS_PRET : PANNE }, absentEnBase(error) ? 409 : 500);
    if (!data) return json({ error: "Créez d'abord l'adresse." }, 409);
    const essai = { appel: `${PREFIXE_ESSAI}${randomUUID()}`, telephone, etat: "sonne" as const, sonneLe: new Date().toISOString(), decrocheLe: null };
    try { if (await noterAppel(a.etabId, data.canal as string, essai)) await prevenirAppel(a.etabId, essai); }
    catch { return json({ error: "L'essai n'est pas parti. Réessayez." }, 500); }
    return json({ ok: true });
  }
  return json({ error: "Envoi illisible." }, 400);
}

export async function DELETE(req: NextRequest) {
  const a = await accesReservations(req);
  if ("erreur" in a) return a.erreur;
  if (!a.direction) return json({ error: "Réservé à la direction." }, 403);
  if (await copieEnService(a.etabId)) return json({ error: COPIE }, 409);
  const { error } = await supabaseAdmin.from("reservation_telephonie").delete().eq("etablissement_id", a.etabId);
  if (error) return json({ error: PANNE }, 500);
  // Débranché, les numéros n'ont plus de raison d'être gardés ; ratés, la tâche de la nuit les efface à quatorze jours
  const { error: e2 } = await supabaseAdmin.from("reservation_appels").delete().eq("etablissement_id", a.etabId);
  if (e2) return json({ error: "Téléphone débranché, mais la liste des appels n'a pas pu être effacée. Elle s'efface seule en quatorze jours." }, 500);
  return json({ ok: true });
}
