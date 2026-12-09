import { NextRequest, NextResponse } from "next/server";
import { invaliderCache } from "@/lib/cacheCourt";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { callerProfile, etabAccessDenied } from "@/lib/getEtablissement";
import { LIBELLES } from "@/lib/pennylane/syncCharges";
import { chargesParMois, dernierJourMois, moisPlus } from "@/lib/analyse/chargesParMois";
import type { InfoCorrection } from "@/lib/analyse/chargesParMois";
import { correctionPour, type Correction } from "@/lib/analyse/corrections";
import { ORDRE_POSTES, LIBELLE_PROFIL, etatCharge, libelleRepere, profilRepere, type EtatCharge } from "@/lib/analyse/charges";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * GET /api/analyse/charges?etablissement_id=X&mois=AAAA-MM   (08/12/2026)
 * Toutes les charges Pennylane d'un mois, poste par poste : montant, part du CA HT, repère de la profession, état,
 * les douze derniers mois et les lignes du mois. Administrateurs et managers.
 * PUT { etablissement_id, mois, poste, montant_ht | null, note, taux_tva, recurrent } : fixe à la main le montant d'un poste
 * pour ce mois, ou pour tous les mois à partir de celui-ci (recurrent)
 * (null retire la correction). Administrateurs seulement. Pennylane n'est jamais modifié.
 */
export type LigneCharge = { date: string | null; categorie: string; fournisseur: string | null; libelle: string | null; montant_ht: number };
export type PosteCharge = {
  poste: string; libelle: string; montant: number; part: number | null; repere: string; etat: EtatCharge;
  /** Montant Pennylane d'origine et note, quand le montant a été fixé à la main */
  correction: InfoCorrection | null;
  /** Douze mois, du plus ancien au mois affiché */
  historique: { mois: string; montant: number; part: number | null }[];
  lignes: LigneCharge[];
};
export type ReponseCharges = { mois: string; clos: boolean; paie_connue: boolean; ca_ht: number; total: number; postes: PosteCharge[]; admin: boolean; synchro: string | null;
  /** À quel métier les repères correspondent (« un restaurant traditionnel ») */
  profil: string };

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams;
  const etabId = sp.get("etablissement_id");
  if (!etabId) return NextResponse.json({ error: "etablissement_id requis" }, { status: 400 });
  const denied = await etabAccessDenied(req, etabId, ["group_admin", "manager"]);
  if (denied) return denied;
  const profil = await callerProfile(req);
  const aujourdhui = new Date().toISOString().slice(0, 10);
  const demande = sp.get("mois");
  const mois = demande && /^\d{4}-\d{2}$/.test(demande) && demande <= aujourdhui.slice(0, 7) ? demande : aujourdhui.slice(0, 7);
  const moisListe = Array.from({ length: 12 }, (_, i) => moisPlus(mois, i - 11));

  const [cas, { parMois, error }, { data: detail }, { data: derniere }, { data: fiche }] = await Promise.all([
    Promise.all(moisListe.map(async (m) => {
      const [{ data }, { data: evt }] = await Promise.all([
        supabaseAdmin.rpc("ventes_ca_periode", { p_etab: etabId, p_from: `${m}-01`, p_to: dernierJourMois(m) }),
        supabaseAdmin.from("evenementiel_pennylane").select("montant_ht").eq("etablissement_id", etabId).eq("type", "facture").eq("archive", false).neq("statut", "cancelled").gte("date", `${m}-01`).lte("date", dernierJourMois(m)),
      ]);
      const row = Array.isArray(data) ? data[0] : data;
      return [m, Number(row?.ca_ht ?? 0) + (evt ?? []).reduce((t, x) => t + Number(x.montant_ht ?? 0), 0)] as const;
    })),
    chargesParMois(etabId, moisListe),
    // Les lignes du mois ; la paie est payée le mois suivant, ses lignes sont donc dans le mois d'après
    supabaseAdmin.from("charges_detail").select("mois, date, poste, categorie, fournisseur, libelle, montant_ht").eq("etablissement_id", etabId).in("mois", [`${mois}-01`, `${moisPlus(mois, 1)}-01`]).order("montant_ht", { ascending: false }).limit(2000),
    supabaseAdmin.from("charges_detail").select("created_at").eq("etablissement_id", etabId).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    supabaseAdmin.from("etablissements").select("slug").eq("id", etabId).maybeSingle(),
  ]);
  if (error) return NextResponse.json({ error }, { status: 500 });
  const profilEtab = profilRepere(fiche?.slug as string | null);
  const caPar = new Map(cas);
  const ca = caPar.get(mois) ?? 0;
  const duMois = parMois.get(mois);
  const clos = dernierJourMois(mois) < aujourdhui;
  const paie = !!duMois?.paie_connue;
  const cles = new Set<string>(ORDRE_POSTES);
  for (const m of moisListe) for (const k of Object.keys(parMois.get(m)?.postes ?? {})) cles.add(k);
  const ordre = [...cles].sort((a, b) => (ORDRE_POSTES.indexOf(a) + 1 || 99) - (ORDRE_POSTES.indexOf(b) + 1 || 99));
  const arrondi = (n: number) => Math.round(n * 100) / 100;

  const postes: PosteCharge[] = ordre.map((poste) => {
    const montant = arrondi(duMois?.postes[poste] ?? 0);
    const incomplet = !clos || (poste === "masse_salariale" && !paie);
    const { etat, part } = etatCharge(poste, montant, ca, incomplet, profilEtab);
    const moisDetail = poste === "masse_salariale" ? moisPlus(mois, 1) : mois;
    return {
      poste, libelle: LIBELLES[poste] ?? poste, montant, part, repere: libelleRepere(poste, profilEtab), etat,
      correction: duMois?.corrections?.[poste] ?? null,
      historique: moisListe.map((m) => { const v = arrondi(parMois.get(m)?.postes[poste] ?? 0), c = caPar.get(m) ?? 0; return { mois: m, montant: v, part: c > 0 ? Math.round((v / c) * 1000) / 10 : null }; }),
      lignes: (detail ?? []).filter((l) => l.poste === poste && String(l.mois).slice(0, 7) === moisDetail)
        .map((l) => ({ date: (l.date as string | null) ?? null, categorie: String(l.categorie ?? ""), fournisseur: (l.fournisseur as string | null) ?? null, libelle: (l.libelle as string | null) ?? null, montant_ht: Number(l.montant_ht ?? 0) })),
    };
  }).filter((p) => p.poste !== "a_categoriser" || Math.abs(p.montant) >= 1 || p.historique.some((h) => Math.abs(h.montant) >= 1));

  const reponse: ReponseCharges = { mois, clos, paie_connue: paie, ca_ht: arrondi(ca), total: arrondi(postes.reduce((t, p) => t + p.montant, 0)), postes, admin: profil?.role === "group_admin", synchro: (derniere?.created_at as string | undefined) ?? null, profil: LIBELLE_PROFIL[profilEtab] };
  return NextResponse.json(reponse);
}

