"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { fetchApi } from "@/lib/fetchApi";
import { BON, BORD, CADRE, FAIBLE, INTERTITRE, MAUVAIS, MUTED, SOMBRE } from "@/components/ui/charte";
import { formatDuree } from "@/lib/planning/semaine";
import { euros, type JourSuivi, type TotauxSuivi } from "@/lib/planning/suivi";

type Donnees = {
  objectifs: { productivite: number; masse: number | null };
  jours: JourSuivi[]; totaux: TotauxSuivi; coutHeure: number;
  /** Coût par jour au taux des contrats : administrateurs seulement */
  coutJours?: Record<string, number> | null;
  cout: { mode: "contrats" | "moyen" };
};

const pct = (n: number) => `${n.toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %`;

/**
 * Bandeau budget de la grille (23/12/2026) : ventes, heures, productivité, coût de l'équipe et son poids
 * dans les ventes, jour par jour, alignés sur les colonnes du planning. Ne compte que les services publiés.
 */
export function BandeBudget({ etabId, lundi, jours, version }: { etabId: string; lundi: string; jours: string[]; version: string }) {
  const [d, setD] = useState<Donnees | null>(null);
  const [erreur, setErreur] = useState(false);

  useEffect(() => {
    let vivant = true;
    (async () => {
      try {
        const r = await fetchApi(`/api/planning/suivi?lundi=${lundi}`);
        if (!vivant) return;
        if (!r.ok) { setErreur(true); return; }
        setErreur(false); setD(await r.json() as Donnees);
      } catch { if (vivant) setErreur(true); }
    })();
    return () => { vivant = false; };
  }, [etabId, lundi, version]);

  if (erreur) return <div style={{ ...CADRE, padding: 12, fontSize: 13, color: MUTED }}>Le budget de la semaine n&apos;a pas pu être chargé.</div>;
  if (!d) return <div style={{ ...CADRE, padding: 12, fontSize: 13, color: MUTED, textAlign: "center" }}>Chargement du budget…</div>;

  const parJour = new Map(d.jours.map((j) => [j.date, j]));
  const coutDe = (j: JourSuivi) => (d.coutJours ? d.coutJours[j.date] ?? 0 : j.heures * d.coutHeure);
  const objP = d.objectifs.productivite, objM = d.objectifs.masse;
  const couleurP = (v: number | null) => (v === null ? MUTED : v >= objP ? BON : MAUVAIS);
  const couleurM = (v: number | null) => (v === null || objM === null ? SOMBRE : v <= objM ? BON : MAUVAIS);
  const t = d.totaux;
  const vide = <span style={{ color: FAIBLE }}>–</span>;
  const grille: CSSProperties = { display: "grid", gridTemplateColumns: "184px repeat(7, minmax(0, 1fr))", alignItems: "center", borderTop: `1px solid ${BORD}` };
  const cellule: CSSProperties = { padding: "8px 6px", textAlign: "center", fontSize: 12.5, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" };

  const rang = (titre: string, total: React.ReactNode, repere: string | null, cases: (j: JourSuivi) => React.ReactNode) => (
    <div style={grille}>
      <div style={{ padding: "8px 12px", minWidth: 0 }}>
        <div style={{ ...INTERTITRE, fontSize: 10 }}>{titre}</div>
        <div style={{ fontFamily: "Oswald, sans-serif", fontWeight: 700, fontSize: 16, lineHeight: 1.2 }}>{total}</div>
        {repere && <div style={{ fontSize: 11, color: MUTED }}>{repere}</div>}
      </div>
      {jours.map((date) => { const j = parJour.get(date); return <div key={date} style={cellule}>{j ? cases(j) : vide}</div>; })}
    </div>
  );

  return (
    <div style={{ ...CADRE, overflow: "hidden" }}>
      <div style={{ padding: "8px 12px", fontSize: 12, color: MUTED }}>Budget de la semaine · services publiés et validés{d.cout.mode === "contrats" ? " · coût au taux des contrats" : " · coût estimé au taux moyen"}</div>
      {rang("Ventes HT", t.ca === null ? vide : euros(t.ca), null, (j) => (j.ca === null ? vide : euros(j.ca)))}
      {rang("Heures travaillées", formatDuree(t.heures), null, (j) => (j.heures > 0 ? formatDuree(j.heures) : vide))}
      {rang("Productivité", <span style={{ color: couleurP(t.productivite) }}>{t.productivite === null ? "–" : `${t.productivite.toLocaleString("fr-FR")} €/h`}</span>, `objectif ${objP} €/h`,
        (j) => (j.productivite === null ? vide : <b style={{ color: couleurP(j.productivite) }}>{j.productivite.toLocaleString("fr-FR")} €/h</b>))}
      {rang("Coût de l'équipe", euros(t.cout), null, (j) => (j.heures > 0 ? euros(coutDe(j)) : vide))}
      {rang("Coût en % des ventes", <span style={{ color: couleurM(t.ratio) }}>{t.ratio === null ? "–" : pct(t.ratio)}</span>, objM === null ? null : `objectif ${pct(objM)} max`,
        (j) => { const r = j.ca && j.ca > 0 && j.heures > 0 ? (coutDe(j) * 100) / j.ca : null; return r === null ? vide : <b style={{ color: couleurM(r) }}>{pct(r)}</b>; })}
    </div>
  );
}
