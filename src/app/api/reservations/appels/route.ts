import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { aRappeler, appelsAuBandeau, regrouperAppels, type Appel, type AppelVu, type ReponseAppels } from "@/lib/reservationsAppels";
import { accesReservations, lireReglagesEtab } from "../acces";
import { absentEnBase } from "../courriel";
import { lireLignes, reconnaitre } from "../telephone";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Les appels du restaurant, pour l'équipe qui a le cahier (accesReservations), bornés à l'établissement en cours.
 * GET : les appels du bandeau (en cours, ou finis depuis moins d'une minute) et combien il en reste à rappeler sur deux jours.
 *   Téléphonie pas branchée, ou base pas à jour : { configure: false }, et l'écran cesse de demander.
 * GET ?recents=1 : la liste des quatorze derniers jours, 300 appels au plus. GET ?id=<uuid> : un seul appel, pour préremplir une réservation.
 * POST { ids, regle } : l'équipe a rappelé (ou non). Aucun numéro dans les journaux.
 */
const JOUR_MS = 86_400_000, RECENTS_MAX = 300;
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const json = (corps: unknown, status = 200) => NextResponse.json(corps, { status, headers: { "Cache-Control": "no-store" } });
const RIEN: ReponseAppels = { configure: false, canal: null, appels: [], aRappeler: 0, niveaux: [] };

export async function GET(req: NextRequest) {
  const a = await accesReservations(req);
  if ("erreur" in a) return a.erreur;
  const { data: branchement, error } = await supabaseAdmin.from("reservation_telephonie").select("canal").eq("etablissement_id", a.etabId).maybeSingle();
  if (error && !absentEnBase(error)) return json({ error: "Les appels n'ont pas pu être lus." }, 500);
  if (!branchement) return json(RIEN);
  const recents = req.nextUrl.searchParams.get("recents") === "1", id = req.nextUrl.searchParams.get("id");
  if (id != null && !UUID.test(id)) return json({ error: "Appel inconnu." }, 400);
  const maintenant = new Date();
  try {
    const tous = regrouperAppels(await lireLignes(a.etabId, new Date(maintenant.getTime() - (recents || id ? 14 : 2) * JOUR_MS)), maintenant);
    const choisis: Appel[] = id ? tous.filter((x) => x.ids.includes(id)) : recents ? tous.slice(0, RECENTS_MAX) : appelsAuBandeau(tous, maintenant).slice(0, 5);
    const [connus, niveaux] = choisis.length === 0 ? [new Map() as Awaited<ReturnType<typeof reconnaitre>>, []] as const : await Promise.all([
      reconnaitre(a.etabId, choisis.flatMap((x) => x.telephone ?? []), a.manager),
      // Ils ne servent qu'à une pastille : illisibles, les appels s'affichent quand même
      lireReglagesEtab(a.etabId).then((r) => r.habitues, () => []),
    ]);
    const appels = choisis.map((x): AppelVu => ({ ...x, aRappeler: aRappeler(x, tous), client: null, prochaine: null, ...(x.telephone ? connus.get(x.telephone) : undefined) }));
    return json({ configure: true, canal: branchement.canal as string, appels, aRappeler: tous.filter((x) => Date.parse(x.sonneLe) > maintenant.getTime() - 2 * JOUR_MS && aRappeler(x, tous)).length, niveaux: [...niveaux] } satisfies ReponseAppels);
  } catch (e) {
    console.error("[appels] lecture :", e instanceof Error ? e.message : "erreur");
    return json({ error: "Les appels n'ont pas pu être lus." }, 500);
  }
}

export async function POST(req: NextRequest) {
  const a = await accesReservations(req);
  if ("erreur" in a) return a.erreur;
  const c = (await req.json().catch(() => null)) as { ids?: unknown; regle?: unknown } | null;
  const ids = Array.isArray(c?.ids) ? c.ids.filter((x): x is string => typeof x === "string" && UUID.test(x)).slice(0, 50) : [];
  if (ids.length === 0 || typeof c?.regle !== "boolean") return json({ error: "Envoi illisible." }, 400);
  const { data, error } = await supabaseAdmin.from("reservation_appels").update(c.regle ? { rappele_le: new Date().toISOString(), rappele_par: a.userId } : { rappele_le: null, rappele_par: null }).eq("etablissement_id", a.etabId).in("id", ids).select("id");
  if (error) return json({ error: "L'appel n'a pas pu être noté. Réessayez." }, 500);
  return (data ?? []).length > 0 ? json({ ok: true }) : json({ error: "Cet appel n'est plus dans la liste." }, 404);
}
