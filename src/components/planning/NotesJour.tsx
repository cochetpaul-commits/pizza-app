"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import { fetchApi } from "@/lib/fetchApi";
import { ACCENT, BORD, BTN, CADRE, CHAMP, FAIBLE, INTERTITRE, MAUVAIS, MUTED, SOMBRE } from "@/components/ui/charte";

const JOURS = ["dim.", "lun.", "mar.", "mer.", "jeu.", "ven.", "sam."];
const LONGS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const jourDe = (d: string) => new Date(`${d}T12:00:00Z`).getUTCDay();
export const LONGUEUR_NOTE = 300;

/**
 * Notes du jour : une note par jour pour tout l'établissement (« groupe de 20 à 20 h », « livraison à 8 h »).
 * `jours` : les jours affichés — la semaine entière sur grand écran, le seul jour choisi sur téléphone.
 * L'équipe lit ces notes dans « Mon planning ».
 */
export function NotesJour({ etablissementId, jours, semaine, aligne }: { etablissementId: string; jours: string[]; semaine: string[];
  /** Dans la grille du planning : pas de cadre, une case par colonne de jour, sous l'en-tête */
  aligne?: boolean }) {
  const [notes, setNotes] = useState<Map<string, string>>(new Map());
  const [edition, setEdition] = useState<{ jour: string; texte: string } | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const du = semaine[0], au = semaine[semaine.length - 1];

  const charger = useCallback(async () => {
    const { data, error } = await supabase.from("planning_notes").select("date, texte").eq("etablissement_id", etablissementId).gte("date", du).lte("date", au);
    if (error) setErreur("Les notes du jour n'ont pas pu être lues.");
    setNotes(new Map(((data ?? []) as { date: string; texte: string }[]).map((n) => [n.date, n.texte])));
  }, [etablissementId, du, au]);
  useEffect(() => { (async () => { await charger(); })(); }, [charger]);

  const enregistrer = async () => {
    if (!edition) return;
    setOccupe(true); setErreur(null);
    const texte = edition.texte.trim().slice(0, LONGUEUR_NOTE);
    const { data: u } = await supabase.auth.getUser();
    const { error } = texte
      ? await supabase.from("planning_notes").upsert({ etablissement_id: etablissementId, date: edition.jour, texte, updated_at: new Date().toISOString(), updated_by: u.user?.id ?? null }, { onConflict: "etablissement_id,date" })
      : await supabase.from("planning_notes").delete().eq("etablissement_id", etablissementId).eq("date", edition.jour);
    if (error) setErreur("La note n'a pas pu être enregistrée.");
    else {
      // Ceux qui travaillent ce jour-là sont prévenus de la note
      if (texte) void fetchApi("/api/planning/avis", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "note", etablissement_id: etablissementId, date: edition.jour }) }).catch(() => undefined);
      setEdition(null); await charger();
    }
    setOccupe(false);
  };

  const seul = jours.length === 1;
  return (
    <section aria-label="Notes du jour" style={aligne ? { display: "grid", gap: 6, padding: "5px 0", background: "#fff" } : { ...CADRE, padding: "12px 14px", display: "grid", gap: 8 }}>
      {!aligne && <div style={INTERTITRE}>{seul ? `Note du ${LONGS[jourDe(jours[0])]} ${Number(jours[0].slice(8))}` : "Notes du jour"}</div>}
      {erreur && <div role="alert" style={{ fontSize: 13, color: MAUVAIS }}>{erreur}</div>}
      <div style={aligne ? { display: "grid", gridTemplateColumns: "184px repeat(7, minmax(0, 1fr))", alignItems: "stretch" } : { display: "grid", gridTemplateColumns: seul ? "minmax(0, 1fr)" : `repeat(${jours.length}, minmax(0, 1fr))`, gap: 8 }}>
        {aligne && <span style={{ ...INTERTITRE, fontSize: 10, padding: "0 12px", alignSelf: "center" }}>Notes du jour</span>}
        {jours.map((j) => {
          const texte = notes.get(j);
          return (
            <button key={j} type="button" onClick={() => setEdition({ jour: j, texte: texte ?? "" })} aria-label={`${texte ? "Modifier" : "Ajouter"} la note du ${LONGS[jourDe(j)]} ${Number(j.slice(8))}`}
              style={{ textAlign: "left", fontFamily: "inherit", cursor: "pointer", background: edition?.jour === j ? "#f5e9e2" : texte ? "#faf7f1" : "transparent", border: `1px ${texte ? "solid" : "dashed"} ${edition?.jour === j ? ACCENT : BORD}`, borderRadius: aligne ? 3 : 10, padding: aligne ? "4px 7px" : "7px 9px", margin: aligne ? "0 3px" : 0, minHeight: aligne ? 30 : 44, display: "grid", gap: 2, alignContent: "start", minWidth: 0 }}>
              {!seul && !aligne && <span style={{ fontSize: 11, color: MUTED }}>{JOURS[jourDe(j)]} {Number(j.slice(8))}</span>}
              <span style={{ fontSize: 13, lineHeight: 1.4, color: texte ? SOMBRE : FAIBLE, overflowWrap: "anywhere", display: "-webkit-box", WebkitLineClamp: seul ? 6 : 3, WebkitBoxOrient: "vertical", overflow: "hidden" }}>{texte ?? "+ Note"}</span>
            </button>
          );
        })}
      </div>
      {edition && (
        <div style={{ display: "grid", gap: 8, borderTop: `1px solid ${BORD}`, paddingTop: 10, ...(aligne ? { padding: "10px 12px 6px" } : null) }}>
          <label style={{ fontSize: 13, color: MUTED }}>Note du {LONGS[jourDe(edition.jour)]} {Number(edition.jour.slice(8))}, lue par toute l&apos;équipe dans « Mon planning »
            <textarea autoFocus aria-label="Texte de la note" value={edition.texte} maxLength={LONGUEUR_NOTE} rows={3} onChange={(e) => setEdition({ ...edition, texte: e.target.value })} placeholder="Groupe de 20 à 20 h, livraison à 8 h, inventaire après le service…" style={{ ...CHAMP, height: "auto", width: "100%", boxSizing: "border-box", padding: "8px 10px", marginTop: 4, resize: "vertical", fontFamily: "inherit", color: SOMBRE }} />
          </label>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <button type="button" disabled={occupe || (!edition.texte.trim() && !notes.has(edition.jour))} onClick={() => void enregistrer()} style={{ ...BTN, background: ACCENT, borderColor: ACCENT, color: "#fff", fontWeight: 700, opacity: occupe || (!edition.texte.trim() && !notes.has(edition.jour)) ? 0.5 : 1 }}>{edition.texte.trim() || !notes.has(edition.jour) ? "Enregistrer" : "Supprimer la note"}</button>
            <button type="button" style={BTN} onClick={() => setEdition(null)}>Annuler</button>
            <span style={{ fontSize: 12, color: FAIBLE, marginLeft: "auto" }}>{edition.texte.length} / {LONGUEUR_NOTE}</span>
          </div>
        </div>
      )}
    </section>
  );
}
