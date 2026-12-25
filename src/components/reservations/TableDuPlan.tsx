"use client";

import React, { type CSSProperties } from "react";
import { BON, BORD, BORD_LIGNE, FAIBLE, MUTED, OSWALD, SOMBRE } from "@/components/ui/charte";
import { type Reservation } from "@/lib/reservations";
import { COULEUR_TEINTE } from "@/lib/reservationsEtiquettes";
import type { TablePlan } from "@/lib/reservationsPlan";
import type { Destination } from "@/lib/reservationsDeplacement";
import { COULEUR_ETAT, chaisesDe, fondTable, lignesInfo, lignesNom, partsTable } from "@/lib/reservationsSurTable";

/**
 * Une table du plan (24/12/2026) : ses chaises, son numéro, et qui l'occupe. Occupée, elle est remplie à la couleur douce de
 * l'état et montre le nom, l'heure et les couverts ; deux réservations qui se suivent se partagent la table, et chaque
 * moitié se touche et se glisse seule.
 */
const INTERLIGNE = 1.15;

/** Les chaises autour d'une table, à poser dans son cadre. Les mêmes sur le plan du service et dans l'atelier : le sens de la table s'y lit pareil. */
export function Chaises({ t, pxParMetre, couleur = BORD }: { t: TablePlan; pxParMetre: number; couleur?: string }) {
  return (
    <div aria-hidden="true" data-chaises="" style={{ position: "absolute", inset: 0, pointerEvents: "none" }}>
      {chaisesDe(t).map((c, i) => <span key={i} style={{ position: "absolute", left: `calc(50% + ${(c.x / 100) * pxParMetre}px)`, top: `calc(50% + ${(c.y / 100) * pxParMetre}px)`, width: 0.36 * pxParMetre, height: Math.max(3, 0.08 * pxParMetre), borderRadius: 4, background: couleur, transform: `translate(-50%, -50%) rotate(${c.angle}deg)` }} />)}
    </div>
  );
}

