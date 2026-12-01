"use strict";
// v4.7 : les factures et avoirs sûrs passent par « Attente e-facture/<Établissement> » ; traiterAttenteEfacture les archive
// sans envoi si Pennylane les a déjà (facture électronique), les envoie après 3 jours sinon, et ne les envoie JAMAIS si la
// vérification est impossible. Pennylane est simulé par env.pennylane (tests/bouchons.js).
const { test, describe } = require("node:test");
const assert = require("node:assert/strict");
const { creerEnvironnement } = require("./bouchons");

const DEPUIS = new Date("2026-08-01T00:00:00");
const ilYA = (jours) => new Date(Date.now() - jours * 86400000);
const iso = (d) => d.toISOString().slice(0, 10);
const NOM_CHEVILLE = "2026-08-31 — Cheville 35 — Facture n° 00113789 — 375.64 EUR.pdf";

/** Une facture Cheville 35 (Bello) lue dans un mail : elle arrive dans Attente e-facture/Bello Mio */
function avecFactureEnAttente(opts) {
  const env = creerEnvironnement();
  env.fil([{ date: "2026-09-01T08:53:00", from: "noreply@vif.fr", to: "facture@bellomio.fr", subject: "Facture CHEVILLE 35", pieces: [{ nom: "00113789.pdf", contenu: env.fixture("cheville35_facture_bello") }] }]);
  const st = env.ctx.traiterMessages({ depuis: DEPUIS, simulation: false, cleReprise: "t" });
  assert.equal(st.attente, 1);
  if (!opts || opts.jeton !== false) env.props["pennylane.token.Bello Mio"] = "jeton-test";
  const e = Object.values(env.ctx._journal.parId).find((x) => x.fournisseur === "Cheville 35");
  /** l'Index dit que la facture est en attente depuis `jours` jours */
  const vieillir = (jours) => { env.ctx.indexParId(e.fichierId).arriveAttente = iso(ilYA(jours)); };
  const journal = (dest) => env.feuille("Journal").filter((l) => l[12] === dest);
  return { env, e, vieillir, journal };
}

describe("v4.7 : passe horaire, une facture sûre va dans Attente e-facture", () => {
  test("rangée dans Attente e-facture/Bello Mio, rien dans Envoi, Index « En attente depuis » aujourd'hui, archive prévue", () => {
    const { env, e } = avecFactureEnAttente();
    assert.deepEqual(env.arbre(), ["/Attente e-facture/Bello Mio/" + NOM_CHEVILLE]);
    assert.equal(e.chemin, "Attente e-facture/Bello Mio");
    assert.equal(e.archive, "Bello Mio/Cheville 35/2026");
    const ligne = env.feuille("Index").find((l) => l[0] === e.fichierId);
    assert.equal(ligne[11], "", "pas « Dans Envoi depuis »");
    assert.equal(ligne[12], iso(new Date()), "« En attente depuis »");
    assert.equal(env.onglet("Index")._lignes[0][12], "En attente depuis", "en-tête de la nouvelle colonne");
  });
});

