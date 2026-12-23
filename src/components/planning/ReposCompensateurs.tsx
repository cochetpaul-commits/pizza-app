"use client";

import { useCallback, useEffect, useState } from "react";
import { fetchApi } from "@/lib/fetchApi";
import { useBureau } from "@/hooks/useBureau";
import { VoletDroit } from "@/components/produits/BaseProduits";
import { ACCENT, ATTENTION, BON, BORD, BTN, CADRE, CHAMP, INTERTITRE, MAUVAIS, MUTED, TD, TH, liseret, pastille } from "@/components/ui/charte";
import { valeurSilae, type VariablesPaie } from "@/lib/planning/exportPaie";
import { AUCUN_REPOS, CLES_HS, LIBELLE_HS, creditRepos, type CleHs, type LigneHistorique } from "@/lib/planning/reposCompensateur";

/**
 * Onglet « Repos compensateurs » de la paie (24/12/2026) : pour chaque personne, la part des heures
 * supplémentaires de la période mise en repos au lieu d'être payée, le repos acquis en échange et le solde.
 * Le compteur d'une personne (solde de départ, corrections, historique) s'ouvre dans un volet.
 */
const h = (n: number) => `${valeurSilae(n).replace(".", ",")} h`;
const hOuTiret = (n: number) => (Math.abs(n) > 0.004 ? h(n) : "—");
const fr = (j: string) => `${j.slice(8, 10)}/${j.slice(5, 7)}/${j.slice(0, 4)}`;
const nombre = (t: string) => Number(t.replace(",", "."));

