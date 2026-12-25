"use client";

import { useRef, type TouchEvent } from "react";

/**
 * Balayer du doigt, de côté, pour passer au suivant ou au précédent (25/12/2026, demande de Paul) : les mois du calendrier,
 * les salles du plan. Un doigt, franchement de côté, et parti tout de suite : un appui qui dure est le glisser d'une
 * réservation (useGlisser). Parti du bord gauche de l'écran, c'est le retour en arrière du téléphone.
 * `defile` : un cadre qui défile lui-même de côté (salle plus large que l'écran) ; le geste ne compte qu'une fois arrivé au bout.
 */
export const PAS_BALAYAGE = 50, DEPART_MAX_MS = 280, BORD_ECRAN = 24;
type Depart = { x: number; y: number; t: number; parti: boolean; gauche: boolean; droite: boolean };

export function useBalayage(aller: (n: 1 | -1) => void, defile?: () => HTMLElement | null) {
  const depart = useRef<Depart | null>(null);
  return {
    onTouchStart: (e: TouchEvent) => {
      const p = e.touches[0];
      // Page agrandie à deux doigts : le doigt déplace la vue
      if (e.touches.length !== 1 || p.clientX < BORD_ECRAN || (window.visualViewport?.scale ?? 1) > 1.01) { depart.current = null; return; }
      const c = defile?.(), max = c ? c.scrollWidth - c.clientWidth : 0;
      depart.current = { x: p.clientX, y: p.clientY, t: e.timeStamp, parti: false, gauche: !c || c.scrollLeft <= 1, droite: !c || c.scrollLeft >= max - 1 };
    },
    onTouchMove: (e: TouchEvent) => {
      const d = depart.current, p = e.touches[0];
      if (!d || d.parti) return;
      if (e.touches.length !== 1) { depart.current = null; return; }
      const dx = Math.abs(p.clientX - d.x), dy = Math.abs(p.clientY - d.y);
      // Plus loin que ce que useGlisser tolère pendant un appui long (BOUGE_AVANT, 10) : les deux gestes ne partent jamais ensemble
      if (Math.max(dx, dy) < 12) return;
      // Le premier mouvement décide : vers le bas la page défile, après un appui long une réservation se déplace
      if (dy > dx || e.timeStamp - d.t > DEPART_MAX_MS) depart.current = null; else d.parti = true;
    },
    onTouchEnd: (e: TouchEvent) => {
      const d = depart.current; depart.current = null;
      if (!d?.parti) return;
      const p = e.changedTouches[0], dx = p.clientX - d.x, dy = p.clientY - d.y;
      if (Math.abs(dx) < PAS_BALAYAGE || Math.abs(dy) > Math.abs(dx) * 0.7) return;
      if (dx < 0 ? d.droite : d.gauche) aller(dx < 0 ? 1 : -1);
    },
    onTouchCancel: () => { depart.current = null; },
  };
}
