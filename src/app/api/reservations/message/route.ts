import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { ATTENDUS, estPassage } from "@/lib/reservations";
import { lienSuivi, prenomPourCourriel } from "@/lib/reservationsPublic";
import { memeAdresse } from "@/lib/reservationsImport";
import { ERREUR_LIMITE_MESSAGES, ERREUR_LIMITE_MESSAGES_ETAB, messagePossible, texteMessage, validerMessage } from "@/lib/reservationsEchanges";
import { accesReservations, lireReglagesEtab } from "../acces";
import { adresseEtJeton, envoyerMessage, origineSuivi } from "../courriel";
import { MIGRATION_ABSENTE, UUID, relirePourCahier } from "../lignes";

export const runtime = "nodejs";
export const maxDuration = 30;

/**
 * « Envoyer un message » (25/12/2026) : un texte libre de l'équipe, envoyé par e-mail au client d'une réservation.
 * Réservé à qui a le cahier (accesReservations), borné à l'établissement en cours.
 * POST { id, message } : `message` fait 500 caractères au plus (validerMessage).
 *   L'e-mail part par l'envoi du cahier (courriel.ts : rien hors production vers l'extérieur, réponse vers l'adresse
 *   de contact). Il porte le message, le rappel de la réservation (date, heure, personnes), le lien de suivi s'il
 *   existe et le téléphone du restaurant s'il est réglé (texteMessage). L'objet est fixe : le message n'y entre jamais.
 *   Une réservation qui ne tient plus (annulée, non honorée, déjà servie) : l'e-mail dit de quelle réservation il
 *   parle, sans la rappeler comme à venir et sans lien de suivi.
 *   L'adresse et le jeton du lien sont relus ensemble juste avant l'envoi : si l'adresse a changé depuis la première
 *   lecture (un autre poste vient de la corriger), rien ne part.
 * Réponses :
 *   200 { reservation, courriel: "envoye" } : parti ; la réservation revient avec son journal (« Message envoyé le… »).
 *   400 identifiant ou message refusé ; 404 réservation introuvable dans cet établissement ;
 *   409 pas d'adresse e-mail, e-mails éteints dans les réglages, adresse changée entre-temps ({ error, reservation }), ou
 *       journal pas prêt (migration « reservations_messages » non appliquée) : rien n'est parti ;
 *   429 cinq messages déjà partis aujourd'hui pour cette réservation, ou cinquante pour tout le restaurant ;
 *   502 { error, reservation } : l'envoi a échoué (noté « Message non envoyé » au journal) ; 500/503 base ou réglages illisibles.
 * Le jeton du lien de suivi ne sort jamais d'ici autrement que dans l'e-mail.
 */
const non = (error: string, status: number, plus: Record<string, unknown> = {}) => NextResponse.json({ error, ...plus }, { status });

export async function POST(req: NextRequest) {
  const a = await accesReservations(req);
  if ("erreur" in a) return a.erreur;
  const corps = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const id = typeof corps?.id === "string" ? corps.id : "";
  if (!corps || !UUID.test(id)) return non("Réservation introuvable.", 400);
  const message = validerMessage(corps.message);
  if ("erreur" in message) return non(message.erreur, 400);

  const { data: resa, error } = await supabaseAdmin.from("reservations").select("id, prenom, email, origine, statut, jour, heure, couverts").eq("id", id).eq("etablissement_id", a.etabId).maybeSingle();
  if (error) return non("La réservation n'a pas pu être lue. Réessayez.", 500);
  if (!resa) return non("Réservation introuvable.", 404);
  let reglages, etabNom: string;
  try {
    const [r, { data: etab, error: e2 }] = await Promise.all([lireReglagesEtab(a.etabId), supabaseAdmin.from("etablissements").select("nom").eq("id", a.etabId).maybeSingle()]);
    if (e2) throw new Error(e2.message);
    reglages = r; etabNom = String(etab?.nom ?? "");
  } catch { return non("Les réglages du cahier n'ont pas pu être lus. Réessayez.", 503); }
  const possible = messagePossible({ email: resa.email as string | null, emailsActifs: reglages.enLigne.emails });
  if (!possible.possible) return non(`${possible.raison} : le message n'est pas parti.`, 409);

  // Le lien de suivi, s'il existe : une réservation d'avant le suivi reçoit son jeton ici, jamais un client de passage
  // Le lien ne vaut que pour une réservation qui tient : annulée ou déjà servie, l'e-mail ne la rappelle pas comme à venir
  const origine = origineSuivi();
  const avecLien = !!origine && !estPassage(resa.origine, resa.statut) && (ATTENDUS as string[]).includes(String(resa.statut));
  // L'adresse et le jeton, relus ensemble juste avant l'envoi : un autre poste a pu changer l'adresse (et donc le
  // jeton) depuis la première lecture ; le lien neuf ne part jamais à l'ancienne adresse
  const relu = await adresseEtJeton(id, a.etabId, avecLien);
  if (!relu) return non("La réservation n'a pas pu être relue : le message n'est pas parti. Réessayez.", 503);
  if (!memeAdresse(relu.email, resa.email as string | null)) return non("L'adresse e-mail de cette réservation vient de changer : le message n'est pas parti. Vérifiez l'adresse, puis renvoyez-le.", 409, { reservation: await relirePourCahier(a.etabId, id, a.manager) });
  const lien = avecLien && origine ? lienSuivi(origine, relu.jeton) : null;
  const issue = await envoyerMessage({
    suivi: { reservationId: id, etabId: a.etabId }, trace: { contenu: message.texte, par: a.userId }, etabNom, email: String(resa.email).trim(),
    courriel: texteMessage({ etabNom, prenom: prenomPourCourriel(resa.prenom), message: message.texte, jour: resa.jour as string, heure: String(resa.heure).slice(0, 5), couverts: Number(resa.couverts), lien, telephone: reglages.telephoneRestaurant, statut: resa.statut as string }),
  });
  if (issue === "absent") return non(MIGRATION_ABSENTE, 409);
  if (issue === "limite") return non(ERREUR_LIMITE_MESSAGES, 429);
  if (issue === "limite_etab") return non(ERREUR_LIMITE_MESSAGES_ETAB, 429);
  if (issue === "panne") return non("Le journal de la réservation ne répond pas : le message n'est pas parti. Réessayez.", 503);
  const reservation = await relirePourCahier(a.etabId, id, a.manager);
  if (issue === "non_envoye") return non("L'e-mail n'a pas pu partir. Réessayez, ou appelez le client.", 502, { reservation });
  return NextResponse.json({ reservation, courriel: "envoye" });
}