describe("v4.7 : traiterAttenteEfacture avec Pennylane simulé", () => {
  test("déjà dans Pennylane (facture électronique, même numéro et même fournisseur) : archivée directement, rien n'est envoyé", () => {
    const { env, e, journal } = avecFactureEnAttente();
    env.pennylane.factures = [{ invoice_number: "00113789", date: "2026-08-31", amount: "375.64", filename: "facture-electronique.pdf", label: "Facture CHEVILLE 35 - 00113789", supplier: { id: 9 } }];
    const st = env.ctx.traiterAttenteEfacture();
    assert.equal(st.dejaPennylane, 1);
    assert.deepEqual(env.arbre(), ["/Bello Mio/Cheville 35/2026/" + NOM_CHEVILLE], "archivée, jamais passée par Envoi");
    assert.equal(journal("deja_pennylane").length, 1);
    assert.equal(journal("envoye_pennylane").length, 0);
    assert.equal(env.ctx.indexParId(e.fichierId).chemin, "Bello Mio/Cheville 35/2026");
    assert.ok(env.feuille("Index").some((l) => l[0] === e.fichierId && l[8] === "Bello Mio/Cheville 35/2026"), "Index (Sheet) à jour");
    assert.match(env.fichierParId(e.fichierId).getDescription(), /déjà dans Pennylane/);
    assert.ok(env.pennylane.appels.every((a) => a.auth === "Bearer jeton-test"));
  });

  test("absente de Pennylane avant 3 jours : on attend ; la facture électronique arrive le jour 2 : archivée sans envoi", () => {
    const { env, vieillir, journal } = avecFactureEnAttente();
    vieillir(1);
    const st = env.ctx.traiterAttenteEfacture();
    assert.equal(st.enAttente, 1);
    assert.equal(st.envoyes, 0);
    assert.deepEqual(env.arbre(), ["/Attente e-facture/Bello Mio/" + NOM_CHEVILLE], "reste en attente");
    assert.equal(journal("envoye_pennylane").length, 0);
    // jour 2 : la facture électronique est dans Pennylane (son numéro porte un préfixe : rapprochée par date, montant et libellé)
    vieillir(2);
    env.pennylane.factures = [{ invoice_number: "FA00113789", date: "2026-08-31", amount: "375.64", filename: null, label: "Facture CHEVILLE 35 - FA00113789", supplier: { id: 9 } }];
    assert.equal(env.ctx.traiterAttenteEfacture().dejaPennylane, 1);
    assert.deepEqual(env.arbre(), ["/Bello Mio/Cheville 35/2026/" + NOM_CHEVILLE]);
  });

  test("absente de Pennylane après 3 jours : envoyée dans Envoi Pennylane, puis archivée par le circuit existant une fois importée", () => {
    const { env, e, vieillir, journal } = avecFactureEnAttente();
    vieillir(3);
    const st = env.ctx.traiterAttenteEfacture();
    assert.equal(st.envoyes, 1);
    assert.deepEqual(env.arbre(), ["/Envoi Pennylane/Bello Mio/" + NOM_CHEVILLE]);
    assert.equal(journal("envoye_pennylane").length, 1);
    const entree = env.ctx.indexParId(e.fichierId);
    assert.equal(entree.chemin, "Envoi Pennylane/Bello Mio");
    assert.equal(entree.arriveEnvoi, iso(new Date()), "indexMarquerEnvoi : « Dans Envoi depuis » aujourd'hui");
    assert.equal(entree.archive, "Bello Mio/Cheville 35/2026");
    assert.ok(env.feuille("Index").some((l) => l[0] === e.fichierId && l[8] === "Envoi Pennylane/Bello Mio" && l[11] === iso(new Date())), "Index (Sheet) à jour");
    // une seconde passe ne fait rien (le fichier n'est plus en attente)
    assert.equal(env.ctx.traiterAttenteEfacture().vus, 0);
    // archiverEnvoisPennylane prend la suite : 3 jours dans Envoi, Pennylane l'a importé (notre propre fichier)
    entree.arriveEnvoi = iso(ilYA(4));
    env.pennylane.factures = [{ invoice_number: "00113789", date: "2026-08-31", amount: "375.64", filename: NOM_CHEVILLE, label: "Facture CHEVILLE 35 - 00113789", supplier: { id: 9 } }];
    assert.equal(env.ctx.archiverEnvoisPennylane().archives, 1);
    assert.deepEqual(env.arbre(), ["/Bello Mio/Cheville 35/2026/" + NOM_CHEVILLE]);
  });

  test("Pennylane injoignable : jamais envoyée, même après 10 jours ; une ligne « attente_verification » par jour, pas par heure ; alerte du lundi", () => {
    const { env, vieillir, journal } = avecFactureEnAttente();
    vieillir(10);
    env.pennylane.panne = true;
    const st = env.ctx.traiterAttenteEfacture();
    assert.equal(st.verificationImpossible, 1);
    assert.equal(st.envoyes, 0);
    env.ctx.traiterAttenteEfacture();   // passe de l'heure suivante
    assert.deepEqual(env.arbre(), ["/Attente e-facture/Bello Mio/" + NOM_CHEVILLE], "JAMAIS envoyée sans vérification");
    assert.equal(journal("attente_verification").length, 1, "une ligne par fichier et par jour");
    assert.match(journal("attente_verification")[0][14], /API Pennylane injoignable/);
    assert.equal(env.ctx.alerteHebdo(), 1);
    assert.equal(env.mails.length, 1);
    assert.match(env.mails[0].body, /Attente e-facture/);
    assert.match(env.mails[0].body, /Cheville 35/);
    // l'API revient : la facture n'est pas dans Pennylane, elle part
    env.pennylane.panne = false;
    assert.equal(env.ctx.traiterAttenteEfacture().envoyes, 1);
  });

  test("sans jeton Pennylane : jamais envoyée, raison « pas de jeton » au journal", () => {
    const { env, vieillir, journal } = avecFactureEnAttente({ jeton: false });
    vieillir(5);
    const st = env.ctx.traiterAttenteEfacture();
    assert.equal(st.verificationImpossible, 1);
    assert.deepEqual(env.arbre(), ["/Attente e-facture/Bello Mio/" + NOM_CHEVILLE]);
    assert.match(journal("attente_verification")[0][14], /pas de jeton Pennylane/);
    assert.equal(env.pennylane.appels.length, 0);
  });

  test("moins de 7 jours d'attente : pas dans l'alerte du lundi", () => {
    const { env, vieillir } = avecFactureEnAttente({ jeton: false });
    vieillir(6);
    env.ctx.traiterAttenteEfacture();
    assert.equal(env.ctx.alerteHebdo(), 0);
    assert.equal(env.mails.length, 0);
  });

  test("reprise après coupure : limite de temps atteinte, rien n'est déplacé ; la passe suivante traite le fichier", () => {
    const { env, vieillir } = avecFactureEnAttente();
    vieillir(4);
    env.ctx.CONFIG.limiteMs = -1;
    const st = env.ctx.traiterAttenteEfacture();
    assert.equal(st.arret, true);
    assert.deepEqual(env.arbre(), ["/Attente e-facture/Bello Mio/" + NOM_CHEVILLE]);
    env.ctx.CONFIG.limiteMs = 5 * 60 * 1000;
    assert.equal(env.ctx.traiterAttenteEfacture().envoyes, 1);
  });

  test("un fichier déposé à la main dans Attente e-facture est indexé le jour où il est vu et attend 3 jours", () => {
    const env = creerEnvironnement();
    env.props["pennylane.token.Piccola Mia"] = "jeton-test";
    const f = env.ctx.dossierDuChemin(["Attente e-facture", "Piccola Mia"]).createFile("2026-10-02 — Maël Distribution — Facture n° FC0140 — 906.39 EUR.pdf", "x", "application/pdf");
    f._cree = ilYA(20);
    const st = env.ctx.traiterAttenteEfacture();
    assert.equal(st.enAttente, 1, "absente de Pennylane, mais vue aujourd'hui pour la première fois");
    const e = env.ctx.indexParId(f.getId());
    assert.equal(e.arriveAttente, iso(new Date()));
    assert.equal(e.archive, "Piccola Mia/Maël Distribution/2026");
  });

  test("tickets, relevés : jamais dans Attente e-facture ; rattrapage : toujours « Rattrapage à valider »", () => {
    const env = creerEnvironnement();
    env.fil([{ date: "2026-10-02T18:30:00", from: "Paul Cochet <cochetpaul@bellomio.fr>", to: "facture@bellomio.fr", subject: "Fwd: Votre ticket Leroy Merlin", pieces: [{ nom: "ticket.pdf", contenu: env.fixture("leroymerlin_ticket_bello") }] }]);
    env.fil([{ date: "2026-10-01T08:00:00", from: "noreply@carniato.com", to: "facture@bellomio.fr", subject: "Relevé", pieces: [{ nom: "r.pdf", contenu: env.fixture("carniato_releve_bello") }] }]);
    env.ctx.traiterMessages({ depuis: DEPUIS, simulation: false, cleReprise: "t" });
    const arbre = env.arbre();
    assert.ok(arbre.some((x) => x.startsWith("/Envoi Pennylane/Bello Mio/") && /Leroy Merlin/.test(x)), arbre.join("\n"));
    assert.ok(arbre.some((x) => x.startsWith("/_Hors Pennylane/Bello Mio/Carniato/")));
    assert.ok(!arbre.some((x) => x.startsWith("/Attente e-facture/")));
    // rattrapage réel : une facture sûre va dans « Rattrapage à valider », pas dans Attente e-facture
    const env2 = creerEnvironnement();
    env2.fil([{ date: "2026-09-01T08:53:00", from: "noreply@vif.fr", to: "facture@bellomio.fr", subject: "Facture CHEVILLE 35", pieces: [{ nom: "00113789.pdf", contenu: env2.fixture("cheville35_facture_bello") }] }]);
    const st = env2.ctx.rattrapageReel("2026-07-01");
    assert.equal(st.transit, 1);
    assert.equal(st.attente, 0);
    assert.deepEqual(env2.arbre(), ["/Rattrapage à valider/Bello Mio/" + NOM_CHEVILLE]);
  });
});

