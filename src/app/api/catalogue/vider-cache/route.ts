import { NextRequest, NextResponse } from "next/server";
import { adminAppelant } from "@/lib/getEtablissement";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { cheminDeplace } from "@/lib/cheminDeplace";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const DOSSIER = "catalogue-fiches";

/** Tous les fichiers du dossier (un niveau de sous-dossiers : cuisine, pizza, cocktail, empatement). */
async function fichiers(): Promise<string[]> {
  const chemins: string[] = [];
  const { data: racine, error } = await supabaseAdmin.storage.from(DOSSIER).list("", { limit: 1000 });
  if (error) throw new Error(error.message);
  for (const e of racine ?? []) {
    if (e.id) { chemins.push(e.name); continue; }
    const { data: dedans, error: err } = await supabaseAdmin.storage.from(DOSSIER).list(e.name, { limit: 1000 });
    if (err) throw new Error(err.message);
    for (const f of dedans ?? []) if (f.id) chemins.push(`${e.name}/${f.name}`);
  }
  return chemins;
}

/**
 * POST /api/catalogue/vider-cache (24/12/2026) — réservé aux administrateurs.
 * Coupe les anciens liens publics des fiches du catalogue restés dans le cache de l'hébergeur (la purge directe
 * du cache n'est pas offerte sur notre formule Supabase). Deux moyens, aucun ne supprime de fichier :
 *  - mode « reecrire » : chaque fichier est réenregistré tel quel au même endroit ;
 *  - mode « deplacer » : chaque fichier est déplacé sous un nouveau nom, et son lien est mis à jour dans catalogue_fiches.
 */
export async function POST(req: NextRequest) {
  const admin = await adminAppelant(req);
  if (admin instanceof NextResponse) return admin;
  const corps = await req.json().catch(() => ({}));
  const mode = corps?.mode === "deplacer" ? "deplacer" : "reecrire";
  let liste: string[];
  try { liste = await fichiers(); } catch (e) { return NextResponse.json({ error: e instanceof Error ? e.message : "Erreur" }, { status: 500 }); }
  const depot = supabaseAdmin.storage.from(DOSSIER);
  const echecs: string[] = [];
  let faits = 0;
  const traiter = async (chemin: string) => {
    try {
      if (mode === "reecrire") {
        const { data, error } = await depot.download(chemin);
        if (error || !data) throw new Error(error?.message ?? "lecture impossible");
        const octets = Buffer.from(await data.arrayBuffer());
        if (octets.length === 0) throw new Error("fichier vide, laissé tel quel");
        const { error: e2 } = await depot.upload(chemin, octets, { upsert: true, contentType: data.type || "application/pdf", cacheControl: "3600" });
        if (e2) throw new Error(e2.message);
      } else {
        const nouveau = cheminDeplace(chemin);
        const { error } = await depot.move(chemin, nouveau);
        if (error) throw new Error(error.message);
        const ancienLien = depot.getPublicUrl(chemin).data.publicUrl, nouveauLien = depot.getPublicUrl(nouveau).data.publicUrl;
        const { error: e2 } = await supabaseAdmin.from("catalogue_fiches").update({ pdf_url: nouveauLien }).eq("pdf_url", ancienLien);
        if (e2) throw new Error(`déplacé, lien non mis à jour : ${e2.message}`);
      }
      faits++;
    } catch (e) { echecs.push(`${chemin} : ${e instanceof Error ? e.message : "erreur"}`); }
  };
  for (let i = 0; i < liste.length; i += 6) await Promise.all(liste.slice(i, i + 6).map(traiter));
  return NextResponse.json({ ok: echecs.length === 0, mode, total: liste.length, faits, echecs: echecs.slice(0, 10) });
}
