import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { TYPES_JOURNAL, journalEnClair, lireReglages, reglagesDefaut, type LigneJournalResa, type Reservation } from "@/lib/reservations";
import { PLAN_BELLO_MIO, toutesTables } from "@/lib/reservationsPlan";
import { ADRESSE_CONTACT } from "@/lib/reservationsPublic";
import {
  ERREUR_RESERVE_MANAGER, MESSAGE_MAX, MESSAGES_ETAB_PAR_JOUR, MESSAGES_PAR_JOUR, PROPOSITION_VIDE, alertesProposition, ecritureAcceptation, ecritureFicheClient, etatProposition, etiquettesUtilisees, ficheDepassee, lienChoix, lireChoix,
  messageDeTrop, messageDeTropEtab, messagePossible, messagesDuJour, messagesRestants, propositionCaduque, propositionEnAttente, propositionEnClair, propositionPossible, tableAReplacer, tableApresAcceptation,
  texteMessage, textePropositionHoraire, validerFicheClient, validerMessage, validerProposition, type FicheClientEnBase,
} from "@/lib/reservationsEchanges";
import { envoyerMessage, type Envoi, type IssueCourriel, type JournalMessages } from "@/app/api/reservations/courriel";

/** Rien ici ne touche à la base ni n'envoie d'e-mail : noms, numéros et adresses sont inventés. */
const JETON = "3f2b8c1e-7a4d-4e9b-9c55-0d1e2f3a4b5c";
const LIEN = `https://app.exemple.fr/reserver/suivi?r=${JETON}`;
const MAINTENANT = { jour: "2026-12-26", heure: "15:00" };
const resa = (plus: Partial<Reservation> = {}): Reservation => ({
  id: "r1", jour: "2026-12-26", heure: "19:30", service: "soir", couverts: 4, nom: "Martin", prenom: "Camille", civilite: null, pris_par: null,
  telephone: "+33639980001", email: "camille@exemple.fr", zone: "salle", table_label: "12", statut: "confirmee", origine: "telephone", notes: null, client_id: null, ...plus,
});

describe("message libre : ce qui est accepté", () => {
  it("un texte, 500 caractères au plus, jamais coupé en silence", () => {
    expect(validerMessage("  Bonjour,\r\nvotre table est prête.  ")).toEqual({ texte: "Bonjour,\nvotre table est prête." });
    expect(validerMessage("a".repeat(MESSAGE_MAX))).toEqual({ texte: "a".repeat(MESSAGE_MAX) });
    expect(validerMessage("a".repeat(MESSAGE_MAX + 1))).toHaveProperty("erreur");
    for (const v of [undefined, null, 12, {}, "", "   ", "\n\n"]) expect(validerMessage(v)).toHaveProperty("erreur");
  });
  it("les caractères de contrôle sont retirés, les retours à la ligne gardés (trois d'affilée au plus deux)", () => {
    expect(validerMessage("un\u0000deux\tfin\n\n\n\nsuite")).toEqual({ texte: "un deux fin\n\nsuite" });
  });
  it("possible seulement avec une adresse et le réglage des e-mails allumé ; sinon la raison est dite", () => {
    expect(messagePossible({ email: "a@exemple.fr", emailsActifs: true })).toEqual({ possible: true });
    expect(messagePossible({ email: null, emailsActifs: true })).toEqual({ possible: false, raison: "Pas d'adresse e-mail sur la réservation" });
    expect(messagePossible({ email: "  ", emailsActifs: true })).toMatchObject({ possible: false });
    expect(messagePossible({ email: "a@exemple.fr", emailsActifs: false })).toEqual({ possible: false, raison: "E-mails éteints dans les réglages" });
  });
});

describe("limite : cinq messages par réservation et par jour, à Paris", () => {
  const midi = new Date("2026-12-26T11:00:00Z");
  const ligne = (issue: string, cree_le: string) => ({ issue, cree_le });
  it("comptent les messages partis aujourd'hui et les envois commencés depuis moins d'un quart d'heure", () => {
    const lignes = [
      ligne("envoye", "2026-12-26T08:00:00Z"), ligne("envoye", "2026-12-26T09:00:00Z"),
      ligne("non_envoye", "2026-12-26T09:30:00Z"), // un échec ne compte pas
      ligne("en_cours", "2026-12-26T10:55:00Z"), // en train de partir
      ligne("en_cours", "2026-12-26T10:00:00Z"), // interrompu depuis une heure : ne compte plus
      ligne("envoye", "2026-12-25T20:00:00Z"), // hier
      ligne("envoye", "pas une date"),
    ];
    expect(messagesDuJour(lignes, midi)).toBe(3);
  });
  it("le jour se compte à Paris, pas en temps universel", () => {
    // 23 h 30 en temps universel le 25 : déjà le 26 à Paris
    expect(messagesDuJour([ligne("envoye", "2026-12-25T23:30:00Z")], midi)).toBe(1);
    expect(messagesDuJour([ligne("envoye", "2026-12-25T22:30:00Z")], midi)).toBe(0);
  });
  it("le sixième est de trop, sa propre ligne comprise", () => {
    const partis = (n: number) => Array.from({ length: n }, (_, i) => ligne("envoye", `2026-12-26T0${i}:00:00Z`));
    expect(messageDeTrop([...partis(MESSAGES_PAR_JOUR - 1), ligne("en_cours", midi.toISOString())], midi)).toBe(false);
    expect(messageDeTrop([...partis(MESSAGES_PAR_JOUR), ligne("en_cours", midi.toISOString())], midi)).toBe(true);
  });
  it("le cahier dit ce qu'il reste à envoyer d'après le journal affiché", () => {
    const journal: LigneJournalResa[] = [
      { type: "message", issue: "envoye", cree_le: "2026-12-26T08:00:00Z" }, { type: "message", issue: "non_envoye", cree_le: "2026-12-26T08:05:00Z" },
      { type: "confirmation", issue: "envoye", cree_le: "2026-12-26T07:00:00Z" },
    ];
    expect(messagesRestants(journal, midi)).toBe(MESSAGES_PAR_JOUR - 1);
    expect(messagesRestants(undefined, midi)).toBe(MESSAGES_PAR_JOUR);
  });
});

