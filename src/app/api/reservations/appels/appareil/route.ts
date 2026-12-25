import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { CLE_APPAREILS, avecAppareil, sansAppareil } from "@/lib/reservationsAppelsAlerte";
import { verifierJeton } from "@/lib/tablette/jeton";
import { accesReservations, ecrireParam } from "../../acces";
import { empreinteAppareil, lireAppareilsEtab } from "../../alerteAppel";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Cet appareil veut-il être prévenu des appels quand l'application est fermée ? (25/12/2026)
 * POST { action: "etat" | "activer" | "arreter", adresse } où `adresse` est l'adresse d'envoi des notifications de cet
 * appareil, déjà enregistrée pour ce compte (/api/push/subscribe) ; « etat » sans adresse dit seulement si l'appelant peut activer.
 * Activer : managers et direction seulement (décision de Paul du 25/12/2026), soit par leur compte, soit sur la tablette
 * partagée par leur code à quatre chiffres. Lire et arrêter : toute personne qui a le cahier. Rend { actif, peut }. La base ne garde que l'empreinte de l'adresse.
 */
const json = (corps: unknown, status = 200) => NextResponse.json(corps, { status, headers: { "Cache-Control": "no-store" } });
const PANNE = "Le choix n'a pas pu être enregistré. Réessayez.";

/**
 * Sur la tablette partagée, le compte connecté est celui de la tablette : le responsable est la personne qui a tapé son
 * code (jeton signé, valable pour cet établissement), si sa fiche est liée à un compte de manager ou de direction actif.
 */
async function responsableParCode(req: NextRequest, etabId: string): Promise<boolean> {
  const jeton = verifierJeton(req.headers.get("x-employe-tablette"));
  if (!jeton || jeton.etab_id !== etabId) return false;
  const { data: e } = await supabaseAdmin.from("employes").select("auth_user_id").eq("id", jeton.employe_id).eq("etablissement_id", etabId).eq("actif", true).maybeSingle();
  if (!e?.auth_user_id) return false;
  const { data: p } = await supabaseAdmin.from("profiles").select("role, etablissements_access, desactive_le").eq("id", e.auth_user_id as string).maybeSingle();
  if (!p || p.desactive_le) return false;
  return p.role === "group_admin" || (p.role === "manager" && ((p.etablissements_access as string[] | null) ?? []).includes(etabId));
}

export async function POST(req: NextRequest) {
  const a = await accesReservations(req);
  if ("erreur" in a) return a.erreur;
  const c = (await req.json().catch(() => null)) as { action?: unknown; adresse?: unknown } | null;
  const peut = a.manager || (await responsableParCode(req, a.etabId));
  if (c?.action === "etat" && c.adresse == null) return json({ actif: false, peut });
  const adresse = typeof c?.adresse === "string" && c.adresse.length <= 2000 && /^https:\/\//.test(c.adresse) ? c.adresse : null;
  if (!adresse || (c?.action !== "etat" && c?.action !== "activer" && c?.action !== "arreter")) return json({ error: "Envoi illisible." }, 400);
  const empreinte = empreinteAppareil(adresse);
  for (let essai = 0; essai < 3; essai++) {
    let lu;
    try { lu = await lireAppareilsEtab(a.etabId); } catch { return json({ error: PANNE }, 500); }
    const actif = lu.appareils.some((x) => x.compte === a.userId && x.empreinte === empreinte);
    if (c.action === "etat" || (c.action === "arreter") === !actif) return json({ actif, peut });
    if (c.action === "activer" && !peut) return json({ error: "Réservé aux managers et à la direction." }, 403);
    let suite = sansAppareil(lu.appareils, a.userId, empreinte);
    if (c.action === "activer") {
      // Seul un appareil déjà abonné sous ce compte peut être ajouté : pas d'adresse d'un autre
      const { data, error } = await supabaseAdmin.from("push_subscriptions").select("id").eq("user_id", a.userId).eq("endpoint", adresse).limit(1);
      if (error) return json({ error: PANNE }, 500);
      if ((data ?? []).length === 0) return json({ error: "Activez d'abord les notifications sur cet appareil." }, 409);
      const ajoute = avecAppareil(lu.appareils, { compte: a.userId, empreinte, le: new Date().toISOString() });
      if (!ajoute) return json({ error: "Trop d'appareils sont déjà prévenus. Arrêtez-en un d'abord." }, 409);
      suite = ajoute;
    }
    const ecrit = await ecrireParam(a.etabId, a.userId, CLE_APPAREILS, { appareils: suite }, lu.version);
    if (ecrit === "ok") return json({ actif: c.action === "activer", peut });
    if (ecrit === "erreur") return json({ error: PANNE }, 500);
  }
  return json({ error: PANNE }, 409);
}
