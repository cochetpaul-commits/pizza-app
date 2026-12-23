"use client";

import { useCallback, useEffect, useState } from "react";
import { fetchApi } from "@/lib/fetchApi";
import { useBureau } from "@/hooks/useBureau";
import { VoletDroit } from "@/components/produits/BaseProduits";
import { Tuile } from "@/components/ui/Tuile";
import { ACCENT, ATTENTION, BON, BORD, BTN, CADRE, CHAMP, INTERTITRE, MAUVAIS, MUTED, OSWALD, SOMBRE, TD, TH, pastille } from "@/components/ui/charte";
import { nomComplet } from "@/lib/planning/affichage";
import { formatJours, type Reprise, type SoldeCP } from "@/lib/planning/soldesConges";

/**
 * Soldes de congés payés (18/12/2026). Pour le responsable : un tableau par personne, et un volet pour caler le solde
 * sur un bulletin de paie. Pour le salarié (`SoldeSalarie`) : ses quatre chiffres.
 */
export type LigneSolde = SoldeCP & { employe_id: string; prenom: string; nom: string | null; equipe: string | null; entree: string | null; reprise: Reprise | null };
const fr = (j: string) => `${j.slice(8, 10)}/${j.slice(5, 7)}/${j.slice(0, 4)}`;
const couleurSolde = (n: number) => (n < 0 ? MAUVAIS : n <= 5 ? ATTENTION : SOMBRE);

function useSoldes() {
  const [soldes, setSoldes] = useState<LigneSolde[] | null>(null);
  const [erreur, setErreur] = useState(false);
  const charger = useCallback(async () => {
    try {
      const r = await fetchApi("/api/conges/soldes");
      if (!r.ok) { setErreur(true); setSoldes([]); return; }
      setSoldes(((await r.json()) as { soldes: LigneSolde[] }).soldes ?? []); setErreur(false);
    } catch { setErreur(true); setSoldes([]); }
  }, []);
  useEffect(() => { (async () => { await charger(); })(); }, [charger]);
  return { soldes, erreur, charger };
}

/** Le solde du salarié connecté, en quatre tuiles. Rien si sa fiche n'est pas reliée. */
export function SoldeSalarie() {
  const bureau = useBureau();
  const { soldes } = useSoldes();
  const s = soldes?.[0];
  if (!s) return null;
  return (
    <div role="group" aria-label="Mes congés payés" style={{ display: "grid", gap: 8 }}>
      <div style={{ display: "grid", gridTemplateColumns: bureau ? "repeat(4, minmax(0, 1fr))" : "repeat(2, minmax(0, 1fr))", gap: 8 }}>
        <Tuile libelle="Solde" valeur={formatJours(s.solde)} couleur={couleurSolde(s.solde)} />
        <Tuile libelle="Reliquat N-1" valeur={formatJours(s.n1)} couleur={SOMBRE} />
        <Tuile libelle="Acquis en cours" valeur={formatJours(s.n)} couleur={SOMBRE} />
        <Tuile libelle="Posés à venir" valeur={formatJours(s.aVenir)} couleur={SOMBRE} />
      </div>
      <span style={{ fontSize: 12, color: MUTED }}>{s.estime ? "Solde estimé par l'appli : seul ton bulletin de paie fait foi." : `Solde calé sur ton bulletin du ${fr(s.reprise!.date)}.`} Les congés se comptent du lundi au samedi, hors jours fériés.</span>
    </div>
  );
}

