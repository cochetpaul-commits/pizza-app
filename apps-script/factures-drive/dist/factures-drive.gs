// ============================================================================
// iFratelli - Factures Drive, version 4.7.0 : FICHIER UNIQUE généré par tools/fichier_unique.js
// (ne pas modifier ici : modifier src/ puis relancer « npm run unique »). Fichiers, dans l'ordre :
//   src/00_config.js
//   src/10_extraction.js
//   src/15_fournisseurs.js
//   src/20_journal.js
//   src/25_fournisseurs_sheet.js
//   src/30_gmail.js
//   src/40_ocr.js
//   src/45_pennylane.js
//   src/50_rangement.js
//   src/60_traitement.js
//   src/70_outils.js
//   src/90_legacy.js
//   src/CouleursBelloMio.js
// ============================================================================

// ---------------------------------------------------------------- src/00_config.js

// ============================================================================
// Configuration de la chaîne des factures iFratelli (Bello Mio / Piccola Mia)
// Tout ce qui est « réglage » vit ici : dossiers Drive, adresses, liste de
// référence initiale des fournisseurs, marqueurs d'établissement.
// Aucun appel Apps Script dans ce fichier (il est aussi chargé par les tests Node).
// Version 4.7.0 (01/12/2026) : les factures et avoirs sûrs passent par « Attente e-facture » ; ils ne partent vers
// « Envoi Pennylane » que si Pennylane ne les a pas déjà reçus en facture électronique (traiterAttenteEfacture).
// ============================================================================

var VERSION = "4.7.0";

var CONFIG = {
  // Arborescence Drive (complément du 03/10/2026) :
  //   Factures iFratelli/
  //     Envoi Pennylane/<Établissement>/   seuls dossiers surveillés par Pennylane, à plat
  //     <Établissement>/<Fournisseur>/<Année>/   archive, plus lue par Pennylane
  //     _Hors Pennylane/<Établissement>/<Fournisseur>/<Année>/   relevés, mandats (dossier existant, gardé tel quel)
  //     Attente e-facture/<Établissement>/   factures et avoirs sûrs (v4.7), NON surveillé par Pennylane : envoyés dans Envoi
  //                                        seulement si Pennylane ne les a pas reçus en facture électronique
  //     À vérifier/                        douteux : OCR raté, établissement ou fournisseur inconnu, montant introuvable…
  dossierRacine: "Factures iFratelli",
  dossiers: {
    envoi: "Envoi Pennylane",
    attente: "Attente e-facture",             // v4.7 : factures et avoirs sûrs en attente de la vérification Pennylane (facture électronique déjà reçue ?)
    horsPennylane: "_Hors Pennylane",         // existe déjà à la racine avec Bello Mio et Piccola Mia : utilisé tel quel
    aVerifier: "À vérifier",
    ancienAVerifier: "_À vérifier",           // ancien nom (v4.0), lu par l'alerte et l'indexation s'il existe
    transit: "Rattrapage à valider",          // rattrapageReel n'écrit JAMAIS dans Envoi Pennylane : Claude (Cowork) compare à Pennylane puis déplace
    perso: "Perso",                           // sous _Hors Pennylane : pièces des fournisseurs « perso » de la liste (Alma, Birkenstock, Boulanger…), jamais Pennylane
    fixtures: "_Fixtures OCR",                // PDF déposés à la main pour produire les textes de test (ocrDump)
    journauxCloture: "Journaux de clôture",   // sous Piccola Mia : journaux de caisse, pas des factures
    journauxCaisse: "Journaux de caisse iFratelli",  // dossier à part, hors « Factures iFratelli »
    facturesInternes: "Factures internes"     // sous _Hors Pennylane (v4.6.4) : factures entre SASHA et FRATELLI, déjà dans Pennylane des deux côtés
  },
  // Dossiers « Envoi Pennylane » déjà créés par Paul (identifiants Drive) ; repli par nom si l'identifiant ne répond plus
  envoiIds: { "Bello Mio": "180pZHqP2rRX1x281S7QXBREpc4VPROzS", "Piccola Mia": "1JCPrEpMPlVeWm9gjLZDR1bU-l38cYEH8" },
  etablissements: ["Bello Mio", "Piccola Mia"],

  // Parcours d'une facture sûre : Envoi Pennylane, puis archive après 3 jours ; alerte si encore là après 7 jours
  archiveApresJours: 3,
  envoiAlerteJours: 7,
  // Attente e-facture (v4.7) : sans facture électronique dans Pennylane après 3 jours, le fichier part dans Envoi ;
  // si la vérification reste impossible (jeton absent, API en panne), il n'est jamais envoyé et le mail du lundi le signale après 7 jours
  attenteEfactureJours: 3,
  attenteAlerteJours: 7,
  // Pennylane ne lit plus l'ancien rangement depuis le 03/10/2026 au soir
  dateBascule: "2026-10-03T18:00:00+02:00",

  // Journal (Google Sheet), liste de référence des fournisseurs (Google Sheet) et libellé Gmail de lecture humaine
  journalNom: "Journal factures",
  fournisseursNom: "Fournisseurs iFratelli",
  etiquetteTraite: "traite",

  // Adresses qui aboutissent toutes dans la même boîte Gmail
  adressesInternes: [
    "facture@bellomio.fr", "facture@piccolamia.fr",
    "contact@bellomio.fr", "contact@piccolamia.fr",
    "cochetpaul@bellomio.fr", "cochetpaulbellomio@gmail.com"
  ],
  // Un mail envoyé par Pierre ou Paul n'est traité que s'il est adressé à facture@
  adressesFacture: ["facture@bellomio.fr", "facture@piccolamia.fr"],
  transfertsAutorises: ["cochet"],

  // Alerte hebdomadaire
  alerteDestinataire: "cochetpaul@bellomio.fr",
  alerteAgeJours: 3,

  // Passe horaire : curseur par date (dernière passe TERMINÉE, moins une marge), sinon les 3 derniers jours ;
  // le journal des identifiants évite tout retraitement. Alerte si la dernière passe réussie date de plus de 24 h.
  fenetreHeures: 72,
  curseurMargeHeures: 24,
  passeAlerteHeures: 24,
  // Limite Apps Script : 6 min. On s'arrête à 5 et on reprend à la passe suivante.
  limiteMs: 5 * 60 * 1000,
  tailleLot: 50,

  // Pièces jointes prises en compte (PDF, XML Factur-X, photos) ; le type MIME complète l'extension (PDF sans extension)
  extensionsPieces: ["pdf", "xml", "jpg", "jpeg", "png", "heic", "heif", "gif", "tif", "tiff", "webp"],
  mimeParExtension: { pdf: "application/pdf", xml: "application/xml", jpg: "image/jpeg", jpeg: "image/jpeg", png: "image/png", heic: "image/heic", heif: "image/heif",
    gif: "image/gif", tif: "image/tiff", tiff: "image/tiff", webp: "image/webp" },

  // Marqueurs d'établissement lus sur le document (adresse de facturation, raison sociale, TVA, SIREN).
  // `ignorer` : phrases retirées avant la recherche (la SARL SASHA s'appelle aussi « SASHA I FRATELLI AND CO » : « fratelli » n'y désigne pas Piccola)
  marqueurs: {
    "Bello Mio":   { mots: ["sasha", "poncel", "bello mio", "bellomio"], tva: "FR78913217386", siren: "913217386" },
    "Piccola Mia": { mots: ["fratelli", "ville pepin", "piccola", "piccolamia"], tva: "FR40909382640", siren: "909382640" },
    ignorer: ["sasha i fratelli and co", "sasha i fratelli"]
  },
  // Bloc d'adresse de facturation : les marqueurs y sont cherchés d'abord (300 caractères après ces mots)
  motifsAdresseFacturation: /factur[ée]e?\s*[àa]\b|adresse\s*de\s*facturation|destinataire\s*:|client\s*:|livr[ée]e?\s*[àa]\b|bill\s*to|invoice\s*to/gi,

  // Montants : un taux de TVA n'est jamais un total ; au delà de 100 000 € c'est un capital ou un SIREN ;
  // entre 10 000 et 100 000 € un montant n'est retenu que s'il forme un triplet HT + TVA = TTC
  montantMax: 10000000,                               // en centimes
  montantMaxSansTriplet: 1000000,                     // en centimes
  tauxTva: [550, 1000, 2000, 210, 55, 196, 700],      // en centimes
  // Dates : une date de facture plus de 3 jours après le mail est une échéance ; une facture de plus de 90 jours va dans À vérifier
  dateFutureJours: 3,
  ancienneFactureJours: 90,
  // Relevé : un document qui aligne au moins 4 lignes « numéro, date, montant » avec un total est un relevé
  releveLignesMin: 4,

  // Pièces jointes images au nom générique (signatures de mail) : ignorées quelle que soit leur taille
  // (IMG_2041.jpg ou photo.jpg restent des photos de factures possibles)
  imagesGeneriques: /^(image|logo|signature|outlook|banner|banniere|facebook|instagram|linkedin|twitter|icon|icone|pastedimage|unnamed|attachment|header|footer|entete|pied)[\s_\-]*\d*$/i,
  // Catalogues, tarifs, promotions : dans l'objet ou le nom de la pièce -> journal seul, jamais À vérifier
  motifsCatalogue: /\b(tarifs?|offres?|promos?|promotions?|catalogues?|mercuriales?|newsletters?|plaquette|brochure|nouveaut[ée]s?|selection|sélection)\b/i,

  // Expéditeurs dont les pièces ne sont jamais des factures : journal seul, avec le type indiqué
  expediteursJournalSeul: {
    "docusign.net": "contrat",                 // contrats et avenants signés (Elis, JDC…)
    "docusign.com": "contrat",
    // notifications.pennylane.com : plateforme (v4.6), des factures de fournisseurs émises avec le module Pennylane y transitent
    "vinted.fr": "notification",
    "laposte.fr": "notification",
    "laposte.net": "notification",
    "jdc.fr": "notification",                  // récapitulatifs de dépannage
    "up.coop": "bon_commande"                  // bons de commande et relevés de titres Cadhoc
  },
  // Messageries de particuliers : sans SIRET, TVA ni montant, la pièce (devis, CV, réservation) va au journal seul
  domainesParticuliers: ["gmail.com", "googlemail.com", "hotmail.com", "hotmail.fr", "outlook.com", "outlook.fr", "live.com", "live.fr", "msn.com",
    "icloud.com", "me.com", "mac.com", "yahoo.com", "yahoo.fr", "wanadoo.fr", "orange.fr", "free.fr", "sfr.fr", "laposte.net", "bbox.fr", "neuf.fr", "aol.com", "protonmail.com", "proton.me"],
  // Consigne, emballages, caution : un total qui vaut TTC + consigne n'est pas le montant de la facture
  motifsConsigne: /consign\w*|emballages?\s*(?:consign|factur)|caution|d[ée]p[ôo]t\s*de\s*garantie/i,
  // Soldes de compte (Self Stockage : « Solde antérieur 90,00 Nouveau solde 180,00 ») : jamais le montant de la facture
  motifsSolde: /nouveau\s*solde|solde\s*ant[ée]rieur|solde\s*pr[ée]c[ée]dent|ancien\s*solde|report\s*(?:de\s*|du\s*)?solde|solde\s*(?:de\s*)?compte|cumul/gi,

  // Plateformes de facturation : le domaine de l'expéditeur n'est PAS le fournisseur (Crédit Mutuel facture.cmb.fr : BR Nuisibles,
  // Lucangeli ; Esker : Elis, Sysco ; Indy : Alain Pedron ; Mon Expert en Gestion : Le Père Billard ; module de facturation Pennylane).
  // Pour ces expéditeurs : jamais de ligne « à compléter », le fournisseur doit être lu dans le document (identifiant ou nom), sinon À vérifier.
  domainesPlateformes: ["facture.cmb.fr", "cmb.fr", "esker.com", "indy.fr", "via.indy.fr", "mon-expert-en-gestion.fr", "monexpertengestion.fr", "notifications.pennylane.com"],

  // OCR Drive : nouvel essai après 2 s, 5 s, 15 s sur « User rate limit exceeded » ; pause entre deux OCR en rattrapage ;
  // autre erreur passagère : un nouvel essai après 2 s, puis la pièce est « texte illisible » avec l'erreur dans le journal
  ocrAttentesMs: [2000, 5000, 15000],
  ocrPauseRattrapageMs: 1000,
  ocrAttenteErreurMs: 2000,

  // Anciens dossiers « fourre-tout » de l'archive : leur contenu est reclassé d'après le PDF (reorganiserArchive)
  dossiersFourreTout: ["Facture", "Factures", "Invoicing", "Invoice", "Transfert Pierre", "Yahoo", "Wanadoo", "Gmail", "Mail", "Indy", "Bellomio", "Bello Mio",
    "Piccola Mia", "Piccolamia", "A-TRIER", "Divers", "Autres", "2026", "Receipt", "Cm", "Via", "Orange", "Agence"],

  // Liste de référence INITIALE des fournisseurs : sert à générer le Google Sheet « Fournisseurs iFratelli »
  // (genererListeFournisseurs) et aux tests. En production, c'est le Sheet qui fait foi.
  //   nom : nom propre affiché (dossier d'archive, nom de fichier)
  //   variantes : anciens noms de dossiers et noms lus sur les factures
  //   domaines : domaines des adresses d'envoi
  //   identifiants : SIRET, SIREN ou TVA intracommunautaire lus sur les factures
  //   etab : "Bello", "Piccola" ou "Les deux"
  fournisseursReference: [
    { nom: "Maël Distribution", variantes: ["Maeldistribution", "Mael Distribution", "Mael", "SAS MAEL"], domaines: ["maeldistribution.fr", "maeldistribution.com", "mael.fr"], identifiants: ["FR36828779454", "82877945400036"], etab: "Les deux" },
    { nom: "Carniato", variantes: ["Carniato Europe"], domaines: ["carniato.com"], identifiants: ["FR14340783828", "34078382800015"], etab: "Les deux" },
    { nom: "Cheville 35", variantes: ["Maison Hardy", "Maisonhardy", "Hardy", "Cheville"], domaines: ["vif.fr", "maison-hardy.fr"], identifiants: ["FR38829192319", "82919231900020"], etab: "Bello" },
    { nom: "TerreAzur", variantes: ["Terre Azur", "Pomona", "TA Bretagne"], domaines: ["groupe-pomona.fr", "terreazur.fr"], identifiants: ["FR56552044992", "55204499202861"], etab: "Les deux" },
    { nom: "Elis", variantes: ["Esker", "Elis Bretagne", "Les Lavandières"], domaines: ["elis.com", "elis.fr"], identifiants: ["FR65062201009", "06220100900388"], etab: "Les deux" },   // via Esker (plateforme) : reconnu par son identifiant
    { nom: "Hyg'Up", variantes: ["Hyg-up", "Hyg Up", "Hygup", "TLD PRO"], domaines: ["hygup.fr", "hyg-up.fr", "hyg-up.com"], identifiants: ["FR16911617124", "91161712400019"], etab: "Les deux" },
    { nom: "Leroy Merlin", variantes: ["Leroymerlin"], domaines: ["leroymerlin.fr"], identifiants: [], etab: "Les deux" },
    { nom: "Prophyl", variantes: [], domaines: ["prophyl.fr"], identifiants: ["FR48451251128"], etab: "Bello" },
    { nom: "Lequertier", variantes: ["Lequertiersa", "ELJ", "Lequertier SA"], domaines: ["lequertiersa.fr", "lequertier.fr"], identifiants: [], etab: "Bello" },
    { nom: "Armor Emballages", variantes: ["Armor-emballages"], domaines: ["armor-emballages.fr"], identifiants: [], etab: "Les deux" },
    { nom: "Emulsion", variantes: ["Emulsion Boulangerie"], domaines: ["emulsion.boulangerie@gmail.com"], identifiants: [], etab: "Bello" },
    { nom: "Metro", variantes: ["Metro-gsc", "Metro GSC", "METRO Cash & Carry"], domaines: ["metro.fr", "metro-gsc.fr"], identifiants: [], etab: "Les deux" },
    { nom: "Sysco", variantes: [], domaines: ["sysco.fr"], identifiants: [], etab: "Les deux" },
    { nom: "Masse", variantes: [], domaines: ["masse.fr"], identifiants: [], etab: "Les deux" },
    { nom: "Bar Spirits", variantes: ["Barspirits"], domaines: ["barspirits.fr"], identifiants: [], etab: "Les deux" },
    { nom: "Vinoflo", variantes: [], domaines: ["vinoflo.fr", "vinoflo.com"], identifiants: [], etab: "Les deux" },
    { nom: "Cozigou", variantes: ["SAS COZIGOU COTE D'EMERAUDE"], domaines: ["cozigou.fr", "cozigou.bzh"], identifiants: ["FR81950026212", "950026212"], etab: "Les deux" },
    { nom: "SDPF", variantes: ["Progourmands", "S.D.P.F."], domaines: ["sdpf.fr", "progourmands.fr", "sdpfcompta@hotmail.com"], identifiants: ["FR08433943305", "43394330500022"], etab: "Les deux" },   // écrit depuis hotmail : adresse complète
    { nom: "Elien", variantes: [], domaines: ["elien.fr"], identifiants: [], etab: "Bello" },
    { nom: "LMDW", variantes: ["La Maison du Whisky"], domaines: ["lmdw.fr", "lmdw.com"], identifiants: [], etab: "Les deux" },
    { nom: "Pennylane", variantes: [], domaines: ["headsup.pennylane.com", "pennylane.com"], identifiants: [], etab: "Les deux" },
    { nom: "Mailjet", variantes: ["Sinch"], domaines: ["mailjet.com", "sinch.com"], identifiants: [], etab: "Bello" },
    { nom: "GGM Gastro", variantes: ["Ggmgastro"], domaines: ["ggmgastro.com"], identifiants: [], etab: "Les deux" },
    { nom: "Alain Pedron Nettoyage", variantes: ["Apactionproprete", "AP Action Propreté"], domaines: ["apactionproprete.fr"], identifiants: [], etab: "Bello" },
    { nom: "Free Pro", variantes: ["Freepro"], domaines: ["freepro.fr"], identifiants: [], etab: "Les deux" },
    { nom: "Disgroup BVF", variantes: ["VF Entreprise", "Vf-entreprise"], domaines: ["vf-entreprise.fr"], identifiants: [], etab: "Les deux" },
    { nom: "Crédit Agricole", variantes: ["Credit Agricole", "CA Ille-et-Vilaine"], domaines: ["ca-illeetvilaine.fr"], identifiants: [], etab: "Les deux" },
    { nom: "Interaction Intérim", variantes: ["Interaction Interim", "Interaction-interim"], domaines: ["interaction-interim.com"], identifiants: [], etab: "Les deux" },
    { nom: "Combo", variantes: ["Combohr", "Combo HR"], domaines: ["combohr.com", "combo.fr"], identifiants: [], etab: "Les deux" },
    { nom: "Anthropic", variantes: [], domaines: ["anthropic.com", "mail.anthropic.com"], identifiants: [], etab: "Bello" },
    { nom: "Zenchef", variantes: [], domaines: ["zenchef.com"], identifiants: [], etab: "Les deux" },
    { nom: "Alma", variantes: ["Getalma"], domaines: ["getalma.eu"], identifiants: [], etab: "perso", actif: "non", remarque: "tout Alma est perso (Paul, 06/10/2026)" },
    { nom: "Alan", variantes: ["Alan Insurance"], domaines: ["alan.eu", "alan.com"], identifiants: [], etab: "Les deux" },
    { nom: "Daniel Marquet", variantes: ["EFC Marquet", "EFCMarquet", "Efc-marquet", "Danielmarquet"], domaines: ["efc-marquet.fr", "efcmarquet.fr"], identifiants: [], etab: "Bello" },
    { nom: "Beezign", variantes: [], domaines: ["beezign.com", "beezign.fr"], identifiants: [], etab: "Piccola" },
    { nom: "Jehanno", variantes: [], domaines: ["jehanno.fr"], identifiants: [], etab: "Bello" },
    { nom: "Cafés Celtik", variantes: ["Cafes-celtik", "Cafes Celtik"], domaines: ["cafes-celtik.fr", "cafes-celtik.com"], identifiants: [], etab: "Les deux" },
    { nom: "Engie", variantes: [], domaines: ["engie.fr", "engie.com"], identifiants: [], etab: "Les deux" },
    { nom: "Axenergie", variantes: [], domaines: ["axenergie.fr"], identifiants: [], etab: "Bello" },
    { nom: "Generali", variantes: ["Generali-Assurance", "Generali Assurance"], domaines: ["generali.fr", "generali.com"], identifiants: [], etab: "Les deux" },
    { nom: "Hiboutik", variantes: [], domaines: ["hiboutik.com"], identifiants: [], etab: "Piccola" },
    { nom: "Bureau Vallée", variantes: ["Bureau-vallee", "Bureau Vallee"], domaines: ["bureau-vallee.fr"], identifiants: [], etab: "Les deux" },
    { nom: "UP Coop", variantes: ["UP-COOP", "Up"], domaines: ["up.coop", "up-coop.fr"], identifiants: [], etab: "Bello" },
    { nom: "Thermifroid", variantes: [], domaines: ["thermifroid.fr"], identifiants: [], etab: "Les deux" },
    { nom: "Orange", variantes: [], domaines: ["orange.com"], identifiants: [], etab: "Les deux" },   // orange.fr seul = messagerie grand public, jamais
    { nom: "Apple", variantes: [], domaines: ["apple.com", "email.apple.com"], identifiants: [], etab: "Bello" },
    { nom: "PayByPhone", variantes: [], domaines: ["paybyphone.fr", "paybyphone.com"], identifiants: [], etab: "Bello" },
    { nom: "Maison Dreux", variantes: ["Maison-Dreux"], domaines: ["maison-dreux.fr", "maisondreux.fr"], identifiants: [], etab: "Bello" },
    { nom: "Ubefone", variantes: [], domaines: ["ubefone.com"], identifiants: [], etab: "Bello" },
    { nom: "Verisure", variantes: [], domaines: ["verisure.fr", "verisure.com"], identifiants: [], etab: "Les deux" },
    { nom: "Bimpli", variantes: [], domaines: ["bimpli.com", "bimpli.fr"], identifiants: [], etab: "Les deux" },
    { nom: "SC M2", variantes: ["SC-M2", "Sc-m2", "SCM2"], domaines: ["sc-m2.fr"], identifiants: [], etab: "Les deux" },
    { nom: "Mon Expert en Gestion", variantes: ["Mon-expert-en-gestion", "MEG"], domaines: [], identifiants: [], etab: "Les deux", actif: "non", remarque: "plateforme de facturation (Le Père Billard…)" },
    { nom: "Le Père Billard", variantes: ["Corsaire Marée", "Pere Billard", "SARL LE PERE BILLARD"], domaines: ["leperebillard.com"], identifiants: ["87790529900013", "FR39877905299"], etab: "Bello" },
    { nom: "BR Nuisibles", variantes: ["Bource Richard", "BR Nuisibles Bource Richard"], domaines: [], identifiants: ["94776172200018", "FR32947761722"], etab: "Bello" },
    { nom: "Self Stockage", variantes: ["Selfstockage", "Self Stockage SAS"], domaines: [], identifiants: ["FR53922735535", "922735535"], etab: "Bello" },   // écrit depuis une adresse wanadoo.fr : mettre l'adresse complète dans le Sheet
    { nom: "Distrimalo", variantes: [], domaines: ["distrimalo.fr"], identifiants: [], etab: "Piccola" },
    { nom: "Buffet Plus", variantes: ["Buffetplus"], domaines: ["buffetplus.fr"], identifiants: [], etab: "Piccola" },
    { nom: "Flamigni", variantes: [], domaines: ["flamigni.it", "flamigni.com"], identifiants: [], etab: "Piccola" },
    { nom: "La Via del Te", variantes: ["Laviadelte"], domaines: ["laviadelte.it", "laviadelte.com"], identifiants: [], etab: "Piccola" },
    { nom: "Labovida", variantes: [], domaines: ["labovida.fr"], identifiants: [], etab: "Piccola" },
    { nom: "Lucangeli", variantes: [], domaines: ["lucangeli.it"], identifiants: [], etab: "Piccola" },
    { nom: "Vinoegusto", variantes: ["Vino e Gusto"], domaines: ["vinoegusto.fr", "vinoegusto.it"], identifiants: [], etab: "Piccola" },
    { nom: "Mon Emballage", variantes: ["Mon-emballage", "Monemballage"], domaines: ["mon-emballage.com", "monemballage.com"], identifiants: [], etab: "Piccola" },
    { nom: "Papiers Service", variantes: ["Papiers-service"], domaines: ["papiers-service.fr"], identifiants: [], etab: "Piccola" },
    { nom: "Gastrotiger", variantes: [], domaines: ["gastrotiger.fr"], identifiants: [], etab: "Piccola" },
    { nom: "Deuba24", variantes: ["Deuba"], domaines: ["deuba24.fr", "deuba.de"], identifiants: [], etab: "Piccola" },
    { nom: "SUM Online", variantes: ["Sum", "Sumonline"], domaines: ["sum-online.fr", "sumonline.fr"], identifiants: [], etab: "Piccola" },
    { nom: "EDF", variantes: [], domaines: ["edf.fr", "edf.com"], identifiants: [], etab: "Piccola" },
    { nom: "Groupe GCA", variantes: ["GCA"], domaines: ["groupe-gca.fr"], identifiants: [], etab: "Piccola" },
    { nom: "Inforegistre", variantes: [], domaines: ["inforegistre.fr"], identifiants: [], etab: "Piccola" },
    { nom: "Restoflash", variantes: [], domaines: ["restoflash.fr"], identifiants: [], etab: "Piccola" },
    { nom: "PST35", variantes: ["PST 35"], domaines: ["pst35.fr"], identifiants: [], etab: "Piccola" },
    { nom: "RME", variantes: [], domaines: ["rme.fr"], identifiants: [], etab: "Piccola" },
    { nom: "Storycie", variantes: [], domaines: ["storycie.fr"], identifiants: [], etab: "Piccola" },
    { nom: "APR35", variantes: ["APR 35"], domaines: ["apr35.fr"], identifiants: [], etab: "Piccola" },
    { nom: "AME Hasle", variantes: ["AME-Hasle"], domaines: ["ame-hasle.fr"], identifiants: [], etab: "Piccola" },
    { nom: "Pack Prélèvements", variantes: ["Pack Prelevements"], domaines: [], identifiants: [], etab: "Piccola" }
  ],

  // Sous-domaines sans valeur pour proposer un nom à un fournisseur inconnu ("facture@mail.sumup.com" -> "sumup")
  sousDomainesGeneriques: ["mail", "email", "e-mail", "mailer", "mailing", "mg", "em", "m", "e", "send", "smtp", "bounce", "bounces",
    "news", "newsletter", "facture", "factures", "facturation", "invoice", "invoices", "invoicing", "billing", "receipt", "receipts",
    "paiement", "payment", "noreply", "no-reply", "notification", "notifications", "info", "contact", "compta", "comptabilite",
    "service", "services", "www", "cm", "via", "order", "orders", "shop", "store", "app", "apps", "account", "accounts", "customer",
    "client", "clients", "support", "team", "hello"]
};

var MOIS_FR_NOMS = ["Janvier", "Février", "Mars", "Avril", "Mai", "Juin", "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre"];

function obtenirNomMois(index) { return MOIS_FR_NOMS[index]; }

/** "10 - Octobre 2026" à partir d'une Date (ancien rangement par mois, encore lu par la réorganisation) */
function nomDossierMois(date) {
  return ("0" + (date.getMonth() + 1)).slice(-2) + " - " + obtenirNomMois(date.getMonth()) + " " + date.getFullYear();
}

// ---------------------------------------------------------------- src/10_extraction.js

// ============================================================================
// Extraction : fonctions PURES (texte en entrée, résultat en sortie).
// Aucun appel Gmail/Drive ici : ce fichier est testé en local avec Node
// (tests/extraction.test.js) sur les textes de tests/fixtures.
// ============================================================================

var MOIS_FR = { janv: 1, jan: 1, fevr: 2, fev: 2, feb: 2, mars: 3, mar: 3, avr: 4, apr: 4, mai: 5, may: 5, juin: 6, jun: 6,
                juil: 7, jul: 7, aout: 8, aug: 8, sept: 9, sep: 9, oct: 10, nov: 11, dec: 12 };

function sansAccents(s) { return String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, ""); }

/** Texte normalisé pour les recherches : sans accents, minuscules, espaces insécables remplacés */
function normaliser(texte) { return sansAccents(String(texte || "").replace(/ /g, " ")).toLowerCase(); }

// ---------------------------------------------------------------- Montant

/**
 * Texte prêt pour la lecture des montants : espaces insécables et fines (U+00A0, U+202F, U+2009, U+2007) ramenées à
 * l'espace, et un O lu par l'OCR à la place d'un zéro entre deux chiffres (« 1 O72,56 » -> « 1 072,56 »).
 */
function normaliserMontants(s) {
  return String(s || "").replace(/[    ]/g, " ").replace(/(?<=\d ?)[oO](?=\d)/g, "0").replace(/(?<=\d)[oO](?=[,.]\d{2}\b)/g, "0");
}

/**
 * Tous les montants « 1 234,56 » / « 12.30 » / « -4,92 » / « 148,12- » d'un texte : [{ c: centimes signés, pos, colle, decolle }].
 * Un signe moins n'est retenu que collé au nombre (« -4,92 », « 148,12- ») ou, après le nombre, suivi d'un « € » ou d'une fin de ligne :
 * « 128,27 - Echéance » est un tiret de mise en page.
 * Lecture collée : « 2 105,40 » peut être le montant 2 105,40 ou une colonne isolée (« 2 ») suivie de 105,40 (OCR). Les deux lectures
 * sont produites : la collée porte `colle`, la non collée `decolle` ; trouverMontantTTC garde celle qui forme un triplet cohérent.
 */
