"use client";

import React, { useCallback, useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { ACCENT, BORD, BTN, FAIBLE, INTERTITRE, MUTED, OSWALD, SOMBRE, filtre } from "@/components/ui/charte";
import { LIBELLE_SERVICE, SERVICES } from "@/components/reservations/commun";
import { decalerJour, type ServiceResa } from "@/lib/reservations";
import { decalerMois, joursDuMois } from "@/lib/reservationsCahier";

/**
 * La barre du haut du cahier (24/12/2026, demande de Paul) : le jour et son calendrier, le midi ou le soir, les couverts face
 * aux places, puis les pictos. Une rangée sur un écran large ; deux sur une tablette debout et un téléphone.
 */
export type PlacesService = { valeur: string; couleur: string; /** Une ligne par zone, en rouge si elle déborde */ zones: { texte: string; couleur: string }[]; note: string | null };

const dateEn = (jour: string, o: Intl.DateTimeFormatOptions) => new Date(`${jour}T12:00:00`).toLocaleDateString("fr-FR", o);
const FLECHE: CSSProperties = { ...BTN, boxSizing: "border-box", width: 40, height: 44, padding: 0, display: "inline-flex", alignItems: "center", justifyContent: "center", flex: "none" };
/** Un petit volet posé sur la page : le calendrier, le détail des places */
const VOLET: CSSProperties = { boxSizing: "border-box", background: "#fff", border: `1px solid ${BORD}`, borderRadius: 16, boxShadow: "0 6px 20px rgba(26,26,26,.10)", padding: 12 };

export function ChoixService({ service, choisir, couverts, compact }: { service: ServiceResa; choisir: (s: ServiceResa) => void; /** Les couverts de chaque service ; null : pas encore lus */ couverts: Record<ServiceResa, number> | null; compact: boolean }) {
  return (
    <div role="group" aria-label="Service" style={{ display: "flex", gap: 4, flex: "none" }}>
      {SERVICES.map((s) => (
        <button key={s} type="button" aria-pressed={service === s} aria-label={`${LIBELLE_SERVICE[s]}${couverts ? `, ${couverts[s]} couvert${couverts[s] > 1 ? "s" : ""}` : ""}`} onClick={() => choisir(s)}
          style={{ ...filtre(service === s), minHeight: 44, padding: compact ? "0 10px" : "0 16px", fontSize: 14.5 }}>
          {LIBELLE_SERVICE[s]}{couverts && <span style={{ marginLeft: 6, fontSize: 12.5, fontWeight: 500, color: MUTED, fontVariantNumeric: "tabular-nums" }}>{couverts[s]}</span>}
        </button>
      ))}
    </div>
  );
}

/** Les couverts du service face aux places ; le détail par zone s'ouvre au survol de la souris ou d'un appui */
export function CouvertsPlaces({ places, service, autre }: { places: PlacesService; service: ServiceResa; /** L'autre service, en une ligne */ autre: string }) {
  const [ouvert, setOuvert] = useState<"survol" | "fixe" | null>(null);
  const cadre = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (ouvert !== "fixe") return;
    const dehors = (e: PointerEvent) => { if (!(e.target instanceof Node && cadre.current?.contains(e.target))) setOuvert(null); };
    const touche = (e: globalThis.KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); setOuvert(null); } };
    document.addEventListener("pointerdown", dehors, true);
    document.addEventListener("keydown", touche, true);
    return () => { document.removeEventListener("pointerdown", dehors, true); document.removeEventListener("keydown", touche, true); };
  }, [ouvert]);
  return (
    <div ref={cadre} style={{ position: "relative", flex: "none" }} onPointerEnter={(e) => { if (e.pointerType === "mouse") setOuvert((o) => o ?? "survol"); }} onPointerLeave={(e) => { if (e.pointerType === "mouse") setOuvert((o) => (o === "survol" ? null : o)); }}>
      <button type="button" aria-expanded={ouvert != null} aria-label={`Couverts du ${LIBELLE_SERVICE[service].toLowerCase()} face aux places : ${places.valeur}. Voir par zone`} onClick={() => setOuvert((o) => (o === "fixe" ? null : "fixe"))}
        style={{ ...BTN, minHeight: 44, padding: "0 12px", display: "inline-flex", alignItems: "baseline", gap: 6, lineHeight: "42px" }}>
        <span style={{ fontFamily: OSWALD, fontWeight: 700, fontSize: 17, color: places.couleur, fontVariantNumeric: "tabular-nums" }}>{places.valeur}</span><span style={{ fontSize: 12.5, fontWeight: 500, color: MUTED }}>couverts</span>
      </button>
      {ouvert && (
        <div style={{ position: "absolute", top: "100%", left: 0, paddingTop: 6, zIndex: 60, width: "max-content", maxWidth: 280 }}>
          <div style={{ ...VOLET, display: "grid", gap: 5, fontSize: 13.5 }}>
            <span style={INTERTITRE}>Couverts du {LIBELLE_SERVICE[service].toLowerCase()}</span>
            {places.zones.map((z) => <span key={z.texte} style={{ color: z.couleur, fontWeight: z.couleur === SOMBRE ? 500 : 700 }}>{z.texte}</span>)}
            {places.note && <span style={{ color: MUTED, fontSize: 12.5 }}>{places.note}</span>}
            <span style={{ color: MUTED, fontSize: 12.5, borderTop: `1px solid ${BORD}`, paddingTop: 6, marginTop: 2 }}>{autre}</span>
          </div>
        </div>
      )}
    </div>
  );
}

