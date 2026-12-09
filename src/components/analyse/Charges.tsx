"use client";

import { useCallback, useEffect, useState, type CSSProperties } from "react";
import Link from "next/link";
import { useEtabAuto } from "@/lib/useEtabAuto";
import { useEtablissement } from "@/lib/EtablissementContext";
import { useBureau } from "@/hooks/useBureau";
import { fetchApi } from "@/lib/fetchApi";
import { Chargement } from "@/components/analyse/Blocs";
import { EtatVide } from "@/components/ui/EtatVide";
import { VoletDroit } from "@/components/produits/BaseProduits";
import { ACCENT, ATTENTION, BON, BORD, BORD_LIGNE, BTN, CADRE, CHAMP, FAIBLE, INTERTITRE, MAUVAIS, MUTED, OSWALD, TD, TH, filtre, h1, liseret, pastille } from "@/components/ui/charte";
import type { PosteCharge, ReponseCharges } from "@/app/api/analyse/charges/route";
import type { EtatCharge } from "@/lib/analyse/charges";
import { TAUX_TVA, decomposer } from "@/lib/tva";

/**
 * Pilotage › Charges (08/12/2026) : toutes les charges Pennylane d'un mois, poste par poste, avec leur part du
 * chiffre d'affaires et un repère de la profession. Un clic ouvre le poste : ses lignes, ses douze derniers mois,
 * et pour les administrateurs le montant à retenir quand Pennylane est incomplet ce mois-là.
 */
