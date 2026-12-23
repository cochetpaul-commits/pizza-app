"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import { ACCENT, BORD, BTN, CADRE, CHAMP, INTERTITRE, MAUVAIS, MUTED, filtre } from "@/components/ui/charte";
import { INDISPO_COLONNES, aAfficher, ligneSaisie, problemeSaisie, resumeIndispo, type Indisponibilite, type SaisieIndispo } from "@/lib/planning/indisponibilites";

const JOURS = [[1, "Lundi"], [2, "Mardi"], [3, "Mercredi"], [4, "Jeudi"], [5, "Vendredi"], [6, "Samedi"], [0, "Dimanche"]] as const;
const VIDE: SaisieIndispo = { mode: "semaine", jour_semaine: 1, date: "", journee: true, heure_debut: "", heure_fin: "", note: "" };
const aujourdhui = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris" }).format(new Date());

/**
 * Les indisponibilités d'une personne : la liste, et un petit formulaire pour en ajouter. Sert au salarié dans
 * « Mon planning » ; le responsable les voit dans le planning au moment de placer un service.
 * Avec `pour` (le nom de la personne), c'est le responsable qui les saisit à sa place, depuis sa fiche.
 */
export function MesIndisponibilites({ employeId, etablissementId, pour }: { employeId: string; etablissementId: string; pour?: string }) {
  const [liste, setListe] = useState<Indisponibilite[] | null>(null);
  const [saisie, setSaisie] = useState<SaisieIndispo | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);

  const charger = useCallback(async () => {
    const { data, error } = await supabase.from("indisponibilites").select(INDISPO_COLONNES).eq("employe_id", employeId);
    if (error) setErreur(pour ? "Les indisponibilités n'ont pas pu être lues." : "Tes indisponibilités n'ont pas pu être lues.");
    setListe((data ?? []) as Indisponibilite[]);
  }, [employeId, pour]);
  useEffect(() => { (async () => { await charger(); })(); }, [charger]);

  const ceJour = aujourdhui();
  const visibles = aAfficher(liste ?? [], ceJour);
  const probleme = saisie ? problemeSaisie(saisie, ceJour) : null;

  const ajouter = async () => {
    if (!saisie || probleme) return;
    setOccupe(true); setErreur(null);
    const { error } = await supabase.from("indisponibilites").insert({ ...ligneSaisie(saisie), employe_id: employeId, etablissement_id: etablissementId });
    if (error) setErreur("L'indisponibilité n'a pas pu être enregistrée."); else { setSaisie(null); await charger(); }
    setOccupe(false);
  };
  const retirer = async (id: string) => {
    setOccupe(true); setErreur(null);
    const { error } = await supabase.from("indisponibilites").delete().eq("id", id);
    if (error) setErreur("L'indisponibilité n'a pas pu être retirée."); else await charger();
    setOccupe(false);
  };

  return (
    <section aria-label={pour ? `Indisponibilités de ${pour}` : "Mes indisponibilités"} style={{ ...CADRE, padding: "14px 16px", display: "grid", gap: 10 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <div style={{ flex: "1 1 200px", minWidth: 0 }}>
          <div style={INTERTITRE}>{pour ? "Indisponibilités" : "Mes indisponibilités"}</div>
          <div style={{ fontSize: 13, color: MUTED, marginTop: 2 }}>{pour ? `Les moments où ${pour} ne peut pas travailler, saisis par la personne ou par un responsable. Le planning les signale au moment de placer un service.` : "Les moments où tu ne peux pas travailler. Ton responsable les voit en préparant le planning."}</div>
        </div>
        {!saisie && <button type="button" style={BTN} onClick={() => setSaisie(VIDE)}>+ Ajouter</button>}
      </div>
      {erreur && <div role="alert" style={{ fontSize: 13, color: MAUVAIS }}>{erreur}</div>}
      {liste === null ? <p style={{ margin: 0, fontSize: 13, color: MUTED }}>Chargement…</p>
        : visibles.length === 0 && !saisie ? <p style={{ margin: 0, fontSize: 13, color: MUTED }}>Aucune indisponibilité indiquée.</p>
        : (
          <div style={{ display: "grid" }}>
            {visibles.map((i, k) => (
              <div key={i.id} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 0", borderTop: k ? `1px solid ${BORD}` : "none" }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 14, fontWeight: 600 }}>{resumeIndispo(i)}</div>
                  {i.note && <div style={{ fontSize: 12.5, color: MUTED }}>{i.note}</div>}
                </div>
                <button type="button" disabled={occupe} onClick={() => void retirer(i.id)} aria-label={`Retirer : ${resumeIndispo(i)}`} style={{ border: "none", background: "none", color: MAUVAIS, fontFamily: "inherit", fontSize: 13, fontWeight: 600, cursor: "pointer", padding: "6px 4px" }}>Retirer</button>
              </div>
            ))}
          </div>
        )}
      {saisie && (
        <div style={{ borderTop: `1px solid ${BORD}`, paddingTop: 12, display: "grid", gap: 10 }}>
          <div role="group" aria-label="Fréquence" style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            <button type="button" style={filtre(saisie.mode === "semaine")} aria-pressed={saisie.mode === "semaine"} onClick={() => setSaisie({ ...saisie, mode: "semaine" })}>Chaque semaine</button>
            <button type="button" style={filtre(saisie.mode === "date")} aria-pressed={saisie.mode === "date"} onClick={() => setSaisie({ ...saisie, mode: "date" })}>Une date précise</button>
          </div>
          {saisie.mode === "semaine"
            ? <select aria-label="Jour de la semaine" value={saisie.jour_semaine} onChange={(e) => setSaisie({ ...saisie, jour_semaine: Number(e.target.value) })} style={{ ...CHAMP, width: "100%", maxWidth: 240, boxSizing: "border-box" }}>{JOURS.map(([n, nom]) => <option key={n} value={n}>{nom}</option>)}</select>
            : <input type="date" aria-label="Date" min={ceJour} value={saisie.date} onChange={(e) => setSaisie({ ...saisie, date: e.target.value })} style={{ ...CHAMP, width: "100%", maxWidth: 240, boxSizing: "border-box" }} />}
          <label style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 14 }}>
            <input type="checkbox" checked={saisie.journee} onChange={(e) => setSaisie({ ...saisie, journee: e.target.checked })} style={{ width: 18, height: 18 }} />Toute la journée
          </label>
          {!saisie.journee && (
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", fontSize: 14 }}>
              De <input type="time" aria-label="Heure de début" value={saisie.heure_debut} onChange={(e) => setSaisie({ ...saisie, heure_debut: e.target.value })} style={{ ...CHAMP, width: 120, boxSizing: "border-box" }} />
              à <input type="time" aria-label="Heure de fin" value={saisie.heure_fin} onChange={(e) => setSaisie({ ...saisie, heure_fin: e.target.value })} style={{ ...CHAMP, width: 120, boxSizing: "border-box" }} />
            </div>
          )}
          <input type="text" aria-label="Précision" placeholder="Précision (facultatif) : cours, garde d'enfant…" maxLength={120} value={saisie.note} onChange={(e) => setSaisie({ ...saisie, note: e.target.value })} style={{ ...CHAMP, width: "100%", boxSizing: "border-box" }} />
          {probleme && <div style={{ fontSize: 12.5, color: MUTED }}>{probleme}</div>}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" disabled={!!probleme || occupe} onClick={() => void ajouter()} style={{ ...BTN, background: ACCENT, borderColor: ACCENT, color: "#fff", fontWeight: 700, opacity: probleme || occupe ? 0.5 : 1 }}>Enregistrer</button>
            <button type="button" style={BTN} onClick={() => setSaisie(null)}>Annuler</button>
          </div>
        </div>
      )}
    </section>
  );
}
