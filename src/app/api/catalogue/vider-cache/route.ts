import { NextRequest, NextResponse } from "next/server";
import { adminAppelant } from "@/lib/getEtablissement";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Dossiers de fichiers fermés au public dont d'anciens liens peuvent rester servis par le cache de Supabase. */
const DOSSIERS = ["catalogue-fiches", "event-documents"] as const;

/**
 * POST /api/catalogue/vider-cache (24/12/2026) — réservé aux administrateurs.
 * Vide le cache de Supabase pour les dossiers privés : un ancien lien public déjà ouvert reste sinon lisible
 * « aussi longtemps que possible », même une fois le dossier fermé. Aucun fichier n'est modifié ni supprimé.
 */
export async function POST(req: NextRequest) {
  const admin = await adminAppelant(req);
  if (admin instanceof NextResponse) return admin;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, cle = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !cle) return NextResponse.json({ error: "Configuration du serveur incomplète" }, { status: 500 });
  const resultats: { dossier: string; ok: boolean; detail: string }[] = [];
  for (const dossier of DOSSIERS) {
    try {
      const r = await fetch(`${url}/storage/v1/cdn/${dossier}`, { method: "DELETE", headers: { apikey: cle, Authorization: `Bearer ${cle}` } });
      const texte = (await r.text()).slice(0, 200);
      resultats.push({ dossier, ok: r.ok, detail: r.ok ? "cache vidé" : `refus ${r.status} : ${texte}` });
    } catch (e) {
      resultats.push({ dossier, ok: false, detail: e instanceof Error ? e.message : "erreur" });
    }
  }
  return NextResponse.json({ ok: resultats.every((x) => x.ok), resultats });
}
