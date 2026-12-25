import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import type { Changement, EnvoiHistorique, ReponseHistorique } from "@/lib/reservationsHistorique";
import { accesReservations } from "../acces";
import { absentEnBase } from "../courriel";
import { UUID } from "../lignes";

export const runtime = "nodejs";

/**
 * L'historique d'une réservation (25/12/2026) : qui a changé quoi, et les e-mails échangés avec le client.
 * GET ?id= : réservé à qui a le cahier (accesReservations), borné à l'établissement en cours. Lecture seule.
 * Les personnes n'y sont que par leur prénom ; le jeton du lien de suivi n'est jamais lu ici.
 * Tant que la migration « reservations_historique » n'est pas appliquée : `pret: false`, et les envois sans leur texte.
 */
type LigneHisto = Omit<Changement, "qui"> & { par: string | null };
type LigneEnvoi = Omit<EnvoiHistorique, "qui" | "contenu"> & { contenu?: string | null; par?: string | null };

/** Le prénom de chacun, d'après sa fiche employé, sinon le nom de son profil ; jamais une adresse e-mail */
async function prenomsDe(ids: string[]): Promise<Map<string, string>> {
  const noms = new Map<string, string>();
  if (ids.length === 0) return noms;
  const propre = (v: unknown) => (typeof v === "string" && !v.includes("@") ? v.trim().slice(0, 60) : "");
  const [{ data: fiches }, { data: profils }] = await Promise.all([
    supabaseAdmin.from("employes").select("auth_user_id, prenom").in("auth_user_id", ids),
    supabaseAdmin.from("profiles").select("id, display_name").in("id", ids),
  ]);
  for (const p of profils ?? []) { const n = propre(p.display_name).split(/\s+/)[0]; if (n) noms.set(p.id as string, n); }
  for (const f of fiches ?? []) { const n = propre(f.prenom); if (n) noms.set(f.auth_user_id as string, n); }
  return noms;
}

export async function GET(req: NextRequest) {
  const a = await accesReservations(req);
  if ("erreur" in a) return a.erreur;
  const id = req.nextUrl.searchParams.get("id") ?? "";
  if (!UUID.test(id)) return NextResponse.json({ error: "Réservation introuvable." }, { status: 400 });
  const { data: resa, error: e0 } = await supabaseAdmin.from("reservations").select("id").eq("id", id).eq("etablissement_id", a.etabId).maybeSingle();
  if (e0) return NextResponse.json({ error: "L'historique n'a pas pu être lu. Réessayez." }, { status: 500 });
  if (!resa) return NextResponse.json({ error: "Réservation introuvable." }, { status: 404 });

  const journal = (colonnes: string) => supabaseAdmin.from("reservation_journal").select(colonnes).eq("etablissement_id", a.etabId).eq("reservation_id", id).neq("issue", "en_cours").order("cree_le").order("id").limit(200);
  // Les plus récents d'abord en base : au-delà de deux cents changements, ce sont les plus anciens qui manquent
  const [histo, avecTexte] = await Promise.all([
    supabaseAdmin.from("reservation_historique").select("id, fait_le, genre, champs, avant, apres, par").eq("etablissement_id", a.etabId).eq("reservation_id", id).order("id", { ascending: false }).limit(200),
    journal("id, type, issue, cree_le, contenu, par"),
  ]);
  const lu = avecTexte.error && absentEnBase(avecTexte.error) ? await journal("id, type, issue, cree_le") : avecTexte;
  const absent = !!histo.error && absentEnBase(histo.error);
  if ((histo.error && !absent) || (lu.error && !absentEnBase(lu.error))) return NextResponse.json({ error: "L'historique n'a pas pu être lu. Réessayez." }, { status: 500 });
  const changements = ((histo.data ?? []) as unknown as LigneHisto[]).reverse(), envois = (lu.data ?? []) as unknown as LigneEnvoi[];
  const noms = await prenomsDe([...new Set([...changements, ...envois].flatMap((l) => (l.par ? [l.par] : [])))]).catch(() => new Map<string, string>());
  // Un compte sans prénom connu reste « Équipe » : ne jamais laisser croire que c'est le client
  const qui = (par: string | null | undefined) => (par ? noms.get(par) ?? "Équipe" : null);
  const reponse: ReponseHistorique = {
    pret: !absent,
    changements: changements.map(({ par, ...c }) => ({ ...c, qui: qui(par) })),
    envois: envois.map(({ par, contenu, ...e }) => ({ ...e, contenu: contenu ?? null, qui: qui(par) })),
  };
  return NextResponse.json(reponse);
}
