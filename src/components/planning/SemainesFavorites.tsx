"use client";

import { useState } from "react";
import { VoletDroit } from "@/components/produits/BaseProduits";
import { ACCENT, BORD, BTN, CHAMP, INTERTITRE, MAUVAIS, MUTED } from "@/components/ui/charte";
import { resumeSemaine, type SemaineFavorite } from "@/lib/planning/semainesFavorites";

/**
 * Semaines favorites (18/12/2026) : garder la semaine d'une personne comme modèle, et l'appliquer à quelqu'un
 * sur la semaine affichée. Rien n'est écrasé : les shifts créés sont des brouillons.
 */
const JOURS = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];
const libelle = { display: "grid", gap: 4, fontSize: 12, color: MUTED, fontWeight: 600 } as const;
const champ = { ...CHAMP, width: "100%", minWidth: 0, boxSizing: "border-box" } as const;

export function SemainesFavorites({ favorites, personnes, avecShifts, titreSemaine, occupe, onFermer, onAppliquer, onGarder, onRetirer }: {
  favorites: SemaineFavorite[];
  personnes: { id: string; nom: string }[];
  /** les personnes qui ont au moins un shift sur la semaine affichée */
  avecShifts: Set<string>;
  titreSemaine: string;
  occupe: boolean;
  onFermer: () => void;
  onAppliquer: (favorite: SemaineFavorite, employeId: string) => void;
  onGarder: (nom: string, employeId: string) => void;
  onRetirer: (nom: string) => void;
}) {
  const [choix, setChoix] = useState(favorites[0]?.nom ?? "");
  const [cible, setCible] = useState("");
  const [source, setSource] = useState("");
  const [nom, setNom] = useState("");
  const favorite = favorites.find((f) => f.nom === choix) ?? null;
  const nomPris = favorites.some((f) => f.nom.toLowerCase() === nom.trim().toLowerCase());
  const sources = personnes.filter((p) => avecShifts.has(p.id));
  return (
    <VoletDroit titre="Semaines favorites" sousTitre={titreSemaine} onFermer={onFermer} largeur={460} pied={<button type="button" style={BTN} onClick={onFermer}>Fermer</button>}>
      <div style={{ display: "grid", gap: 18 }}>
        <div role="group" aria-label="Appliquer une semaine favorite" style={{ display: "grid", gap: 10 }}>
          <span style={INTERTITRE}>Appliquer à la semaine affichée</span>
          {favorites.length === 0 ? <span style={{ fontSize: 13, color: MUTED }}>Aucune semaine favorite pour l’instant. Garde d’abord la semaine d’une personne, juste en dessous.</span> : (
            <>
              <label style={libelle}>Semaine favorite
                <select aria-label="Semaine favorite" value={choix} onChange={(e) => setChoix(e.target.value)} style={champ}>
                  {favorites.map((f) => <option key={f.nom} value={f.nom}>{f.nom} ({resumeSemaine(f)})</option>)}
                </select>
              </label>
              {favorite && (
                <div style={{ display: "grid", gap: 3, border: `1px solid ${BORD}`, borderRadius: 10, padding: "8px 12px", fontSize: 13 }}>
                  {favorite.shifts.map((s, k) => <div key={k} style={{ display: "flex", gap: 10 }}><span style={{ width: 34, color: MUTED, fontWeight: 700 }}>{JOURS[s.jour]}</span><span>{s.debut} – {s.fin}</span>{s.pause > 0 && <span style={{ color: MUTED }}>pause {s.pause} mn</span>}</div>)}
                </div>
              )}
              <label style={libelle}>Pour qui
                <select aria-label="Personne à planifier" value={cible} onChange={(e) => setCible(e.target.value)} style={champ}>
                  <option value="">Choisir une personne</option>
                  {personnes.map((p) => <option key={p.id} value={p.id}>{p.nom}</option>)}
                </select>
              </label>
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                <button type="button" disabled={!favorite || !cible || occupe} onClick={() => favorite && onAppliquer(favorite, cible)} style={{ ...BTN, background: ACCENT, borderColor: ACCENT, color: "#fff", fontWeight: 700, opacity: favorite && cible && !occupe ? 1 : 0.5 }}>Appliquer</button>
                {favorite && <button type="button" onClick={() => { onRetirer(favorite.nom); setChoix(favorites.find((f) => f.nom !== favorite.nom)?.nom ?? ""); }} style={{ border: "none", background: "none", color: MAUVAIS, fontWeight: 700, fontSize: 12.5, cursor: "pointer", fontFamily: "inherit" }}>Retirer ce modèle</button>}
              </div>
              <span style={{ fontSize: 12, color: MUTED }}>Les shifts sont créés en brouillon. Les jours fermés, les absences et les créneaux déjà planifiés sont sautés.</span>
            </>
          )}
        </div>
        <div role="group" aria-label="Garder une semaine" style={{ display: "grid", gap: 10, borderTop: `1px solid ${BORD}`, paddingTop: 16 }}>
          <span style={INTERTITRE}>Garder une semaine comme favorite</span>
          {sources.length === 0 ? <span style={{ fontSize: 13, color: MUTED }}>Personne n’a de shift sur la semaine affichée.</span> : (
            <>
              <label style={libelle}>La semaine de
                <select aria-label="Personne dont on garde la semaine" value={source} onChange={(e) => setSource(e.target.value)} style={champ}>
                  <option value="">Choisir une personne</option>
                  {sources.map((p) => <option key={p.id} value={p.id}>{p.nom}</option>)}
                </select>
              </label>
              <label style={libelle}>Nom du modèle
                <input aria-label="Nom de la semaine favorite" value={nom} maxLength={40} placeholder="Semaine chaud, Semaine salle ouverture…" onChange={(e) => setNom(e.target.value)} style={champ} />
              </label>
              {nomPris && <span style={{ fontSize: 12, color: MAUVAIS, fontWeight: 700 }}>Ce nom existe déjà.</span>}
              <button type="button" disabled={!source || !nom.trim() || nomPris || occupe} onClick={() => { onGarder(nom.trim(), source); setChoix(nom.trim()); setNom(""); setSource(""); }} style={{ ...BTN, justifySelf: "start", opacity: source && nom.trim() && !nomPris && !occupe ? 1 : 0.5 }}>Garder cette semaine</button>
            </>
          )}
        </div>
      </div>
    </VoletDroit>
  );
}
