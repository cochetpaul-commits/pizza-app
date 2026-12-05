"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import type { DateRange } from "@/components/ui/DateRangePicker";
import { fetchApi } from "@/lib/fetchApi";
import { Cadre, Note, TH, TD, TDN } from "@/components/analyse/Blocs";
import { GraphBarres } from "@/components/analyse/GraphBarres";
import { FAIBLE, MUTED, ROUGE, VERT, euros, libelleMois, libelleMoisLong, pct } from "@/components/analyse/gabarit";
import { couleurPoste } from "@/components/analyse/Depenses";
import { CHAMP, filtre, liseret } from "@/components/ui/charte";
import type { Depenses } from "@/lib/analyse/depenses";
import { categoriesParMois, classementDuMois } from "@/lib/analyse/categoriesParMois";

/**
 * Résultat › Dépenses par catégorie Pennylane (06/12/2026, demande de Paul) : deux lectures des mêmes dépenses.
 *  - « Un mois » : toutes les catégories du mois choisi, en barres de la plus grosse à la plus petite, face au mois
 *    d'avant ;
 *  - « Une catégorie » : la catégorie choisie sur tous les mois de la période, en graphique et en tableau, avec sa
 *    part du CA HT.
 * Hors taxes, à la date de la facture (comme la page « Toutes les dépenses »). Les salaires passent le mois de leur
 * paiement, donc un mois après le mois travaillé.
 */
