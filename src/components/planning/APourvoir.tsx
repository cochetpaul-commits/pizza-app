"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import { ACCENT, BORD, BTN, CADRE, CHAMP, FAIBLE, INTERTITRE, MAUVAIS, MUTED, OSWALD, SOMBRE, pastille } from "@/components/ui/charte";

export type Besoin = { id: string; date: string; heure_debut: string; heure_fin: string; pause_minutes: number; equipe: string | null; poste_id: string | null; note: string | null };
type Saisie = { date: string; debut: string; fin: string; pause: number; equipe: string; poste_id: string; note: string };
const COLONNES = "id, date, heure_debut, heure_fin, pause_minutes, equipe, poste_id, note";
const LONGS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const jourDe = (d: string) => new Date(`${d}T12:00:00Z`).getUTCDay();
const hm = (t: string) => t.slice(0, 5);
const champ = (largeur: number | string) => ({ ...CHAMP, width: largeur, boxSizing: "border-box" as const });

/**
 * Services à pourvoir : des besoins posés sur la semaine sans personne. « Attribuer » en fait un shift ordinaire,
 * en brouillon, pour la personne choisie. `refus` dit pourquoi une personne ne peut pas le prendre (absence, chevauchement).
 */
export function APourvoir({ etablissementId, semaine, jours, equipes, etiquettes, personnes, refus, onAttribue }: {
  etablissementId: string;
  /** les sept jours de la semaine affichée */
  semaine: string[];
  /** les jours montrés : la semaine sur grand écran, le jour choisi sur téléphone */
  jours: string[];
  equipes: string[];
  etiquettes: { id: string; nom: string; equipe: string; couleur: string }[];
  personnes: { id: string; nom: string; equipe: string }[];
  refus: (employeId: string, date: string, debut: string, fin: string) => string | null;
  onAttribue: () => void | Promise<void>;
}) {
  const [besoins, setBesoins] = useState<Besoin[]>([]);
  const [saisie, setSaisie] = useState<Saisie | null>(null);
  const [choix, setChoix] = useState<Record<string, string>>({});
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const du = semaine[0], au = semaine[semaine.length - 1];

  const charger = useCallback(async () => {
    const { data, error } = await supabase.from("shifts_a_pourvoir").select(COLONNES).eq("etablissement_id", etablissementId).gte("date", du).lte("date", au).order("date").order("heure_debut");
    if (error) setErreur("Les services à pourvoir n'ont pas pu être lus.");
    setBesoins((data ?? []) as Besoin[]);
  }, [etablissementId, du, au]);
  useEffect(() => { (async () => { await charger(); })(); }, [charger]);

  const visibles = besoins.filter((b) => jours.includes(b.date));
  const incomplet = !saisie || !saisie.debut || !saisie.fin || saisie.debut === saisie.fin;

  const ajouter = async () => {
    if (!saisie || incomplet) return;
    setOccupe(true); setErreur(null);
    const { error } = await supabase.from("shifts_a_pourvoir").insert({ etablissement_id: etablissementId, date: saisie.date, heure_debut: saisie.debut, heure_fin: saisie.fin, pause_minutes: saisie.pause, equipe: saisie.equipe || null, poste_id: saisie.poste_id || null, note: saisie.note.trim() || null });
    if (error) setErreur("Le service à pourvoir n'a pas pu être enregistré."); else { setSaisie(null); await charger(); }
    setOccupe(false);
  };
  const retirer = async (id: string) => {
    setOccupe(true); setErreur(null);
    const { error } = await supabase.from("shifts_a_pourvoir").delete().eq("id", id);
    if (error) setErreur("Le service à pourvoir n'a pas pu être retiré."); else await charger();
    setOccupe(false);
  };
  const attribuer = async (b: Besoin) => {
    const employeId = choix[b.id];
    if (!employeId) return;
    const non = refus(employeId, b.date, hm(b.heure_debut), hm(b.heure_fin));
    if (non) { setErreur(non); return; }
    setOccupe(true); setErreur(null);
    const { error } = await supabase.from("shifts").insert({ employe_id: employeId, etablissement_id: etablissementId, poste_id: b.poste_id, date: b.date, heure_debut: b.heure_debut, heure_fin: b.heure_fin, pause_minutes: b.pause_minutes, note: b.note, statut: "brouillon" });
    if (error) { setErreur("Le service n'a pas pu être attribué."); setOccupe(false); return; }
    // Le shift existe : la ligne à pourvoir n'a plus lieu d'être
    const { error: e2 } = await supabase.from("shifts_a_pourvoir").delete().eq("id", b.id);
    if (e2) setErreur("Le service est attribué, mais la ligne à pourvoir n'a pas pu être retirée : retire-la à la main.");
    await charger(); await onAttribue();
    setOccupe(false);
  };

  if (visibles.length === 0 && !saisie) {
    return (
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <button type="button" style={BTN} onClick={() => setSaisie({ date: jours[0], debut: "", fin: "", pause: 0, equipe: equipes[0] ?? "", poste_id: "", note: "" })}>+ Service à pourvoir</button>
        {erreur && <span role="alert" style={{ fontSize: 13, color: MAUVAIS }}>{erreur}</span>}
      </div>
    );
  }
  return (
    <section aria-label="Services à pourvoir" style={{ ...CADRE, padding: "12px 14px", display: "grid", gap: 10 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <div style={{ ...INTERTITRE, flex: 1 }}>Services à pourvoir{visibles.length > 0 ? ` · ${visibles.length}` : ""}</div>
        {!saisie && <button type="button" style={BTN} onClick={() => setSaisie({ date: jours[0], debut: "", fin: "", pause: 0, equipe: equipes[0] ?? "", poste_id: "", note: "" })}>+ Ajouter</button>}
      </div>
      {erreur && <div role="alert" style={{ fontSize: 13, color: MAUVAIS }}>{erreur}</div>}
      {visibles.map((b, k) => {
        const etq = etiquettes.find((e) => e.id === b.poste_id);
        return (
          <div key={b.id} style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", padding: "8px 0", borderTop: k ? `1px solid ${BORD}` : "none" }}>
            <div style={{ flex: "1 1 200px", minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "baseline", gap: 8, flexWrap: "wrap" }}>
                <span style={{ fontFamily: OSWALD, fontWeight: 700, fontSize: 16, color: SOMBRE }}>{hm(b.heure_debut)} – {hm(b.heure_fin)}</span>
                <span style={{ fontSize: 13, color: MUTED }}>{LONGS[jourDe(b.date)]} {Number(b.date.slice(8))}{b.pause_minutes ? ` · ${b.pause_minutes} min de pause` : ""}</span>
              </div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 3, alignItems: "center" }}>
                {b.equipe && <span style={pastille(MUTED)}>{b.equipe}</span>}
                {etq && <span style={pastille(etq.couleur)}>{etq.nom}</span>}
                {b.note && <span style={{ fontSize: 12.5, color: MUTED, overflowWrap: "anywhere" }}>{b.note}</span>}
              </div>
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
              <select aria-label={`Attribuer le service de ${hm(b.heure_debut)} du ${LONGS[jourDe(b.date)]}`} value={choix[b.id] ?? ""} onChange={(e) => setChoix({ ...choix, [b.id]: e.target.value })} style={{ ...champ(190), maxWidth: "100%" }}>
                <option value="">Attribuer à…</option>
                {[...personnes].sort((x, y) => Number(y.equipe === b.equipe) - Number(x.equipe === b.equipe) || x.nom.localeCompare(y.nom, "fr")).map((p) => <option key={p.id} value={p.id} disabled={!!refus(p.id, b.date, hm(b.heure_debut), hm(b.heure_fin))}>{p.nom}{refus(p.id, b.date, hm(b.heure_debut), hm(b.heure_fin)) ? " (pris ou absent)" : ""}</option>)}
              </select>
              <button type="button" disabled={!choix[b.id] || occupe} onClick={() => void attribuer(b)} style={{ ...BTN, background: ACCENT, borderColor: ACCENT, color: "#fff", fontWeight: 700, opacity: !choix[b.id] || occupe ? 0.5 : 1 }}>Attribuer</button>
              <button type="button" disabled={occupe} onClick={() => void retirer(b.id)} aria-label={`Retirer le service à pourvoir de ${hm(b.heure_debut)}`} style={{ border: "none", background: "none", color: MAUVAIS, fontFamily: "inherit", fontSize: 13, fontWeight: 600, cursor: "pointer", padding: "6px 4px" }}>Retirer</button>
            </div>
          </div>
        );
      })}
      {saisie && (
        <div style={{ display: "grid", gap: 10, borderTop: visibles.length ? `1px solid ${BORD}` : "none", paddingTop: visibles.length ? 10 : 0 }}>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", fontSize: 14 }}>
            <select aria-label="Jour du service à pourvoir" value={saisie.date} onChange={(e) => setSaisie({ ...saisie, date: e.target.value })} style={champ(170)}>{semaine.map((j) => <option key={j} value={j}>{LONGS[jourDe(j)]} {Number(j.slice(8))}</option>)}</select>
            de <input type="time" aria-label="Début du service à pourvoir" value={saisie.debut} onChange={(e) => setSaisie({ ...saisie, debut: e.target.value })} style={champ(112)} />
            à <input type="time" aria-label="Fin du service à pourvoir" value={saisie.fin} onChange={(e) => setSaisie({ ...saisie, fin: e.target.value })} style={champ(112)} />
            <select aria-label="Pause du service à pourvoir" value={saisie.pause} onChange={(e) => setSaisie({ ...saisie, pause: Number(e.target.value) })} style={champ(140)}>{[0, 15, 20, 30, 45, 60].map((n) => <option key={n} value={n}>{n ? `${n} min de pause` : "Sans pause"}</option>)}</select>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {equipes.length > 0 && <select aria-label="Équipe du service à pourvoir" value={saisie.equipe} onChange={(e) => setSaisie({ ...saisie, equipe: e.target.value, poste_id: "" })} style={champ(150)}>{equipes.map((e) => <option key={e} value={e}>{e}</option>)}</select>}
            {etiquettes.some((e) => e.equipe === saisie.equipe) && <select aria-label="Étiquette du service à pourvoir" value={saisie.poste_id} onChange={(e) => setSaisie({ ...saisie, poste_id: e.target.value })} style={champ(150)}><option value="">Sans étiquette</option>{etiquettes.filter((e) => e.equipe === saisie.equipe).map((e) => <option key={e.id} value={e.id}>{e.nom}</option>)}</select>}
            <input type="text" aria-label="Note du service à pourvoir" placeholder="Note (facultatif)" maxLength={120} value={saisie.note} onChange={(e) => setSaisie({ ...saisie, note: e.target.value })} style={{ ...champ("100%"), flex: "1 1 180px" }} />
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <button type="button" disabled={incomplet || occupe} onClick={() => void ajouter()} style={{ ...BTN, background: ACCENT, borderColor: ACCENT, color: "#fff", fontWeight: 700, opacity: incomplet || occupe ? 0.5 : 1 }}>Enregistrer</button>
            <button type="button" style={BTN} onClick={() => setSaisie(null)}>Annuler</button>
            {incomplet && <span style={{ fontSize: 12.5, color: FAIBLE }}>Indique une heure de début et une heure de fin différentes.</span>}
          </div>
        </div>
      )}
    </section>
  );
}
