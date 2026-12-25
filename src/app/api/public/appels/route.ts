import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { etapeInconnue, lireEvenement } from "@/lib/reservationsAppels";
import { absentEnBase } from "../../reservations/courriel";
import { empreinteDe, estCode, noterAppel } from "../../reservations/telephone";
import { prevenirAppel } from "../../reservations/alerteAppel";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Les appels du restaurant, envoyés par Ubefone (25/12/2026). POST ?cle=<code secret>, corps JSON d'un « call_event ».
 * Ouverte sans connexion : Ubefone n'a ni compte ni signature, sa documentation conseille un code dans l'adresse. Le code
 * (256 bits) désigne l'établissement ; la base n'en garde que l'empreinte, et la direction peut le refaire à tout moment.
 * Écriture seule : la réponse est la même que l'appel soit noté ou laissé de côté, et ne dit rien d'un client.
 * Pas de compteur d'essais : un code au hasard ne se devine pas, et le compter coûterait autant à la base que de le lire.
 * 404 code absent, mal formé ou inconnu, ou base pas encore à jour ; 413 envoi trop gros ; 500 base muette. Aucun numéro dans les journaux.
 */
const TAILLE_MAX = 20_000;
const json = (corps: unknown, status = 200) => NextResponse.json(corps, { status, headers: { "Cache-Control": "no-store" } });

export async function POST(req: NextRequest) {
  const code = req.nextUrl.searchParams.get("cle");
  if (!estCode(code)) return json({ error: "Adresse inconnue." }, 404);
  if (Number(req.headers.get("content-length") ?? 0) > TAILLE_MAX) return json({ error: "Envoi trop gros." }, 413);
  const { data, error } = await supabaseAdmin.from("reservation_telephonie").select("etablissement_id, canal").eq("empreinte", empreinteDe(code)).maybeSingle();
  if (error && absentEnBase(error)) return json({ error: "Adresse inconnue." }, 404);
  if (error) { console.error("[appels] lecture du branchement :", error.code); return json({ error: "Réessayez." }, 500); }
  if (!data) return json({ error: "Adresse inconnue." }, 404);

  const texte = await req.text().catch(() => "");
  if (texte.length > TAILLE_MAX) return json({ error: "Envoi trop gros." }, 413);
  let corps: unknown = null;
  try { corps = JSON.parse(texte); } catch { /* illisible : laissé de côté, comme un message d'un autre genre */ }
  const e = lireEvenement(corps, new Date());
  const inconnue = e ? null : etapeInconnue(corps);
  if (inconnue) console.error("[appels] étape inconnue :", inconnue);
  if (e) {
    try {
      // Appel nouveau : les appareils qui l'ont demandé sont prévenus, application fermée. Jamais une erreur.
      if (await noterAppel(data.etablissement_id as string, data.canal as string, e)) await prevenirAppel(data.etablissement_id as string, e);
    } catch (x) {
      console.error("[appels] étape non notée :", x instanceof Error ? x.message : "erreur");
      return json({ error: "Réessayez." }, 500);
    }
  }
  return json({ ok: true });
}
