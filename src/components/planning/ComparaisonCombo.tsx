"use client";

import { useEffect } from "react";
import { ATTENTION, BON, BORD, BTN, INTERTITRE, MUTED, OSWALD, SOMBRE, pastille } from "@/components/ui/charte";
import { formatDuree } from "@/lib/planning/semaine";
import type { Comparaison, LigneComparaison } from "@/lib/planning/comparaisonCombo";

/**
 * Fenêtre « Comparer avec Combo » (18/12/2026) : pour chaque personne de la semaine, le contrat, les heures
 * planifiées et les absences vus par Combo et par l'appli. Les écarts sont en tête.
 */
const h = (n: number | null | undefined) => (n == null ? "—" : formatDuree(n));
const j = (n: number | null | undefined) => (n == null ? "—" : n === 0 ? "aucune" : `${String(n).replace(".", ",")} j`);

function Mesure({ titre, combo, appli, different }: { titre: string; combo: string; appli: string; different: boolean }) {
  return (
    <div style={{ minWidth: 0 }}>
      <div style={{ ...INTERTITRE, marginBottom: 2 }}>{titre}</div>
      <div style={{ fontSize: 13, color: different ? ATTENTION : SOMBRE, fontWeight: different ? 700 : 400 }}>
        <div style={{ display: "flex", flexWrap: "wrap", columnGap: 5 }}><span style={{ color: MUTED, fontWeight: 400 }}>Combo</span><span style={{ whiteSpace: combo.length > 9 ? "normal" : "nowrap" }}>{combo}</span></div>
        <div style={{ display: "flex", flexWrap: "wrap", columnGap: 5 }}><span style={{ color: MUTED, fontWeight: 400 }}>Appli</span><span style={{ whiteSpace: appli.length > 9 ? "normal" : "nowrap" }}>{appli}</span></div>
      </div>
    </div>
  );
}

function Personne({ l }: { l: LigneComparaison }) {
  const ecart = l.differences.length > 0;
  const a = (mot: string) => l.differences.some((d) => d.startsWith(mot));
  return (
    <div style={{ border: `1px solid ${BORD}`, borderRadius: 14, boxShadow: `inset 6px 0 0 ${ecart ? ATTENTION : BON}`, padding: "10px 12px 10px 18px", display: "grid", gap: 8 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <strong style={{ fontSize: 14 }}>{l.nom}</strong>
        <span style={pastille(ecart ? ATTENTION : BON)}>{ecart ? `${l.differences.length} écart${l.differences.length > 1 ? "s" : ""}` : "Identique"}</span>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 10 }}>
        <Mesure titre="Contrat" combo={h(l.combo?.contrat)} appli={h(l.appli?.contrat)} different={a("Contrat")} />
        <Mesure titre="Planifié" combo={l.combo ? h(l.combo.planifie) : "—"} appli={l.appli ? h(l.appli.planifie) : "—"} different={a("Planifié")} />
        <Mesure titre="Absence" combo={l.combo ? `${j(l.combo.absenceJours)}${l.combo.absenceHeuresSaisies != null ? ` (${h(l.combo.absenceHeuresSaisies)} saisies)` : ""}` : "—"} appli={l.appli ? `${j(l.appli.absenceJours)}${l.appli.absenceJours > 0 ? ` (${h(l.appli.absenceHeures)})` : ""}` : "—"} different={a("Absence") || a("Heures")} />
      </div>
      {ecart && <ul style={{ margin: 0, paddingLeft: 18, fontSize: 13, color: SOMBRE, display: "grid", gap: 2 }}>{l.differences.map((d) => <li key={d}>{d}</li>)}</ul>}
    </div>
  );
}

export function ComparaisonCombo({ comparaison, titreSemaine, onFermer }: { comparaison: Comparaison; titreSemaine: string; onFermer: () => void }) {
  useEffect(() => {
    const touche = (e: KeyboardEvent) => { if (e.key === "Escape") onFermer(); };
    window.addEventListener("keydown", touche);
    return () => window.removeEventListener("keydown", touche);
  }, [onFermer]);

  const { lignes, identiques, differents } = comparaison;
  return (
    <div onClick={onFermer} style={{ position: "fixed", inset: 0, background: "rgba(26,26,26,0.45)", zIndex: 1000, display: "grid", placeItems: "center", padding: 14, overflowY: "auto" }}>
      <div role="dialog" aria-modal="true" aria-label="Comparaison avec Combo" onClick={(e) => e.stopPropagation()} style={{ background: "#fff", borderRadius: 16, boxShadow: "0 18px 50px rgba(0,0,0,0.25)", width: "100%", maxWidth: 640, boxSizing: "border-box", padding: 18, display: "grid", gap: 12, maxHeight: "calc(100vh - 28px)", overflowY: "auto" }}>
        <div>
          <div style={{ fontFamily: OSWALD, fontWeight: 700, fontSize: 20, textTransform: "uppercase" }}>Comparaison avec Combo</div>
          <div style={{ fontSize: 13, color: MUTED }}>{titreSemaine}. Les shifts de Combo viennent d’être recopiés.</div>
        </div>
        {lignes.length === 0 ? (
          <p style={{ margin: 0, fontSize: 13, color: MUTED }}>Personne n’est planifié ni absent cette semaine, ni dans Combo ni dans l’appli.</p>
        ) : (
          <>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <span style={pastille(differents > 0 ? ATTENTION : BON)}>{differents === 0 ? "Aucun écart" : `${differents} personne${differents > 1 ? "s" : ""} avec un écart`}</span>
              {identiques > 0 && <span style={pastille(BON)}>{identiques} identique{identiques > 1 ? "s" : ""}</span>}
            </div>
            <div style={{ display: "grid", gap: 8 }}>{lignes.map((l) => <Personne key={l.cle} l={l} />)}</div>
            <p style={{ margin: 0, fontSize: 12.5, color: MUTED }}>Planifié : heures des shifts, pauses déduites. Absence : jours dans la semaine ; les heures comptées par l’appli sont le contrat divisé par les jours travaillés, sauf heures saisies.</p>
          </>
        )}
        <div style={{ display: "flex", justifyContent: "flex-end" }}><button type="button" style={BTN} onClick={onFermer}>Fermer</button></div>
      </div>
    </div>
  );
}
