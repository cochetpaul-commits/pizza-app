import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import type { Reservation } from "@/lib/reservations";
import type { PlanSalle } from "@/lib/reservationsPlan";
import { lienSuivi, maintenantParis, prenomPourCourriel } from "@/lib/reservationsPublic";
import { PROPOSITION_VIDE, alertesProposition, etatProposition, propositionPossible, textePropositionHoraire, validerProposition } from "@/lib/reservationsEchanges";
import { accesReservations, lireCapacites, lirePlanEtab, lireReglagesAvecMeteo } from "../acces";
import { absentEnBase, envoyerSuivi, jetonDe, origineSuivi } from "../courriel";
import { COLONNES, MIGRATION_ABSENTE, UUID, pourCahier, relirePourCahier } from "../lignes";

export const runtime = "nodejs";
export const maxDuration = 30;

/**
 * « Proposer un nouvel horaire » (25/12/2026). Réservé à qui a le cahier (accesReservations), borné à l'établissement
 * en cours. La proposition est rangée sur la réservation (proposition_jour, proposition_heure, proposition_le) : une
 * seule à la fois ; le client y répond sur sa page de suivi (/api/public/reservations/suivi).
 * POST { id, jour, heure, verifier?: true } :
 *   le nouvel horaire est contrôlé (validerProposition : vraie date, HH:MM, à venir, différent de l'actuel, réservation
 *   encore attendue), puis jugé avec les règles du cahier (alertesProposition). Ces alertes préviennent, elles ne bloquent pas.
 *   Avec `verifier: true` : 200 { alertes } et rien d'autre (ni écriture ni e-mail).
 *   Sinon : la proposition s'écrit seulement si l'état de la réservation n'a pas changé et qu'aucune autre n'attend,
 *   puis l'e-mail part (« nous vous proposons … à la place de … », deux boutons vers la page de suivi).
 *   200 { reservation, alertes, courriel: "envoye" }.
 *   L'e-mail ne part pas : la proposition est retirée, 502 { error, reservation }.
 * DELETE ?id=… : l'employé retire la proposition. 200 { reservation }.
 * 400 saisie refusée ; 404 réservation introuvable ; 409 proposition déjà en attente, réservation changée entre-temps,
 * pas d'adresse e-mail, e-mails éteints, lien de suivi non réglé, ou colonnes absentes (migration
 * « reservations_messages » non appliquée) : rien n'est écrit ni envoyé ; 500/503 base ou réglages illisibles.
 */
const non = (error: string, status: number, plus: Record<string, unknown> = {}) => NextResponse.json({ error, ...plus }, { status });
type Lue = { id: string; prenom: string | null; email: string | null; statut: string; jour: string; heure: string; couverts: number; zone: Reservation["zone"]; table_label: string | null; proposition_jour: string | null; proposition_heure: string | null; proposition_le: string | null };
const A_LIRE = "id, prenom, email, statut, jour, heure, couverts, zone, table_label, proposition_jour, proposition_heure, proposition_le";

/** La réservation avec sa proposition ; « absente » : la base ne porte pas encore les colonnes */
async function lire(etabId: string, id: string): Promise<Lue | null | "absente" | "panne"> {
  const { data, error } = await supabaseAdmin.from("reservations").select(A_LIRE).eq("id", id).eq("etablissement_id", etabId).maybeSingle();
  if (error) return absentEnBase(error) ? "absente" : "panne";
  return data ? { ...(data as unknown as Lue), heure: String((data as { heure: unknown }).heure).slice(0, 5) } : null;
}