describe("v4.7 : comparaison stricte, pas de faux positif (une facture « déjà là » à tort ne serait jamais envoyée)", () => {
  const env = creerEnvironnement();
  env.props["pennylane.token.Bello Mio"] = "jeton-test";
  const infos = (extra) => Object.assign({ numero: "00113789", date: "2026-08-31", montant: "375.64", nom: NOM_CHEVILLE, fournisseurId: null, noms: ["Cheville 35", "Maison Hardy", "Hardy", "Cheville"], strict: true }, extra);
  const existe = (factures, extra) => { env.pennylane.factures = factures; return env.ctx.pennylaneFactureExiste("Bello Mio", infos(extra)); };

  test("même date et même montant, mais un autre fournisseur et un autre numéro : absente (sans identifiant Pennylane du fournisseur)", () => {
    const metro = { invoice_number: "4471", date: "2026-08-31", amount: "375.64", filename: null, label: "Facture METRO FRANCE - 4471", supplier: { id: 1 } };
    assert.equal(existe([metro]), false);
    assert.equal(env.ctx.pennylaneFactureExiste("Bello Mio", Object.assign(infos(), { strict: false })), true, "sans strict (archivage), l'ancien rapprochement suffit");
  });
  test("même numéro chez un autre fournisseur, montant différent : absente", () => {
    assert.equal(existe([{ invoice_number: "00113789", date: "2026-03-02", amount: "12.00", label: "Facture SYSCO - 00113789", supplier: { id: 1 } }]), false);
  });
  test("même date, même montant, même fournisseur lu dans le libellé : présente", () => {
    assert.equal(existe([{ invoice_number: "X-1", date: "2026-08-31", amount: "375.64", label: "Facture MAISON HARDY - X-1", supplier: { id: 9 } }]), true);
  });
  test("même date, même montant, numéro avec préfixe (FA00113789) : présente", () => {
    assert.equal(existe([{ invoice_number: "FA00113789", date: "2026-08-31", amount: "375.64", label: "Facture SAS VIF - FA00113789", supplier: { id: 9 } }]), true);
  });
  test("même fournisseur, même date, montant différent : absente", () => {
    assert.equal(existe([{ invoice_number: "999", date: "2026-08-31", amount: "120.00", label: "Facture CHEVILLE 35 - 999", supplier: { id: 9 } }]), false);
  });
  test("identifiant Pennylane du fournisseur connu : filtre par supplier_id, et un autre fournisseur de même numéro et montant différent ne compte pas", () => {
    assert.equal(existe([{ invoice_number: "00113789", date: "2026-08-31", amount: "50.00", label: "Facture AUTRE - 00113789", supplier: { id: 1 } }], { fournisseurId: "9" }), false);
    assert.ok(env.pennylane.appels.some((a) => a.filtre.some((c) => c.field === "supplier_id" && c.value === "9")));
    assert.equal(existe([{ invoice_number: "Z", date: "2026-08-31", amount: "375.64", label: "Facture ?", supplier: { id: 9 } }], { fournisseurId: "9" }), true);
  });
  test("avoir : montant négatif comparé en valeur absolue", () => {
    assert.equal(existe([{ invoice_number: "AV1", date: "2026-10-02", amount: "-4.92", label: "Avoir MAEL DISTRIBUTION - AV1", supplier: { id: 3 } }],
      { numero: "FC0126", date: "2026-10-02", montant: "-4.92", nom: "x.pdf", noms: ["Maël Distribution", "Mael"] }), true);
  });
  test("nom court (« Up ») : mot entier du libellé seulement", () => {
    assert.equal(env.ctx.pennylaneNomDansLibelle("Facture UP COOP - 1", ["Up"]), true);
    assert.equal(env.ctx.pennylaneNomDansLibelle("Facture SUPERU - 1", ["Up"]), false);
    assert.equal(env.ctx.pennylaneNomDansLibelle("Facture TERRE AZUR - 8801854768", ["TerreAzur"]), true);
    assert.equal(env.ctx.pennylaneNomDansLibelle("Facture Eric Elien - D65287", ["Elien"]), true);
  });
  test("numéros voisins : préfixe toléré, au moins 4 caractères communs", () => {
    assert.equal(env.ctx.pennylaneNumerosVoisins("FA00073406", "00073406"), true);
    assert.equal(env.ctx.pennylaneNumerosVoisins("FA406", "406"), false);
    assert.equal(env.ctx.pennylaneNumerosVoisins("12345", "99345"), false);
  });
  test("API en panne : null (vérification impossible)", () => {
    env.pennylane.panne = true;
    assert.equal(existe([]), null);
    env.pennylane.panne = false;
  });
});

