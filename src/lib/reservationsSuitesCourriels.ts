import { ADRESSE_CONTACT, SIGNATURE, composer, heureEnClair, jourEnClair, salut, type Courriel } from "@/lib/reservationsPublic";

/** Les deux e-mails d'après la visite (règles : reservationsSuites.ts). Fichier à part : reservations.ts lit les règles, pas les textes. */
type Base = { etabNom: string; prenom?: string | null; jour: string };
/** À qui n'est pas venu : on prend des nouvelles, on ne reproche rien, et on laisse une porte si c'est notre erreur */
export function texteAbsence(c: Base & { heure: string }): Courriel {
  return composer(`Nous vous attendions chez ${c.etabNom}`, [
    salut(c.prenom),
    [`Nous vous attendions ${jourEnClair(c.jour)} à ${heureEnClair(c.heure)}. Nous espérons que tout va bien.`],
    ["Un imprévu, cela arrive à tout le monde. Si vous voulez nous en dire un mot, répondez simplement à ce mail."],
    [{ lien: `mailto:${ADRESSE_CONTACT}?subject=${encodeURIComponent(`Ma réservation chez ${c.etabNom}`)}`, bouton: "Donner de mes nouvelles", ton: "plein" }],
    ["Si vous étiez bien à table ce jour-là, dites-le-nous aussi : l'erreur vient de nous et nous la corrigerons."],
    ["Nous serons heureux de vous accueillir une prochaine fois."],
    SIGNATURE,
  ], { etabNom: c.etabNom, titre: "Tout va bien ?" });
}
/** Après une visite : un merci, et le lien vers la page d'avis Google */
export function texteAvis(c: Base & { lienAvis: string }): Courriel {
  return composer(`Merci de votre visite chez ${c.etabNom}`, [
    salut(c.prenom),
    [`Merci de votre visite ${jourEnClair(c.jour)}.`, "Toute la squadra aimerait savoir comment cela s'est passé."],
    ["Quelques mots sur Google nous aident beaucoup. Ils aident aussi ceux qui cherchent une table italienne."],
    [{ lien: c.lienAvis, bouton: "Donner mon avis sur Google", ton: "plein", etoiles: true }],
    ["Vous préférez nous le dire directement ? Répondez à ce mail, nous lisons tout."],
    ["Vous ne souhaitez plus recevoir ce message ? Dites-le-nous en réponse, nous en tiendrons compte."],
    SIGNATURE,
  ], { etabNom: c.etabNom, titre: "Grazie mille" });
}
