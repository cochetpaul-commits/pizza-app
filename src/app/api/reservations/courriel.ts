import { Resend } from "resend";
import { destinatairesBloques } from "@/lib/envoiGardeFou";
import { ADRESSE_CONTACT, texteConfirmation, type Confirmation } from "@/lib/reservationsPublic";

/**
 * L'e-mail de confirmation d'une réservation, pour le site et pour le cahier (serveur seulement). La décision d'écrire
 * se prend avant, par `doitConfirmer` ; ici, seulement l'envoi. Son échec ne défait jamais la réservation : il est
 * journalisé (sans l'adresse du client) et rendu à l'appelant, qui le dit à l'équipe.
 */
export type IssueCourriel = "envoye" | "non_envoye";
const FROM_EMAIL = process.env.RESEND_FROM ?? "commande@bellomio.fr";

export async function envoyerConfirmation(m: Confirmation & { email: string }): Promise<IssueCourriel> {
  const cle = process.env.RESEND_API_KEY;
  // Sans nom d'établissement, rien ne part : l'e-mail ne s'invente pas un expéditeur
  if (!cle || !m.etabNom.trim()) return "non_envoye";
  // Hors production (aperçu, poste local), rien ne part vers une adresse extérieure
  if (destinatairesBloques([m.email]).length > 0) return "non_envoye";
  try {
    const { objet, texte, html } = texteConfirmation(m);
    const { error } = await new Resend(cle).emails.send({ from: `${m.etabNom} <${FROM_EMAIL}>`, to: [m.email], replyTo: ADRESSE_CONTACT, subject: objet, text: texte, html });
    if (error) { console.error("[reservations] e-mail non envoyé :", error); return "non_envoye"; }
    return "envoye";
  } catch (e) {
    console.error("[reservations] e-mail non envoyé :", e);
    return "non_envoye";
  }
}
