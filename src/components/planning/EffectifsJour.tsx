"use client";

import { useState, type CSSProperties } from "react";
import { BORD, CADRE, INTERTITRE, MUTED, OSWALD, SOMBRE, alpha, filtre } from "@/components/ui/charte";
import { creneaux, effectifs, pic, plageJour, type ServiceEffectif } from "@/lib/planning/effectifs";

export type ServiceAffiche = ServiceEffectif & { couleur: string; brouillon: boolean };
export type GroupeEffectifs = { nom: string; couleur: string; personnes: { nom: string; services: ServiceAffiche[] }[] };

const LARGEUR = 26;
const NOM: CSSProperties = { position: "sticky", left: 0, zIndex: 1, background: "#fff", textAlign: "left", padding: "0 10px 0 14px", fontSize: 12.5, whiteSpace: "nowrap", maxWidth: 150, overflow: "hidden", textOverflow: "ellipsis", borderRight: `1px solid ${BORD}` };
const CASE: CSSProperties = { width: LARGEUR, minWidth: LARGEUR, height: 26, textAlign: "center", fontSize: 12, padding: 0 };

/**
 * Effectifs de la journée par demi-heure : une ligne « Tous », une ligne par équipe, et au besoin une ligne par
 * personne (ses heures en couleur). Le tableau défile dans son cadre ; la colonne des noms reste en place.
 */
export function EffectifsJour({ titre, groupes, choixJour }: { titre: string; groupes: GroupeEffectifs[]; choixJour?: { cle: string; libelle: string; actif: boolean; onChoisir: () => void }[] }) {
  const [detail, setDetail] = useState(false);
  const tous = groupes.flatMap((g) => g.personnes);
  const debuts = creneaux(plageJour(tous.flatMap((p) => p.services)));
  const total = effectifs(tous.map((p) => p.services), debuts);
  const sommet = pic(total, debuts);
  const max = Math.max(1, ...total);

  const ligneCompte = (nom: string, compte: number[], couleur: string, fort: boolean) => (
    <tr key={`c-${nom}`}>
      <th scope="row" style={{ ...NOM, fontWeight: 700, color: SOMBRE }}><span aria-hidden style={{ display: "inline-block", width: 8, height: 8, borderRadius: 4, background: couleur, marginRight: 7 }} />{nom}</th>
      {compte.map((n, i) => (
        <td key={i} style={{ ...CASE, background: n ? alpha(couleur, 0.1 + 0.3 * (n / max)) : "transparent", fontWeight: fort ? 700 : 600, color: n ? SOMBRE : "transparent", borderLeft: debuts[i] % 60 === 0 ? `1px solid ${BORD}` : "none" }}>{n}</td>
      ))}
    </tr>
  );

  return (
    <section aria-label="Effectifs par demi-heure" style={{ ...CADRE, padding: 0, overflow: "hidden" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", padding: "12px 14px 10px" }}>
        <div style={{ minWidth: 0, flex: "1 1 180px" }}>
          <div style={INTERTITRE}>Effectifs par demi-heure</div>
          <div style={{ fontSize: 13, color: MUTED, marginTop: 2 }}>{titre}{sommet ? ` · au plus ${sommet.effectif} personne${sommet.effectif > 1 ? "s" : ""}, à ${sommet.heure}` : ""}</div>
        </div>
        {debuts.length > 0 && <button type="button" style={filtre(detail)} aria-pressed={detail} onClick={() => setDetail(!detail)}>Par personne</button>}
      </div>
      {choixJour && (
        <div role="group" aria-label="Jour des effectifs" style={{ display: "flex", gap: 6, flexWrap: "wrap", padding: "0 14px 10px" }}>
          {choixJour.map((j) => <button key={j.cle} type="button" style={filtre(j.actif)} aria-pressed={j.actif} onClick={j.onChoisir}>{j.libelle}</button>)}
        </div>
      )}
      {debuts.length === 0
        ? <p style={{ margin: 0, padding: "4px 14px 16px", fontSize: 13, color: MUTED }}>Personne de planifié ce jour-là.</p>
        : (
          <div style={{ overflowX: "auto", borderTop: `1px solid ${BORD}` }}>
            <table style={{ borderCollapse: "collapse", fontFamily: "inherit" }}>
              <thead>
                <tr>
                  <th style={{ ...NOM, background: "#faf7f1", height: 24 }} />
                  {debuts.map((t) => (
                    <th key={t} style={{ ...CASE, height: 24, background: "#faf7f1", fontFamily: OSWALD, fontWeight: 700, fontSize: 11, color: MUTED, textAlign: "left", paddingLeft: 3, borderLeft: t % 60 === 0 ? `1px solid ${BORD}` : "none" }}>{t % 60 === 0 ? Math.floor((t % 1440) / 60) : ""}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {ligneCompte("Tous", total, SOMBRE, true)}
                {groupes.filter((g) => g.personnes.some((p) => p.services.length > 0)).map((g) => [
                  groupes.length > 1 || detail ? ligneCompte(g.nom, effectifs(g.personnes.map((p) => p.services), debuts), g.couleur, false) : null,
                  ...(detail ? g.personnes.filter((p) => p.services.length > 0).map((p) => (
                    <tr key={`p-${g.nom}-${p.nom}`}>
                      <th scope="row" style={{ ...NOM, fontWeight: 400, color: MUTED }}>{p.nom}</th>
                      {debuts.map((t, i) => {
                        const s = p.services.find((x) => effectifs([[x]], [t])[0] === 1);
                        return <td key={i} style={{ ...CASE, borderLeft: t % 60 === 0 ? `1px solid ${BORD}` : "none" }}>{s && <span aria-hidden style={{ display: "block", height: 14, margin: "0 0", background: s.brouillon ? alpha(s.couleur, 0.45) : s.couleur }} />}</td>;
                      })}
                    </tr>
                  )) : []),
                ])}
              </tbody>
            </table>
          </div>
        )}
    </section>
  );
}
