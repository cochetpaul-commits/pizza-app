"use client";

import React, { useEffect, useRef, useState, type PointerEvent } from "react";
import type { LucideIcon } from "lucide-react";

/**
 * Les boutons rapides d'une ligne de la liste (25/12/2026, demande de Paul) : on glisse la ligne vers la gauche, jusqu'à
 * trois états apparaissent à droite, par-dessus les tables ; le bouton d'état et le nom restent à l'écran. Glisser ne
 * change rien : c'est l'appui sur un bouton qui agit, et il se reprend comme les autres (« Annuler », huit secondes).
 * Au doigt et au stylet seulement ; à la souris et au clavier, le bouton d'état mène aux mêmes gestes.
 * La ligne porte `touch-action: pan-y` : le navigateur garde le défilement, et nous laisse le mouvement de côté.
 */
export type Raccourci = { cle: string; libelle: string; icone: LucideIcon; couleur: string; action: () => void };
const LARGEUR = 72, DEPART = 10, BORD_ECRAN = 24;

export function useRaccourcis(raccourcis: Raccourci[], ouverte: boolean, ouvrir: (o: boolean) => void) {
  const total = raccourcis.length * LARGEUR;
  const depart = useRef<{ x: number; y: number; id: number; de: number; cote: boolean } | null>(null);
  const finGeste = useRef(0);
  /** Largeur découverte pendant le geste ; null : pas de geste */
  const [tire, setTire] = useState<number | null>(null);
  const cadre = useRef<HTMLDivElement>(null);
  // Un appui ailleurs, ou la liste qui défile, referme
  useEffect(() => {
    if (!ouverte) return;
    const dehors = (e: Event) => { if (!(e.target instanceof Node && cadre.current?.closest("[data-resa]")?.contains(e.target))) ouvrir(false); };
    // Un petit décalage (une ligne au-dessus change de hauteur à la relecture) ne referme pas sous le doigt ; un vrai défilement, si
    const ligne = cadre.current?.closest("[data-resa]"), haut = ligne?.getBoundingClientRect().top ?? 0;
    const defile = () => { if (Math.abs((ligne?.getBoundingClientRect().top ?? 0) - haut) > 40) ouvrir(false); };
    document.addEventListener("pointerdown", dehors, true);
    window.addEventListener("scroll", defile, true);
    return () => { document.removeEventListener("pointerdown", dehors, true); window.removeEventListener("scroll", defile, true); };
  }, [ouverte, ouvrir]);
  // La ligne quitte la liste (autre onglet, état changé ailleurs) : elle ne revient pas ouverte
  const refermer = useRef(() => {});
  useEffect(() => { refermer.current = () => { if (ouverte) ouvrir(false); }; }, [ouverte, ouvrir]);
  useEffect(() => () => refermer.current(), []);
  const visible = tire ?? (ouverte ? total : 0);
  const lacher = (e: PointerEvent, garde: boolean) => {
    const d = depart.current;
    if (!d || d.id !== e.pointerId) return;
    depart.current = null;
    if (!d.cote) return;
    finGeste.current = e.timeStamp;
    // Un tiers du chemin suffit, dans un sens comme dans l'autre
    ouvrir(garde ? (d.de === 0 ? visible > total / 3 : visible > (total * 2) / 3) : d.de > 0);
    setTire(null);
  };
  const gestes = {
    onPointerDown: (e: PointerEvent) => {
      // Un nouvel appui est un vrai clic, même juste après le glissement
      finGeste.current = 0;
      if (e.pointerType === "mouse" || !e.isPrimary || total === 0 || e.clientX < BORD_ECRAN) return;
      depart.current = { x: e.clientX, y: e.clientY, id: e.pointerId, de: ouverte ? total : 0, cote: false };
    },
    onPointerMoveCapture: (e: PointerEvent) => {
      const d = depart.current;
      if (!d || d.id !== e.pointerId) return;
      const dx = e.clientX - d.x, dy = e.clientY - d.y;
      if (!d.cote) {
        if (Math.max(Math.abs(dx), Math.abs(dy)) < DEPART) return;
        if (Math.abs(dy) >= Math.abs(dx)) { depart.current = null; return; }
        d.cote = true;
        e.currentTarget.setPointerCapture?.(e.pointerId);
      }
      setTire(Math.max(0, Math.min(total, d.de - dx)));
    },
    onPointerUp: (e: PointerEvent) => lacher(e, true),
    onPointerCancel: (e: PointerEvent) => lacher(e, false),
    // Le clic qui suit un glissement n'ouvre rien ; un appui sur la ligne ouverte la referme
    onClickCapture: (e: React.MouseEvent) => {
      if (e.timeStamp - finGeste.current < 400) { e.stopPropagation(); e.preventDefault(); return; }
      if (ouverte && !cadre.current?.contains(e.target as Node)) { e.stopPropagation(); e.preventDefault(); ouvrir(false); }
    },
  };
  const volet = visible > 0 && (
    <div ref={cadre} role="group" aria-label="Changer l'état" style={{ position: "absolute", zIndex: 2, top: 0, bottom: 0, right: 0, width: visible, overflow: "hidden", transition: tire == null ? "width .16s ease-out" : "none" }}>
      <div style={{ position: "absolute", top: 0, bottom: 0, left: 0, width: total, display: "flex" }}>
        {raccourcis.map((a) => (
          <button key={a.cle} type="button" className="resa-raccourci" style={{ flex: 1, minWidth: 0, border: 0, padding: "0 2px", background: a.couleur, color: "#fff", font: "inherit", fontSize: 12, fontWeight: 700, lineHeight: 1.15, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 4, cursor: "pointer" }}
            onClick={(e) => { e.stopPropagation(); ouvrir(false); a.action(); }}>
            <a.icone size={20} aria-hidden="true" />{a.libelle}
          </button>
        ))}
      </div>
    </div>
  );
  return { gestes, volet };
}
