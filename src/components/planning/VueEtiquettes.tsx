"use client";

import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as PointeurReact } from "react";
import { ACCENT, BORD, BORD_LIGNE, CADRE, FAIBLE, MUTED, OSWALD, SOMBRE, alpha } from "@/components/ui/charte";
import { jourSemaine } from "@/lib/planning/semaine";
import type { BlocEtiquettes, LigneEtiquette, ServiceEtiquette } from "@/lib/planning/vueEtiquettes";

/**
 * Vue Étiquettes (25/12/2026) : qui tient quel poste, jour par jour. Une ligne par étiquette utilisée dans la semaine,
 * par équipe, le midi au-dessus et le soir en dessous. Toucher une carte ouvre le service. Les absences n'y figurent pas.
 * Glisser une carte vers une autre ligne change son étiquette, vers une autre colonne son jour. À la souris, le geste
 * part dès qu'on tire la carte ; au doigt, après un appui maintenu, pour laisser le défilement de la page tranquille.
 */
export type CibleEtiquette = { equipe: string; moment: "midi" | "soir"; etiquetteId: string | null; date: string };
const APPUI_LONG = 350;
const cleCase = (equipe: string, moment: string, cle: string, jour: string) => [equipe, moment, cle, jour].join("\u0001");
export type ServiceVue = ServiceEtiquette & { statut?: string | null };

const JOURS_COURTS = ["dim.", "lun.", "mar.", "mer.", "jeu.", "ven.", "sam."];
const COULEUR_NEUTRE = "#8a8378";
const hCourt = (t: string) => { const [h, m] = t.split(":"); return `${Number(h)}h${m && m !== "00" ? m : ""}`; };
const PREMIERE: CSSProperties = { position: "sticky", left: 0, zIndex: 1, background: "#fff", textAlign: "left", verticalAlign: "top", padding: "8px 10px 8px 14px", borderRight: `1px solid ${BORD}`, borderTop: `1px solid ${BORD_LIGNE}`, fontSize: 13, fontWeight: 600, color: SOMBRE };
const CASE: CSSProperties = { verticalAlign: "top", padding: 4, borderLeft: `1px solid ${BORD_LIGNE}`, borderTop: `1px solid ${BORD_LIGNE}` };

