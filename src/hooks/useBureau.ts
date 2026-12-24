"use client";

import { useCallback, useSyncExternalStore } from "react";

const REQUETE = "(min-width: 768px)";

function abonner(rappel: () => void) {
  const mq = window.matchMedia(REQUETE);
  mq.addEventListener("change", rappel);
  return () => mq.removeEventListener("change", rappel);
}

/**
 * Vrai sur ordinateur et tablette (barre latérale affichée, ≥ 768 px), faux sur téléphone.
 * Même point de rupture que la mise en page (globals.css) : une page peut proposer une
 * présentation bureau sans toucher à sa version mobile. Côté serveur : faux (mobile d'abord).
 */
export function useBureau(): boolean {
  return useSyncExternalStore(abonner, () => window.matchMedia(REQUETE).matches, () => false);
}

const REQUETE_LARGE = "(min-width: 1100px)";

function abonnerLarge(rappel: () => void) {
  const mq = window.matchMedia(REQUETE_LARGE);
  mq.addEventListener("change", rappel);
  return () => mq.removeEventListener("change", rappel);
}

/**
 * Vrai sur un grand écran (≥ 1100 px) : les tableaux à beaucoup de colonnes (éditeur de commande,
 * commande simplifiée, feuille d'inventaire) y tiennent en largeur. Sur iPad (768–1099 px) ces
 * écrans gardent la mise en page bureau (barre latérale, tuiles, cadres) mais leurs lignes passent
 * en trois colonnes, comme sur téléphone, au lieu d'un tableau à faire défiler.
 */
export function useLarge(): boolean {
  return useSyncExternalStore(abonnerLarge, () => window.matchMedia(REQUETE_LARGE).matches, () => false);
}

/**
 * Vrai quand la fenêtre fait au moins `px` de large : pour une page dont la mise en page change à une largeur qui
 * n'est ni celle du téléphone ni celle du grand écran (une colonne de sous-menus à gauche dès l'iPad couché, par exemple).
 * Côté serveur : faux.
 */
export function useLargeurMin(px: number): boolean {
  const requete = `(min-width: ${px}px)`;
  const abonnement = useCallback((rappel: () => void) => {
    const mq = window.matchMedia(requete);
    mq.addEventListener("change", rappel);
    return () => mq.removeEventListener("change", rappel);
  }, [requete]);
  return useSyncExternalStore(abonnement, () => window.matchMedia(requete).matches, () => false);
}

const REQUETE_DEUX_VOLETS = "(min-width: 1100px), (min-width: 1000px) and (orientation: landscape)";

function abonnerDeuxVolets(rappel: () => void) {
  const mq = window.matchMedia(REQUETE_DEUX_VOLETS);
  mq.addEventListener("change", rappel);
  return () => mq.removeEventListener("change", rappel);
}

/**
 * Vrai sur un ordinateur ou un iPad couché : deux volets tiennent côte à côte à droite de la barre latérale (la liste et le
 * plan de salle du cahier). Faux sur un iPad debout, même le grand (1024 px de large), et sur téléphone. Côté serveur : faux.
 */
export function useDeuxVolets(): boolean {
  return useSyncExternalStore(abonnerDeuxVolets, () => window.matchMedia(REQUETE_DEUX_VOLETS).matches, () => false);
}
