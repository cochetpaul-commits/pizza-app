"use client";

import React, { type CSSProperties, type ReactNode } from "react";
import { ACCENT, ATTENTION, BON, BORD_LIGNE, BTN, CADRE, FAIBLE, MAUVAIS, MUTED, OSWALD, SOMBRE, pastille } from "@/components/ui/charte";
import { useLargeurMin } from "@/hooks/useBureau";

/**
 * Un cadre de la page des réglages du cahier (24/12/2026) : quelques réglages qui vont ensemble, en lignes (libellé et
 * phrase d'aide à gauche, champs à droite ; les uns sous les autres quand la place manque) ou en bloc, et son propre
 * bouton « Enregistrer », grisé tant que rien n'a changé. Le résultat de l'enregistrement et la date de la dernière
 * modification s'écrivent dans le cadre. La page range les cadres par sous-menu : le titre du sous-menu est un h2,
 * celui du cadre un h3.
 */
/**
 * Les champs passent à droite du libellé quand le cadre est assez large : la page a une colonne de sous-menus à gauche
 * (≥ 1000 px), il faut donc une fenêtre d'au moins 1320 px pour que le cadre garde la largeur qu'il avait à 1100 px.
 */
const LARGEUR_COTE_A_COTE = 1320;
export type EtatCadre = { envoi?: boolean; ok?: boolean; erreur?: string };

export const AIDE: CSSProperties = { fontSize: 12.5, color: MUTED, lineHeight: 1.45 };
const messageDe = (couleur: string): CSSProperties => ({ borderRadius: 10, background: "#f7f3ec", boxShadow: `inset 6px 0 0 ${couleur}`, padding: "10px 14px 10px 18px", fontSize: 13, lineHeight: 1.45 });

export function CadreReglage({ id, titre, sous, modifie, etat, occupe, miseAJour, enregistrer, annuler, action, children }: {
  /** Le nom du cadre (CADRES_REGLAGES), ou un nom libre pour un cadre qui ne s'enregistre pas */
  id: string;
  titre: string;
  sous?: ReactNode;
  /** Des changements ne sont pas encore enregistrés */
  modifie?: boolean;
  etat?: EtatCadre;
  /** Un autre enregistrement de la page est en cours : le bouton attend */
  occupe?: boolean;
  /** « Mise à jour le …, par … », ou rien si le cadre n'a jamais été changé */
  miseAJour?: string | null;
  /** Absent : le cadre n'a rien à enregistrer (il mène ailleurs par `action`) */
  enregistrer?: () => void;
  annuler?: () => void;
  action?: ReactNode;
  children?: ReactNode;
}) {
  const actif = !!modifie && !etat?.envoi && !occupe;
  return (
    <section id={`cadre-${id}`} aria-labelledby={`cadre-${id}-titre`} style={{ ...CADRE, minWidth: 0, boxShadow: modifie ? `inset 6px 0 0 ${ATTENTION}` : undefined }}>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10, padding: "14px 16px 12px" }}>
        <div style={{ flex: "1 1 200px", minWidth: 0 }}>
          <h3 id={`cadre-${id}-titre`} style={{ fontFamily: OSWALD, fontWeight: 700, fontSize: 15, textTransform: "uppercase", letterSpacing: ".04em", color: SOMBRE, margin: 0 }}>{titre}</h3>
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
 * Une ligne d'un cadre. Sur grand écran (LARGEUR_COTE_A_COTE) : le libellé et sa phrase d'aide à gauche, les champs à droite.
 * Sur téléphone, iPad et petit ordinateur (la colonne des champs y serait trop étroite), ou pour un contenu large
 * (tableau, liste) : les champs sous le libellé, sur toute la largeur.
 */
export function Ligne({ libelle, aide, large, children }: { libelle: ReactNode; aide?: ReactNode; large?: boolean; children?: ReactNode }) {
  const grand = useLargeurMin(LARGEUR_COTE_A_COTE);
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

/** Le contenu d'un cadre qui n'a pas besoin de libellé (son titre le dit déjà) : un tableau, une liste, quelques champs, sur toute la largeur */
export function Bloc({ children }: { children: ReactNode }) {
  return <div style={{ borderTop: `1px solid ${BORD_LIGNE}`, padding: "14px 16px", display: "grid", gap: 10, minWidth: 0 }}>{children}</div>;
}

/** Des champs côte à côte, qui passent à la ligne plutôt que de déborder ; à droite sur grand écran, comme `Ligne` (à gauche dans un `Bloc` : `debut`) */
export function Rangee({ children, gap = 8, debut }: { children: ReactNode; gap?: number; debut?: boolean }) {
  const grand = useLargeurMin(LARGEUR_COTE_A_COTE);
  return <div style={{ display: "flex", flexWrap: "wrap", gap, alignItems: "center", justifyContent: grand && !debut ? "flex-end" : "flex-start", minWidth: 0, maxWidth: "100%" }}>{children}</div>;
}
