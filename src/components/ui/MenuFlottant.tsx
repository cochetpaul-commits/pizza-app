"use client";

import React, { useEffect, useRef, type CSSProperties, type KeyboardEvent } from "react";
import type { LucideIcon } from "lucide-react";
import { BORD, BORD_LIGNE, FAIBLE, MUTED, SOMBRE, alpha, teinte } from "@/components/ui/charte";
import { LIGNE_MENU, MARGE_MENU, MARGE_PHRASE, TITRE_MENU, hauteurMenu, hauteurPhrase, placerMenu, type AncreMenu } from "@/lib/menuFlottant";

/**
 * Petit menu ouvert depuis un bouton (25/12/2026), sans quitter la page : cadre blanc, lignes de 44 px pour le doigt.
 * Il se ferme en touchant ailleurs, avec Échap, ou quand la page défile ; il ne sort jamais de l'écran (placerMenu).
 * Au clavier : la première ligne prend le focus, les flèches passent d'une ligne à l'autre, Entrée choisit.
 * Un geste parti trop vite ne choisit rien : les lignes n'agissent qu'un court instant après l'ouverture, et une
 * touche Entrée restée enfoncée (celle qui a ouvert le menu) ne valide pas la première ligne.
 */
/** Le temps, après l'ouverture, pendant lequel un appui sur une ligne est ignoré (double appui sur la pastille) */
const DELAI_ARME_MS = 350;
export type LigneMenu = {
  cle: string;
  libelle: string;
  /** Précision à droite du libellé (un numéro de téléphone, par exemple) */
  detail?: string;
  /** Pastille ronde devant le libellé : la couleur d'un état */
  couleur?: string;
  /** Un picto devant le libellé, dans une case teintée de `couleur` si elle est donnée ; il remplace la pastille ronde */
  icone?: LucideIcon;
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

export function MenuFlottant({ titre, message, nom, lignes, ancre, fermer }: {
  /** Rappel de ce sur quoi porte le menu, en tête (pas une ligne à choisir) */
  titre?: string;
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
  useEffect(() => { cadre.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus(); }, []);
  const arme = useRef(false);
  useEffect(() => {
    const t = setTimeout(() => { arme.current = true; }, DELAI_ARME_MS);
    return () => clearTimeout(t);
  }, []);
  // Échap où que soit le focus, et fermeture quand la page bouge sous le menu (il resterait posé loin de sa ligne)
  useEffect(() => {
    const touche = (e: globalThis.KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); fermer(true); } };
    const bouge = (e: Event) => { if (!(e.target instanceof Node && cadre.current?.contains(e.target))) fermer(false); };
    document.addEventListener("keydown", touche, true);
    window.addEventListener("scroll", bouge, true);
    window.addEventListener("resize", bouge);
    return () => { document.removeEventListener("keydown", touche, true); window.removeEventListener("scroll", bouge, true); window.removeEventListener("resize", bouge); };
  }, [fermer]);

  const auClavier = (e: KeyboardEvent<HTMLDivElement>) => {
    // Entrée ou Espace restée enfoncée : la répétition ne choisit pas une ligne
    if (e.repeat && (e.key === "Enter" || e.key === " ")) { e.preventDefault(); return; }
    const liste = items(), ici = liste.indexOf(document.activeElement as HTMLElement);
    const aller = (i: number) => { e.preventDefault(); liste[(i + liste.length) % liste.length]?.focus(); };
    if (e.key === "ArrowDown") aller(ici + 1);
    else if (e.key === "ArrowUp") aller(ici < 0 ? liste.length - 1 : ici - 1);
    else if (e.key === "Home") aller(0);
    else if (e.key === "End") aller(liste.length - 1);
    else if (e.key === "Tab") fermer(true);
  };

  // Avec une phrase, rien n'est coupé : la place qu'elle et les raisons demandent en plus est comptée
  const enPlus = message ? hauteurPhrase(message) + MARGE_PHRASE + lignes.reduce((n, l) => n + (l.inactif ? Math.max(0, hauteurPhrase(l.inactif, 42, 15) - 15) + 8 : 0), 0) : 0;
  const place = placerMenu(ancre, hauteurMenu(lignes.length, lignes.filter((l, i) => l.separe && i > 0).length, !!titre) + enPlus);
  return (
    <>
      <style>{".menu-flottant [role=menuitem]:hover,.menu-flottant [role=menuitem]:focus-visible{background:#f7f3ec;outline:none}.menu-flottant [role=menuitem]:focus-visible{box-shadow:inset 0 0 0 2px #1a1a1a}"}</style>
      {/* Toucher ailleurs ferme le menu, sans ouvrir ce qui se trouve dessous. Pas de `inset: 0` : globals.css y floute la page, et les tables à comparer ne se verraient plus */}
      <div style={{ position: "fixed", top: 0, left: 0, width: "100vw", height: "100dvh", zIndex: 950 }} onClick={(e) => { e.stopPropagation(); fermer(true); }} />
      <div ref={cadre} className="menu-flottant" role="menu" aria-label={message ? `${nom}. ${message}` : nom} onKeyDown={auClavier} onClick={(e) => e.stopPropagation()}
        style={{ position: "fixed", zIndex: 951, ...place, boxSizing: "border-box", overflowY: "auto", overscrollBehavior: "contain", background: "#fff", border: `1px solid ${BORD}`, borderRadius: 16, boxShadow: "0 6px 20px rgba(26,26,26,.10)", padding: MARGE_MENU }}>
        {titre && <div style={{ height: TITRE_MENU, boxSizing: "border-box", padding: "8px 12px 0", fontSize: 12.5, color: MUTED, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{titre}</div>}
        {message && <div style={{ padding: "10px 12px 8px", fontSize: 13.5, lineHeight: 1.4, fontWeight: 600, color: SOMBRE, overflowWrap: "anywhere" }}>{message}</div>}
        {lignes.map((l, i) => {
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
              {l.separe && i > 0 && <div role="separator" style={{ height: 1, background: BORD_LIGNE, margin: "4px 6px" }} />}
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
