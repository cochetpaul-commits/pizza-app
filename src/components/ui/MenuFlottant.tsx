"use client";

import React, { useEffect, useRef, type CSSProperties, type KeyboardEvent } from "react";
import type { LucideIcon } from "lucide-react";
import { BORD, BORD_LIGNE, FAIBLE, MUTED, SOMBRE, alpha, foncee, teinte } from "@/components/ui/charte";
import { ECART_TUILES, GLISSE_FERME, LIGNE_MENU, MARGE_MENU, MARGE_PHRASE, TETE_MENU, TITRE_MENU, TUILES_PAR_RANG, TUILE_MENU, enTiroir, hauteurMenu, hauteurPhrase, hauteurTuiles, placerMenu, type AncreMenu } from "@/lib/menuFlottant";

/**
 * Petit menu ouvert depuis un bouton (25/12/2026), sans quitter la page : cadre blanc, lignes de 44 px pour le doigt.
 * Il se ferme en touchant ailleurs, avec Échap, ou quand la page défile ; il ne sort jamais de l'écran (placerMenu).
 * Au clavier : la première ligne prend le focus, les flèches passent d'une ligne à l'autre, Entrée choisit.
 * Un geste parti trop vite ne choisit rien : les lignes n'agissent qu'un court instant après l'ouverture, et une
 * touche Entrée restée enfoncée (celle qui a ouvert le menu) ne valide pas la première ligne.
 * `tiroir` (24/12/2026, demande de Paul) : sur téléphone, le menu monte du bas de l'écran ; on le ferme en touchant
 * au-dessus ou en le descendant du doigt. Les lignes `tuile` se rangent par trois, en pastilles à la couleur de l'état.
 */
/** Le temps, après l'ouverture, pendant lequel un appui sur une ligne est ignoré (double appui sur la pastille) */
export const DELAI_ARME_MS = 350;
export type LigneMenu = {
  cle: string;
  libelle: string;
  /** Précision à droite du libellé (un numéro de téléphone, par exemple) */
  detail?: string;
  /** Pastille ronde devant le libellé : la couleur d'un état */
  couleur?: string;
  /** Un picto devant le libellé, dans une case teintée de `couleur` si elle est donnée ; il remplace la pastille ronde */
  icone?: LucideIcon;
  /** Une pastille à toucher (un état), rangée avec les autres au lieu d'une ligne ; demande `couleur` et `icone` */
  tuile?: boolean;
  /** Un trait sépare cette ligne de la précédente */
  separe?: boolean;
  /** Une adresse à suivre (tel:) plutôt qu'un geste */
  href?: string;
  action?: () => void;
  /**
   * La ligne est grisée et ne fait rien ; ce texte court dit pourquoi, sous le libellé (« Pas d'adresse e-mail »).
   * Elle reste atteignable au clavier, pour qu'un lecteur d'écran lise la raison.
   */
  inactif?: string;
};

/** Le bouton touché et l'écran, relevés à l'ouverture (dans un geste de l'utilisateur, jamais pendant le rendu) */
export const ancreDe = (el: HTMLElement): AncreMenu => {
  const r = el.getBoundingClientRect();
  return { haut: r.top, bas: r.bottom, gauche: r.left, largeurEcran: window.innerWidth, hauteurEcran: window.innerHeight };
};

const LIGNE: CSSProperties = {
  display: "flex", alignItems: "center", gap: 10, width: "100%", minHeight: LIGNE_MENU, boxSizing: "border-box", padding: "0 12px", border: "none", borderRadius: 10,
  background: "transparent", font: "inherit", fontSize: 14, fontWeight: 600, color: SOMBRE, textAlign: "left", textDecoration: "none", cursor: "pointer",
};

