"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import { useBureau } from "@/hooks/useBureau";
import { useEtablissement } from "@/lib/EtablissementContext";
import { ATTENTION, BON, BTN, CADRE, INTERTITRE, MAUVAIS, MUTED, SOMBRE, filtre, h1 } from "@/components/ui/charte";
import { nomComplet } from "@/lib/planning/affichage";
import { DOMAINES, heureJournal, parJour, phraseJournal, type Domaine, type LigneJournal } from "@/lib/planning/journal";

/**
 * Journal d'activité (18/12/2026) : qui a validé, corrigé, supprimé ou publié quoi, du plus récent au plus ancien.
 * Lecture seule ; les lignes sont écrites par la base elle-même.
 */
const PAGE = 60;
const COULEUR: Record<Domaine, string> = { planning: SOMBRE, publication: BON, absence: ATTENTION, contrat: "#2563EB" };
const TON = (l: LigneJournal) => (l.action.includes("supprime") || l.action === "service_devalide" || l.action === "absence_refusee" ? MAUVAIS : COULEUR[l.domaine] ?? MUTED);

export function JournalActivite() {
  const bureau = useBureau();
  const { current: etab } = useEtablissement();
  const etabId = etab?.id ?? null;
  const [domaine, setDomaine] = useState<Domaine | "tout">("tout");
  const [lignes, setLignes] = useState<LigneJournal[] | null>(null);
  const [noms, setNoms] = useState<Map<string, string>>(new Map());
  const [reste, setReste] = useState(false);
  const [erreur, setErreur] = useState(false);

  const lire = useCallback(async (depuis: number) => {
    if (!etabId) return null;
    let q = supabase.from("journal_activite").select("id, created_at, acteur_nom, domaine, action, employe_id, detail").eq("etablissement_id", etabId).order("created_at", { ascending: false }).range(depuis, depuis + PAGE);
    if (domaine !== "tout") q = q.eq("domaine", domaine);
    const { data, error } = await q;
    if (error) { setErreur(true); return null; }
    const page = (data ?? []) as LigneJournal[];
    const ids = [...new Set(page.map((l) => l.employe_id).filter((x): x is string => !!x))];
    if (ids.length) {
      const { data: emps } = await supabase.from("employes").select("id, prenom, nom").in("id", ids);
      setNoms((n) => { const m = new Map(n); for (const e of (emps ?? []) as { id: string; prenom: string; nom: string | null }[]) m.set(e.id, nomComplet(e.prenom, e.nom)); return m; });
    }
    setErreur(false); setReste(page.length > PAGE);
    return page.slice(0, PAGE);
  }, [etabId, domaine]);
  useEffect(() => { (async () => { const p = await lire(0); if (p) setLignes(p); })(); }, [lire]);
  const suite = async () => { const p = await lire(lignes?.length ?? 0); if (p) setLignes((l) => [...(l ?? []), ...p]); };

  if (!etabId) return <div style={{ padding: 40, textAlign: "center", color: MUTED }}>Choisis un établissement pour lire son journal.</div>;

  return (
    <div style={{ maxWidth: 900, margin: "0 auto", padding: bureau ? "18px 28px 60px" : "12px 14px 60px" }}>
      <h1 style={h1(bureau)}>Journal d&apos;activité</h1>
      <div style={{ color: MUTED, fontSize: 13, marginTop: 4 }}>Qui a validé, corrigé, supprimé ou publié quoi. Les recopies automatiques depuis Combo n&apos;y figurent pas.</div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 16 }}>
        {DOMAINES.map((d) => <button key={d.cle} type="button" aria-pressed={domaine === d.cle} onClick={() => { setLignes(null); setDomaine(d.cle); }} style={filtre(domaine === d.cle)}>{d.libelle}</button>)}
      </div>

      {erreur && <div role="alert" style={{ ...CADRE, marginTop: 12, padding: "10px 14px", color: MAUVAIS, fontSize: 13 }}>Le journal n&apos;a pas pu être lu.</div>}
      {lignes === null && !erreur && <div style={{ padding: 40, textAlign: "center", color: MUTED }}>Chargement…</div>}
      {lignes !== null && lignes.length === 0 && <div style={{ ...CADRE, marginTop: 14, padding: 28, textAlign: "center", color: MUTED }}>Rien à signaler pour l&apos;instant. Le journal se remplit à partir d&apos;aujourd&apos;hui, à chaque validation, correction, absence ou publication.</div>}

      {parJour(lignes ?? []).map((g) => (
        <div key={g.jour} style={{ marginTop: 18 }}>
          <div style={{ ...INTERTITRE, textTransform: "uppercase" }}>{g.jour}</div>
          <div style={{ ...CADRE, marginTop: 6, overflow: "hidden" }}>
            {g.lignes.map((l, i) => {
              const p = phraseJournal(l, l.employe_id ? noms.get(l.employe_id) ?? null : null);
              return (
                <div key={l.id} style={{ display: "flex", gap: 12, padding: "10px 14px 10px 18px", borderTop: i ? "1px solid #eee7da" : undefined, position: "relative" }}>
                  <span aria-hidden style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: 6, background: TON(l) }} />
                  <span style={{ color: MUTED, fontSize: 12.5, width: 42, flexShrink: 0, paddingTop: 1 }}>{heureJournal(l.created_at)}</span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: 14 }}>{p.titre}</div>
                    {p.precision && <div style={{ color: MUTED, fontSize: 12.5, marginTop: 2, overflowWrap: "anywhere" }}>{p.precision}</div>}
                    <div style={{ color: MUTED, fontSize: 12, marginTop: 2 }}>par {l.acteur_nom ?? "un compte sans nom"}</div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ))}
      {reste && <div style={{ textAlign: "center", marginTop: 16 }}><button type="button" onClick={suite} style={BTN}>Voir plus ancien</button></div>}
    </div>
  );
}
