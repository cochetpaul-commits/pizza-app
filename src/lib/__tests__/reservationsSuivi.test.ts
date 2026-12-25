import { describe, expect, it } from "vitest";
import { annuleeParClient, enLigneDefaut, journalEnClair, lireReglages, STATUTS, suiteModification, type LigneJournalResa } from "@/lib/reservations";
import {
  HEURES_AVANT_RAPPEL, JOURS_LIEN_SUIVI, actionsSuivi, adresseSansJeton, doitRappeler, estJeton, etatPourClient, etatSuivi, lienPerime, lienSuivi, origineLiens, texteAnnulation, texteConfirmation, texteRappel,
} from "@/lib/reservationsPublic";
import { envoyerConfirmation, envoyerSuivi, type Envoi, type IssueCourriel, type Journal, type Moyens, type Suivi } from "@/app/api/reservations/courriel";

const JETON = "3f2b8c1e-7a4d-4e9b-9c55-0d1e2f3a4b5c";
const LIEN = `https://app.exemple.fr/reserver/suivi?r=${JETON}`;

/** Les seules balises du gabarit des e-mails : tout autre chevron viendrait d'une saisie */
const BALISES = /<!DOCTYPE html>|<\/?(html|head|body|meta|title|table|tr|td|h1|p|br|b|span|a)( [a-z-]+="[^"<>]*")*>/g;
describe("réglage du rappel : éteint tant qu'on ne l'allume pas", () => {
  it("éteint au départ, et seul un vrai franc l'allume", () => {
    expect(enLigneDefaut().rappel).toBe(false);
    expect(lireReglages(null).enLigne.rappel).toBe(false);
    for (const v of ["true", 1, "oui", {}, [], null]) expect(lireReglages({ enLigne: { rappel: v } }).enLigne.rappel).toBe(false);
    expect(lireReglages({ enLigne: { rappel: true } }).enLigne).toMatchObject({ rappel: true, ouvert: false, emails: false });
  });
});

describe("lien de suivi", () => {
  it("l'origine vient du réglage : https seulement, sans chemin ni barre finale", () => {
    expect(origineLiens("https://app.exemple.fr")).toBe("https://app.exemple.fr");
    expect(origineLiens(" https://app.exemple.fr/ ")).toBe("https://app.exemple.fr");
    expect(origineLiens("https://app.exemple.fr/chemin?x=1")).toBe("https://app.exemple.fr");
    for (const v of [undefined, null, "", "  ", "app.exemple.fr", "http://app.exemple.fr", "https://localhost", "javascript:alert(1)", "https://moi:secret@app.exemple.fr"]) expect(origineLiens(v)).toBeNull();
  });
  it("adresse absolue /reserver/suivi?r=<jeton> ; rien sans origine ou sans jeton bien formé", () => {
    expect(lienSuivi("https://app.exemple.fr", JETON)).toBe(LIEN);
    expect(lienSuivi("https://app.exemple.fr", JETON.toUpperCase())).toBe(LIEN);
    expect(lienSuivi(null, JETON)).toBeNull();
    expect(lienSuivi("https://app.exemple.fr", null)).toBeNull();
    expect(lienSuivi("https://app.exemple.fr", "abc&x=<script>")).toBeNull();
  });
  it("un jeton est un uuid, rien d'autre", () => {
    expect(estJeton(JETON)).toBe(true);
    for (const v of ["", "abc", `${JETON} `, `${JETON}'--`, 12, null, undefined, {}]) expect(estJeton(v)).toBe(false);
  });
});