export function VueEtiquettes<S extends ServiceVue>({ blocs, jours, aujourdhui, fermes, debutSoir, etroit, nomDe, couleurEquipe, onOuvrir, onDeplacer }: {
  blocs: BlocEtiquettes<S>[];
  jours: string[];
  aujourdhui: string;
  fermes: ReadonlySet<number>;
  debutSoir: number;
  /** téléphone et tablette : première colonne plus étroite */
  etroit: boolean;
  nomDe: (s: S) => string;
  couleurEquipe: (equipe: string) => string;
  onOuvrir: (s: S) => void;
  /** absent : la vue est en lecture seule, rien ne se glisse */
  onDeplacer?: (s: S, cible: CibleEtiquette) => void;
}) {
  const racine = useRef<HTMLDivElement>(null);
  const suivi = useRef<{ s: S; origine: string; pointeur: number; x0: number; y0: number; actif: boolean; minuteur: number | null; carte: HTMLElement; cible: string | null } | null>(null);
  const clicAvale = useRef(false);
  const [glisse, setGlisse] = useState<{ s: S; x: number; y: number; cible: string | null } | null>(null);
  // Pendant un glisser au doigt, la page et le tableau ne doivent pas défiler
  useEffect(() => {
    const el = racine.current;
    if (!el) return;
    const bloquer = (e: TouchEvent) => { if (suivi.current?.actif) e.preventDefault(); };
    el.addEventListener("touchmove", bloquer, { passive: false });
    return () => el.removeEventListener("touchmove", bloquer);
  }, []);
  const caseSous = (x: number, y: number): string | null => (document.elementFromPoint(x, y)?.closest("[data-depot]") as HTMLElement | null)?.dataset.depot ?? null;
  const lacher = () => { const t = suivi.current; if (t?.minuteur) window.clearTimeout(t.minuteur); suivi.current = null; setGlisse(null); };
  const demarrer = (x: number, y: number) => {
    const t = suivi.current;
    if (!t) return;
    t.actif = true;
    try { t.carte.setPointerCapture(t.pointeur); } catch { /* pointeur déjà relâché */ }
    t.cible = caseSous(x, y);
    setGlisse({ s: t.s, x, y, cible: t.cible });
  };
  const appui = (s: S, origine: string) => (e: PointeurReact<HTMLButtonElement>) => {
    if (!onDeplacer || (e.pointerType === "mouse" && e.button !== 0)) return;
    const x = e.clientX, y = e.clientY;
    suivi.current = { s, origine, pointeur: e.pointerId, x0: x, y0: y, actif: false, carte: e.currentTarget, cible: null, minuteur: e.pointerType === "mouse" ? null : window.setTimeout(() => demarrer(x, y), APPUI_LONG) };
  };
  const bouge = (e: PointeurReact<HTMLButtonElement>) => {
    const t = suivi.current;
    if (!t || t.pointeur !== e.pointerId) return;
    if (!t.actif) {
      const ecart = Math.hypot(e.clientX - t.x0, e.clientY - t.y0);
      if (e.pointerType === "mouse") { if (ecart > 6) demarrer(e.clientX, e.clientY); }
      else if (ecart > 8) lacher(); // le doigt a bougé avant la fin de l'appui : c'est un défilement
      return;
    }
    t.cible = caseSous(e.clientX, e.clientY);
    setGlisse({ s: t.s, x: e.clientX, y: e.clientY, cible: t.cible });
  };
  const leve = (e: PointeurReact<HTMLButtonElement>) => {
    const t = suivi.current;
    if (!t || t.pointeur !== e.pointerId) return;
    const cible = t.actif ? t.cible : null;
    if (t.actif) { clicAvale.current = true; window.setTimeout(() => { clicAvale.current = false; }, 400); }
    lacher();
    if (cible && cible !== t.origine && onDeplacer) {
      const [equipe, moment, cle, date] = cible.split("\u0001");
      onDeplacer(t.s, { equipe, moment: moment === "soir" ? "soir" : "midi", etiquetteId: cle || null, date });
    }
  };
  if (blocs.length === 0) return <div style={{ ...CADRE, padding: 28, textAlign: "center", color: MUTED, fontSize: 14 }}>Aucun service cette semaine.</div>;
  const largeurNom = etroit ? 104 : 170;

  const ligne = (equipe: string, moment: string, l: LigneEtiquette<S>) => {
    const couleur = l.couleur ?? COULEUR_NEUTRE;
    return (
      <tr key={`${equipe}|${moment}|${l.cle}`}>
        <th scope="row" style={{ ...PREMIERE, width: largeurNom, minWidth: largeurNom, maxWidth: largeurNom }}>
          <span style={{ display: "flex", alignItems: "center", gap: 7, minWidth: 0 }}>
            <span aria-hidden style={{ width: 10, height: 10, borderRadius: "50%", background: couleur, flexShrink: 0 }} />
            <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: l.couleur ? SOMBRE : MUTED }}>{l.nom}</span>
          </span>
        </th>
        {jours.map((j) => (
          <td key={j} data-depot={cleCase(equipe, moment, l.cle, j)} style={{ ...CASE, background: glisse?.cible === cleCase(equipe, moment, l.cle, j) ? alpha(ACCENT, 0.16) : fermes.has(jourSemaine(j)) ? "#f6f2ea" : undefined, outline: glisse?.cible === cleCase(equipe, moment, l.cle, j) ? `1px solid ${ACCENT}` : undefined, outlineOffset: -1 }}>
            <div style={{ display: "grid", gap: 4 }}>
              {(l.parJour.get(j) ?? []).map((s) => {
                const brouillon = s.statut === "brouillon", valide = s.statut === "validé";
                return (
                  <button key={s.id} type="button" className="case-planning" onClick={() => { if (clicAvale.current) { clicAvale.current = false; return; } onOuvrir(s); }}
                    onPointerDown={appui(s, cleCase(equipe, moment, l.cle, j))} onPointerMove={bouge} onPointerUp={leve} onPointerCancel={lacher} onContextMenu={(e) => { if (onDeplacer) e.preventDefault(); }}
                    aria-label={`${nomDe(s)}, ${l.nom}, ${hCourt(s.heure_debut)} à ${hCourt(s.heure_fin)}${brouillon ? ", brouillon" : valide ? ", validé" : ""}`}
                    style={{ display: "grid", gap: 1, width: "100%", minWidth: 0, boxSizing: "border-box", padding: "5px 7px", borderRadius: 3, border: `1px ${brouillon ? "dashed" : "solid"} ${valide ? SOMBRE : brouillon ? FAIBLE : alpha(couleur, 0.85)}`, background: alpha(couleur, 0.22), fontFamily: "inherit", textAlign: "left", color: SOMBRE, cursor: onDeplacer ? "grab" : "pointer", opacity: glisse?.s.id === s.id ? 0.4 : 1, userSelect: "none", WebkitUserSelect: "none", WebkitTouchCallout: "none" }}>
                    <span style={{ fontSize: 12, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{nomDe(s)}</span>
                    <span style={{ fontSize: 11, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>{hCourt(s.heure_debut)}–{hCourt(s.heure_fin)}</span>
                  </button>
                );
              })}
            </div>
          </td>
        ))}
      </tr>
    );
  };

  return (
    <div ref={racine} style={{ ...CADRE, padding: 0, overflow: "hidden" }}>
      {glisse && (
        <div aria-hidden style={{ position: "fixed", left: glisse.x + 10, top: glisse.y + 10, zIndex: 80, pointerEvents: "none", display: "grid", gap: 1, padding: "5px 9px", borderRadius: 3, border: `1px solid ${ACCENT}`, background: "#fff", boxShadow: "0 6px 16px rgba(0,0,0,.18)", fontSize: 12, color: SOMBRE }}>
          <b>{nomDe(glisse.s)}</b>
          <span style={{ fontSize: 11 }}>{hCourt(glisse.s.heure_debut)}–{hCourt(glisse.s.heure_fin)}</span>
        </div>
      )}
      <div style={{ overflowX: "auto" }}>
        <table style={{ borderCollapse: "collapse", width: "100%", tableLayout: "fixed", minWidth: largeurNom + 7 * (etroit ? 96 : 110), fontFamily: "inherit" }}>
          <thead>
            <tr>
              <th style={{ ...PREMIERE, borderTop: "none", background: "#faf7f1", width: largeurNom, minWidth: largeurNom }} />
              {jours.map((j) => (
                <th key={j} scope="col" style={{ padding: "8px 4px", background: "#faf7f1", borderLeft: `1px solid ${BORD_LIGNE}`, fontSize: 12, fontWeight: 600, color: fermes.has(jourSemaine(j)) ? FAIBLE : MUTED, textAlign: "center" }}>
                  {JOURS_COURTS[jourSemaine(j)]}{" "}
                  <span style={{ display: "inline-block", minWidth: 20, padding: "0 4px", borderRadius: 10, fontFamily: OSWALD, fontWeight: 700, fontSize: 13, lineHeight: "20px", background: j === aujourdhui ? SOMBRE : "none", color: j === aujourdhui ? "#fff" : fermes.has(jourSemaine(j)) ? FAIBLE : SOMBRE }}>{Number(j.slice(8))}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {blocs.map((b) => [
              <tr key={`e-${b.equipe}`}>
                <th scope="rowgroup" colSpan={jours.length + 1} style={{ textAlign: "left", padding: "7px 14px", borderTop: `1px solid ${BORD}`, background: alpha(couleurEquipe(b.equipe), 0.1), fontFamily: OSWALD, fontWeight: 700, fontSize: 12.5, textTransform: "uppercase", letterSpacing: "0.04em", color: SOMBRE }}>
                  <span style={{ position: "sticky", left: 14 }}>{b.equipe}</span>
                </th>
              </tr>,
              ...b.midi.map((l) => ligne(b.equipe, "midi", l)),
              b.soir.length > 0 && (
                <tr key={`s-${b.equipe}`}>
                  <td colSpan={jours.length + 1} style={{ padding: "4px 14px", borderTop: `1px solid ${BORD}`, background: "#faf7f1", fontSize: 11.5, color: MUTED, letterSpacing: "0.04em" }}>
                    <span style={{ position: "sticky", left: 14 }}>Soir · services qui commencent à partir de {debutSoir} h</span>
                  </td>
                </tr>
              ),
              ...b.soir.map((l) => ligne(b.equipe, "soir", l)),
            ])}
          </tbody>
        </table>
      </div>
    </div>
  );
}