function listerMontants(s) {
  var re = /(-)?(?<![\d.,])(?!0\d)(\d{1,3}(?:[ .]\d{3})+|\d+)[,.](\d{2})(?![\d%])(-(?! ?\d)| ?-(?=\s*(?:€|eur\b|\n|$)))?/gim, a, out = [];
  while ((a = re.exec(s)) !== null) {
    var c = parseInt(a[2].replace(/[ .]/g, ""), 10) * 100 + parseInt(a[3], 10);
    if (a[1] || a[4]) c = -c;
    if (c === 0 || Math.abs(c) >= CONFIG.montantMax) continue;   // « 0,00 » n'est jamais un total ; au delà : capital, SIREN
    var parEspace = a[2].indexOf(" ") !== -1;
    out.push({ c: c, pos: a.index, colle: parEspace });
    if (parEspace) {
      // lecture non collée : le dernier groupe de trois chiffres (« 5 121,58 » -> 121,58)
      var dernier = a[2].slice(a[2].lastIndexOf(" ") + 1), c2 = parseInt(dernier, 10) * 100 + parseInt(a[3], 10);
      if (a[1] || a[4]) c2 = -c2;
      if (c2 !== 0) out.push({ c: c2, pos: a.index + a[0].length - a[3].length - 1 - dernier.length, decolle: true });
    }
  }
  return out;
}

/** Vrai si c = a + b avec b qui ressemble à une TVA de a (2 % à 25 %), signes cohérents */
function tripletCoherent(a, b, c) {
  if (a + b !== c || a === 0) return false;
  var r = b / a;
  return r >= 0.02 && r <= 0.25;
}

var PROXIMITE_TOTAUX = 400;   // HT, TVA et TTC sont écrits dans le même bloc de totaux (en caractères)

/**
 * Total TTC en euros ("861.81", "-4.92") ou null.
 * 1) le plus grand montant (en valeur absolue, avoirs compris) qui vaut HT + TVA, les deux autres
 *    montants étant écrits à moins de 400 caractères (le bloc des totaux) ;
 * 2) sinon le plus grand montant dans les 150 caractères qui suivent un mot clé de total
 *    (net à payer, total TTC, total global…).
 * Les taux de TVA (5,50 / 20,00…) ne sont jamais des totaux ; au delà de 100 000 € non plus
 * (capital social, SIREN).
 */
function trouverMontantTTC(texte) {
  if (!texte) return null;
  var t = normaliserMontants(texte);
  var pasUnTaux = function(m) { return CONFIG.tauxTva.indexOf(Math.abs(m.c)) === -1; };
  var estSommeDans = function(liste, m) {
    for (var x = 0; x < liste.length; x++) {
      if (Math.abs(liste[x].pos - m.pos) > PROXIMITE_TOTAUX) continue;
      for (var y = 0; y < liste.length; y++) {
        if (x === y || Math.abs(liste[y].pos - m.pos) > PROXIMITE_TOTAUX) continue;
        if (tripletCoherent(liste[x].c, liste[y].c, m.c)) return true;
      }
    }
    return false;
  };
  // Lectures collées (« 2 105,40 ») : acceptées seulement si aucun triplet HT + TVA = TTC n'existe sans elles
  var brut = listerMontants(t).filter(pasUnTaux);
  var sansCollees = brut.filter(function(m) { return !m.colle; });
  var tripletSansCollees = sansCollees.some(function(m) { return estSommeDans(sansCollees, m); });
  var tous = tripletSansCollees ? sansCollees : brut.filter(function(m) { return !m.decolle; });
  // Soldes de compte (« Solde antérieur 90,00 Nouveau solde 180,00 ») : jamais un total de facture
  var reS = new RegExp(CONFIG.motifsSolde.source, "gi"), ms, soldes = [];
  while ((ms = reS.exec(t)) !== null) soldes.push([ms.index, ms.index + ms[0].length + 40]);
  tous = tous.filter(function(m) { return !soldes.some(function(f) { return m.pos >= f[0] && m.pos <= f[1]; }); });
  var estSomme = function(m) { return estSommeDans(tous, m); };
  var dansFenetre = function(debut, longueur) { return tous.filter(function(m) { return m.pos >= debut && m.pos < debut + longueur; }); };
  // Fréquence de chaque montant dans le texte : le vrai total est répété (total TTC, net à payer, échéancier),
  // une consigne ajoutée (TTC + 30 €) ne l'est pas
  var freq = {};
  tous.forEach(function(m) { freq[m.c] = (freq[m.c] || 0) + 1; });
  var meilleur = function(liste) {
    return liste.reduce(function(p, m) {
      if (!p) return m;
      var fm = freq[m.c] || 0, fp = freq[p.c] || 0;
      if (fm !== fp) return fm > fp ? m : p;
      return Math.abs(m.c) > Math.abs(p.c) ? m : p;
    }, null);
  };
  var cles = [/net\s*[àa]\s*payer/gi, /total\s*t\.?\s*t\.?\s*c\.?/gi, /montant\s*t\.?\s*t\.?\s*c\.?/gi,
              /total\s*[àa]\s*payer/gi, /montant\s*d[ûu]/gi, /total\s*due|amount\s*due/gi, /grand\s*total/gi, /total\s*[àa]\s*r[ée]gler/gi,
              /montant\s*(?:[àa]|a)\s*payer/gi, /montant\s*de\s*la\s*facture/gi, /montant\s*total/gi, /total\s*\(eur\)/gi, /total\s*global/gi,
              /ttc\s*[àa]\s*payer/gi, /total\s*(?:ttc\s*)?en\s*eur/gi, /[àa]\s*payer\s*:/gi];
  // Consignes (fûts, emballages, cautions) : un candidat qui vaut un autre candidat + une consigne est écarté
  var consignes = [];
  var reC = new RegExp("(?:" + CONFIG.motifsConsigne.source + ")[^\\d\\-]{0,40}(\\d{1,3}(?:[ .]\\d{3})*[,.]\\d{2})", "gi"), mc;
  while ((mc = reC.exec(t)) !== null) { var cc = Math.round(parseFloat(mc[1].replace(/[ ]/g, "").replace(/\.(?=\d{3})/g, "").replace(",", ".")) * 100); if (cc > 0 && consignes.indexOf(cc) === -1) consignes.push(cc); }
  var sansConsigne = function(liste) {
    if (!consignes.length) return liste;
    return liste.filter(function(m) {
      return !consignes.some(function(k) { return tous.some(function(x) { return x.c === m.c - k; }); });
    });
  };
  var cand = [];
  for (var i = 0; i < cles.length; i++) {
    var re = cles[i], m;
    re.lastIndex = 0;
    while ((m = re.exec(t)) !== null) cand = cand.concat(dansFenetre(m.index + m[0].length, 150));
  }
  // 0) « net à payer » : c'est le montant que Pennylane retient. Il peut différer du TTC quand des consignes et des
  //    déconsignes s'ajoutent (Cozigou : TTC 729,25, consigne +30, déconsigne -64,20, net à payer 695,05).
  //    Dans sa fenêtre : d'abord un montant cohérent HT + TVA, sinon un montant répété ailleurs sur le document.
  var clesNet = [/(?:total\s*)?net\s*[àa]\s*payer/gi, /[àa]\s*payer\s*:/gi];
  var candNet = [];
  for (var n0 = 0; n0 < clesNet.length; n0++) {
    var reN = clesNet[n0], mN;
    reN.lastIndex = 0;
    while ((mN = reN.exec(t)) !== null) candNet = candNet.concat(dansFenetre(mN.index + mN[0].length, 150));
  }
  candNet = sansConsigne(candNet.filter(function(m) { return Math.abs(m.c) <= CONFIG.montantMaxSansTriplet; }));
  var netCoherents = candNet.filter(estSomme);
  if (netCoherents.length) return (meilleur(netCoherents).c / 100).toFixed(2);
  var netRepetes = candNet.filter(function(m) { return (freq[m.c] || 0) >= 2; });
  if (netRepetes.length) return (meilleur(netRepetes).c / 100).toFixed(2);
  // 1) après un mot clé ET cohérent HT + TVA = TTC (le plus répété, puis le plus grand), hors TTC + consigne
  var coherentsCles = sansConsigne(cand.filter(estSomme));
  if (coherentsCles.length) return (meilleur(coherentsCles).c / 100).toFixed(2);
  // 2) n'importe où dans le bloc des totaux : triplet HT + TVA = TTC, le plus grand (un total HT peut aussi être une somme de bases)
  var coherents = sansConsigne(tous.filter(estSomme));
  if (coherents.length) return (coherents.reduce(function(p, m) { return Math.abs(m.c) > Math.abs(p.c) ? m : p; }).c / 100).toFixed(2);
  // 3) plus grand montant après un mot clé, mais jamais au delà de 10 000 € sans triplet (capital, code, SIREN)
  var plafonnes = sansConsigne(cand.filter(function(m) { return Math.abs(m.c) <= CONFIG.montantMaxSansTriplet; }));
  if (plafonnes.length) return (meilleur(plafonnes).c / 100).toFixed(2);
  return null;
}

// ---------------------------------------------------------------- Numéro

var MOTIF_NUM = "(?=[A-Z0-9\\-\\/_.]*\\d)([A-Z0-9][A-Z0-9\\-\\/_.]{2,})";

/** Numéro nettoyé : séparateurs unifiés, et un mot collé par l'OCR à la fin d'un numéro chiffré retiré (« 21741SARL » -> « 21741 ») */
function nettoyerNumero(n) { return n.replace(/[\/\\]/g, "-").replace(/[.\-_]+$/, "").replace(/^(\d{4,})[A-Z]{3,}$/, "$1"); }

/** Vrai si le numéro trouvé à la position `pos` est un numéro de client (« client », « code client », « destinataire code »…) */
function numeroDeClient(t, pos) {
  var avant = normaliser(t.substr(Math.max(0, pos - 40), Math.min(40, pos)));
  return /(?:^|[^a-z])(?:n\s*[°o]\s*)?(?:client|code\s*client|destinataire\s*code|compte\s*client|votre\s*code|ref\.?\s*client|facture\s*a|facturé\s*a|facture\s*n\s*[°o]\s*client)\s*(?:n\s*[°o]\.?|:|numero)?\s*$/.test(avant)
      || /client\s*(?:facture|facturé)?\s*(?:n\s*[°o]\.?|:)?\s*$/.test(avant);
}

/**
 * Vrai si le candidat est un identifiant fiscal et non un numéro de facture : TVA intracommunautaire (FR + 11 chiffres,
 * « FR53922735535 » chez Self Stockage), ou SIRET (14 chiffres) / SIREN (9 chiffres) présent dans les identifiants du texte.
 */
function estIdentifiantFiscal(candidat, texte) {
  var k = cleIdentifiant(candidat);
  if (/^FR\d{11}$/.test(k)) return true;
  if (!/^\d{9}$|^\d{14}$/.test(k)) return false;
  var ids = listerIdentifiants(texte);
  if (ids.indexOf(k) !== -1) return true;
  // SIRET dont le SIREN est connu, ou SIREN d'un SIRET connu
  return ids.some(function(i) { return /^\d{14}$/.test(i) && i.slice(0, 9) === k || k.length === 14 && i === k.slice(0, 9); });
}

/** Première occurrence d'un motif dont le numéro n'est pas un numéro de client */
function chercherNumero(t, motif) {
  var re = new RegExp(motif.source, motif.flags.indexOf("g") === -1 ? motif.flags + "g" : motif.flags), m;
  while ((m = re.exec(t)) !== null) {
    var pos = m.index + m[0].lastIndexOf(m[1]);
    if (/^\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{2,4}$/.test(m[1])) continue;   // « Date de facture : 30/09/2026 »
    if (estIdentifiantFiscal(m[1], t)) continue;                             // « TVA FR53922735535 », SIRET, SIREN
    if (!numeroDeClient(t, pos)) return m[1];
  }
  return null;
}

function trouverNumeroFacture(texte) {
  if (!texte) return null;
  var t = texte.replace(/ /g, " ");
  var motifs = [
    new RegExp("(?:facture|invoice|avoir)\\s*(?:n\\s*[°o]\\.?|num[ée]ro|number|no\\.?|#)\\s*:?\\s*#?\\s*[—–-]?\\s*" + MOTIF_NUM, "i"),
    new RegExp("(?:n\\s*[°o]\\.?|num[ée]ro)\\s*(?:de\\s*)?(?:facture|avoir)\\s*:?\\s*" + MOTIF_NUM, "i"),
    new RegExp("num[ée]ro\\s*:?\\s*" + MOTIF_NUM, "i"),
    new RegExp("n\\s*[°o]\\s*pi[èe]ce[\\s\\S]{0,80}?\\b(\\d{6,})\\b", "i"),
    new RegExp("\\b(?:facture|avoir)\\s*:?\\s*(?=[A-Z]{0,6}(?:[-_\\/][A-Z]{0,6})?[-_\\/]?\\d)" + MOTIF_NUM, "i")
  ];
  for (var i = 0; i < motifs.length; i++) {
    var n = chercherNumero(t, motifs[i]);
    if (n) return nettoyerNumero(n);
  }
  // Repli : en-tête « N° facture » suivi d'un tableau (Elis) -> le jeton le plus riche en chiffres des 160 caractères suivants
  var h = t.match(/n\s*[°o]\.?\s*(?:de\s*)?facture\b/i);
  if (h) {
    var fen = t.substr(h.index + h[0].length, 160), re = /[A-Z0-9][A-Z0-9\-_.]{3,}/gi, jm, meilleur = null, score = 0;
    while ((jm = re.exec(fen)) !== null) {
      var jeton = jm[0], chiffres = (jeton.match(/\d/g) || []).length;
      if (/^\d{1,2}[.\/-]\d{1,2}[.\/-]\d{2,4}/.test(jeton)) continue;           // une date
      if (numeroDeClient(fen, jm.index)) continue;
      if (estIdentifiantFiscal(jeton, t)) continue;
      if (chiffres >= 5 && chiffres > score) { score = chiffres; meilleur = jeton; }
    }
    if (meilleur) return nettoyerNumero(meilleur);
  }
  return null;
}

/** Numéro d'un relevé : la pièce ou la LCR (« Pièce 14054490 », « L.C.R. 14054490 »), pas le numéro de client */
function trouverNumeroReleve(texte) {
  if (!texte) return null;
  var t = texte.replace(/ /g, " ");
  var m = t.match(/\bl\.?\s?c\.?\s?r\.?\s*(?:n\s*[°o]\.?)?\s*(\d{6,})/i) || t.match(/pi[èe]ce\s*(?:n\s*[°o]\.?)?\s*:?\s*(\d{6,})/i) || t.match(/relev[ée][^\d]{0,40}(\d{6,})/i);
  return m ? m[1] : null;
}

// ---------------------------------------------------------------- Date

function lireDate(s) {
  // « 30/09/202631/10/2026 » (deux dates collées par l'OCR) -> on sépare
  s = s.replace(/(\d{4})(\d{2}[\/.\-]\d{2}[\/.\-]\d{4})/g, "$1 $2");
  var a = s.match(/(\d{1,2})[\/.\-](\d{1,2})[\/.\-](\d{4}|\d{2})(?!\d)/);
  var b = s.match(/(\d{1,2})\s+([a-z]{3,9})\.?\s+(\d{4})/i);
  var c = s.match(/(\d{4})-(\d{2})-(\d{2})/);
  var cand = [];
  if (a) cand.push({ i: a.index, j: +a[1], m: +a[2], y: a[3].length === 2 ? 2000 + +a[3] : +a[3] });
  if (b) { var k = b[2].toLowerCase(), mm = MOIS_FR[k] || MOIS_FR[k.slice(0, 4)] || MOIS_FR[k.slice(0, 3)];
           if (mm) cand.push({ i: b.index, j: +b[1], m: mm, y: +b[3] }); }
  if (c) cand.push({ i: c.index, j: +c[3], m: +c[2], y: +c[1] });
  cand.sort(function(x, y) { return x.i - y.i; });
  for (var n = 0; n < cand.length; n++) {
    var d = cand[n];
    if (d.m >= 1 && d.m <= 12 && d.j >= 1 && d.j <= 31 && d.y >= 2015 && d.y <= 2100)
      return d.y + "-" + ("0" + d.m).slice(-2) + "-" + ("0" + d.j).slice(-2);
  }
  return null;
}

/**
 * Date de la facture (AAAA-MM-JJ) lue après un mot clé, ou null (le mail donne alors la date de secours).
 * Trois niveaux de mots clés, du plus sûr au plus vague ; les dates qui suivent « échéance », « prélèvement »,
 * « à payer avant », « limite » sont ignorées, ainsi que toute date plus de 3 jours après le mail (`dateMail`).
 */