export async function POST(req: NextRequest) {
  const a = await accesReservations(req);
  if ("erreur" in a) return a.erreur;
  const corps = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const id = typeof corps?.id === "string" ? corps.id : "";
  if (!corps || !UUID.test(id)) return non("Réservation introuvable.", 400);
  const resa = await lire(a.etabId, id);
  if (resa === "absente") return non(MIGRATION_ABSENTE, 409);
  if (resa === "panne") return non("La réservation n'a pas pu être lue. Réessayez.", 500);
  if (!resa) return non("Réservation introuvable.", 404);
  const maintenant = maintenantParis(new Date());
  const voulu = validerProposition(corps, resa, maintenant);
  if ("erreur" in voulu) return non(voulu.erreur, 400);

  // Les règles du cahier pour le jour proposé : réglages (avec la météo, pour le jardin), places, plan de salle, réservations du jour
  let reglages, capacites, liste: Reservation[], plan: PlanSalle, etabNom: string;
  try {
    reglages = await lireReglagesAvecMeteo(a.etabId, voulu.jour, voulu.jour);
    const [c, { data: duJour, error: e1 }, { data: etab, error: e2 }, lu] = await Promise.all([
      lireCapacites(a.etabId, reglages),
      supabaseAdmin.from("reservations").select(COLONNES).eq("etablissement_id", a.etabId).eq("jour", voulu.jour).limit(2000),
      supabaseAdmin.from("etablissements").select("nom").eq("id", a.etabId).maybeSingle(),
      lirePlanEtab(a.etabId),
    ]);
    if (e1 || e2) throw new Error((e1 ?? e2)!.message);
    capacites = c; plan = lu.plan; etabNom = String(etab?.nom ?? "");
    liste = ((duJour ?? []) as unknown as Record<string, unknown>[]).map((r) => pourCahier(r, { manager: true, catalogue: null }) as unknown as Reservation);
  } catch { return non("Les réglages du cahier n'ont pas pu être lus. Réessayez.", 503); }
  const alertes = alertesProposition({ resa, jour: voulu.jour, heure: voulu.heure, liste, plan, reglages, capacites, maintenant });
  if (corps.verifier === true) return NextResponse.json({ alertes });

  const origine = origineSuivi();
  const possible = propositionPossible({ email: resa.email, emailsActifs: reglages.enLigne.emails, lienSuivi: origine != null, statut: resa.statut, jour: resa.jour, heure: resa.heure, maintenant });
  if (!possible.possible) return non(`${possible.raison} : rien n'est proposé.`, 409);
  if (etatProposition(resa, maintenant) === "en_attente") return non("Un nouvel horaire attend déjà la réponse du client. Retirez-le avant d'en proposer un autre.", 409);
  const lien = lienSuivi(origine, await jetonDe(id));
  if (!lien) return non("Le lien de suivi de cette réservation n'a pas pu être préparé : rien n'est proposé.", 409);

  // La proposition ne s'écrit que si la réservation est telle qu'on vient de la lire : même état, même horaire, même
  // adresse (changée entre-temps, le jeton a été renouvelé : le lien ne doit pas partir à l'ancienne), et aucune autre
  // proposition posée entre-temps (deux postes au même instant : un seul passe)
  const le = new Date().toISOString();
  const q = supabaseAdmin.from("reservations").update({ proposition_jour: voulu.jour, proposition_heure: voulu.heure, proposition_le: le, updated_by: a.userId, updated_at: le })
    .eq("id", id).eq("etablissement_id", a.etabId).eq("statut", resa.statut).eq("jour", resa.jour).eq("heure", resa.heure).eq("email", String(resa.email));
  const { data: ecrit, error } = await (resa.proposition_le ? q.eq("proposition_le", resa.proposition_le) : q.is("proposition_le", null)).select("id").maybeSingle();
  if (error) return absentEnBase(error) ? non(MIGRATION_ABSENTE, 409) : non("La proposition n'a pas pu être enregistrée. Réessayez.", 500);
  if (!ecrit) return non("Cette réservation vient de changer. Vérifiez son nouvel état.", 409, { reservation: await relirePourCahier(a.etabId, id, a.manager) });

  const issue = await envoyerSuivi({
    type: "proposition", suivi: { reservationId: id, etabId: a.etabId }, etabNom, email: String(resa.email).trim(),
    courriel: textePropositionHoraire({ etabNom, prenom: prenomPourCourriel(resa.prenom), couverts: resa.couverts, actuel: { jour: resa.jour, heure: resa.heure }, propose: { jour: voulu.jour, heure: voulu.heure }, lien, telephone: reglages.telephoneRestaurant }),
  }).catch(() => "non_envoye" as const);
  if (issue !== "envoye") {
    // Le client n'a rien reçu : la proposition ne reste pas « en attente » d'une réponse qui ne viendra pas
    await supabaseAdmin.from("reservations").update(PROPOSITION_VIDE).eq("id", id).eq("etablissement_id", a.etabId).eq("proposition_le", le);
    return non("L'e-mail n'a pas pu partir : rien n'est proposé au client. Réessayez, ou appelez-le.", 502, { reservation: await relirePourCahier(a.etabId, id, a.manager) });
  }
  return NextResponse.json({ reservation: await relirePourCahier(a.etabId, id, a.manager), alertes, courriel: "envoye" });
}

export async function DELETE(req: NextRequest) {
  const a = await accesReservations(req);
  if ("erreur" in a) return a.erreur;
  const id = req.nextUrl.searchParams.get("id") ?? "";
  if (!UUID.test(id)) return non("Réservation introuvable.", 400);
  const { data, error } = await supabaseAdmin.from("reservations").update({ ...PROPOSITION_VIDE, updated_by: a.userId, updated_at: new Date().toISOString() })
    .eq("id", id).eq("etablissement_id", a.etabId).select("id").maybeSingle();
  if (error) return absentEnBase(error) ? non(MIGRATION_ABSENTE, 409) : non("La proposition n'a pas pu être retirée. Réessayez.", 500);
  if (!data) return non("Réservation introuvable.", 404);
  return NextResponse.json({ reservation: await relirePourCahier(a.etabId, id, a.manager) });
}
