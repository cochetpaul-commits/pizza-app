"use client";

import type { CSSProperties, ReactNode } from "react";
import { PilotageRangeBar } from "@/components/ui/PilotageRangeBar";
import type { DateRange } from "@/components/ui/DateRangePicker";
import { Tuile, type TuileIcone } from "@/components/ui/Tuile";
import { useBureau } from "@/hooks/useBureau";
import { couleurTexteSur, degradeCategorie } from "@/lib/styleCategories";
import { BORD, FAIBLE, MUTED, OSWALD, VERT, ROUGE, LIBELLE_VS, derniersJours, libelleComparaison, moisEnCours, libellePeriode, texteVariation, variation, type ModeComparaison } from "./gabarit";
import { usePilotageComparaison } from "@/lib/pilotageRange";

/** En-tête d'une page Analyse : titre, la question à laquelle elle répond, période (raccourcis + sélecteur) */
export function EnteteAnalyse({ titre, question, range, onRange, droite, raccourcis: raccourcisProp, comparaison }: {
  titre: string; question: string; range: DateRange; onRange: (r: DateRange) => void; droite?: ReactNode;
  /** Raccourcis de période ; par défaut 7 j / 30 j / 90 j / ce mois */
  raccourcis?: { libelle: string; r: DateRange }[];
  /** Texte à la place de « comparé aux N jours d'avant » */
  comparaison?: string;
}) {
  const bureau = useBureau();
  const [mode, setMode] = usePilotageComparaison();
  const raccourcis: { libelle: string; r: DateRange }[] = raccourcisProp ?? [
    { libelle: "7 j", r: derniersJours(7) }, { libelle: "30 j", r: derniersJours(30) }, { libelle: "90 j", r: derniersJours(90) }, { libelle: "Ce mois", r: moisEnCours() },
  ];
  // Un seul raccourci allumé : le premier dont la période est celle affichée (exercice et « 3 mois » coïncident en décembre)
  const premier = raccourcis.find((x) => x.r.from === range.from && x.r.to === range.to);
  const actif = (r: DateRange) => r === premier?.r;
  return (
    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-end", justifyContent: "space-between", gap: 10 }}>
      <div style={{ minWidth: 0 }}>
        <h1 style={{ fontFamily: OSWALD, fontWeight: 700, fontSize: bureau ? 28 : 22, textTransform: "uppercase", letterSpacing: ".02em", margin: 0, lineHeight: 1.05, color: "#1a1a1a" }}>{titre}</h1>
        <div style={{ color: MUTED, fontSize: 13, marginTop: 4 }}>{question}</div>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, minWidth: 0, maxWidth: "100%" }}>
        {droite}
        {/* Téléphone : les raccourcis défilent dans leur bandeau au lieu d'élargir la page */}
        <span style={{ display: "inline-flex", background: "#ece4d4", borderRadius: 10, padding: 3, gap: 3, maxWidth: "100%", overflowX: "auto", scrollbarWidth: "none" }}>
          {raccourcis.map((x) => (
            <button key={x.libelle} type="button" onClick={() => onRange(x.r)} aria-pressed={actif(x.r)} style={{
              border: "none", borderRadius: 8, padding: "5px 10px", fontSize: 12, fontWeight: 700, cursor: "pointer", fontFamily: "inherit", whiteSpace: "nowrap", flexShrink: 0,
              background: actif(x.r) ? "#fff" : "transparent", color: actif(x.r) ? "#1a1a1a" : MUTED, boxShadow: actif(x.r) ? "0 1px 4px rgba(0,0,0,0.08)" : "none",
            }}>{x.libelle}</button>
          ))}
        </span>
        <PilotageRangeBar value={range} onChange={onRange} center={false} />
        {comparaison == null && (
          <span style={{ display: "inline-flex", background: "#ece4d4", borderRadius: 10, padding: 3, gap: 3 }}>
            {(["precedente", "an_dernier"] as ModeComparaison[]).map((m) => (
              <button key={m} type="button" onClick={() => setMode(m)} aria-pressed={mode === m} title={m === "precedente" ? "Les mêmes jours juste avant" : "Les mêmes dates l'an dernier"} style={{
                border: "none", borderRadius: 8, padding: "5px 10px", fontSize: 12, fontWeight: 700, cursor: "pointer", fontFamily: "inherit", whiteSpace: "nowrap",
                background: mode === m ? "#fff" : "transparent", color: mode === m ? "#1a1a1a" : MUTED, boxShadow: mode === m ? "0 1px 4px rgba(0,0,0,0.08)" : "none",
              }}>{m === "precedente" ? "vs avant" : "vs N−1"}</button>
            ))}
          </span>
        )}
        <span style={{ fontSize: 12, color: FAIBLE, whiteSpace: "nowrap" }} title={libellePeriode(range)}>{comparaison ?? libelleComparaison(range, mode)}</span>
      </div>
    </div>
  );
}