export function DepensesCategories({ etabId, range, caParMois, bureau }: { etabId: string; range: DateRange; caParMois: Record<string, number>; bureau: boolean }) {
  const cle = `${etabId}|${range.from}|${range.to}`;
  const [etat, setEtat] = useState<{ cle: string; donnees: Depenses | null; erreur: string | null }>({ cle: "", donnees: null, erreur: null });
  const [vue, setVue] = useState<"mois" | "categorie">("mois");
  const [moisChoisi, setMoisChoisi] = useState<string | null>(null);
  const [categorieChoisie, setCategorieChoisie] = useState<string | null>(null);

  useEffect(() => {
    if (!etabId) return;
    let annule = false;
    fetchApi(`/api/analyse/depenses?etablissement_id=${etabId}&from=${range.from}&to=${range.to}`)
      .then(async (r) => { const j = await r.json(); if (!annule) setEtat(r.ok ? { cle, donnees: j, erreur: null } : { cle, donnees: null, erreur: j?.error ?? "Chargement impossible" }); })
      .catch((e) => { if (!annule) setEtat({ cle, donnees: null, erreur: e instanceof Error ? e.message : "Chargement impossible" }); });
    return () => { annule = true; };
  }, [cle, etabId, range.from, range.to]);

  const d = etat.donnees;
  const cats = useMemo(() => (d ? categoriesParMois(d) : []), [d]);
  const mois = useMemo(() => d?.mois ?? [], [d]);
  // Par défaut : le dernier mois terminé de la période (le mois en cours est partiel), et la plus grosse catégorie
  const moisCourant = new Date().toISOString().slice(0, 7);
  const moisParDefaut = [...mois].reverse().find((m) => m < moisCourant) ?? mois[mois.length - 1] ?? null;
  const m = moisChoisi && mois.includes(moisChoisi) ? moisChoisi : moisParDefaut;
  const mAvant = m ? mois[mois.indexOf(m) - 1] ?? null : null;
  const cat = cats.find((c) => c.categorie === categorieChoisie) ?? cats[0] ?? null;

  const classement = useMemo(() => (m ? classementDuMois(cats, m, mAvant) : []), [cats, m, mAvant]);
  const totalMois = classement.reduce((t, x) => t + x.montant, 0);
  const maxMois = Math.max(1, ...classement.map((x) => Math.max(x.montant, x.avant ?? 0)));
  const ecartTexte = (e: number | null) => (e == null || Math.abs(e) < 0.5 ? <span style={{ color: FAIBLE }}>—</span> : <b style={{ color: e > 0 ? ROUGE : VERT }}>{e > 0 ? "+" : "−"}{euros(Math.abs(e))}</b>);
  const SELECT = { ...CHAMP, height: 34, fontSize: 13, maxWidth: "100%" } as const;

  const choix = (
    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
      <button type="button" onClick={() => setVue("mois")} style={{ ...filtre(vue === "mois"), height: 32, padding: "0 12px", fontSize: 12.5 }}>Un mois</button>
      <button type="button" onClick={() => setVue("categorie")} style={{ ...filtre(vue === "categorie"), height: 32, padding: "0 12px", fontSize: 12.5 }}>Une catégorie</button>
    </div>
  );

  return (
    <Cadre titre="Dépenses par catégorie Pennylane" sous="Les catégories telles qu'elles sont rangées dans Pennylane : compare un mois au précédent, ou suis une catégorie sur toute la période." droite={choix} sansMarge>
      {etat.erreur && <div style={{ margin: "10px 16px", padding: "10px 14px", borderRadius: 10, background: "rgba(180,68,58,0.08)", color: ROUGE, fontSize: 13 }}>{etat.erreur}</div>}
      {!d && !etat.erreur && <div style={{ padding: 24, textAlign: "center", color: MUTED, fontSize: 13 }}>Chargement des dépenses…</div>}
      {d && cats.length === 0 && <div style={{ padding: 24, textAlign: "center", color: MUTED, fontSize: 13 }}>Aucune dépense Pennylane sur cette période. Lance « Relire Pennylane » en haut de la page.</div>}

      {d && cats.length > 0 && vue === "mois" && m && (
        <>
          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", padding: "12px 16px 4px" }}>
            <select value={m} onChange={(e) => setMoisChoisi(e.target.value)} aria-label="Mois" style={SELECT}>
              {[...mois].reverse().map((x) => <option key={x} value={x}>{libelleMoisLong(x)}{x >= moisCourant ? " (en cours)" : ""}</option>)}
            </select>
            <span style={{ fontSize: 13, color: MUTED }}><b style={{ color: "#1a1a1a" }}>{euros(totalMois)}</b> HT sur {classement.filter((x) => x.montant > 0).length} catégories{caParMois[m] > 0 ? ` · ${pct((totalMois / caParMois[m]) * 100)} du CA HT` : ""}{mAvant ? ` · comparé à ${libelleMois(mAvant)}` : ""}</span>
          </div>
          <div style={{ overflowX: "auto" }}>
            <table style={{ borderCollapse: "collapse", width: "100%" }}>
              <thead><tr>
                <th style={{ ...TH, width: 6, padding: 0 }} /><th style={TH}>Catégorie</th>{bureau && <th style={{ ...TH, width: "34%" }}>{libelleMois(m)}{mAvant ? ` · trait fin : ${libelleMois(mAvant)}` : ""}</th>}
                <th style={{ ...TH, textAlign: "right" }}>Montant HT</th>{bureau && <th style={{ ...TH, textAlign: "right" }}>Part</th>}{mAvant && <th style={{ ...TH, textAlign: "right" }}>{bureau ? `Écart avec ${libelleMois(mAvant)}` : "Écart"}</th>}
              </tr></thead>
              <tbody>
                {classement.map((x) => {
                  const c = couleurPoste(x.poste);
                  return (
                    <tr key={x.categorie} onClick={() => { setCategorieChoisie(x.categorie); setVue("categorie"); }} style={{ cursor: "pointer" }} title="Voir cette catégorie sur toute la période">
                      <td style={liseret(c)} />
                      <td style={TD}><div style={{ fontWeight: 600 }}>{x.categorie}</div><div style={{ fontSize: 11.5, color: MUTED }}>{x.libellePoste}</div>
                        {!bureau && <div style={{ height: 6, borderRadius: 3, background: "#f0ebe2", marginTop: 5 }}><div style={{ height: 6, borderRadius: 3, background: c, width: `${Math.max(0, (x.montant / maxMois) * 100)}%` }} /></div>}
                      </td>
                      {bureau && (
                        <td style={TD}>
                          <div style={{ height: 12, borderRadius: 4, background: "#f0ebe2" }}><div style={{ height: 12, borderRadius: 4, background: c, width: `${Math.max(0, (x.montant / maxMois) * 100)}%` }} /></div>
                          {x.avant != null && <div style={{ height: 3, borderRadius: 2, background: "#b8b0a3", width: `${Math.max(0, (x.avant / maxMois) * 100)}%`, marginTop: 3 }} />}
                        </td>
                      )}
                      <td style={{ ...TDN, fontWeight: 700 }}>{euros(x.montant)}</td>
                      {bureau && <td style={{ ...TDN, color: MUTED }}>{totalMois > 0 ? pct((x.montant / totalMois) * 100) : "—"}</td>}
                      {mAvant && <td style={TDN}>{ecartTexte(x.ecart)}</td>}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </>
      )}

      {d && cat && vue === "categorie" && (
        <>
          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", padding: "12px 16px 4px" }}>
            <select value={cat.categorie} onChange={(e) => setCategorieChoisie(e.target.value)} aria-label="Catégorie" style={SELECT}>
              {cats.map((c) => <option key={c.categorie} value={c.categorie}>{c.categorie} · {euros(c.total)}</option>)}
            </select>
            <span style={{ fontSize: 13, color: MUTED }}>{cat.libellePoste} · <b style={{ color: "#1a1a1a" }}>{euros(cat.total)}</b> HT sur {mois.length} mois, soit {euros(mois.length ? cat.total / mois.length : 0)} par mois en moyenne</span>
          </div>
          <div style={{ padding: "0 16px" }}>
            <GraphBarres format={(v) => euros(v)} etiquettes={mois.map((x) => libelleMois(x))} libelleAxe={`${cat.categorie} par mois`}
              series={[{ libelle: cat.categorie, couleur: couleurPoste(cat.poste), valeurs: mois.map((x) => Math.max(0, cat.parMois[x] ?? 0)) }]} />
          </div>
          <div style={{ overflowX: "auto", marginTop: 6 }}>
            <table style={{ borderCollapse: "collapse", width: "100%" }}>
              <thead><tr><th style={TH}>Mois</th><th style={{ ...TH, textAlign: "right" }}>Montant HT</th><th style={{ ...TH, textAlign: "right" }}>Part du CA HT</th><th style={{ ...TH, textAlign: "right" }}>{bureau ? "Écart avec le mois d'avant" : "Écart"}</th></tr></thead>
              <tbody>
                {[...mois].reverse().map((x) => {
                  const v = cat.parMois[x] ?? 0, i = mois.indexOf(x), avant = i > 0 ? cat.parMois[mois[i - 1]] ?? 0 : null;
                  return (
                    <tr key={x}>
                      <td style={{ ...TD, fontWeight: 700 }}>{libelleMoisLong(x)}{x >= moisCourant && <span style={{ color: FAIBLE, fontWeight: 500 }}> · en cours</span>}</td>
                      <td style={{ ...TDN, fontWeight: 600 }}>{v ? euros(v) : <span style={{ color: FAIBLE }}>—</span>}</td>
                      <td style={{ ...TDN, color: MUTED }}>{v && caParMois[x] > 0 ? pct((v / caParMois[x]) * 100, 1) : "—"}</td>
                      <td style={TDN}>{ecartTexte(avant != null ? v - avant : null)}</td>
                    </tr>
                  );
                })}
                <tr><td style={{ ...TD, fontWeight: 700, background: "#faf7f1" }}>Total</td><td style={{ ...TDN, fontWeight: 700, background: "#faf7f1" }}>{euros(cat.total)}</td><td style={{ ...TDN, background: "#faf7f1", color: MUTED }}>{(() => { const ca = mois.reduce((t, x) => t + (caParMois[x] ?? 0), 0); return ca > 0 ? pct((cat.total / ca) * 100, 1) : "—"; })()}</td><td style={{ ...TDN, background: "#faf7f1" }} /></tr>
              </tbody>
            </table>
          </div>
        </>
      )}

      {d && cats.length > 0 && (
        <div style={{ padding: "10px 16px 14px" }}>
          <Note>Hors taxes, à la date de la facture ou du prélèvement. Les salaires et charges sociales passent le mois où ils sont payés, donc un mois après le mois travaillé. Dans la vue « Un mois », touche une catégorie pour la suivre sur toute la période. Le détail facture par facture est dans <Link href="/analyse/depenses" style={{ color: "#D4775A", fontWeight: 600 }}>Toutes les dépenses</Link>.</Note>
        </div>
      )}
    </Cadre>
  );
}