export function ReposCompensateurs({ variables, du, au, rapide, onChange }: { variables: VariablesPaie[]; du: string; au: string; rapide: boolean; onChange: () => Promise<void> | void }) {
  const bureau = useBureau();
  const cles: CleHs[] = rapide ? ["hs25", "hs50"] : ["hs10", "hs20", "hs50"];
  const [saisie, setSaisie] = useState<Record<string, Partial<Record<CleHs, string>>>>({});
  const [occupe, setOccupe] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; texte: string } | null>(null);
  const [ouvert, setOuvert] = useState<VariablesPaie | null>(null);

  const repos = (x: VariablesPaie) => x.enRepos ?? AUCUN_REPOS;
  // Heures supplémentaires de la période, avant répartition : ce qui est à payer plus ce qui est déjà en repos
  const total = (x: VariablesPaie, k: CleHs) => Math.round((x[k] + repos(x)[k]) * 100) / 100;
  const lignes = variables.filter((x) => CLES_HS.some((k) => total(x, k) > 0.004) || x.soldeRepos != null);
  const champ = (x: VariablesPaie, k: CleHs) => saisie[x.employe_id]?.[k] ?? (repos(x)[k] > 0 ? String(repos(x)[k]).replace(".", ",") : "");
  const valeur = (x: VariablesPaie, k: CleHs) => { const n = nombre(champ(x, k) || "0"); return Number.isFinite(n) && n > 0 ? Math.min(n, total(x, k)) : 0; };
  const acquis = (x: VariablesPaie) => creditRepos(Object.fromEntries(cles.map((k) => [k, valeur(x, k)])));
  const modifiees = lignes.filter((x) => saisie[x.employe_id] && cles.some((k) => Math.abs(valeur(x, k) - repos(x)[k]) > 0.004));
  const trop = (x: VariablesPaie, k: CleHs) => { const n = nombre(champ(x, k) || "0"); return !Number.isFinite(n) || n < 0 || n > total(x, k) + 0.004; };

  const enregistrer = async () => {
    if (!modifiees.length || occupe) return;
    setOccupe(true); setMessage(null);
    const r = await fetchApi("/api/rh/export-paie", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ du, au, lignes: modifiees.map((x) => ({ employe_id: x.employe_id, repos: Object.fromEntries(cles.map((k) => [k, valeur(x, k)])) })) }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setMessage({ ok: false, texte: j.error ?? "La répartition n'a pas pu être enregistrée." }); setOccupe(false); return; }
    await onChange();
    setSaisie({}); setOccupe(false);
    setMessage({ ok: true, texte: "Répartition enregistrée. Les heures mises en repos ne sont plus dans les heures à payer." });
  };

  const saisir = (x: VariablesPaie, k: CleHs) => (
    <input inputMode="decimal" aria-label={`${LIBELLE_HS[k]} mises en repos pour ${x.nom}`} value={champ(x, k)} placeholder="0" disabled={total(x, k) <= 0.004 || occupe}
      onChange={(e) => setSaisie((s) => ({ ...s, [x.employe_id]: { ...s[x.employe_id], [k]: e.target.value } }))}
      style={{ ...CHAMP, width: 70, height: 32, textAlign: "right", borderColor: trop(x, k) ? MAUVAIS : BORD, opacity: total(x, k) <= 0.004 ? 0.45 : 1 }} />
  );
  const solde = (x: VariablesPaie) => (x.soldeRepos == null ? <span style={{ color: MUTED }}>pas ouvert</span> : <span style={{ fontWeight: 700, color: x.soldeRepos < 0 ? MAUVAIS : undefined }}>{h(x.soldeRepos)}</span>);
  const boutonCompteur = (x: VariablesPaie) => <button type="button" onClick={() => setOuvert(x)} style={{ ...BTN, padding: "5px 12px", fontSize: 12.5 }}>Compteur</button>;

  return (
    <>
      {lignes.length === 0 ? (
        <div style={{ ...CADRE, marginTop: 14, padding: "22px 18px", color: MUTED, fontSize: 13.5, textAlign: "center" }}>Aucune heure supplémentaire sur cette période, et aucun compteur de repos ouvert.</div>
      ) : bureau ? (
        <div style={{ ...CADRE, marginTop: 14, overflowX: "auto" }}>
          <table style={{ width: "100%", minWidth: 720, borderCollapse: "collapse" }}>
            <thead><tr>
              <th style={{ ...TH, width: 6, padding: 0 }} />
              <th style={{ ...TH, textAlign: "left" }}>Personne</th>
              {cles.map((k) => <th key={k} style={{ ...TH, textAlign: "right" }}>{LIBELLE_HS[k]}<div style={{ fontWeight: 400, textTransform: "none", letterSpacing: 0 }}>dont en repos</div></th>)}
              <th style={{ ...TH, textAlign: "right" }}>À payer</th>
              <th style={{ ...TH, textAlign: "right" }}>Repos acquis</th>
              <th style={{ ...TH, textAlign: "right" }}>Solde au {fr(au)}</th>
              <th style={TH} />
            </tr></thead>
            <tbody>
              {lignes.map((x) => (
                <tr key={x.employe_id}>
                  <td style={liseret(acquis(x) > 0 ? BON : BORD)} />
                  <td style={{ ...TD, fontWeight: 700 }}>{x.nom}</td>
                  {cles.map((k) => <td key={k} style={{ ...TD, textAlign: "right", whiteSpace: "nowrap" }}><span style={{ color: MUTED, marginRight: 8 }}>{hOuTiret(total(x, k))}</span>{saisir(x, k)}</td>)}
                  <td style={{ ...TD, textAlign: "right" }}>{hOuTiret(cles.reduce((t, k) => t + total(x, k) - valeur(x, k), 0))}</td>
                  <td style={{ ...TD, textAlign: "right", fontWeight: 700 }}>{hOuTiret(acquis(x))}</td>
                  <td style={{ ...TD, textAlign: "right" }}>{solde(x)}</td>
                  <td style={{ ...TD, textAlign: "right" }}>{boutonCompteur(x)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <div style={{ display: "grid", gap: 10, marginTop: 14 }}>
          {lignes.map((x) => (
            <div key={x.employe_id} style={{ ...CADRE, padding: "12px 14px", boxShadow: `inset 6px 0 0 ${acquis(x) > 0 ? BON : BORD}` }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                <div style={{ fontWeight: 700 }}>{x.nom}</div>{boutonCompteur(x)}
              </div>
              {cles.filter((k) => total(x, k) > 0.004).map((k) => (
                <div key={k} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginTop: 8, fontSize: 13 }}>
                  <span>{LIBELLE_HS[k]} : {h(total(x, k))}<span style={{ color: MUTED }}> · en repos</span></span>{saisir(x, k)}
                </div>
              ))}
              <div style={{ display: "flex", justifyContent: "space-between", marginTop: 10, fontSize: 13, color: MUTED }}>
                <span>Repos acquis <strong style={{ color: "#1a1a1a" }}>{hOuTiret(acquis(x))}</strong></span><span>Solde {solde(x)}</span>
              </div>
            </div>
          ))}
        </div>
      )}
      {lignes.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10, marginTop: 12 }}>
          <button type="button" onClick={enregistrer} disabled={!modifiees.length || occupe || modifiees.some((x) => cles.some((k) => trop(x, k)))} style={{ ...BTN, background: ACCENT, borderColor: ACCENT, color: "#fff", opacity: !modifiees.length || occupe ? 0.5 : 1 }}>{occupe ? "Enregistrement…" : "Enregistrer la répartition"}</button>
          {message && <span style={pastille(message.ok ? BON : MAUVAIS)}>{message.texte}</span>}
        </div>
      )}
      <div style={{ color: MUTED, fontSize: 12.5, marginTop: 10, lineHeight: 1.5 }}>
        Une heure mise en repos donne l&apos;heure plus sa majoration (1 h à 25 % = 1 h 15 de repos) et sort des heures à payer, dans le fichier SILAE comme dans l&apos;export comptable. Le repos pris est celui des absences « Repos compensateur » validées. La répartition vaut pour la période exacte du {fr(du)} au {fr(au)}.
      </div>
      {ouvert && <CompteurRepos employeId={ouvert.employe_id} nom={ouvert.nom} onFermer={() => setOuvert(null)} onChange={onChange} />}
    </>
  );
}