describe("actionsSuivi : ce que le client peut faire depuis son lien", () => {
  const maintenant = { jour: "2026-12-24", heure: "18:00" };
  const base = { jour: "2026-12-24", heure: "19:30", maintenant };
  it("annulable tant que la réservation est attendue et que l'heure du repas n'est pas passée", () => {
    for (const statut of ["en_attente", "confirmee", "a_reconfirmer", "reconfirmee"]) expect(actionsSuivi({ ...base, statut }).annulable).toBe(true);
    for (const statut of ["arrivee", "assise", "addition", "terminee", "annulee", "no_show", "liste_attente", "", null, undefined]) expect(actionsSuivi({ ...base, statut }).annulable).toBe(false);
  });
  it("reconfirmable seulement quand le rappel l'a demandé", () => {
    expect(actionsSuivi({ ...base, statut: "a_reconfirmer" })).toEqual({ annulable: true, reconfirmable: true });
    for (const statut of STATUTS.filter((s) => s !== "a_reconfirmer")) expect(actionsSuivi({ ...base, statut }).reconfirmable).toBe(false);
  });
  it("l'heure du repas passée à Paris : plus rien", () => {
    const rien = { annulable: false, reconfirmable: false };
    expect(actionsSuivi({ ...base, statut: "a_reconfirmer", heure: "17:59" })).toEqual(rien);
    expect(actionsSuivi({ ...base, statut: "a_reconfirmer", heure: "18:00" })).toEqual(rien);
    expect(actionsSuivi({ ...base, statut: "a_reconfirmer", heure: "18:01" })).toEqual({ annulable: true, reconfirmable: true });
    expect(actionsSuivi({ ...base, statut: "confirmee", jour: "2026-12-23", heure: "23:00" })).toEqual(rien);
    expect(actionsSuivi({ ...base, statut: "confirmee", jour: "2026-12-25", heure: "12:00" })).toEqual({ annulable: true, reconfirmable: false });
    // Les secondes de la base sont ignorées, un jour illisible ne permet rien
    expect(actionsSuivi({ ...base, statut: "confirmee", heure: "19:30:00" }).annulable).toBe(true);
    expect(actionsSuivi({ ...base, statut: "confirmee", jour: "demain" })).toEqual(rien);
  });
});

describe("etatPourClient : quatre mots simples", () => {
  it("chaque état du cahier se dit simplement", () => {
    expect(etatPourClient("en_attente")).toBe("en attente de confirmation");
    for (const s of ["confirmee", "a_reconfirmer", "reconfirmee"]) expect(etatPourClient(s)).toBe("confirmée");
    expect(etatPourClient("annulee")).toBe("annulée");
    for (const s of ["arrivee", "assise", "addition", "terminee", "no_show"]) expect(etatPourClient(s)).toBe("passée");
    for (const s of ["liste_attente", "", null, undefined, "autre"]) expect(etatPourClient(s)).toBe("en attente de confirmation");
    expect(new Set(STATUTS.map(etatPourClient)).size).toBe(4);
  });
});

describe("doitRappeler : le rappel de la veille", () => {
  const maintenant = { jour: "2026-12-23" };
  const base = { rappelActif: true, email: "claire@exemple.fr", origine: "telephone", statut: "confirmee", jour: "2026-12-24", maintenant };
  it("part pour une réservation confirmée de demain, avec une adresse", () => {
    expect(doitRappeler(base)).toBe(true);
    expect(doitRappeler({ ...base, origine: "en_ligne" })).toBe(true);
  });
  it("pas si le réglage est éteint, sans adresse, ni pour un client de passage", () => {
    expect(doitRappeler({ ...base, rappelActif: false })).toBe(false);
    expect(doitRappeler({ ...base, rappelActif: "oui" as unknown as boolean })).toBe(false);
    for (const email of [null, undefined, "", "   "]) expect(doitRappeler({ ...base, email })).toBe(false);
    expect(doitRappeler({ ...base, origine: "sur_place" })).toBe(false);
  });
  it("seulement l'état confirmé : ni en attente, ni déjà à reconfirmer, ni annulée", () => {
    for (const statut of STATUTS.filter((s) => s !== "confirmee")) expect(doitRappeler({ ...base, statut })).toBe(false);
  });
  it("seulement pour le lendemain, à Paris, fin de mois et d'année compris", () => {
    for (const jour of ["2026-12-23", "2026-12-25", "2026-12-22", "pas un jour"]) expect(doitRappeler({ ...base, jour })).toBe(false);
    expect(doitRappeler({ ...base, jour: "2027-01-01", maintenant: { jour: "2026-12-31" } })).toBe(true);
    expect(doitRappeler({ ...base, jour: "2027-03-01", maintenant: { jour: "2027-02-28" } })).toBe(true);
  });
});

