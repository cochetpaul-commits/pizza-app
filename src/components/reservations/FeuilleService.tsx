"use client";

import React from "react";
import { createPortal } from "react-dom";
import { LIBELLE_SERVICE } from "@/components/reservations/commun";
import type { ServiceResa } from "@/lib/reservations";
import { LIGNES_VIDES, dateFeuille, editionFeuille, totalFeuille, type Feuille, type LigneFeuille } from "@/lib/reservationsFeuille";

/**
 * La feuille de service (24/12/2026) : invisible à l'écran, seule sur le papier. Elle est posée directement dans <body>, à
 * côté de l'appli et non dedans : l'impression masque tout le reste d'un coup (menu, barres, fenêtres, voiles), et la feuille
 * n'est ni « fixed » ni dans un cadre à hauteur fixe, donc elle court sur autant de pages qu'il faut.
 */
export function FeuilleService({ feuille, etabNom, jour, service, edite, lu, suite }: {
  /** Une autre feuille est déjà sortie : celle-ci commence une page */
  suite?: boolean;
  feuille: Feuille; etabNom: string; jour: string; service: ServiceResa;
  /** L'heure qu'il est, et celle de la dernière lecture réussie du cahier */
  edite: { jour: string; heure: string }; lu: { jour: string; heure: string } | null;
}) {
  return createPortal(
    <div className={`resa-feuille${suite ? " rf-suite" : ""}`}>
      <style>{STYLE}</style>
      <div className="rf-titre">{etabNom}</div>
      <div className="rf-date">{dateFeuille(jour)}, {LIBELLE_SERVICE[service]}</div>
      <div className="rf-total"><b>{totalFeuille(feuille)}</b><span>{editionFeuille(edite, lu)}</span></div>
      {feuille.lignes.length > 0 ? <Tableau lignes={feuille.lignes} /> : <p>Aucune réservation confirmée sur ce service.</p>}
      {feuille.demandes.length > 0 && <Tableau titre="Demandes en attente de réponse" lignes={feuille.demandes} />}
      {feuille.listeAttente.length > 0 && <Tableau titre="Liste d'attente (hors du total)" lignes={feuille.listeAttente} />}
      <Tableau titre="Clients de passage" lignes={[]} vides={LIGNES_VIDES} />
      <p className="rf-pied">Les allergies et les notes qui ne sont que sur la fiche d&apos;un client ne figurent pas ici : à demander à table.</p>
    </div>,
    document.body,
  );
}

/** Le titre est dans l'en-tête du tableau : il ne reste jamais seul en bas d'une page, et se répète avec les colonnes */
function Tableau({ titre, lignes, vides = 0 }: { titre?: string; lignes: LigneFeuille[]; vides?: number }) {
  return (
    <table className="rf-tableau">
      <colgroup><col style={{ width: "7%" }} /><col style={{ width: "21%" }} /><col style={{ width: "7%" }} /><col style={{ width: "13%" }} /><col style={{ width: "15%" }} /><col /><col style={{ width: "8%" }} /></colgroup>
      <thead>
        {titre && <tr><th colSpan={7} scope="colgroup" className="rf-groupe">{titre}</th></tr>}
        <tr>{["Heure", "Nom", "Couv.", "Table", "Téléphone", "Notes et repères", "Arrivé"].map((x) => <th key={x} scope="col">{x}</th>)}</tr>
      </thead>
      <tbody>
        {lignes.map((l) => (
          <tr key={l.id}>
            <td><b>{l.heure}</b></td><td><b>{l.nom}</b></td><td className="rf-milieu"><b>{l.couverts}</b></td>
            <td>{l.table && <b>{l.table}</b>}{l.zone && <div>{l.zone}</div>}</td>
            <td>{l.telephone}</td>
            <td>{l.notes && <div className="rf-notes">{l.notes}</div>}{l.reperes.length > 0 && <b>{l.reperes.join(" · ")}</b>}</td>
            <td className="rf-milieu"><span className="rf-case" /></td>
          </tr>
        ))}
        {Array.from({ length: vides }, (_, i) => <tr key={`vide-${i}`} className="rf-vide">{Array.from({ length: 6 }, (_, k) => <td key={k} />)}<td className="rf-milieu"><span className="rf-case" /></td></tr>)}
      </tbody>
    </table>
  );
}

// Les « !important » des tableaux répondent à ceux de globals.css (en-têtes gris pâle, pas de filet sous la dernière ligne)
const STYLE = `
.resa-feuille{display:none}
@media print{
@page{size:A4 portrait;margin:12mm 10mm}
html,body{background:#fff!important;height:auto!important;min-height:0!important;overflow:visible!important}
body>*:not(.resa-feuille){display:none!important}
.resa-feuille{display:block;color:#000;background:#fff;font-size:10.5pt;line-height:1.3;font-weight:400}
.rf-suite{break-before:page;page-break-before:always}
.resa-feuille p{margin:4mm 0}
.rf-titre{font-size:17pt;font-weight:700}
.rf-date{font-size:13pt;font-weight:700;margin-top:1mm}
.rf-total{display:flex;flex-wrap:wrap;justify-content:space-between;gap:1mm 6mm;margin:2mm 0 3mm}
.rf-tableau{width:calc(100% - 1px);table-layout:fixed;border-collapse:collapse;margin-bottom:5mm}
.rf-tableau thead{display:table-header-group}
.rf-tableau tr{break-inside:avoid;page-break-inside:avoid}
.resa-feuille .rf-tableau th{color:#000!important;font-size:8.5pt!important;font-weight:700!important;letter-spacing:0!important;text-transform:none!important;text-align:left;padding:1mm 1.5mm;border:1px solid #000!important}
.resa-feuille .rf-tableau th.rf-groupe{font-size:11pt!important;border-width:0 0 1px!important;padding:0 0 1mm}
.resa-feuille .rf-tableau td{border:1px solid #000!important;padding:1.3mm 1.5mm;vertical-align:top;overflow-wrap:anywhere;break-inside:avoid;page-break-inside:avoid}
.resa-feuille .rf-tableau td.rf-milieu{text-align:center}
.rf-notes{white-space:pre-line}
.rf-vide td{height:9mm;box-sizing:border-box}
.rf-case{display:inline-block;width:4.5mm;height:4.5mm;border:1px solid #000}
.resa-feuille .rf-pied{font-size:9pt;margin:0}
}
`;