/** Compteur d'une personne : solde du jour, solde de départ repris de Combo, corrections, historique. */
function CompteurRepos({ employeId, nom, onFermer, onChange }: { employeId: string; nom: string; onFermer: () => void; onChange: () => Promise<void> | void }) {
  const [donnees, setDonnees] = useState<{ solde: number | null; historique: LigneHistorique[] } | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [heures, setHeures] = useState("");
  const [date, setDate] = useState(() => new Date().toLocaleDateString("sv-SE"));
  const [note, setNote] = useState("");
  const [occupe, setOccupe] = useState(false);

  const charger = useCallback(async () => {
    const r = await fetchApi(`/api/planning/repos?employe_id=${employeId}`);
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setErreur(j.error ?? "Le compteur n'a pas pu être lu."); return; }
    setErreur(null); setDonnees(j);
  }, [employeId]);
  useEffect(() => { (async () => { await charger(); })(); }, [charger]);

  const aDepart = !!donnees?.historique.some((l) => l.libelle === "Solde de départ");
  const nature = aDepart ? "correction" : "initial";
  const n = nombre(heures);
  const valide = heures.trim() !== "" && Number.isFinite(n) && (nature === "correction" ? n !== 0 : n >= 0) && !!date;
  const ajouter = async () => {
    if (!valide || occupe) return;
    setOccupe(true);
    const r = await fetchApi("/api/planning/repos", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ employe_id: employeId, nature, heures: n, date_effet: date, note }) });
    const j = await r.json().catch(() => ({}));
    setOccupe(false);
    if (!r.ok) { setErreur(j.error ?? "La ligne n'a pas pu être enregistrée."); return; }
    setHeures(""); setNote(""); await charger(); await onChange();
  };
  const retirer = async (id: string) => {
    if (occupe) return;
    setOccupe(true);
    const r = await fetchApi(`/api/planning/repos?id=${id}`, { method: "DELETE" });
    const j = await r.json().catch(() => ({}));
    setOccupe(false);
    if (!r.ok) { setErreur(j.error ?? "La ligne n'a pas pu être retirée."); return; }
    await charger(); await onChange();
  };

  return (
    <VoletDroit titre="Repos compensateur" sousTitre={nom} onFermer={onFermer} largeur={480}>
      {erreur && <div style={{ ...pastille(MAUVAIS), display: "block", marginBottom: 12 }}>{erreur}</div>}
      {!donnees && !erreur && <div style={{ color: MUTED, textAlign: "center", padding: 20 }}>Chargement…</div>}
      {donnees && (
        <>
          <div style={{ ...CADRE, padding: "14px 16px" }}>
            <div style={INTERTITRE}>Solde aujourd&apos;hui</div>
            <div style={{ fontFamily: "var(--font-oswald), Oswald, sans-serif", fontWeight: 700, fontSize: 30, marginTop: 4, color: donnees.solde != null && donnees.solde < 0 ? MAUVAIS : "#1a1a1a" }}>{donnees.solde == null ? "—" : h(donnees.solde)}</div>
            {donnees.solde == null && <div style={{ color: MUTED, fontSize: 12.5, marginTop: 4 }}>Le compteur n&apos;est pas ouvert : saisissez le solde de départ repris de Combo.</div>}
          </div>

          <div style={{ ...INTERTITRE, marginTop: 18 }}>{aDepart ? "Corriger le solde" : "Solde de départ"}</div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 8, alignItems: "center" }}>
            <input inputMode="decimal" aria-label={aDepart ? "Heures à ajouter ou à retirer" : "Solde de départ en heures"} placeholder={aDepart ? "+ ou - heures" : "Heures"} value={heures} onChange={(e) => setHeures(e.target.value)} style={{ ...CHAMP, width: 120 }} />
            <input type="date" aria-label="Date" value={date} max={new Date().toLocaleDateString("sv-SE")} onChange={(e) => setDate(e.target.value)} style={{ ...CHAMP, width: 150 }} />
            <input aria-label="Note" placeholder="Note (facultative)" value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} style={{ ...CHAMP, flex: "1 1 160px" }} />
            <button type="button" onClick={ajouter} disabled={!valide || occupe} style={{ ...BTN, background: ACCENT, borderColor: ACCENT, color: "#fff", opacity: !valide || occupe ? 0.5 : 1 }}>Enregistrer</button>
          </div>
          <div style={{ color: MUTED, fontSize: 12.5, marginTop: 6, lineHeight: 1.5 }}>
            {aDepart ? "Une correction s'ajoute au solde : écrivez -2 pour retirer deux heures." : "Le repos pris jusqu'à cette date est déjà dans le solde de Combo : seul le repos pris après comptera."}
          </div>

          <div style={{ ...INTERTITRE, marginTop: 18 }}>Historique</div>
          {donnees.historique.length === 0 ? <div style={{ color: MUTED, fontSize: 13, marginTop: 8 }}>Aucun mouvement.</div> : (
            <div style={{ ...CADRE, marginTop: 8 }}>
              {donnees.historique.map((l, i) => (
                <div key={`${l.id ?? "pris"}-${i}`} style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 14px", borderTop: i ? `1px solid ${BORD}` : "none", boxShadow: `inset 6px 0 0 ${l.heures < 0 ? ATTENTION : BON}` }}>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13.5 }}>{l.libelle}</div>
                    <div style={{ color: MUTED, fontSize: 12 }}>{fr(l.date)}{l.note ? ` · ${l.note}` : ""}</div>
                  </div>
                  <div style={{ fontWeight: 700, whiteSpace: "nowrap" }}>{l.heures > 0 ? "+" : ""}{h(l.heures)}</div>
                  {l.id && !l.libelle.startsWith("Heures mises en repos") && <button type="button" onClick={() => retirer(l.id!)} disabled={occupe} style={{ background: "none", border: "none", color: MAUVAIS, fontSize: 12.5, cursor: "pointer", padding: 0 }}>Retirer</button>}
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </VoletDroit>
  );
}