/** Jour précédent, la date (elle ouvre le calendrier), jour suivant */
export function ChoixJour({ jour, aujourdhui, choisir, semaine, dire, ferme, forme }: {
  jour: string; aujourdhui: string; choisir: (j: string) => void;
  /** Les sept jours de la semaine affichée, et ce qui se lit sous chacun (couverts, fermé) */
  semaine: string[]; dire: (jour: string) => { texte: string; fort: boolean };
  ferme: (jour: string) => boolean;
  /** « court » sur téléphone (le jour au-dessus de la date), « long » quand la place y est */
  forme: "court" | "moyen" | "long";
}) {
  const [volet, setVolet] = useState<{ gauche: number; haut: number; mois: string } | null>(null);
  const bouton = useRef<HTMLButtonElement>(null);
  const fermer = useCallback(() => { setVolet(null); bouton.current?.focus({ preventScroll: true }); }, []);
  const ouvrir = () => {
    const r = bouton.current!.getBoundingClientRect(), largeur = Math.min(360, window.innerWidth - 16);
    setVolet({ gauche: Math.max(8, Math.min(r.left, window.innerWidth - largeur - 8)), haut: r.bottom + 6, mois: jour.slice(0, 7) });
  };
  const annee = jour.slice(0, 4) === aujourdhui.slice(0, 4) ? {} : ({ year: "numeric" } as const);
  const texte = forme === "long" ? dateEn(jour, { weekday: "long", day: "numeric", month: "long", ...annee }) : dateEn(jour, { weekday: "short", day: "numeric", month: "short", ...annee });
  // La place du texte le plus long (« dimanche 20 septembre », mesuré) : d'un jour à l'autre, les flèches et « Aujourd'hui » ne bougent pas sous la souris
  const avecAnnee = "year" in annee, largeurMin = forme === "court" ? 0 : forme === "long" ? (avecAnnee ? 270 : 232) : avecAnnee ? 190 : 152;
  return (
    <div style={{ display: "flex", gap: 4, flex: forme === "court" ? "1 1 140px" : "none", minWidth: 0 }}>
      <button type="button" aria-label="Jour précédent" title="Jour précédent" style={{ ...FLECHE, width: forme === "court" ? 32 : 40 }} onClick={() => choisir(decalerJour(jour, -1))}><ChevronLeft size={20} aria-hidden="true" /></button>
      <button ref={bouton} type="button" aria-haspopup="dialog" aria-expanded={volet != null} aria-label={`${dateEn(jour, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}. Ouvrir le calendrier`} onClick={ouvrir}
        style={{ ...BTN, minHeight: 44, padding: forme === "court" ? "0 4px" : "0 14px", fontSize: 14.5, fontWeight: 700, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8, minWidth: largeurMin, flex: forme === "court" ? "1 1 0" : "none" }}>
        {forme === "court"
          ? <span style={{ display: "grid", justifyItems: "center", lineHeight: 1.2, fontSize: 13.5, minWidth: 0 }}><span style={{ fontSize: 11, fontWeight: 600, color: MUTED }}>{dateEn(jour, { weekday: "long" })}</span>{dateEn(jour, { day: "numeric", month: "short", ...annee })}</span>
          : <>{texte}<CalendarDays size={18} aria-hidden="true" style={{ color: MUTED, flex: "none" }} /></>}
      </button>
      <button type="button" aria-label="Jour suivant" title="Jour suivant" style={{ ...FLECHE, width: forme === "court" ? 32 : 40 }} onClick={() => choisir(decalerJour(jour, 1))}><ChevronRight size={20} aria-hidden="true" /></button>
      {volet && <Calendrier {...{ jour, aujourdhui, semaine, dire, ferme, fermer }} place={volet} changerMois={(n) => setVolet((v) => v && { ...v, mois: decalerMois(v.mois, n) })} choisir={(j) => { fermer(); choisir(j); }} allerSemaine={(j) => { choisir(j); setVolet((v) => v && { ...v, mois: j.slice(0, 7) }); }} />}
    </div>
  );
}

