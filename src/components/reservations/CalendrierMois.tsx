"use client";

import React, { useState, type CSSProperties, type KeyboardEvent } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { ACCENT, BTN, FAIBLE, MUTED, SOMBRE, filtre } from "@/components/ui/charte";
import { joursDuMois } from "@/lib/reservationsCahier";
import { useBalayage } from "@/components/reservations/useBalayage";

const dateEn = (jour: string, o: Intl.DateTimeFormatOptions) => new Date(`${jour}T12:00:00`).toLocaleDateString("fr-FR", o);
const FLECHE: CSSProperties = { ...BTN, boxSizing: "border-box", width: 44, height: 44, padding: 0, display: "inline-flex", alignItems: "center", justifyContent: "center", flex: "none" };

/** Un titre entre deux flèches : la semaine ou le mois */
export function TitreFleches({ titre, avant, apres, aller }: { titre: React.ReactNode; avant: string; apres: string; aller: (n: 1 | -1) => void }) {
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 6 }}>
      <button type="button" aria-label={avant} style={FLECHE} onClick={() => aller(-1)}><ChevronLeft size={18} aria-hidden="true" /></button>
      <b aria-live="polite" style={{ fontSize: 14, textAlign: "center" }}>{titre}</b>
      <button type="button" aria-label={apres} style={FLECHE} onClick={() => aller(1)}><ChevronRight size={18} aria-hidden="true" /></button>
    </div>
  );
}

/** Un mois à la fois, pour choisir une date : les flèches, ou un balayage du doigt, passent d'un mois à l'autre. Sert au calendrier du cahier et à la prise de réservation. */
export function CalendrierMois({ mois, changer, jour, aujourdhui, ferme, choisir }: {
  mois: string; changer: (n: 1 | -1) => void; /** Le jour choisi ; null : aucun */ jour: string | null; aujourdhui: string; ferme: (j: string) => boolean; choisir: (j: string) => void;
}) {
  const [sens, setSens] = useState<1 | -1 | 0>(0);
  const aller = (n: 1 | -1) => { setSens(n); changer(n); };
  const balayage = useBalayage(aller);
  // Dans le mois, les flèches du clavier vont d'un jour à l'autre et d'une semaine à l'autre
  const auClavier = (e: KeyboardEvent<HTMLDivElement>) => {
    const pas = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key], jours = Array.from(e.currentTarget.querySelectorAll<HTMLElement>("[data-jour]")), ici = jours.indexOf(document.activeElement as HTMLElement);
    if (pas && ici >= 0) { e.preventDefault(); e.stopPropagation(); jours[ici + pas]?.focus(); }
  };
  return (
    <div role="group" aria-label="Choisir un jour" style={{ display: "grid", gap: 10, touchAction: "pan-y", overflow: "hidden" }} {...balayage} onKeyDown={auClavier}>
      <style>{"@keyframes resa-mois{from{transform:translateX(var(--de));opacity:.2}}@media (prefers-reduced-motion:reduce){.resa-mois{animation:none!important}}"}</style>
      <TitreFleches titre={dateEn(`${mois}-15`, { month: "long", year: "numeric" })} avant="Mois précédent" apres="Mois suivant" aller={aller} />
      <div key={mois} className="resa-mois" style={{ display: "grid", gridTemplateColumns: "repeat(7, minmax(0, 1fr))", gap: 2, ...(sens ? { "--de": `${sens * 40}px`, animation: "resa-mois .18s ease-out" } : {}) } as CSSProperties}>
        {["lun", "mar", "mer", "jeu", "ven", "sam", "dim"].map((x) => <span key={x} aria-hidden="true" style={{ textAlign: "center", fontSize: 10.5, fontWeight: 700, color: MUTED }}>{x}</span>)}
        {joursDuMois(mois).map((j) => {
          const dehors = j.slice(0, 7) !== mois, f = ferme(j);
          return (
            <button key={j} type="button" data-jour={j} aria-current={j === aujourdhui ? "date" : undefined} aria-pressed={j === jour} aria-label={`${dateEn(j, { weekday: "long", day: "numeric", month: "long", year: "numeric" })}${f ? ", fermé" : ""}`} title={f ? "Fermé" : undefined} onClick={() => choisir(j)}
              style={{ ...filtre(j === jour), border: `1px solid ${j === jour ? ACCENT : "transparent"}`, minHeight: 40, padding: 0, fontSize: 14, fontWeight: j === jour || j === aujourdhui ? 700 : 500, color: j === aujourdhui && j !== jour ? "#a84f34" : dehors || f ? FAIBLE : SOMBRE, textDecoration: f ? "line-through" : "none" }}>{Number(j.slice(8))}</button>
          );
        })}
      </div>
    </div>
  );
}
