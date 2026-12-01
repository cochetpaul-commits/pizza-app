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