describe("envoi d'un message : la trace d'abord, la limite ensuite, l'e-mail en dernier (aucun e-mail réel)", () => {
  const suivi = { reservationId: "r1", etabId: "e1" };
  const maintenant = () => new Date("2026-12-26T11:00:00Z");
  const courriel = texteMessage({ etabNom: "Bello Mio", prenom: "Camille", message: "À tout à l'heure.", jour: "2026-12-26", heure: "19:30", couverts: 4 });
  /** `ailleurs` : les messages déjà partis aujourd'hui pour d'autres réservations du restaurant */
  function faux(dejaPartis: number, issue: IssueCourriel = "envoye", ailleurs = 0) {
    const lignes: { id: number; issue: string; cree_le: string }[] = Array.from({ length: dejaPartis }, (_, i) => ({ id: i + 1, issue: "envoye", cree_le: "2026-12-26T08:00:00Z" }));
    const partis: Envoi[] = [];
    const autres = Array.from({ length: ailleurs }, () => ({ issue: "envoye", cree_le: "2026-12-26T08:00:00Z" }));
    const journal: JournalMessages = {
      ouvrir: async () => { const id = lignes.length + 1; lignes.push({ id, issue: "en_cours", cree_le: maintenant().toISOString() }); return { id }; },
      recents: async () => lignes.map(({ issue, cree_le }) => ({ issue, cree_le })),
      recentsEtab: async () => [...autres, ...lignes.map(({ issue, cree_le }) => ({ issue, cree_le }))],
      conclure: async (id, i) => { const l = lignes.find((x) => x.id === id); if (l) l.issue = i; return true; },
      retirer: async (id) => { const i = lignes.findIndex((x) => x.id === id); if (i >= 0) lignes.splice(i, 1); },
    };
    return { lignes, partis, moyens: { journal, maintenant, expedier: async (m: Envoi) => { partis.push(m); return issue; } } };
  }
  const envoi = { suivi, etabNom: "Bello Mio", email: "camille@exemple.fr", courriel };
  it("part, et sa ligne passe à « envoyé »", async () => {
    const f = faux(0);
    expect(await envoyerMessage(envoi, f.moyens)).toBe("envoye");
    expect(f.partis).toHaveLength(1);
    expect(f.lignes).toEqual([expect.objectContaining({ issue: "envoye" })]);
  });
  it("le cinquième part, le sixième est refusé sans rien envoyer ni laisser de ligne", async () => {
    const cinquieme = faux(MESSAGES_PAR_JOUR - 1);
    expect(await envoyerMessage(envoi, cinquieme.moyens)).toBe("envoye");
    const sixieme = faux(MESSAGES_PAR_JOUR);
    expect(await envoyerMessage(envoi, sixieme.moyens)).toBe("limite");
    expect(sixieme.partis).toHaveLength(0);
    expect(sixieme.lignes).toHaveLength(MESSAGES_PAR_JOUR);
  });
  it("un envoi raté est noté « non envoyé » et ne compte pas pour la limite", async () => {
    const f = faux(0, "non_envoye");
    expect(await envoyerMessage(envoi, f.moyens)).toBe("non_envoye");
    expect(f.lignes).toEqual([expect.objectContaining({ issue: "non_envoye" })]);
    expect(messagesDuJour(f.lignes, maintenant())).toBe(0);
  });
  it("journal pas prêt (migration non appliquée) ou muet : rien ne part", async () => {
    for (const reponse of ["absent", "panne"] as const) {
      const f = faux(0);
      f.moyens.journal.ouvrir = async () => reponse;
      expect(await envoyerMessage(envoi, f.moyens)).toBe(reponse);
      expect(f.partis).toHaveLength(0);
    }
    const illisible = faux(0);
    illisible.moyens.journal.recents = async () => null;
    expect(await envoyerMessage(envoi, illisible.moyens)).toBe("panne");
    expect(illisible.partis).toHaveLength(0);
    expect(illisible.lignes).toHaveLength(0);
    const etabIllisible = faux(0);
    etabIllisible.moyens.journal.recentsEtab = async () => null;
    expect(await envoyerMessage(envoi, etabIllisible.moyens)).toBe("panne");
    expect(etabIllisible.partis).toHaveLength(0);
  });
  it("garde-fou du restaurant : cinquante messages par jour, toutes réservations confondues", async () => {
    const dernier = faux(0, "envoye", MESSAGES_ETAB_PAR_JOUR - 1);
    expect(await envoyerMessage(envoi, dernier.moyens)).toBe("envoye");
    const deTrop = faux(0, "envoye", MESSAGES_ETAB_PAR_JOUR);
    expect(await envoyerMessage(envoi, deTrop.moyens)).toBe("limite_etab");
    expect(deTrop.partis).toHaveLength(0);
    expect(deTrop.lignes).toHaveLength(0);
    // Même compte que pour une réservation : seuls comptent les messages partis aujourd'hui, à Paris
    const hier = Array.from({ length: MESSAGES_ETAB_PAR_JOUR + 1 }, () => ({ issue: "envoye", cree_le: "2026-12-25T12:00:00Z" }));
    expect(messageDeTropEtab(hier, maintenant())).toBe(false);
    expect(messageDeTropEtab(hier.map((l) => ({ ...l, cree_le: "2026-12-26T08:00:00Z" })), maintenant())).toBe(true);
  });
  it("message parti mais trace non écrite : l'écriture est retentée, la ligne ne reste pas « en cours »", async () => {
    const f = faux(0);
    const ecrire = f.moyens.journal.conclure;
    let essais = 0;
    const attentes: number[] = [];
    f.moyens.journal.conclure = async (id, i) => { essais++; if (essais === 1) return false; if (essais === 2) throw new Error("base muette"); return ecrire(id, i); };
    expect(await envoyerMessage(envoi, { ...f.moyens, attendre: async (ms) => { attentes.push(ms); } })).toBe("envoye");
    expect(essais).toBe(3);
    expect(attentes).toHaveLength(2);
    expect(f.partis).toHaveLength(1);
    expect(f.lignes).toEqual([expect.objectContaining({ issue: "envoye" })]);
    // Un envoi raté ne se retente pas : sa ligne « en cours » ne compte plus au bout d'un quart d'heure
    const rate = faux(0, "non_envoye");
    let fois = 0;
    rate.moyens.journal.conclure = async () => { fois++; return false; };
    expect(await envoyerMessage(envoi, { ...rate.moyens, attendre: async () => undefined })).toBe("non_envoye");
    expect(fois).toBe(1);
  });
});