const eur = (n: number) => `${n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
const eur0 = (n: number) => `${Math.round(n).toLocaleString("fr-FR")} €`;
const pct = (n: number | null) => (n == null ? "—" : `${n.toLocaleString("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`);
const libMois = (m: string, o: Intl.DateTimeFormatOptions = { month: "long", year: "numeric" }) => new Date(m + "-01T12:00:00").toLocaleDateString("fr-FR", o);
const moisPlus = (m: string, n: number) => { const x = new Date(m + "-01T12:00:00"); x.setMonth(x.getMonth() + n); return x.toISOString().slice(0, 7); };
const ETATS: Record<EtatCharge, { texte: string; couleur: string } | null> = {
  dans: { texte: "dans le repère", couleur: BON }, au_dessus: { texte: "au-dessus", couleur: MAUVAIS }, en_dessous: { texte: "en dessous", couleur: MUTED },
  incomplet: { texte: "mois incomplet", couleur: MUTED }, a_ranger: { texte: "à ranger", couleur: ATTENTION }, sans: null,
};
const N: CSSProperties = { ...TD, textAlign: "right", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" };

function Poste({ p, d, etabId, onFermer, onChange }: { p: PosteCharge; d: ReponseCharges; etabId: string; onFermer: () => void; onChange: () => void }) {
  const [montant, setMontant] = useState(p.correction ? String(p.montant) : "");
  const [note, setNote] = useState(p.correction?.note ?? "");
  // Saisie en HT ou en TTC : le montant retenu est toujours le HT, la TVA sert au calcul
  const [saisie, setSaisie] = useState<"ht" | "ttc">("ht");
  const [taux, setTaux] = useState<number>(p.correction?.taux_tva ?? 20);
  const [recurrent, setRecurrent] = useState(p.correction?.recurrent ?? false);
  const [etat, setEtat] = useState<string | null>(null);
  const envoyer = async (valeur: number | null) => {
    setEtat("Enregistrement…");
    const r = await fetchApi("/api/analyse/charges", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ etablissement_id: etabId, mois: d.mois, poste: p.poste, montant_ht: valeur, note, taux_tva: taux, recurrent }) });
    const j = await r.json().catch(() => null);
    if (!r.ok) { setEtat(j?.error ?? "Enregistrement impossible"); return; }
    setEtat(null); onChange();
  };
  const saisi = Number(montant.replace(/\s/g, "").replace(",", "."));
  const valide = !!montant.trim() && Number.isFinite(saisi) && saisi >= 0;
  const calcul = valide ? decomposer(saisi, saisie, taux) : null;
  const changerSaisie = (vers: "ht" | "ttc") => { if (vers === saisie) return; if (calcul) setMontant(String(vers === "ttc" ? calcul.ttc : calcul.ht)); setSaisie(vers); };
  const bascule = (actif: boolean): CSSProperties => ({ border: "none", borderRadius: 8, padding: "6px 12px", fontSize: 12.5, fontWeight: 700, cursor: "pointer", fontFamily: "inherit", background: actif ? "#fff" : "transparent", color: actif ? "#1a1a1a" : MUTED });
  const max = Math.max(1, ...p.historique.map((h) => h.montant));
  const parCategorie = new Map<string, { total: number; lignes: PosteCharge["lignes"] }>();
  for (const l of p.lignes) { const c = parCategorie.get(l.categorie) ?? { total: 0, lignes: [] }; c.total += l.montant_ht; c.lignes.push(l); parCategorie.set(l.categorie, c); }
  const categories = [...parCategorie.entries()].sort((a, b) => a[0].localeCompare(b[0], "fr"));
  return (
    <VoletDroit titre={p.libelle} sousTitre={`${libMois(d.mois)} · ${eur(p.montant)} · ${pct(p.part)} du CA HT`} onFermer={onFermer}>
      <div style={{ display: "grid", gap: 16 }}>
        {p.correction && <div style={{ ...CADRE, padding: "10px 14px", boxShadow: `inset 6px 0 0 ${ATTENTION}`, fontSize: 13 }}><b>Montant fixé à la main{p.correction.depuis ? `, tous les mois depuis ${libMois(p.correction.depuis)}` : p.correction.recurrent ? ", pour ce mois et les suivants" : ""}.</b> Pennylane donne {eur(p.correction.pennylane)} pour ce mois.{p.correction.note && <> Note : {p.correction.note}</>}</div>}

        <div>
          <div style={INTERTITRE}>Douze derniers mois</div>
          <div style={{ display: "flex", alignItems: "flex-end", gap: 4, height: 96, marginTop: 10 }}>
            {p.historique.map((h) => (
              <div key={h.mois} title={`${libMois(h.mois)} : ${eur(h.montant)}${h.part != null ? `, ${pct(h.part)} du CA` : ""}`} style={{ flex: 1, minWidth: 0, display: "flex", flexDirection: "column", justifyContent: "flex-end", height: "100%" }}>
                <div style={{ height: `${Math.max(2, (Math.max(0, h.montant) / max) * 100)}%`, background: h.mois === d.mois ? "#1a1a1a" : "#cfc7b8", borderRadius: "3px 3px 0 0" }} />
              </div>
            ))}
          </div>
          <div style={{ display: "flex", gap: 4, marginTop: 4 }}>{p.historique.map((h) => <div key={h.mois} style={{ flex: 1, minWidth: 0, textAlign: "center", fontSize: 10, color: h.mois === d.mois ? "#1a1a1a" : FAIBLE, fontWeight: h.mois === d.mois ? 700 : 400 }}>{libMois(h.mois, { month: "short" }).replace(".", "").slice(0, 4)}</div>)}</div>
          {p.repere && <div style={{ fontSize: 12.5, color: MUTED, marginTop: 8 }}>Repère de la profession : {p.repere} du CA HT. Indicatif, pour {d.profil}.</div>}
        </div>

        <div>
          <div style={INTERTITRE}>Lignes Pennylane {p.poste === "masse_salariale" ? `(paie de ${libMois(d.mois, { month: "long" })}, passée en ${libMois(moisPlus(d.mois, 1), { month: "long" })})` : "du mois"}</div>
          {categories.length === 0 ? <div style={{ fontSize: 13, color: MUTED, marginTop: 8 }}>{p.poste === "masse_salariale" && !d.paie_connue ? "La paie de ce mois n'est pas encore passée en banque." : "Aucune ligne dans Pennylane pour ce mois."}</div> : categories.map(([cat, c]) => (
            <div key={cat} style={{ marginTop: 10 }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 13, fontWeight: 700 }}><span>{cat || "Sans catégorie"}</span><span style={{ fontVariantNumeric: "tabular-nums" }}>{eur(c.total)}</span></div>
              {c.lignes.map((l, i) => (
                <div key={i} style={{ display: "flex", justifyContent: "space-between", gap: 10, fontSize: 12.5, padding: "5px 0", borderTop: `1px solid ${BORD_LIGNE}`, color: MUTED }}>
                  <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{l.date ? `${l.date.slice(8, 10)}/${l.date.slice(5, 7)} · ` : ""}{l.fournisseur ?? l.libelle ?? "—"}{l.fournisseur && l.libelle ? ` · ${l.libelle}` : ""}</span>
                  <span style={{ fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap", color: "#1a1a1a" }}>{eur(l.montant_ht)}</span>
                </div>
              ))}
            </div>
          ))}
        </div>

        {d.admin && p.poste !== "a_categoriser" && (
          <div style={{ ...CADRE, padding: "12px 14px", display: "grid", gap: 8 }}>
            <div style={INTERTITRE}>Montant à retenir pour {libMois(d.mois)}</div>
            <div style={{ fontSize: 12.5, color: MUTED }}>Quand Pennylane est incomplet ce mois-là (loyer pas encore passé, facture rangée ailleurs, versement par à-coups). Saisissez-le hors taxe ou TTC : c&apos;est le hors taxe qui est retenu, à la place de celui de Pennylane, dans Résultat, Objectifs et la vue d&apos;ensemble. Pennylane n&apos;est pas modifié.</div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              <input inputMode="decimal" placeholder={saisie === "ttc" ? "Montant TTC" : "Montant HT"} aria-label={saisie === "ttc" ? "Montant TTC" : "Montant HT"} value={montant} onChange={(e) => setMontant(e.target.value)} style={{ ...CHAMP, width: 130, minWidth: 0, textAlign: "right" }} />
              <span style={{ display: "inline-flex", background: "#ece4d4", borderRadius: 10, padding: 3, gap: 3 }}>
                <button type="button" onClick={() => changerSaisie("ht")} aria-pressed={saisie === "ht"} style={bascule(saisie === "ht")}>HT</button>
                <button type="button" onClick={() => changerSaisie("ttc")} aria-pressed={saisie === "ttc"} style={bascule(saisie === "ttc")}>TTC</button>
              </span>
              <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 12.5, color: MUTED }}>TVA
                <select value={taux} onChange={(e) => setTaux(Number(e.target.value))} aria-label="Taux de TVA" style={{ ...CHAMP, width: 86, minWidth: 0 }}>
                  {TAUX_TVA.map((t) => <option key={t} value={t}>{t === 0 ? "sans" : `${String(t).replace(".", ",")} %`}</option>)}
                </select>
              </label>
            </div>
            {calcul && (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8, background: "#faf7f1", borderRadius: 10, padding: "8px 12px" }}>
                {([["Hors taxe", calcul.ht, true], ["TVA", calcul.tva, false], ["TTC", calcul.ttc, false]] as [string, number, boolean][]).map(([lib, v, fort]) => (
                  <div key={lib}><div style={{ fontSize: 11, color: MUTED, textTransform: "uppercase", letterSpacing: ".06em" }}>{lib}</div><div style={{ fontSize: 14, fontWeight: fort ? 700 : 500, fontVariantNumeric: "tabular-nums", color: fort ? "#1a1a1a" : MUTED }}>{eur(v)}</div></div>
                ))}
              </div>
            )}
            <input placeholder="Pourquoi (facultatif)" aria-label="Note" value={note} onChange={(e) => setNote(e.target.value)} style={{ ...CHAMP, minWidth: 0 }} />
            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, cursor: "pointer" }}>
              <input type="checkbox" checked={recurrent} onChange={(e) => setRecurrent(e.target.checked)} />
              Le même montant tous les mois à partir de {libMois(d.mois)}
            </label>
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <button type="button" disabled={!calcul} onClick={() => calcul && void envoyer(calcul.ht)} style={{ ...BTN, background: ACCENT, borderColor: ACCENT, color: "#fff", fontWeight: 700, opacity: calcul ? 1 : 0.5 }}>{calcul ? `Retenir ${eur(calcul.ht)} HT` : "Retenir ce montant"}</button>
              {p.correction && <button type="button" onClick={() => void envoyer(null)} style={{ ...BTN, color: MAUVAIS }}>{p.correction.depuis ? `Revenir à Pennylane à partir de ${libMois(d.mois, { month: "long" })}` : "Revenir à Pennylane"}</button>}
              {etat && <span style={{ fontSize: 12.5, color: etat.startsWith("Enregistrement") ? MUTED : MAUVAIS }}>{etat}</span>}
            </div>
          </div>
        )}
      </div>
    </VoletDroit>
  );
}