describe("e-mails du suivi : la voix de la maison", () => {
  const base = { etabNom: "Bello Mio", prenom: "Claire", jour: "2026-12-24", heure: "19:30", couverts: 4 };
  const tous = [
    texteRappel({ ...base, lien: LIEN }), texteRappel({ ...base, prenom: null, lien: LIEN, heure: "12:00", jour: "2027-05-01" }),
    texteAnnulation(base), texteAnnulation({ ...base, prenom: "" }),
    texteConfirmation({ ...base, statut: "confirmee", jardinSouhaite: false, lien: LIEN }), texteConfirmation({ ...base, statut: "en_attente", jardinSouhaite: true, lien: LIEN }),
  ];

  it("rappel : la réponse dès la première phrase, date, heure et personnes une par ligne, le lien seul sur sa ligne", () => {
    const { objet, texte, html } = texteRappel({ ...base, lien: LIEN });
    expect(objet).toBe("Votre réservation de demain chez Bello Mio");
    const lignes = texte.split("\n");
    expect(lignes[0]).toBe("Bonjour Claire,");
    expect(lignes[2]).toBe("Votre table chez Bello Mio est réservée pour demain.");
    expect(lignes).toContain("Merci de nous confirmer votre venue.");
    expect(lignes).toContain("Date : jeudi 24 décembre 2026");
    expect(lignes).toContain("Heure : 19 h 30");
    expect(lignes).toContain("Personnes : 4");
    expect(lignes).toContain(`Je confirme ma venue : ${LIEN}&geste=confirmer`);
    expect(lignes).toContain(`J'annule ma réservation : ${LIEN}&geste=annuler`);
    expect(lignes.slice(-2)).toEqual(["A presto,", "Pierre & Paul, et toute la squadra di Bello Mio"]);
    expect(html).toContain(`<a href="${LIEN}&amp;geste=confirmer"`);
    expect(html).toContain(`<a href="${LIEN}&amp;geste=annuler"`);
  });
  it("annulation : dite d'emblée, sans lien", () => {
    const { objet, texte, html } = texteAnnulation(base);
    expect(objet).toBe("Votre réservation chez Bello Mio est annulée");
    const lignes = texte.split("\n");
    expect(lignes[0]).toBe("Bonjour Claire,");
    expect(lignes[2]).toBe("Votre réservation chez Bello Mio est annulée.");
    expect(lignes).toContain("Date : jeudi 24 décembre 2026");
    expect(texte).toContain("écrivez à contact@bellomio.fr");
    expect(lignes.slice(-2)).toEqual(["A presto,", "Pierre & Paul, et toute la squadra di Bello Mio"]);
    expect(texte + html).not.toMatch(/https?:/);
  });
  it("sans prénom : « Bonjour, »", () => {
    expect(texteRappel({ ...base, prenom: null, lien: LIEN }).texte.split("\n")[0]).toBe("Bonjour,");
    expect(texteAnnulation({ ...base, prenom: "  " }).texte.split("\n")[0]).toBe("Bonjour,");
  });
  it("confirmation : avec un lien, le client annule d'un appui ; sans lien, l'e-mail part comme avant", () => {
    const avec = texteConfirmation({ ...base, statut: "confirmee", jardinSouhaite: false, lien: LIEN });
    const lignes = avec.texte.split("\n");
    expect(lignes).toContain(`Voir ma réservation : ${LIEN}`);
    expect(lignes).toContain(`Annuler ma réservation : ${LIEN}&geste=annuler`);
    expect(avec.texte).toContain("Pour changer l'heure ou le nombre de personnes, répondez à ce mail ou écrivez à contact@bellomio.fr.");
    expect(avec.html).toContain(`<a href="${LIEN}"`);
    expect(texteConfirmation({ ...base, statut: "en_attente", jardinSouhaite: false, lien: LIEN }).texte).toContain(`Voir ma demande : ${LIEN}\nAnnuler ma demande : ${LIEN}&geste=annuler`);
    for (const lien of [undefined, null, ""]) {
      const sans = texteConfirmation({ ...base, statut: "confirmee", jardinSouhaite: false, lien });
      expect(sans.texte).toContain("Pour modifier ou annuler, répondez à ce mail ou écrivez à contact@bellomio.fr.");
      expect(sans.texte + sans.html).not.toMatch(/https?:|<a /);
    }
  });
  it("aucun tiret de ponctuation, aucun mot interdit, aucun emoji, pas de tutoiement, rien d'inventé", () => {
    for (const { objet, texte, html } of tous) {
      for (const brut of [objet, texte, html]) {
        // Le lien mis à part (son jeton porte des traits d'union)
        const t = brut.split(LIEN).join("");
        expect(t).not.toMatch(/[—–]|\s-\s/);
        expect(t.toLowerCase()).not.toMatch(/n'hésitez pas|expérience|pizzeria|meilleur|incroyable|exceptionnel|magnifique|unique|inoubliable|parfait/);
        expect(t).not.toMatch(/\p{Extended_Pictographic}/u);
        expect(t).not.toMatch(/\b(tu|ton|ta|tes|toi)\b/i);
        expect(t.replace(/#[0-9a-f]{6}/gi, "")).not.toMatch(/\d{2}[ .]\d{2}[ .]\d{2}|\+33|\brue\b|\bouvert/i);
      }
    }
  });
  it("le html est échappé, lien compris", () => {
    const mechant = { ...base, prenom: `<script>alert("x")</script>`, etabNom: "Bello <Mio>" };
    for (const { html } of [texteRappel({ ...mechant, lien: `${LIEN}"><img src=x>` }), texteAnnulation(mechant)]) {
      expect(html).not.toMatch(/<script|<Mio>|<img/);
      expect(html).toContain("&lt;script&gt;");
      expect(html.replace(BALISES, "")).not.toMatch(/[<>]/);
    }
  });
});

describe("envoi sans doublon : le journal réserve l'envoi", () => {
  const suivi: Suivi = { reservationId: "r1", etabId: "e1" };
  const courriel = { objet: "o", texte: "t", html: "h" };
  /** Un journal en mémoire, avec la même règle que l'index unique : une ligne par réservation et par type */
  function faux(issueEnvoi: IssueCourriel | "leve" = "envoye", journalPresent = true) {
    const lignes = new Map<string, string>();
    const notes: string[] = [];
    const partis: Envoi[] = [];
    const journal: Journal = {
      async reserver(s, type) {
        if (!journalPresent) return "absent";
        const cle = `${s.reservationId}:${type}`;
        if (lignes.has(cle)) return "deja";
        lignes.set(cle, "en_cours");
        return "reserve";
      },
      async conclure(s, type) { lignes.set(`${s.reservationId}:${type}`, "envoye"); },
      async liberer(s, type) { lignes.delete(`${s.reservationId}:${type}`); },
      async noter(s, type, issue) { notes.push(`${s.reservationId}:${type}:${issue}`); },
    };
    const moyens: Moyens = { journal, expedier: async (m) => { partis.push(m); if (issueEnvoi === "leve") throw new Error("panne"); return issueEnvoi; } };
    return { moyens, lignes, notes, partis };
  }
  const envoi = { etabNom: "Bello Mio", email: "claire@exemple.fr", courriel };

  it("une confirmation part une fois : la seconde ne part pas (« aucun »)", async () => {
    const f = faux();
    expect(await envoyerSuivi({ ...envoi, type: "confirmation", suivi }, f.moyens)).toBe("envoye");
    expect(await envoyerSuivi({ ...envoi, type: "confirmation", suivi }, f.moyens)).toBe("aucun");
    expect(f.partis).toHaveLength(1);
    expect(f.lignes.get("r1:confirmation")).toBe("envoye");
  });
  it("deux envois au même instant : un seul part", async () => {
    const f = faux();
    const issues = await Promise.all([1, 2, 3].map(() => envoyerSuivi({ ...envoi, type: "rappel", suivi }, f.moyens)));
    expect(issues.filter((i) => i === "envoye")).toHaveLength(1);
    expect(issues.filter((i) => i === "aucun")).toHaveLength(2);
    expect(f.partis).toHaveLength(1);
  });
  it("envoi raté : la ligne réservée est retirée, on peut réessayer", async () => {
    for (const panne of ["non_envoye", "leve"] as const) {
      const f = faux(panne);
      expect(await envoyerSuivi({ ...envoi, type: "confirmation", suivi }, f.moyens)).toBe("non_envoye");
      expect(f.lignes.size).toBe(0);
      expect(await envoyerSuivi({ ...envoi, type: "confirmation", suivi }, f.moyens)).toBe("non_envoye");
      expect(f.partis).toHaveLength(2);
    }
  });
  it("demande reçue puis confirmation : deux e-mails de nature différente, chacun une fois", async () => {
    const f = faux();
    const c = { etabNom: "Bello Mio", email: "claire@exemple.fr", prenom: "Claire", jour: "2026-12-24", heure: "19:30", couverts: 8, jardinSouhaite: false, suivi };
    expect(await envoyerConfirmation({ ...c, statut: "en_attente" }, f.moyens)).toBe("envoye");
    expect(await envoyerConfirmation({ ...c, statut: "confirmee" }, f.moyens)).toBe("envoye");
    expect(await envoyerConfirmation({ ...c, statut: "confirmee" }, f.moyens)).toBe("aucun");
    expect(await envoyerConfirmation({ ...c, statut: "en_attente" }, f.moyens)).toBe("aucun");
    expect([...f.lignes.keys()]).toEqual(["r1:demande", "r1:confirmation"]);
    expect(f.partis.map((p) => p.courriel.objet)).toEqual(["Votre demande de réservation chez Bello Mio", "Votre réservation chez Bello Mio"]);
  });
  it("journal absent (migration non appliquée) : la confirmation part comme avant, le rappel non", async () => {
    const f = faux("envoye", false);
    expect(await envoyerSuivi({ ...envoi, type: "confirmation", suivi }, f.moyens)).toBe("envoye");
    expect(await envoyerSuivi({ ...envoi, type: "confirmation" }, f.moyens)).toBe("envoye");
    expect(f.partis).toHaveLength(2);
    expect(await envoyerSuivi({ ...envoi, type: "rappel", suivi, journalExige: true }, f.moyens)).toBe("non_envoye");
    expect(await envoyerSuivi({ ...envoi, type: "rappel", journalExige: true }, f.moyens)).toBe("non_envoye");
    expect(f.partis).toHaveLength(2);
  });
  it("annulation : pas d'unicité, l'issue est notée", async () => {
    const f = faux();
    expect(await envoyerSuivi({ ...envoi, type: "annulation", suivi }, f.moyens)).toBe("envoye");
    const g = faux("non_envoye");
    expect(await envoyerSuivi({ ...envoi, type: "annulation", suivi }, g.moyens)).toBe("non_envoye");
    expect(f.notes).toEqual(["r1:annulation:envoye"]);
    expect(g.notes).toEqual(["r1:annulation:non_envoye"]);
  });
});

describe("journal dans le cahier : des lignes en clair, à l'heure de Paris", () => {
  const ligne = (type: LigneJournalResa["type"], issue: LigneJournalResa["issue"] = "envoye", cree_le = "2026-12-24T09:32:00Z"): LigneJournalResa => ({ type, issue, cree_le });
  it("chaque type a sa phrase, avec le jour et l'heure de Paris", () => {
    expect(journalEnClair(ligne("confirmation"))).toBe("Confirmation envoyée le 24/12 à 10:32");
    expect(journalEnClair(ligne("rappel"))).toBe("Rappel envoyé le 24/12 à 10:32");
    expect(journalEnClair(ligne("demande"))).toBe("Demande reçue : e-mail envoyé le 24/12 à 10:32");
    expect(journalEnClair(ligne("annulation"))).toBe("E-mail d'annulation envoyé le 24/12 à 10:32");
    expect(journalEnClair(ligne("annulation_client", "fait"))).toBe("Annulée par le client le 24/12 à 10:32");
    expect(journalEnClair(ligne("reconfirmation_client", "fait"))).toBe("Reconfirmée par le client le 24/12 à 10:32");
  });
  it("l'été, deux heures d'écart ; minuit passé change de jour", () => {
    expect(journalEnClair(ligne("rappel", "envoye", "2026-07-14T22:05:00Z"))).toBe("Rappel envoyé le 15/07 à 00:05");
  });
  it("un envoi raté se dit, un horodatage illisible ne casse rien, un type inconnu n'est pas montré", () => {
    expect(journalEnClair(ligne("confirmation", "non_envoye"))).toBe("Confirmation non envoyée le 24/12 à 10:32");
    expect(journalEnClair(ligne("rappel", "envoye", "hier"))).toBe("Rappel envoyé");
    expect(journalEnClair({ type: "autre", issue: "fait", cree_le: "2026-12-24T09:32:00Z" } as unknown as LigneJournalResa)).toBeNull();
  });
  it("annulée par le client : état annulé et dernier geste du client = annulation", () => {
    const j = [ligne("confirmation"), ligne("annulation_client", "fait"), ligne("annulation")];
    expect(annuleeParClient({ statut: "annulee", journal: j })).toBe(true);
    expect(annuleeParClient({ statut: "confirmee", journal: j })).toBe(false);
    expect(annuleeParClient({ statut: "annulee", journal: [ligne("confirmation")] })).toBe(false);
    expect(annuleeParClient({ statut: "annulee" })).toBe(false);
    expect(annuleeParClient({ statut: "annulee", journal: [ligne("annulation_client", "fait"), ligne("reconfirmation_client", "fait")] })).toBe(false);
  });
});

describe("suites de la relecture contradictoire (24/12/2026)", () => {
  const maintenant = { jour: "2026-12-24", heure: "18:00" };

  it("etatSuivi : l'heure du repas passée se lit « passée », sauf pour une annulée", () => {
    const hier = { jour: "2026-12-23", heure: "20:00", maintenant };
    for (const statut of ["en_attente", "confirmee", "a_reconfirmer", "reconfirmee", "liste_attente", "arrivee"]) expect(etatSuivi({ ...hier, statut })).toBe("passée");
    expect(etatSuivi({ ...hier, statut: "annulee" })).toBe("annulée");
    // Le jour même : avant l'heure, l'état du cahier ; à l'heure et après, « passée »
    expect(etatSuivi({ statut: "confirmee", jour: "2026-12-24", heure: "19:30", maintenant })).toBe("confirmée");
    expect(etatSuivi({ statut: "confirmee", jour: "2026-12-24", heure: "18:00:00", maintenant })).toBe("passée");
    expect(etatSuivi({ statut: "en_attente", jour: "2026-12-25", heure: "12:00", maintenant })).toBe("en attente de confirmation");
    // Ce qui se lit « passée » ne propose aucun geste
    expect(actionsSuivi({ ...hier, statut: "confirmee" })).toEqual({ annulable: false, reconfirmable: false });
  });

  it("lienPerime : le lien répond encore trente jours après le repas, pas au-delà", () => {
    expect(JOURS_LIEN_SUIVI).toBe(30);
    expect(lienPerime("2026-12-25", "2026-12-24")).toBe(false);
    expect(lienPerime("2026-12-24", "2026-12-24")).toBe(false);
    expect(lienPerime("2026-11-24", "2026-12-24")).toBe(false);
    expect(lienPerime("2026-11-23", "2026-12-24")).toBe(true);
    expect(lienPerime("2025-12-24", "2026-12-24")).toBe(true);
    expect(lienPerime("pas un jour", "2026-12-24")).toBe(true);
  });

  it("adresseSansJeton : sous /reserver, rien après le chemin ; ailleurs, l'adresse entière", () => {
    expect(adresseSansJeton(LIEN)).toBe("https://app.exemple.fr/reserver/suivi");
    expect(adresseSansJeton("https://app.exemple.fr/reserver?etab=bello_mio#haut")).toBe("https://app.exemple.fr/reserver");
    expect(adresseSansJeton("https://app.exemple.fr/reservations?reglage=en-ligne")).toBe("https://app.exemple.fr/reservations?reglage=en-ligne");
    expect(adresseSansJeton(`/reserver/suivi?r=${JETON}`)).toBe("/reserver/suivi");
    expect(adresseSansJeton("")).toBe("");
  });

  it("doitRappeler : pas de rappel pour une réservation prise depuis moins de douze heures", () => {
    const base = { rappelActif: true, email: "claire@exemple.fr", origine: "telephone", statut: "confirmee", jour: "2026-12-24", maintenant: { jour: "2026-12-23" } };
    const instant = Date.parse("2026-12-23T09:00:00Z");
    expect(HEURES_AVANT_RAPPEL).toBe(12);
    expect(doitRappeler({ ...base, instant, creeLe: "2026-12-23T08:55:00Z" })).toBe(false);
    expect(doitRappeler({ ...base, instant, creeLe: "2026-12-22T21:00:01Z" })).toBe(false);
    expect(doitRappeler({ ...base, instant, creeLe: "2026-12-22T21:00:00Z" })).toBe(true);
    expect(doitRappeler({ ...base, instant, creeLe: "2026-12-01T10:00:00Z" })).toBe(true);
    // Sans date de prise lisible, la règle d'avant vaut
    for (const creeLe of [null, undefined, "illisible"]) expect(doitRappeler({ ...base, instant, creeLe })).toBe(true);
    expect(doitRappeler({ ...base, creeLe: "2026-12-23T08:55:00Z" })).toBe(true);
  });

  describe("suiteModification : ce qu'une modification du cahier entraîne pour le suivi", () => {
    const avant = { statut: "confirmee", jour: "2026-12-24", email: "claire@exemple.fr" };
    const rien = { statut: null, nouveauJeton: false, retirer: [] };
    it("rien pour une modification sans rapport", () => {
      expect(suiteModification(avant, { couverts: 5, notes: "anniversaire" })).toEqual(rien);
      expect(suiteModification(avant, { jour: "2026-12-24", email: " Claire@Exemple.fr " })).toEqual(rien);
      expect(suiteModification({ ...avant, email: null }, { email: null })).toEqual(rien);
    });
    it("l'adresse change : le lien déjà envoyé ne doit plus rien ouvrir", () => {
      expect(suiteModification(avant, { email: "clara@exemple.fr" }).nouveauJeton).toBe(true);
      expect(suiteModification(avant, { email: null }).nouveauJeton).toBe(true);
      expect(suiteModification({ ...avant, email: null }, { email: "claire@exemple.fr" }).nouveauJeton).toBe(true);
    });
    it("la date change : le rappel repartira, et la reconfirmation de l'ancienne date ne vaut plus", () => {
      expect(suiteModification(avant, { jour: "2026-12-26" })).toEqual({ statut: null, nouveauJeton: false, retirer: ["rappel"] });
      for (const statut of ["a_reconfirmer", "reconfirmee"]) expect(suiteModification({ ...avant, statut }, { jour: "2026-12-26" })).toEqual({ statut: "confirmee", nouveauJeton: false, retirer: ["rappel"] });
      // L'équipe choisit elle-même l'état : il est respecté
      expect(suiteModification({ ...avant, statut: "a_reconfirmer" }, { jour: "2026-12-26", statut: "reconfirmee" }).statut).toBeNull();
      // Les autres états ne bougent pas
      for (const statut of ["en_attente", "annulee", "arrivee", "liste_attente"]) expect(suiteModification({ ...avant, statut }, { jour: "2026-12-26" }).statut).toBeNull();
      // L'heure seule ne change rien
      expect(suiteModification({ ...avant, statut: "reconfirmee" }, { heure: "20:00" })).toEqual(rien);
    });
    it("l'équipe rétablit une réservation annulée : l'annulation du client ne vaut plus", () => {
      expect(suiteModification({ ...avant, statut: "annulee" }, { statut: "confirmee" }).retirer).toEqual(["annulation_client"]);
      expect(suiteModification({ ...avant, statut: "annulee" }, { statut: "annulee" }).retirer).toEqual([]);
      expect(suiteModification({ ...avant, statut: "annulee" }, { notes: "a rappelé" }).retirer).toEqual([]);
      expect(suiteModification(avant, { statut: "annulee" }).retirer).toEqual([]);
    });
    it("après le rétablissement, une annulation de l'équipe n'est plus attribuée au client", () => {
      const geste: LigneJournalResa = { type: "annulation_client", issue: "fait", cree_le: "2026-12-23T09:00:00Z" };
      expect(annuleeParClient({ statut: "annulee", journal: [geste] })).toBe(true);
      // Le PATCH a retiré la ligne au rétablissement : l'annulation suivante est celle de l'équipe
      expect(annuleeParClient({ statut: "annulee", journal: [] })).toBe(false);
    });
  });

  describe("trace d'un envoi parti : l'écriture est retentée", () => {
    const suivi: Suivi = { reservationId: "r1", etabId: "e1" };
    const envoi = { type: "rappel" as const, suivi, etabNom: "Bello Mio", email: "claire@exemple.fr", courriel: { objet: "o", texte: "t", html: "h" } };
    const moyens = (conclure: Journal["conclure"]) => {
      const attentes: number[] = [];
      const m: Moyens = {
        journal: { reserver: async () => "reserve", conclure, liberer: async () => { throw new Error("ne doit pas libérer un envoi parti"); }, noter: async () => undefined },
        expedier: async (): Promise<IssueCourriel> => "envoye",
        attendre: async (ms) => { attentes.push(ms); },
      };
      return { m, attentes };
    };
    it("une panne passagère se rattrape, sans second e-mail", async () => {
      let appels = 0;
      const { m, attentes } = moyens(async () => { appels++; return appels >= 3; });
      expect(await envoyerSuivi(envoi, m)).toBe("envoye");
      expect(appels).toBe(3);
      expect(attentes.length).toBe(2);
    });
    it("écrite du premier coup : pas d'attente ; jamais écrite : trois essais, et l'envoi reste dit « envoyé »", async () => {
      let appels = 0;
      const un = moyens(async () => { appels++; });
      expect(await envoyerSuivi(envoi, un.m)).toBe("envoye");
      expect([appels, un.attentes.length]).toEqual([1, 0]);
      appels = 0;
      const jamais = moyens(async () => { appels++; throw new Error("base muette"); });
      expect(await envoyerSuivi(envoi, jamais.m)).toBe("envoye");
      expect([appels, jamais.attentes.length]).toEqual([3, 2]);
    });
  });
});
