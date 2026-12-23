"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { VoletDroit } from "@/components/produits/BaseProduits";
import { ACCENT, ATTENTION, BON, BORD, BTN, FAIBLE, INTERTITRE, MAUVAIS, MUTED, filtre } from "@/components/ui/charte";
import { fetchApi } from "@/lib/fetchApi";
import { supabase } from "@/lib/supabaseClient";
import { ajouterJours, numeroSemaine } from "@/lib/planning/semaine";
import { lundisSuivants, resumerSemaines, type ShiftCourt } from "@/lib/planning/publicationSemaines";

const MOIS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
const jourMois = (j: string) => `${Number(j.slice(8, 10))} ${MOIS[Number(j.slice(5, 7)) - 1]}`;
const NB_SEMAINES = 6;
const pl = (n: number, mot: string) => `${n} ${mot}${n > 1 ? "s" : ""}`;

type Props = {
  etabId: string;
  /** Lundi de la semaine affichée dans le planning : première ligne de la liste */
  lundi: string;
  /** Équipes que le compte peut publier, en ordre alphabétique */
  equipes: string[];
  equipeParEmploye: ReadonlyMap<string, string>;
  /** Le compte gère toutes les équipes (administrateur, ou responsable sans limite) */
  toutGere: boolean;
  /** Alerte bloquante sur la semaine affichée : elle se publie alors depuis le bouton « Publier », qui la contrôle */
  blocageAffiche: string | null;
  onChange: () => void;
  onFermer: () => void;
};

