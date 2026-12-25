import { describe, expect, it } from "vitest";
import { enLigneDefaut, lireReglages, type Reservation } from "@/lib/reservations";
import type { PlanSalle } from "@/lib/reservationsPlan";
import { repondre } from "@/lib/reservationsDispo";
import { ERREUR_GENERIQUE, MAX_ESSAIS, adresseVisiteur, couvertsMaxEnLigne, doitConfirmer, joursProposables, maintenantParis, prenomPourCourriel, texteConfirmation, tropDEssais, validerDemandePublique } from "@/lib/reservationsPublic";
import { DUREE_BAIL_SECONDES, ESSAIS, VerrouOccupe, avecVerrou, type MagasinVerrou } from "@/app/api/public/reservations/verrou";

const DEMANDE = { jour: "2026-12-16", heure: "19:30", couverts: 2, nom: "Martin", prenom: "Claire", telephone: "06 12 34 56 78", email: "Claire.Martin@Exemple.fr" };

/** Les seules balises du gabarit des e-mails : tout autre chevron viendrait d'une saisie */
const BALISES = /<!DOCTYPE html>|<\/?(html|head|body|meta|title|table|tr|td|h1|p|br|b|span|a)( [a-z-]+="[^"<>]*")*>/g;
describe("réglages : la réservation en ligne est fermée tant qu'on ne l'ouvre pas", () => {
  it("fermée et sans e-mail au départ", () => {
    expect(enLigneDefaut()).toMatchObject({ ouvert: false, emails: false });
    expect(lireReglages(null).enLigne).toMatchObject({ ouvert: false, emails: false });
    expect(lireReglages({ enLigne: { confirmationAuto: 4 } }).enLigne).toMatchObject({ ouvert: false, emails: false, confirmationAuto: 4 });
  });
  it("seul un vrai franc ouvre", () => {
    for (const v of ["true", 1, "oui", {}, [], null]) {
      expect(lireReglages({ enLigne: { ouvert: v, emails: v } }).enLigne).toMatchObject({ ouvert: false, emails: false });
    }
    expect(lireReglages({ enLigne: { ouvert: true } }).enLigne).toMatchObject({ ouvert: true, emails: false });
    expect(lireReglages({ enLigne: { ouvert: true, emails: true } }).enLigne).toMatchObject({ ouvert: true, emails: true });
  });
});