/** La voix de la maison, vérifiée sur chaque e-mail : vouvoiement, pas de tiret de ponctuation, signature, mots interdits */
function verifierVoix(texte: string, prenom: string | null) {
  expect(texte.startsWith(prenom ? `Bonjour ${prenom},\n\n` : "Bonjour,\n\n")).toBe(true);
  expect(texte.endsWith("A presto,\nPierre & Paul, et toute la squadra di Bello Mio")).toBe(true);
  expect(texte).not.toMatch(/[—–]/);
  expect(texte).not.toMatch(/ - /);
  expect(texte).not.toMatch(/n'hésitez pas|expérience|pizzeria|meilleur|incroyable|exceptionnel|parfait/i);
  expect(texte).not.toMatch(/\b(tu|ton|ta|tes|toi)\b/i);
  expect(texte).not.toMatch(/\p{Extended_Pictographic}/u);
}

describe("e-mail du message", () => {
  const base = { etabNom: "Bello Mio", prenom: "Camille", message: "Votre table sera prête à 19 h 15.\nVous pouvez venir plus tôt.\n\nLe parking est derrière.", jour: "2026-12-26", heure: "19:30", couverts: 4 };
  it("le message d'abord, puis le rappel une information par ligne, le lien, le contact, la signature", () => {
    const c = texteMessage({ ...base, lien: LIEN, telephone: "+33639980000" });
    expect(c.objet).toBe("Un message de Bello Mio pour votre réservation");
    expect(c.texte).toBe([
      "Bonjour Camille,",
      "Votre table sera prête à 19 h 15.\nVous pouvez venir plus tôt.",
      "Le parking est derrière.",
      "Pour rappel, votre réservation chez Bello Mio :\nDate : samedi 26 décembre 2026\nHeure : 19 h 30\nPersonnes : 4",
      `Voir ma réservation : ${LIEN}`,
      `Pour toute question, répondez à ce mail, écrivez à ${ADRESSE_CONTACT} ou appelez-nous au 06 39 98 00 00.`,
      "A presto,\nPierre & Paul, et toute la squadra di Bello Mio",
    ].join("\n\n"));
    verifierVoix(c.texte, "Camille");
  });
  it("sans lien ni téléphone : ni l'un ni l'autre, et « Bonjour, » sans prénom", () => {
    const c = texteMessage({ ...base, prenom: null });
    expect(c.texte).not.toContain("Voir ma réservation");
    expect(c.texte).not.toContain("appelez-nous");
    expect(c.texte).toContain(`Pour toute question, répondez à ce mail ou écrivez à ${ADRESSE_CONTACT}.`);
    verifierVoix(c.texte, null);
  });
  it("le html est échappé : aucune balise ni aucun lien ne vient du message", () => {
    const c = texteMessage({ ...base, message: `<script>alert(1)</script> <a href="https://piege.exemple">ici</a> & "fin" l'été`, lien: LIEN });
    expect(c.html).toContain("&lt;script&gt;alert(1)&lt;/script&gt; &lt;a href=&quot;https://piege.exemple&quot;&gt;ici&lt;/a&gt; &amp; &quot;fin&quot; l&#39;été");
    expect(c.html).not.toContain("<script");
    expect(c.html.match(/<a /g)).toHaveLength(1);
    expect(c.html).toContain(`<a href="${LIEN}"`);
  });
  it("réservation annulée, non honorée ou déjà servie : l'e-mail ne la rappelle pas comme à venir et ne porte pas le lien", () => {
    const annulee = texteMessage({ ...base, lien: LIEN, statut: "annulee" });
    verifierVoix(annulee.texte, "Camille");
    expect(annulee.texte).toContain("Ce message concerne votre réservation chez Bello Mio :\nDate : samedi 26 décembre 2026\nHeure : 19 h 30\nPersonnes : 4\nÉtat : annulée");
    expect(annulee.texte).not.toContain("Pour rappel");
    expect(annulee.texte).not.toContain(LIEN);
    expect(annulee.html).not.toContain(LIEN);
    for (const statut of ["no_show", "terminee", "assise"]) {
      const t = texteMessage({ ...base, lien: LIEN, statut }).texte;
      expect(t).toContain("Ce message concerne votre réservation chez Bello Mio :");
      expect(t).not.toContain("État :");
      expect(t).not.toContain(LIEN);
    }
    // Une réservation qui tient garde le rappel et le lien
    for (const statut of ["en_attente", "confirmee", "a_reconfirmer", "reconfirmee", undefined]) {
      const t = texteMessage({ ...base, lien: LIEN, statut }).texte;
      expect(t).toContain("Pour rappel, votre réservation chez Bello Mio :");
      expect(t).toContain(LIEN);
    }
  });
  it("le message n'entre jamais dans l'objet, qui tient sur une ligne", () => {
    const c = texteMessage({ ...base, etabNom: "Bello\r\nBcc: tous@exemple.fr", message: "Objet: autre\r\nBcc: x@exemple.fr" });
    expect(c.objet).not.toMatch(/[\r\n]/);
    expect(c.objet).not.toContain("Objet: autre");
  });
});

describe("e-mail du nouvel horaire", () => {
  const base = { etabNom: "Bello Mio", prenom: "Camille", couverts: 4, actuel: { jour: "2026-12-26", heure: "19:30" }, propose: { jour: "2026-12-26", heure: "20:30" }, lien: LIEN, telephone: "" };
  it("la première phrase dit tout ; les deux horaires une information par ligne ; deux boutons vers la page de suivi", () => {
    const c = textePropositionHoraire(base);
    expect(c.objet).toBe("Un nouvel horaire proposé pour votre réservation chez Bello Mio");
    expect(c.texte).toBe([
      "Bonjour Camille,",
      "Nous vous proposons 20 h 30 à la place de 19 h 30 pour votre réservation chez Bello Mio.",
      "Nouvel horaire proposé :\nDate : samedi 26 décembre 2026\nHeure : 20 h 30\nPersonnes : 4",
      "Votre horaire actuel :\nDate : samedi 26 décembre 2026\nHeure : 19 h 30",
      `Pour nous répondre, choisissez :\nJ'accepte : ${LIEN}&choix=accepter\nJe garde mon horaire : ${LIEN}&choix=garder`,
      "Sans réponse de votre part, votre réservation reste à l'horaire actuel.",
      `Pour toute question, répondez à ce mail ou écrivez à ${ADRESSE_CONTACT}.`,
      "A presto,\nPierre & Paul, et toute la squadra di Bello Mio",
    ].join("\n\n"));
    verifierVoix(c.texte, "Camille");
    expect(c.html).toContain(`<a href="${LIEN}&amp;choix=accepter"`);
    expect(c.html).toContain(">J&#39;accepte</a>");
    expect(c.html).toContain(">Je garde mon horaire</a>");
  });
  it("un autre jour : la phrase donne les deux dates", () => {
    const c = textePropositionHoraire({ ...base, prenom: null, propose: { jour: "2026-12-27", heure: "12:00" } });
    expect(c.texte).toContain("Nous vous proposons le dimanche 27 décembre 2026 à 12 h à la place du samedi 26 décembre 2026 à 19 h 30 pour votre réservation chez Bello Mio.");
    verifierVoix(c.texte, null);
  });
  it("les boutons ne portent que le choix à mettre en avant", () => {
    expect(lienChoix(LIEN, "accepter")).toBe(`${LIEN}&choix=accepter`);
    expect(lireChoix("accepter")).toBe("accepter");
    expect(lireChoix("garder")).toBe("garder");
    for (const v of [null, undefined, "", "annuler", "ACCEPTER", 1]) expect(lireChoix(v)).toBeNull();
  });
});

describe("états de la proposition", () => {
  const avec = (plus: Partial<Reservation> = {}) => resa({ proposition_jour: "2026-12-26", proposition_heure: "20:30:00", proposition_le: "2026-12-26T10:00:00Z", ...plus });
  it("aucune tant que rien n'est proposé", () => {
    expect(etatProposition(resa(), MAINTENANT)).toBe("aucune");
    expect(etatProposition(resa({ proposition_jour: null, proposition_heure: null }), MAINTENANT)).toBe("aucune");
    expect(propositionEnAttente(resa(), MAINTENANT)).toBeNull();
  });
  it("en attente : réservation attendue, heure d'origine et heure proposée à venir ; l'heure de la base se lit HH:MM", () => {
    expect(etatProposition(avec(), MAINTENANT)).toBe("en_attente");
    expect(propositionEnAttente(avec(), MAINTENANT)).toEqual({ jour: "2026-12-26", heure: "20:30" });
    for (const statut of ["en_attente", "a_reconfirmer", "reconfirmee"] as const) expect(etatProposition(avec({ statut }), MAINTENANT)).toBe("en_attente");
  });
  it("elle s'éteint d'elle-même quand l'heure d'origine est passée", () => {
    expect(etatProposition(avec(), { jour: "2026-12-26", heure: "19:30" })).toBe("eteinte");
    expect(etatProposition(avec(), { jour: "2026-12-27", heure: "08:00" })).toBe("eteinte");
  });
  it("elle s'éteint quand l'heure proposée est passée, même si l'heure d'origine est à venir", () => {
    const plusTot = avec({ proposition_heure: "18:00" });
    expect(etatProposition(plusTot, { jour: "2026-12-26", heure: "17:59" })).toBe("en_attente");
    expect(etatProposition(plusTot, { jour: "2026-12-26", heure: "18:00" })).toBe("eteinte");
    expect(propositionEnAttente(plusTot, { jour: "2026-12-26", heure: "18:30" })).toBeNull();
  });
  it("elle s'éteint quand la réservation n'est plus attendue, et quand ce qui est rangé est illisible", () => {
    for (const statut of ["annulee", "no_show", "arrivee", "assise", "addition", "terminee", "liste_attente"] as const) expect(etatProposition(avec({ statut }), MAINTENANT)).toBe("eteinte");
    expect(etatProposition(avec({ proposition_heure: "25:00" }), MAINTENANT)).toBe("eteinte");
    expect(etatProposition(avec({ proposition_jour: "2026-02-31" }), MAINTENANT)).toBe("eteinte");
    expect(etatProposition(avec({ proposition_heure: null }), MAINTENANT)).toBe("eteinte");
  });
  it("le cahier la dit en une ligne", () => {
    expect(propositionEnClair({ jour: "2026-12-26", heure: "20:30" }, "2026-12-26")).toBe("Nouvel horaire proposé : 20:30, en attente du client");
    expect(propositionEnClair({ jour: "2026-12-27", heure: "12:00" }, "2026-12-26")).toBe("Nouvel horaire proposé : dimanche 27 décembre 2026 à 12:00, en attente du client");
  });
});

describe("proposer un nouvel horaire : ce qui est accepté", () => {
  const r = { statut: "confirmee", jour: "2026-12-26", heure: "19:30" };
  it("une vraie date et une heure HH:MM, à venir, différentes de l'horaire actuel", () => {
    expect(validerProposition({ jour: "2026-12-26", heure: "20:30" }, r, MAINTENANT)).toEqual({ jour: "2026-12-26", heure: "20:30", service: "soir" });
    expect(validerProposition({ jour: "2026-12-27", heure: "12:15" }, r, MAINTENANT)).toEqual({ jour: "2026-12-27", heure: "12:15", service: "midi" });
    expect(validerProposition({ jour: "2026-12-26", heure: "19:30" }, r, MAINTENANT)).toEqual({ erreur: "C'est déjà l'horaire de la réservation." });
    expect(validerProposition({ jour: "2026-12-26", heure: "14:00" }, r, MAINTENANT)).toEqual({ erreur: "Cet horaire est déjà passé." });
    for (const corps of [{ jour: "2026-02-31", heure: "20:30" }, { jour: "26/12/2026", heure: "20:30" }, { heure: "20:30" }]) expect(validerProposition(corps, r, MAINTENANT)).toEqual({ erreur: "La date n'est pas valide." });
    for (const heure of ["20h30", "8:30", "24:00", "20:30:00", 2030, null]) expect(validerProposition({ jour: "2026-12-26", heure }, r, MAINTENANT)).toEqual({ erreur: "L'heure n'est pas valide." });
    expect(validerProposition({ jour: "2028-01-01", heure: "20:30" }, r, MAINTENANT)).toHaveProperty("erreur");
  });
  it("seulement pour une réservation encore attendue, dont l'heure n'est pas passée", () => {
    for (const statut of ["annulee", "no_show", "assise", "terminee", "liste_attente"]) expect(validerProposition({ jour: "2026-12-26", heure: "20:30" }, { ...r, statut }, MAINTENANT)).toHaveProperty("erreur");
    expect(validerProposition({ jour: "2026-12-26", heure: "22:00" }, r, { jour: "2026-12-26", heure: "21:00" })).toHaveProperty("erreur");
  });
  it("grisé dans le menu avec sa raison : état, heure passée, adresse, e-mails, lien de suivi", () => {
    const c = { email: "a@exemple.fr", emailsActifs: true, lienSuivi: true, statut: "confirmee", jour: "2026-12-26", heure: "19:30", maintenant: MAINTENANT };
    expect(propositionPossible(c)).toEqual({ possible: true });
    expect(propositionPossible({ ...c, statut: "annulee" })).toMatchObject({ possible: false, raison: "Réservation annulée ou déjà servie" });
    expect(propositionPossible({ ...c, maintenant: { jour: "2026-12-26", heure: "20:00" } })).toMatchObject({ possible: false, raison: "L'heure de la réservation est passée" });
    expect(propositionPossible({ ...c, email: null })).toMatchObject({ possible: false, raison: "Pas d'adresse e-mail sur la réservation" });
    expect(propositionPossible({ ...c, emailsActifs: false })).toMatchObject({ possible: false, raison: "E-mails éteints dans les réglages" });
    expect(propositionPossible({ ...c, lienSuivi: false })).toMatchObject({ possible: false, raison: "Lien de suivi non réglé" });
  });
});

describe("alertes du nouvel horaire : elles préviennent, sans bloquer", () => {
  const reglages = { ...reglagesDefaut(), maxParCreneau: 10 };
  const capacites = { salle: 20, pergolas: null, jardin: null };
  const autre = resa({ id: "r2", nom: "Durand", heure: "20:30", couverts: 8, table_label: "12" });
  it("rien à signaler sur un créneau libre", () => {
    expect(alertesProposition({ resa: resa(), jour: "2026-12-26", heure: "21:00", liste: [resa()], plan: PLAN_BELLO_MIO, reglages, capacites })).toEqual([]);
  });
  it("créneau qui déborde et table déjà prise à cette heure", () => {
    const alertes = alertesProposition({ resa: resa(), jour: "2026-12-26", heure: "20:30", liste: [resa(), autre], plan: PLAN_BELLO_MIO, reglages, capacites });
    expect(alertes).toContain("12 couverts arriveraient à 20:30, pour 10 au plus sur ce créneau.");
    expect(alertes.some((a) => a.startsWith("La table 12 est déjà prise à ce moment-là (20:30, Durand)") && a.endsWith("la réservation passera sans table."))).toBe(true);
  });
  it("service fermé, heure hors des horaires, salle pleine", () => {
    const ferme = { ...reglages, fermetures: [{ du: "2026-12-27", au: "2026-12-27", motif: "congés" }] };
    expect(alertesProposition({ resa: resa(), jour: "2026-12-27", heure: "20:00", liste: [], plan: PLAN_BELLO_MIO, reglages: ferme, capacites })[0]).toBe("Le restaurant n'est pas ouvert à ce moment-là : fermeture exceptionnelle (congés).");
    expect(alertesProposition({ resa: resa(), jour: "2026-12-26", heure: "22:45", liste: [], plan: PLAN_BELLO_MIO, reglages, capacites })[0]).toBe("22:45 est en dehors des horaires de réservation ce jour-là (19:00 à 22:00).");
    const plein = resa({ id: "r3", heure: "19:00", couverts: 18, table_label: null });
    expect(alertesProposition({ resa: resa(), jour: "2026-12-26", heure: "21:00", liste: [resa(), plein], plan: PLAN_BELLO_MIO, reglages, capacites })).toContain("Avec cette réservation, le soir passe à 22 couverts en salle pour 20 places.");
  });
  it("la réservation elle-même ne compte pas contre elle", () => {
    expect(alertesProposition({ resa: resa({ couverts: 10 }), jour: "2026-12-26", heure: "19:30", liste: [resa({ couverts: 10 })], plan: PLAN_BELLO_MIO, reglages, capacites })).toEqual([]);
  });
});

describe("acceptation par le client", () => {
  const reglages = reglagesDefaut();
  const p = { jour: "2026-12-26", heure: "20:30" };
  it("la table est gardée si elle est libre au nouvel horaire, retirée sinon", () => {
    expect(tableApresAcceptation(resa(), p, [resa()], PLAN_BELLO_MIO, reglages)).toBe("12");
    const prise = resa({ id: "r2", heure: "21:00", table_label: "12" });
    expect(tableApresAcceptation(resa(), p, [resa(), prise], PLAN_BELLO_MIO, reglages)).toBeNull();
    // Une table réunie : il suffit qu'une des deux soit prise
    expect(tableApresAcceptation(resa({ table_label: "11 + 12" }), p, [prise], PLAN_BELLO_MIO, reglages)).toBeNull();
    // Annulée, ou repartie : elle ne prend pas la table
    expect(tableApresAcceptation(resa(), p, [{ ...prise, statut: "annulee" }], PLAN_BELLO_MIO, reglages)).toBe("12");
    expect(tableApresAcceptation(resa({ table_label: null }), p, [], PLAN_BELLO_MIO, reglages)).toBeNull();
  });
  it("une table fermée à la nouvelle heure n'est pas gardée, et l'alerte le dit avant l'envoi", () => {
    const t50 = toutesTables(PLAN_BELLO_MIO).find((t) => t.nom === "50")!;
    const r = lireReglages({ heuresTables: [{ zone: null, tables: [t50.id], service: "soir", plages: [{ debut: "19:45", fin: "20:30" }], jours: [0, 1, 2, 3, 4, 5, 6] }] });
    const tard = { jour: "2026-12-26", heure: "21:15" }, sur50 = resa({ table_label: "50" });
    const alertes = (heure: string, x = sur50) => alertesProposition({ resa: x, jour: "2026-12-26", heure, liste: [], plan: PLAN_BELLO_MIO, reglages: r, capacites: { salle: null, pergolas: null, jardin: null } });
    expect(tableApresAcceptation(sur50, tard, [], PLAN_BELLO_MIO, r)).toBeNull();
    expect(tableApresAcceptation(sur50, p, [], PLAN_BELLO_MIO, r)).toBe("50");
    expect(alertes("21:15")).toContain("La table 50 n'est ouverte que pour les arrivées de 19:45 à 20:30. Si le client accepte, la réservation passera sans table.");
    expect(alertes("20:30").join()).not.toContain("ouverte");
    // Un nom hors du plan n'a pas d'heures
    expect(tableApresAcceptation(resa({ table_label: "Bar" }), tard, [], PLAN_BELLO_MIO, r)).toBe("Bar");
  });
  it("écrit le jour, l'heure, le service, vide la proposition ; la table seulement si elle est libérée", () => {
    expect(ecritureAcceptation({ statut: "confirmee", jour: "2026-12-26", table_label: "12" }, p, "12")).toEqual({
      valeurs: { jour: "2026-12-26", heure: "20:30", service: "soir", ...PROPOSITION_VIDE }, retirerRappel: false, tableLiberee: false,
    });
    const liberee = ecritureAcceptation({ statut: "confirmee", jour: "2026-12-26", table_label: "12" }, p, null);
    expect(liberee.valeurs).toMatchObject({ table_label: null });
    expect(liberee.tableLiberee).toBe(true);
    expect(ecritureAcceptation({ statut: "confirmee", jour: "2026-12-26", table_label: null }, p, null).tableLiberee).toBe(false);
  });
  it("le jour change : le rappel repartira, et « à reconfirmer » redevient « confirmée »", () => {
    const autreJour = { jour: "2026-12-28", heure: "12:30" };
    const e = ecritureAcceptation({ statut: "a_reconfirmer", jour: "2026-12-26", table_label: null }, autreJour, null);
    expect(e.valeurs).toMatchObject({ jour: "2026-12-28", heure: "12:30", service: "midi", statut: "confirmee" });
    expect(e.retirerRappel).toBe(true);
    expect(ecritureAcceptation({ statut: "a_reconfirmer", jour: "2026-12-26" }, p, null).valeurs).not.toHaveProperty("statut");
  });
  it("le cahier signale la réservation restée sans table après l'accord du client", () => {
    const journal = (types: LigneJournalResa["type"][]): LigneJournalResa[] => types.map((type, i) => ({ type, issue: "fait", cree_le: `2026-12-26T1${i}:00:00Z` }));
    expect(tableAReplacer(resa({ table_label: null, journal: journal(["proposition", "proposition_acceptee"]) }))).toBe(true);
    expect(tableAReplacer(resa({ table_label: "12", journal: journal(["proposition", "proposition_acceptee"]) }))).toBe(false);
    expect(tableAReplacer(resa({ table_label: null, journal: journal(["proposition", "proposition_refusee"]) }))).toBe(false);
    expect(tableAReplacer(resa({ table_label: null, journal: journal(["proposition_acceptee", "proposition"]) }))).toBe(false);
    expect(tableAReplacer(resa({ table_label: null, statut: "assise", journal: journal(["proposition_acceptee"]) }))).toBe(false);
    expect(tableAReplacer(resa({ table_label: null }))).toBe(false);
  });
});

describe("une modification du cahier rend la proposition caduque", () => {
  const avant = { statut: "confirmee", jour: "2026-12-26", heure: "19:30:00", email: "camille@exemple.fr" };
  it("jour, heure ou adresse changés, ou réservation qui n'est plus attendue", () => {
    expect(propositionCaduque(avant, { jour: "2026-12-27" })).toBe(true);
    expect(propositionCaduque(avant, { heure: "20:00" })).toBe(true);
    expect(propositionCaduque(avant, { email: "autre@exemple.fr" })).toBe(true);
    expect(propositionCaduque(avant, { email: null })).toBe(true);
    for (const statut of ["annulee", "no_show", "arrivee", "liste_attente"]) expect(propositionCaduque(avant, { statut })).toBe(true);
  });
  it("réservation annulée (par le client depuis son lien) puis rétablie par l'équipe : la proposition restée rangée ne redevient pas acceptable", () => {
    for (const statut of ["annulee", "no_show", "terminee"]) expect(propositionCaduque({ ...avant, statut }, { statut: "confirmee" })).toBe(true);
    // Sans changement d'état, une réservation annulée dont on corrige la note ne dit rien de la proposition
    expect(propositionCaduque({ ...avant, statut: "annulee" }, { notes: "rappelée" })).toBe(false);
  });
  it("le reste ne la touche pas", () => {
    expect(propositionCaduque(avant, { jour: "2026-12-26", heure: "19:30", email: "Camille@exemple.fr " })).toBe(false);
    expect(propositionCaduque(avant, { notes: "chaise haute", table_label: "14", couverts: 5, statut: "reconfirmee" })).toBe(false);
  });
});

describe("fiche restée ouverte pendant que la réservation change", () => {
  it("jour, heure, table ou état différents de la lecture d'ouverture : la fiche ne s'enregistre plus", () => {
    const ouverte = resa();
    expect(ficheDepassee(ouverte, resa())).toBe(false);
    // Ce qu'un message ou une proposition change (journal, proposition rangée) ne la dépasse pas
    expect(ficheDepassee(ouverte, resa({ proposition_jour: "2026-12-26", proposition_heure: "20:30", proposition_le: "2026-12-26T10:00:00Z", journal: [{ type: "proposition", issue: "envoye", cree_le: "2026-12-26T10:00:00Z" }] }))).toBe(false);
    expect(ficheDepassee(resa({ table_label: null }), resa({ table_label: "" }))).toBe(false);
    // Le client vient d'accepter : heure changée, table retirée
    expect(ficheDepassee(ouverte, resa({ heure: "20:30", table_label: null }))).toBe(true);
    expect(ficheDepassee(ouverte, resa({ jour: "2026-12-27" }))).toBe(true);
    expect(ficheDepassee(ouverte, resa({ table_label: "14" }))).toBe(true);
    expect(ficheDepassee(ouverte, resa({ statut: "annulee" }))).toBe(true);
  });
});

describe("journal : les nouvelles lignes se lisent en clair", () => {
  const l = (type: LigneJournalResa["type"], issue: LigneJournalResa["issue"]): LigneJournalResa => ({ type, issue, cree_le: "2026-12-24T09:32:00Z" });
  it("message, proposition et réponses du client", () => {
    expect(journalEnClair(l("message", "envoye"))).toBe("Message envoyé le 24/12 à 10:32");
    expect(journalEnClair(l("message", "non_envoye"))).toBe("Message non envoyé le 24/12 à 10:32");
    expect(journalEnClair(l("proposition", "envoye"))).toBe("Nouvel horaire proposé le 24/12 à 10:32");
    expect(journalEnClair(l("proposition", "non_envoye"))).toBe("Nouvel horaire : e-mail non envoyé le 24/12 à 10:32");
    expect(journalEnClair(l("proposition_acceptee", "fait"))).toBe("Nouvel horaire accepté par le client le 24/12 à 10:32");
    expect(journalEnClair(l("proposition_refusee", "fait"))).toBe("Nouvel horaire refusé par le client le 24/12 à 10:32");
  });
  it("chaque type connu a son texte", () => {
    for (const type of TYPES_JOURNAL) expect(journalEnClair(l(type, "fait"))).toBeTruthy();
  });
});

describe("fiche client : validation champ par champ", () => {
  const manager = { manager: true }, equipier = { manager: false };
  it("seuls les champs envoyés sont contrôlés et rendus, nettoyés", () => {
    expect(validerFicheClient({ nom: "  Martin  ", prenom: " Camille ", civilite: "mme", email: " Camille@Exemple.FR ", notes: "Sans gluten\r\nTable près de la fenêtre " }, equipier)).toEqual({
      valeurs: { nom: "Martin", prenom: "Camille", civilite: "mme", email: "camille@exemple.fr", notes: "Sans gluten\nTable près de la fenêtre" },
    });
    expect(validerFicheClient({ prenom: "", civilite: "", email: null, notes: "  " }, equipier)).toEqual({ valeurs: { prenom: null, civilite: null, email: null, notes: null } });
    expect(validerFicheClient({ optin_email: true }, equipier)).toEqual({ valeurs: { optin_email: true } });
    // La langue : un code lisible, ou rien
    expect(validerFicheClient({ langue: "EN" }, equipier)).toEqual({ valeurs: { langue: "en" } });
    expect(validerFicheClient({ langue: "" }, equipier)).toEqual({ valeurs: { langue: null } });
    expect(validerFicheClient({ langue: "anglais, je crois" }, equipier)).toHaveProperty("erreur");
  });
  it("ce qui est refusé : nom vide, textes trop longs, civilité ou adresse illisibles, Oui/Non qui n'en sont pas", () => {
    for (const corps of [
      { nom: "" }, { nom: "   " }, { nom: 12 }, { nom: "a".repeat(121) }, { prenom: "a".repeat(81) }, { prenom: 3 }, { civilite: "dr" },
      { email: "pas une adresse" }, { email: "a@b" }, { email: `<a@exemple.fr>` }, { email: `${"a".repeat(160)}@exemple.fr` }, { notes: "a".repeat(501) }, { notes: {} },
      { optin_email: "oui" }, { optin_email: 1 },
    ]) expect(validerFicheClient(corps, equipier), JSON.stringify(corps).slice(0, 40)).toHaveProperty("erreur");
    for (const corps of [null, "texte", [], 3]) expect(validerFicheClient(corps, manager)).toEqual({ erreur: "Saisie illisible." });
    expect(validerFicheClient({}, manager)).toEqual({ erreur: "Rien à enregistrer." });
    expect(validerFicheClient({ inconnu: 1 }, manager)).toEqual({ erreur: "Rien à enregistrer." });
  });
  it("le numéro de téléphone ne se change pas ici", () => {
    const v = validerFicheClient({ telephone: "+33639980002", nom: "Martin" }, manager);
    expect(v).toHaveProperty("erreur");
    expect((v as { erreur: string }).erreur).toContain("ne se change pas ici");
  });
  it("bloquer, débloquer et changer les étiquettes : managers et direction seulement", () => {
    for (const corps of [{ bloque: true }, { bloque: false }, { etiquettes: ["Habitué"] }, { nom: "Martin", etiquettes: [] }]) {
      expect(validerFicheClient(corps, equipier)).toEqual({ erreur: ERREUR_RESERVE_MANAGER, interdit: true });
    }
    expect(validerFicheClient({ bloque: true }, manager)).toEqual({ valeurs: { bloque: true } });
    expect(validerFicheClient({ bloque: "true" }, manager)).toHaveProperty("erreur");
  });
  it("étiquettes : 20 au plus de 40 caractères, sans doublon, sur une ligne, rien de coupé en silence", () => {
    expect(validerFicheClient({ etiquettes: [" Habitué ", "habitue", "VIP\n du  midi", ""] }, manager)).toEqual({ valeurs: { etiquettes: ["Habitué", "VIP du midi"] } });
    expect(validerFicheClient({ etiquettes: [] }, manager)).toEqual({ valeurs: { etiquettes: [] } });
    expect(validerFicheClient({ etiquettes: ["a".repeat(40)] }, manager)).toHaveProperty("valeurs");
    expect(validerFicheClient({ etiquettes: ["a".repeat(41)] }, manager)).toHaveProperty("erreur");
    expect(validerFicheClient({ etiquettes: Array.from({ length: 20 }, (_, i) => `e${i}`) }, manager)).toHaveProperty("valeurs");
    expect(validerFicheClient({ etiquettes: Array.from({ length: 21 }, (_, i) => `e${i}`) }, manager)).toHaveProperty("erreur");
    for (const etiquettes of ["Habitué", [1], [null], { 0: "x" }]) expect(validerFicheClient({ etiquettes }, manager)).toHaveProperty("erreur");
  });
});

describe("fiche client : ce qui s'écrit", () => {
  const LE = "2026-12-26T10:00:00.000Z";
  const enBase = (plus: Partial<FicheClientEnBase> = {}): FicheClientEnBase => ({
    nom: "Martin", prenom: "Camille", civilite: "mme", email: "camille@exemple.fr", notes: null, etiquettes: ["Habitué"], bloque: false, optin_email: false, optin_email_le: null, source: null, ...plus,
  });
  const maj = (b: FicheClientEnBase, v: Parameters<typeof ecritureFicheClient>[1]) => ecritureFicheClient(b, v, LE);
  it("seulement ce qui change ; rien à écrire quand tout est pareil", () => {
    expect(maj(enBase(), { nom: "Martin", prenom: "Camille", email: "CAMILLE@exemple.fr", etiquettes: ["Habitué"], bloque: false })).toEqual({ maj: {} });
    expect(maj(enBase(), { nom: "Martin-Leroy", notes: "Sans gluten" })).toEqual({ maj: { nom: "Martin-Leroy", notes: "Sans gluten", updated_at: LE } });
    expect(maj(enBase(), { etiquettes: ["Habitué", "Terrasse"], bloque: true })).toEqual({ maj: { etiquettes: ["Habitué", "Terrasse"], bloque: true, updated_at: LE } });
  });
  it("poser l'accord à Oui exige une adresse et note la date", () => {
    expect(maj(enBase(), { optin_email: true })).toEqual({ maj: { optin_email: true, optin_email_le: LE, updated_at: LE } });
    expect(maj(enBase({ email: null }), { optin_email: true })).toHaveProperty("erreur");
    expect(maj(enBase(), { email: null, optin_email: true })).toHaveProperty("erreur");
    expect(maj(enBase({ email: null }), { email: "nouvelle@exemple.fr", optin_email: true })).toEqual({ maj: { email: "nouvelle@exemple.fr", optin_email: true, optin_email_le: LE, updated_at: LE } });
  });
  it("un accord déjà donné pour la même adresse garde sa date", () => {
    expect(maj(enBase({ optin_email: true, optin_email_le: "2024-03-03T09:00:00Z" }), { optin_email: true })).toEqual({ maj: {} });
  });
  it("changer l'adresse fait tomber l'accord, sauf si le client le redonne pour la nouvelle", () => {
    const accorde = enBase({ optin_email: true, optin_email_le: "2024-03-03T09:00:00Z" });
    expect(maj(accorde, { email: "nouvelle@exemple.fr" })).toEqual({ maj: { email: "nouvelle@exemple.fr", optin_email: false, optin_email_le: null, updated_at: LE } });
    expect(maj(accorde, { email: null })).toEqual({ maj: { email: null, optin_email: false, optin_email_le: null, updated_at: LE } });
    expect(maj(accorde, { email: "nouvelle@exemple.fr", optin_email: true })).toEqual({ maj: { email: "nouvelle@exemple.fr", optin_email: true, optin_email_le: LE, updated_at: LE } });
    expect(maj(accorde, { optin_email: false })).toEqual({ maj: { optin_email: false, optin_email_le: null, updated_at: LE } });
  });
  it("l'accord pour les SMS : Oui note la date, Non l'efface, un accord déjà donné garde sa date", () => {
    expect(validerFicheClient({ optin_sms: true }, { manager: false })).toEqual({ valeurs: { optin_sms: true } });
    expect(validerFicheClient({ optin_sms: "oui" }, { manager: true })).toEqual({ erreur: "L'accord pour les SMS se répond par Oui ou Non." });
    expect(maj(enBase(), { optin_sms: true })).toEqual({ maj: { optin_sms: true, optin_sms_le: LE, updated_at: LE } });
    expect(maj(enBase(), { optin_sms: false })).toEqual({ maj: {} });
    const accorde = enBase({ optin_sms: true, optin_sms_le: "2024-03-03T09:00:00Z" });
    expect(maj(accorde, { optin_sms: true })).toEqual({ maj: {} });
    expect(maj(accorde, { optin_sms: false })).toEqual({ maj: { optin_sms: false, optin_sms_le: null, updated_at: LE } });
    // Changer l'adresse e-mail ne touche pas l'accord pour les SMS : il suit le numéro
    expect(maj(accorde, { email: "nouvelle@exemple.fr" })).toEqual({ maj: { email: "nouvelle@exemple.fr", updated_at: LE } });
    // Une fiche importée dont on retire l'accord perd sa marque : un nouvel import ne le remettra pas
    expect(maj({ ...accorde, source: "zenchef" }, { optin_sms: false })).toEqual({ maj: { optin_sms: false, optin_sms_le: null, source: null, updated_at: LE } });
  });
  it("une fiche importée que le cahier change perd sa marque d'import ; inchangée, elle la garde", () => {
    expect(maj(enBase({ source: "zenchef" }), { bloque: true })).toEqual({ maj: { bloque: true, source: null, updated_at: LE } });
    expect(maj(enBase({ source: "zenchef" }), { nom: "Martin" })).toEqual({ maj: {} });
  });
  it("les étiquettes déjà utilisées : sans répétition, en ordre alphabétique", () => {
    expect(etiquettesUtilisees([["Terrasse", "Habitué"], ["habitue", "Anniversaire", "tags.new", "", 3], null, ["a".repeat(41)]])).toEqual(["Anniversaire", "Habitué", "Terrasse"]);
  });
});

describe("migration « reservations_messages » : ajout pur", () => {
  const sql = readFileSync(path.resolve(__dirname, "../../../supabase/migrations/20261225100000_reservations_messages.sql"), "utf8");
  const instructions = sql.split("\n").filter((l) => !l.trim().startsWith("--")).join("\n").toLowerCase();
  it("les trois colonnes de la proposition, sans valeur obligatoire", () => {
    for (const colonne of ["proposition_jour date", "proposition_heure time", "proposition_le timestamptz"]) expect(instructions).toContain(`add column if not exists ${colonne}`);
    expect(instructions).not.toMatch(/proposition_\w+ \w+ (not null|default)/);
  });
  it("la contrainte accepte tous les types du journal, les anciens compris", () => {
    // « absence » et « avis » viennent avec la migration suivante (reservations_suites_visite)
    for (const type of TYPES_JOURNAL.filter((t) => t !== "absence" && t !== "avis")) expect(instructions).toContain(`'${type}'`);
  });
  it("ne touche ni aux lignes ni à l'index unique des envois", () => {
    expect(instructions).not.toMatch(/\b(delete|truncate|drop table|drop column|drop index|create index|create unique index)\b/);
    expect(instructions).not.toMatch(/\bupdate\s+public\./);
    expect(instructions).not.toContain("reservation_journal_envoi_unique_idx");
  });
});