export function TableDuPlan({ t, place, pxParMetre, resas, fermee, titre, allumees, choisie, glissee, destination, visee, temps, propsResa, ouvrirListe, nouvelle }: {
  t: TablePlan;
  /** Sa position dans la salle (`boite`) */
  place: CSSProperties; pxParMetre: number;
  /** Ses réservations du service, celles qui comptent */
  resas: Reservation[];
  /** Fermée à l'heure regardée (« Arrivée à ») */
  fermee: boolean;
  /** Ce que dit une table libre : ses places, ses heures */
  titre: string;
  /** Les réservations survolées dans la liste ou sur le plan */
  allumees: string | null; choisie: boolean;
  /** La réservation qu'on est en train de glisser, et où elle irait sur cette table ; null : aucun geste en cours */
  glissee: string | null; destination: Destination | null;
  /** Cette table serait prise si on lâchait maintenant */
  visee: boolean;
  /** Le temps passé à table (« 1h36 ») ; null tant que les clients ne sont pas assis */
  temps: (r: Reservation) => string | null;
  /** Survol, appui, clavier et libellé d'une réservation : les mêmes que dans les listes du plan */
  propsResa: (r: Reservation) => React.ButtonHTMLAttributes<HTMLButtonElement>;
  ouvrirListe: () => void;
  nouvelle: () => void;
}) {
  const { parts, reste } = partsTable(resas), l = (t.l / 100) * pxParMetre, p = (t.p / 100) * pxParMetre, cote = Math.min(l, p), rond = t.forme === "rond";
  const rayon = rond ? "50%" : Math.max(4, cote * 0.16), liberee = resas.length > 0 && parts.length === 0;
  // Deux moitiés l'une sous l'autre, pour garder la largeur du nom ; côte à côte seulement sur une table bien plus large que haute
  const coteACote = l > p * 1.5;
  const eteinte = destination != null && destination.etat !== "libre" && destination.etat !== "meme";
  const bord = destination?.etat === "libre" ? `2px solid ${BON}` : `1px ${t.bloquee ? "dashed" : "solid"} ${parts[0] ? COULEUR_ETAT[parts[0].statut] : t.bloquee || fermee ? FAIBLE : BORD}`;
  const allumee = parts.some((r) => r.id === allumees);
  const BOUTON: CSSProperties = { border: "none", padding: 0, margin: 0, font: "inherit", color: SOMBRE, cursor: "pointer", overflow: "hidden", display: "grid", gridTemplateColumns: "minmax(0, 1fr)", alignContent: "center", justifyItems: "center", lineHeight: INTERLIGNE, minWidth: 0, minHeight: 0, userSelect: "none", WebkitUserSelect: "none", WebkitTouchCallout: "none" };

  const contenu = (r: Reservation) => {
    const large = parts.length > 1 && coteACote ? l / 2 : l, haut = parts.length > 1 && !coteACote ? p / 2 : p;
    // Dans un rond, le texte n'a pas toute la largeur ; ailleurs, juste une petite marge
    const dedans = large * (rond ? 0.82 : 1) - 6, taille = Math.max(9, Math.min(13, large / 7.5, haut / 2.5)), lignes = Math.max(1, Math.floor((haut - 2) / (taille * INTERLIGNE)));
    const info = lignesInfo(r, dedans, lignes - 1, taille, temps(r)), nom = lignesNom(r, dedans, lignes - info.length, taille);
    const ligne = (texte: string, gras: number, i: string): React.ReactNode => <span key={i} style={{ fontSize: taille, fontWeight: gras, whiteSpace: "nowrap", maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis" }}>{texte}</span>;
    return <>{nom.map((x, i) => ligne(x, 700, `n${i}`))}{lignes > 1 && info.map((x, i) => ligne(x, 500, `i${i}`))}</>;
  };

  return (
    <div data-table={t.nom} style={{ ...place, zIndex: allumee || visee ? 3 : 1, opacity: eteinte && !visee ? 0.45 : 1 }}>
      <Chaises t={t} pxParMetre={pxParMetre} />
      <div style={{ position: "absolute", inset: 0, boxSizing: "border-box", border: bord, borderRadius: rayon, overflow: "hidden", background: parts.length > 1 ? COULEUR_ETAT[parts[1].statut] : fermee && parts.length === 0 ? BORD_LIGNE : "#fff",
        display: "grid", gap: parts.length > 1 ? 1 : 0, gridTemplate: parts.length > 1 ? (coteACote ? "minmax(0, 1fr) / repeat(2, minmax(0, 1fr))" : "repeat(2, minmax(0, 1fr)) / minmax(0, 1fr)") : "minmax(0, 1fr) / minmax(0, 1fr)",
        boxShadow: visee ? `0 0 0 3px ${SOMBRE}` : choisie || (allumee && parts.length === 1) ? `0 0 0 3px ${SOMBRE}` : "none" }}>
        {parts.length === 0
          ? (
            <button type="button" title={titre} aria-label={titre} style={{ ...BOUTON, background: "transparent", color: fermee ? MUTED : t.bloquee ? FAIBLE : SOMBRE }} onClick={nouvelle}>
              <span style={{ fontFamily: OSWALD, fontWeight: 700, fontSize: Math.max(10, Math.min(17, cote * 0.3)) }}>{t.nom}</span>
              {cote >= 34 && <span style={{ fontSize: Math.max(9, Math.min(11, cote * 0.19)), color: t.bloquee && !fermee ? FAIBLE : MUTED }}>{t.bloquee ? "bloquée" : fermee ? "fermée" : liberee ? "libérée" : t.min === t.max ? `${t.max} p` : `${t.min}-${t.max} p`}</span>}
            </button>
          )
          : parts.map((r) => (
            <button key={r.id} type="button" {...propsResa(r)}
              style={{ ...BOUTON, cursor: "grab", background: fondTable(r.statut), opacity: glissee === r.id ? 0.5 : 1, boxShadow: parts.length > 1 && allumees === r.id ? `inset 0 0 0 2px ${SOMBRE}` : "none" }}>{contenu(r)}</button>
          ))}
      </div>
      {parts.length > 0 && <span aria-hidden="true" style={{ position: "absolute", top: -10, left: rond ? -2 : -10, pointerEvents: "none", background: "#fff", border: `1px solid ${BORD}`, borderRadius: 7, padding: "0 4px", fontFamily: OSWALD, fontWeight: 700, fontSize: 10.5, lineHeight: "14px", color: SOMBRE }}>{t.nom}</span>}
      {/* La couleur choisie pour la réservation : un point cerné de blanc. Le remplissage reste à l'état. */}
      {parts.some((r) => r.couleur) && <span aria-hidden="true" style={{ position: "absolute", top: -4, right: rond ? 4 : -3, display: "flex", gap: 1, pointerEvents: "none" }}>{parts.map((r) => r.couleur && <span key={r.id} style={{ width: 9, height: 9, borderRadius: 5, background: COULEUR_TEINTE[r.couleur], border: "1px solid #fff" }} />)}</span>}
      {reste > 0 && <button type="button" onClick={ouvrirListe} aria-label={`Table ${t.nom} : ${reste} autre${reste > 1 ? "s" : ""} réservation${reste > 1 ? "s" : ""}, voir la liste`} style={{ position: "absolute", right: -18, bottom: -18, width: 40, height: 40, padding: 0, border: "none", background: "transparent", display: "grid", placeItems: "center", font: "inherit", cursor: "pointer" }}>
        <span style={{ minWidth: 26, height: 22, boxSizing: "border-box", padding: "0 5px", border: `1px solid ${SOMBRE}`, borderRadius: 11, background: "#fff", color: SOMBRE, fontSize: 11.5, fontWeight: 700, lineHeight: "20px" }}>+{reste}</span>
      </button>}
    </div>
  );
}