describe("validerDemandePublique", () => {
  it("une demande complète est acceptée, numéro normalisé et e-mail en minuscules", () => {
    expect(validerDemandePublique({ ...DEMANDE, civilite: "mme", jardin_souhaite: true, message: "  Une chaise haute\r\ns'il vous plaît  ", site: "" })).toEqual({
      valeurs: {
        jour: "2026-12-16", heure: "19:30", service: "soir", couverts: 2, nom: "Martin", prenom: "Claire", telephone: "+33612345678", email: "claire.martin@exemple.fr",
        civilite: "mme", jardin_souhaite: true, notes: "Une chaise haute\ns'il vous plaît",
      },
    });
  });
  it("ce qui est facultatif peut manquer", () => {
    const v = validerDemandePublique(DEMANDE);
    expect(v).toMatchObject({ valeurs: { civilite: null, jardin_souhaite: false, notes: null, service: "soir" } });
    expect(validerDemandePublique({ ...DEMANDE, heure: "12:15", couverts: "4" })).toMatchObject({ valeurs: { service: "midi", couverts: 4 } });
  });
  it("le pot de miel : le champ piège rempli donne l'erreur générique, quoi que vaille le reste", () => {
    expect(validerDemandePublique({ ...DEMANDE, site: "https://exemple.fr" })).toEqual({ erreur: ERREUR_GENERIQUE });
    expect(validerDemandePublique({ ...DEMANDE, site: " " })).toEqual({ erreur: ERREUR_GENERIQUE });
    expect(validerDemandePublique({ ...DEMANDE, site: 0 })).toEqual({ erreur: ERREUR_GENERIQUE });
    expect("valeurs" in validerDemandePublique({ ...DEMANDE, site: null })).toBe(true);
  });
  it("corps illisible", () => {
    for (const c of [null, undefined, "x", 3, []]) expect(validerDemandePublique(c)).toEqual({ erreur: ERREUR_GENERIQUE });
  });
  it("date, heure et couverts", () => {
    const refuse = (p: Record<string, unknown>) => expect("erreur" in validerDemandePublique({ ...DEMANDE, ...p })).toBe(true);
    refuse({ jour: "2026-02-31" }); refuse({ jour: "16/12/2026" }); refuse({ jour: undefined });
    refuse({ heure: "19h30" }); refuse({ heure: "9:30" }); refuse({ heure: "24:00" }); refuse({ heure: "19:30:00" });
    refuse({ couverts: 0 }); refuse({ couverts: 51 }); refuse({ couverts: 2.5 }); refuse({ couverts: "deux" }); refuse({ couverts: -1 }); refuse({ couverts: undefined });
    expect("valeurs" in validerDemandePublique({ ...DEMANDE, couverts: 50 })).toBe(true);
  });
  it("coordonnées : toutes requises, bornées", () => {
    const erreur = (p: Record<string, unknown>) => (validerDemandePublique({ ...DEMANDE, ...p }) as { erreur?: string }).erreur;
    expect(erreur({ nom: "  " })).toBe("Indiquez votre nom.");
    expect(erreur({ prenom: undefined })).toBe("Indiquez votre prénom.");
    expect(erreur({ nom: "a".repeat(41) })).toBe("Le nom est trop long.");
    expect(erreur({ nom: "a".repeat(40) })).toBeUndefined();
    expect(erreur({ prenom: "a".repeat(41) })).toBe("Le prénom est trop long.");
    expect(erreur({ telephone: "" })).toBe("Indiquez votre numéro de téléphone.");
    expect(erreur({ telephone: "12345" })).toBe("Le numéro de téléphone n'est pas reconnu.");
    expect(erreur({ email: undefined })).toBe("Indiquez votre adresse e-mail.");
    for (const e of ["claire", "claire@exemple", "claire @exemple.fr", "<b>@exemple.fr", `${"a".repeat(160)}@exemple.fr`]) expect(erreur({ email: e })).toBe("L'adresse e-mail n'est pas valide.");
    expect(erreur({ civilite: "dr" })).toBeTruthy();
    expect(erreur({ jardin_souhaite: "oui" })).toBeTruthy();
    expect(erreur({ message: "a".repeat(501) })).toBeTruthy();
    expect(erreur({ message: "a".repeat(500) })).toBeUndefined();
    expect(erreur({ message: 12 })).toBeTruthy();
  });
  it("prénom et nom : des lettres seulement, pour que rien d'autre ne parte dans l'e-mail de la maison", () => {
    const erreur = (p: Record<string, unknown>) => (validerDemandePublique({ ...DEMANDE, ...p }) as { erreur?: string }).erreur;
    for (const ok of ["Jean-Marc", "Anne Sophie", "Zoé", "D'Arcy", "Noël", "Łukasz", "O’Neil"]) expect(erreur({ prenom: ok }), ok).toBeUndefined();
    for (const ok of ["de la Tour", "Dupont-Moretti", "N'Diaye", "Müller"]) expect(erreur({ nom: ok }), ok).toBeUndefined();
    for (const non of ["www.exemple.com", "gagnez sur exemple.fr/x", "Claire 2", "http://x", "Claire!", "a@b", "-Claire", "<b>", "Claire, venez", "x_y"]) {
      expect(erreur({ prenom: non }), non).toMatch(/^Le prénom ne peut contenir/);
      expect(erreur({ nom: non }), non).toMatch(/^Le nom ne peut contenir/);
    }
  });
  it("ne reprend rien de ce que le visiteur n'a pas à décider", () => {
    const v = validerDemandePublique({ ...DEMANDE, statut: "confirmee", zone: "jardin", table_label: "1", origine: "telephone", pris_par: "Paul", client_id: "x", id: "y" });
    expect(Object.keys((v as { valeurs: object }).valeurs).sort()).toEqual(["civilite", "couverts", "email", "heure", "jardin_souhaite", "jour", "nom", "notes", "prenom", "service", "telephone"]);
  });
});

