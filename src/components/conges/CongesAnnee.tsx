"use client";

import { useMemo, useState, type CSSProperties } from "react";
import { ATTENTION, BON, BORD, CADRE, FAIBLE, INFO, INTERTITRE, MAUVAIS, MUTED, TD, TH } from "@/components/ui/charte";
import { useBureau } from "@/hooks/useBureau";
import { familleAbsence, joursAbsentsAnnee, joursDuMois, totauxAnnee, type AbsenceAnnee, type Famille } from "@/lib/conges/annee";
import { libelleAbsence } from "@/lib/planning/absences";

const OSWALD = "var(--font-oswald), Oswald, sans-serif";
const MOIS = ["Janv.", "Févr.", "Mars", "Avr.", "Mai", "Juin", "Juil.", "Août", "Sept.", "Oct.", "Nov.", "Déc."];
const COULEUR: Record<Famille, string> = { conge: INFO, repos: BON, arret: MAUVAIS, ecole: "#1a1a1a", autre: MUTED };
const LEGENDE: { f: Famille; libelle: string }[] = [
  { f: "arret", libelle: "Arrêt (maladie, accident, maternité)" },
  { f: "autre", libelle: "Autre absence" },
  { f: "conge", libelle: "Congé" },
  { f: "ecole", libelle: "École, formation" },
  { f: "repos", libelle: "Repos, RTT, férié" },
];
const HACHURE = `repeating-linear-gradient(45deg, ${ATTENTION}, ${ATTENTION} 2px, #fff 2px, #fff 4px)`;
const FLECHE: CSSProperties = { border: `1px solid ${BORD}`, borderRadius: 20, background: "#fff", width: 32, height: 32, cursor: "pointer", fontSize: 16, color: "#1a1a1a", fontFamily: "inherit", lineHeight: 1 };
const pad = (n: number) => String(n).padStart(2, "0");

type Personne = { id: string; prenom: string; nom: string };
type Props = {
  employes: Personne[];
  absences: AbsenceAnnee[];
  anneeInitiale: number;
  /** Ouvre le calendrier du mois cliqué */
  onMois?: (annee: number, mois: number) => void;
};

/** Vue de l'année : une ligne par personne, douze mois, un trait par jour d'absence. */
export default function CongesAnnee({ employes, absences, anneeInitiale, onMois }: Props) {
  const bureau = useBureau();
  const [annee, setAnnee] = useState(anneeInitiale);
  const [aujourdhui] = useState(() => new Date().toISOString().slice(0, 10));
  const parPersonne = useMemo(() => joursAbsentsAnnee(absences, annee), [absences, annee]);
  const personnes = useMemo(() => [...employes].sort((a, b) => `${a.nom} ${a.prenom}`.localeCompare(`${b.nom} ${b.prenom}`, "fr")), [employes]);

  const bande = (id: string, mois: number) => {
    const jours = parPersonne.get(id), n = joursDuMois(annee, mois);
    return (
      <div style={{ display: "flex", height: 14, background: "#faf7f1", borderRadius: 3, overflow: "hidden" }}>
        {Array.from({ length: n }, (_, i) => {
          const cle = `${annee}-${pad(mois + 1)}-${pad(i + 1)}`, j = jours?.get(cle);
          return <div key={i} title={j ? `${i + 1} ${MOIS[mois].toLowerCase()} · ${libelleAbsence(j.type)}${j.enAttente ? " (en attente)" : ""}` : undefined}
            style={{ flex: 1, minWidth: 0, background: j ? (j.enAttente ? HACHURE : COULEUR[familleAbsence(j.type)]) : "transparent", boxShadow: cle === aujourdhui ? "inset 0 0 0 1px #1a1a1a" : undefined }} />;
        })}
      </div>
    );
  };
  const total = (id: string) => {
    const t = totauxAnnee(parPersonne.get(id));
    return <>{t.valides > 0 ? <b>{t.valides} j</b> : <span style={{ color: FAIBLE }}>—</span>}{t.enAttente > 0 && <span style={{ color: ATTENTION }}> + {t.enAttente} en attente</span>}</>;
  };

  return (
    <div style={{ ...CADRE, marginBottom: 24 }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, padding: "12px 14px", borderBottom: `1px solid ${BORD}`, flexWrap: "wrap" }}>
        <div style={{ fontFamily: OSWALD, fontWeight: 700, fontSize: 16, textTransform: "uppercase", letterSpacing: ".04em" }}>Vue de l&apos;année</div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <button type="button" aria-label="Année précédente" style={FLECHE} onClick={() => setAnnee((a) => a - 1)}>‹</button>
          <div style={{ fontFamily: OSWALD, fontWeight: 700, fontSize: 18, minWidth: 52, textAlign: "center" }}>{annee}</div>
          <button type="button" aria-label="Année suivante" style={FLECHE} onClick={() => setAnnee((a) => a + 1)}>›</button>
        </div>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 14px", padding: "8px 14px", borderBottom: `1px solid ${BORD}`, fontSize: 12, color: MUTED }}>
        {LEGENDE.map((l) => <span key={l.f} style={{ display: "inline-flex", alignItems: "center", gap: 5 }}><span style={{ width: 10, height: 10, borderRadius: 2, background: COULEUR[l.f] }} />{l.libelle}</span>)}
        <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}><span style={{ width: 10, height: 10, borderRadius: 2, background: HACHURE }} />Demande en attente</span>
      </div>

      {personnes.length === 0 ? <div style={{ padding: 24, textAlign: "center", color: MUTED, fontSize: 13 }}>Personne à afficher.</div> : bureau ? (
        <table style={{ width: "100%", borderCollapse: "collapse", tableLayout: "fixed" }}>
          <thead>
            <tr>
              <th style={{ ...TH, width: 150, textAlign: "left" }}>Personne</th>
              {MOIS.map((m, i) => <th key={m} style={{ ...TH, padding: "8px 2px", textAlign: "center", cursor: onMois ? "pointer" : "default" }} onClick={() => onMois?.(annee, i)} title={onMois ? "Ouvrir ce mois" : undefined}>{m}</th>)}
              <th style={{ ...TH, width: 96, textAlign: "right" }}>Année</th>
            </tr>
          </thead>
          <tbody>
            {personnes.map((p) => (
              <tr key={p.id}>
                <td style={{ ...TD, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{p.prenom} {p.nom}</td>
                {MOIS.map((m, i) => <td key={m} style={{ ...TD, padding: "8px 2px" }}>{bande(p.id, i)}</td>)}
                <td style={{ ...TD, textAlign: "right", fontSize: 12.5 }}>{total(p.id)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div>
          {personnes.map((p, k) => (
            <div key={p.id} style={{ padding: "10px 12px", borderTop: k ? `1px solid ${BORD}` : "none" }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 13.5, marginBottom: 6 }}><b>{p.prenom} {p.nom}</b><span style={{ fontSize: 12.5 }}>{total(p.id)}</span></div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(6, minmax(0, 1fr))", gap: "6px 4px" }}>
                {MOIS.map((m, i) => (
                  <div key={m} role="button" tabIndex={0} onClick={() => onMois?.(annee, i)} onKeyDown={(e) => { if (e.key === "Enter") onMois?.(annee, i); }} style={{ cursor: onMois ? "pointer" : "default", minWidth: 0 }}>
                    <div style={{ ...INTERTITRE, fontSize: 9.5, letterSpacing: ".04em", marginBottom: 2 }}>{m}</div>
                    {bande(p.id, i)}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