export function SoldesConges() {
  const bureau = useBureau();
  const { soldes, erreur, charger } = useSoldes();
  const [ouvert, setOuvert] = useState<LigneSolde | null>(null);
  if (!soldes) return <p style={{ textAlign: "center", color: MUTED, padding: 20 }}>Chargement des soldes…</p>;
  if (erreur) return <div style={{ ...CADRE, padding: "12px 16px", fontSize: 14 }}>Les soldes de congés n’ont pas pu être chargés. Choisis un établissement, puis recharge la page.</div>;
  const aCaler = soldes.filter((s) => s.estime).length;
  const etat = (s: LigneSolde) => <span style={pastille(s.estime ? ATTENTION : BON)}>{s.estime ? "Estimé" : `Calé le ${fr(s.reprise!.date)}`}</span>;
  return (
    <div style={{ display: "grid", gap: 10 }}>
      <div>
        <div style={{ fontFamily: OSWALD, fontWeight: 700, fontSize: 18, textTransform: "uppercase", color: "#1a1a1a" }}>Soldes de congés payés</div>
        <div style={{ fontSize: 12.5, color: MUTED }}>2,5 jours acquis par mois, du 1er juin au 31 mai. Décompte du lundi au samedi, jours fériés compris, hors dimanches.{aCaler > 0 ? ` ${aCaler} solde${aCaler > 1 ? "s" : ""} à caler sur un bulletin de paie : touche une ligne.` : ""}</div>
      </div>
      {bureau ? (
        <div style={{ ...CADRE, overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead><tr>{["Personne", "Reliquat N-1", "Acquis en cours", "Pris depuis juin", "Posés à venir", "Solde", "Après congés posés", ""].map((t, k) => <th key={k} style={{ ...TH, textAlign: k === 0 || k === 7 ? "left" : "right" }}>{t}</th>)}</tr></thead>
            <tbody>
              {soldes.map((s) => (
                <tr key={s.employe_id} onClick={() => setOuvert(s)} style={{ cursor: "pointer" }}>
                  <td style={{ ...TD, fontWeight: 700, whiteSpace: "nowrap" }}>{nomComplet(s.prenom, s.nom)}</td>
                  {[s.n1, s.n, s.pris, s.aVenir].map((v, k) => <td key={k} style={{ ...TD, textAlign: "right" }}>{formatJours(v)}</td>)}
                  <td style={{ ...TD, textAlign: "right", fontFamily: OSWALD, fontWeight: 700, fontSize: 16, color: couleurSolde(s.solde) }}>{formatJours(s.solde)}</td>
                  <td style={{ ...TD, textAlign: "right", color: couleurSolde(s.apres) }}>{formatJours(s.apres)}</td>
                  <td style={TD}>{etat(s)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div style={{ display: "grid", gap: 8 }}>
          {soldes.map((s) => (
            <button key={s.employe_id} type="button" onClick={() => setOuvert(s)} style={{ ...CADRE, display: "grid", gap: 6, padding: "12px 14px", textAlign: "left", cursor: "pointer", fontFamily: "inherit", color: "#1a1a1a" }}>
              <span style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10 }}>
                <span style={{ fontWeight: 700, fontSize: 14, minWidth: 0 }}>{nomComplet(s.prenom, s.nom)}</span>
                <span style={{ fontFamily: OSWALD, fontWeight: 700, fontSize: 18, color: couleurSolde(s.solde), whiteSpace: "nowrap" }}>{formatJours(s.solde)}</span>
              </span>
              <span style={{ fontSize: 12.5, color: MUTED }}>N-1 {formatJours(s.n1)} · en cours {formatJours(s.n)} · pris {formatJours(s.pris)} · à venir {formatJours(s.aVenir)}</span>
              <span>{etat(s)}</span>
            </button>
          ))}
        </div>
      )}
      {soldes.length === 0 && <span style={{ fontSize: 13, color: MUTED }}>Aucun employé actif dans cet établissement.</span>}
      {ouvert && <VoletSolde ligne={ouvert} onFermer={() => setOuvert(null)} onEnregistre={async () => { setOuvert(null); await charger(); }} />}
    </div>
  );
}

function VoletSolde({ ligne, onFermer, onEnregistre }: { ligne: LigneSolde; onFermer: () => void; onEnregistre: () => void }) {
  const [date, setDate] = useState(ligne.reprise?.date ?? "");
  const [n1, setN1] = useState(ligne.reprise ? String(ligne.reprise.n1) : "");
  const [n, setN] = useState(ligne.reprise ? String(ligne.reprise.n) : "");
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const nombre = (v: string) => Number(v.replace(",", "."));
  const valide = /^\d{4}-\d{2}-\d{2}$/.test(date) && n1.trim() !== "" && n.trim() !== "" && Number.isFinite(nombre(n1)) && Number.isFinite(nombre(n));
  const envoyer = async (reprise: Reprise | null) => {
    setOccupe(true); setErreur(null);
    const r = await fetchApi("/api/conges/soldes", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ employe_id: ligne.employe_id, reprise }) }).catch(() => null);
    setOccupe(false);
    if (!r?.ok) { setErreur(((await r?.json().catch(() => null)) as { error?: string } | null)?.error ?? "L'enregistrement a échoué."); return; }
    onEnregistre();
  };
  const champ = { ...CHAMP, width: "100%", minWidth: 0, boxSizing: "border-box" } as const;
  const libelle = { display: "grid", gap: 4, fontSize: 12, color: MUTED, fontWeight: 600 } as const;
  const rang = (t: string, v: string, fort = false) => <div style={{ display: "flex", justifyContent: "space-between", gap: 10, fontSize: 14, fontWeight: fort ? 700 : 400 }}><span style={{ color: fort ? "#1a1a1a" : MUTED }}>{t}</span><span>{v}</span></div>;
  return (
    <VoletDroit titre={nomComplet(ligne.prenom, ligne.nom)} sousTitre={`Congés payés · période du ${fr(ligne.periodeDebut)} au ${fr(ligne.periodeFin)}`} onFermer={onFermer} largeur={440}
      pied={<>
        {ligne.reprise && <button type="button" disabled={occupe} onClick={() => void envoyer(null)} style={{ border: "none", background: "none", color: MAUVAIS, fontWeight: 700, fontSize: 13, cursor: "pointer", fontFamily: "inherit", marginRight: "auto" }}>Retirer le calage</button>}
        <button type="button" style={BTN} onClick={onFermer}>Annuler</button>
        <button type="button" disabled={!valide || occupe} onClick={() => void envoyer({ date, n1: nombre(n1), n: nombre(n) })} style={{ ...BTN, background: ACCENT, borderColor: ACCENT, color: "#fff", fontWeight: 700, opacity: valide && !occupe ? 1 : 0.5 }}>Enregistrer</button>
      </>}>
      <div style={{ display: "grid", gap: 16 }}>
        <div style={{ display: "grid", gap: 6, border: `1px solid ${BORD}`, borderRadius: 14, padding: "12px 14px" }}>
          {rang("Reliquat N-1", formatJours(ligne.n1))}
          {rang("Acquis en cours, moins ce qui est pris dessus", formatJours(ligne.n))}
          {rang("Solde aujourd'hui", formatJours(ligne.solde), true)}
          {rang("Pris depuis le 1er juin", formatJours(ligne.pris))}
          {rang("Congés posés à venir", formatJours(ligne.aVenir))}
          {rang("Solde après les congés posés", formatJours(ligne.apres), true)}
        </div>
        <span style={{ fontSize: 12.5, color: MUTED }}>{ligne.estime ? `Estimation : l'appli part ${ligne.entree ? `de l'entrée (${fr(ligne.entree)}) ou ` : ""}du début de la période précédente, et ne connaît que les congés enregistrés ici.` : `Calcul parti du bulletin du ${fr(ligne.reprise!.date)}, puis 2,5 jours par mois et les congés pris depuis.`}</span>
        <div role="group" aria-label="Caler sur un bulletin de paie" style={{ display: "grid", gap: 10, borderTop: `1px solid ${BORD}`, paddingTop: 14 }}>
          <span style={INTERTITRE}>Caler sur un bulletin de paie</span>
          <span style={{ fontSize: 12.5, color: MUTED }}>Recopie les soldes de congés du bas du bulletin, et la date de fin du mois du bulletin.</span>
          <label style={libelle}>Date du bulletin<input aria-label="Date du bulletin" type="date" value={date} onChange={(e) => setDate(e.target.value)} style={champ} /></label>
          <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: 10 }}>
            <label style={libelle}>Solde N-1 (jours)<input aria-label="Solde N-1" inputMode="decimal" value={n1} onChange={(e) => setN1(e.target.value)} style={champ} /></label>
            <label style={libelle}>Solde N (jours)<input aria-label="Solde N" inputMode="decimal" value={n} onChange={(e) => setN(e.target.value)} style={champ} /></label>
          </div>
          {erreur && <span role="alert" style={{ fontSize: 13, fontWeight: 700, color: MAUVAIS }}>{erreur}</span>}
        </div>
      </div>
    </VoletDroit>
  );
}