describe("maintenantParis", () => {
  it("en hiver, Paris a une heure d'avance sur UTC", () => {
    expect(maintenantParis(new Date("2026-12-16T18:30:00Z"))).toEqual({ jour: "2026-12-16", heure: "19:30" });
    expect(maintenantParis(new Date("2026-12-16T23:30:00Z"))).toEqual({ jour: "2026-12-17", heure: "00:30" });
  });
  it("en été, deux heures", () => {
    expect(maintenantParis(new Date("2026-07-14T17:05:00Z"))).toEqual({ jour: "2026-07-14", heure: "19:05" });
    expect(maintenantParis(new Date("2026-07-14T22:00:00Z"))).toEqual({ jour: "2026-07-15", heure: "00:00" });
  });
  it("autour du changement d'heure", () => {
    expect(maintenantParis(new Date("2026-03-29T00:59:00Z"))).toEqual({ jour: "2026-03-29", heure: "01:59" });
    expect(maintenantParis(new Date("2026-03-29T01:00:00Z"))).toEqual({ jour: "2026-03-29", heure: "03:00" });
  });
});

const ouvert = (midi: boolean, soir: boolean) => ({ midi, soir });
describe("joursProposables", () => {
  const reglages = lireReglages({
    // fermé le dimanche et le samedi
    ouverture: [ouvert(false, false), ouvert(false, true), ouvert(true, true), ouvert(true, true), ouvert(true, true), ouvert(true, true), ouvert(false, false)],
    fermetures: [{ du: "2026-12-25", au: "2027-01-04", motif: "Congés" }],
    exceptions: [{ du: "2026-12-19", au: "2026-12-19", service: "soir", ferme: false, debut: "19:00", fin: "21:00", motif: "Soirée" }],
    enLigne: { avanceMaxJours: 10 },
  });
  it("d'aujourd'hui à la limite d'avance, sans les jours fermés ni les congés", () => {
    // mercredi 16 → samedi 26 : le samedi 19 ouvre par exception, le dimanche 20 est fermé, les congés commencent le 25
    expect(joursProposables(reglages, { jour: "2026-12-16" })).toEqual(["2026-12-16", "2026-12-17", "2026-12-18", "2026-12-19", "2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24"]);
  });
  it("un seul service ouvert suffit (le lundi soir)", () => {
    expect(joursProposables(reglages, { jour: "2026-12-14" })).toContain("2026-12-14");
  });
  it("couvertsMaxEnLigne suit la limite par réservation, sans dépasser 50", () => {
    expect(couvertsMaxEnLigne(lireReglages({}))).toBe(50);
    expect(couvertsMaxEnLigne(lireReglages({ maxParReservation: 8 }))).toBe(8);
    expect(couvertsMaxEnLigne(lireReglages({ maxParReservation: 120 }))).toBe(50);
  });
});

