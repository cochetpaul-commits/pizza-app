"use client";

import { useCallback, useEffect, useRef, useState, type PointerEvent as PointeurReact, type RefObject } from "react";

/**
 * Glisser une réservation sur le plan (24/12/2026) : à la souris, après quelques pixels ; au doigt ou au stylet, après un
 * appui long, pour que faire défiler la page et toucher une table marchent comme avant. Échap, un appel qui arrive ou un
 * lâcher hors d'une table annulent. Un appui long du doigt, sans bouger, ouvre la réservation comme un toucher. Une table se reconnaît à son attribut `data-table` (son nom).
 */
const SEUIL_SOURIS = 6, APPUI_LONG_MS = 350, BOUGE_AVANT = 10;
/** Près d'un bord, la salle et le plan défilent tout seuls, pour atteindre une table hors de vue */
const BORD_DEFILE = 44, PAS_DEFILE = 10;

type Depart = { id: string; el: HTMLElement; x: number; y: number; pointeur: number; doigt: boolean; /** Le pointeur s'est éloigné de l'appui, même s'il y est revenu */ eloigne?: boolean; minuterie?: number };
export type Glisse = { id: string; /** La table sous le pointeur */ table: string | null };

const tableSous = (x: number, y: number): HTMLElement | null => document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-table]") ?? null;
/** L'étiquette, centrée au-dessus du pointeur (le doigt ne la cache pas), ramenée dans l'écran ; dessous s'il n'y a pas la place au-dessus */
function placerFantome(el: HTMLElement, p: { x: number; y: number }) {
  const l = el.offsetWidth, h = el.offsetHeight, x = Math.max(8, Math.min(p.x - l / 2, window.innerWidth - l - 8)), dessus = p.y - h - 16;
  el.style.transform = `translate(${x}px, ${dessus >= 8 ? dessus : p.y + 28}px)`;
}

