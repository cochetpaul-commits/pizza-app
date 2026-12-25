"use client";

import React, { type CSSProperties } from "react";
import { MUTED, alpha } from "@/components/ui/charte";
import { iconeEtiquette } from "@/components/reservations/IconesEtiquettes";
import { couleurEtiquette, rangerEtiquettes, type CatalogueEtiquettes } from "@/lib/reservationsEtiquettes";

/**
 * L'étiquette d'un client, la même partout (26/12/2026) : fiche client, liste du fichier clients, fiche d'une
 * réservation, nouveau client, choix des étiquettes et réglages. Une pilule teintée à la couleur de sa catégorie,
 * pleine quand elle est choisie. Avec `onClick` c'est un bouton, assez haut pour le doigt ; sinon une simple mention.
 */
const VIDE: CatalogueEtiquettes = { categories: [] };

export function PiluleEtiquette({ nom, couleur, choisie = false, onClick, libelle }: {
  nom: string; couleur: string;
  /** Pleine : l'étiquette est posée sur la fiche (choix des étiquettes) */
  choisie?: boolean;
  onClick?: () => void;
  /** Ce que le bouton fait, pour un lecteur d'écran, quand il ne sert pas à choisir */
  libelle?: string;
}) {
  const style: CSSProperties = {
    display: "inline-flex", alignItems: "center", gap: onClick ? 7 : 4, maxWidth: "100%", boxSizing: "border-box", borderRadius: 999, textAlign: "left", overflowWrap: "anywhere", whiteSpace: "normal",
    border: `1px solid ${choisie ? couleur : alpha(couleur, 0.4)}`, background: choisie ? couleur : alpha(couleur, 0.12), color: choisie ? "#fff" : couleur, fontWeight: 700, fontFamily: "inherit",
    ...(onClick ? { minHeight: 40, padding: "6px 14px", fontSize: 14, lineHeight: 1.25, cursor: "pointer" } : { padding: "2px 9px", fontSize: 12, lineHeight: 1.4 }),
  };
  // Le dessin est tiré du nom : un composant déjà fait, pas un nouveau à chaque affichage
  const dessin = React.createElement(iconeEtiquette(nom), { size: onClick ? 17 : 13, "aria-hidden": true, style: { flex: "none" } });
  if (!onClick) return <span style={style}>{dessin}{nom}</span>;
  return <button type="button" className="bouton-rond" aria-label={libelle} aria-pressed={libelle ? undefined : choisie} style={style} onClick={onClick}>{dessin}<span style={{ minWidth: 0 }}>{nom}</span></button>;
}

/**
 * Les étiquettes d'une fiche, dans l'ordre du catalogue (hors catalogue en dernier). `max` : au-delà, « +2 » dit
 * combien il en reste. Rend un fragment : c'est la rangée de l'écran appelant qui les espace.
 */
export function ListeEtiquettes({ catalogue, noms, max }: { catalogue: CatalogueEtiquettes | null | undefined; noms: readonly string[]; max?: number }) {
  const c = catalogue ?? VIDE, liste = rangerEtiquettes(c, noms).flatMap((r) => r.etiquettes), reste = max != null ? liste.slice(max) : [];
  return (
    <>
      {(max != null ? liste.slice(0, max) : liste).map((e) => <PiluleEtiquette key={e} nom={e} couleur={couleurEtiquette(c, e)} />)}
      {reste.length > 0 && <span style={{ color: MUTED, fontSize: 12 }} title={reste.join(", ")}>+{reste.length}</span>}
    </>
  );
}