/** Publier ou dépublier plusieurs semaines d'un coup, pour toutes les équipes ou seulement certaines. */
export default function PublicationSemaines({ etabId, lundi, equipes, equipeParEmploye, toutGere, blocageAffiche, onChange, onFermer }: Props) {
  const lundis = useMemo(() => lundisSuivants(lundi, NB_SEMAINES), [lundi]);
  const [shifts, setShifts] = useState<ShiftCourt[] | null>(null);
  const [choisies, setChoisies] = useState<Set<string>>(() => new Set(equipes));
  const [semaines, setSemaines] = useState<Set<string>>(() => new Set([lundi]));
  const [occupe, setOccupe] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; t: string } | null>(null);

  const charger = useCallback(async () => {
    const { data, error } = await supabase.from("shifts").select("id, employe_id, date, statut").eq("etablissement_id", etabId).gte("date", lundis[0]).lte("date", ajouterJours(lundis[lundis.length - 1], 6));
    if (error) { setMessage({ ok: false, t: "Impossible de lire les services de ces semaines." }); setShifts([]); return; }
    setShifts((data ?? []) as ShiftCourt[]);
  }, [etabId, lundis]);
  useEffect(() => { (async () => { await charger(); })(); }, [charger]);

  const toutes = choisies.size === equipes.length;
  const resume = useMemo(() => resumerSemaines(shifts ?? [], lundis, equipeParEmploye, choisies, toutGere && toutes), [shifts, lundis, equipeParEmploye, choisies, toutGere, toutes]);
  const retenues = resume.filter((r) => semaines.has(r.lundi));
  const nbAPublier = retenues.reduce((a, r) => a + r.aPublier.length, 0), nbPublies = retenues.reduce((a, r) => a + r.publies.length, 0);
  const basculer = <T,>(ens: Set<T>, v: T) => { const n = new Set(ens); if (n.has(v)) n.delete(v); else n.add(v); return n; };

  const publier = async () => {
    setOccupe(true); setMessage(null);
    let faits = 0; const soucis: string[] = [];
    for (const r of retenues) {
      if (r.aPublier.length === 0) continue;
      if (r.lundi === lundi && blocageAffiche) { soucis.push(`Semaine ${numeroSemaine(r.lundi)} non publiée : ${blocageAffiche} Publie-la depuis le bouton « Publier » du planning.`); continue; }
      try {
        const rep = await fetchApi("/api/planning/publier", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ etablissement_id: etabId, lundi: r.lundi, ids: r.aPublier }) });
        const j = await rep.json().catch(() => ({}));
        if (!rep.ok) soucis.push(`Semaine ${numeroSemaine(r.lundi)} : ${j.error ?? "échec"}`); else faits += Number(j.publies ?? 0);
      } catch { soucis.push(`Semaine ${numeroSemaine(r.lundi)} : échec`); }
    }
    await charger(); onChange(); setOccupe(false);
    setMessage({ ok: soucis.length === 0, t: `${pl(faits, "service")} publié${faits > 1 ? "s" : ""}.${soucis.length ? ` ${soucis.join(" ")}` : ""}` });
  };
  const depublier = async () => {
    const ids = retenues.flatMap((r) => r.publies);
    if (ids.length === 0) return;
    if (!window.confirm(`Dépublier ${pl(ids.length, "service")} ? Ils repassent en brouillon et ne sont plus visibles par l'équipe. Les services déjà validés ne bougent pas.`)) return;
    setOccupe(true); setMessage(null);
    let echec = false;
    for (let i = 0; i < ids.length; i += 200) {
      const { error } = await supabase.from("shifts").update({ statut: "brouillon" }).in("id", ids.slice(i, i + 200));
      if (error) { echec = true; break; }
    }
    await charger(); onChange(); setOccupe(false);
    setMessage(echec ? { ok: false, t: "La dépublication n'a pas pu se faire entièrement. Recharge et vérifie." } : { ok: true, t: `${pl(ids.length, "service")} repassé${ids.length > 1 ? "s" : ""} en brouillon.` });
  };

  return (
    <VoletDroit titre="Publier plusieurs semaines" sousTitre="Par équipe, pour les semaines cochées" onFermer={onFermer} largeur={480}
      pied={<div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", justifyContent: "space-between", width: "100%" }}>
        <button type="button" disabled={occupe || nbPublies === 0} onClick={() => void depublier()} style={{ ...BTN, border: "none", background: "none", color: MAUVAIS, opacity: occupe || nbPublies === 0 ? 0.45 : 1 }}>Dépublier ({nbPublies})</button>
        <span style={{ display: "flex", gap: 8 }}>
          <button type="button" style={BTN} onClick={onFermer}>Fermer</button>
          <button type="button" disabled={occupe || nbAPublier === 0} onClick={() => void publier()} style={{ ...BTN, background: ACCENT, borderColor: ACCENT, color: "#fff", fontWeight: 700, opacity: occupe || nbAPublier === 0 ? 0.5 : 1 }}>{occupe ? "En cours…" : `Publier (${nbAPublier})`}</button>
        </span>
      </div>}>
      <div style={{ display: "grid", gap: 18 }}>
        <div style={{ display: "grid", gap: 8 }}>
          <span style={INTERTITRE}>Équipes</span>
          {equipes.length === 0 ? <span style={{ fontSize: 13, color: MUTED }}>Aucune équipe à publier pour ton compte.</span> : (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              <button type="button" style={filtre(toutes)} aria-pressed={toutes} onClick={() => setChoisies(toutes ? new Set() : new Set(equipes))}>Toutes</button>
              {equipes.map((e) => <button key={e} type="button" style={filtre(!toutes && choisies.has(e))} aria-pressed={choisies.has(e)} onClick={() => setChoisies(toutes ? new Set([e]) : basculer(choisies, e))}>{e}</button>)}
            </div>
          )}
        </div>

        <div style={{ display: "grid", gap: 8 }}>
          <span style={INTERTITRE}>Semaines</span>
          {shifts === null ? <span style={{ fontSize: 13, color: MUTED, textAlign: "center", padding: 12 }}>Chargement…</span> : (
            <div style={{ border: `1px solid ${BORD}`, borderRadius: 14, overflow: "hidden" }}>
              {resume.map((r, i) => {
                const coche = semaines.has(r.lundi), vide = r.aPublier.length + r.publies.length + r.valides === 0;
                return (
                  <label key={r.lundi} style={{ display: "flex", alignItems: "center", gap: 10, padding: "10px 12px", borderTop: i ? `1px solid ${BORD}` : "none", cursor: "pointer", background: coche ? "#faf7f1" : "#fff" }}>
                    <input type="checkbox" checked={coche} onChange={() => setSemaines(basculer(semaines, r.lundi))} style={{ width: 18, height: 18, accentColor: ACCENT, flexShrink: 0 }} />
                    <span style={{ flex: 1, minWidth: 0 }}>
                      <span style={{ display: "block", fontSize: 14, fontWeight: 600 }}>Semaine {numeroSemaine(r.lundi)}{r.lundi === lundi ? " · affichée" : ""}</span>
                      <span style={{ display: "block", fontSize: 12.5, color: MUTED }}>du {jourMois(r.lundi)} au {jourMois(ajouterJours(r.lundi, 6))}</span>
                    </span>
                    <span style={{ textAlign: "right", fontSize: 12.5, whiteSpace: "nowrap" }}>
                      {vide ? <span style={{ color: FAIBLE }}>aucun service</span> : <>
                        {r.aPublier.length > 0 && <span style={{ display: "block", color: ATTENTION, fontWeight: 700 }}>{r.aPublier.length} à publier</span>}
                        {r.publies.length > 0 && <span style={{ display: "block", color: BON }}>{pl(r.publies.length, "publié")}</span>}
                        {r.valides > 0 && <span style={{ display: "block", color: MUTED }}>{pl(r.valides, "validé")}</span>}
                      </>}
                    </span>
                  </label>
                );
              })}
            </div>
          )}
          <span style={{ fontSize: 12, color: MUTED }}>Chaque personne reçoit une notification par semaine publiée. Les alertes bloquantes ne sont contrôlées que sur la semaine affichée.</span>
        </div>

        {message && <div style={{ fontSize: 13, color: message.ok ? BON : MAUVAIS }}>{message.t}</div>}
      </div>
    </VoletDroit>
  );
}