describe("texteConfirmation : la voix de la maison", () => {
  const base = { etabNom: "Bello Mio", prenom: "Claire", jour: "2026-12-16", heure: "19:30", couverts: 4, statut: "confirmee" as const, jardinSouhaite: false };
  const variantes = [base, { ...base, statut: "en_attente" as const }, { ...base, jardinSouhaite: true }, { ...base, statut: "en_attente" as const, jardinSouhaite: true, jour: "2027-05-01", heure: "12:00" }];

  it("réservation confirmée : la réponse dès la première phrase, puis date, heure et personnes une par ligne", () => {
    const { objet, texte } = texteConfirmation(base);
    expect(objet).toBe("Votre réservation chez Bello Mio");
    const lignes = texte.split("\n");
    expect(lignes[0]).toBe("Bonjour Claire,");
    expect(lignes[2]).toBe("Votre réservation chez Bello Mio est confirmée.");
    expect(lignes).toContain("Date : mercredi 16 décembre 2026");
    expect(lignes).toContain("Heure : 19 h 30");
    expect(lignes).toContain("Personnes : 4");
    expect(texte).toContain("répondez à ce mail ou écrivez à contact@bellomio.fr");
    expect(lignes.slice(-2)).toEqual(["A presto,", "Pierre & Paul, et toute la squadra di Bello Mio"]);
    expect(texte).not.toContain("jardin");
  });
  it("demande en attente : bien reçue, elle attend la réponse du restaurant", () => {
    const { objet, texte } = texteConfirmation({ ...base, statut: "en_attente" });
    expect(objet).toBe("Votre demande de réservation chez Bello Mio");
    expect(texte.split("\n")[2]).toBe("Votre demande de réservation chez Bello Mio est bien reçue.");
    expect(texte).toContain("Elle attend la réponse du restaurant.");
    expect(texte).not.toContain("est confirmée");
  });
  it("jardin souhaité : pas de repli en salle en cas de mauvais temps", () => {
    expect(texteConfirmation({ ...base, jardinSouhaite: true }).texte).toContain("Au jardin, il n'y a pas de repli en salle en cas de mauvais temps.");
  });
  it("le premier du mois et l'heure ronde s'écrivent comme on les dit", () => {
    const { texte } = texteConfirmation(variantes[3]);
    expect(texte).toContain("Date : samedi 1er mai 2027");
    expect(texte).toContain("Heure : 12 h\n");
  });
  it("aucun tiret de ponctuation, aucun mot interdit, aucun emoji, pas de tutoiement, rien d'inventé", () => {
    for (const v of variantes) {
      const { objet, texte, html } = texteConfirmation(v);
      for (const t of [objet, texte, html]) {
        expect(t).not.toMatch(/[—–]|\s-\s/);
        expect(t.toLowerCase()).not.toMatch(/n'hésitez pas|expérience|pizzeria|meilleur|incroyable|exceptionnel|magnifique|unique|inoubliable|parfait/);
        expect(t).not.toMatch(/\p{Extended_Pictographic}/u);
        expect(t).not.toMatch(/\b(tu|ton|ta|tes|toi)\b/i);
        // Ni numéro de téléphone, ni adresse, ni horaires d'ouverture
        expect(t.replace(/#[0-9a-f]{6}/gi, "")).not.toMatch(/\d{2}[ .]\d{2}[ .]\d{2}|\+33|\brue\b|\bouvert/i);
      }
    }
  });
  it("le html est échappé : le prénom vient d'un inconnu", () => {
    const { html, texte } = texteConfirmation({ ...base, prenom: `<script>alert("x")</script> & 'Zoé'`, etabNom: "Bello <Mio>" });
    expect(html).not.toMatch(/<script|<Mio>/);
    expect(html).toContain("&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;Zoé&#39;");
    expect(html).toContain("Pierre &amp; Paul");
    // Les seules balises sont celles du gabarit
    expect(html.replace(BALISES, "")).not.toMatch(/[<>]/);
    expect(texte).toContain("Bonjour <script>");
  });
});

describe("essais d'un même visiteur", () => {
  it("l'adresse de connexion : x-real-ip, sinon la première de x-forwarded-for ; rien si elle n'y ressemble pas", () => {
    const entetes = (h: Record<string, string>) => (nom: string) => h[nom] ?? null;
    expect(adresseVisiteur(entetes({ "x-real-ip": "203.0.113.7", "x-forwarded-for": "198.51.100.1" }))).toBe("203.0.113.7");
    expect(adresseVisiteur(entetes({ "x-forwarded-for": " 198.51.100.1 , 10.0.0.1" }))).toBe("198.51.100.1");
    expect(adresseVisiteur(entetes({ "x-forwarded-for": "2001:DB8::1" }))).toBe("2001:db8::1");
    expect(adresseVisiteur(entetes({}))).toBeNull();
    expect(adresseVisiteur(entetes({ "x-forwarded-for": "n'importe quoi <script>" }))).toBeNull();
  });
  it("à la limite on répond encore, au-delà non ; chaque compteur a la sienne", () => {
    expect(tropDEssais({})).toBe(false);
    expect(tropDEssais({ adresse: MAX_ESSAIS.adresse, telephone: MAX_ESSAIS.telephone, email: MAX_ESSAIS.email })).toBe(false);
    expect(tropDEssais({ adresse: MAX_ESSAIS.adresse + 1 })).toBe(true);
    expect(tropDEssais({ adresse: 1, telephone: MAX_ESSAIS.telephone + 1 })).toBe(true);
    expect(tropDEssais({ adresse: 1, telephone: 1, email: MAX_ESSAIS.email + 1 })).toBe(true);
  });
});

/** Un magasin de verrou en mémoire, qui se comporte comme le bail en base : un seul jeton par clé */
function magasinSimule(): MagasinVerrou & { baux: Map<string, string>; essais: number; attentes: number[] } {
  const baux = new Map<string, string>();
  let n = 0;
  const m = {
    baux, essais: 0, attentes: [] as number[],
    async prendre(etabId: string, jour: string, service: string, jeton: string) {
      m.essais++;
      const cle = `${etabId}|${jour}|${service}`;
      if (baux.has(cle) && baux.get(cle) !== jeton) return false;
      baux.set(cle, jeton);
      return true;
    },
    async rendre(etabId: string, jour: string, service: string, jeton: string) {
      const cle = `${etabId}|${jour}|${service}`;
      if (baux.get(cle) === jeton) baux.delete(cle);
    },
    // L'attente rend la main, sans temps réel
    async attendre(ms: number) { m.attentes.push(ms); await new Promise<void>((ok) => setTimeout(ok, 0)); },
    jeton: () => `jeton-${++n}`,
  };
  return m;
}

describe("verrou : deux demandes au même instant sur la dernière table", () => {
  const plan: PlanSalle = { salles: [{ id: "s", nom: "Salle", zone: "salle", largeur: 6, profondeur: 6, decors: [], tables: [{ id: "t1", nom: "1", min: 1, max: 2, forme: "carre", l: 70, p: 70, x: 3, y: 3, enLigne: true }] }], groupes: [], ordre: [] };
  const reglages = lireReglages({ ouverture: Array.from({ length: 7 }, () => ouvert(true, true)), enLigne: { ouvert: true } });
  const maintenant = { jour: "2026-12-10", heure: "10:00" };
  /** La route, sans la base : relire le cahier, décider, écrire ; chaque étape rend la main comme le ferait un appel à la base */
  const cahier = () => {
    const liste: Reservation[] = [];
    const tic = () => new Promise<void>((ok) => setTimeout(ok, 0));
    const demander = async (nom: string) => {
      await tic();
      const lue = [...liste];
      await tic();
      const rep = repondre({ jour: "2026-12-16", heure: "19:30", couverts: 2 }, { reglages, plan, liste: lue, maintenant });
      if (!rep.ok) return rep.refus;
      await tic();
      liste.push({
        id: nom, jour: "2026-12-16", heure: "19:30", service: "soir", couverts: 2, nom, prenom: null, civilite: null, pris_par: "Site internet", telephone: null, email: null,
        zone: rep.zone, table_label: rep.tables.join(" + "), statut: rep.statut, origine: "en_ligne", notes: null, client_id: null,
      });
      return "ok";
    };
    return { liste, demander };
  };

  it("sans verrou, les deux passent : c'est le défaut que le verrou corrige", async () => {
    const c = cahier();
    expect(await Promise.all([c.demander("A"), c.demander("B")])).toEqual(["ok", "ok"]);
    expect(c.liste).toHaveLength(2);
  });
  it("avec le verrou, une seule passe ; l'autre reçoit « complet »", async () => {
    const c = cahier(), m = magasinSimule();
    const sous = (nom: string) => avecVerrou("etab", "2026-12-16", "soir", () => c.demander(nom), m);
    const issues = await Promise.all([sous("A"), sous("B")]);
    expect([...issues].sort()).toEqual(["complet", "ok"]);
    expect(c.liste).toHaveLength(1);
    expect(c.liste[0].table_label).toBe("1");
    expect(m.baux.size).toBe(0);
  });
  it("un autre service ou un autre jour n'attend pas", async () => {
    const m = magasinSimule();
    const ordre: string[] = [];
    const lent = avecVerrou("etab", "2026-12-16", "soir", async () => { await new Promise<void>((ok) => setTimeout(ok, 5)); ordre.push("soir"); }, m);
    await avecVerrou("etab", "2026-12-16", "midi", async () => { ordre.push("midi"); }, m);
    await avecVerrou("etab", "2026-12-17", "soir", async () => { ordre.push("lendemain"); }, m);
    await lent;
    expect(ordre).toEqual(["midi", "lendemain", "soir"]);
    expect(m.attentes).toHaveLength(0);
  });
  it("le bail dure autant que la requête : une demande lente ne peut pas écrire après l'avoir perdu", () => {
    expect(DUREE_BAIL_SECONDES).toBe(30);
  });
  it("avant d'écrire, la demande vérifie qu'elle tient encore le bail", async () => {
    const m = magasinSimule();
    const tenu = await avecVerrou("etab", "2026-12-16", "soir", (bailTenu) => bailTenu(), m);
    expect(tenu).toBe(true);
    // Le bail a expiré pendant le travail et une autre demande l'a pris : la première ne doit plus écrire
    let ecrit = false;
    const lente = avecVerrou("etab", "2026-12-16", "soir", async (bailTenu) => {
      m.baux.set("etab|2026-12-16|soir", "une-autre");
      if (!(await bailTenu())) throw new VerrouOccupe();
      ecrit = true;
    }, m);
    await expect(lente).rejects.toBeInstanceOf(VerrouOccupe);
    expect(ecrit).toBe(false);
    // Et le bail de l'autre n'est pas rendu à sa place
    expect(m.baux.get("etab|2026-12-16|soir")).toBe("une-autre");
  });
  it("le bail est rendu même si le travail échoue", async () => {
    const m = magasinSimule();
    await expect(avecVerrou("etab", "2026-12-16", "soir", async () => { throw new Error("panne"); }, m)).rejects.toThrow("panne");
    expect(m.baux.size).toBe(0);
  });
  it("bail jamais obtenu : huit essais, puis « réessayez », et le travail n'est pas fait", async () => {
    const m = magasinSimule();
    m.baux.set("etab|2026-12-16|soir", "un-autre");
    let fait = false;
    const essai = avecVerrou("etab", "2026-12-16", "soir", async () => { fait = true; }, m);
    await expect(essai).rejects.toBeInstanceOf(VerrouOccupe);
    await expect(essai).rejects.toThrow(/Réessayez/);
    expect(fait).toBe(false);
    expect(m.essais).toBe(ESSAIS);
    expect(m.attentes).toHaveLength(ESSAIS - 1);
    // Le bail de l'autre n'a pas été touché
    expect(m.baux.get("etab|2026-12-16|soir")).toBe("un-autre");
  });
});

describe("texteConfirmation : sans prénom (réservation prise dans le cahier)", () => {
  const base = { etabNom: "Bello Mio", jour: "2026-12-16", heure: "19:30", couverts: 2, statut: "confirmee" as const, jardinSouhaite: false };
  it("prénom absent, nul ou vide : « Bonjour, » seul", () => {
    for (const prenom of [undefined, null, "", "   "]) {
      const { texte, html } = texteConfirmation({ ...base, prenom });
      expect(texte.split("\n")[0]).toBe("Bonjour,");
      expect(html).toContain(">Bonjour,</p>");
      expect(texte).not.toMatch(/undefined|null|Bonjour ,/);
    }
  });
  it("le reste de l'e-mail ne change pas, en attente comme confirmée", () => {
    expect(texteConfirmation(base).texte).toBe(texteConfirmation({ ...base, prenom: "Claire" }).texte.replace("Bonjour Claire,", "Bonjour,"));
    const attente = texteConfirmation({ ...base, statut: "en_attente" });
    expect(attente.texte).toContain("Elle attend la réponse du restaurant. Nous revenons vers vous pour la confirmer.");
    expect(attente.texte.split("\n").slice(-1)).toEqual(["Pierre & Paul, et toute la squadra di Bello Mio"]);
    expect(attente.texte).not.toMatch(/[—–]|\s-\s/);
  });
  it("le prénom saisi par l'équipe n'ouvre l'e-mail que s'il ressemble à un prénom", () => {
    expect(prenomPourCourriel(" Jean-Noël ")).toBe("Jean-Noël");
    expect(prenomPourCourriel("D'Artagnan")).toBe("D'Artagnan");
    for (const p of [null, undefined, "", "  ", "voir www.exemple.fr", "Table 4", "a".repeat(41), 12]) expect(prenomPourCourriel(p)).toBeNull();
  });
});

describe("doitConfirmer : quand un e-mail part au client", () => {
  const maintenant = { jour: "2026-12-23" };
  const creation = { emailsActifs: true, email: "claire@exemple.fr", origine: "telephone", statutApres: "confirmee", jour: "2026-12-24", maintenant };
  const confirmation = { ...creation, origine: "en_ligne", statutAvant: "en_attente", statutApres: "confirmee" };

  it("création confirmée ou en attente, avec une adresse et le réglage actif", () => {
    expect(doitConfirmer(creation)).toBe(true);
    expect(doitConfirmer({ ...creation, statutApres: "en_attente" })).toBe(true);
    expect(doitConfirmer({ ...creation, statutAvant: null })).toBe(true);
    expect(doitConfirmer({ ...creation, origine: "autre" })).toBe(true);
    expect(doitConfirmer({ ...creation, origine: "en_ligne" })).toBe(true);
  });
  it("le jour même compte encore, la veille non (jour de Paris)", () => {
    expect(doitConfirmer({ ...creation, jour: "2026-12-23" })).toBe(true);
    expect(doitConfirmer({ ...creation, jour: "2026-12-22" })).toBe(false);
    // 23 h 30 en UTC le 23 décembre, c'est déjà 0 h 30 le 24 à Paris : le 23 est passé, le 24 est le jour même
    expect(doitConfirmer({ ...creation, jour: "2026-12-23", maintenant: maintenantParis(new Date("2026-12-23T23:30:00Z")) })).toBe(false);
    expect(doitConfirmer({ ...creation, jour: "2026-12-24", maintenant: maintenantParis(new Date("2026-12-23T23:30:00Z")) })).toBe(true);
    expect(doitConfirmer({ ...creation, jour: "pas une date" })).toBe(false);
  });
  it("le jour même, plus rien une fois l'heure du repas passée (une demande régularisée après coup)", () => {
    const a21h = { jour: "2026-12-23", heure: "21:00" };
    const duJour = { ...confirmation, jour: "2026-12-23", maintenant: a21h };
    expect(doitConfirmer({ ...duJour, heure: "20:00" })).toBe(false);
    expect(doitConfirmer({ ...duJour, heure: "20:59:00" })).toBe(false);
    expect(doitConfirmer({ ...duJour, heure: "21:00" })).toBe(true);
    expect(doitConfirmer({ ...duJour, heure: "21:30:00" })).toBe(true);
    expect(doitConfirmer({ ...creation, jour: "2026-12-23", maintenant: a21h, heure: "12:30" })).toBe(false);
    // Un autre jour, l'heure ne joue pas ; sans heure connue, seul le jour est regardé
    expect(doitConfirmer({ ...duJour, jour: "2026-12-24", heure: "12:00" })).toBe(true);
    expect(doitConfirmer({ ...duJour, heure: null })).toBe(true);
    expect(doitConfirmer({ ...duJour, maintenant: { jour: "2026-12-23" }, heure: "20:00" })).toBe(true);
  });
  it("réglage éteint : jamais", () => {
    expect(doitConfirmer({ ...creation, emailsActifs: false })).toBe(false);
    expect(doitConfirmer({ ...confirmation, emailsActifs: false })).toBe(false);
    expect(doitConfirmer({ ...creation, emailsActifs: "oui" as unknown as boolean })).toBe(false);
  });
  it("sans adresse e-mail : jamais", () => {
    for (const email of [null, undefined, "", "   "]) {
      expect(doitConfirmer({ ...creation, email })).toBe(false);
      expect(doitConfirmer({ ...confirmation, email })).toBe(false);
    }
  });
  it("client de passage (origine sur place) : jamais", () => {
    expect(doitConfirmer({ ...creation, origine: "sur_place" })).toBe(false);
    expect(doitConfirmer({ ...creation, origine: "sur_place", statutApres: "assise" })).toBe(false);
    expect(doitConfirmer({ ...confirmation, origine: "sur_place" })).toBe(false);
  });
  it("« E-mail de confirmation : Non » dans la fiche : rien ne part", () => {
    expect(doitConfirmer({ ...creation, sansCourriel: true })).toBe(false);
    expect(doitConfirmer({ ...confirmation, sansCourriel: true })).toBe(false);
    expect(doitConfirmer({ ...creation, sansCourriel: false })).toBe(true);
  });
  it("création dans un autre état (assise, liste d'attente, annulée) : rien", () => {
    for (const statutApres of ["assise", "arrivee", "liste_attente", "a_reconfirmer", "reconfirmee", "annulee", "no_show", "terminee", null, undefined]) {
      expect(doitConfirmer({ ...creation, statutApres })).toBe(false);
    }
  });
  it("modification : seulement d'« en attente » à « confirmée »", () => {
    expect(doitConfirmer(confirmation)).toBe(true);
    expect(doitConfirmer({ ...confirmation, origine: "telephone" })).toBe(true);
    expect(doitConfirmer({ ...confirmation, jour: "2026-12-22" })).toBe(false);
  });
  it("jamais pour une annulation, une arrivée, un changement de table ou d'heure", () => {
    // Annulation, refus, absence
    for (const statutAvant of ["en_attente", "confirmee", "reconfirmee"]) for (const statutApres of ["annulee", "no_show"]) expect(doitConfirmer({ ...confirmation, statutAvant, statutApres })).toBe(false);
    // Arrivée et suite du service
    for (const [statutAvant, statutApres] of [["confirmee", "arrivee"], ["arrivee", "assise"], ["assise", "addition"], ["addition", "terminee"], ["en_attente", "arrivee"]]) {
      expect(doitConfirmer({ ...confirmation, statutAvant, statutApres })).toBe(false);
    }
    // Table, heure, couverts ou note changés : l'état ne bouge pas
    for (const statut of ["confirmee", "en_attente", "reconfirmee", "assise"]) expect(doitConfirmer({ ...confirmation, statutAvant: statut, statutApres: statut })).toBe(false);
    // Retour en arrière (geste repris) puis autres passages vers « confirmée »
    expect(doitConfirmer({ ...confirmation, statutAvant: "confirmee", statutApres: "en_attente" })).toBe(false);
    for (const statutAvant of ["liste_attente", "a_reconfirmer", "annulee", "arrivee"]) expect(doitConfirmer({ ...confirmation, statutAvant, statutApres: "confirmee" })).toBe(false);
  });
});