/** La case du picto d'une ligne : teintée pour un état, blanche à bord fin pour une action */
export function CasePicto({ ligne }: { ligne: Pick<LigneMenu, "icone" | "couleur" | "inactif"> }) {
  const Icone = ligne.icone, ton = ligne.inactif ? undefined : ligne.couleur;
  return Icone ? (
    <span aria-hidden="true" style={{ width: 34, height: 34, boxSizing: "border-box", borderRadius: 9, flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", border: `1px solid ${ton ? alpha(ton, 0.35) : BORD}`, background: ton ? teinte(ton, 0.14) : "#fff", color: ton ?? (ligne.inactif ? FAIBLE : SOMBRE) }}>
      <Icone size={18} />
    </span>
  ) : null;
}

/** Les pastilles d'état : fond teinté, texte et picto plus foncés de la même couleur, et le contour quand on appuie */
export const STYLE_TUILES = ".tuile-etat{border:1.5px solid var(--encre);background:var(--fond);transition:background .12s}.tuile-etat:active,.tuile-etat[aria-expanded=true]{background:var(--appui)}.tuile-etat:focus-visible{outline:2px solid var(--encre);outline-offset:2px}@media (hover:hover){.tuile-etat:hover{background:var(--appui)}}";
export const styleTuile = (couleur: string): CSSProperties => ({ ["--encre" as string]: foncee(couleur, 0.35), ["--fond" as string]: teinte(couleur, 0.14), ["--appui" as string]: teinte(couleur, 0.3), color: foncee(couleur, 0.35), cursor: "pointer", font: "inherit", fontWeight: 700 });
export const GRILLE_TUILES: CSSProperties = { display: "grid", gridTemplateColumns: `repeat(${TUILES_PAR_RANG}, minmax(0, 1fr))`, gap: ECART_TUILES, padding: ECART_TUILES };
export function TuileEtat({ ligne, choisir, role }: { ligne: LigneMenu; choisir: () => void; role?: string }) {
  const Icone = ligne.icone;
  return (
    <button type="button" role={role} className="tuile-etat" onClick={choisir}
      style={{ ...styleTuile(ligne.couleur ?? MUTED), minHeight: TUILE_MENU, minWidth: 0, borderRadius: 14, padding: "6px 4px", display: "grid", alignContent: "center", justifyItems: "center", gap: 4, fontSize: 13, lineHeight: 1.15, textAlign: "center" }}>
      {Icone && <Icone size={20} aria-hidden="true" />}<span>{ligne.libelle}</span>
    </button>
  );
}

export function MenuFlottant({ titre, tete, tiroir = false, message, nom, lignes, ancre, fermer }: {
  /** Rappel de ce sur quoi porte le menu, en tête (pas une ligne à choisir) */
  titre?: string;
  /** Un en-tête dessiné, à la place du titre (une hauteur de TETE_MENU) */
  tete?: React.ReactNode;
  /** Sur petit écran, en tiroir ancré en bas */
  tiroir?: boolean;
  /** Une phrase à lire avant de choisir (« La table 7 est prise par… ») : elle passe à la ligne, et les raisons des lignes grisées aussi */
  message?: string;
  /** Le nom du menu pour un lecteur d'écran */
  nom: string;
  lignes: LigneMenu[];
  ancre: AncreMenu;
  /** `rendreFocus` : le bouton d'origine reprend le focus (Échap, appui ailleurs, choix d'une ligne) ; faux quand la page a bougé */
  fermer: (rendreFocus: boolean) => void;
}) {
  const cadre = useRef<HTMLDivElement | null>(null);
  const items = () => Array.from(cadre.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? []);
  useEffect(() => { cadre.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus({ preventScroll: true }); }, []);
  const enBas = tiroir && enTiroir(ancre);
  const arme = useRef(false);
  useEffect(() => {
    const t = setTimeout(() => { arme.current = true; }, DELAI_ARME_MS);
    return () => clearTimeout(t);
  }, []);
  // Échap où que soit le focus, et fermeture quand la page bouge sous le menu (il resterait posé loin de sa ligne)
  useEffect(() => {
    const touche = (e: globalThis.KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); fermer(true); } };
    const bouge = (e: Event) => { if (!enBas && !(e.target instanceof Node && cadre.current?.contains(e.target))) fermer(false); };
    document.addEventListener("keydown", touche, true);
    window.addEventListener("scroll", bouge, true);
    window.addEventListener("resize", bouge);
    return () => { document.removeEventListener("keydown", touche, true); window.removeEventListener("scroll", bouge, true); window.removeEventListener("resize", bouge); };
  }, [fermer, enBas]);
  // Le tiroir suit le doigt vers le bas, par sa poignée et son en-tête ; lâché trop tôt, il remonte
  const prise = useRef<number | null>(null);
  const descendre = (y: number) => { if (cadre.current) cadre.current.style.transform = y > 0 ? `translateY(${y}px)` : ""; };
  const poignee: React.HTMLAttributes<HTMLDivElement> = !enBas ? {} : {
    onPointerDown: (e) => { prise.current = e.clientY; e.currentTarget.setPointerCapture(e.pointerId); },
    onPointerMove: (e) => { if (prise.current != null) descendre(e.clientY - prise.current); },
    onPointerUp: (e) => { const y = prise.current == null ? 0 : e.clientY - prise.current; prise.current = null; if (y > GLISSE_FERME) fermer(true); else descendre(0); },
    onPointerCancel: () => { prise.current = null; descendre(0); },
  };

  const auClavier = (e: KeyboardEvent<HTMLDivElement>) => {
    // Entrée ou Espace restée enfoncée : la répétition ne choisit pas une ligne
    if (e.repeat && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); return; }
    const liste = items(), ici = liste.indexOf(document.activeElement as HTMLElement);
    const aller = (i: number) => { e.preventDefault(); liste[(i + liste.length) % liste.length]?.focus(); };
    if (e.key === "ArrowDown" || e.key === "ArrowRight") aller(ici + 1);
    else if (e.key === "ArrowLeft") aller(ici < 0 ? liste.length - 1 : ici - 1);
    else if (e.key === "ArrowUp") aller(ici < 0 ? liste.length - 1 : ici - 1);
    else if (e.key === "Home") aller(0);
    else if (e.key === "End") aller(liste.length - 1);
    else if (e.key === "Tab") fermer(true);
  };

  // Avec une phrase, rien n'est coupé : la place qu'elle et les raisons demandent en plus est comptée
  const enPlus = message ? hauteurPhrase(message) + MARGE_PHRASE + lignes.reduce((n, l) => n + (l.inactif ? Math.max(0, hauteurPhrase(l.inactif, 42, 15) - 15) + 8 : 0), 0) : 0;
  const tuiles = lignes.filter((l) => l.tuile), rangs = lignes.filter((l) => !l.tuile);
  const place: CSSProperties = enBas
    ? { left: 0, right: 0, bottom: 0, maxHeight: "calc(100dvh - 24px)", borderWidth: "1px 0 0", borderRadius: "20px 20px 0 0", padding: "0 10px calc(12px + env(safe-area-inset-bottom, 0px))", boxShadow: "none" }
    : placerMenu(ancre, hauteurMenu(rangs.length, lignes.filter((l, i) => l.separe && i > 0).length, !!titre && !tete) + (tete ? TETE_MENU : 0) + hauteurTuiles(tuiles.length) + enPlus);
  return (
    <>
      <style>{STYLE_TUILES + "@keyframes tiroir-monte{from{transform:translateY(100%)}to{transform:none}}.menu-flottant.tiroir{animation:tiroir-monte .22s ease-out}@media (prefers-reduced-motion:reduce){.menu-flottant.tiroir{animation:none}}.menu-flottant [role=menuitem]:not(.tuile-etat):hover,.menu-flottant [role=menuitem]:not(.tuile-etat):focus-visible{background:#f7f3ec;outline:none}.menu-flottant [role=menuitem]:focus-visible{box-shadow:inset 0 0 0 2px #1a1a1a}"}</style>
      {/* Toucher ailleurs ferme le menu, sans ouvrir ce qui se trouve dessous. Pas de `inset: 0` : globals.css y floute la page, et les tables à comparer ne se verraient plus */}
      <div style={{ position: "fixed", top: 0, left: 0, width: "100vw", height: "100dvh", zIndex: 950, ...(enBas ? { background: "rgba(26,26,26,.35)", touchAction: "none" } : {}) }} onClick={(e) => { e.stopPropagation(); if (!enBas || arme.current) fermer(true); }} />
      <div ref={cadre} className={`menu-flottant${enBas ? " tiroir" : ""}`} role="menu" aria-label={message ? `${nom}. ${message}` : nom} onKeyDown={auClavier} onClick={(e) => e.stopPropagation()}
        style={{ position: "fixed", zIndex: 951, boxSizing: "border-box", overflowY: "auto", overscrollBehavior: "contain", background: "#fff", border: `1px solid ${BORD}`, borderRadius: 16, boxShadow: "0 6px 20px rgba(26,26,26,.10)", padding: MARGE_MENU, ...place }}>
        {(enBas || tete) && (
          <div {...poignee} style={{ position: enBas ? "sticky" : undefined, top: 0, zIndex: 1, background: "#fff", ...(enBas ? { touchAction: "none", userSelect: "none" } : {}) }}>
            {enBas && <div aria-hidden="true" style={{ width: 40, height: 4, borderRadius: 2, background: BORD, margin: "0 auto", position: "relative", top: 10 }} />}
            {tete && <div style={{ minHeight: TETE_MENU, boxSizing: "border-box", padding: enBas ? "24px 8px 8px" : "10px 8px 8px" }}>{tete}</div>}
          </div>
        )}
        {titre && !tete && <div style={{ height: TITRE_MENU, boxSizing: "border-box", padding: "8px 12px 0", fontSize: 12.5, color: MUTED, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{titre}</div>}
        {message && <div style={{ padding: "10px 12px 8px", fontSize: 13.5, lineHeight: 1.4, fontWeight: 600, color: SOMBRE, overflowWrap: "anywhere" }}>{message}</div>}
        {tuiles.length > 0 && (
          <div role="group" aria-label="Changer l'état" style={GRILLE_TUILES}>
            {tuiles.map((l) => <TuileEtat key={l.cle} ligne={l} role="menuitem" choisir={() => { if (!arme.current) return; fermer(true); l.action?.(); }} />)}
          </div>
        )}
        {rangs.map((l, i) => {
          const contenu = (
            <>
              {l.icone && <CasePicto ligne={l} />}
              {!l.icone && l.couleur && <span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: 5, background: l.couleur, flexShrink: 0 }} />}
              <span style={{ flex: 1, minWidth: 0, display: "grid", lineHeight: 1.25 }}>
                <span>{l.libelle}</span>
                {l.inactif && <span style={{ fontSize: 11.5, fontWeight: 400, color: MUTED, ...(message ? { overflowWrap: "anywhere" } : { whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }) }}>{l.inactif}</span>}
              </span>
              {l.detail && <span style={{ color: MUTED, fontWeight: 400, fontSize: 13, whiteSpace: "nowrap" }}>{l.detail}</span>}
            </>
          );
          return (
            <React.Fragment key={l.cle}>
              {l.separe && (i > 0 || tuiles.length > 0) && <div role="separator" style={{ height: 1, background: BORD_LIGNE, margin: "4px 6px" }} />}
              {l.inactif
                ? <button type="button" role="menuitem" aria-disabled="true" style={{ ...LIGNE, ...(message ? { padding: "6px 12px" } : {}), color: FAIBLE, cursor: "default" }} onClick={(e) => e.preventDefault()}>{contenu}</button>
                : l.href
                ? <a role="menuitem" href={l.href} style={LIGNE} onClick={(e) => { if (!arme.current) { e.preventDefault(); return; } fermer(true); }}>{contenu}</a>
                // Le focus revient au bouton d'origine avant l'action : une fenêtre ouverte par elle le reprend ensuite
                : <button type="button" role="menuitem" style={LIGNE} onClick={() => { if (!arme.current) return; fermer(true); l.action?.(); }}>{contenu}</button>}
            </React.Fragment>
          );
        })}
      </div>
    </>
  );
}