/** En haut, la semaine affichée et ses couverts ; dessous, le mois, pour aller à une date */
function Calendrier({ jour, aujourdhui, semaine, dire, ferme, fermer, place, changerMois, choisir, allerSemaine }: {
  jour: string; aujourdhui: string; semaine: string[]; dire: (jour: string) => { texte: string; fort: boolean }; ferme: (jour: string) => boolean; fermer: () => void;
  place: { gauche: number; haut: number; mois: string }; changerMois: (n: number) => void; choisir: (j: string) => void;
  /** La semaine d'avant ou d'après : le cahier y va, ses couverts se lisent, le calendrier reste ouvert */
  allerSemaine: (j: string) => void;
}) {
  const cadre = useRef<HTMLDivElement>(null);
  useEffect(() => { cadre.current?.focus({ preventScroll: true }); }, []);
  useEffect(() => {
    const touche = (e: globalThis.KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); fermer(); } };
    document.addEventListener("keydown", touche, true);
    // L'écran tourne : le volet ne serait plus sous sa date (la barre d'adresse qui se replie ne change que la hauteur)
    const largeur = window.innerWidth, tourne = () => { if (window.innerWidth !== largeur) fermer(); };
    window.addEventListener("resize", tourne);
    return () => { document.removeEventListener("keydown", touche, true); window.removeEventListener("resize", tourne); };
  }, [fermer]);
  const auClavier = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "Tab") {
      const liste = Array.from(cadre.current?.querySelectorAll<HTMLElement>("button") ?? []), dernier = liste[liste.length - 1];
      if (e.shiftKey && (document.activeElement === liste[0] || document.activeElement === cadre.current)) { e.preventDefault(); dernier?.focus(); }
      else if (!e.shiftKey && document.activeElement === dernier) { e.preventDefault(); liste[0]?.focus(); }
      return;
    }
    // Dans le mois, les flèches vont d'un jour à l'autre et d'une semaine à l'autre
    const pas = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key], jours = Array.from(cadre.current?.querySelectorAll<HTMLElement>("[data-jour]") ?? []), ici = jours.indexOf(document.activeElement as HTMLElement);
    if (pas && ici >= 0) { e.preventDefault(); jours[ici + pas]?.focus(); }
  };
  const TETE: CSSProperties = { display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }, PETITE: CSSProperties = { ...FLECHE, width: 44, height: 44 };
  const titre = (texte: ReactNode, avant: string, apres: string, aller: (n: number) => void) => (
    <div style={TETE}>
      <button type="button" aria-label={avant} style={PETITE} onClick={() => aller(-1)}><ChevronLeft size={18} aria-hidden="true" /></button>
      <b style={{ fontSize: 14, textAlign: "center" }}>{texte}</b>
      <button type="button" aria-label={apres} style={PETITE} onClick={() => aller(1)}><ChevronRight size={18} aria-hidden="true" /></button>
    </div>
  );
  return (
    <>
      <div style={{ position: "fixed", inset: 0, zIndex: 950 }} onClick={fermer} />
      <div ref={cadre} tabIndex={-1} role="dialog" aria-modal="true" aria-label="Calendrier" onKeyDown={auClavier}
        style={{ ...VOLET, position: "fixed", zIndex: 951, left: place.gauche, top: place.haut, width: "min(360px, calc(100vw - 16px))", maxHeight: `calc(100dvh - ${place.haut + 8}px)`, overflowY: "auto", overscrollBehavior: "contain", outline: "none", display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 10 }}>
        {titre(<>Du {dateEn(semaine[0], { day: "numeric", month: "short" })} au {dateEn(semaine[6], { day: "numeric", month: "short" })}</>, "Semaine précédente", "Semaine suivante", (n) => allerSemaine(decalerJour(jour, 7 * n)))}
        <div role="group" aria-label="Couverts de la semaine" style={{ display: "grid", gridTemplateColumns: "repeat(7, minmax(0, 1fr))", gap: 3 }}>
          {semaine.map((j) => {
            const d = dire(j);
            return (
              <button key={j} type="button" aria-pressed={j === jour} aria-label={`${dateEn(j, { weekday: "long", day: "numeric", month: "long" })} : ${d.texte.replace("couv.", "couverts")}`} onClick={() => choisir(j)}
                style={{ ...filtre(j === jour), padding: "6px 0", display: "grid", gap: 2, justifyItems: "center", minWidth: 0 }}>
                <span style={{ fontSize: 10.5, fontWeight: 700, color: j === aujourdhui ? ACCENT : MUTED }}>{dateEn(j, { weekday: "short" }).replace(".", "")}</span>
                <span style={{ fontFamily: OSWALD, fontWeight: 700, fontSize: 16, lineHeight: 1 }}>{Number(j.slice(8))}</span>
                <span style={{ fontSize: 10.5, fontWeight: d.fort ? 700 : 500, color: d.fort ? SOMBRE : MUTED }}>{d.texte}</span>
              </button>
            );
          })}
        </div>
        <div style={{ borderTop: `1px solid ${BORD}` }} />
        {titre(dateEn(`${place.mois}-15`, { month: "long", year: "numeric" }), "Mois précédent", "Mois suivant", changerMois)}
        <div style={{ display: "grid", gridTemplateColumns: "repeat(7, minmax(0, 1fr))", gap: 2 }}>
          {["lun", "mar", "mer", "jeu", "ven", "sam", "dim"].map((x) => <span key={x} aria-hidden="true" style={{ textAlign: "center", fontSize: 10.5, fontWeight: 700, color: MUTED }}>{x}</span>)}
          {joursDuMois(place.mois).map((j) => {
            const dehors = j.slice(0, 7) !== place.mois, f = ferme(j);
            return (
              <button key={j} type="button" data-jour={j} aria-current={j === aujourdhui ? "date" : undefined} aria-pressed={j === jour} aria-label={`${dateEn(j, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}${f ? ", fermé" : ""}`} title={f ? "Fermé" : undefined} onClick={() => choisir(j)}
                style={{ ...filtre(j === jour), border: `1px solid ${j === jour ? ACCENT : "transparent"}`, minHeight: 40, padding: 0, fontSize: 14, fontWeight: j === jour || j === aujourdhui ? 700 : 500, color: j === aujourdhui && j !== jour ? "#a84f34" : dehors || f ? FAIBLE : SOMBRE, textDecoration: f ? "line-through" : "none" }}>{Number(j.slice(8))}</button>
            );
          })}
        </div>
        <button type="button" style={{ ...BTN, minHeight: 44 }} onClick={() => choisir(aujourdhui)}>Aller à aujourd&apos;hui</button>
      </div>
    </>
  );
}