function trouverDateFacture(texte, dateMail) {
  if (!texte) return null;
  var t = sansAccents(texte.replace(/ /g, " "));
  var limite = dateMail ? ajouterJours(dateMail, CONFIG.dateFutureJours) : null;
  var niveaux = [
    /facture\s*n?\s*[°o]?\.?\s*[A-Z0-9\-\/]*\s+du\b|relev[ée]\s*(?:mensuel|client|de\s*compte)?\s*(?:n\s*[°o]\.?\s*\S+)?\s*du\b|date\s*(?:de\s*(?:la\s*)?)?(?:facture|facturation|d['’]?\s*emission|emission)|invoice\s*date|issue\s*date|[ée]mise?\s+le\b|[ée]tablie?\s+le\b|[ée]dit[ée]e?\s+le\b/gi,
    /en\s*date\s*du|date\s*:|date\s+ech[ée]ance|date\s+client\s+page|date\s+contrem|,\s*le\s+(?=\d)|\bfait\s+a\s+[a-z\- ]{2,30}\s+le\b|(?:^|\n)[a-z][a-z\- ]{1,30}\s+le,?\s+(?=\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{2,4})|\b[a-z]{2,}\s+le,\s+(?=\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{2,4})/gi,
    /\bdate\b/gi
  ];
  var exclu = /ech[ée]ance|pr[ée]l[èe]vement|pr[ée]lev[ée]|payer\s+avant|limite|due\s*date|validit[ée]|livraison|expedition\s*prevue|transporteur|exp[ée]di[ée]|remis\s+le|envoy[ée]/i;
  for (var n = 0; n < niveaux.length; n++) {
    var re = niveaux[n], m;
    while ((m = re.exec(t)) !== null) {
      var avant = t.substr(Math.max(0, m.index - 30), Math.min(30, m.index));
      if (n > 0 && exclu.test(avant + " " + m[0])) continue;
      var fen = t.substr(m.index + m[0].length, n === 2 ? 120 : 90);
      var d = lireDatePlausible(fen, limite);
      if (d) return d;
    }
    if (n === 1) {
      // Tickets de caisse : « 02/10/2026 18:12 »
      var tk = t.match(/(\d{2}\/\d{2}\/\d{4})\s+\d{2}:\d{2}/);
      if (tk) { var dt = lireDatePlausible(tk[1], limite); if (dt) return dt; }
    }
  }
  return null;
}

/** Première date de la fenêtre qui n'est pas dans le futur (au delà de `limite`, AAAA-MM-JJ) */
function lireDatePlausible(fen, limite) {
  var reste = fen;
  for (var k = 0; k < 4; k++) {
    var d = lireDate(reste);
    if (!d) return null;
    if (!limite || d <= limite) return d;
    var i = reste.search(/\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{2,4}|\d{1,2}\s+[a-z]{3,9}\.?\s+\d{4}|\d{4}-\d{2}-\d{2}/i);
    reste = i === -1 ? "" : reste.slice(i + 6);
  }
  return null;
}

/** AAAA-MM-JJ + n jours */
function ajouterJours(iso, n) {
  var p = String(iso).split("-"), d = new Date(Date.UTC(+p[0], +p[1] - 1, +p[2] + n));
  return d.toISOString().slice(0, 10);
}

/** Nombre de jours entre deux dates AAAA-MM-JJ (b - a) */
function joursEntre(a, b) {
  var pa = String(a).split("-"), pb = String(b).split("-");
  return Math.round((Date.UTC(+pb[0], +pb[1] - 1, +pb[2]) - Date.UTC(+pa[0], +pa[1] - 1, +pa[2])) / 86400000);
}

// ---------------------------------------------------------------- Établissement

/**
 * Établissement destinataire lu sur le document : { etab: "Bello Mio" | "Piccola Mia" | null, contradictoire, source }.
 *   1) bloc d'adresse de facturation (« Facturé à », « Client : », « Destinataire »…, 300 caractères) : un seul établissement cité -> retenu ;
 *   2) numéro de TVA ou SIREN (preuve forte) ;
 *   3) mots (SASHA, place du Poncel / FRATELLI, rue Ville Pépin…) ; les deux établissements cités -> majorité nette (au moins deux
 *      marqueurs contre un), sinon `contradictoire` : la pièce va dans À vérifier, sans appliquer l'établissement par défaut de la liste.
 * Les phrases de CONFIG.marqueurs.ignorer (« SASHA I FRATELLI AND CO », nom complet de la SARL SASHA) sont retirées avant la recherche.
 */
function analyserEtablissement(texte) {
  var r = { etab: null, contradictoire: false, source: null };
  if (!texte) return r;
  var t = normaliser(texte);
  (CONFIG.marqueurs.ignorer || []).forEach(function(p) { t = t.split(p).join(" "); });
  var compact = t.replace(/[\s.]/g, "");
  var marqueursDans = function(s) {
    var out = {};
    CONFIG.etablissements.forEach(function(etab) {
      var mq = CONFIG.marqueurs[etab], n = 0;
      for (var i = 0; i < mq.mots.length; i++) if (s.indexOf(mq.mots[i]) !== -1) n++;
      if (n) out[etab] = n;
    });
    return out;
  };
  // 1) bloc d'adresse de facturation
  var reA = new RegExp(CONFIG.motifsAdresseFacturation.source, "gi"), ma, dansAdresse = {};
  while ((ma = reA.exec(t)) !== null) {
    var bloc = marqueursDans(t.substr(ma.index + ma[0].length, 300));
    for (var k in bloc) dansAdresse[k] = (dansAdresse[k] || 0) + bloc[k];
  }
  var etabsAdresse = Object.keys(dansAdresse);
  if (etabsAdresse.length === 1) { r.etab = etabsAdresse[0]; r.source = "adresse"; return r; }
  // 2) identifiants
  var fort = CONFIG.etablissements.filter(function(etab) { var mq = CONFIG.marqueurs[etab]; return compact.indexOf(mq.tva.toLowerCase()) !== -1 || compact.indexOf(mq.siren) !== -1; });
  if (fort.length === 1) { r.etab = fort[0]; r.source = "identifiant"; return r; }
  if (fort.length > 1) { r.contradictoire = true; return r; }
  // 3) mots
  var faible = marqueursDans(t), etabs = Object.keys(faible);
  if (etabs.length === 1) { r.etab = etabs[0]; r.source = "mots"; return r; }
  if (etabs.length > 1) {
    var tri = etabs.slice().sort(function(a, b) { return faible[b] - faible[a]; });
    if (faible[tri[0]] >= 2 && faible[tri[1]] === 1) { r.etab = tri[0]; r.source = "mots (majorité)"; return r; }
    r.contradictoire = true;
  }
  return r;
}

/** Établissement seul (compatibilité) : "Bello Mio", "Piccola Mia" ou null (inconnu ou contradictoire) */
function detecterEtablissement(texte) { return analyserEtablissement(texte).etab; }

/** Établissement désigné par l'adresse de réception du mail (facture@piccolamia.fr -> Piccola Mia), ou null */
function etablissementParReception(recuSur) {
  var a = String(recuSur || "").toLowerCase();
  if (!a || CONFIG.adressesFacture.indexOf(a) === -1) return null;
  if (/bellomio/.test(a)) return "Bello Mio";
  if (/piccolamia/.test(a)) return "Piccola Mia";
  return null;
}

// ---------------------------------------------------------------- Type de document

/**
 * Type : facture, avoir, ticket, releve, mandat, devis, bon_commande, attestation, autre.
 * `montant` (chaîne "-4.92") permet de reconnaître un avoir sans le mot « avoir » (Maël).
 */
/** Nombre de lignes « numéro de facture, date, montant » (tableau d'un relevé) */
function compterLignesFactures(texte) {
  var t = String(texte || "").replace(/ /g, " ");
  var re = /\b\d{6,}\b[^\n]{0,30}?\b\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{2,4}\b[^\n]{0,40}?\d+[,.]\d{2}/g, n = 0;
  while (re.exec(t) !== null) n++;
  return n;
}

function detecterTypeDocument(texte, montant) {
  if (!texte) return "autre";
  var t = normaliser(texte);
  var signauxFacture = /facture\s*n|n\s*[°o]\.?\s*(?:de\s*)?facture|n\s*[°o]\s*piece|total\s*t\.?\s*t\.?\s*c|net\s*a\s*payer|total\s*a\s*payer|invoice\s*(?:n|number|#)/.test(t);
  if (/releve\s*(?:client|de\s*compte|de\s*lcr|lcr|mensuel|de\s*factures?|de\s*situation)|recapitulatif\s*(?:de\s*|des\s*)?factures?|etat\s*recapitulatif|grand\s*livre|\bl\.?c\.?r\.?\s*\d{6,}/.test(t)) return "releve";
  // Un document qui aligne plusieurs numéros de facture avec leurs dates et montants, et un total, est un relevé
  if (compterLignesFactures(texte) >= CONFIG.releveLignesMin && /\btotal\b/.test(t)) return "releve";
  if (/mandat\s*(?:de\s*prelevement\s*)?sepa|autorisation\s*de\s*prelevement|reference\s*unique\s*d[eu]\s*mandat|\brum\s*:/.test(t)) return "mandat";
  var numeroFacture = /facture\s*n\s*[°o]|n\s*[°o]\.?\s*(?:de\s*)?facture|invoice\s*(?:n|number|#)/.test(t);
  if (/attestation\s+(?:de|d['’])\s*(?:depot|vigilance|regularite|conformite|dsn|assurance|paiement|versement)|attestation\s+employeur|attestation\s+(?:destinee|pour)\s+(?:a\s+)?(?:france\s*travail|pole\s*emploi)|declaration\s*sociale\s*nominative|\bdsn\b/.test(t) && !signauxFacture) return "attestation";
  // Un devis ou un bon de commande affiche un total TTC : seul un vrai numéro de facture l'emporte
  if (/\bdevis\s*(?:n\s*[°o]|num|:)|ce\s*devis|validite\s*(?:du\s*)?devis|bon\s*pour\s*accord|pro\s*-?\s*forma/.test(t) && !numeroFacture) return "devis";
  // « Bon de commande », « BC n° », « purchase order » dans le titre : bon de commande, même si « facture » apparaît plus loin
  var titreNumero = /facture\s*n\s*[°o]|n\s*[°o]\.?\s*(?:de\s*)?facture/.test(t.slice(0, 800));
  if (/bon\s*de\s*commande|\bbc\s*n\s*[°o]|purchase\s*order/.test(t.slice(0, 800)) && !titreNumero) return "bon_commande";
  // Bon de livraison (« Bon de livraison », « BL n° », « BDL00000439 ») : la facture mensuelle le reprend, journal seul.
  // (« facturé » perd son accent dans `normaliser` : cette règle passe AVANT celle des factures)
  if (/bon\s*de\s*livraison|\bbl\s*n\s*[°o]|\bbdl\s*\d|bon\s*de\s*r[ée]ception|delivery\s*note/.test(t.slice(0, 800)) && !titreNumero) return "bon_livraison";
  if (/\bdevis\b/.test(t) && !signauxFacture) return "devis";
  if (/bon\s*de\s*commande|confirmation\s*de\s*commande|purchase\s*order|accuse\s*de\s*reception\s*de\s*commande/.test(t) && !signauxFacture) return "bon_commande";
  // Épreuves d'imprimeur (Diazo : PDF de contrôle, bon à tirer) et contrats signés électroniquement
  if (/pdf\s*de\s*controle|bon\s*a\s*tirer|\bbat\b|epreuve\s*(?:de\s*)?(?:controle|validation)|validation\s*avant\s*impression/.test(t) && !signauxFacture) return "epreuve";
  if (/docusign|signature\s*electronique|enveloppe\s*(?:completee|signee)|toutes\s*les\s*parties\s*ont\s*(?:complete|signe)/.test(t) && !signauxFacture) return "contrat";
  // Avoir : montant négatif, ou « avoir » dans le TITRE du document (600 premiers caractères), jamais « facture/avoir »
  // (en-tête générique Cozigou) ni « avoir de prix » dans une légende (Cheville 35)
  var titre = t.slice(0, 600).replace(/facture\s*(?:\/|ou|-)\s*avoir/g, "").replace(/avoir\s*de\s*prix/g, "");
  if (montant && parseFloat(montant) < 0 && (signauxFacture || /\bavoir\b|\bfacture\b/.test(t))) return "avoir";
  if (/(?:^|\n|\s)(?:facture\s*d['’]\s*)?avoir\s*(?:n\s*[°o]|num[ée]ro|:|\n)|credit\s*note|note\s*de\s*credit/.test(titre)) return "avoir";
  if (/ticket\s*(?:client|de\s*caisse)|carte\s*bancaire\s*sans\s*contact|a\s*conserver\b/.test(t) && !signauxFacture) return "ticket";
  if (signauxFacture || /\bfacture\b|\binvoice\b|\brecu\b|\breceipt\b/.test(t)) return "facture";
  if (/\b(?:tarifs?|promotions?|promos?|catalogue|newsletter|mercuriale|offre\s*speciale|offres?\s*(?:du\s*moment|de\s*la\s*semaine))\b/.test(t)) return "catalogue";
  return "autre";
}

/** Type imposé par le domaine de l'expéditeur (DocuSign -> contrat, notifications Pennylane…), ou null */
function typeParExpediteur(from) {
  var cands = domainesCandidats(domaineDe(from));
  for (var i = 0; i < cands.length; i++) if (CONFIG.expediteursJournalSeul[cands[i]]) return CONFIG.expediteursJournalSeul[cands[i]];
  return null;
}

/** Vrai si l'expéditeur écrit depuis une messagerie de particulier (gmail, hotmail, icloud, wanadoo…) */
function estParticulier(from) {
  var d = domaineDe(from);
  return !!d && CONFIG.domainesParticuliers.indexOf(d) !== -1;
}

/** Catalogue, tarif, promotion d'après l'objet du mail ou le nom de la pièce (pas d'après le texte) */
function estCatalogueParObjet(subject, nomPiece) {
  var s = sansAccents(String(subject || "") + " " + String(nomPiece || ""));
  if (/\b(facture|invoice|avoir|releve|recu|receipt)\b/i.test(s)) return false;
  return CONFIG.motifsCatalogue.test(s);
}

// ---------------------------------------------------------------- Fournisseur

/**
 * Fournisseur d'après la liste de référence (15_fournisseurs.js) : { nom, source, entree } ou, inconnu,
 * { nom: null, source: "inconnu", propose } où `propose` est le nom tiré du domaine (pour la ligne « à compléter »).
 * Le nom n'est JAMAIS inventé à partir du domaine.
 */
function extraireFournisseur(idx, from, subject, texte) {
  var r = resoudreFournisseur(idx, { from: from, subject: subject, texte: texte });
  if (r && r.entree) return { nom: r.entree.nom, source: r.source, entree: r.entree, perso: !!r.perso, ignorer: !!r.ignorer };
  // plateforme de facturation sans fournisseur lisible : pas de nom proposé (le domaine n'est pas le fournisseur)
  if (r && r.source === "plateforme") return { nom: null, source: "plateforme", propose: null };
  return { nom: null, source: "inconnu", propose: nomProposeDepuisDomaine(from) };
}

// ---------------------------------------------------------------- Nom de fichier

/**
 * Format historique, à conserver (l'anti-doublon et les rangements passés en dépendent) :
 * "AAAA-MM-JJ — Fournisseur — Facture n° XXX — 123.45 EUR.pdf" ; relevés : "… — Relevé n° XXX — 123.45 EUR.pdf".
 * Les avoirs et tickets gardent le mot « Facture » (montant négatif pour un avoir).
 */
function construireNom(a, extension) {
  var date = a.date || a.dateSecours;
  var libelle = a.type === "releve" ? "Relevé" : a.type === "mandat" ? "Mandat" : a.type === "devis" ? "Devis" : a.type === "attestation" ? "Attestation" : "Facture";
  var morceaux = [date, a.fournisseur || "Fournisseur inconnu", a.numero ? libelle + " n° " + a.numero : libelle];
  if (a.montant && a.type !== "mandat" && a.type !== "attestation") morceaux.push(a.montant + " EUR");
  return morceaux.join(" — ") + extension;
}

// ---------------------------------------------------------------- Factures internes (v4.6.4)

/**
 * Facture interne entre les deux sociétés (émise avec le module de facturation Pennylane, titre « Invoicing ») :
 * les SIREN de SASHA et de FRATELLI sont tous deux sur le document, et les blocs « Émetteur ou Émettrice » / « Client ou Cliente »
 * disent qui facture qui. Pennylane les enregistre déjà des deux côtés : jamais dans Envoi Pennylane (doublon assuré).
 * Retourne { emetteur, client } (noms d'établissement) ou null. Au moindre doute (sens illisible) : null, la pièce suit le
 * circuit normal (À vérifier).
 */
function detecterFactureInterne(texte) {
  if (!texte) return null;
  var t = normaliser(texte);
  var compact = t.replace(/[^0-9a-z]/g, "");
  var presents = CONFIG.etablissements.filter(function(etab) { return compact.indexOf(CONFIG.marqueurs[etab].siren) !== -1; });
  if (presents.length !== CONFIG.etablissements.length) return null;
  var premierCite = function(fen) {
    CONFIG.marqueurs.ignorer.forEach(function(x) { fen = fen.split(x).join(" "); });
    var meilleur = null, pos = Infinity;
    CONFIG.etablissements.forEach(function(etab) {
      var m = CONFIG.marqueurs[etab];
      m.mots.concat([m.siren]).forEach(function(mot) { var i = fen.indexOf(mot); if (i !== -1 && i < pos) { pos = i; meilleur = etab; } });
    });
    return meilleur;
  };
  var bloc = function(re) { var m = re.exec(t); return m ? premierCite(t.slice(m.index + m[0].length, m.index + m[0].length + 250)) : null; };
  var emetteur = bloc(/\bem\w{0,7}\s+ou\s+em\w{0,9}/);       // « Émetteur ou Émettrice » (l'OCR perd parfois les « tt »)
  var client = bloc(/\bclient\s+ou\s+cliente\b/);
  if (!emetteur) { var h = /^\s*(sasha|bello mio|fratelli|piccola mia)\s*:\s*invoice\b/.exec(t); if (h) emetteur = premierCite(h[1]); }
  var autre = function(etab) { return CONFIG.etablissements.filter(function(x) { return x !== etab; })[0]; };
  if (emetteur && !client) client = autre(emetteur);
  if (client && !emetteur) emetteur = autre(client);
  if (!emetteur || !client || emetteur === client) return null;
  return { emetteur: emetteur, client: client };
}

/** « Interne Piccola vers Bello » : nom de fournisseur des factures internes (fichier, journal, index) */
function libelleInterne(i) {
  var court = function(etab) { return String(etab).split(" ")[0]; };
  return "Interne " + court(i.emetteur) + " vers " + court(i.client);
}

// ---------------------------------------------------------------- Analyse complète

/**
 * Analyse pure d'une pièce. Entrée :
 *   { idx (index des fournisseurs), texte, from, subject, nomPiece, dateMail (AAAA-MM-JJ), extension, recuSur (adresse de réception) }
 * Sortie :
 *   { type, etablissement, fournisseur, sourceFournisseur, fournisseurPropose, numero, date, dateSecours, montant, nom, texteLu, raisons[] }
 * `raisons` liste ce qui empêche un classement sûr (vide = pièce sûre).
 */
function analyserDocument(e) {
  var texte = e.texte || "";
  var texteLu = texte.replace(/\s+/g, "").length >= 40;
  var f = extraireFournisseur(e.idx || indexerFournisseurs(listeFournisseursParDefaut()), e.from, e.subject, texte);
  var montant = texteLu ? trouverMontantTTC(texte) : null;
  var type = texteLu ? detecterTypeDocument(texte, montant) : "autre";
  // Un avoir imprimé avec des montants positifs reste un avoir : montant négatif (Pennylane et l'anti-doublon s'y fient)
  if (type === "avoir" && montant && parseFloat(montant) > 0) montant = "-" + montant;
  // Expéditeurs qui n'envoient jamais de factures (DocuSign, notifications Pennylane, Vinted, La Poste, JDC, Up Coop),
  // et fournisseurs dont la colonne « Établissement par défaut » dit « bon de commande »
  var typeForce = typeParExpediteur(e.from) || (f.entree && f.entree.typeForce) || null;
  if (typeForce) type = typeForce;
  // Mail de particulier (gmail, hotmail…) sans SIRET, ni TVA, ni montant : devis, CV, réservation -> journal seul
  var particulier = estParticulier(e.from) && f.source !== "identifiant";
  if (particulier && type === "autre" && !montant && !listerIdentifiants(texte).length) type = "courrier";
  // Tarifs, promotions, catalogues annoncés par l'objet du mail ou le nom de la pièce : journal seul
  if (type !== "facture" && type !== "avoir" && type !== "releve" && type !== "mandat" && estCatalogueParObjet(e.subject, e.nomPiece)) type = "catalogue";
  if (type === "autre" && texteLu && estCatalogueParObjet(e.subject, e.nomPiece)) type = "catalogue";
  var etabA = texteLu ? analyserEtablissement(texte) : { etab: null, contradictoire: false };
  var etabLu = etabA.etab, sourceEtab = etabLu ? "document" : null;
  // Document contradictoire (les deux sociétés citées) : l'adresse de réception (facture@bellomio.fr / facture@piccolamia.fr) départage
  if (!etabLu && etabA.contradictoire) { var parReception = etablissementParReception(e.recuSur); if (parReception) { etabLu = parReception; sourceEtab = "réception"; } }
  var a = {
    type: type,
    etablissement: etabLu,
    sourceEtablissement: sourceEtab,
    etablissementContradictoire: !!etabA.contradictoire && !etabLu,
    fournisseur: f.nom,
    sourceFournisseur: f.source,
    fournisseurPropose: f.propose || null,
    perso: !!f.perso,          // fournisseur « perso » de la liste : _Hors Pennylane/Perso, jamais Pennylane
    ignorer: !!f.ignorer,      // fournisseur « pas besoin » de la liste : journal seul
    numero: texteLu ? (type === "releve" ? trouverNumeroReleve(texte) || trouverNumeroFacture(texte) : trouverNumeroFacture(texte)) : null,
    date: texteLu ? trouverDateFacture(texte, e.dateMail) : null,
    dateSecours: e.dateMail,
    montant: montant,
    texteLu: texteLu,
    raisons: []
  };
  // Établissement par défaut de la liste de référence (colonne remplie par Paul), si « Bello » ou « Piccola » ; jamais sur un document contradictoire
  if (!a.etablissement && !a.etablissementContradictoire && texteLu && f.entree && f.entree.etab) {
    var defaut = etablissementParDefaut(f.entree.etab);
    if (defaut) { a.etablissement = defaut; a.sourceEtablissement = "liste"; }
  }
  a.etabParDefaut = f.entree ? String(f.entree.etab || "") : "";
  // Numéro de secours : dans le nom de la pièce jointe ("CHEVI35 Chev35 00113789.pdf")
  if (!a.numero && e.nomPiece) { var m = String(e.nomPiece).match(/\d{6,}/); if (m) a.numero = m[0]; }
  if (!texteLu) a.raisons.push("texte illisible (OCR)");
  if (texteLu && !a.etablissement) a.raisons.push(a.etablissementContradictoire ? "établissement contradictoire (les deux sociétés citées)" : "établissement inconnu" + (f.entree ? " (liste : « " + (a.etabParDefaut || "vide") + " »)" : ""));
  if ((type === "facture" || type === "avoir" || type === "ticket") && !a.montant) a.raisons.push("montant introuvable");
  if (type === "autre" && texteLu) a.raisons.push("type de document incertain");
  if (!f.nom && ["catalogue", "contrat", "notification", "courrier", "epreuve", "bon_livraison"].indexOf(type) === -1) {
    a.raisons.push(f.source === "plateforme" ? "plateforme, fournisseur non lu" : "fournisseur inconnu" + (f.propose ? " (" + f.propose + " ?)" : ""));
  }
  // Une facture de plus de 90 jours reçue aujourd'hui est suspecte (facture de 2025 dans un mail de 2026)
  if (a.date && e.dateMail && (type === "facture" || type === "avoir" || type === "ticket") && joursEntre(a.date, e.dateMail) > CONFIG.ancienneFactureJours) {
    a.raisons.push("ancienne facture (" + a.date + ")");
  }
  // Facture interne SASHA <-> FRATELLI (v4.6.4) : fournisseur « Interne X vers Y », établissement = la société facturée ;
  // les raisons « établissement contradictoire » et « plateforme, fournisseur non lu » ne s'appliquent pas
  var interne = texteLu && (type === "facture" || type === "avoir") ? detecterFactureInterne(texte) : null;
  if (interne) {
    a.interne = interne;
    a.fournisseur = libelleInterne(interne);
    a.sourceFournisseur = "interne";
    a.fournisseurPropose = null;
    a.etablissement = interne.client;
    a.sourceEtablissement = "document";
    a.etablissementContradictoire = false;
    a.raisons = a.raisons.filter(function(r) { return !/^(établissement|plateforme|fournisseur inconnu)/.test(r); });
    // Montant : sur ces factures Pennylane, « 1 329,04 € 78,36 € 1 407,40 € » se lit aussi 329,04 + 78,36 = 407,40 (lecture décollée).
    // Le plus grand triplet HT + TVA = TTC en lecture collée l'emporte.
    var collees = listerMontants(normaliserMontants(texte)).filter(function(m) { return !m.decolle && m.c > 0; }), totalInterne = 0;
    collees.forEach(function(z) { collees.forEach(function(x) { collees.forEach(function(y) { if (x !== y && tripletCoherent(x.c, y.c, z.c) && z.c > totalInterne) totalInterne = z.c; }); }); });
    if (totalInterne) a.montant = (a.montant && parseFloat(a.montant) < 0 ? "-" : "") + (totalInterne / 100).toFixed(2);
    else if (!a.montant) a.raisons.push("montant introuvable");
  }
  a.nom = construireNom(a, e.extension || ".pdf");
  return a;
}

/**
 * Colonne « Établissement par défaut » du Sheet -> nom d'établissement.
 * Variantes acceptées : bello, bello mio, sasha, bm / piccola, piccola mia, fratelli, pm. « Les deux », vide ou autre -> null.
 */
function etablissementParDefaut(valeur) {
  return interpreterEtablissement(valeur).etab;
}

/** Année d'archivage d'une pièce : celle de la date de facture, sinon du mail */
function anneeDe(a) { return String(a.date || a.dateSecours || "").slice(0, 4) || "Sans date"; }

/**
 * Destination d'une pièce analysée. Pure.
 *   { destination: "attente" | "envoi" | "hors_pennylane" | "journal" | "a_verifier", chemin: [...dossiers sous la racine], archive: [...], raison }
 *   - attente (v4.7) : facture ou avoir sûr, à plat dans « Attente e-facture/<Établissement> » (non lu par Pennylane) ;
 *     traiterAttenteEfacture l'archive directement si Pennylane l'a déjà (facture électronique), sinon l'envoie après 3 jours ;
 *   - envoi : ticket sûr (jamais de facture électronique), à plat dans « Envoi Pennylane/<Établissement> » (seuls dossiers lus
 *     par Pennylane) ; `archive` est le dossier <Établissement>/<Fournisseur>/<Année> où le fichier sera déplacé après 3 jours ;
 *   - hors_pennylane : relevés et mandats, « _Hors Pennylane/<Établissement>/<Fournisseur>/<Année> » ;
 *   - journal : devis, bon de commande, attestation, rien n'est rangé ;
 *   - perso : fournisseur « perso » de la liste, « _Hors Pennylane/Perso/<Fournisseur>/<Année> » ;
 *   - interne : facture entre SASHA et FRATELLI (v4.6.4), « _Hors Pennylane/Factures internes », jamais Pennylane ;
 *   - a_verifier : « À vérifier », à plat, la raison dans la description du fichier.
 * Règle d'or : seules les vraies factures, avoirs et tickets, avec établissement sûr, montant lu et fournisseur
 * de la liste de référence, partent vers Pennylane (les factures et avoirs en passant par « Attente e-facture »).
 */
function decider(a) {
  var annee = anneeDe(a);
  if (["devis", "bon_commande", "bon_livraison", "attestation", "catalogue", "contrat", "notification", "courrier", "epreuve"].indexOf(a.type) !== -1) {
    return { destination: "journal", chemin: [], archive: [], raison: a.type + " : rien à ranger" };
  }
  // Facture interne SASHA <-> FRATELLI (v4.6.4) : déjà dans Pennylane des deux côtés, rangée dans _Hors Pennylane/Factures internes
  if (a.interne) {
    var cheminInterne = [CONFIG.dossiers.horsPennylane, CONFIG.dossiers.facturesInternes];
    return { destination: "interne", chemin: cheminInterne, archive: cheminInterne, raison: a.raisons.join(", ") };
  }
  // Fournisseur « perso » de la liste (Alma, Birkenstock, Boulanger, Bhrbeton…) : rangé dans _Hors Pennylane/Perso/<Fournisseur>/<Année>,
  // jamais dans Envoi Pennylane ni dans À vérifier ; « pas besoin » : journal seul
  if (a.perso && a.fournisseur) {
    var cheminPerso = [CONFIG.dossiers.horsPennylane, CONFIG.dossiers.perso, a.fournisseur, annee];
    return { destination: "perso", chemin: cheminPerso, archive: cheminPerso, raison: "fournisseur perso (liste)" };
  }
  if (a.ignorer && a.fournisseur) return { destination: "journal", chemin: [], archive: [], raison: "fournisseur « pas besoin » (liste) : rien à ranger" };
  if ((a.type === "releve" || a.type === "mandat") && a.texteLu && a.fournisseur) {
    var etabHp = a.etablissement || "Etablissement inconnu";
    var cheminHp = [CONFIG.dossiers.horsPennylane, etabHp, a.fournisseur, annee];
    return { destination: "hors_pennylane", chemin: cheminHp, archive: cheminHp, raison: "" };
  }
  var piece = a.type === "facture" || a.type === "avoir" || a.type === "ticket";
  if (piece && a.etablissement && a.montant && a.fournisseur && a.raisons.length === 0) {
    var archive = [a.etablissement, a.fournisseur, annee];
    // v4.7 : un ticket n'a jamais de facture électronique, il va directement dans Envoi ; une facture ou un avoir attend
    // dans « Attente e-facture » que traiterAttenteEfacture vérifie que Pennylane ne l'a pas déjà reçu
    if (a.type === "ticket") return { destination: "envoi", chemin: [CONFIG.dossiers.envoi, a.etablissement], archive: archive, raison: "" };
    return { destination: "attente", chemin: [CONFIG.dossiers.attente, a.etablissement], archive: archive, raison: "" };
  }
  var raison = a.raisons.length ? a.raisons.join(", ") : "type " + a.type;
  return { destination: "a_verifier", chemin: [CONFIG.dossiers.aVerifier], archive: [], raison: raison };
}

// ---------------------------------------------------------------- Anti-doublon (pure)

/** Famille d'une pièce pour l'anti-doublon : avoir (montant négatif), relevé, mandat, sinon facture (tickets compris) */
function typeDoublon(a) {
  if (a.type === "releve" || a.type === "mandat") return a.type;
  if (a.type === "avoir" || (a.montant && parseFloat(a.montant) < 0)) return "avoir";
  return "facture";
}

/**
 * Clés de rapprochement d'une pièce : empreinte ; fournisseur + numéro (un numéro de facture est unique chez un fournisseur, quel que
 * soit l'établissement lu) ; fournisseur + établissement + type + date + montant. L'établissement et le type font partie de cette
 * dernière clé : les abonnements Pennylane de Bello et de Piccola du même jour au même prix, ou une facture et son avoir de même
 * montant, ne sont pas des doublons.
 */
function clesDoublon(a, md5) {
  var cles = [], f = cleFournisseur(a.fournisseur || ""), etab = cleFournisseur(a.etablissement || ""), type = typeDoublon(a);
  if (md5) cles.push("md5:" + md5);
  if (a.numero && f) cles.push("num:" + f + "|" + String(a.numero).toUpperCase());
  if (a.montant && f && (a.date || a.dateSecours)) cles.push("dm:" + f + "|" + etab + "|" + type + "|" + (a.date || a.dateSecours) + "|" + a.montant);
  return cles;
}

/**
 * Entrée de l'index qui correspond à la pièce, ou null. `index` = { "md5:…": entrée, "num:…": entrée, "dm:…": entrée }.
 * Deux pièces qui ont chacune un numéro ne sont des doublons que si c'est le même numéro.
 */
function trouverDoublon(index, a, md5) {
  var cles = clesDoublon(a, md5);
  for (var i = 0; i < cles.length; i++) {
    var e = index[cles[i]];
    if (!e) continue;
    if (cles[i].indexOf("dm:") === 0 && a.numero && e.numero && String(a.numero).toUpperCase() !== String(e.numero).toUpperCase()) continue;
    return e;
  }
  return null;
}

/** Reconstruit les clés d'un fichier déjà rangé à partir de son nom normalisé (pour l'indexation de l'existant) ; « (2) » toléré avant l'extension */
function analyserNomFichier(nom) {
  var m = String(nom).match(/^(\d{4}-\d{2}-\d{2}) — (.+?) — (Relevé LCR|Relevé|Facture|Mandat|Devis|Attestation)(?: n°)? ?([^—]*?)?(?: — (-?[\d.]+) EUR)?(?: \(\d+\))?\.(pdf|xml|jpg|jpeg|png)$/i);
  if (!m) return null;
  var numero = (m[4] || "").trim() || null;
  return { date: m[1], fournisseur: m[2], type: /relev/i.test(m[3]) ? "releve" : m[3].toLowerCase(), numero: numero, montant: m[5] || null };
}

// ---------------------------------------------------------------- src/15_fournisseurs.js

// ============================================================================
// Liste de référence des fournisseurs : logique PURE (testée en local).
// Le nom d'un dossier d'archive et d'un fichier vient UNIQUEMENT de cette liste,
// jamais du domaine de l'adresse mail. Un fournisseur inconnu envoie la pièce
// dans « À vérifier » et ajoute une ligne « à compléter » au Sheet (25_fournisseurs_sheet.js).
//
// Une entrée : { nom, variantes[], domaines[], identifiants[], etab, pennylaneBello, pennylanePiccola, actif }
// ============================================================================

/** Clé de comparaison : minuscules, sans accents, sans ponctuation ni espaces ("Maël Distribution" -> "maeldistribution") */
function cleFournisseur(s) { return normaliser(s).replace(/[^a-z0-9]/g, ""); }

/** Identifiant (SIRET, SIREN, TVA) réduit à ses lettres et chiffres majuscules */
function cleIdentifiant(s) { return String(s || "").toUpperCase().replace(/[^A-Z0-9]/g, ""); }

/** Liste par défaut (CONFIG.fournisseursReference), au format des lignes du Sheet */
function listeFournisseursParDefaut() {
  return CONFIG.fournisseursReference.map(function(f) {
    return { nom: f.nom, variantes: f.variantes.slice(), domaines: f.domaines.slice(), identifiants: f.identifiants.slice(), etab: f.etab,
             pennylaneBello: "", pennylanePiccola: "", actif: f.actif || "oui", remarque: f.remarque || "" };
  });
}

/**
 * Colonne « Établissement par défaut » du Sheet, valeurs libres comprises :
 *   { etab: "Bello Mio" | "Piccola Mia" | null, lesDeux, inactif ("perso", "pas besoin"), typeForce ("bon de commande" -> "bon_commande"), inconnu }
 */
function interpreterEtablissement(valeur) {
  var v = normaliser(valeur).replace(/[^a-z0-9]/g, " ").replace(/\s+/g, " ").trim();
  var r = { etab: null, lesDeux: false, inactif: false, perso: false, ignorer: false, typeForce: null, inconnu: false, brut: String(valeur || "") };
  if (!v) return r;
  if (/^(les deux|les 2|both|tous|tous les deux|deux)$/.test(v)) { r.lesDeux = true; return r; }
  if (/^(bello( mio)?|sasha|bm)$/.test(v) || /^bello mio\b/.test(v)) { r.etab = "Bello Mio"; return r; }
  if (/^(piccola( mia)?|fratelli|i fratelli|pm)$/.test(v) || /^piccola mia\b/.test(v)) { r.etab = "Piccola Mia"; return r; }
  // « perso » : les pièces vont dans _Hors Pennylane/Perso ; « pas besoin » : journal seul
  if (/^(perso|personnel|personnelle|prive|privee)$/.test(v)) { r.inactif = true; r.perso = true; return r; }
  if (/^(pas besoin|inutile|ignorer|non)$/.test(v)) { r.inactif = true; r.ignorer = true; return r; }
  if (/^(bon de commande|bons de commande|bdc|commande|commandes)$/.test(v)) { r.typeForce = "bon_commande"; return r; }
  r.inconnu = true;
  return r;
}

/**
 * Vrai si la ligne est active : colonne Actif ni « non » ni « à compléter » (une ligne proposée par le script n'est active
 * qu'une fois relue par Paul : c'est ainsi que « Cmb », « Indy » et « Esker » étaient devenus des fournisseurs), et colonne
 * Établissement ni « perso » ni « pas besoin ».
 */
function ligneActive(f) {
  if (!f) return false;
  var a = normaliser(f.actif || "oui").trim();
  if (a === "non" || a === "0" || a === "false" || /^a\s*completer/.test(a)) return false;
  return !interpreterEtablissement(f.etab).inactif;
}

/** Vrai pour une plateforme de facturation (Crédit Mutuel, Esker, Indy, Mon Expert en Gestion…) : le domaine n'est pas le fournisseur */
function estDomainePlateforme(domaine) {
  return domainesCandidats(domaine).some(function(d) { return CONFIG.domainesPlateformes.indexOf(d) !== -1; });
}

/** Vrai pour une messagerie grand public (gmail, hotmail, wanadoo…) : seule une adresse complète identifie un fournisseur */
function estDomaineGrandPublic(domaine) {
  return CONFIG.domainesParticuliers.indexOf(String(domaine || "").toLowerCase().trim()) !== -1;
}

/**
 * Index de recherche construit une fois par liste : clés -> entrée.
 *   parCle (nom et variantes), parDomaine, parAdresse (adresses complètes), parIdentifiant.
 * Une ligne active l'emporte toujours sur une ligne inactive ; deux lignes actives avec la même clé : la première
 * gagne et un avertissement est consigné dans idx.avertissements (écrit dans le journal par fournisseursIndex()).
 * Un domaine grand public seul (wanadoo.fr) est ignoré avec un avertissement : il attribuerait tout expéditeur à ce fournisseur.
 */
function indexerFournisseurs(liste) {
  var idx = { parCle: {}, parDomaine: {}, parAdresse: {}, parIdentifiant: {}, liste: liste, avertissements: [] };
  var poser = function(table, cle, f, libelle) {
    if (!cle) return;
    var actuel = table[cle];
    if (!actuel) { table[cle] = f; return; }
    if (actuel === f) return;
    var aActif = ligneActive(actuel), fActif = ligneActive(f);
    if (fActif && !aActif) { table[cle] = f; return; }           // l'actif remplace l'inactif
    if (fActif && aActif) idx.avertissements.push("Fournisseurs : " + libelle + " « " + cle + " » partagé par « " + actuel.nom + " » et « " + f.nom + "» : la première ligne est gardée");
  };
  liste.forEach(function(f) {
    if (!f || !f.nom) return;
    var inter = interpreterEtablissement(f.etab);
    f.typeForce = inter.typeForce;
    if (inter.inactif) f.actif = "non";
    if (inter.inconnu) idx.avertissements.push("Fournisseurs : « " + f.nom + " » a une valeur d'établissement non reconnue (« " + inter.brut + " »), traitée comme vide");
    poser(idx.parCle, cleFournisseur(f.nom), f, "nom");
    (f.variantes || []).forEach(function(v) { poser(idx.parCle, cleFournisseur(v), f, "variante"); });
    (f.domaines || []).forEach(function(d) {
      var k = String(d).toLowerCase().trim();
      if (!k) return;
      if (k.indexOf("@") !== -1) { poser(idx.parAdresse, k, f, "adresse"); return; }
      if (estDomaineGrandPublic(k)) { idx.avertissements.push("Fournisseurs : « " + f.nom + " » utilise le domaine grand public « " + k + "» seul : ignoré, mettre l'adresse complète"); return; }
      poser(idx.parDomaine, k, f, "domaine");
    });
    (f.identifiants || []).forEach(function(i) { poser(idx.parIdentifiant, cleIdentifiant(i), f, "identifiant"); });
  });
  return idx;
}

/** Nom canonique d'un ancien nom de dossier ou d'une variante ("Maeldistribution" -> "Maël Distribution"), ou null (inconnu ou inactif) */
function nomCanonique(idx, nom) {
  var f = idx.parCle[cleFournisseur(nom)];
  return f && ligneActive(f) ? f.nom : null;
}

/** Entrée (active ou non) correspondant à un nom de dossier, ou null : sert à repérer les fournisseurs inactifs de l'archive */
function entreeParNom(idx, nom) {
  return idx.parCle[cleFournisseur(nom)] || null;
}

/** Domaine d'une adresse ("Paul <x@mail.sumup.com>" -> "mail.sumup.com") */
function domaineDe(from) {
  var m = String(from || "").toLowerCase().match(/@([a-z0-9.\-]+)/);
  return m ? m[1] : null;
}

/** Candidats de domaine, du plus précis au plus large : "mail.sumup.com" -> ["mail.sumup.com", "sumup.com"] */
function domainesCandidats(domaine) {
  if (!domaine) return [];
  var parts = domaine.split("."), out = [];
  for (var i = 0; i < parts.length - 1; i++) out.push(parts.slice(i).join("."));
  return out;
}

/** Nom proposé pour un fournisseur inconnu, tiré du domaine en sautant les sous-domaines génériques ("facture@mail.sumup.com" -> "Sumup") */
function nomProposeDepuisDomaine(from) {
  var domaine = domaineDe(from);
  if (!domaine) return null;
  var parts = domaine.split(".");
  if (/^\d+$/.test(parts[0])) return null;
  var nom = parts[parts.length - 2] || parts[0];
  for (var k = 0; k < parts.length - 1; k++) {
    if (CONFIG.sousDomainesGeneriques.indexOf(parts[k]) === -1) { nom = parts[k]; break; }
  }
  return nom.charAt(0).toUpperCase() + nom.slice(1);
}

/** Identifiants (TVA FR, SIRET 14 chiffres, SIREN 9 chiffres) présents dans un texte, hors ceux de nos deux sociétés */
function listerIdentifiants(texte) {
  var t = String(texte || "").replace(/ /g, " "), out = [], notres = [];
  CONFIG.etablissements.forEach(function(e) { notres.push(cleIdentifiant(CONFIG.marqueurs[e].tva)); notres.push(CONFIG.marqueurs[e].siren); });
  // les nôtres : TVA, SIREN, et tout SIRET qui commence par notre SIREN (« 91321738600014 » s'était retrouvé sur la ligne Cmb)
  var sirenDe = function(k) { return /^FR\d{11}$/.test(k) ? k.slice(4) : k.slice(0, 9); };
  var ajouter = function(k) { if (k && notres.indexOf(k) === -1 && notres.indexOf(sirenDe(k)) === -1 && out.indexOf(k) === -1) out.push(k); };
  var m, reTva = /\bFR\s?\d{2}(?:\s?\d{3}){3}\b/gi;
  while ((m = reTva.exec(t)) !== null) ajouter(cleIdentifiant(m[0]));
  var reSiret = /(?:siret|siren|rcs)\s*:?\s*[A-Za-z\s]{0,12}?((?:\d\s?){9}(?:(?:\d\s?){5})?)\b/gi;
  while ((m = reSiret.exec(t)) !== null) { var d = m[1].replace(/\s/g, ""); if (d.length === 9 || d.length === 14) { ajouter(d); if (d.length === 14) ajouter(d.slice(0, 9)); } }
  return out;
}

/**
 * Nom ou variante de la liste présent, en entier et en mots entiers, dans un texte : { entree, cle } (le plus long) ou null.
 *   - `minimum` : longueur minimale de la clé (sans espaces) ; par défaut 6 (« Apple » dans « Apple Pay », « masse » : jamais sur 5 lettres)
 *   - seules les entrées actives comptent.
 */
function chercherNomDans(idx, texte, minimum) {
  var min = minimum || 6;
  var texteNorm = " " + normaliser(texte || "").replace(/[^a-z0-9]+/g, " ") + " ";
  var compact = texteNorm.replace(/ /g, "");
  var meilleur = null, longueur = 0;
  for (var k in idx.parCle) {
    if (k.length < min) continue;
    var f = idx.parCle[k];
    if (!ligneActive(f)) continue;
    // nom complet : « mael distribution » ou « maeldistribution », jamais une partie
    var phrases = [];
    [f.nom].concat(f.variantes || []).forEach(function(v) { if (cleFournisseur(v) === k) phrases.push(" " + normaliser(v).replace(/[^a-z0-9]+/g, " ").trim() + " "); });
    var trouve = phrases.some(function(p) { return texteNorm.indexOf(p) !== -1; })
      || (k.length >= 8 && compact.indexOf(k) !== -1 && texteNorm.indexOf(" " + k + " ") !== -1);
    if (!trouve && texteNorm.indexOf(" " + k + " ") !== -1) trouve = true;
    if (trouve && k.length > longueur) { meilleur = f; longueur = k.length; }
  }
  return meilleur ? { entree: meilleur, cle: longueur } : null;
}

/**
 * Résolution d'un fournisseur : { entree, source } ou null ({ source: "plateforme" } si l'expéditeur est une plateforme sans fournisseur lisible).
 *  1) identifiant (TVA, SIRET, SIREN) lu sur le document ;
 *  2) adresse complète, puis domaine de l'expéditeur (sous-domaine puis domaine) — jamais pour une messagerie grand public
 *     (adresse complète seulement) ni pour une plateforme de facturation (CONFIG.domainesPlateformes) ;
 *  3) nom complet ou variante dans l'objet ou dans le nom affiché de l'expéditeur (6 caractères au moins ; 4 dans le nom affiché) ;
 *  4) plateforme : nom complet lu dans le document lui-même (3 000 premiers caractères, 5 caractères au moins : « Sysco ») ;
 *  5) pour un transfert interne (Pierre, Paul) : nom ou variante présent dans l'objet.
 * Les entrées inactives ou « à compléter » ne sont jamais retenues, sauf les lignes « perso » et « pas besoin » (renvoyées avec
 * perso: true / ignorer: true : _Hors Pennylane/Perso, ou journal seul).
 */
function resoudreFournisseur(idx, e) {
  var actif = function(f) { return ligneActive(f); };
  // ligne inactive « perso » (Alma, Birkenstock, Boulanger…) ou « pas besoin » : retenue avec son étiquette, la pièce ne va jamais vers Pennylane
  var retenir = function(f, source) {
    if (!f) return null;
    if (actif(f)) return { entree: f, source: source };
    var inter = interpreterEtablissement(f.etab);
    if (inter.perso) return { entree: f, source: source, perso: true };
    if (inter.ignorer) return { entree: f, source: source, ignorer: true };
    return null;
  };
  var ids = listerIdentifiants(e.texte);
  for (var i = 0; i < ids.length; i++) { var ri = retenir(idx.parIdentifiant[ids[i]], "identifiant"); if (ri) return ri; }
  var from = String(e.from || "").toLowerCase();
  var adresse = (from.match(/[a-z0-9._%+\-]+@[a-z0-9.\-]+/) || [""])[0];
  var domaine = domaineDe(from);
  var interne = CONFIG.transfertsAutorises.some(function(x) { return from.indexOf(x) !== -1; }) || CONFIG.adressesInternes.some(function(x) { return from.indexOf(x) !== -1; });
  var plateforme = !interne && estDomainePlateforme(domaine);
  if (!interne && !plateforme) {
    // adresse complète (obligatoire pour gmail, hotmail, wanadoo… : SDPF écrit depuis sdpfcompta@hotmail.com)
    var fa = adresse && (idx.parAdresse[adresse] || idx.parDomaine[adresse]);
    var ra = retenir(fa, "adresse");
    if (ra) return ra;
    if (!estDomaineGrandPublic(domaine)) {
      var cands = domainesCandidats(domaine);
      for (var j = 0; j < cands.length; j++) { if (estDomaineGrandPublic(cands[j])) continue; var rd = retenir(idx.parDomaine[cands[j]], "domaine"); if (rd) return rd; }
    }
  }
  // nom complet dans l'objet (6 caractères au moins) ; dans le nom affiché de l'expéditeur (« Metro <noreply@…> ») dès 4 caractères,
  // sans la partie adresse (« Wanadoo » est une variante de Self Stockage, quelqun@wanadoo.fr n'est pas Self Stockage)
  var dansObjet = chercherNomDans(idx, e.subject || "", 6);
  if (dansObjet) return { entree: dansObjet.entree, source: "nom" };
  if (!interne && !plateforme) {
    var affiche = String(e.from || "").replace(/<[^>]*>/, " ").replace(/[a-z0-9._%+\-]+@[a-z0-9.\-]+/gi, " ");
    var dansFrom = chercherNomDans(idx, affiche, 4);
    if (dansFrom) return { entree: dansFrom.entree, source: "nom" };
  }
  if (plateforme) {
    var dansDoc = chercherNomDans(idx, String(e.texte || "").slice(0, 3000), 5);
    if (dansDoc) return { entree: dansDoc.entree, source: "nom (document)" };
    return { entree: null, source: "plateforme" };
  }
  return null;
}

/**
 * Identifiants du bloc émetteur d'une facture, pour compléter la liste : jamais les nôtres (listerIdentifiants les écarte),
 * jamais ceux déjà portés par une autre ligne (`dejaPris` : { identifiant: nom de ligne }), et un seul groupe (SIREN, SIRET, TVA
 * d'une même société) : celui écrit le plus près du nom du fournisseur (`noms`), sinon le premier du document.
 * Renvoie { identifiants: [...], ecartes: [{ id, ligne }] }.
 */
function identifiantsEmetteur(texte, noms, dejaPris) {
  var t = String(texte || "").replace(/\u00a0/g, " "), out = { identifiants: [], ecartes: [] };
  var ids = listerIdentifiants(t);
  if (!ids.length) return out;
  var siren = function(id) { return /^FR\d{11}$/.test(id) ? id.slice(4) : id.slice(0, 9); };
  var position = function(id) {
    var motif = /^FR/.test(id) ? "FR\\s?" + id.slice(2, 4) + "\\s?" + id.slice(4).replace(/(\d{3})(?=\d)/g, "$1\\s?") : id.replace(/(\d{3})(?=\d)/g, "$1\\s?");
    var m = t.match(new RegExp(motif, "i"));
    return m ? m.index : t.length;
  };
  var groupes = {};
  ids.forEach(function(id) {
    if (dejaPris && dejaPris[id]) { out.ecartes.push({ id: id, ligne: dejaPris[id] }); return; }
    var g = siren(id);
    if (!groupes[g]) groupes[g] = { ids: [], pos: t.length };
    groupes[g].ids.push(id);
    groupes[g].pos = Math.min(groupes[g].pos, position(id));
  });
  var cles = Object.keys(groupes);
  if (!cles.length) return out;
  var posNom = -1, tn = normaliser(t);
  (noms || []).forEach(function(n) { var k = normaliser(n).trim(); if (k.length >= 4) { var p = tn.indexOf(k); if (p !== -1 && (posNom === -1 || p < posNom)) posNom = p; } });
  cles.sort(function(a, b) {
    var da = posNom === -1 ? groupes[a].pos : Math.abs(groupes[a].pos - posNom), db = posNom === -1 ? groupes[b].pos : Math.abs(groupes[b].pos - posNom);
    return da - db;
  });
  out.identifiants = groupes[cles[0]].ids;
  return out;
}

/** Ligne « à compléter » pour un fournisseur inconnu (proposition de nom, domaine, identifiants lus) */
function ligneACompleter(e) {
  var ids = listerIdentifiants(e.texte), domaine = domaineDe(e.from);
  // messagerie grand public : on propose l'adresse complète, jamais le domaine seul
  var adresse = (String(e.from || "").toLowerCase().match(/[a-z0-9._%+\-]+@[a-z0-9.\-]+/) || [""])[0];
  var domaines = !domaine ? [] : estDomaineGrandPublic(domaine) ? (adresse ? [adresse] : []) : [domaine];
  var nom = estDomaineGrandPublic(domaine) ? (adresse ? adresse.split("@")[0] : "?") : (nomProposeDepuisDomaine(e.from) || "?");
  return { nom: nom, variantes: [], domaines: domaines, identifiants: ids, etab: "",
           pennylaneBello: "", pennylanePiccola: "", actif: "à compléter", remarque: "objet : " + (e.subject || "") };
}

// ---- Conversion lignes de Sheet <-> entrées

var COLONNES_FOURNISSEURS = ["Nom", "Variantes", "Domaines mail", "SIRET / TVA", "Établissement par défaut", "ID Pennylane Bello", "ID Pennylane Piccola", "Actif", "Remarque"];

function decouperListe(v) { return String(v || "").split(/[;,\n]/).map(function(x) { return x.trim(); }).filter(Boolean); }

function entreeDepuisLigne(r) {
  return { nom: String(r[0] || "").trim(), variantes: decouperListe(r[1]), domaines: decouperListe(r[2]).map(function(d) { return d.toLowerCase(); }),
           identifiants: decouperListe(r[3]), etab: String(r[4] || "").trim(), pennylaneBello: String(r[5] || ""), pennylanePiccola: String(r[6] || ""),
           actif: String(r[7] || "oui").trim(), remarque: String(r[8] || "") };
}

function ligneDepuisEntree(f) {
  return [f.nom, (f.variantes || []).join("; "), (f.domaines || []).join("; "), (f.identifiants || []).join("; "), f.etab || "", f.pennylaneBello || "", f.pennylanePiccola || "", f.actif || "oui", f.remarque || ""];
}

// ---------------------------------------------------------------- src/20_journal.js

// ============================================================================
// Journal : un Google Sheet « Journal factures » dans « Factures iFratelli ».
//   - onglet « Journal »          : une ligne par pièce jointe traitée (ou par mail sans pièce jointe repéré)
//   - onglet « Messages traités » : identifiants Gmail déjà vus (l'unité de travail est le message, pas le fil)
//   - onglet « Index »            : empreinte et clés métier de chaque fichier rangé (anti-doublon), dossier d'archive prévu,
//                                   dates d'arrivée dans Envoi Pennylane et dans Attente e-facture
//   - onglet « Simulation »       : rapport du rattrapage en mode simulation
//   - onglet « Réorganisation »   : plan de reorganiserArchive (simulation), puis exécution (réel)
// Les écritures sont groupées en mémoire et vidées par journalVider() (une seule écriture Sheet par lot).
// ============================================================================

var COLONNES_JOURNAL = ["Horodatage", "Date mail", "Expéditeur", "Reçu sur", "Objet", "Pièce", "Type", "Établissement", "Fournisseur", "Numéro", "Date facture", "Montant", "Destination", "Chemin", "Raison", "Lien fichier", "Lien mail", "Message id", "Mode"];
var COLONNES_INDEX = ["Fichier id", "MD5", "Établissement", "Fournisseur", "Numéro", "Date", "Montant", "Nom", "Chemin", "Ajouté le", "Archive prévue", "Dans Envoi depuis", "En attente depuis"];
var COLONNES_REORG = ["Fichier id", "Ancien chemin", "Nouveau chemin", "Nom", "Méthode", "Statut", "Horodatage", "Nouveau nom"];
var COLONNES_TYPES = ["Fichier id", "Chemin", "Nom", "Type actuel", "Type attendu", "Statut", "Horodatage"];

var _journal = { classeur: null, tampon: { Journal: [], "Messages traités": [], Index: [], Simulation: [], "Réorganisation": [], Types: [] }, traites: null, index: null, parId: null, lignesIndex: {} };

function journalClasseur() {
  if (_journal.classeur) return _journal.classeur;
  var racine = obtenirOuCreerDossier(null, CONFIG.dossierRacine);
  var it = racine.getFilesByName(CONFIG.journalNom), classeur;
  if (it.hasNext()) classeur = SpreadsheetApp.open(it.next());
  else {
    classeur = SpreadsheetApp.create(CONFIG.journalNom);
    DriveApp.getFileById(classeur.getId()).moveTo(racine);
  }
  journalOnglet(classeur, "Journal", COLONNES_JOURNAL);
  journalOnglet(classeur, "Messages traités", ["Message id", "Traité le", "Mode"]);
  journalOnglet(classeur, "Index", COLONNES_INDEX);
  journalOnglet(classeur, "Simulation", COLONNES_JOURNAL);
  journalOnglet(classeur, "Réorganisation", COLONNES_REORG);
  journalOnglet(classeur, "Types", COLONNES_TYPES);
  var defaut = classeur.getSheetByName("Feuille 1") || classeur.getSheetByName("Sheet1");
  if (defaut && classeur.getSheets().length > 1) classeur.deleteSheet(defaut);
  _journal.classeur = classeur;
  return classeur;
}

function journalOnglet(classeur, nom, colonnes) {
  var f = classeur.getSheetByName(nom);
  if (!f) { f = classeur.insertSheet(nom); f.appendRow(colonnes); f.setFrozenRows(1); }
  if (nom === "Index" && !_journal.indexPrepare) {
    _journal.indexPrepare = true;
    // colonnes ajoutées après coup (« Dans Envoi depuis », v4.6 ; « En attente depuis », v4.7) et format texte : « 00113789 » ne devient pas 113789
    if (f.getLastColumn && f.getLastColumn() < colonnes.length) for (var c = f.getLastColumn() + 1; c <= colonnes.length; c++) f.getRange(1, c).setValue(colonnes[c - 1]);
    try { f.getRange(1, 1, Math.max(f.getMaxRows ? f.getMaxRows() : 5000, 2), colonnes.length).setNumberFormat("@"); } catch (e) { Logger.log("Format texte de l'Index non posé : " + e); }
  }
  return f;
}

/** Identifiants des messages déjà traités (chargés une fois par exécution) */
function journalMessagesTraites() {
  if (_journal.traites) return _journal.traites;
  var f = journalOnglet(journalClasseur(), "Messages traités", ["Message id", "Traité le", "Mode"]);
  var n = f.getLastRow(), set = {};
  if (n > 1) f.getRange(2, 1, n - 1, 1).getValues().forEach(function(r) { if (r[0]) set[String(r[0])] = true; });
  _journal.traites = set;
  return set;
}

function journalMarquerTraite(messageId, mode) {
  journalMessagesTraites()[messageId] = true;
  _journal.tampon["Messages traités"].push([messageId, new Date(), mode || "reel"]);
}

/** Index anti-doublon : { "md5:…": entrée, "num:…": entrée, "dm:…": entrée } ; entrée = { fichierId, md5, etablissement, fournisseur, numero, date, montant, nom, chemin, archive } */
function indexCharger() {
  if (_journal.index) return _journal.index;
  var f = journalOnglet(journalClasseur(), "Index", COLONNES_INDEX);
  var n = f.getLastRow(), index = {}, parId = {};
  if (n > 1) f.getRange(2, 1, n - 1, COLONNES_INDEX.length).getValues().forEach(function(r, i) {
    var e = { fichierId: r[0], md5: r[1], etablissement: r[2], fournisseur: r[3], numero: r[4] ? String(r[4]) : null, date: r[5] ? dateIso(r[5]) : null,
              montant: r[6] !== "" && r[6] !== null ? montantTexte(r[6]) : null, nom: r[7], chemin: r[8], archive: r[10] || "", arriveEnvoi: r[11] ? dateIso(r[11]) : null,
              arriveAttente: r[12] ? dateIso(r[12]) : null };
    indexInserer(index, e);
    parId[e.fichierId] = e;
    _journal.lignesIndex[e.fichierId] = i + 2;
  });
  _journal.index = index;
  _journal.parId = parId;
  return index;
}

/** Entrée de l'index d'un fichier par son identifiant Drive, ou null */
function indexParId(fichierId) { indexCharger(); return _journal.parId[fichierId] || null; }

function indexInserer(index, e) {
  var n = e.nom ? analyserNomFichier(e.nom) : null;
  var a = { fournisseur: e.fournisseur, etablissement: e.etablissement, numero: e.numero, date: e.date, dateSecours: e.date, montant: e.montant, type: e.type || (n ? n.type : null) };
  clesDoublon(a, e.md5).forEach(function(k) { if (!index[k]) index[k] = e; });
}

/** Ajoute un fichier rangé à l'index (mémoire + Sheet) */
function indexAjouter(e) {
  indexInserer(indexCharger(), e);
  if (e.fichierId) _journal.parId[e.fichierId] = e;
  _journal.tampon.Index.push([e.fichierId, e.md5 || "", e.etablissement || "", e.fournisseur || "", e.numero || "", e.date || "", e.montant || "", e.nom || "", e.chemin || "", new Date(), e.archive || "", e.arriveEnvoi || "", e.arriveAttente || ""]);
}

/**
 * Ligne du Sheet « Index » d'un fichier, cherchée par identifiant (un tri de l'onglet ne trompe pas l'écriture), ou 0.
 * Les lignes écrites pendant l'exécution sont dans le tampon tant que journalVider n'a pas été appelé : on le vide d'abord.
 */
function indexLigneDe(fichierId) {
  if (_journal.tampon.Index.length) journalVider();
  var f = journalOnglet(journalClasseur(), "Index", COLONNES_INDEX);
  var plage = f.getRange(1, 1, Math.max(f.getLastRow(), 1), 1);
  if (plage.createTextFinder) {
    try {
      var cellule = plage.createTextFinder(String(fichierId)).matchEntireCell(true).findNext();
      if (cellule) return cellule.getRow();
    } catch (e) { Logger.log("Recherche dans l'Index impossible (" + e + ") : position mémorisée"); }
  }
  return _journal.lignesIndex[fichierId] || 0;
}

function indexEcrire(fichierId, colonne, valeur) {
  var ligne = indexLigneDe(fichierId);
  if (ligne) journalOnglet(journalClasseur(), "Index", COLONNES_INDEX).getRange(ligne, colonne).setValue(valeur);
  return ligne;
}

/** Met à jour le chemin d'un fichier déplacé (mémoire et Sheet) */
function indexDeplacer(fichierId, chemin) {
  var e = indexParId(fichierId);
  if (e) e.chemin = chemin;
  indexEcrire(fichierId, 9, chemin);
}

/**
 * Met à jour un fichier renommé (mémoire et Sheet) : nom, et fournisseur, numéro, date, montant relus dans le nouveau nom
 * (« Wanadoo » -> « Self Stockage »), avec de nouvelles clés anti-doublon.
 */
function indexRenommer(fichierId, nom) {
  var e = indexParId(fichierId), n = analyserNomFichier(nom), idx = indexCharger();
  if (e) {
    e.nom = nom;
    if (n) { e.fournisseur = n.fournisseur; e.numero = n.numero; e.date = n.date; e.montant = n.montant; indexInserer(idx, e); }
  }
  var ligne = indexLigneDe(fichierId);
  if (!ligne) return;
  var f = journalOnglet(journalClasseur(), "Index", COLONNES_INDEX);
  f.getRange(ligne, 8).setValue(nom);
  if (n) f.getRange(ligne, 4, 1, 4).setValues([[n.fournisseur, n.numero || "", n.date, n.montant || ""]]);
}

/** Un fichier arrivé dans « Envoi Pennylane » (déposé par le script, ou déplacé à la main) : chemin, archive prévue et date d'arrivée */
function indexMarquerEnvoi(fichierId, chemin, archive, date) {
  var e = indexParId(fichierId), iso = dateIso(date || new Date());
  if (e) { e.chemin = chemin; if (archive) e.archive = archive; e.arriveEnvoi = iso; }
  var ligne = indexLigneDe(fichierId);
  if (!ligne) return;
  var f = journalOnglet(journalClasseur(), "Index", COLONNES_INDEX);
  f.getRange(ligne, 9).setValue(chemin);
  if (archive) f.getRange(ligne, 11).setValue(archive);
  f.getRange(ligne, 12).setValue(iso);
}

/** Un fichier arrivé dans « Attente e-facture » (déposé par le script, ou déplacé à la main) : chemin, archive prévue et date d'arrivée (v4.7) */
function indexMarquerAttente(fichierId, chemin, archive, date) {
  var e = indexParId(fichierId), iso = dateIso(date || new Date());
  if (e) { e.chemin = chemin; if (archive) e.archive = archive; e.arriveAttente = iso; }
  var ligne = indexLigneDe(fichierId);
  if (!ligne) return;
  var f = journalOnglet(journalClasseur(), "Index", COLONNES_INDEX);
  f.getRange(ligne, 9).setValue(chemin);
  if (archive) f.getRange(ligne, 11).setValue(archive);
  f.getRange(ligne, 13).setValue(iso);
}

/**
 * Vide un onglet sous son en-tête figé. Sheets interdit de supprimer toutes les lignes non figées (« il est impossible de
 * supprimer toutes les lignes non figées ») : le contenu est effacé, puis les lignes au delà de la 2e sont supprimées.
 */
function viderOnglet(f, colonnes) {
  var n = f.getLastRow();
  if (n < 2) return;
  var largeur = Math.max(colonnes.length, f.getLastColumn ? f.getLastColumn() : 0);
  f.getRange(2, 1, n - 1, largeur).clearContent();
  if (n > 2) { try { f.deleteRows(3, n - 2); } catch (e) { Logger.log("Lignes vides non supprimées (" + e + ") : sans conséquence"); } }
}

/** Vide l'onglet « Index » (reindexerArchive) : mémoire et Sheet, format texte remis */
function indexVider() {
  var f = journalOnglet(journalClasseur(), "Index", COLONNES_INDEX);
  viderOnglet(f, COLONNES_INDEX);
  _journal.indexPrepare = false;
  journalOnglet(journalClasseur(), "Index", COLONNES_INDEX);   // remet le format texte @ sur les colonnes
  _journal.index = {}; _journal.parId = {}; _journal.lignesIndex = {}; _journal.tampon.Index = [];
}

/** Une ligne de journal (objet avec les clés de COLONNES_JOURNAL, en minuscules sans accents) */
function journalAjouter(l, simulation) {
  var ligne = [new Date(), l.dateMail || "", l.expediteur || "", l.recuSur || "", l.objet || "", l.piece || "", l.type || "", l.etablissement || "", l.fournisseur || "",
               l.numero || "", l.dateFacture || "", l.montant || "", l.destination || "", l.chemin || "", l.raison || "", l.lienFichier || "", l.lienMail || "", l.messageId || "",
               simulation ? "simulation" : "reel"];
  _journal.tampon[simulation ? "Simulation" : "Journal"].push(ligne);
}

/** Lignes du journal des `jours` derniers jours : [{ horodatage, dateMail, expediteur, objet, destination, lienMail }] */
function journalLignesRecentes(jours) {
  var f = journalOnglet(journalClasseur(), "Journal", COLONNES_JOURNAL), n = f.getLastRow(), limite = Date.now() - jours * 86400000, out = [];
  if (n < 2) return out;
  var depart = Math.max(2, n - 2000);
  f.getRange(depart, 1, n - depart + 1, COLONNES_JOURNAL.length).getValues().forEach(function(r) {
    var h = r[0] && typeof r[0].getTime === "function" ? r[0].getTime() : Date.parse(r[0]);
    if (!h || h < limite) return;
    out.push({ horodatage: r[0], dateMail: dateIso(r[1]), expediteur: r[2], objet: r[4], destination: r[12], lienMail: r[16] });
  });
  return out;
}

/** Avertissement (liste de référence incohérente, valeur non reconnue…) : une ligne de journal, destination « avertissement » */
function journalAvertir(texte) {
  journalAjouter({ destination: "avertissement", raison: texte }, false);
}

/** Ligne du plan de réorganisation : { fichierId, ancien, nouveau, nom, methode, statut, nouveauNom } */
function reorgAjouter(r) {
  _journal.tampon["Réorganisation"].push([r.fichierId, r.ancien, r.nouveau, r.nom, r.methode, r.statut, new Date(), r.nouveauNom || ""]);
}

/** Lignes du plan de réorganisation : [{ ligne, fichierId, ancien, nouveau, nom, methode, statut }] */
function reorgLire() {
  var f = journalOnglet(journalClasseur(), "Réorganisation", COLONNES_REORG), n = f.getLastRow();
  if (n < 2) return [];
  // L'onglet a pu être créé en v4.1 sans la colonne « Nouveau nom » : on l'ajoute au besoin
  if (f.getLastColumn && f.getLastColumn() < COLONNES_REORG.length) f.getRange(1, COLONNES_REORG.length).setValue(COLONNES_REORG[COLONNES_REORG.length - 1]);
  return f.getRange(2, 1, n - 1, COLONNES_REORG.length).getValues().map(function(r, i) {
    return { ligne: i + 2, fichierId: r[0], ancien: r[1], nouveau: r[2], nom: r[3], methode: r[4], statut: r[5], nouveauNom: r[7] || "" };
  });
}

function reorgStatut(ligne, statut) {
  var f = journalOnglet(journalClasseur(), "Réorganisation", COLONNES_REORG);
  f.getRange(ligne, 6).setValue(statut);
  f.getRange(ligne, 7).setValue(new Date());
}

/** Ligne du plan de réparation des types MIME : { fichierId, chemin, nom, actuel, attendu, statut } */
function typesAjouter(r) {
  _journal.tampon.Types.push([r.fichierId, r.chemin, r.nom, r.actuel, r.attendu, r.statut, new Date()]);
}

function typesLire() {
  var f = journalOnglet(journalClasseur(), "Types", COLONNES_TYPES), n = f.getLastRow();
  if (n < 2) return [];
  return f.getRange(2, 1, n - 1, COLONNES_TYPES.length).getValues().map(function(r, i) {
    return { ligne: i + 2, fichierId: r[0], chemin: r[1], nom: r[2], actuel: r[3], attendu: r[4], statut: r[5] };
  });
}

function typesStatut(ligne, statut) {
  var f = journalOnglet(journalClasseur(), "Types", COLONNES_TYPES);
  f.getRange(ligne, 6).setValue(statut);
  f.getRange(ligne, 7).setValue(new Date());
}

/** Dernière passe horaire terminée (curseur) : Date ou null */
function curseurPasseLire() {
  var v = PropertiesService.getScriptProperties().getProperty("curseur.passe");
  return v ? new Date(v) : null;
}

function curseurPasseEcrire(date) {
  PropertiesService.getScriptProperties().setProperty("curseur.passe", date.toISOString());
}

/** Écrit tout ce qui est en attente (à appeler en fin de passe et avant la limite de temps) */
function journalVider() {
  var classeur = journalClasseur();
  for (var nom in _journal.tampon) {
    var lignes = _journal.tampon[nom];
    if (!lignes.length) continue;
    var f = classeur.getSheetByName(nom);
    var premiere = f.getLastRow() + 1;
    f.getRange(premiere, 1, lignes.length, lignes[0].length).setValues(lignes);
    if (nom === "Index") lignes.forEach(function(l, i) { if (l[0]) _journal.lignesIndex[l[0]] = premiere + i; });
    _journal.tampon[nom] = [];
  }
}

function journalViderSimulation() {
  viderOnglet(journalOnglet(journalClasseur(), "Simulation", COLONNES_JOURNAL), COLONNES_JOURNAL);
}

/** AAAA-MM-JJ d'une Date (ou d'une chaîne qui commence par une date ISO) */
function dateIso(v) {
  if (v && typeof v.getTime === "function") return Utilities.formatDate(v, "Europe/Paris", "yyyy-MM-dd");
  return String(v).slice(0, 10);
}

function montantTexte(v) {
  if (typeof v === "number") return v.toFixed(2);
  return String(v);
}

// ---------------------------------------------------------------- src/25_fournisseurs_sheet.js

// ============================================================================
// Google Sheet « Fournisseurs iFratelli » (dans « Factures iFratelli ») : lecture à chaque
// exécution (cache mémoire), ajout de lignes « à compléter », génération initiale.
// ============================================================================

var _fournisseurs = { classeur: null, idx: null, aAjouter: [], dejaProposes: {} };

function fournisseursClasseur(creer) {
  if (_fournisseurs.classeur) return _fournisseurs.classeur;
  var racine = obtenirOuCreerDossier(null, CONFIG.dossierRacine);
  var it = racine.getFilesByName(CONFIG.fournisseursNom);
  if (it.hasNext()) _fournisseurs.classeur = SpreadsheetApp.open(it.next());
  else if (creer) {
    var c = SpreadsheetApp.create(CONFIG.fournisseursNom);
    DriveApp.getFileById(c.getId()).moveTo(racine);
    var f = c.getSheets()[0];
    f.setName("Fournisseurs");
    f.appendRow(COLONNES_FOURNISSEURS);
    f.setFrozenRows(1);
    _fournisseurs.classeur = c;
  }
  return _fournisseurs.classeur;
}

/** Index des fournisseurs lu dans le Sheet (ou liste par défaut si le Sheet n'existe pas encore) */
function fournisseursIndex() {
  if (_fournisseurs.idx) return _fournisseurs.idx;
  var classeur = fournisseursClasseur(false), liste;
  if (!classeur) {
    Logger.log("Sheet « " + CONFIG.fournisseursNom + " » absent : liste par défaut (lancer genererListeFournisseurs)");
    liste = listeFournisseursParDefaut();
  } else {
    var f = classeur.getSheetByName("Fournisseurs") || classeur.getSheets()[0];
    var n = f.getLastRow();
    liste = n > 1 ? f.getRange(2, 1, n - 1, COLONNES_FOURNISSEURS.length).getValues().map(entreeDepuisLigne).filter(function(e) { return e.nom; }) : [];
  }
  _fournisseurs.idx = indexerFournisseurs(liste);
  _fournisseurs.idx.avertissements.forEach(function(a) { Logger.log("AVERTISSEMENT " + a); journalAvertir(a); });
  return _fournisseurs.idx;
}

/** Propose une ligne « à compléter » (une seule par domaine et par passe), écrite par fournisseursVider() */
function fournisseursProposer(e) {
  var ligne = ligneACompleter(e);
  var cle = (ligne.domaines[0] || "") + "|" + ligne.nom;
  var idx = fournisseursIndex();
  var d0 = ligne.domaines[0] || "";
  // déjà dans le Sheet (même « à compléter ») : on ne redouble pas
  if (d0 && (idx.parDomaine[d0] || idx.parAdresse[d0])) return;
  if (_fournisseurs.dejaProposes[cle]) return;
  _fournisseurs.dejaProposes[cle] = true;
  _fournisseurs.aAjouter.push(ligneDepuisEntree(ligne));
  // dans la même passe, le domaine (ou l'adresse complète) est connu comme « à compléter » (inactif : la pièce reste « À vérifier »)
  if (d0) (d0.indexOf("@") !== -1 ? idx.parAdresse : idx.parDomaine)[d0] = Object.assign({}, ligne, { actif: "non" });
}

function fournisseursVider() {
  if (!_fournisseurs.aAjouter.length) return;
  var classeur = fournisseursClasseur(true);
  var f = classeur.getSheetByName("Fournisseurs") || classeur.getSheets()[0];
  f.getRange(f.getLastRow() + 1, 1, _fournisseurs.aAjouter.length, COLONNES_FOURNISSEURS.length).setValues(_fournisseurs.aAjouter);
  _fournisseurs.aAjouter = [];
}

/**
 * Première version de la liste : CONFIG.fournisseursReference + noms des dossiers actuels de l'archive
 * (Bello Mio, Piccola Mia, Hors Pennylane) ajoutés comme variantes s'ils correspondent à une entrée, sinon
 * comme nouvelles lignes à relire. Ne crée le Sheet que s'il n'existe pas ; sinon complète les lignes manquantes.
 * Les SIRET/TVA lus sur les factures archivées sont ajoutés par completerIdentifiantsFournisseurs().
 */
function genererListeFournisseurs() {
  var classeur = fournisseursClasseur(true);
  var f = classeur.getSheetByName("Fournisseurs") || classeur.getSheets()[0];
  var n = f.getLastRow();
  var existantes = n > 1 ? f.getRange(2, 1, n - 1, COLONNES_FOURNISSEURS.length).getValues().map(entreeDepuisLigne) : [];
  var liste = existantes.length ? existantes : listeFournisseursParDefaut();
  var idx = indexerFournisseurs(liste), ajoutees = 0, variantesAjoutees = 0;
  var racine = obtenirOuCreerDossier(null, CONFIG.dossierRacine);
  var tetes = CONFIG.etablissements.concat([CONFIG.dossiers.horsPennylane]);
  tetes.forEach(function(tete) {
    var it = racine.getFoldersByName(tete);
    if (!it.hasNext()) return;
    var sous = it.next().getFolders();
    while (sous.hasNext()) {
      var nomDossier = sous.next().getName();
      if (CONFIG.etablissements.indexOf(nomDossier) !== -1) {   // Hors Pennylane/<Etab>/<Fournisseur>
        var sous2 = racine.getFoldersByName(tete).next().getFoldersByName(nomDossier).next().getFolders();
        while (sous2.hasNext()) integrerDossier(sous2.next().getName());
      } else integrerDossier(nomDossier);
    }
  });
  function integrerDossier(nomDossier) {
    if (CONFIG.dossiersFourreTout.indexOf(nomDossier) !== -1 || nomDossier === CONFIG.dossiers.journauxCloture) return;
    var k = cleFournisseur(nomDossier);
    if (!k) return;
    var e = idx.parCle[k];
    if (e) {
      if (e.nom !== nomDossier && e.variantes.indexOf(nomDossier) === -1) { e.variantes.push(nomDossier); variantesAjoutees++; }
      return;
    }
    var nouvelle = { nom: nomDossier, variantes: [], domaines: [], identifiants: [], etab: "", pennylaneBello: "", pennylanePiccola: "", actif: "oui", remarque: "dossier existant, à relire" };
    liste.push(nouvelle);
    idx.parCle[k] = nouvelle;
    ajoutees++;
  }
  liste.sort(function(a, b) { return cleFournisseur(a.nom).localeCompare(cleFournisseur(b.nom)); });
  viderOnglet(f, COLONNES_FOURNISSEURS);
  f.getRange(2, 1, liste.length, COLONNES_FOURNISSEURS.length).setValues(liste.map(ligneDepuisEntree));
  _fournisseurs.idx = null;
  Logger.log("Liste « " + CONFIG.fournisseursNom + " » : " + liste.length + " fournisseurs (" + ajoutees + " dossiers ajoutés à relire, " + variantesAjoutees + " variantes ajoutées) — " + classeur.getUrl());
}

/**
 * Complète la colonne SIRET / TVA en lisant (OCR) une facture archivée par fournisseur sans identifiant.
 * Seul le bloc émetteur est retenu (identifiantsEmetteur) : jamais les nôtres, jamais ceux de la plateforme de facturation ou de
 * l'affactureur, jamais un identifiant déjà porté par une autre ligne (signalé en remarque et dans le journal). Relancer jusqu'à « TERMINÉ ».
 */
function completerIdentifiantsFournisseurs() {
  var debut = Date.now();
  var classeur = fournisseursClasseur(true);
  var f = classeur.getSheetByName("Fournisseurs") || classeur.getSheets()[0];
  var n = f.getLastRow();
  if (n < 2) { Logger.log("Liste vide : lancer genererListeFournisseurs"); return; }
  var lignes = f.getRange(2, 1, n - 1, COLONNES_FOURNISSEURS.length).getValues();
  var dejaPris = {};
  lignes.forEach(function(l) { var e = entreeDepuisLigne(l); e.identifiants.forEach(function(id) { var k = cleIdentifiant(id); if (k) dejaPris[k] = e.nom; }); });
  var racine = obtenirOuCreerDossier(null, CONFIG.dossierRacine), st = { lus: 0, trouves: 0, arret: false };
  for (var i = 0; i < lignes.length; i++) {
    if (Date.now() - debut > CONFIG.limiteMs) { st.arret = true; break; }
    var e = entreeDepuisLigne(lignes[i]);
    if (e.identifiants.length || /^(non|fait|aucun)$/i.test(e.remarque)) continue;
    var fichier = premierFichierDuFournisseur(racine, [e.nom].concat(e.variantes));
    if (!fichier) { lignes[i][8] = e.remarque || "aucun fichier archivé"; continue; }
    st.lus++;
    var r = identifiantsEmetteur(lireTexte(fichier.getBlob(), extensionDe(fichier.getName())), [e.nom].concat(e.variantes), dejaPris);
    r.ecartes.forEach(function(x) { journalAvertir("Fournisseurs : identifiant " + x.id + " lu sur une facture de « " + e.nom + " » mais déjà porté par « " + x.ligne + "» : non copié"); });
    if (r.identifiants.length) { lignes[i][3] = r.identifiants.join("; "); r.identifiants.forEach(function(id) { dejaPris[cleIdentifiant(id)] = e.nom; }); st.trouves++; }
    else lignes[i][8] = (e.remarque ? e.remarque + " ; " : "") + (r.ecartes.length ? "identifiant(s) déjà pris par " + r.ecartes.map(function(x) { return x.ligne; }).join(", ") : "aucun identifiant lu");
  }
  journalVider();
  f.getRange(2, 1, lignes.length, COLONNES_FOURNISSEURS.length).setValues(lignes);
  _fournisseurs.idx = null;
  Logger.log("Factures lues : " + st.lus + ", identifiants trouvés : " + st.trouves);
  Logger.log(st.arret ? "PAS FINI — relancer la fonction" : "TERMINÉ");
}

/** Premier PDF trouvé dans un dossier d'archive portant un des noms donnés (Bello Mio puis Piccola Mia) */
function premierFichierDuFournisseur(racine, noms) {
  for (var e = 0; e < CONFIG.etablissements.length; e++) {
    var itE = racine.getFoldersByName(CONFIG.etablissements[e]);
    if (!itE.hasNext()) continue;
    var etab = itE.next();
    for (var i = 0; i < noms.length; i++) {
      var it = etab.getFoldersByName(noms[i]);
      while (it.hasNext()) {
        var f = premierPdf(it.next(), 0);
        if (f) return f;
      }
    }
  }
  return null;
}

function premierPdf(dossier, profondeur) {
  var fs = dossier.getFiles();
  while (fs.hasNext()) { var f = fs.next(); if (/\.pdf$/i.test(f.getName())) return f; }
  if (profondeur > 3) return null;
  var sd = dossier.getFolders();
  while (sd.hasNext()) { var r = premierPdf(sd.next(), profondeur + 1); if (r) return r; }
  return null;
}

// ---------------------------------------------------------------- src/30_gmail.js

// ============================================================================
// Lecture Gmail : l'unité de travail est le MESSAGE. Toutes les adresses de la
// boîte sont lues (facture@, contact@, perso), les messages envoyés et ceux qui
// viennent de nos propres adresses sont exclus, sauf les transferts de Pierre
// et Paul vers facture@.
// ============================================================================

function estAdresseInterne(adresse) {
  var a = String(adresse || "").toLowerCase();
  return CONFIG.adressesInternes.some(function(x) { return a.indexOf(x) !== -1; });
}

function adressesDe(message) {
  return [message.getTo(), message.getCc(), message.getBcc()].join(",").toLowerCase();
}

/** Première de nos adresses présente dans les destinataires, sinon « ? » */
function adresseReception(message) {
  var dest = adressesDe(message);
  for (var i = 0; i < CONFIG.adressesInternes.length; i++) if (dest.indexOf(CONFIG.adressesInternes[i]) !== -1) return CONFIG.adressesInternes[i];
  return "?";
}

/** Vrai si le message doit être examiné (expéditeur externe, ou transfert interne vers facture@) */
function messageRecevable(message) {
  var from = String(message.getFrom() || "").toLowerCase();
  if (!estAdresseInterne(from)) return true;
  var transfert = CONFIG.transfertsAutorises.some(function(x) { return from.indexOf(x) !== -1; });
  if (!transfert) return false;
  var dest = adressesDe(message);
  return CONFIG.adressesFacture.some(function(x) { return dest.indexOf(x) !== -1; });
}

function extensionDe(nom) {
  var m = String(nom || "").toLowerCase().match(/\.([a-z0-9]+)$/);
  return m ? m[1] : "";
}

/** Extension déduite du type MIME d'une pièce sans extension connue (PDF envoyé sans « .pdf »), ou "" */
function extensionParMime(type) {
  var t = String(type || "").toLowerCase().split(";")[0].trim();
  for (var ext in CONFIG.mimeParExtension) if (CONFIG.mimeParExtension[ext] === t) return ext;
  if (t === "image/jpg" || t === "image/pjpeg") return "jpg";
  return "";
}

/**
 * Pièces jointes d'un message, triées : { gardees: [blob], ecartees: [{ nom, raison }] }.
 *   - PDF, XML et images (par extension, ou par type MIME pour un PDF sans extension : le blob est alors renommé « .pdf ») ;
 *   - images de signature écartées sans trace (moins de 20 Ko, ou nom générique image001.png, logo.jpg, Outlook-xxx.png) ;
 *   - tout le reste (zip, p7m, docx, sans extension ni type connu…) est écarté ET journalisé par traiterMessage.
 */
function trierPieces(message) {
  var pieces = message.getAttachments({ includeInlineImages: false, includeAttachments: true });
  var out = { gardees: [], ecartees: [] };
  pieces.forEach(function(p) {
    var nom = String(p.getName() || ""), ext = extensionDe(nom);
    if (CONFIG.extensionsPieces.indexOf(ext) === -1) {
      var parMime = extensionParMime(p.getContentType && p.getContentType());
      if (!parMime) { out.ecartees.push({ nom: nom || "(sans nom)", raison: "pièce écartée : type « " + (ext || (p.getContentType && p.getContentType()) || "inconnu") + " » non traité" }); return; }
      ext = parMime;
      try { p.setName(nom + "." + ext); } catch (e) { Logger.log("Renommage de la pièce impossible : " + e); }
    }
    if (ext !== "pdf" && ext !== "xml") {
      // une image de moins de 20 Ko est un logo, pas une facture photographiée
      if (p.getSize() < 20 * 1024) return;
      // image au nom générique (image001.png, logo.jpg, Outlook-xxx.png…) : signature de mail, quelle que soit la taille
      if (CONFIG.imagesGeneriques.test(nom.replace(/\.[a-z0-9]+$/i, "")) || /^outlook/i.test(nom)) return;
    }
    out.gardees.push(p);
  });
  return out;
}

/** Pièces jointes utiles (compatibilité) */
function piecesDuMessage(message) { return trierPieces(message).gardees; }

/** Mail sans pièce jointe qui ressemble à une facture (Zenchef, Alan, Mailjet…) : montant + mot clé */
function corpsRessembleAUneFacture(message) {
  var corps = normaliser(message.getPlainBody() || "").slice(0, 20000);
  var motCle = /\b(facture|invoice|recu|receipt|avoir|prelevement)\b/.test(corps);
  var montant = /\d+[,.]\d{2}\s*(?:€|eur)|(?:€|eur)\s*\d+[,.]\d{2}/.test(corps);
  return motCle && montant;
}

/** Requête Gmail d'une passe : tout ce qui a une pièce jointe, ou dont l'objet parle de facture, depuis une date */
function requeteGmail(depuis) {
  var d = Utilities.formatDate(depuis, "Europe/Paris", "yyyy/MM/dd");
  return "after:" + d + " -in:spam -in:trash -in:draft (has:attachment OR subject:(facture OR invoice OR avoir OR reçu OR receipt))";
}

/**
 * Parcourt les messages candidats par lots de fils (pagination Gmail), du plus récent au plus ancien.
 * `visite(message, fil)` renvoie false pour arrêter (limite de temps).
 * Renvoie { fils, messages, arret, position } ; `position` est l'indice du fil où reprendre.
 */
function parcourirMessages(requete, visite, debutLot) {
  var debut = debutLot || 0, lot = CONFIG.tailleLot, st = { fils: 0, messages: 0, arret: false, position: debut };
  while (true) {
    var fils = GmailApp.search(requete, debut, lot);
    if (!fils.length) break;
    for (var i = 0; i < fils.length; i++) {
      st.fils++;
      var messages = fils[i].getMessages();
      for (var j = 0; j < messages.length; j++) {
        st.messages++;
        if (visite(messages[j], fils[i]) === false) { st.arret = true; st.position = debut + i; return st; }
      }
    }
    debut += fils.length;
    st.position = debut;
    if (fils.length < lot) break;
  }
  return st;
}

function etiquetteTraite() {
  return GmailApp.getUserLabelByName(CONFIG.etiquetteTraite) || GmailApp.createLabel(CONFIG.etiquetteTraite);
}

// ---------------------------------------------------------------- src/40_ocr.js

// ============================================================================
// Lecture du texte d'une pièce : OCR Google Drive (PDF et images) ou XML brut.
// Quota Drive (« User rate limit exceeded ») : trois nouveaux essais (2 s, 5 s, 15 s),
// puis une ErreurOcrQuota est levée : le message n'est PAS marqué traité et sera repris.
// ============================================================================

function ErreurOcrQuota(message) { this.name = "ErreurOcrQuota"; this.message = message; }
ErreurOcrQuota.prototype = Object.create(Error.prototype);

var _ocr = { derniereErreur: null };

/** Dernière erreur OCR (hors quota) de la pièce en cours, ou null : traiterMessage la met dans la raison « texte illisible » */
function derniereErreurOcr() { return _ocr.derniereErreur; }

function estErreurDeQuota(e) {
  return /rate\s*limit|quota|too\s*many\s*requests|backend\s*error|limit\s*exceeded/i.test(String(e && e.message || e));
}

/** Texte d'un blob PDF / image via l'OCR de Google Drive (document temporaire mis à la corbeille) ; null si le document est illisible */
function lireTexteOcr(blob) {
  var attentes = CONFIG.ocrAttentesMs, essai = 0, derniere = null, essaiErreur = 0;
  _ocr.derniereErreur = null;
  while (true) {
    var tmpId = null;
    try {
      var doc = Drive.Files.create(
        { name: "tmp_ocr_facture", mimeType: "application/vnd.google-apps.document" },
        blob,
        { ocrLanguage: "fr" }
      );
      tmpId = doc.id;
      return DocumentApp.openById(tmpId).getBody().getText();
    } catch (e) {
      derniere = e;
      if (!estErreurDeQuota(e)) {
        // erreur passagère (hors quota) : un nouvel essai, puis la pièce est illisible et l'erreur va dans le journal
        if (essaiErreur < 1) { essaiErreur++; Logger.log("Erreur OCR, nouvel essai dans " + CONFIG.ocrAttenteErreurMs / 1000 + " s : " + e); Utilities.sleep(CONFIG.ocrAttenteErreurMs); continue; }
        _ocr.derniereErreur = String(e && e.message || e);
        Logger.log("Lecture OCR impossible : " + e);
        return null;
      }
      if (essai >= attentes.length) break;
      Logger.log("Quota OCR atteint, nouvel essai dans " + attentes[essai] / 1000 + " s (" + e + ")");
      Utilities.sleep(attentes[essai]);
      essai++;
    } finally {
      if (tmpId) { try { DriveApp.getFileById(tmpId).setTrashed(true); } catch (e2) {} }
    }
  }
  throw new ErreurOcrQuota("Quota OCR Drive dépassé après " + attentes.length + " nouveaux essais : " + derniere);
}

/** Texte d'une pièce selon son extension (pdf, image -> OCR ; xml -> texte brut) */
function lireTexte(blob, extension) {
  if (extension === "xml") {
    try { return blob.getDataAsString("UTF-8"); } catch (e) { return null; }
  }
  var copie = blob.copyBlob();
  if (extension === "pdf") copie.setContentType("application/pdf");
  return lireTexteOcr(copie);
}

/** Compatibilité avec les anciennes fonctions de maintenance */
function lireTextePdf(blob) { return lireTexte(blob, "pdf"); }

/** Empreinte MD5 (hexadécimal) d'un blob, identique à md5Checksum de Drive */
function md5Blob(blob) {
  var octets = Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, blob.getBytes());
  return octets.map(function(b) { var h = (b < 0 ? b + 256 : b).toString(16); return h.length === 1 ? "0" + h : h; }).join("");
}

// ---------------------------------------------------------------- src/45_pennylane.js

// ============================================================================
// Vérification Pennylane (API v2) :
//   - avant archivage : un fichier de « Envoi Pennylane » n'est déplacé vers l'archive que si Pennylane a bien importé la
//     facture (même numéro, ou même fournisseur, date et montant) ;
//   - v4.7, avant envoi : un fichier de « Attente e-facture » n'est envoyé que si Pennylane ne l'a pas déjà (facture électronique),
//     en comparaison stricte (pas de faux positif : une facture « déjà là » à tort ne serait jamais envoyée).
// Jeton par société dans les propriétés du script (Paramètres du projet > Propriétés du script) :
//   pennylane.token.Bello Mio      (SARL SASHA)
//   pennylane.token.Piccola Mia    (SARL I FRATELLI)
// Sans jeton : archivage comme avant (3 jours), avec un avertissement dans le journal.
// ============================================================================

var PENNYLANE_API = "https://app.pennylane.com/api/external/v2";

/** Jeton Pennylane de l'établissement, ou null */
function pennylaneJeton(etab) {
  try { return PropertiesService.getScriptProperties().getProperty("pennylane.token." + etab) || null; } catch (e) { return null; }
}

/** Appel GET à l'API Pennylane : { ok, items } ; ok=false sur erreur réseau ou HTTP */
function pennylaneLister(etab, chemin, filtre) {
  var jeton = pennylaneJeton(etab);
  if (!jeton) return { ok: false, items: [], raison: "pas de jeton" };
  var url = PENNYLANE_API + chemin + "?limit=100&filter=" + encodeURIComponent(JSON.stringify(filtre));
  try {
    var rep = UrlFetchApp.fetch(url, { method: "get", headers: { Authorization: "Bearer " + jeton, Accept: "application/json" }, muteHttpExceptions: true });
    var code = rep.getResponseCode();
    if (code < 200 || code >= 300) { Logger.log("Pennylane HTTP " + code + " (" + etab + ") : " + String(rep.getContentText()).slice(0, 200)); return { ok: false, items: [], raison: "HTTP " + code }; }
    var corps = JSON.parse(rep.getContentText() || "{}");
    return { ok: true, items: corps.items || [] };
  } catch (e) { Logger.log("Pennylane injoignable (" + etab + ") : " + e); return { ok: false, items: [], raison: String(e) }; }
}

/**
 * Vrai si Pennylane (société de l'établissement) a une facture fournisseur de même numéro, ou de même fournisseur (identifiant
 * Pennylane de la ligne du Sheet, s'il est connu), même date et même montant ; faux si rien ne correspond ; null si la
 * vérification est impossible (pas de jeton, API en panne). `infos` : { numero, date, montant, nom, fournisseurId, noms, strict }.
 * Les champs filtrables de l'API sont id, supplier_id, invoice_number, date… (pas le montant) : le montant est comparé ici.
 *
 * `strict` (v4.7, Attente e-facture) : un « vrai » y fait archiver une facture SANS l'envoyer à Pennylane ; un faux positif
 * ferait donc perdre une facture, un faux négatif ne crée qu'un doublon. Il faut alors, en plus du numéro ou de la date :
 *   - même numéro : même fournisseur, ou même montant (deux fournisseurs peuvent avoir une facture « 813 ») ;
 *   - même date : même montant ET même fournisseur (identifiant Pennylane, sinon nom ou variante de la liste lu dans le libellé
 *     « Facture TERRE AZUR - 8801854768 »), ou même montant et numéro voisin (« FA00073406 » chez Pennylane, « 00073406 » lu).
 * Le même nom de fichier (notre propre dépôt, déjà importé) suffit toujours.
 */
function pennylaneFactureExiste(etab, infos) {
  if (!pennylaneJeton(etab)) return null;
  var strict = !!infos.strict;
  var montant = infos.montant ? Math.abs(parseFloat(infos.montant)) : null;
  var memeMontant = function(it) { return montant !== null && it.amount !== undefined && it.amount !== null && Math.abs(Math.abs(parseFloat(it.amount)) - montant) < 0.011; };
  var memeNom = function(it) { return infos.nom && it.filename === infos.nom; };
  var memeFournisseur = function(it) {
    if (infos.fournisseurId) return !!(it.supplier && String(it.supplier.id) === String(infos.fournisseurId));
    return pennylaneNomDansLibelle(it.label, infos.noms || []);
  };
  var numeroVoisin = function(it) { return pennylaneNumerosVoisins(it.invoice_number, infos.numero); };
  if (infos.numero) {
    var r1 = pennylaneLister(etab, "/supplier_invoices", [{ field: "invoice_number", operator: "eq", value: String(infos.numero) }]);
    if (!r1.ok) return null;
    if (strict ? r1.items.some(function(it) { return memeNom(it) || memeFournisseur(it) || memeMontant(it); }) : r1.items.length) return true;
  }
  if (infos.date) {
    var filtre = [{ field: "date", operator: "eq", value: String(infos.date).slice(0, 10) }];
    if (infos.fournisseurId) filtre.push({ field: "supplier_id", operator: "eq", value: String(infos.fournisseurId) });
    var r2 = pennylaneLister(etab, "/supplier_invoices", filtre);
    if (!r2.ok) return null;
    var correspond = strict
      ? function(it) { return memeNom(it) || (memeMontant(it) && (memeFournisseur(it) || numeroVoisin(it))); }
      : function(it) { return memeNom(it) || memeMontant(it); };
    if (r2.items.some(correspond)) return true;
  }
  return false;
}

/**
 * Vrai si un des noms (nom de la liste et variantes) se lit dans le libellé Pennylane (« Facture TERRE AZUR - 8801854768 »,
 * « Facture Eric Elien - D65287 »). Comparaison sans accents ni ponctuation ; un nom court (moins de 5 lettres : EDF, SUM, Up)
 * doit être un mot entier du libellé, pour ne pas se trouver au milieu d'un autre nom.
 */
function pennylaneNomDansLibelle(libelle, noms) {
  if (!libelle) return false;
  var mots = normaliser(libelle).replace(/[^a-z0-9]+/g, " ").trim(), colle = mots.replace(/ /g, "");
  return noms.some(function(n) {
    var cle = cleFournisseur(n || "");
    if (cle.length < 2) return false;
    if (cle.length >= 5) return colle.indexOf(cle) !== -1;
    return (" " + mots + " ").indexOf(" " + normaliser(n).replace(/[^a-z0-9]+/g, " ").trim() + " ") !== -1;
  });
}

/** Deux numéros de facture identiques aux préfixes près (« FA00073406 » / « 00073406 ») : au moins 4 caractères en commun à la fin */
function pennylaneNumerosVoisins(a, b) {
  var x = cleIdentifiant(a), y = cleIdentifiant(b);
  if (!x || !y) return false;
  if (x === y) return true;
  var court = x.length < y.length ? x : y, long = x.length < y.length ? y : x;
  return court.length >= 4 && long.slice(-court.length) === court;
}

/** Noms à chercher dans le libellé Pennylane pour un fournisseur de la liste : nom canonique et variantes */
function pennylaneNomsFournisseur(idxF, fournisseur) {
  var e = fournisseur ? entreeParNom(idxF, fournisseur) : null;
  return e ? [e.nom].concat(e.variantes || []) : (fournisseur ? [fournisseur] : []);
}

/** Identifiant Pennylane d'un fournisseur de la liste pour un établissement (colonnes « ID Pennylane Bello / Piccola »), ou null */
function pennylaneIdFournisseur(idxF, fournisseur, etab) {
  var e = fournisseur ? entreeParNom(idxF, fournisseur) : null;
  if (!e) return null;
  var id = etab === "Bello Mio" ? e.pennylaneBello : etab === "Piccola Mia" ? e.pennylanePiccola : "";
  return id && String(id).trim() ? String(id).trim() : null;
}

// ---------------------------------------------------------------- src/50_rangement.js

// ============================================================================
// Rangement dans Drive : dossiers, écriture et déplacement des fichiers.
// Les dossiers existants ne sont jamais renommés (Pennylane et le journal les référencent).
// ============================================================================

var _dossiers = {};

function obtenirOuCreerDossier(parent, nom) {
  var cle = (parent ? parent.getId() : "racine") + "|" + nom;
  if (_dossiers[cle]) return _dossiers[cle];
  var it = parent ? parent.getFoldersByName(nom) : DriveApp.getRootFolder().getFoldersByName(nom);
  var d = it.hasNext() ? it.next() : (parent ? parent.createFolder(nom) : DriveApp.getRootFolder().createFolder(nom));
  _dossiers[cle] = d;
  return d;
}

/** Dossier « Envoi Pennylane/<Établissement> » : par identifiant Drive (créé par Paul), sinon par nom */
function dossierEnvoi(etab) {
  var cle = "envoi|" + etab;
  if (_dossiers[cle]) return _dossiers[cle];
  var d = null, id = CONFIG.envoiIds[etab];
  if (id) { try { d = DriveApp.getFolderById(id); } catch (e) { Logger.log("Dossier Envoi Pennylane/" + etab + " introuvable par identifiant (" + e + ") : repli par nom"); } }
  if (!d) d = obtenirOuCreerDossier(obtenirOuCreerDossier(obtenirOuCreerDossier(null, CONFIG.dossierRacine), CONFIG.dossiers.envoi), etab);
  _dossiers[cle] = d;
  return d;
}

/** Dossier correspondant à un chemin sous « Factures iFratelli » (créé au besoin) */
function dossierDuChemin(chemin) {
  if (chemin.length === 2 && chemin[0] === CONFIG.dossiers.envoi) return dossierEnvoi(chemin[1]);
  var d = obtenirOuCreerDossier(null, CONFIG.dossierRacine);
  for (var i = 0; i < chemin.length; i++) d = obtenirOuCreerDossier(d, chemin[i]);
  return d;
}

/** Nom libre dans le dossier : « nom (2).pdf » si le nom existe déjà (deux pièces distinctes du même mail) */
function nomLibre(dossier, nom) {
  if (!dossier.getFilesByName(nom).hasNext()) return nom;
  var m = nom.match(/^(.*)(\.[a-z0-9]+)$/i), base = m ? m[1] : nom, ext = m ? m[2] : "";
  for (var n = 2; n < 50; n++) { var essai = base + " (" + n + ")" + ext; if (!dossier.getFilesByName(essai).hasNext()) return essai; }
  return base + " (" + Date.now() + ")" + ext;
}

/**
 * Écrit une pièce dans Drive et l'ajoute à l'index. `description` (raison) est posée sur le fichier pour « À vérifier ».
 * `infosIndex.archive` est le dossier d'archive prévu après le passage par « Envoi Pennylane ». Renvoie le fichier créé.
 */
function rangerPiece(blob, nom, chemin, description, infosIndex) {
  var dossier = dossierDuChemin(chemin);
  // Type MIME d'après l'extension, jamais celui du mail (« application/others », « application/octet-stream » : Drive n'affiche pas le PDF)
  var copie = blob.copyBlob().setName(nomLibre(dossier, nom)), type = typeMimePour(nom);
  if (type) copie.setContentType(type);
  var fichier = dossier.createFile(copie);
  if (description) fichier.setDescription(description);
  var dansEnvoi = chemin[0] === CONFIG.dossiers.envoi, dansAttente = chemin[0] === CONFIG.dossiers.attente;
  indexAjouter({ fichierId: fichier.getId(), md5: infosIndex.md5, etablissement: infosIndex.etablissement, fournisseur: infosIndex.fournisseur,
                 numero: infosIndex.numero, date: infosIndex.date, montant: infosIndex.montant, nom: fichier.getName(), chemin: chemin.join("/"), archive: infosIndex.archive || "",
                 arriveEnvoi: dansEnvoi ? dateIso(new Date()) : "", arriveAttente: dansAttente ? dateIso(new Date()) : "" });
  return fichier;
}

/** Type MIME attendu d'après l'extension du nom (CONFIG.mimeParExtension), ou null */
function typeMimePour(nom) { return CONFIG.mimeParExtension[extensionDe(nom)] || null; }

/** Déplace un fichier vers un chemin (le fichier garde son identifiant Drive) et met l'index à jour */
function deplacerFichier(fichier, chemin) {
  var dossier = dossierDuChemin(chemin);
  if (fichier.getName() !== nomLibre(dossier, fichier.getName())) fichier.setName(nomLibre(dossier, fichier.getName()));
  fichier.moveTo(dossier);
  indexDeplacer(fichier.getId(), chemin.join("/"));
  return fichier;
}

/** Fichiers d'un dossier (sans sous-dossiers) plus vieux que `jours` : [{ fichier, chemin }] */
function fichiersAnciens(dossier, chemin, jours) {
  var out = [], limite = Date.now() - jours * 86400000, fs = dossier.getFiles();
  while (fs.hasNext()) { var f = fs.next(); if (f.getDateCreated().getTime() < limite) out.push({ fichier: f, chemin: chemin }); }
  return out;
}

/**
 * Fichiers de « Envoi Pennylane/<Établissement> » présents depuis plus de `jours` : [{ fichier, chemin, etablissement, depuis }].
 * L'âge se compte depuis l'ARRIVÉE dans Envoi (colonne « Dans Envoi depuis » de l'Index), jamais depuis la création du fichier :
 * un fichier déplacé à la main depuis « À vérifier » ou le transit, ou sans date d'arrivée dans l'Index, est daté du jour où il
 * est vu ici pour la première fois (et son chemin dans l'Index est mis à jour) ; un fichier inconnu de l'Index y est ajouté
 * d'après son nom. Ils ne sont donc jamais archivés avant que Pennylane ait eu le temps de les importer.
 */
function fichiersEnvoiAnciens(jours) {
  var out = [], limite = Date.now() - jours * 86400000, aujourdHui = dateIso(new Date()), idxF = null;
  indexCharger();
  CONFIG.etablissements.forEach(function(etab) {
    var chemin = CONFIG.dossiers.envoi + "/" + etab, fs = dossierEnvoi(etab).getFiles();
    while (fs.hasNext()) {
      var f = fs.next(), e = indexParId(f.getId()), depuis = null;
      if (!e) {
        // déposé à la main, inconnu de l'Index : on l'indexe aujourd'hui
        idxF = idxF || fournisseursIndex();
        var n = analyserNomFichier(f.getName()) || {}, fournisseur = n.fournisseur ? (nomCanonique(idxF, n.fournisseur) || n.fournisseur) : null;
        var archive = n.fournisseur && n.date ? [etab, fournisseur, n.date.slice(0, 4)].join("/") : "";
        indexAjouter({ fichierId: f.getId(), md5: md5De(f), etablissement: etab, fournisseur: fournisseur, numero: n.numero || null, date: n.date || dateIso(f.getDateCreated()),
                       montant: n.montant || null, nom: f.getName(), chemin: chemin, archive: archive, arriveEnvoi: aujourdHui });
        continue;
      }
      if (e.chemin !== chemin) { indexMarquerEnvoi(f.getId(), chemin, e.archive, new Date()); continue; }   // déplacé à la main : arrivé aujourd'hui
      // sans date d'arrivée connue (ligne d'avant la v4.6) : daté d'aujourd'hui, JAMAIS de la date de création du fichier
      // (un PDF créé le 23/09 et déposé à la main le 05/10 passait pour « dans Envoi depuis 13 jours » : Masse FACN012603733)
      if (!e.arriveEnvoi) { indexMarquerEnvoi(f.getId(), chemin, e.archive, new Date()); continue; }
      depuis = new Date(e.arriveEnvoi + "T12:00:00").getTime();
      if (depuis < limite) out.push({ fichier: f, chemin: chemin, etablissement: etab, depuis: depuis, entree: e });
    }
  });
  return out;
}

/**
 * Fichiers de « Attente e-facture/<Établissement> » (v4.7) : [{ fichier, chemin, etablissement, depuis, entree }], tous si `jours`
 * est absent, sinon ceux présents depuis plus de `jours`. Même mécanisme que fichiersEnvoiAnciens : l'âge se compte depuis
 * l'arrivée dans Attente (colonne « En attente depuis » de l'Index), jamais depuis la création du fichier ; un fichier déplacé à la
 * main, sans date d'arrivée ou inconnu de l'Index est daté du jour où il est vu ici pour la première fois. Le dossier n'est pas créé.
 */
function fichiersAttente(jours) {
  var out = [], limite = jours === undefined ? Infinity : Date.now() - jours * 86400000, aujourdHui = dateIso(new Date()), idxF = null;
  var itRacine = obtenirOuCreerDossier(null, CONFIG.dossierRacine).getFoldersByName(CONFIG.dossiers.attente);
  if (!itRacine.hasNext()) return out;
  var dossierAttente = itRacine.next();
  indexCharger();
  CONFIG.etablissements.forEach(function(etab) {
    var it = dossierAttente.getFoldersByName(etab);
    if (!it.hasNext()) return;
    var chemin = CONFIG.dossiers.attente + "/" + etab, fs = it.next().getFiles();
    while (fs.hasNext()) {
      var f = fs.next(), e = indexParId(f.getId());
      if (!e) {
        // déposé à la main, inconnu de l'Index : on l'indexe aujourd'hui
        idxF = idxF || fournisseursIndex();
        var n = analyserNomFichier(f.getName()) || {}, fournisseur = n.fournisseur ? (nomCanonique(idxF, n.fournisseur) || n.fournisseur) : null;
        var archive = n.fournisseur && n.date ? [etab, fournisseur, n.date.slice(0, 4)].join("/") : "";
        e = { fichierId: f.getId(), md5: md5De(f), etablissement: etab, fournisseur: fournisseur, numero: n.numero || null, date: n.date || dateIso(f.getDateCreated()),
              montant: n.montant || null, nom: f.getName(), chemin: chemin, archive: archive, arriveEnvoi: "", arriveAttente: aujourdHui };
        indexAjouter(e);
      } else if (e.chemin !== chemin || !e.arriveAttente) indexMarquerAttente(f.getId(), chemin, e.archive, new Date());   // arrivé aujourd'hui
      var depuis = new Date(e.arriveAttente + "T12:00:00").getTime();
      if (jours === undefined || depuis < limite) out.push({ fichier: f, chemin: chemin, etablissement: etab, depuis: depuis, entree: e });
    }
  });
  return out;
}

/** Empreinte MD5 d'un fichier Drive (lue par l'API), ou null */
function md5De(f) {
  try { return Drive.Files.get(f.getId(), { fields: "md5Checksum" }).md5Checksum || null; } catch (e) { Logger.log("MD5 illisible " + f.getName() + " : " + e); return null; }
}

/** Fichiers de « À vérifier » (et de l'ancien « _À vérifier ») plus vieux que `jours`, sous-dossiers compris */
function fichiersAVerifierAnciens(jours) {
  var racine = obtenirOuCreerDossier(null, CONFIG.dossierRacine), out = [], limite = Date.now() - jours * 86400000;
  [CONFIG.dossiers.aVerifier, CONFIG.dossiers.ancienAVerifier].forEach(function(nom) {
    var it = racine.getFoldersByName(nom);
    if (!it.hasNext()) return;
    (function parcourir(d, chemin) {
      var fs = d.getFiles();
      while (fs.hasNext()) { var f = fs.next(); if (f.getDateCreated().getTime() < limite) out.push({ fichier: f, chemin: chemin }); }
      var sd = d.getFolders();
      while (sd.hasNext()) { var s = sd.next(); parcourir(s, chemin + "/" + s.getName()); }
    })(it.next(), nom);
  });
  return out;
}

/** Parcourt récursivement un dossier : visite(fichier, chemin) ; renvoie false pour arrêter */
function parcourirDossier(dossier, chemin, visite) {
  var fs = dossier.getFiles();
  while (fs.hasNext()) { if (visite(fs.next(), chemin) === false) return false; }
  var sd = dossier.getFolders();
  while (sd.hasNext()) { var s = sd.next(); if (parcourirDossier(s, chemin + "/" + s.getName(), visite) === false) return false; }
  return true;
}

// ---------------------------------------------------------------- src/60_traitement.js

// ============================================================================
// Traitement : passe horaire (extraireFactures), rattrapage (simulation puis réel),
// archivage des envois Pennylane, alerte hebdomadaire, contrôle quotidien, déclencheurs.
//
// Pour chaque pièce jointe d'un message :
//   texte (OCR) -> analyserDocument -> decider -> anti-doublon -> rangement -> journal
// Un message n'est traité qu'une fois (onglet « Messages traités »), quel que soit le fil.
// v4.7 : une facture ou un avoir sûr est créé à plat dans « Attente e-facture/<Établissement> », que Pennylane ne surveille pas ;
// traiterAttenteEfacture (toutes les heures) l'archive directement si Pennylane l'a déjà reçu en facture électronique, sinon
// le déplace dans « Envoi Pennylane/<Établissement> » après 3 jours. Un ticket sûr va directement dans Envoi.
// Après 3 jours dans Envoi, archiverEnvoisPennylane déplace le fichier dans <Établissement>/<Fournisseur>/<Année> (même identifiant Drive).
//
// Sûreté (v4.6) : un verrou (LockService) par point d'entrée ; Index, Journal et Messages traités sont écrits
// après CHAQUE message ; la limite de temps est vérifiée avant chaque pièce. Si Apps Script coupe l'exécution,
// les pièces déjà rangées sont dans l'Index : la passe suivante les voit en doublon, jamais en double.
// ============================================================================

var DATE_RATTRAPAGE = "2026-07-01";

/**
 * Exécute `fn` sous le verrou du script : deux exécutions simultanées (déclencheur horaire + lancement à la main)
 * ne s'écrasent plus leurs lignes. Si le verrou n'est pas obtenu en 30 s, on abandonne proprement (relancé à l'heure suivante).
 */
function avecVerrou(nom, fn) {
  var verrou = null;
  try { verrou = LockService.getScriptLock(); } catch (e) { Logger.log("LockService indisponible (" + e + ") : exécution sans verrou"); }
  if (verrou && !verrou.tryLock(30000)) { Logger.log("ABANDON " + nom + " : une autre exécution est en cours"); return null; }
  try { return fn(); } finally { if (verrou) { try { verrou.releaseLock(); } catch (e2) {} } }
}

/**
 * Passe horaire. Point de départ : la dernière passe TERMINÉE (curseur) moins 24 h de marge, sinon les 72 dernières heures.
 * Après plus de 3 jours d'arrêt, rien n'est perdu : le curseur recule jusqu'à la dernière passe réussie.
 */
function extraireFactures() {
  return avecVerrou("extraireFactures", function() {
    var depart = new Date(), curseur = curseurPasseLire();
    var depuis = new Date(depart.getTime() - CONFIG.fenetreHeures * 3600000);
    if (curseur) { var cMarge = new Date(curseur.getTime() - CONFIG.curseurMargeHeures * 3600000); if (cMarge < depuis) depuis = cMarge; }
    var stats = traiterMessages({ depuis: depuis, simulation: false, cleReprise: "passe" });
    if (stats && stats.termine) curseurPasseEcrire(depart);
    return stats;
  });
}

/** Rattrapage en SIMULATION : rien n'est écrit dans Drive, le rapport va dans l'onglet « Simulation » du journal */
function rattrapage(dateDebut) {
  return avecVerrou("rattrapage", function() {
    return traiterMessages({ depuis: lireDateArgument(dateDebut), simulation: true, cleReprise: "rattrapage-simulation", transit: true, rattrapage: true });
  });
}

/**
 * Rattrapage RÉEL, à lancer seulement après validation du rapport de simulation par Paul.
 * Il n'écrit JAMAIS dans « Envoi Pennylane » : les factures sûres vont dans « Rattrapage à valider/<Établissement> »,
 * que Pennylane ne surveille pas. Claude (Cowork) compare chaque fichier à Pennylane (numéro, montant, date) et ne déplace
 * vers « Envoi Pennylane » que les absents ; l'archivage automatique suit ensuite grâce à l'index.
 */
function rattrapageReel(dateDebut) {
  return avecVerrou("rattrapageReel", function() {
    return traiterMessages({ depuis: lireDateArgument(dateDebut), simulation: false, cleReprise: "rattrapage-reel", transit: true, rattrapage: true });
  });
}

// L'éditeur Apps Script ne passe pas d'argument : raccourcis depuis le 01/07/2026
function rattrapageDepuisJuillet() { return rattrapage(DATE_RATTRAPAGE); }
function rattrapageReelDepuisJuillet() { return rattrapageReel(DATE_RATTRAPAGE); }

function lireDateArgument(d) {
  if (d instanceof Date) return d;
  var m = String(d || DATE_RATTRAPAGE).match(/^(\d{4})-(\d{2})-(\d{2})/);
  return new Date(+m[1], +m[2] - 1, +m[3]);
}

/**
 * Cœur du traitement. opts : { depuis: Date, simulation: bool, cleReprise: string, transit, rattrapage }
 * S'arrête avant la limite de 6 min et mémorise où reprendre (PropertiesService) ; relancer jusqu'à « TERMINÉ ».
 */
function traiterMessages(opts) {
  var debut = Date.now();
  var props = PropertiesService.getScriptProperties();
  var cle = "reprise." + opts.cleReprise + "." + Utilities.formatDate(opts.depuis, "Europe/Paris", "yyyyMMdd");
  var position = Number(props.getProperty(cle) || 0);
  if (opts.simulation && position === 0) journalViderSimulation();
  var traites = journalMessagesTraites();
  // En simulation on travaille sur une copie de l'index : les pièces « rangées » virtuellement ne doivent pas rester en mémoire
  var index = opts.simulation ? Object.assign({}, indexCharger()) : indexCharger();
  var idxFournisseurs = fournisseursIndex();
  var stats = { messages: 0, deja: 0, ignores: 0, pieces: 0, ecartees: 0, envoi: 0, attente: 0, transit: 0, hors_pennylane: 0, perso: 0, interne: 0, a_verifier: 0, journal: 0, doublons: 0, corps: 0, inconnus: 0, quota: 0, termine: false };

  var st = parcourirMessages(requeteGmail(opts.depuis), function(message, fil) {
    if (Date.now() - debut > CONFIG.limiteMs) return false;
    if (message.getDate() < opts.depuis) return true;
    var id = message.getId();
    if (!opts.simulation && traites[id]) { stats.deja++; return true; }
    if (!messageRecevable(message)) { stats.ignores++; return true; }
    stats.messages++;
    try {
      var fini = traiterMessage(message, fil, opts, index, idxFournisseurs, stats, debut);
      if (!fini) {
        // limite de temps atteinte au milieu des pièces : ce qui est rangé est dans l'Index (doublon à la reprise), le message n'est pas marqué traité
        stats.messages--;
        journalVider();
        return false;
      }
      if (!opts.simulation) journalMarquerTraite(id, "reel");
    } catch (e) {
      if (e && e.name === "ErreurOcrQuota") {
        // Quota OCR : le message n'est pas marqué traité, la passe s'arrête ici et reprendra au prochain lancement
        stats.quota++;
        Logger.log("QUOTA OCR : " + e.message + " — message " + id + " (" + message.getSubject() + ") sera repris");
        journalVider();
        return false;
      }
      Logger.log("ERREUR message " + id + " (" + message.getSubject() + ") : " + e);
      journalAjouter({ dateMail: dateIso(message.getDate()), expediteur: message.getFrom(), objet: message.getSubject(), destination: "erreur", raison: String(e),
                       lienMail: lienMail(message), messageId: id }, opts.simulation);
    }
    // Index, Journal et Messages traités écrits après chaque message (réel) ; par lots de 20 en simulation
    if (!opts.simulation || stats.messages % 20 === 0) journalVider();
    return true;
  }, position);

  journalVider();
  fournisseursVider();
  var resume = (opts.simulation ? "[SIMULATION] " : "") + "messages examinés : " + stats.messages + " (déjà traités : " + stats.deja + ", ignorés : " + stats.ignores + ") — pièces : " + stats.pieces
    + " (écartées : " + stats.ecartees + ") — vers Pennylane : " + stats.envoi + ", en attente e-facture : " + stats.attente + (opts.transit ? ", en transit (Rattrapage à valider) : " + stats.transit : "") + ", hors Pennylane : " + stats.hors_pennylane + ", perso : " + stats.perso + ", factures internes : " + stats.interne + ", à vérifier : " + stats.a_verifier + " (dont fournisseurs inconnus : " + stats.inconnus + "), journal seul : " + stats.journal
    + ", doublons : " + stats.doublons + ", factures dans le corps du mail : " + stats.corps;
  if (st.arret) { props.setProperty(cle, String(st.position)); Logger.log(resume); Logger.log((stats.quota ? "ARRÊT SUR QUOTA OCR — " : "PAS FINI — ") + "relancer la même fonction (reprise au fil n° " + st.position + ")"); }
  else { props.deleteProperty(cle); stats.termine = true; Logger.log(resume); Logger.log("TERMINÉ"); }
  return stats;
}

function lienMail(message) { return "https://mail.google.com/mail/u/0/#all/" + message.getId(); }

/**
 * Traite un message : chaque pièce jointe, ou le corps du mail s'il ressemble à une facture sans pièce jointe.
 * Renvoie false si la limite de temps est atteinte avant une pièce (le message sera repris).
 */
function traiterMessage(message, fil, opts, index, idxFournisseurs, stats, debut) {
  var tri = trierPieces(message), pieces = tri.gardees;
  var base = { dateMail: dateIso(message.getDate()), expediteur: message.getFrom(), recuSur: adresseReception(message), objet: message.getSubject(),
               lienMail: lienMail(message), messageId: message.getId() };
  // Pièces écartées (zip, p7m, sans extension ni type connu…) : une trace dans le journal, jamais silencieusement
  tri.ecartees.forEach(function(x) {
    stats.ecartees++;
    journalAjouter(Object.assign({}, base, { piece: x.nom, type: "?", destination: "ignoree", raison: x.raison }), opts.simulation);
  });
  if (!pieces.length) {
    if (corpsRessembleAUneFacture(message)) {
      stats.corps++;
      journalAjouter(Object.assign({}, base, { piece: "(corps du mail)", type: "facture ?", destination: "corps_mail",
        raison: "facture dans le corps du mail, sans pièce jointe : à télécharger à la main" }), opts.simulation);
    }
    return true;
  }
  // Factur-X : un PDF et son XML dans le même mail -> le PDF est rangé, l'XML est seulement journalisé
  var aUnPdf = pieces.some(function(p) { return extensionDe(p.getName()) === "pdf"; });
  for (var i = 0; i < pieces.length; i++) {
    if (debut && Date.now() - debut > CONFIG.limiteMs) return false;
    var p = pieces[i], ext = extensionDe(p.getName());
    stats.pieces++;
    if (ext === "xml" && aUnPdf) {
      stats.journal++;
      journalAjouter(Object.assign({}, base, { piece: p.getName(), type: "facturx", destination: "journal", raison: "Factur-X : XML joint au PDF, seul le PDF est rangé" }), opts.simulation);
      continue;
    }
    var md5 = md5Blob(p);
    if (opts.rattrapage && ext !== "xml") Utilities.sleep(CONFIG.ocrPauseRattrapageMs);   // ménage le quota OCR de Drive
    var texte = lireTexte(p, ext);
    var a = analyserDocument({ idx: idxFournisseurs, texte: texte, from: message.getFrom(), subject: message.getSubject(), nomPiece: p.getName(), dateMail: base.dateMail,
                               extension: "." + (ext === "jpeg" ? "jpg" : ext), recuSur: base.recuSur });
    if (!a.texteLu && derniereErreurOcr()) a.raisons = a.raisons.map(function(r) { return r === "texte illisible (OCR)" ? "texte illisible (OCR : " + derniereErreurOcr() + ")" : r; });
    var d = decider(a);
    // Rattrapage : jamais directement dans Envoi Pennylane ni dans Attente e-facture, mais dans le dossier de transit « Rattrapage à valider »
    if (opts.transit && (d.destination === "envoi" || d.destination === "attente")) { d.destination = "transit"; d.chemin = [CONFIG.dossiers.transit, a.etablissement]; }
    var ligne = Object.assign({}, base, { piece: p.getName(), type: a.type, etablissement: a.etablissement ? a.etablissement + (a.sourceEtablissement === "liste" ? " (liste)" : a.sourceEtablissement === "réception" ? " (réception)" : "") : "",
      fournisseur: a.fournisseur || (a.fournisseurPropose ? a.fournisseurPropose + " ?" : ""),
      numero: a.numero, dateFacture: a.date, montant: a.montant, destination: d.destination, chemin: d.chemin.join("/"), raison: d.raison });
    if (a.sourceFournisseur === "inconnu" && a.type !== "autre") {
      // (une plateforme de facturation — source « plateforme » — ne donne jamais lieu à une ligne « à compléter »)
      stats.inconnus++;
      fournisseursProposer({ from: message.getFrom(), subject: message.getSubject(), texte: texte });
    } else if (a.sourceFournisseur === "plateforme") stats.inconnus++;
    var doublon = trouverDoublon(index, a, md5);
    if (doublon) {
      stats.doublons++;
      ligne.destination = "doublon";
      ligne.raison = "déjà rangé : " + (doublon.chemin ? doublon.chemin + "/" : "") + doublon.nom;
      ligne.lienFichier = doublon.fichierId ? "https://drive.google.com/file/d/" + doublon.fichierId + "/view" : "";
    } else if (d.destination === "journal") {
      stats.journal++;
    } else {
      stats[d.destination]++;
      var infos = { md5: md5, etablissement: a.etablissement, fournisseur: a.fournisseur, numero: a.numero, date: a.date || a.dateSecours, montant: a.montant, nom: a.nom, fichierId: "",
                    archive: d.archive.join("/"), type: a.type };
      if (opts.simulation) {
        indexInserer(index, infos);   // pour repérer les doublons à l'intérieur même de la simulation
        ligne.chemin = d.chemin.join("/") + "/" + a.nom + (d.archive.length && d.destination !== "hors_pennylane" && d.destination !== "perso" && d.destination !== "interne" ? "  -> archive " + d.archive.join("/") : "");
      } else {
        var description = d.destination === "a_verifier" ? "À vérifier : " + d.raison + " — mail : " + base.lienMail : "";
        var fichier = rangerPiece(p, a.nom, d.chemin, description, infos);
        ligne.lienFichier = fichier.getUrl();
        ligne.chemin = d.chemin.join("/") + "/" + fichier.getName();
      }
    }
    journalAjouter(ligne, opts.simulation);
  }
  if (!opts.simulation) { try { fil.addLabel(etiquetteTraite()); } catch (e) { Logger.log("Libellé non posé : " + e); } }
  return true;
}

/**
 * Déplace vers l'archive <Établissement>/<Fournisseur>/<Année> les fichiers présents depuis plus de 3 jours dans « Envoi Pennylane »
 * (le fichier garde son identifiant Drive). L'âge se compte depuis l'arrivée dans Envoi (Index), un fichier déplacé à la main y
 * reste donc 3 jours pleins. Avant de déplacer, l'API Pennylane confirme que la facture est importée (45_pennylane.js) : sinon
 * le fichier reste dans Envoi (journal « envoi_attente », description du fichier), et le mail du lundi le signale après 7 jours.
 * Le dossier d'archive vient de l'index, sinon du nom du fichier. Un fichier qui ne peut pas être archivé est laissé en place
 * et signalé (journal, mail hebdomadaire) ; une erreur sur un fichier n'arrête pas les autres.
 */
function archiverEnvoisPennylane() {
  return avecVerrou("archiverEnvoisPennylane", function() {
    var idxF = fournisseursIndex(), st = { archives: 0, bloques: 0, nonImportes: 0, erreurs: 0 }, sansJeton = {};
    fichiersEnvoiAnciens(CONFIG.archiveApresJours).forEach(function(x) {
      var f = x.fichier;
      try {
        var e = indexParId(f.getId()), chemin = null, raison = "", n = analyserNomFichier(f.getName());
        if (e && e.archive) chemin = e.archive.split("/");
        else {
          var fournisseur = n && n.fournisseur ? nomCanonique(idxF, n.fournisseur) : null;
          if (n && fournisseur) chemin = [x.etablissement, fournisseur, n.date.slice(0, 4)];
          else raison = n ? "fournisseur « " + n.fournisseur + " » absent de la liste de référence" : "nom de fichier non reconnu";
        }
        // Pennylane a-t-il importé la facture ? (même numéro, ou même fournisseur, date et montant) Sinon elle reste dans Envoi.
        if (chemin) {
          var infos = { numero: e && e.numero || (n && n.numero) || null, date: e && e.date || (n && n.date) || null, montant: e && e.montant || (n && n.montant) || null, nom: f.getName(),
                        fournisseurId: pennylaneIdFournisseur(idxF, e && e.fournisseur || chemin[1], x.etablissement) };
          var importe = pennylaneFactureExiste(x.etablissement, infos);
          if (importe === null && !pennylaneJeton(x.etablissement)) {
            if (!sansJeton[x.etablissement]) { sansJeton[x.etablissement] = true; journalAvertir("Pas de jeton Pennylane pour " + x.etablissement + " (propriété du script « pennylane.token." + x.etablissement + " ») : archivage sans vérification"); }
          } else if (importe !== true) {
            st.nonImportes++;
            var motif = importe === false ? "pas encore importé par Pennylane" : "vérification Pennylane impossible";
            f.setDescription(motif + " (vérifié le " + Utilities.formatDate(new Date(), "Europe/Paris", "dd/MM/yyyy") + ")");
            journalAjouter({ piece: f.getName(), destination: "envoi_attente", chemin: x.chemin + "/" + f.getName(), lienFichier: f.getUrl(), raison: motif + " : laissé dans Envoi Pennylane" }, false);
            chemin = null; raison = "";
          }
        }
        if (chemin) {
          deplacerFichier(f, chemin);
          st.archives++;
          journalAjouter({ piece: f.getName(), destination: "archive", chemin: chemin.join("/") + "/" + f.getName(), lienFichier: f.getUrl(), raison: "déplacé depuis " + x.chemin }, false);
        } else {
          st.bloques++;
          journalAjouter({ piece: f.getName(), destination: "envoi_bloque", chemin: x.chemin + "/" + f.getName(), lienFichier: f.getUrl(), raison: raison }, false);
        }
      } catch (err) {
        st.erreurs++;
        Logger.log("Archivage impossible " + f.getName() + " : " + err);
        journalAjouter({ piece: f.getName(), destination: "erreur", chemin: x.chemin + "/" + f.getName(), lienFichier: f.getUrl(), raison: "archivage : " + err }, false);
      }
    });
    journalVider();
    Logger.log("Archivés : " + st.archives + ", restés dans Envoi Pennylane faute de dossier d'archive : " + st.bloques + ", pas encore importés par Pennylane : " + st.nonImportes + ", erreurs : " + st.erreurs);
    return st;
  });
}

/**
 * Attente e-facture (v4.7), toutes les heures. Les fournisseurs envoient maintenant des factures électroniques directement dans
 * Pennylane : une facture lue dans un mail n'est envoyée (déplacée dans « Envoi Pennylane ») que si Pennylane ne l'a pas déjà.
 * Pour chaque fichier de « Attente e-facture/<Établissement> », l'API Pennylane est interrogée en comparaison stricte
 * (pennylaneFactureExiste, 45_pennylane.js) :
 *   - true  : déjà dans Pennylane -> archivé directement dans le dossier d'archive prévu, rien n'est envoyé (journal « deja_pennylane ») ;
 *   - false : depuis au moins 3 jours -> déplacé dans Envoi Pennylane (journal « envoye_pennylane »), archiverEnvoisPennylane prend
 *             la suite ; depuis moins de 3 jours -> on attend, la passe suivante revérifie (la facture électronique peut arriver le jour 2) ;
 *   - null  : vérification impossible (jeton absent, API en panne) -> JAMAIS envoyé, le fichier reste (journal « attente_verification »,
 *             une ligne par fichier et par jour) ; le mail du lundi le signale après 7 jours.
 * Chaque fichier est traité indépendamment et l'Index est mis à jour après chaque déplacement : une coupure ne perd rien.
 */
function traiterAttenteEfacture() {
  return avecVerrou("traiterAttenteEfacture", function() {
    var debut = Date.now(), idxF = fournisseursIndex(), aujourdHui = Utilities.formatDate(new Date(), "Europe/Paris", "dd/MM/yyyy");
    var st = { vus: 0, dejaPennylane: 0, envoyes: 0, enAttente: 0, verificationImpossible: 0, bloques: 0, erreurs: 0, arret: false };
    var limite = Date.now() - CONFIG.attenteEfactureJours * 86400000;
    fichiersAttente().forEach(function(x) {
      if (st.arret) return;
      if (Date.now() - debut > CONFIG.limiteMs) { st.arret = true; return; }
      var f = x.fichier, e = x.entree;
      st.vus++;
      try {
        var n = analyserNomFichier(f.getName()) || {}, fournisseur = e.fournisseur || (n.fournisseur ? nomCanonique(idxF, n.fournisseur) || n.fournisseur : null);
        var archive = e.archive ? e.archive.split("/") : (fournisseur && (e.date || n.date) ? [x.etablissement, fournisseur, String(e.date || n.date).slice(0, 4)] : null);
        var infos = { numero: e.numero || n.numero || null, date: e.date || n.date || null, montant: e.montant || n.montant || null, nom: f.getName(),
                      fournisseurId: pennylaneIdFournisseur(idxF, fournisseur, x.etablissement), noms: pennylaneNomsFournisseur(idxF, fournisseur), strict: true };
        var existe = pennylaneFactureExiste(x.etablissement, infos);
        if (existe === true) {
          if (!archive) {
            // ne devrait pas arriver (l'archive est prévue au rangement) : on ne l'envoie pas, on le signale
            st.bloques++;
            f.setDescription("déjà dans Pennylane, mais dossier d'archive inconnu : à ranger à la main (vérifié le " + aujourdHui + ")");
            journalAjouter({ piece: f.getName(), destination: "attente_bloque", chemin: x.chemin + "/" + f.getName(), lienFichier: f.getUrl(), raison: "déjà dans Pennylane, dossier d'archive inconnu" }, false);
          } else {
            f.setDescription("déjà dans Pennylane (facture électronique), archivé sans envoi le " + aujourdHui);
            deplacerFichier(f, archive);
            st.dejaPennylane++;
            journalAjouter({ piece: f.getName(), etablissement: x.etablissement, fournisseur: fournisseur || "", numero: infos.numero || "", dateFacture: infos.date || "", montant: infos.montant || "",
                             destination: "deja_pennylane", chemin: archive.join("/") + "/" + f.getName(), lienFichier: f.getUrl(), raison: "déjà dans Pennylane : archivé sans envoi (depuis " + x.chemin + ")" }, false);
          }
        } else if (existe === false && x.depuis < limite) {
          var cheminEnvoi = [CONFIG.dossiers.envoi, x.etablissement];
          f.setDescription("absent de Pennylane après " + CONFIG.attenteEfactureJours + " jours : envoyé le " + aujourdHui);
          deplacerFichier(f, cheminEnvoi);
          indexMarquerEnvoi(f.getId(), cheminEnvoi.join("/"), archive ? archive.join("/") : "", new Date());
          st.envoyes++;
          journalAjouter({ piece: f.getName(), etablissement: x.etablissement, fournisseur: fournisseur || "", numero: infos.numero || "", dateFacture: infos.date || "", montant: infos.montant || "",
                           destination: "envoye_pennylane", chemin: cheminEnvoi.join("/") + "/" + f.getName(), lienFichier: f.getUrl(), raison: "absent de Pennylane après " + CONFIG.attenteEfactureJours + " jours d'attente" }, false);
        } else if (existe === false) {
          st.enAttente++;
        } else {
          // vérification impossible : on n'envoie jamais ; une ligne de journal par fichier et par jour (pas toutes les heures)
          st.verificationImpossible++;
          var motif = pennylaneJeton(x.etablissement) ? "API Pennylane injoignable" : "pas de jeton Pennylane (propriété « pennylane.token." + x.etablissement + " »)";
          var description = "vérification Pennylane impossible (" + motif + ") le " + aujourdHui + " : laissé en attente, jamais envoyé sans vérification";
          if (f.getDescription() !== description) {
            f.setDescription(description);
            journalAjouter({ piece: f.getName(), destination: "attente_verification", chemin: x.chemin + "/" + f.getName(), lienFichier: f.getUrl(), raison: "vérification impossible (" + motif + ") : laissé dans " + CONFIG.dossiers.attente }, false);
          }
        }
      } catch (err) {
        st.erreurs++;
        Logger.log("Attente e-facture : erreur sur " + f.getName() + " : " + err);
        journalAjouter({ piece: f.getName(), destination: "erreur", chemin: x.chemin + "/" + f.getName(), lienFichier: f.getUrl(), raison: "attente e-facture : " + err }, false);
      }
      journalVider();   // après chaque fichier : une coupure ne perd aucune ligne
    });
    journalVider();
    Logger.log("Attente e-facture : fichiers vus " + st.vus + ", déjà dans Pennylane (archivés sans envoi) " + st.dejaPennylane + ", envoyés " + st.envoyes
      + ", en attente " + st.enAttente + ", vérification impossible " + st.verificationImpossible + ", bloqués " + st.bloques + ", erreurs " + st.erreurs + (st.arret ? " — PAS FINI" : ""));
    return st;
  });
}

/**
 * Alerte hebdomadaire (lundi 8 h) : fichiers de « À vérifier » de plus de 3 jours, fichiers restés plus de 7 jours
 * dans « Envoi Pennylane » et (v4.7) dans « Attente e-facture » -> mail récapitulatif à Paul. Rien à signaler : pas de mail.
 */
function alerteHebdo() {
  var aVerifier = fichiersAVerifierAnciens(CONFIG.alerteAgeJours);
  var envois = fichiersEnvoiAnciens(CONFIG.envoiAlerteJours);
  var attentes = fichiersAttente(CONFIG.attenteAlerteJours);
  var corps7j = journalLignesRecentes(7).filter(function(l) { return l.destination === "corps_mail"; });
  if (!aVerifier.length && !envois.length && !attentes.length && !corps7j.length) { Logger.log("Rien à signaler"); return 0; }
  var decrire = function(x) {
    return "- " + x.chemin + "/" + x.fichier.getName() + " (" + Utilities.formatDate(x.fichier.getDateCreated(), "Europe/Paris", "dd/MM") + ")\n  "
      + (x.fichier.getDescription() || "") + "\n  " + x.fichier.getUrl();
  };
  var corps = "Bonjour Paul,\n\n";
  if (aVerifier.length) {
    corps += aVerifier.length + " document(s) attendent dans « Factures iFratelli/" + CONFIG.dossiers.aVerifier + " » depuis plus de " + CONFIG.alerteAgeJours + " jours :\n\n" + aVerifier.map(decrire).join("\n\n")
      + "\n\nPour chacun : s'il s'agit d'une vraie facture, la déplacer dans « " + CONFIG.dossiers.attente + "/<Établissement> » (elle sera comparée à Pennylane, envoyée si elle y manque, puis archivée automatiquement ; un ticket : directement dans « Envoi Pennylane/<Établissement> »), sinon la laisser ou la mettre à la corbeille. "
      + "Si le fournisseur manque, compléter sa ligne dans « " + CONFIG.fournisseursNom + " ».\n\n";
  }
  if (envois.length) {
    corps += envois.length + " fichier(s) sont restés plus de " + CONFIG.envoiAlerteJours + " jours dans « Envoi Pennylane » sans pouvoir être archivés :\n\n" + envois.map(decrire).join("\n\n") + "\n\n";
    envois.forEach(function(x) { journalAjouter({ piece: x.fichier.getName(), destination: "envoi_bloque", chemin: x.chemin + "/" + x.fichier.getName(), lienFichier: x.fichier.getUrl(), raison: "plus de " + CONFIG.envoiAlerteJours + " jours dans Envoi Pennylane" }, false); });
  }
  if (attentes.length) {
    corps += attentes.length + " facture(s) sont restées plus de " + CONFIG.attenteAlerteJours + " jours dans « " + CONFIG.dossiers.attente + " » (vérification Pennylane impossible : jeton, API) :\n\n"
      + attentes.map(decrire).join("\n\n") + "\n\nElles ne partent jamais vers Pennylane sans vérification : contrôler le jeton Pennylane de l'établissement, "
      + "ou vérifier à la main dans Pennylane puis déplacer le fichier dans « Envoi Pennylane/<Établissement> » s'il y manque.\n\n";
    attentes.forEach(function(x) { journalAjouter({ piece: x.fichier.getName(), destination: "attente_bloque", chemin: x.chemin + "/" + x.fichier.getName(), lienFichier: x.fichier.getUrl(), raison: "plus de " + CONFIG.attenteAlerteJours + " jours dans " + CONFIG.dossiers.attente }, false); });
  }
  journalVider();
  if (corps7j.length) {
    corps += "Factures reçues dans le corps d'un mail, sans pièce jointe, ces 7 derniers jours (" + corps7j.length + ") — à télécharger depuis l'espace client si besoin :\n\n"
      + corps7j.map(function(l) { return "- " + l.dateMail + " " + l.expediteur + " : " + l.objet + "\n  " + l.lienMail; }).join("\n") + "\n\n";
  }
  MailApp.sendEmail({ to: CONFIG.alerteDestinataire, subject: "Factures : " + (aVerifier.length + envois.length + attentes.length) + " document(s) à regarder" + (corps7j.length ? ", " + corps7j.length + " mail(s) sans pièce jointe" : ""), body: corps });
  Logger.log("Alerte envoyée : " + aVerifier.length + " à vérifier, " + envois.length + " bloqués dans Envoi Pennylane, " + attentes.length + " bloqués dans " + CONFIG.dossiers.attente + ", " + corps7j.length + " factures dans le corps d'un mail");
  return aVerifier.length + envois.length + attentes.length;
}

/** Ancien nom, conservé pour le déclencheur existant */
function alerteAVerifier() { return alerteHebdo(); }

/**
 * Contrôle quotidien (7 h) : si la dernière passe horaire TERMINÉE date de plus de 24 h (déclencheur cassé, quota, autorisation
 * expirée…), un mail part à Paul. Renvoie l'âge du curseur en heures (ou null sans curseur).
 */
function controlerPasses() {
  var curseur = curseurPasseLire();
  var heures = curseur ? (Date.now() - curseur.getTime()) / 3600000 : null;
  if (curseur && heures <= CONFIG.passeAlerteHeures) { Logger.log("Dernière passe terminée il y a " + Math.round(heures) + " h : rien à signaler"); return heures; }
  var corps = "Bonjour Paul,\n\n" + (curseur ? "la dernière passe horaire terminée (extraireFactures) date de " + Utilities.formatDate(curseur, "Europe/Paris", "dd/MM/yyyy HH:mm") + ", soit plus de " + CONFIG.passeAlerteHeures + " heures."
    : "aucune passe horaire (extraireFactures) n'a encore été terminée.")
    + "\n\nÀ regarder dans l'éditeur Apps Script : « Exécutions » (erreurs, quota OCR, autorisations), puis relancer extraireFactures à la main.\n";
  MailApp.sendEmail({ to: CONFIG.alerteDestinataire, subject: "Factures : la passe horaire ne tourne plus", body: corps });
  Logger.log("Alerte envoyée : passe horaire en retard");
  return heures;
}

/** Déclencheurs : extraireFactures et traiterAttenteEfacture (v4.7) toutes les heures, archiverEnvoisPennylane chaque nuit, controlerPasses chaque matin, alerteHebdo le lundi. À lancer une fois après `clasp push`. */
function installerDeclencheurs() {
  ScriptApp.getProjectTriggers().forEach(function(t) {
    if (["extraireFactures", "traiterAttenteEfacture", "alerteAVerifier", "alerteHebdo", "archiverEnvoisPennylane", "controlerPasses"].indexOf(t.getHandlerFunction()) !== -1) ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger("extraireFactures").timeBased().everyHours(1).create();
  ScriptApp.newTrigger("traiterAttenteEfacture").timeBased().everyHours(1).create();
  ScriptApp.newTrigger("archiverEnvoisPennylane").timeBased().everyDays(1).atHour(5).create();
  ScriptApp.newTrigger("controlerPasses").timeBased().everyDays(1).atHour(7).create();
  ScriptApp.newTrigger("alerteHebdo").timeBased().onWeekDay(ScriptApp.WeekDay.MONDAY).atHour(8).create();
  Logger.log("Déclencheurs installés : extraireFactures et traiterAttenteEfacture (toutes les heures), archiverEnvoisPennylane (chaque nuit à 5 h), controlerPasses (chaque matin à 7 h), alerteHebdo (lundi 8 h)");
}

/** Oublie la position de reprise d'un rattrapage (pour recommencer une simulation de zéro) */
function reinitialiserReprises() {
  var props = PropertiesService.getScriptProperties();
  props.getKeys().forEach(function(k) { if (k.indexOf("reprise.") === 0) props.deleteProperty(k); });
  Logger.log("Positions de reprise effacées");
}

// ---------------------------------------------------------------- src/70_outils.js

// ============================================================================
// Outils à lancer à la main depuis l'éditeur Apps Script :
//   indexerExistant, reindexerArchive, ocrDump, analyserMessage,
//   reorganiserArchive (simulation) / reorganiserArchiveReel, renommerArchive / renommerArchiveReel,
//   reparerTypesFichiers (simulation) / reparerTypesFichiersReel, deplacerJournauxDeCloture.
// (rattrapageBascule, dont les copies n'étaient pas indexées, a été retiré en v4.6 : la bascule est faite.)
// ============================================================================

/**
 * Indexe les fichiers déjà rangés (Envoi Pennylane, Attente e-facture, Rattrapage à valider, Bello Mio, Piccola Mia, _Hors Pennylane, À vérifier) dans
 * l'onglet « Index » du journal : empreinte MD5 (lue dans Drive), établissement, fournisseur (nom de la liste de référence),
 * numéro, date, montant tirés du nom normalisé, archive prévue (Envoi, Attente e-facture et transit), dates d'arrivée dans Envoi et
 * dans Attente e-facture (celles de l'ancien Index, sinon le jour de l'indexation : jamais la date de création du fichier).
 * Les fichiers déjà dans l'Index ne sont pas relus. À lancer AVANT le premier rattrapage. Relancer jusqu'à « TERMINÉ ».
 */
function indexerExistant() { return avecVerrou("indexerExistant", function() { return indexerDossiers(false); }); }

/**
 * Reconstruit l'Index à partir du Drive réel : l'onglet est vidé au premier appel, puis rempli ; relancer jusqu'à « TERMINÉ »
 * (les fichiers déjà réindexés ne sont pas relus). Répare les chemins périmés (journaux de clôture, fichiers déplacés à la main),
 * les fournisseurs restés à l'ancien nom (« Wanadoo », « Esker »), les numéros convertis en nombres par le Sheet.
 */
function reindexerArchive() { return avecVerrou("reindexerArchive", function() { return indexerDossiers(true); }); }

function indexerDossiers(reconstruire) {
  var debut = Date.now(), racine = obtenirOuCreerDossier(null, CONFIG.dossierRacine), idxF = fournisseursIndex();
  var props = PropertiesService.getScriptProperties(), cleEnCours = "reindex.encours";
  var st = { vus: 0, ajoutes: 0, arret: false };
  // 1) lecture du Drive d'abord (liste des fichiers et de leurs chemins) : l'Index n'est vidé que si elle a réussi
  var fichiers = [];
  var lister = function(f, chemin) { fichiers.push({ f: f, chemin: chemin }); return true; };
  CONFIG.etablissements.forEach(function(etab) { parcourirDossier(dossierEnvoi(etab), CONFIG.dossiers.envoi + "/" + etab, lister); });
  var tetes = [CONFIG.dossiers.attente, CONFIG.dossiers.transit].concat(CONFIG.etablissements, [CONFIG.dossiers.horsPennylane, CONFIG.dossiers.aVerifier, CONFIG.dossiers.ancienAVerifier]);
  tetes.forEach(function(tete) { var it = racine.getFoldersByName(tete); if (it.hasNext()) parcourirDossier(it.next(), tete, lister); });
  // Dates d'arrivée dans Envoi de l'ancien Index : reprises à l'identique (jamais la date de création du fichier) ; gardées dans
  // une propriété le temps de la reconstruction (plusieurs lancements) ; un fichier d'Envoi sans date connue est daté d'aujourd'hui
  var cleArrivees = "reindex.arrivees", arrivees = {}, aujourdHui = dateIso(new Date());
  // idem pour les dates d'arrivée dans Attente e-facture (v4.7)
  var cleAttentes = "reindex.attentes", attentes = {};
  try {
    if (reconstruire && !props.getProperty(cleEnCours)) {
      var ancien = indexCharger();
      for (var id in _journal.parId) {
        if (_journal.parId[id].arriveEnvoi) arrivees[id] = _journal.parId[id].arriveEnvoi;
        if (_journal.parId[id].arriveAttente) attentes[id] = _journal.parId[id].arriveAttente;
      }
      try { props.setProperty(cleArrivees, JSON.stringify(arrivees)); } catch (eProp) { Logger.log("Dates d'arrivée non mémorisées (" + eProp + ") : les fichiers d'Envoi seront datés d'aujourd'hui"); }
      try { props.setProperty(cleAttentes, JSON.stringify(attentes)); } catch (eProp2) { Logger.log("Dates d'attente non mémorisées (" + eProp2 + ") : les fichiers d'Attente e-facture seront datés d'aujourd'hui"); }
      indexVider(); props.setProperty(cleEnCours, "1"); Logger.log("Index vidé : reconstruction depuis le Drive (" + fichiers.length + " fichiers, " + Object.keys(arrivees).length + " dates d'arrivée gardées)");
    } else if (reconstruire) {
      try { arrivees = JSON.parse(props.getProperty(cleArrivees) || "{}"); } catch (eJson) { arrivees = {}; }
      try { attentes = JSON.parse(props.getProperty(cleAttentes) || "{}"); } catch (eJson2) { attentes = {}; }
    }
    indexCharger();
    // 2) indexation (MD5 lu dans Drive), jusqu'à la limite de temps ; les fichiers déjà indexés ne sont pas relus
    for (var i = 0; i < fichiers.length; i++) { if (visiter(fichiers[i].f, fichiers[i].chemin) === false) break; }
    journalVider();
  } catch (e) {
    // échec en cours de reconstruction : la propriété est levée, le prochain lancement repart de zéro (vide puis reconstruit)
    if (reconstruire) { props.deleteProperty(cleEnCours); props.deleteProperty(cleArrivees); props.deleteProperty(cleAttentes); }
    throw e;
  }
  if (!st.arret && reconstruire) { props.deleteProperty(cleEnCours); props.deleteProperty(cleArrivees); props.deleteProperty(cleAttentes); }
  Logger.log("Fichiers vus : " + st.vus + ", ajoutés à l'index : " + st.ajoutes);
  Logger.log(st.arret ? "PAS FINI — relancer la fonction" : "TERMINÉ");
  return st;

  function visiter(f, chemin) {
    if (Date.now() - debut > CONFIG.limiteMs) { st.arret = true; return false; }
    st.vus++;
    if (indexParId(f.getId())) return true;
    if (/^(application\/vnd\.google-apps)/.test(f.getMimeType ? f.getMimeType() : "")) return true;
    var md5 = md5De(f);
    var n = analyserNomFichier(f.getName()) || {};
    var morceaux = chemin.split("/"), etab = null, fournisseur = n.fournisseur || null;
    for (var k = 0; k < morceaux.length; k++) if (CONFIG.etablissements.indexOf(morceaux[k]) !== -1) { etab = morceaux[k]; if (!fournisseur && morceaux[k + 1] && !/^\d{2} - |^\d{4}$/.test(morceaux[k + 1])) fournisseur = morceaux[k + 1]; break; }
    if (fournisseur) fournisseur = nomCanonique(idxF, fournisseur) || fournisseur;
    var enAttente = morceaux[0] === CONFIG.dossiers.envoi || morceaux[0] === CONFIG.dossiers.transit || morceaux[0] === CONFIG.dossiers.attente;
    var annee = (n.date || dateIso(f.getDateCreated())).slice(0, 4);
    var archive = enAttente && etab && fournisseur ? [etab, fournisseur, annee].join("/") : "";
    var dansEnvoi = morceaux[0] === CONFIG.dossiers.envoi, dansAttente = morceaux[0] === CONFIG.dossiers.attente;
    indexAjouter({ fichierId: f.getId(), md5: md5, etablissement: etab, fournisseur: fournisseur, numero: n.numero || null, date: n.date || dateIso(f.getDateCreated()),
                   montant: n.montant || null, nom: f.getName(), chemin: chemin, archive: archive, arriveEnvoi: dansEnvoi ? (arrivees[f.getId()] || aujourdHui) : "",
                   arriveAttente: dansAttente ? (attentes[f.getId()] || aujourdHui) : "" });
    st.ajoutes++;
    if (st.ajoutes % 100 === 0) journalVider();
    return true;
  }
}

/**
 * Jeu de tests : dépose des PDF (ou photos) dans « Factures iFratelli/_Fixtures OCR », lance ocrDump,
 * un fichier « <nom>.txt » est créé à côté de chaque PDF avec le texte tel que le script le lit (OCR Google).
 * Copier ces .txt dans tests/fixtures du dépôt et décrire l'attendu dans attendus.json.
 */
function ocrDump() {
  var racine = obtenirOuCreerDossier(null, CONFIG.dossierRacine);
  var dossier = obtenirOuCreerDossier(racine, CONFIG.dossiers.fixtures);
  var fs = dossier.getFiles(), n = 0, idx = fournisseursIndex();
  while (fs.hasNext()) {
    var f = fs.next(), nom = f.getName(), ext = extensionDe(nom);
    if (CONFIG.extensionsPieces.indexOf(ext) === -1) continue;
    var nomTxt = nom.replace(/\.[a-z0-9]+$/i, "") + ".txt";
    if (dossier.getFilesByName(nomTxt).hasNext()) continue;
    var texte = lireTexte(f.getBlob(), ext);
    dossier.createFile(nomTxt, texte || "", "text/plain");
    var a = analyserDocument({ idx: idx, texte: texte, from: "", subject: "", nomPiece: nom, dateMail: dateIso(f.getDateCreated()), extension: "." + ext });
    Logger.log(nom + " -> " + nomTxt + " | " + a.type + " | " + a.etablissement + " | " + a.fournisseur + " | " + a.numero + " | " + a.date + " | " + a.montant);
    n++;
  }
  Logger.log("Textes produits : " + n + " (dossier " + CONFIG.dossiers.fixtures + ")");
}

/** Aperçu sans rien écrire : analyse d'un seul message Gmail par son identifiant (debug) */
function analyserMessage(messageId) {
  var message = GmailApp.getMessageById(messageId), idx = fournisseursIndex();
  piecesDuMessage(message).forEach(function(p) {
    var ext = extensionDe(p.getName());
    var a = analyserDocument({ idx: idx, texte: lireTexte(p, ext), from: message.getFrom(), subject: message.getSubject(), nomPiece: p.getName(),
                               dateMail: dateIso(message.getDate()), extension: "." + ext });
    Logger.log(p.getName() + " -> " + JSON.stringify(a) + "\n  -> " + JSON.stringify(decider(a)));
  });
}

// ---------------------------------------------------------------- Réorganisation de l'archive

/**
 * reorganiserArchive() = SIMULATION : parcourt l'archive (Bello Mio, Piccola Mia, _Hors Pennylane) et écrit dans
 * l'onglet « Réorganisation » du journal, pour chaque fichier à déplacer, l'ancien et le nouveau chemin
 * <Établissement>/<Fournisseur de la liste>/<Année>. Rien n'est déplacé.
 *   - dossier fournisseur connu (nom ou variante de la liste) : nouveau dossier au nom canonique, année de la facture ;
 *   - dossier « fourre-tout » (Facture, Invoicing, Transfert Pierre, Yahoo, Wanadoo, Indy, Bellomio…) ou inconnu :
 *     le PDF est lu (OCR) et classé d'après ses identifiants et son adresse de facturation ; sinon -> « À vérifier ».
 * Relancer jusqu'à « TERMINÉ » (les fichiers déjà planifiés ne sont pas relus). Puis Paul valide, puis reorganiserArchiveReel().
 */
function reorganiserArchive() { return planifierReorganisation(); }

/**
 * Exécute le plan validé (lignes « simulation » de l'onglet « Réorganisation ») : déplacement si le chemin change,
 * renommage si la colonne « Nouveau nom » diffère du nom actuel, puis dossiers vides à la corbeille.
 */
function reorganiserArchiveReel() { return executerPlanReorganisation(true); }

/**
 * renommerArchive() = SIMULATION : parcourt l'archive actuelle (déjà réorganisée) et écrit dans l'onglet « Réorganisation »
 * les fichiers dont le nom doit changer (fournisseur canonique de la liste : « Wanadoo » -> « Self Stockage », « Indy » ->
 * « Alain Pedron Nettoyage »…). Rien n'est renommé ni déplacé. Puis Paul relit l'onglet, puis renommerArchiveReel().
 */
function renommerArchive() { return planifierReorganisation({ renommageSeul: true }); }

/** Exécute les renommages du plan (lignes « simulation » de méthode « renommage ») : ne déplace rien, ne supprime rien. */
function renommerArchiveReel() { return executerPlanReorganisation(false); }

function executerPlanReorganisation(avecDeplacements) {
  var debut = Date.now(), st = { faits: 0, deplaces: 0, renommes: 0, erreurs: 0, arret: false };
  indexCharger();
  reorgLire().forEach(function(r) {
    if (st.arret || r.statut !== "simulation") return;
    if (!avecDeplacements && r.methode !== "renommage") return;
    if (Date.now() - debut > CONFIG.limiteMs) { st.arret = true; return; }
    try {
      var f = DriveApp.getFileById(r.fichierId), bouge = false;
      if (r.nouveauNom && r.nouveauNom !== f.getName()) {
        var dossierActuel = f.getParents && f.getParents().hasNext() ? f.getParents().next() : null;
        f.setName(dossierActuel ? nomLibre(dossierActuel, r.nouveauNom) : r.nouveauNom);
        indexRenommer(f.getId(), f.getName());
        st.renommes++; bouge = true;
      }
      if (avecDeplacements && r.nouveau && r.nouveau !== r.ancien) { deplacerFichier(f, String(r.nouveau).split("/")); st.deplaces++; bouge = true; }
      reorgStatut(r.ligne, bouge ? "fait" : "fait (rien à changer)");
      st.faits++;
    } catch (e) { reorgStatut(r.ligne, "erreur : " + e); st.erreurs++; }
  });
  journalVider();
  if (avecDeplacements && !st.arret) supprimerDossiersVides();
  Logger.log("Lignes traitées : " + st.faits + " (déplacés : " + st.deplaces + ", renommés : " + st.renommes + "), erreurs : " + st.erreurs);
  Logger.log(st.arret ? "PAS FINI — relancer la fonction" : "TERMINÉ");
  return st;
}

/**
 * Plan de réorganisation (simulation). opts.renommageSeul : ne lit pas le contenu des PDF et ne planifie que des
 * renommages dans le dossier actuel (renommerArchive).
 */
function planifierReorganisation(opts) {
  opts = opts || {};
  var debut = Date.now(), racine = obtenirOuCreerDossier(null, CONFIG.dossierRacine), idxF = fournisseursIndex();
  // Fichiers déjà planifiés, à ne pas relire. En renommage seul, les lignes « fait » de la réorganisation (déplacements)
  // ne comptent pas : un fichier déjà déplacé mais encore à l'ancien nom doit apparaître ; seule une ligne « renommage »
  // (simulation ou fait) ou « ignoré » le dispense.
  var deja = {};
  reorgLire().forEach(function(r) {
    if (opts.renommageSeul && r.methode !== "renommage" && !/^ignoré/.test(String(r.statut))) return;
    deja[r.fichierId] = true;
  });
  var st = { vus: 0, planifies: 0, renommages: 0, enPlace: 0, aVerifier: 0, ignores: 0, arret: false };
  var tetes = CONFIG.etablissements.concat([CONFIG.dossiers.horsPennylane]);
  for (var i = 0; i < tetes.length && !st.arret; i++) {
    var it = racine.getFoldersByName(tetes[i]);
    if (it.hasNext()) parcourirDossier(it.next(), tetes[i], visiter);
  }
  journalVider();
  Logger.log("[SIMULATION] fichiers vus : " + st.vus + ", déplacements planifiés : " + st.planifies + " (dont vers À vérifier : " + st.aVerifier + "), renommages seuls : " + st.renommages +
             ", déjà en place : " + st.enPlace + ", ignorés (fournisseur inactif) : " + st.ignores);
  Logger.log(st.arret ? "PAS FINI — relancer la fonction" : "TERMINÉ");
  return st;

  function visiter(f, chemin) {
    if (Date.now() - debut > CONFIG.limiteMs) { st.arret = true; return false; }
    var morceaux = chemin.split("/");
    if (morceaux.indexOf(CONFIG.dossiers.journauxCloture) !== -1) return true;   // journaux de caisse : deplacerJournauxDeCloture
    st.vus++;
    if (deja[f.getId()]) return true;
    var cible = cibleReorganisation(f, morceaux, idxF, opts);
    if (!cible) return true;
    if (cible.ignore) {
      reorgAjouter({ fichierId: f.getId(), ancien: chemin, nouveau: chemin, nom: f.getName(), methode: cible.methode, statut: "ignoré (" + cible.ignore + ")", nouveauNom: f.getName() });
      st.ignores++;
      return true;
    }
    var nouveauChemin = cible.chemin.join("/"), nouveauNom = cible.nouveauNom || f.getName();
    var deplace = nouveauChemin !== chemin && !opts.renommageSeul, renomme = nouveauNom !== f.getName();
    if (!deplace && !renomme) { st.enPlace++; return true; }
    reorgAjouter({ fichierId: f.getId(), ancien: chemin, nouveau: deplace ? nouveauChemin : chemin, nom: f.getName(), methode: deplace ? cible.methode : "renommage",
                   statut: "simulation", nouveauNom: nouveauNom });
    if (deplace) { st.planifies++; if (cible.chemin[0] === CONFIG.dossiers.aVerifier) st.aVerifier++; } else st.renommages++;
    if ((st.planifies + st.renommages) % 50 === 0) journalVider();
    return true;
  }
}

/**
 * Cible d'un fichier de l'archive : { chemin: [...], methode, nouveauNom }, { ignore, methode } pour un fournisseur
 * inactif de la liste (ses pièces restent en place), ou null s'il faut le laisser tel quel.
 * opts.renommageSeul : aucun OCR ; un dossier inconnu ou fourre-tout garde chemin et nom.
 */
function cibleReorganisation(f, morceaux, idxF, opts) {
  opts = opts || {};
  var hors = morceaux[0] === CONFIG.dossiers.horsPennylane;
  if (hors && morceaux[1] === CONFIG.dossiers.facturesInternes) return null;   // factures internes (v4.6.4) : laissées en place
  var etab = hors ? morceaux[1] : morceaux[0];
  var dossierFournisseur = hors ? morceaux[2] : morceaux[1];
  var nom = f.getName(), n = analyserNomFichier(nom) || {};
  var annee = (n.date || "").slice(0, 4) || anneeDuMois(morceaux[morceaux.length - 1]) || String(f.getDateCreated().getFullYear());
  var fourreTout = !dossierFournisseur || CONFIG.dossiersFourreTout.indexOf(dossierFournisseur) !== -1;
  var canonique = fourreTout ? null : nomCanonique(idxF, dossierFournisseur);
  if (canonique) {
    // Un relevé ou un mandat rangé dans l'archive des factures (nom « Relevé », « Mandat ») repart vers _Hors Pennylane
    var horsCible = hors || n.type === "releve" || n.type === "mandat";
    var base = horsCible ? [CONFIG.dossiers.horsPennylane, etab] : [etab];
    return { chemin: base.concat([canonique, annee]), methode: "dossier " + dossierFournisseur + (horsCible && !hors ? " (" + n.type + ")" : ""),
             nouveauNom: nomAvecFournisseur(nom, canonique) };
  }
  if (!fourreTout) {
    var entree = entreeParNom(idxF, dossierFournisseur);
    if (entree && !ligneActive(entree)) {
      // fournisseur « perso » de la liste : ses pièces partent dans _Hors Pennylane/Perso/<Fournisseur>/<Année> (jamais Pennylane)
      if (interpreterEtablissement(entree.etab).perso) {
        return { chemin: [CONFIG.dossiers.horsPennylane, CONFIG.dossiers.perso, entree.nom, annee], methode: "dossier " + dossierFournisseur + " (perso)", nouveauNom: nomAvecFournisseur(nom, entree.nom) };
      }
      return { ignore: "fournisseur inactif", methode: "dossier " + dossierFournisseur + " (ligne « " + entree.nom + " » inactive)" };
    }
  }
  if (opts.renommageSeul) {
    // sans lecture du document, on ne sait pas mieux nommer : on laisse tel quel
    return { chemin: morceaux, methode: "dossier " + (dossierFournisseur || "?") + " (hors liste)", nouveauNom: nom };
  }
  // Fourre-tout ou dossier absent de la liste : on lit le document
  var ext = extensionDe(nom);
  var texte = lireTexte(f.getBlob(), ext);
  var a = analyserDocument({ idx: idxF, texte: texte, from: "", subject: nom, nomPiece: nom, dateMail: n.date || dateIso(f.getDateCreated()), extension: "." + ext });
  if (a.interne) return { chemin: [CONFIG.dossiers.horsPennylane, CONFIG.dossiers.facturesInternes], methode: "contenu (facture interne)", nouveauNom: a.nom };
  var etabLu = a.etablissement || (CONFIG.etablissements.indexOf(etab) !== -1 ? etab : null);
  if (a.fournisseur && etabLu && (a.type === "facture" || a.type === "avoir" || a.type === "ticket")) {
    return { chemin: [etabLu, a.fournisseur, anneeDe({ date: a.date, dateSecours: n.date || dateIso(f.getDateCreated()) })], methode: "contenu (" + a.sourceFournisseur + ")",
             nouveauNom: n.fournisseur ? nomAvecFournisseur(nom, a.fournisseur) : a.nom };
  }
  if (a.fournisseur && etabLu && (a.type === "releve" || a.type === "mandat")) {
    return { chemin: [CONFIG.dossiers.horsPennylane, etabLu, a.fournisseur, anneeDe({ date: a.date, dateSecours: n.date })], methode: "contenu (" + a.type + ")",
             nouveauNom: n.fournisseur ? nomAvecFournisseur(nom, a.fournisseur) : a.nom };
  }
  return { chemin: [CONFIG.dossiers.aVerifier], methode: "contenu : " + (a.raisons.length ? a.raisons.join(", ") : "type " + a.type), nouveauNom: nom };
}

/**
 * Nom de fichier avec le fournisseur canonique, au format de extraireFactures
 * (« 2026-09-12 — Metro-gsc — Facture n° 123 — 50.00 EUR.pdf » -> « 2026-09-12 — Metro — Facture n° 123 — 50.00 EUR.pdf »).
 * Un nom qui n'est pas à ce format est gardé tel quel.
 */
function nomAvecFournisseur(nom, fournisseur) {
  var m = String(nom).match(/^(\d{4}-\d{2}-\d{2} — )(.+?)( — (?:Relevé LCR|Relevé|Facture|Mandat|Devis|Attestation)\b.*)$/i);
  if (!m || !fournisseur) return nom;
  return m[1] + fournisseur + m[3];
}

/** "10 - Octobre 2026" -> "2026" ; "2026" -> "2026" ; sinon null */
function anneeDuMois(nom) {
  var m = String(nom || "").match(/(\d{4})\s*$/);
  return m ? m[1] : null;
}

/** « Piccola Mia/Journaux de clôture » (journaux de caisse) sort de « Factures iFratelli » vers « Journaux de caisse iFratelli » à la racine du Drive */
function deplacerJournauxDeCloture() {
  var racine = obtenirOuCreerDossier(null, CONFIG.dossierRacine);
  var itP = racine.getFoldersByName("Piccola Mia");
  if (!itP.hasNext()) { Logger.log("Dossier Piccola Mia introuvable"); return; }
  var it = itP.next().getFoldersByName(CONFIG.dossiers.journauxCloture);
  if (!it.hasNext()) { Logger.log("Aucun dossier « " + CONFIG.dossiers.journauxCloture + " » sous Piccola Mia (déjà déplacé ?)"); return; }
  var source = it.next(), dest = obtenirOuCreerDossier(null, CONFIG.dossiers.journauxCaisse);
  var cible = obtenirOuCreerDossier(dest, "Piccola Mia");
  var n = 0;
  var fs = source.getFiles();
  while (fs.hasNext()) { fs.next().moveTo(cible); n++; }
  var sd = source.getFolders();
  while (sd.hasNext()) { sd.next().moveTo(cible); n++; }
  source.setTrashed(true);
  // l'Index suit : les journaux indexés sous « Piccola Mia/Journaux de clôture » pointent vers leur nouveau chemin
  var corriges = 0;
  indexCharger();
  parcourirDossier(cible, CONFIG.dossiers.journauxCaisse + "/Piccola Mia", function(f, chemin) {
    var e = indexParId(f.getId());
    if (e && e.chemin !== chemin) { indexDeplacer(f.getId(), chemin); corriges++; }
    return true;
  });
  Logger.log(n + " élément(s) déplacés vers « " + CONFIG.dossiers.journauxCaisse + "/Piccola Mia » ; ancien dossier mis à la corbeille ; " + corriges + " ligne(s) d'Index corrigée(s)");
}

// ---------------------------------------------------------------- Types MIME

/**
 * reparerTypesFichiers() = SIMULATION : liste dans l'onglet « Types » du journal les fichiers de « Factures iFratelli » dont le type
 * MIME ne correspond pas à l'extension (« application/others », « application/octet-stream » pour un .pdf : Drive ne les affiche pas,
 * Pennylane ne les importe pas). Rien n'est modifié. Puis reparerTypesFichiersReel().
 */
function reparerTypesFichiers() {
  return avecVerrou("reparerTypesFichiers", function() {
    var debut = Date.now(), racine = obtenirOuCreerDossier(null, CONFIG.dossierRacine), st = { vus: 0, aReparer: 0, arret: false };
    var deja = {};
    typesLire().forEach(function(r) { deja[r.fichierId] = true; });
    var visiter = function(f, chemin) {
      if (Date.now() - debut > CONFIG.limiteMs) { st.arret = true; return false; }
      st.vus++;
      if (deja[f.getId()]) return true;
      var attendu = typeMimePour(f.getName()), actuel = String(f.getMimeType ? f.getMimeType() : "");
      if (!attendu || actuel === attendu) return true;
      if (/^application\/vnd\.google-apps/.test(actuel)) return true;
      typesAjouter({ fichierId: f.getId(), chemin: chemin, nom: f.getName(), actuel: actuel, attendu: attendu, statut: "simulation" });
      st.aReparer++;
      if (st.aReparer % 50 === 0) journalVider();
      return true;
    };
    CONFIG.etablissements.forEach(function(etab) { if (!st.arret) parcourirDossier(dossierEnvoi(etab), CONFIG.dossiers.envoi + "/" + etab, visiter); });
    var tetes = [CONFIG.dossiers.attente, CONFIG.dossiers.transit].concat(CONFIG.etablissements, [CONFIG.dossiers.horsPennylane, CONFIG.dossiers.aVerifier, CONFIG.dossiers.ancienAVerifier]);
    for (var i = 0; i < tetes.length && !st.arret; i++) { var it = racine.getFoldersByName(tetes[i]); if (it.hasNext()) parcourirDossier(it.next(), tetes[i], visiter); }
    journalVider();
    Logger.log("[SIMULATION] fichiers vus : " + st.vus + ", types à réparer : " + st.aReparer);
    Logger.log(st.arret ? "PAS FINI — relancer la fonction" : "TERMINÉ");
    return st;
  });
}

/**
 * Exécute le plan de l'onglet « Types » : nouvelle révision du fichier avec le bon type MIME (Drive.Files.update avec le contenu),
 * même identifiant Drive, même nom, même dossier. Relancer jusqu'à « TERMINÉ ».
 */
function reparerTypesFichiersReel() {
  return avecVerrou("reparerTypesFichiersReel", function() {
    var debut = Date.now(), st = { faits: 0, erreurs: 0, arret: false };
    typesLire().forEach(function(r) {
      if (st.arret || r.statut !== "simulation") return;
      if (Date.now() - debut > CONFIG.limiteMs) { st.arret = true; return; }
      try {
        var f = DriveApp.getFileById(r.fichierId);
        var blob = f.getBlob().copyBlob().setContentType(r.attendu).setName(f.getName());
        Drive.Files.update({ mimeType: r.attendu }, r.fichierId, blob);
        typesStatut(r.ligne, "fait");
        st.faits++;
      } catch (e) { typesStatut(r.ligne, "erreur : " + e); st.erreurs++; }
    });
    Logger.log("Types réparés : " + st.faits + ", erreurs : " + st.erreurs);
    Logger.log(st.arret ? "PAS FINI — relancer la fonction" : "TERMINÉ");
    return st;
  });
}

// ---------------------------------------------------------------- src/90_legacy.js

// ============================================================================
// Anciennes fonctions de maintenance (à lancer à la main). Conservées depuis la v3 ;
// les fonctions ponctuelles à identifiants codés en dur (corbeille du 18/09, reclassement
// manuel, Maël mars 2026) ont été retirées. Rien ici ne supprime de fichier.
// ============================================================================

/** Nom au format historique à partir d'un texte OCR (ancienne signature construireNom(texte, fournisseur, dateSecours, extension)) */
function nommerDepuisTexte(texte, fournisseur, dateSecours, extension) {
  var montant = texte ? trouverMontantTTC(texte) : null;
  var type = texte ? detecterTypeDocument(texte, montant) : "facture";
  return construireNom({ type: type, date: texte ? trouverDateFacture(texte) : null, dateSecours: dateSecours, fournisseur: fournisseur,
                         numero: texte ? trouverNumeroFacture(texte) : null, montant: montant }, extension);
}

function setFolderColors() {
  var RED = "#ac725e", ORANGE = "#d06b64", GREEN = "#16a765", TEAL = "#7bd148", BLUE = "#4986e7", PURPLE = "#9a9cff";
  var parentId = "1XZvEPR8mAo_BtftJ5qsoi-5dZ4Hr1s1o";
  var folders = DriveApp.getFolderById(parentId).getFolders();
  var colorMap = {
    "Carniato": RED, "Distrimalo": RED, "Buffet Plus": RED, "Flamigni": RED,
    "La Via del Te": RED, "Labovida": RED, "Lucangeli": RED, "Vinoegusto": RED,
    "Masse": RED, "Metro": RED, "Mael Distribution": RED, "Thermifroid": RED,
    "Armor Emballages": ORANGE, "Mon Emballage": ORANGE, "Papiers Service": ORANGE,
    "Cheville 35": TEAL, "Combohr": TEAL, "Hyg Up": TEAL, "Verisure": TEAL,
    "Gastrotiger": TEAL, "Deuba24": TEAL, "SUM Online": TEAL, "EDF": TEAL,
    "Pennylane": BLUE, "Groupe GCA": BLUE, "Inforegistre": BLUE, "Bimpli": BLUE,
    "Restoflash": BLUE, "PST35": BLUE, "SC M2": BLUE, "RME": BLUE,
    "Storycie": BLUE, "APR35": BLUE, "AME Hasle": BLUE,
    "Bellomio": GREEN, "Piccola Mia": GREEN, "Agence": GREEN, "Transfert Pierre": GREEN,
    "Autres": PURPLE, "Pack Prélèvements": PURPLE
  };
  var count = 0;
  while (folders.hasNext()) {
    var f = folders.next(), c = colorMap[f.getName()];
    if (c) { Drive.Files.update({ folderColorRgb: c }, f.getId()); count++; Logger.log(c + " -> " + f.getName()); }
  }
  Logger.log("Done: " + count + " folders updated");
}

// Renomme les fichiers encore au format "Fournisseur_JJMMAAAA.pdf". Relancer jusqu'à "TERMINÉ".
function renommerFacturesExistantes() {
  var debut = Date.now();
  var racine = obtenirOuCreerDossier(null, CONFIG.dossierRacine);
  var stats = { renommes: 0, sansMontant: 0, arret: false };
  (function parcourir(dossier) {
    var fichiers = dossier.getFiles();
    while (fichiers.hasNext()) {
      if (Date.now() - debut > CONFIG.limiteMs) { stats.arret = true; return; }
      var f = fichiers.next();
      var m = f.getName().match(/^(.+)_(\d{2})(\d{2})(\d{4})\.(pdf|xml)$/i);
      if (!m) continue;
      var extension = "." + m[5].toLowerCase();
      var nom = nommerDepuisTexte(extension === ".pdf" ? lireTextePdf(f.getBlob()) : null, m[1], m[4] + "-" + m[3] + "-" + m[2], extension);
      f.setName(nom);
      stats.renommes++;
      if (nom.indexOf(" EUR") === -1) stats.sansMontant++;
      Logger.log(m[0] + "  ->  " + nom);
    }
    var sous = dossier.getFolders();
    while (sous.hasNext() && !stats.arret) parcourir(sous.next());
  })(racine);
  Logger.log("Renommés : " + stats.renommes + " (dont " + stats.sansMontant + " sans montant trouvé)");
  Logger.log(stats.arret ? "PAS FINI — relancer la fonction" : "TERMINÉ");
}

// Relit les fichiers incomplets ou suspects (pas de numéro, pas de montant, montant >= 10 000 EUR) avec les règles actuelles.
function reverifierFactures() {
  var debut = Date.now();
  var racine = obtenirOuCreerDossier(null, CONFIG.dossierRacine);
  var st = { revus: 0, modifies: 0, arret: false };
  (function parcourir(dossier) {
    var fichiers = dossier.getFiles();
    while (fichiers.hasNext()) {
      if (Date.now() - debut > CONFIG.limiteMs) { st.arret = true; return; }
      var f = fichiers.next(), nom = f.getName();
      var m = nom.match(/^(\d{4}-\d{2}-\d{2}) — (.+?) — (?:Facture|Relevé)(?: n° [^—]+?)?(?: — (-?[\d.]+) EUR)?\.pdf$/);
      if (!m || f.getDescription() === "nommage-v4") continue;
      var suspect = nom.indexOf(" n° ") === -1 || !m[3] || Math.abs(parseFloat(m[3])) >= 10000;
      if (!suspect) continue;
      var nouveau = nommerDepuisTexte(lireTextePdf(f.getBlob()), m[2], m[1], ".pdf");
      f.setDescription("nommage-v4");
      st.revus++;
      if (nouveau !== nom) { f.setName(nouveau); st.modifies++; Logger.log(nom + "  ->  " + nouveau); }
    }
    var sous = dossier.getFolders();
    while (sous.hasNext() && !st.arret) parcourir(sous.next());
  })(racine);
  Logger.log("Relus : " + st.revus + ", modifiés : " + st.modifies);
  Logger.log(st.arret ? "PAS FINI — relancer la fonction" : "TERMINÉ");
}

// Liste (sans rien toucher) les documents sans numéro ni montant : candidats non-factures.
function listerNonFactures() {
  var racine = obtenirOuCreerDossier(null, CONFIG.dossierRacine), n = 0;
  (function parcourir(d, chemin) {
    var fs = d.getFiles();
    while (fs.hasNext()) {
      var f = fs.next(), nom = f.getName();
      if (/ — (Facture|Relevé)\.pdf$/.test(nom)) { n++; Logger.log(chemin + " | " + nom + " | " + Math.round(f.getSize() / 1024) + " Ko | " + f.getId()); }
    }
    var sd = d.getFolders();
    while (sd.hasNext()) { var s = sd.next(); parcourir(s, chemin + "/" + s.getName()); }
  })(racine, "");
  Logger.log("Candidats : " + n);
}

// Met à la corbeille les dossiers vides (récupérables 30 jours).
function supprimerDossiersVides() {
  var racine = obtenirOuCreerDossier(null, CONFIG.dossierRacine), n = 0;
  (function vider(d) {
    var sd = d.getFolders(), enfants = [];
    while (sd.hasNext()) enfants.push(sd.next());
    enfants.forEach(vider);
    if (d.getId() !== racine.getId() && !d.getFiles().hasNext() && !d.getFolders().hasNext()) { d.setTrashed(true); n++; Logger.log("Dossier vide mis à la corbeille : " + d.getName()); }
  })(racine);
  Logger.log("Dossiers vides mis à la corbeille : " + n);
}

// ---------------------------------------------------------------- src/CouleursBelloMio.js

var BELLO_MIO_ID = "1t_ZkBmsqbRNyp8qtmGQEhO6Jt1SfJpH1";
var COULEURS_BELLO_MIO = { "Carniato": "#f83a22", "Cheville 35": "#d06b64", "Lequertier": "#f691b2", "Jehanno": "#9fe1e7", "Maeldistribution": "#16a765", "TerreAzur": "#4986e7", "SDPF": "#ff7537", "GGM Gastro": "#b3dc6c", "Vinoflo": "#cd74e6", "Bar Spirits": "#a47ae2", "Cozigou": "#ac725e", "Cafes-celtik": "#fad165", "Engie": "#92e1c0", "Axenergie": "#fa573c", "Generali-Assurance": "#cca6ac", "Mailjet": "#9fc6e7", "Hiboutik": "#b99aff", "Metro": "#ffad46", "Leroymerlin": "#7bd148", "Bureau-vallee": "#fbe983", "Armor Emballages": "#cabdbf", "Alain Pedron Nettoyage": "#42d692", "UP-COOP": "#c2c2c2", "Combohr": "#b99aff", "Combo": "#b99aff", "Thermifroid": "#9fe1e7", "Hyg-up": "#92e1c0", "Elis": "#9fc6e7", "Orange": "#ff7537", "Elien": "#cabdbf", "Daniel Marquet": "#fa573c", "Apple": "#c2c2c2", "PayByPhone": "#c2c2c2", "Maison-Dreux": "#16a765", "Ubefone": "#4986e7", "Mail": "#c2c2c2", "Gmail": "#c2c2c2", "Yahoo": "#c2c2c2", "Wanadoo": "#c2c2c2", "A-TRIER": "#c2c2c2", "Transfert Pierre": "#c2c2c2", "Invoicing": "#c2c2c2", "2026": "#c2c2c2" , "Alan":"#cca6ac", "Anthropic":"#9a9cff", "Verisure":"#4986e7", "Zenchef":"#7bd148", "Bimpli":"#cca6ac", "SC-M2":"#fa573c", "Alma":"#ffad47"};
function attribuerCouleursBelloMio() { var racine = DriveApp.getFolderById(BELLO_MIO_ID); var folders = racine.getFolders(); var count = 0; var skipped = []; while (folders.hasNext()) { var f = folders.next(); var name = f.getName(); var c = COULEURS_BELLO_MIO[name]; if (c) { try { Drive.Files.update({folderColorRgb: c}, f.getId()); Logger.log("OK " + name + " -> " + c); count++; } catch (e) { Logger.log("ERR " + name + ": " + e.message); } } else { skipped.push(name); } } Logger.log("Done: " + count + " - Skipped: " + skipped.join(", ")); }
function renommerEskerEnElis() { var bm = DriveApp.getFolderById(BELLO_MIO_ID); var iter = bm.getFoldersByName("Esker"); if (iter.hasNext()) { var f = iter.next(); f.setName("Elis"); try { Drive.Files.update({folderColorRgb: "#9fc6e7"}, f.getId()); } catch(e) {} Logger.log("OK Esker renomme en Elis (id " + f.getId() + ")"); } else { Logger.log("Esker non trouve"); } }
function renommerEFCMarquetEnDanielMarquet() { var bm = DriveApp.getFolderById(BELLO_MIO_ID); var iter = bm.getFoldersByName("EFC Marquet"); var iter2 = bm.getFoldersByName("EFCMarquet"); var folder = iter.hasNext() ? iter.next() : (iter2.hasNext() ? iter2.next() : null); if (folder) { folder.setName("Daniel Marquet"); try { Drive.Files.update({folderColorRgb: "#fa573c"}, folder.getId()); } catch(e) {} Logger.log("OK EFC Marquet renomme en Daniel Marquet"); } else { Logger.log("EFC Marquet non trouve (probablement pas encore de dossier)"); } }

// === Fusion dossiers Elis (race condition rename Esker->Elis 30/05/2026) ===
function fusionnerElis() {
  var ELIS_A = '171gv7cQCc_WgYgTVwhniA-x4Ce5LWOWU'; // recent, a fusionner
  var ELIS_B = '1T3bm1te47it0i7ssowM8oTCrDgeUTeBx'; // ancien, canonique
  var srcFolder = DriveApp.getFolderById(ELIS_A);
  var dstFolder = DriveApp.getFolderById(ELIS_B);
  var moved = 0, mergedSub = 0, log = [];
  var subFolders = srcFolder.getFolders();
  while (subFolders.hasNext()) {
    var sub = subFolders.next();
    var name = sub.getName();
    var existing = dstFolder.getFoldersByName(name);
    if (existing.hasNext()) {
      var dstSub = existing.next();
      var files = sub.getFiles();
      while (files.hasNext()) {
        var f = files.next();
        f.moveTo(dstSub);
        moved++;
        log.push('FILE: ' + f.getName() + ' -> ' + name);
      }
      mergedSub++;
      log.push('MERGED subfolder: ' + name);
      sub.setTrashed(true);
    } else {
      sub.moveTo(dstFolder);
      log.push('MOVED subfolder: ' + name);
    }
  }
  // direct files at root of Elis A
  var rootFiles = srcFolder.getFiles();
  while (rootFiles.hasNext()) {
    var f = rootFiles.next();
    f.moveTo(dstFolder);
    moved++;
    log.push('FILE root: ' + f.getName());
  }
  // verifier vide puis trash
  var stillFolders = srcFolder.getFolders();
  var stillFiles = srcFolder.getFiles();
  if (!stillFolders.hasNext() && !stillFiles.hasNext()) {
    srcFolder.setTrashed(true);
    log.push('TRASHED Elis A (empty)');
  } else {
    log.push('Elis A non vide, pas trash');
  }
  Logger.log('=== Fusion Elis OK ===');
  Logger.log('Files moved: ' + moved + ', Subfolders merged: ' + mergedSub);
  log.forEach(function(l){ Logger.log(l); });
  return 'OK moved=' + moved + ' mergedSub=' + mergedSub;
}


// === Anti-doublon : detecte et fusionne automatiquement les dossiers du meme nom ===
function nettoyerDoublonsBelloMio() {
  var BELLO_MIO_ID = '1t_ZkBmsqbRNyp8qtmGQEhO6Jt1SfJpH1';
  var bm = DriveApp.getFolderById(BELLO_MIO_ID);
  var folders = bm.getFolders();
  var byName = {};
  while (folders.hasNext()) {
    var f = folders.next();
    var n = f.getName();
    if (!byName[n]) byName[n] = [];
    byName[n].push({id: f.getId(), folder: f, created: f.getDateCreated()});
  }
  var totalMerged = 0;
  for (var name in byName) {
    var list = byName[name];
    if (list.length < 2) continue;
    // garder le plus ancien comme canonique
    list.sort(function(a,b){ return a.created - b.created; });
    var keep = list[0].folder;
    Logger.log('DOUBLON detecte: ' + name + ' (' + list.length + ' copies). Canonique=' + list[0].id);
    for (var i=1; i<list.length; i++) {
      var src = list[i].folder;
      // merger sous-dossiers et fichiers
      var sub = src.getFolders();
      while (sub.hasNext()) {
        var s = sub.next();
        var existing = keep.getFoldersByName(s.getName());
        if (existing.hasNext()) {
          var dst = existing.next();
          var ff = s.getFiles();
          while (ff.hasNext()) ff.next().moveTo(dst);
          s.setTrashed(true);
        } else { s.moveTo(keep); }
      }
      var fs = src.getFiles();
      while (fs.hasNext()) fs.next().moveTo(keep);
      src.setTrashed(true);
      totalMerged++;
      Logger.log('  -> trashed ' + list[i].id);
    }
  }
  Logger.log('=== ' + totalMerged + ' dossiers doublons fusionnes ===');
  return totalMerged;
}


function nettoyerDossiersBelloMioPiccola() {
  // 1. Trash 3 dossiers créés par erreur dans Bello Mio (sont pour Piccola Mia)
  var WRONG_BM = ['1xoOe2zXBqjOGCN_lUwvkGtvuqgaC1li_','1xTLkYvIQLCB2o8fyi6hiHjn3JoRFVdUY','1Wk10rxsjvQH9BRscmiDTsyp5InK3jbL_'];
  var trashed = 0;
  for (var i=0; i<WRONG_BM.length; i++) {
    try {
      var f = DriveApp.getFolderById(WRONG_BM[i]);
      var hasFiles = f.getFiles().hasNext() || f.getFolders().hasNext();
      if (!hasFiles) { f.setTrashed(true); trashed++; Logger.log('Trashed empty BM dup: ' + f.getName()); }
      else Logger.log('SKIP non vide: ' + f.getName());
    } catch(e) { Logger.log('SKIP ' + WRONG_BM[i] + ': ' + e); }
  }
  // 2. Fusionner Piccola Mia/Sc-m2 dans Piccola Mia/SC M2
  var SC_M2_CANON = '1lvy4VCfWPD7T_JZEsNy-6hqLC6GPBCC8';
  var SC_M2_DUP = '1D62X5MtmXcDKr1Oq0TaVKFa_yl4QVdh-';
  try {
    var canon = DriveApp.getFolderById(SC_M2_CANON);
    var dup = DriveApp.getFolderById(SC_M2_DUP);
    var moved = 0;
    var subFs = dup.getFolders();
    while (subFs.hasNext()) {
      var s = subFs.next();
      var ex = canon.getFoldersByName(s.getName());
      if (ex.hasNext()) {
        var dst = ex.next();
        var ff = s.getFiles();
        while (ff.hasNext()) { ff.next().moveTo(dst); moved++; }
        s.setTrashed(true);
      } else { s.moveTo(canon); moved++; }
    }
    var files = dup.getFiles();
    while (files.hasNext()) { files.next().moveTo(canon); moved++; }
    var hasLeft = dup.getFolders().hasNext() || dup.getFiles().hasNext();
    if (!hasLeft) { dup.setTrashed(true); Logger.log('Trashed SC-m2 dup'); }
    Logger.log('SC M2 merge: ' + moved + ' items moved');
  } catch(e) { Logger.log('SC M2 merge err: ' + e); }
  Logger.log('=== ' + trashed + ' BM trashed + SC M2 merged ===');
  return trashed;
}


// === Nettoyage Piccola Mia (doublons vides + audit suspects) ===
function nettoyerDoublonsPiccolaMia(){
  var PM_ROOT='1XZvEPR8mAo_BtftJ5qsoi-5dZ4Hr1s1o';
  // Doublons vides connus a trash
  var EMPTY_DUPS = {
    '1lWYu5kl5IH-63a7lij5LEAK7MrM1VADl':'Hyg Up (doublon de Hyg-up)',
    '1WYnB8dm3jlUu1-y-Fr7Dz0xPucKsbs1d':'Mael Distribution (doublon de Maeldistribution)',
    '1AsECp8ROl4qP17FLPYEoqxTII7520bkh':'Piccola Mia (self-ref)',
    '1MjVcO7EmdvwALZvWbzyhYD6mvGODDDsy':'Pennylane (self-ref)'
  };
  var trashed=0;
  for(var id in EMPTY_DUPS){
    try{
      var f=DriveApp.getFolderById(id);
      var has=f.getFolders().hasNext()||f.getFiles().hasNext();
      if(!has){f.setTrashed(true); trashed++; Logger.log('Trashed: '+EMPTY_DUPS[id]);} 
      else Logger.log('SKIP non vide: '+EMPTY_DUPS[id]);
    } catch(e){Logger.log('ERR '+id+': '+e);}
  }
  // Audit Bellomio dans Drive PM (anomalie: PDF mal route)
  Logger.log('--- AUDIT folders ---');
  var BELLOMIO_DUP='1Hh1wMfnwl0pd1wDosiZKtLEKBbUZlBY5';
  try{var bf=DriveApp.getFolderById(BELLOMIO_DUP); var subs=bf.getFolders(); while(subs.hasNext()){var s=subs.next(); var files=s.getFiles(); while(files.hasNext()){var fl=files.next(); Logger.log('Bellomio/'+s.getName()+'/'+fl.getName()+' size='+fl.getSize());}}}catch(e){}
  Logger.log('=== '+trashed+' doublons vides trash ===');
  return trashed;
}


// === Couleurs Drive Piccola Mia ===
var PICCOLA_MIA_ID = '1XZvEPR8mAo_BtftJ5qsoi-5dZ4Hr1s1o';
var COULEURS_PICCOLA_MIA = {
  "Carniato":"#f83a22", "Maeldistribution":"#16a765", "Hyg-up":"#fad165",
  "Cheville 35":"#cca6ac", "Armor Emballages":"#cabdbf", "Lucangeli":"#ffad47",
  "Flamigni":"#b99aff", "Verisure":"#4986e7", "SC M2":"#fa573c",
  "Bimpli":"#cca6ac", "Combohr":"#9fc6e7", "Metro":"#fbd75b",
  "EDF":"#8ed3f4", "Masse":"#fbe983", "Distrimalo":"#fad165",
  "Vinoegusto":"#b3dc6c", "La Via del Te":"#a479e2", "Gastrotiger":"#42d692",
  "Labovida":"#7bd148", "AME Hasle":"#4986e7", "APR35":"#9a9cff",
  "Bellomio":"#16a765", "Buffet Plus":"#fbd75b", "Deuba24":"#9a9cff",
  "Groupe GCA":"#4986e7", "Inforegistre":"#c2c2c2", "Mon Emballage":"#cabdbf",
  "PST35":"#a479e2", "Restoflash":"#4986e7", "RME":"#c2c2c2",
  "SUM Online":"#9a9cff", "Storycie":"#4986e7", "Thermifroid":"#9fc6e7",
  "Agence":"#a479e2", "Transfert Pierre":"#c2c2c2", "Autres":"#c2c2c2",
  "Papiers Service":"#c2c2c2", "Pack Prélèvements":"#a479e2", "Facture":"#c2c2c2"
};

function attribuerCouleursPiccolaMia(){
  var folders=DriveApp.getFolderById(PICCOLA_MIA_ID).getFolders();
  var count=0;
  while(folders.hasNext()){
    var f=folders.next(); var name=f.getName(); var c=COULEURS_PICCOLA_MIA[name];
    if(c){try{Drive.Files.update({folderColorRgb:c},f.getId()); count++; Logger.log('OK '+name+' -> '+c);}catch(e){}}
  }
  Logger.log('Done PM: '+count+' folders updated');
}
