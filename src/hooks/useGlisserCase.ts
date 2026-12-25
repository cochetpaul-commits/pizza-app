"use client";

import { useEffect, useRef, useState, type PointerEvent as PointeurReact } from "react";

/**
 * Glisser un objet d'une case à une autre, à la souris comme au doigt (25/12/2026 ; vues Étiquettes et Mois du planning).
 * À la souris, le geste part dès qu'on tire ; au doigt, après un appui maintenu, pour laisser le défilement tranquille.
 * Une case où l'on peut déposer porte l'attribut `data-depot` avec sa clé ; `onDepose` reçoit l'objet et cette clé.
 * `poignee` se pose sur ce qui se glisse ; `glisse` dit ce qui est en cours, pour dessiner l'objet sous le doigt.
 */
const APPUI_LONG = 350;
type Suivi<T> = { objet: T; origine: string; pointeur: number; x0: number; y0: number; actif: boolean; minuteur: number | null; element: HTMLElement; cible: string | null };

export function useGlisserCase<T>(onDepose: ((objet: T, cible: string) => void) | undefined) {
  const suivi = useRef<Suivi<T> | null>(null);
  const avale = useRef(false);
  const [glisse, setGlisse] = useState<{ objet: T; x: number; y: number; cible: string | null } | null>(null);

  // Pendant un glisser au doigt, rien ne doit défiler. L'écoute est posée sur le document, et pas sur le conteneur,
  // parce que celui-ci n'existe pas toujours au premier affichage (vue Mois pendant son chargement).
  useEffect(() => {
    const bloquer = (e: TouchEvent) => { if (suivi.current?.actif) e.preventDefault(); };
    document.addEventListener("touchmove", bloquer, { passive: false });
    return () => document.removeEventListener("touchmove", bloquer);
  }, []);

  const caseSous = (x: number, y: number): string | null => (document.elementFromPoint(x, y)?.closest("[data-depot]") as HTMLElement | null)?.dataset.depot ?? null;
  const lacher = () => { const t = suivi.current; if (t?.minuteur) window.clearTimeout(t.minuteur); suivi.current = null; setGlisse(null); };
  const demarrer = (x: number, y: number) => {
    const t = suivi.current;
    if (!t) return;
    t.actif = true;
    try { t.element.setPointerCapture(t.pointeur); } catch { /* pointeur déjà relâché */ }
    t.cible = caseSous(x, y);
    setGlisse({ objet: t.objet, x, y, cible: t.cible });
  };

  /** Les gestionnaires à poser sur l'élément qui se glisse ; `origine` est la clé de sa case de départ. */
  const poignee = (objet: T, origine: string) => ({
    onPointerDown: (e: PointeurReact<HTMLElement>) => {
      if (!onDepose || (e.pointerType === "mouse" && e.button !== 0)) return;
      const x = e.clientX, y = e.clientY;
      suivi.current = { objet, origine, pointeur: e.pointerId, x0: x, y0: y, actif: false, element: e.currentTarget, cible: null, minuteur: e.pointerType === "mouse" ? null : window.setTimeout(() => demarrer(x, y), APPUI_LONG) };
    },
    onPointerMove: (e: PointeurReact<HTMLElement>) => {
      const t = suivi.current;
      if (!t || t.pointeur !== e.pointerId) return;
      if (!t.actif) {
        const ecart = Math.hypot(e.clientX - t.x0, e.clientY - t.y0);
        if (e.pointerType === "mouse") { if (ecart > 6) demarrer(e.clientX, e.clientY); }
        else if (ecart > 8) lacher(); // le doigt a bougé avant la fin de l'appui : c'est un défilement
        return;
      }
      t.cible = caseSous(e.clientX, e.clientY);
      setGlisse({ objet: t.objet, x: e.clientX, y: e.clientY, cible: t.cible });
    },
    onPointerUp: (e: PointeurReact<HTMLElement>) => {
      const t = suivi.current;
      if (!t || t.pointeur !== e.pointerId) return;
      // Au doigt, le lâcher n'a pas toujours de position fiable : on garde la dernière case survolée
      const cible = t.actif ? t.cible : null;
      if (t.actif) { avale.current = true; window.setTimeout(() => { avale.current = false; }, 400); }
      lacher();
      if (cible && cible !== t.origine && onDepose) onDepose(t.objet, cible);
    },
    onPointerCancel: lacher,
    onContextMenu: (e: { preventDefault: () => void }) => { if (onDepose) e.preventDefault(); },
  });

  /** Vrai une fois juste après un glisser : le clic qui suit le lâcher ne doit rien ouvrir. */
  const clicAvale = () => { if (!avale.current) return false; avale.current = false; return true; };

  return { glisse, poignee, clicAvale };
}