/** Tuile avec variation par rapport à la période précédente (ou à un objectif) dans la ligne de détail */
export function TuileVariation({ libelle, valeur, actuel, precedent, icone, couleur, sous, inverse, compacte, active, onClick }: {
  libelle: string; valeur: ReactNode; actuel: number; precedent: number | null | undefined; icone?: TuileIcone; couleur?: string; sous?: string;
  /** Une baisse est une bonne nouvelle (coûts, ratios) */
  inverse?: boolean; compacte?: boolean; active?: boolean; onClick?: () => void;
}) {
  const v = variation(actuel, precedent);
  const [mode] = usePilotageComparaison();
  const bon = v == null ? null : inverse ? v <= 0 : v >= 0;
  const detail = v == null ? (sous ?? "pas de période de comparaison") : <><b style={{ color: bon ? VERT : ROUGE }}>{texteVariation(v)}</b> {LIBELLE_VS[mode]}{sous ? ` · ${sous}` : ""}</>;
  return <Tuile libelle={libelle} valeur={valeur} icone={icone} couleur={couleur ?? "#1a1a1a"} sous={detail} compacte={compacte} active={active} onClick={onClick}
    droite={compacte && v != null ? <span style={{ fontSize: 11.5, fontWeight: 700, color: bon ? VERT : ROUGE, whiteSpace: "nowrap" }}>{texteVariation(v)}</span> : undefined} />;
}

/** Cadre blanc d'une section : titre, sous-titre, contenu */
export function Cadre({ titre, sous, droite, children, sansMarge, bande }: { titre?: ReactNode; sous?: ReactNode; droite?: ReactNode; children: ReactNode; sansMarge?: boolean;
  /** Couleur du bandeau de titre (charte 29/10/2026) : barre pleine en dégradé, titre blanc, comme les barres de catégorie */
  bande?: string }) {
  return (
    <section style={{ background: "#fff", border: `1px solid ${BORD}`, borderRadius: 14, overflow: "hidden" }}>
      {bande && (titre || droite) && (
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8, padding: "10px 16px", background: degradeCategorie(bande), color: couleurTexteSur(bande) }}>
          <div>
            {titre && <div style={{ fontFamily: OSWALD, fontWeight: 700, fontSize: 15, textTransform: "uppercase", letterSpacing: ".04em" }}>{titre}</div>}
            {sous && <div style={{ fontSize: 12.5, marginTop: 2, opacity: 0.85 }}>{sous}</div>}
          </div>
          {droite}
        </div>
      )}
      {!bande && (titre || droite) && (
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-start", justifyContent: "space-between", gap: 8, padding: "14px 16px 0" }}>
          <div>
            {titre && <div style={{ fontFamily: OSWALD, fontWeight: 700, fontSize: 15, textTransform: "uppercase", letterSpacing: ".04em", color: "#1a1a1a" }}>{titre}</div>}
            {sous && <div style={{ fontSize: 12.5, color: MUTED, marginTop: 2 }}>{sous}</div>}
          </div>
          {droite}
        </div>
      )}
      <div style={sansMarge ? undefined : { padding: "12px 16px 16px" }}>{children}</div>
    </section>
  );
}

export const TH: CSSProperties = { background: "#faf7f1", textAlign: "left", fontSize: 10.5, letterSpacing: ".08em", textTransform: "uppercase", color: FAIBLE, padding: "8px 12px", borderBottom: `1px solid ${BORD}`, fontWeight: 600, whiteSpace: "nowrap" };
export const TD: CSSProperties = { padding: "9px 12px", borderBottom: "1px solid #f0ebe2", verticalAlign: "middle", fontSize: 13 };
export const TDN: CSSProperties = { ...TD, textAlign: "right", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" };

/** Petit texte d'explication en bas d'une section (source, méthode) */
export function Note({ children }: { children: ReactNode }) {
  return <div style={{ fontSize: 11.5, color: FAIBLE, marginTop: 10, lineHeight: 1.4 }}>{children}</div>;
}

export function Chargement({ texte = "Calcul…" }: { texte?: string }) {
  return <div style={{ padding: 30, textAlign: "center", color: MUTED, fontSize: 13 }}>{texte}</div>;
}