export async function PUT(req: NextRequest) {
  const body = await req.json().catch(() => null) as { etablissement_id?: string; mois?: string; poste?: string; montant_ht?: number | null; note?: string | null; taux_tva?: number | null; recurrent?: boolean } | null;
  const etabId = body?.etablissement_id, mois = body?.mois, poste = body?.poste;
  if (!etabId || !mois || !/^\d{4}-\d{2}$/.test(mois) || !poste || !(poste in LIBELLES)) return NextResponse.json({ error: "etablissement_id, mois (AAAA-MM) et poste requis" }, { status: 400 });
  const denied = await etabAccessDenied(req, etabId, ["group_admin"]);
  if (denied) return denied;
  const profil = await callerProfile(req);
  if (body.montant_ht == null) {
    // Retour à Pennylane : la correction du mois est retirée ; si le montant venait d'un « tous les mois » posé
    // plus tôt, c'est cette répétition qui s'arrête au mois d'avant (les mois déjà passés gardent leur montant)
    const { data: existantes, error: e0 } = await supabaseAdmin.from("charges_corrections").select("id, mois, poste, montant_ht, note, taux_tva, recurrent, jusqua").eq("etablissement_id", etabId).eq("poste", poste).lte("mois", `${mois}-01`);
    if (e0) return NextResponse.json({ error: e0.message }, { status: 500 });
    const liste = (existantes ?? []).map((c) => ({ id: c.id as string, mois: String(c.mois).slice(0, 7), poste, montant_ht: Number(c.montant_ht ?? 0), note: null, taux_tva: null, recurrent: !!c.recurrent, jusqua: c.jusqua ? String(c.jusqua).slice(0, 7) : null })) satisfies (Correction & { id: string })[];
    const active = correctionPour(liste, poste, mois) as (Correction & { id: string }) | null;
    if (active) {
      const { error } = active.mois === mois
        ? await supabaseAdmin.from("charges_corrections").delete().eq("id", active.id)
        : await supabaseAdmin.from("charges_corrections").update({ jusqua: `${moisPlus(mois, -1)}-01`, updated_by: profil?.userId ?? null, updated_at: new Date().toISOString() }).eq("id", active.id);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    }
  } else {
    const montant = Number(body.montant_ht);
    if (!Number.isFinite(montant) || montant < 0) return NextResponse.json({ error: "montant invalide" }, { status: 400 });
    const taux = body.taux_tva == null ? null : Number(body.taux_tva);
    if (taux != null && (!Number.isFinite(taux) || taux < 0 || taux > 100)) return NextResponse.json({ error: "taux de TVA invalide" }, { status: 400 });
    const { error } = await supabaseAdmin.from("charges_corrections").upsert(
      { etablissement_id: etabId, mois: `${mois}-01`, poste, montant_ht: Math.round(montant * 100) / 100, note: body.note?.trim() || null, taux_tva: taux, recurrent: body.recurrent === true, jusqua: null, updated_by: profil?.userId ?? null, updated_at: new Date().toISOString() },
      { onConflict: "etablissement_id,mois,poste" },
    );
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  }
  // Résultat, Objectifs et la vue d'ensemble lisent les mêmes charges : leur mémoire courte est vidée
  for (const p of [`marge|${etabId}`, `objectifs|${etabId}`, "point|"]) invaliderCache(p);
  return NextResponse.json({ ok: true });
}
