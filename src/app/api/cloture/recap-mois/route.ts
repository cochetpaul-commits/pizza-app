import { NextRequest, NextResponse } from "next/server";
import React from "react";
import { renderToBuffer, type DocumentProps } from "@react-pdf/renderer";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { montantsAutorises, responsableSurTablette } from "@/lib/montantsServeur";
import { accesCloture } from "../acces";
import { bornesMois, moisDeComparaison, resumerMois, type ClotureDuMois, type VentesMois } from "@/lib/clotureMois";
import { RecapMoisTicket, libelleMois } from "@/lib/clotureMoisPdf";
import { RecapMoisA4 } from "@/lib/clotureMoisA4";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const RAISON_SOCIALE: Record<string, string> = { bello_mio: "SARL SASHA", piccola: "SARL I FRATELLI" };

/**
 * GET /api/cloture/recap-mois?mois=AAAA-MM[&format=a4] — format=a4 : la même chose en A4, pour le comptable.
 * récap mensuel des clôtures au format ticket (70 mm), à agrafer aux
 * rapports journaliers (01/12/2026). Clôtures du mois additionnées, et ventes de la caisse : chiffre d'affaires,
 * couverts, catégories, TVA, recettes par employé, évolution face au mois précédent et au même mois de l'an dernier.
 * Réservé à ceux qui voient les montants ; sur la tablette, à un responsable identifié par son code.
 */
export async function GET(req: NextRequest) {
  const a = await accesCloture(req);
  if ("erreur" in a) return a.erreur;
  if (!(await montantsAutorises(req)) && !(await responsableSurTablette(req, a.etabId))) {
    return NextResponse.json({ error: "Réservé aux responsables : identifie-toi avec ton code de responsable." }, { status: 403 });
  }
  const mois = req.nextUrl.searchParams.get("mois") ?? "";
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(mois)) return NextResponse.json({ error: "mois requis (AAAA-MM)" }, { status: 400 });
  const { debut, fin } = bornesMois(mois);
  const cmp = moisDeComparaison(mois);
  const ventes = async (m: string): Promise<VentesMois | null> => {
    const b = bornesMois(m);
    const { data, error } = await supabaseAdmin.rpc("ventes_recap_mois", { p_etab: a.etabId, p_debut: b.debut, p_fin: b.fin });
    if (error) throw new Error(error.message);
    return (data as VentesMois | null) ?? null;
  };
  try {
    const [{ data: etab }, { data: clotures, error }, vMois, vPrec, vAn] = await Promise.all([
      supabaseAdmin.from("etablissements").select("nom, slug").eq("id", a.etabId).maybeSingle(),
      supabaseAdmin.from("clotures").select("jour, statut, saisie, controle, pourboires_paie, pourboires_especes, resultat, corrections").eq("etablissement_id", a.etabId).gte("jour", debut).lte("jour", fin).order("jour"),
      ventes(mois), ventes(cmp.precedent), ventes(cmp.anDernier),
    ]);
    if (error) throw new Error(error.message);
    const lignes: ClotureDuMois[] = (clotures ?? []).map((c) => ({
      jour: c.jour as string, statut: c.statut as string,
      saisie: (c.saisie as ClotureDuMois["saisie"]) ?? null,
      autres: ((c.controle as { popina?: { autres?: { nom: string; montant: number }[] } | null } | null)?.popina?.autres) ?? null,
      pourboires_paie: c.pourboires_paie != null ? Number(c.pourboires_paie) : null,
      pourboires_especes: c.pourboires_especes != null ? Number(c.pourboires_especes) : null,
      resultat: (c.resultat as ClotureDuMois["resultat"]) ?? null,
      corrections: Array.isArray(c.corrections) ? c.corrections.length : 0,
    }));
    const nom = String(etab?.nom ?? "Restaurant");
    const a4 = req.nextUrl.searchParams.get("format") === "a4";
    const props = {
      recap: resumerMois(mois, lignes), etablissement: nom, societe: RAISON_SOCIALE[String(etab?.slug ?? "")] ?? "",
      editeLe: new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris" }).format(new Date()),
      ventes: vMois ? { mois: vMois, precedent: vPrec, anDernier: vAn } : null,
    };
    const el = (a4 ? RecapMoisA4(props) : RecapMoisTicket(props)) as unknown as React.ReactElement<DocumentProps>;
    const buffer = await renderToBuffer(el);
    const fichier = `Récap clôtures - ${[props.societe, nom].filter(Boolean).join(" ")} - ${libelleMois(mois)}${a4 ? "" : " (ticket)"}.pdf`;
    return new NextResponse(new Uint8Array(buffer), {
      headers: { "Content-Type": "application/pdf", "Content-Disposition": `${a4 ? "attachment" : "inline"}; filename="recap-clotures-${mois}.pdf"; filename*=UTF-8''${encodeURIComponent(fichier)}` },
    });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : String(e) }, { status: 500 });
  }
}
