"use client";

import React, { type CSSProperties, type ReactNode } from "react";
import { ACCENT, ATTENTION, BON, BORD, BORD_LIGNE, BTN, CADRE, FAIBLE, MAUVAIS, MUTED, OSWALD, SOMBRE, pastille } from "@/components/ui/charte";
import { useLarge } from "@/hooks/useBureau";

/**
 * Un cadre de la page des réglages du cahier (24/12/2026) : un sujet, ses lignes (libellé et phrase d'aide à gauche,
 * champs à droite ; les uns sous les autres sur téléphone et iPad), et son propre bouton « Enregistrer », grisé tant que
 * rien n'a changé. Le résultat de l'enregistrement et la date de la dernière modification s'écrivent dans le cadre.
 */
export type EtatCadre = { envoi?: boolean; ok?: boolean; erreur?: string };

export const AIDE: CSSProperties = { fontSize: 12.5, color: MUTED, lineHeight: 1.45 };
const messageDe = (couleur: string): CSSProperties => ({ borderRadius: 10, background: "#f7f3ec", boxShadow: `inset 6px 0 0 ${couleur}`, padding: "10px 14px 10px 18px", fontSize: 13, lineHeight: 1.45 });

export function CadreReglage({ id, titre, sous, vise, modifie, etat, miseAJour, enregistrer, annuler, action, children }: {
  /** L'ancre du cadre dans la page (`?reglage=<id>`) */
  id: string;
  titre: string;
  sous?: ReactNode;
  /** Le cadre demandé par l'adresse : bord sombre, et la page y porte le focus du clavier */
  vise?: boolean;
  /** Des changements ne sont pas encore enregistrés */
  modifie?: boolean;
  etat?: EtatCadre;
  /** « Mise à jour le …, par … », ou rien si le cadre n'a jamais été changé */
  miseAJour?: string | null;
  /** Absent : le cadre n'a rien à enregistrer (il mène ailleurs par `action`) */
  enregistrer?: () => void;
  annuler?: () => void;
  action?: ReactNode;
  children?: ReactNode;
}) {
  const actif = !!modifie && !etat?.envoi;
  return (
    <section id={id} tabIndex={-1} aria-labelledby={`${id}-titre`} style={{ ...CADRE, minWidth: 0, outline: "none", scrollMarginTop: "calc(84px + env(safe-area-inset-top, 0px))", borderColor: vise ? SOMBRE : BORD, boxShadow: modifie ? `inset 6px 0 0 ${ATTENTION}` : undefined }}>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10, padding: "14px 16px 12px" }}>
        <div style={{ flex: "1 1 200px", minWidth: 0 }}>
          <h2 id={`${id}-titre`} style={{ fontFamily: OSWALD, fontWeight: 700, fontSize: 15, textTransform: "uppercase", letterSpacing: ".04em", color: SOMBRE, margin: 0 }}>{titre}</h2>
          {sous && <div style={{ ...AIDE, marginTop: 2 }}>{sous}</div>}
        </div>
        {modifie && <span style={pastille(ATTENTION)}>Non enregistré</span>}
        {action}
      </div>
      {children}
      {enregistrer && (
        <div style={{ borderTop: `1px solid ${BORD_LIGNE}`, padding: "12px 16px", display: "grid", gap: 10 }}>
          {etat?.erreur && <div role="alert" style={messageDe(MAUVAIS)}>{etat.erreur}</div>}
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10 }}>
            <span style={{ ...AIDE, flex: "1 1 180px", minWidth: 0 }}>{miseAJour ?? ""}</span>
            {etat?.ok && !modifie && <span role="status" style={pastille(BON)}>Enregistré</span>}
            {modifie && annuler && <button type="button" style={{ ...BTN, border: "none", background: "transparent", color: MUTED, padding: "6px 4px" }} disabled={etat?.envoi} onClick={annuler}>Annuler mes changements</button>}
            <button type="button" disabled={!actif} onClick={enregistrer}
              style={actif ? { ...BTN, background: ACCENT, border: `1px solid ${ACCENT}`, color: "#fff" } : { ...BTN, background: BORD_LIGNE, border: `1px solid ${BORD_LIGNE}`, color: FAIBLE, cursor: "default" }}>
              {etat?.envoi ? "Enregistrement…" : "Enregistrer"}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

/**
 * Une ligne d'un cadre. Sur grand écran (≥ 1100 px) : le libellé et sa phrase d'aide à gauche, les champs à droite.
 * Sur téléphone et iPad (la colonne des champs y serait trop étroite), ou pour un contenu large (tableau, liste) :
 * les champs sous le libellé, sur toute la largeur.
 */
export function Ligne({ libelle, aide, large, children }: { libelle: ReactNode; aide?: ReactNode; large?: boolean; children?: ReactNode }) {
  const grand = useLarge();
  const cote = grand && !large;
  return (
    <div style={{ borderTop: `1px solid ${BORD_LIGNE}`, padding: "14px 16px", display: "grid", gap: cote ? 20 : 10, gridTemplateColumns: cote ? "minmax(0, 5fr) minmax(0, 6fr)" : "minmax(0, 1fr)", alignItems: "start" }}>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 14, fontWeight: 600, color: SOMBRE }}>{libelle}</div>
        {aide && <div style={{ ...AIDE, marginTop: 4 }}>{aide}</div>}
      </div>
      {children != null && <div style={{ minWidth: 0, display: "grid", gap: 8, justifyItems: cote ? "end" : "stretch" }}>{children}</div>}
    </div>
  );
}

/** Des champs côte à côte, qui passent à la ligne plutôt que de déborder ; à droite sur grand écran, comme `Ligne` */
export function Rangee({ children, gap = 8 }: { children: ReactNode; gap?: number }) {
  const grand = useLarge();
  return <div style={{ display: "flex", flexWrap: "wrap", gap, alignItems: "center", justifyContent: grand ? "flex-end" : "flex-start", minWidth: 0, maxWidth: "100%" }}>{children}</div>;
}
