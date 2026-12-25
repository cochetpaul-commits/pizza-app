"use client";

import React, { useCallback, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { BORD, BORD_LIGNE, BTN, FAIBLE, MAUVAIS, MUTED, OCRE_FONCE, OSWALD, SOMBRE, pastille } from "@/components/ui/charte";
import { CasePicto, GRILLE_TUILES, STYLE_TUILES, TuileEtat, type LigneMenu } from "@/components/ui/MenuFlottant";
import { memePoint, placerBulle, type AncreBulle, type PointSouris } from "@/lib/menuFlottant";
import { tempsATable } from "@/lib/reservationsAssises";
import { LIBELLE_STATUT, VENUS, nomComplet, type Reservation } from "@/lib/reservations";
import { venuesEnBref } from "@/lib/reservationsImport";
import type { CleFrequence } from "@/lib/reservationsFrequence";
import { venuesHorsVisite, type NiveauHabitue } from "@/lib/reservationsNiveaux";
import { COULEUR_TEINTE, type CatalogueEtiquettes, type EtiquetteTeintee } from "@/lib/reservationsEtiquettes";
import { COULEUR_RETARD } from "@/lib/reservationsSurTable";
import { COULEUR_STATUT, ETIQUETTES_MASQUEES, PilulesClient, absencesEnBref, useClavier, type ClientLu } from "@/components/reservations/commun";
import { PiluleEtiquette } from "@/components/reservations/PiluleEtiquette";
import type { Absence } from "@/lib/reservationsAbsence";
import { TagAbsence, TagFrequence, TagStatut } from "@/components/reservations/TagsClient";
import { EtiquettesResa, PastilleOption, PastilleOrigine, type InstantParis } from "@/components/reservations/Reperes";

/**
 * Le pop-up d'une réservation (24/12/2026, demande de Paul) : voir le client d'un coup d'œil, puis ouvrir sa fiche ou
 * modifier la réservation. À la souris il s'ouvre au survol, et un clic le fixe ; au doigt ou au clavier il s'ouvre fixé.
 * C'est le type de pointeur qui décide, pas la largeur de l'écran. Survolé, il ne prend pas le clavier et ne gêne rien ;
 * fixé, il prend le clavier, toucher à côté le ferme, et Échap rend le clavier à l'endroit d'où il vient.
 */
/** La souris doit se poser avant que le pop-up s'ouvre : la traverser n'ouvre ni ne lit rien */
const DELAI_OUVRIR_MS = 350;
/** Le temps d'aller de la ligne au pop-up */
const DELAI_FERMER_MS = 250;
/** Un double appui ne touche ni un bouton du pop-up ni le voile qui vient d'apparaître */
const DELAI_ARME_MS = 350;

export type Bulle = { id: string; ancre: AncreBulle; retour: HTMLElement | null; fixe: boolean; /** Ancrée en bas de l'écran (téléphone) */ feuille: boolean };

/** L'endroit où le poser, et le bouton qui reprendra le clavier (le nom du client, dans une ligne) */
function relever(id: string, el: HTMLElement, x: number | null, fixe: boolean): Bulle {
  const retour = el.matches("button") ? el : el.querySelector<HTMLElement>(".resa-nom");
  const r = el.getBoundingClientRect(), n = (retour ?? el).getBoundingClientRect();
  return {
    id, retour, fixe, ancre: { x: x ?? n.left + n.width / 2, haut: r.top, bas: r.bottom, largeurEcran: window.innerWidth, hauteurEcran: window.innerHeight },
    feuille: fixe && (window.innerWidth < 768 || window.innerHeight < 480),
  };
}

/**
 * Un seul pop-up à la fois. Le survol passe par une minuterie ; un pop-up fixé n'est jamais remplacé par un survol.
 * Seul un vrai mouvement de la souris ouvre un pop-up : une ligne qui arrive sous une souris immobile (un pop-up ou un
 * menu qui se ferme, la molette) attend que la souris bouge.
 */
export function useBulle() {
  const [bulle, setBulle] = useState<Bulle | null>(null);
  const minuterie = useRef<number | undefined>(undefined), souris = useRef<number | null>(null);
  // La dernière position où la souris est vraiment allée, la ligne dont l'ouverture est en attente, et celle arrivée sous une souris immobile
  const position = useRef<PointSouris | null>(null), attente = useRef<string | null>(null), immobile = useRef<{ id: string; point: PointSouris | null } | null>(null);
  const retenir = useCallback(() => { window.clearTimeout(minuterie.current); attente.current = null; }, []);
  useEffect(() => {
    const suivre = (e: PointerEvent) => { if (e.pointerType === "mouse") position.current = { x: e.clientX, y: e.clientY }; };
    const defiler = () => {
      if (!attente.current) return;
      immobile.current = { id: attente.current, point: position.current };
      retenir();
    };
    window.addEventListener("pointermove", suivre, true);
    window.addEventListener("scroll", defiler, true);
    return () => { window.removeEventListener("pointermove", suivre, true); window.removeEventListener("scroll", defiler, true); retenir(); };
  }, [retenir]);
  const armer = useCallback((id: string, el: HTMLElement) => {
    retenir();
    immobile.current = null;
    attente.current = id;
    minuterie.current = window.setTimeout(() => {
      attente.current = null;
      if (!el.isConnected) return;
      const suivante = relever(id, el, souris.current, false);
      setBulle((b) => (b && (b.fixe || b.id === id) ? b : suivante));
    }, DELAI_OUVRIR_MS);
  }, [retenir]);
  /** La souris arrive sur la ligne ou la table, au point `p` ; `milieu` : le pop-up se pose au milieu, pas à la souris */
  const survoler = useCallback((id: string, el: HTMLElement, p: PointSouris, milieu = false) => {
    souris.current = milieu ? null : p.x;
    if (!position.current || memePoint(position.current, p)) immobile.current = { id, point: position.current };
    else armer(id, el);
  }, [armer]);
  const bouger = useCallback((id: string, el: HTMLElement, p: PointSouris, milieu = false) => {
    souris.current = milieu ? null : p.x;
    if (immobile.current?.id === id && !memePoint(immobile.current.point, p)) armer(id, el);
  }, [armer]);
  const quitter = useCallback(() => {
    retenir();
    immobile.current = null;
    minuterie.current = window.setTimeout(() => setBulle((b) => (b?.fixe ? b : null)), DELAI_FERMER_MS);
  }, [retenir]);
  /** Un clic, un toucher ou Entrée : ouvert pour de bon. Déjà ouvert au survol, il reste où il est. */
  const fixer = useCallback((id: string, el: HTMLElement, x: number | null) => {
    retenir();
    const suivante = relever(id, el, x, true);
    setBulle((b) => (b?.id === id ? { ...b, fixe: true, retour: suivante.retour } : suivante));
  }, [retenir]);
  const oublier = useCallback(() => setBulle(null), []);
  const fermer = useCallback(() => { retenir(); setBulle(null); }, [retenir]);
  return { bulle, survoler, bouger, quitter, retenir, fixer, oublier, fermer };
}

const STYLE = `.bulle-voile{position:fixed;inset:0;z-index:950}.bulle-voile.sombre{background:rgba(26,26,26,.35);touch-action:none}
.bulle-resa{position:fixed;z-index:951;box-sizing:border-box;overflow-y:auto;overscroll-behavior:contain;background:#fff;border:1px solid ${BORD};border-radius:16px;box-shadow:0 6px 20px rgba(26,26,26,.10);outline:none}
.bulle-place{position:fixed;top:8px;bottom:8px;z-index:951;display:flex;flex-direction:column;pointer-events:none}.bulle-place>.bulle-resa{position:static;flex:none;width:100%;max-height:100%;pointer-events:auto}
@media (hover:hover){.bulle-ligne:not([aria-disabled]):hover{background:#f7f3ec!important}}
.bulle-resa.feuille{border-width:1px 0 0;border-radius:16px 16px 0 0;box-shadow:none}
.bulle-resa button:focus-visible,.bulle-resa a:focus-visible{outline:2px solid #1a1a1a;outline-offset:2px}`;
const RANGEE: CSSProperties = { display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" };
const court = (lignes: number): CSSProperties => ({ display: "-webkit-box", WebkitLineClamp: lignes, WebkitBoxOrient: "vertical", overflow: "hidden", overflowWrap: "anywhere" });
const LIGNE: CSSProperties = { display: "flex", alignItems: "center", gap: 10, width: "100%", minHeight: 44, boxSizing: "border-box", padding: "4px 8px", border: "none", borderRadius: 10, background: "transparent", font: "inherit", fontSize: 14.5, fontWeight: 600, color: SOMBRE, textAlign: "left", textDecoration: "none", cursor: "pointer" };
const AU_SURVOL = ["modifier", "client", "appeler"];

export function BulleReservation({ bulle, r, ou, retard, instant, vip, venues, frequence, absence, niveaux, catalogueResa, note, lire, retenir, quitter, fermer, lignes, partir }: {
  bulle: Bulle; r: Reservation;
  /** Zone et table, en clair */
  ou: string; retard: boolean; instant: InstantParis;
  /** Ce que la liste sait déjà de son client, montré sans attendre la fiche */
  vip: EtiquetteTeintee[]; venues: number | null; frequence: CleFrequence | null; /** Un no-show avant cette réservation, sans retour depuis */ absence: Absence | null;
  niveaux: readonly NiveauHabitue[]; catalogueResa: CatalogueEtiquettes | null;
  /** Un nouvel horaire en attente de réponse, ou une table à replacer */
  note: string | null;
  lire: (clientId: string) => Promise<ClientLu>;
  retenir: () => void; quitter: () => void;
  fermer: (rendreFocus: boolean) => void;
  /** Ce qu'on peut faire de cette réservation, comme dans le menu de sa pastille d'état. Au survol, les trois plus courantes. */
  lignes: LigneMenu[];
  /** Ferme le pop-up, puis fait l'action */
  partir: (action: () => void) => void;
}) {
  const { fixe } = bulle, clientId = r.client_id, temps = tempsATable(r, instant);
  const cadre = useRef<HTMLDivElement>(null), arme = useRef(false);
  const [lu, setLu] = useState<({ id: string } & ClientLu) | null>(null);
  // Le pop-up n'est monté qu'une fois ouvert : une souris qui ne fait que passer ne lit rien
  useEffect(() => {
    if (!clientId) return;
    let perimee = false;
    void lire(clientId).then((x) => { if (!perimee) setLu({ id: clientId, ...x }); });
    return () => { perimee = true; };
  }, [clientId, lire]);
  useEffect(() => {
    if (fixe) cadre.current?.focus({ preventScroll: true });
    arme.current = false;
    const t = setTimeout(() => { arme.current = true; }, DELAI_ARME_MS);
    return () => clearTimeout(t);
  }, [fixe]);
  const clavier = useClavier(fixe), feuille = fixe && (bulle.feuille || clavier.bas > 0);
  useEffect(() => {
    const touche = (e: globalThis.KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); fermer(fixe); } };
    // Posé près de sa ligne, il se ferme quand la page bouge dessous ; la feuille du téléphone reste en bas
    const bouge = (e: Event) => { if (!feuille && !(e.target instanceof Node && cadre.current?.contains(e.target))) fermer(false); };
    document.addEventListener("keydown", touche, true);
    window.addEventListener("scroll", bouge, true);
    window.addEventListener("resize", bouge);
    return () => { document.removeEventListener("keydown", touche, true); window.removeEventListener("scroll", bouge, true); window.removeEventListener("resize", bouge); };
  }, [fermer, fixe, feuille]);
  const tourner = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "Tab" || !fixe) return;
    const liste = Array.from(cadre.current?.querySelectorAll<HTMLElement>("a[href], button") ?? []), premier = liste[0], dernier = liste[liste.length - 1];
    if (e.shiftKey && (document.activeElement === premier || document.activeElement === cadre.current)) { e.preventDefault(); dernier?.focus(); }
    else if (!e.shiftKey && document.activeElement === dernier) { e.preventDefault(); premier?.focus(); }
  };

  const fiche = lu && lu.id === clientId ? lu : null, client = fiche?.client ?? null;
  // Le compte de la liste d'abord : relue toutes les 15 secondes, elle suit un état changé ici ou sur un autre poste, pas la fiche gardée une minute
  const venu = VENUS.includes(r.statut), nVenues = venues ?? (client ? venuesHorsVisite(client.visites, venu) : null);
  // La dernière venue d'avant cette réservation : celle du jour même n'apprend rien
  const derniere = (client?.reservations ?? []).find((x) => (VENUS as string[]).includes(x.statut) && x.jour < r.jour)?.jour ?? null;
  const absences = client && absencesEnBref(client);
  const plats = (client?.plats_habituels ?? []).filter((p) => !p.plusALaCarte).map((p) => p.nom);
  const noteTexte = (titre: string, texte: string): ReactNode => <div style={{ ...court(3), fontSize: 13.5, lineHeight: 1.4 }}><span style={{ color: MUTED }}>{titre} : </span>{texte}</div>;
  const place: CSSProperties = feuille ? { left: 0, right: 0, bottom: clavier.bas, maxHeight: `calc(100dvh - ${clavier.haut + clavier.bas + 24}px)` } : placerBulle(bulle.ancre);
  // Touché, le pop-up porte toutes les actions : il prend la hauteur de l'écran s'il le faut, sous sa ligne quand il y tient, sinon il remonte (l'espace au-dessus se réduit)
  const deplie = fixe && !feuille, bords = placerBulle(bulle.ancre);
  // Passer de la feuille au pop-up (l'iPad tourne, le clavier se ferme) recrée le cadre : il reprend le focus
  useEffect(() => { if (fixe) cadre.current?.focus({ preventScroll: true }); }, [fixe, deplie]);
  const enPlace = (contenu: ReactNode) => (deplie
    ? <div className="bulle-place" style={{ left: bords.left, width: bords.width }}><div aria-hidden="true" style={{ flex: `0 1 ${Math.max(0, bulle.ancre.bas - 2)}px`, minHeight: 0 }} />{contenu}</div>
    : contenu);
  return (
    <>
      <style>{STYLE}</style>
      {/* Fixé : toucher ailleurs le ferme, sans ouvrir ce qui se trouve dessous */}
      {fixe && <div className={`bulle-voile${feuille ? " sombre" : ""}`} onClick={(e) => { e.stopPropagation(); if (arme.current) fermer(true); }} />}
      {enPlace(<div ref={cadre} tabIndex={-1} role="dialog" aria-modal={fixe || undefined} aria-label={`Réservation de ${nomComplet(r)}`} className={`bulle-resa${feuille ? " feuille" : ""}`} style={deplie ? undefined : place}
        onKeyDown={tourner} onClickCapture={(e) => { if (!arme.current) { e.preventDefault(); e.stopPropagation(); } }}
        onPointerEnter={(e) => { if (e.pointerType === "mouse") retenir(); }} onPointerLeave={(e) => { if (e.pointerType === "mouse") quitter(); }}>
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 10, padding: feuille ? "14px 16px calc(16px + env(safe-area-inset-bottom, 0px))" : 14, color: SOMBRE }}>
          <div style={{ display: "flex", alignItems: "flex-start", gap: 8 }}>
            <div style={{ flex: 1, minWidth: 0, display: "grid", gap: 6 }}>
              <b style={{ fontSize: 18, lineHeight: 1.2, overflowWrap: "anywhere" }}>{nomComplet(r)}</b>
              <div style={RANGEE}>
                {client?.bloque && <span style={pastille(MAUVAIS)}>Bloqué</span>}
                {client ? <PilulesClient noms={client.etiquettes ?? []} catalogue={fiche?.catalogue ?? null} niveaux={niveaux} venues={nVenues} frequence={frequence ?? client.frequence} absence={absence} />
                  : <>{vip.map((e) => <PiluleEtiquette key={e.nom} nom={e.nom} couleur={COULEUR_TEINTE[e.couleur]} choisie />)}<TagStatut niveaux={niveaux} venues={venues} /><TagFrequence frequence={frequence} /><TagAbsence absence={absence} /></>}
              </div>
              {clientId && nVenues != null && <span style={{ color: MUTED, fontSize: 13 }}>{venuesEnBref(nVenues, derniere, instant.jour)}{absences && <b style={{ color: OCRE_FONCE }}> · {absences}</b>}</span>}
            </div>
            {fixe && <button type="button" aria-label="Fermer" style={{ ...BTN, width: 44, height: 44, flex: "none", fontSize: 20, lineHeight: 1, padding: 0 }} onClick={() => fermer(true)}>×</button>}
          </div>

          <div style={{ borderTop: `1px solid ${BORD_LIGNE}`, paddingTop: 10, display: "grid", gap: 6 }}>
            <div><b style={{ fontFamily: OSWALD, fontSize: 17 }}>{r.heure} · {r.couverts} couvert{r.couverts > 1 ? "s" : ""}</b>{ou && <span style={{ fontSize: 13.5 }}> · {ou}</span>}</div>
            {temps && <div style={{ fontSize: 13.5 }}>À table depuis {temps}</div>}
            <div style={RANGEE}>
              {retard && <span style={pastille(COULEUR_RETARD)}>En retard</span>}
              <span style={pastille(COULEUR_STATUT[r.statut])}>{LIBELLE_STATUT[r.statut]}</span>
              <PastilleOrigine origine={r.origine} /><PastilleOption r={r} instant={instant} /><EtiquettesResa r={r} catalogue={catalogueResa} />
            </div>
            {note && <div style={{ color: OCRE_FONCE, fontSize: 13, fontWeight: 600 }}>{note}</div>}
            {r.notes && noteTexte("Note", r.notes)}
            {client?.notes && noteTexte("Sur le client", client.notes)}
            {plats.length > 0 && <div style={{ fontSize: 13.5, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}><span style={{ color: MUTED }}>D&apos;habitude : </span>{plats.join(", ")}</div>}
            {client?.etiquettes_masquees && <div style={{ fontSize: 13, fontWeight: 600 }}>{ETIQUETTES_MASQUEES}</div>}
            {clientId && !client && <div role="status" style={{ color: fiche ? OCRE_FONCE : MUTED, fontSize: 13 }}>{fiche ? "La fiche du client n'a pas pu être lue : allergies et notes ne sont pas affichées." : "Lecture de la fiche du client…"}</div>}
          </div>

          <div role="group" aria-label="Actions" style={{ borderTop: `1px solid ${BORD_LIGNE}`, margin: "0 -8px", paddingTop: 6 }}>
            {fixe && lignes.some((l) => l.tuile) && (
              <div role="group" aria-label="Changer l'état" style={{ ...GRILLE_TUILES, padding: "0 8px 6px" }}>
                <style>{STYLE_TUILES}</style>
                {lignes.filter((l) => l.tuile).map((l) => <TuileEtat key={l.cle} ligne={l} choisir={() => { if (l.action) partir(l.action); }} />)}
              </div>
            )}
            {(fixe ? lignes.filter((l) => !l.tuile) : lignes.filter((l) => AU_SURVOL.includes(l.cle))).map((l, i) => {
              const contenu = <><CasePicto ligne={l} /><span style={{ flex: 1, minWidth: 0, display: "grid", lineHeight: 1.25 }}><span>{l.libelle}</span>{l.inactif && <span style={{ fontSize: 11.5, fontWeight: 400, color: MUTED }}>{l.inactif}</span>}</span>{l.detail && <span style={{ color: MUTED, fontWeight: 400, fontSize: 13, whiteSpace: "nowrap" }}>{l.detail}</span>}</>;
              return (
                <React.Fragment key={l.cle}>
                  {fixe && l.separe && i > 0 && <div aria-hidden="true" style={{ height: 1, background: BORD_LIGNE, margin: "4px 8px" }} />}
                  {l.href
                    ? <a className="bulle-ligne" href={l.href} style={LIGNE}>{contenu}</a>
                    : <button type="button" className="bulle-ligne" aria-disabled={l.inactif ? true : undefined} style={{ ...LIGNE, ...(l.inactif ? { color: FAIBLE, cursor: "default" } : {}) }} onClick={() => { if (!l.inactif && l.action) partir(l.action); }}>{contenu}</button>}
                </React.Fragment>
              );
            })}
          </div>
        </div>
      </div>)}
    </>
  );
}