describe("v4.7 : déclencheur, réindexation, réparation des types", () => {
  test("installerDeclencheurs ajoute traiterAttenteEfacture toutes les heures", () => {
    const env = creerEnvironnement();
    env.ctx.installerDeclencheurs();
    assert.ok(env.declencheurs.some((d) => d.fonction === "traiterAttenteEfacture" && d.rythme === "heures:1"), JSON.stringify(env.declencheurs));
    assert.ok(env.declencheurs.some((d) => d.fonction === "extraireFactures" && d.rythme === "heures:1"));
  });

  test("reindexerArchive garde « En attente depuis » et l'archive prévue des fichiers d'Attente e-facture", () => {
    const { env, e, vieillir } = avecFactureEnAttente();
    const sansDate = env.ctx.dossierDuChemin(["Attente e-facture", "Piccola Mia"]).createFile("2026-10-02 — Maël Distribution — Facture n° FC0140 — 906.39 EUR.pdf", "y", "application/pdf");
    sansDate._cree = ilYA(30);
    vieillir(2);
    env.ctx.reindexerArchive();
    const index = env.feuille("Index");
    const l1 = index.find((l) => l[0] === e.fichierId), l2 = index.find((l) => l[0] === sansDate.getId());
    assert.equal(l1[12], iso(ilYA(2)), "date de l'ancien Index reprise");
    assert.equal(l1[10], "Bello Mio/Cheville 35/2026");
    assert.equal(l1[8], "Attente e-facture/Bello Mio");
    assert.equal(l2[12], iso(new Date()), "inconnu de l'ancien Index : jour de la réindexation, jamais la création");
    assert.equal(l2[10], "Piccola Mia/Maël Distribution/2026");
    assert.ok(!env.props["reindex.attentes"], "propriété de travail effacée");
  });

  test("reparerTypesFichiers parcourt aussi Attente e-facture", () => {
    const env = creerEnvironnement();
    env.ctx.dossierDuChemin(["Attente e-facture", "Bello Mio"]).createFile("2026-08-31 — Cheville 35 — Facture n° 1 — 1.00 EUR.pdf", "x", "application/octet-stream");
    assert.equal(env.ctx.reparerTypesFichiers().aReparer, 1);
  });
});