export function Charges() {
  useEtabAuto();
  const bureau = useBureau();
  const { current: etab, etablissements, setCurrent, setGroupView } = useEtablissement();
  const etabId = etab?.id ?? "";
  const [mois, setMois] = useState<string | null>(null);
  const [d, setD] = useState<ReponseCharges | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [ouvert, setOuvert] = useState<string | null>(null);
  const [version, setVersion] = useState(0);
  useEffect(() => {
    if (!etabId) return;
    let annule = false;
    (async () => {
      try {
        const res = await fetchApi(`/api/analyse/charges?etablissement_id=${etabId}${mois ? `&mois=${mois}` : ""}`);
        const j = await res.json().catch(() => null);
        if (annule) return;
        if (!res.ok) { setErreur(j?.error ?? `Erreur ${res.status}`); setD(null); } else { setErreur(null); setD(j as ReponseCharges); }
      } catch (e) { if (!annule) setErreur(e instanceof Error ? e.message : "Chargement impossible"); }
    })();
    return () => { annule = true; };
  }, [etabId, mois, version]);
  const recharger = useCallback(() => setVersion((v) => v + 1), []);
  const courant = new Date().toISOString().slice(0, 7);
  const posteOuvert = d?.postes.find((p) => p.poste === ouvert) ?? null;

  return (
    <div style={{ maxWidth: 1100, margin: "0 auto", padding: bureau ? "18px 28px 60px" : "12px 14px 60px", display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 14, alignContent: "start" }}>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-end", justifyContent: "space-between", gap: 10 }}>
        <div>
          <h1 style={h1(bureau)}>Charges</h1>
          <div style={{ color: MUTED, fontSize: 13, marginTop: 4 }}>Ce que le mois a coûté, poste par poste, et ce que ça pèse dans le chiffre d&apos;affaires.</div>
        </div>
        {etablissements.length > 1 && <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>{etablissements.map((e) => <button key={e.id} type="button" onClick={() => { if (e.id !== etabId) { setD(null); setOuvert(null); setGroupView(false); setCurrent(e); } }} aria-pressed={e.id === etabId} style={filtre(e.id === etabId)}>{e.nom}</button>)}</div>}
      </div>
      {erreur && <EtatVide titre="Chargement impossible" texte={erreur} />}
      {!d && !erreur && <Chargement texte="Charges Pennylane…" />}
      {d && (<>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <button type="button" onClick={() => setMois(moisPlus(d.mois, -1))} style={{ ...BTN, padding: "4px 10px" }} aria-label="Mois précédent">←</button>
          <span style={{ fontFamily: OSWALD, fontWeight: 700, fontSize: 18, textTransform: "uppercase", letterSpacing: ".03em", minWidth: 150, textAlign: "center" }}>{libMois(d.mois)}</span>
          <button type="button" onClick={() => setMois(moisPlus(d.mois, 1))} disabled={d.mois >= courant} style={{ ...BTN, padding: "4px 10px", opacity: d.mois >= courant ? 0.4 : 1 }} aria-label="Mois suivant">→</button>
          {!d.clos && <span style={pastille(ATTENTION)}>mois en cours : factures incomplètes</span>}
          {d.clos && !d.paie_connue && <span style={pastille(ATTENTION)}>paie pas encore passée</span>}
          <span style={{ flex: 1 }} />
          <span style={{ fontSize: 13, color: MUTED }}>CA HT du mois : <b style={{ color: "#1a1a1a" }}>{eur0(d.ca_ht)}</b></span>
        </div>
        <section style={CADRE}>
          <style>{`.charge-ligne:hover td{background:#f7f3ec}`}</style>
          <div style={{ overflowX: "auto" }}>
            <table style={{ borderCollapse: "collapse", width: "100%" }}>
              <thead><tr>
                <th style={{ ...TH, padding: 0, width: 6 }} />
                <th style={TH}>Poste</th>
                <th style={{ ...TH, textAlign: "right" }}>Montant HT</th>
                <th style={{ ...TH, textAlign: "right" }}>% du CA</th>
                {bureau && <th style={TH}>Repère</th>}
                {bureau && <th style={TH}>État</th>}
              </tr></thead>
              <tbody>
                {d.postes.map((p) => {
                  const e = ETATS[p.etat];
                  return (
                    <tr key={p.poste} className="charge-ligne" onClick={() => setOuvert(p.poste)} style={{ cursor: "pointer" }}>
                      <td style={liseret(e && p.etat !== "incomplet" && p.etat !== "en_dessous" ? e.couleur : BORD)} />
                      <td style={{ ...TD, fontWeight: 600 }}>{p.libelle}{p.correction && <span style={{ ...pastille(ATTENTION), marginLeft: 8 }}>fixé à la main</span>}
                        {/* Téléphone : l'état passe sous le nom du poste, la colonne ne tient pas */}
                        {!bureau && e && <div style={{ marginTop: 4 }}><span style={pastille(e.couleur, e.couleur === MUTED ? "rgba(0,0,0,0.06)" : undefined)}>{e.texte}</span></div>}</td>
                      <td style={N}>{bureau ? eur(p.montant) : eur0(p.montant)}</td>
                      <td style={{ ...N, fontWeight: 600 }}>{pct(p.part)}</td>
                      {bureau && <td style={{ ...TD, color: MUTED, whiteSpace: "nowrap" }}>{p.repere}</td>}
                      {bureau && <td style={TD}>{e && <span style={pastille(e.couleur, e.couleur === MUTED ? "rgba(0,0,0,0.06)" : undefined)}>{e.texte}</span>}</td>}
                    </tr>
                  );
                })}
                <tr>
                  <td style={{ ...liseret("transparent"), borderBottom: 0 }} />
                  <td style={{ ...TD, fontWeight: 700, borderBottom: 0 }}>Total des charges du mois{!bureau && d.ca_ht > 0 && <div style={{ fontSize: 12.5, color: MUTED, fontWeight: 400, marginTop: 2 }}>reste {eur0(d.ca_ht - d.total)}</div>}</td>
                  <td style={{ ...N, fontWeight: 700, borderBottom: 0 }}>{bureau ? eur(d.total) : eur0(d.total)}</td>
                  <td style={{ ...N, fontWeight: 700, borderBottom: 0 }}>{d.ca_ht > 0 ? pct(Math.round((d.total / d.ca_ht) * 1000) / 10) : "—"}</td>
                  {bureau && <td style={{ ...TD, borderBottom: 0 }} />}
                  {bureau && <td style={{ ...TD, borderBottom: 0, fontSize: 12.5, color: MUTED }}>{d.ca_ht > 0 ? <>reste {eur0(d.ca_ht - d.total)}</> : null}</td>}
                </tr>
              </tbody>
            </table>
          </div>
        </section>
        <div style={{ fontSize: 12.5, color: MUTED, lineHeight: 1.5 }}>
          Montants : factures et écritures Pennylane du mois, hors taxes. L&apos;équipe est rattachée au mois travaillé (la paie passe en banque le mois suivant).
          Les repères sont ceux d&apos;{d.profil}, en part du chiffre d&apos;affaires : ils situent un poste, ils ne le jugent pas.
          {d.synchro && <> Dernière synchronisation Pennylane : {new Date(d.synchro).toLocaleDateString("fr-FR", { day: "numeric", month: "long" })}.</>}
          {" "}<Link href="/analyse/depenses" style={{ color: ACCENT, fontWeight: 700, textDecoration: "none" }}>Voir toutes les dépenses, fournisseur par fournisseur →</Link>
        </div>
      </>)}
      {posteOuvert && d && <Poste key={`${posteOuvert.poste}|${d.mois}|${posteOuvert.montant}`} p={posteOuvert} d={d} etabId={etabId} onFermer={() => setOuvert(null)} onChange={recharger} />}
    </div>
  );
}
