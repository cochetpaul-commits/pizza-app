import type { CSSProperties } from "react";

/**
 * Charte des pages « liste » (Base produits, Carte, 29/10/2026), partagée par la Cave, les
 * Empâtements et l'Inventaire : cadres blancs arrondis, en-têtes de colonne fins en capitales,
 * pastilles pleines, titres Oswald.
 *
 * Plus de liseré de couleur sur le côté dans les nouveaux écrans (demande de Paul du 24/12/2026) : un état se montre par
 * un surlignement (`surligne` : fond teinté très pâle et bord fin tout autour, comme un choix actif) et sa pastille.
 * Le module Réservations est passé à cette règle ; `liseret` ne reste que pour les autres modules, à reprendre.
 */
export const BORD = "#ddd6c8";
export const BORD_LIGNE = "#ece6db";
export const MUTED = "#6f6a61";
export const FAIBLE = "#a39d92";
export const FOND_SURVOL = "#f7f3ec";
export const ACCENT = "#D4775A";
export const BON = "#4a6741";
export const ATTENTION = "#b7791f";
/** Un ocre plus foncé que ATTENTION, pour du texte sur une pilule teintée (étiquettes des clients) : ATTENTION y est trop pâle */
export const OCRE_FONCE = "#8a5a12";
export const MAUVAIS = "#b4443a";
export const INFO = "#2563EB";
export const SOMBRE = "#1a1a1a";
export const OSWALD = "var(--font-oswald), Oswald, sans-serif";

/** Cadre blanc d'un tableau ou d'une liste */
export const CADRE: CSSProperties = { background: "#fff", border: `1px solid ${BORD}`, borderRadius: 14, overflow: "hidden" };
/** En-tête de colonne */
export const TH: CSSProperties = { background: "#faf7f1", textAlign: "left", fontSize: 11, letterSpacing: ".08em", textTransform: "uppercase", color: MUTED, padding: "10px 14px", borderBottom: `1px solid ${BORD}`, fontWeight: 700, whiteSpace: "nowrap" };
/** Cellule */
export const TD: CSSProperties = { padding: "9px 14px", borderBottom: `1px solid ${BORD_LIGNE}`, verticalAlign: "middle", fontSize: 13 };
/** Liseré de couleur à gauche d'une ligne (première cellule, largeur 6). À ne plus employer dans un nouvel écran : voir `surligne`. */
export const liseret = (couleur: string): CSSProperties => ({ ...TD, width: 6, padding: 0, background: couleur });
/** Bouton pilule blanc */
export const BTN: CSSProperties = { border: `1px solid ${BORD}`, borderRadius: 20, background: "#fff", padding: "6px 12px", fontSize: 13, cursor: "pointer", color: "#1a1a1a", fontWeight: 600, fontFamily: "inherit", whiteSpace: "nowrap" };
/** Pilule de filtre : bord terracotta quand active */
export const filtre = (actif: boolean): CSSProperties => ({ ...BTN, borderColor: actif ? ACCENT : BORD, background: actif ? "#f5e9e2" : "#fff", fontWeight: actif ? 700 : 500 });
/** Pastille pleine : fond teinté, texte à la couleur */
export const pastille = (couleur: string, fond?: string): CSSProperties => ({ display: "inline-block", fontSize: 11, fontWeight: 700, padding: "2px 8px", borderRadius: 8, whiteSpace: "nowrap", background: fond ?? alpha(couleur, 0.12), color: couleur, lineHeight: 1.5 });
/** Titre de page (bureau 28, téléphone 22) */
export const h1 = (bureau: boolean): CSSProperties => ({ fontFamily: OSWALD, fontWeight: 700, fontSize: bureau ? 28 : 22, textTransform: "uppercase", letterSpacing: ".02em", margin: 0, lineHeight: 1.05, color: "#1a1a1a" });
/** Intertitre fin en capitales */
export const INTERTITRE: CSSProperties = { fontSize: 11, textTransform: "uppercase", letterSpacing: ".1em", color: MUTED, fontWeight: 700 };
/** Champ de saisie */
// Un champ posé dans un intitulé en capitales (INTERTITRE) ne doit pas en hériter le gras ni l'espacement
export const CHAMP: CSSProperties = { font: "inherit", fontSize: 14, fontWeight: 400, letterSpacing: "normal", textTransform: "none", color: "#1a1a1a", minWidth: 0, padding: "7px 10px", border: `1px solid ${BORD}`, borderRadius: 10, background: "#fff", boxSizing: "border-box", height: 36 };

/** La couleur très pâle, posée sur du blanc : une teinte pleine, qui reste lisible par-dessus une liste */
export function teinte(hex: string, a = 0.09): string {
  const m = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  return `#${[(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => Math.round(255 - (255 - c) * a).toString(16).padStart(2, "0")).join("")}`;
}
/** Surlignement d'un état ou d'un choix : fond teinté très pâle et bord fin de la même couleur, tout autour. Jamais de bande sur un seul côté. */
export const surligne = (couleur: string): CSSProperties => ({ background: teinte(couleur), border: `1px solid ${couleur}` });
/** Message d'état, écrit en clair : surligné à la couleur de l'état */
export const messageEtat = (couleur: string): CSSProperties => ({ ...surligne(couleur), borderRadius: 10, padding: "10px 14px", fontSize: 13, lineHeight: 1.45 });
/** Ligne d'un tableau à la couleur de son état : un fond teinté sur toute la ligne, sans bord (il coupait les coins arrondis du bloc) */
export const ligneSurlignee = (couleur: string): CSSProperties => ({ background: teinte(couleur, 0.08) });

/** La même couleur, assombrie : le texte d'une pastille sur son fond teinté */
export function foncee(hex: string, part = 0.35): string {
  const m = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return hex;
  return `#${[0, 2, 4].map((i) => Math.round(parseInt(m[1].slice(i, i + 2), 16) * (1 - part) + 26 * part).toString(16).padStart(2, "0")).join("")}`;
}
export function alpha(hex: string, a: number): string {
  const m = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${a})`;
}
