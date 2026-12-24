"use client";

import { useSyncExternalStore } from "react";

/**
 * Menu de gauche rétracté (24/12/2026, demande de Paul) : le burger de la barre du haut le réduit à une colonne
 * d'icônes ou le remet, et la page prend la place. Le choix est gardé sur l'appareil. Sans effet sur téléphone, où le menu est déjà un tiroir.
 */
const CLE = "menu:replie";
const abonnes = new Set<() => void>();
/** Sert quand le stockage de l'appareil est refusé : le bouton marche quand même, jusqu'au rechargement */
let secours = false;

function lire(): boolean {
  try { return localStorage.getItem(CLE) === "1"; } catch { return secours; }
}
const abonner = (f: () => void) => {
  abonnes.add(f);
  // Un autre onglet qui change le réglage : on suit
  window.addEventListener("storage", f);
  return () => { abonnes.delete(f); window.removeEventListener("storage", f); };
};

export function useMenuReplie(): boolean {
  return useSyncExternalStore(abonner, lire, () => false);
}
export function replierMenu(replie: boolean) {
  secours = replie;
  try { localStorage.setItem(CLE, replie ? "1" : "0"); } catch { /* stockage indisponible */ }
  abonnes.forEach((f) => f());
}
