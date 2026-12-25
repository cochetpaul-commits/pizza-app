"use client";

import type { CSSProperties } from "react";
import { BORD, BORD_LIGNE, CADRE, FAIBLE, MUTED, OSWALD, SOMBRE, alpha } from "@/components/ui/charte";
import { jourSemaine } from "@/lib/planning/semaine";
import type { BlocEtiquettes, LigneEtiquette, ServiceEtiquette } from "@/lib/planning/vueEtiquettes";

/**
 * Vue Étiquettes (25/12/2026) : qui tient quel poste, jour par jour. Une ligne par étiquette utilisée dans la semaine,
 * par équipe, le midi au-dessus et le soir en dessous. Toucher une carte ouvre le service. Les absences n'y figurent pas.
 */
export type ServiceVue = ServiceEtiquette & { statut?: string | null };

const JOURS_COURTS = ["dim.", "lun.", "mar.", "mer.", "jeu.", "ven.", "sam."];
const COULEUR_NEUTRE = "#8a8378";
const hCourt = (t: string) => { const [h, m] = t.split(":"); return `${Number(h)}h${m && m !== "00" ? m : ""}`; };
const PREMIERE: CSSProperties = { position: "sticky", left: 0, zIndex: 1, background: "#fff", textAlign: "left", verticalAlign: "top", padding: "8px 10px 8px 14px", borderRight: `1px solid ${BORD}`, borderTop: `1px solid ${BORD_LIGNE}`, fontSize: 13, fontWeight: 600, color: SOMBRE };
const CASE: CSSProperties = { verticalAlign: "top", padding: 4, borderLeft: `1px solid ${BORD_LIGNE}`, borderTop: `1px solid ${BORD_LIGNE}` };

export function VueEtiquettes<S extends ServiceVue>({ blocs, jours, aujourdhui, fermes, debutSoir, etroit, nomDe, couleurEquipe, onOuvrir }: {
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
}) {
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
          <td key={j} style={{ ...CASE, background: fermes.has(jourSemaine(j)) ? "#f6f2ea" : undefined }}>
            <div style={{ display: "grid", gap: 4 }}>
              {(l.parJour.get(j) ?? []).map((s) => {
                const brouillon = s.statut === "brouillon", valide = s.statut === "validé";
                return (
                  <button key={s.id} type="button" className="case-planning" onClick={() => onOuvrir(s)}
                    aria-label={`${nomDe(s)}, ${l.nom}, ${hCourt(s.heure_debut)} à ${hCourt(s.heure_fin)}${brouillon ? ", brouillon" : valide ? ", validé" : ""}`}
                    style={{ display: "grid", gap: 1, width: "100%", minWidth: 0, boxSizing: "border-box", padding: "5px 7px", borderRadius: 3, border: `1px ${brouillon ? "dashed" : "solid"} ${valide ? SOMBRE : brouillon ? FAIBLE : alpha(couleur, 0.85)}`, background: alpha(couleur, 0.22), fontFamily: "inherit", textAlign: "left", color: SOMBRE, cursor: "pointer" }}>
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
    <div style={{ ...CADRE, padding: 0, overflow: "hidden" }}>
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