export function useGlisser({ salle, commencer, ouvrir, deposer }: {
  /** Le cadre qui défile de côté quand la salle est plus large que l'écran */
  salle: RefObject<HTMLElement | null>;
  /** Le geste commence : le pop-up et le survol s'effacent */
  commencer: (id: string) => void;
  /** Appui long relâché sans avoir bougé */
  ouvrir: (id: string, el: HTMLElement) => void;
  /** Lâchée sur une table */
  deposer: (id: string, table: string, el: HTMLElement) => void;
}) {
  const [glisse, setGlisse] = useState<Glisse | null>(null);
  const fantome = useRef<HTMLDivElement | null>(null);
  const depart = useRef<Depart | null>(null), actif = useRef(false), point = useRef({ x: 0, y: 0 }), boucle = useRef(0);
  const moteur = useRef<{ lancer: () => void; finir: () => void } | null>(null);
  const gestes = useRef({ commencer, ouvrir, deposer });
  useEffect(() => { gestes.current = { commencer, ouvrir, deposer }; }, [commencer, ouvrir, deposer]);

  useEffect(() => {
    const poser = () => { if (fantome.current) placerFantome(fantome.current, point.current); };
    const viser = () => { const nom = tableSous(point.current.x, point.current.y)?.dataset.table ?? null; setGlisse((g) => (g && g.table !== nom ? { ...g, table: nom } : g)); };
    const defiler = () => {
      const { x, y } = point.current, s = salle.current;
      if (s) {
        const r = s.getBoundingClientRect(), pas = y < r.top || y > r.bottom ? 0 : x > r.right - BORD_DEFILE ? PAS_DEFILE : x < r.left + BORD_DEFILE ? -PAS_DEFILE : 0;
        if (pas) s.scrollLeft += pas;
        // Le plan défile dans son volet : ses bords sont ceux du volet, pas ceux de l'écran
        const volet = s.closest(".resa-plan-defile"), v = volet?.getBoundingClientRect();
        const pasY = !v || x < v.left || x > v.right ? 0 : y < v.top + BORD_DEFILE ? -PAS_DEFILE : y > v.bottom - BORD_DEFILE ? PAS_DEFILE : 0;
        if (volet && pasY) volet.scrollTop += pasY;
        if (pas || pasY) viser();
      }
      boucle.current = requestAnimationFrame(defiler);
    };
    const finir = () => {
      window.clearTimeout(depart.current?.minuterie);
      cancelAnimationFrame(boucle.current);
      depart.current = null;
      if (!actif.current) return;
      actif.current = false;
      setGlisse(null);
      // Le clic qui suit le lâcher n'ouvre rien : ni pop-up, ni nouvelle réservation
      const avaler = (e: MouseEvent) => { e.preventDefault(); e.stopPropagation(); };
      window.addEventListener("click", avaler, true);
      window.setTimeout(() => window.removeEventListener("click", avaler, true), 80);
    };
    const lancer = () => {
      const d = depart.current;
      if (!d || actif.current) return;
      if (!d.el.isConnected) { finir(); return; }
      actif.current = true;
      if (d.doigt) navigator.vibrate?.(15);
      window.getSelection()?.removeAllRanges();
      gestes.current.commencer(d.id);
      setGlisse({ id: d.id, table: null });
      viser();
      boucle.current = requestAnimationFrame(defiler);
    };
    moteur.current = { lancer, finir };
    const bouger = (e: PointerEvent) => {
      const d = depart.current;
      if (!d || e.pointerId !== d.pointeur) return;
      point.current = { x: e.clientX, y: e.clientY };
      const loin = Math.hypot(e.clientX - d.x, e.clientY - d.y);
      if (loin > BOUGE_AVANT) d.eloigne = true;
      if (actif.current) { poser(); viser(); return; }
      // Le doigt part avant la fin de l'appui long : c'est un défilement
      if (d.doigt) { if (loin > BOUGE_AVANT) finir(); } else if (loin > SEUIL_SOURIS) { lancer(); }
    };
    const lacher = (e: PointerEvent) => {
      const d = depart.current;
      if (!d || e.pointerId !== d.pointeur) return;
      const surPlace = actif.current && d.doigt && !d.eloigne, cible = actif.current ? tableSous(e.clientX, e.clientY) : null;
      finir();
      if (surPlace) { requestAnimationFrame(() => requestAnimationFrame(() => { if (d.el.isConnected) gestes.current.ouvrir(d.id, d.el); })); return; }
      const table = cible?.dataset.table;
      // Deux images plus tard : le dernier défilement automatique est passé, il ne refermera pas le menu qui s'ouvre
      if (cible && table) requestAnimationFrame(() => requestAnimationFrame(() => gestes.current.deposer(d.id, table, cible)));
    };
    const annuler = (e: PointerEvent) => { if (e.pointerId === depart.current?.pointeur) finir(); };
    const touche = (e: KeyboardEvent) => { if (e.key === "Escape" && actif.current) { e.preventDefault(); e.stopImmediatePropagation(); finir(); } };
    // Pendant le geste, la page ne défile pas sous le doigt et le menu de l'appui long du navigateur ne s'ouvre pas
    const retenir = (e: TouchEvent) => { if (actif.current && e.cancelable) e.preventDefault(); };
    const contexte = (e: Event) => { if (actif.current || depart.current?.doigt) e.preventDefault(); };
    const cacher = () => finir();
    window.addEventListener("pointermove", bouger);
    window.addEventListener("pointerup", lacher);
    window.addEventListener("pointercancel", annuler);
    window.addEventListener("keydown", touche, true);
    window.addEventListener("touchmove", retenir, { passive: false });
    window.addEventListener("contextmenu", contexte, true);
    window.addEventListener("blur", cacher);
    return () => {
      finir();
      window.removeEventListener("pointermove", bouger);
      window.removeEventListener("pointerup", lacher);
      window.removeEventListener("pointercancel", annuler);
      window.removeEventListener("keydown", touche, true);
      window.removeEventListener("touchmove", retenir);
      window.removeEventListener("contextmenu", contexte, true);
      window.removeEventListener("blur", cacher);
    };
  }, [salle]);

  /** L'étiquette qui suit le doigt : posée tout de suite au bon endroit quand elle apparaît */
  const poserFantome = useCallback((el: HTMLDivElement | null) => { fantome.current = el; if (el) placerFantome(el, point.current); }, []);
  /** À mettre sur le bouton d'une réservation : l'appui qui peut devenir un geste */
  const saisir = useCallback((id: string, e: PointeurReact<HTMLElement>) => {
    // Un second doigt : on zoome, on ne glisse pas
    if (!e.isPrimary) { moteur.current?.finir(); return; }
    if (e.button !== 0 || actif.current) return;
    window.clearTimeout(depart.current?.minuterie);
    point.current = { x: e.clientX, y: e.clientY };
    const doigt = e.pointerType !== "mouse";
    depart.current = { id, el: e.currentTarget, x: e.clientX, y: e.clientY, pointeur: e.pointerId, doigt, minuterie: doigt ? window.setTimeout(() => moteur.current?.lancer(), APPUI_LONG_MS) : undefined };
  }, []);
  return { glisse, saisir, poserFantome };
}
