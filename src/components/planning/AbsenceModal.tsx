"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { ACCENT, BTN, CHAMP, INTERTITRE, MAUVAIS, MUTED, OSWALD, SOMBRE, alpha } from "@/components/ui/charte";
import { TYPES_ABSENCE, heuresAutomatiques, joursOuvres } from "@/lib/planning/absences";
import { formatDuree, type ShiftPlan } from "@/lib/planning/semaine";

/**
 * Fenêtre d'une absence dans le planning (18/12/2026) : type, dates et heures comptées dans le compteur.
 * Les heures se calculent seules (contrat / jours travaillés) et se corrigent à la main, comme dans Combo.
 */

export type AbsenceLigne = { id: string; employe_id: string; type: string; date_debut: string; date_fin: string; statut: string; heures: number | null; note: string | null; source: string };
export type AbsenceEdition = { absence: AbsenceLigne | null; employe_id: string; date: string };
export type ValeursAbsence = { type: string; date_debut: string; date_fin: string; nb_jours: number; heures: number | null; note: string | null };
export type PersonneAbsence = { id: string; nom: string; equipe: string; contratHeures: number | null; joursContrat: number | null };

export function AbsenceModal({ edition, personnes, autres, shifts, fermes, occupe, onFermer, onEnregistrer, onSupprimer }: {
  edition: AbsenceEdition;
  personnes: PersonneAbsence[];
  /** Les autres absences chargées (semaine affichée), pour refuser un doublon. */
  autres: AbsenceLigne[];
  shifts: ShiftPlan[];
  fermes: ReadonlySet<number>;
  occupe: boolean;
  onFermer: () => void;
  onEnregistrer: (v: ValeursAbsence, employeId: string) => void;
  onSupprimer: () => void;
}) {
  const a = edition.absence;
  const combo = a?.source === "combo";
  const [employeId, setEmployeId] = useState(a?.employe_id ?? edition.employe_id);
  const [type, setType] = useState(a?.type ?? "CP");
  const [debut, setDebut] = useState(a?.date_debut ?? edition.date);
  const [fin, setFin] = useState(a?.date_fin ?? edition.date);
  const [heures, setHeures] = useState<string>(a?.heures != null ? String(a.heures) : "");
  const [note, setNote] = useState(a?.note ?? "");

  useEffect(() => {
    const touche = (e: KeyboardEvent) => { if (e.key === "Escape") onFermer(); };
    window.addEventListener("keydown", touche);
    return () => window.removeEventListener("keydown", touche);
  }, [onFermer]);

  const personne = personnes.find((p) => p.id === employeId) ?? null;
  const datesValides = /^\d{4}-\d{2}-\d{2}$/.test(debut) && /^\d{4}-\d{2}-\d{2}$/.test(fin) && fin >= debut;
  const ouvres = datesValides ? joursOuvres({ date_debut: debut, date_fin: fin }, fermes).length : 0;
  const auto = datesValides && personne ? heuresAutomatiques({ date_debut: debut, date_fin: fin }, personne.contratHeures, personne.joursContrat, fermes) : 0;
  const saisie = heures.trim() === "" ? null : Number(heures.replace(",", "."));
  const heuresValides = saisie === null || (Number.isFinite(saisie) && saisie >= 0 && saisie <= 400);
  const doublon = datesValides && autres.some((x) => x.employe_id === employeId && x.id !== a?.id && x.statut !== "refuse" && x.date_debut <= fin && x.date_fin >= debut);
  const shiftsDessus = datesValides ? shifts.filter((s) => s.employe_id === employeId && s.date >= debut && s.date <= fin).length : 0;
  const probleme = !employeId ? "Choisis la personne absente."
    : !datesValides ? "Indique une date de début et une date de fin, dans cet ordre."
    : !heuresValides ? "Les heures comptées doivent être un nombre positif."
    : doublon ? "Cette personne a déjà une absence sur ces dates."
    : null;
  const libelle: CSSProperties = { ...INTERTITRE, display: "grid", gap: 5 };
  const champ: CSSProperties = { ...CHAMP, width: "100%", minWidth: 0, boxSizing: "border-box" };

  return (
    <div onClick={onFermer} style={{ position: "fixed", inset: 0, background: "rgba(26,26,26,0.45)", zIndex: 1000, display: "grid", placeItems: "center", padding: 14, overflowY: "auto" }}>
      <div role="dialog" aria-modal="true" aria-label={a ? "Modifier l'absence" : "Nouvelle absence"} onClick={(e) => e.stopPropagation()} style={{ background: "#fff", borderRadius: 16, boxShadow: "0 18px 50px rgba(0,0,0,0.25)", width: "100%", maxWidth: 440, boxSizing: "border-box", minWidth: 0, padding: 20, display: "grid", gap: 14, gridTemplateColumns: "minmax(0, 1fr)" }}>
        <div>
          <div style={{ fontFamily: OSWALD, fontWeight: 700, fontSize: 20, textTransform: "uppercase" }}>{a ? "Modifier l'absence" : "Nouvelle absence"}</div>
          <div style={{ fontSize: 13, color: MUTED }}>{a ? `${personne?.nom ?? "Employé"}${a.statut === "en_attente" ? " · demande en attente de validation" : ""}` : "Validée d'office : elle bloque les jours concernés dans le planning."}</div>
        </div>
        {!a && (
          <label style={libelle}>Personne
            <select value={employeId} onChange={(e) => setEmployeId(e.target.value)} style={champ}>
              <option value="">Choisir…</option>
              {[...new Set(personnes.map((x) => x.equipe))].map((eq) => (
                <optgroup key={eq} label={eq}>{personnes.filter((x) => x.equipe === eq).map((x) => <option key={x.id} value={x.id}>{x.nom}</option>)}</optgroup>
              ))}
            </select>
          </label>
        )}
        <label style={libelle}>Type d&apos;absence
          <select value={type} onChange={(e) => setType(e.target.value)} disabled={combo} style={champ}>
            {TYPES_ABSENCE.map((t) => <option key={t.cle} value={t.cle}>{t.libelle}</option>)}
          </select>
          <span style={{ fontSize: 12, color: MUTED, textTransform: "none", letterSpacing: 0, fontWeight: 400 }}>{TYPES_ABSENCE.find((t) => t.cle === type)?.aide}</span>
        </label>
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: 10 }}>
          <label style={libelle}>Du<input type="date" value={debut} disabled={combo} onChange={(e) => { setDebut(e.target.value); if (e.target.value > fin) setFin(e.target.value); }} style={champ} /></label>
          <label style={libelle}>Au<input type="date" value={fin} min={debut} disabled={combo} onChange={(e) => setFin(e.target.value)} style={champ} /></label>
        </div>
        <label style={libelle}>Heures comptées
          <input type="text" inputMode="decimal" value={heures} onChange={(e) => setHeures(e.target.value)} placeholder={personne ? `${String(auto).replace(".", ",")} (calcul automatique)` : "calcul automatique"} style={champ} />
          <span style={{ fontSize: 12, color: MUTED, textTransform: "none", letterSpacing: 0, fontWeight: 400, lineHeight: 1.5 }}>
            {!personne ? "Les heures se calculent d'après le contrat de la personne."
              : personne.contratHeures == null ? "Pas de contrat renseigné : saisis les heures à compter, sinon l'absence compte pour zéro."
              : saisie === null ? `Calcul automatique : ${formatDuree(auto)} pour ${ouvres} jour${ouvres > 1 ? "s" : ""} ouvré${ouvres > 1 ? "s" : ""} (contrat ${formatDuree(personne.contratHeures)} sur ${personne.joursContrat ?? 5} jours). Saisis une valeur pour la remplacer.`
              : <>Valeur saisie, à la place des {formatDuree(auto)} du calcul automatique. <button type="button" onClick={() => setHeures("")} style={{ border: "none", background: "none", padding: 0, color: ACCENT, fontWeight: 700, cursor: "pointer", fontFamily: "inherit", fontSize: 12 }}>Revenir au calcul automatique</button></>}
          </span>
        </label>
        <label style={libelle}>Note (facultatif)<input type="text" value={note} onChange={(e) => setNote(e.target.value)} maxLength={200} style={champ} /></label>
        {(probleme || combo || shiftsDessus > 0) && (
          <div style={{ fontSize: 13, color: probleme ? MAUVAIS : SOMBRE, background: probleme ? alpha(MAUVAIS, 0.08) : "#faf7f1", borderRadius: 10, padding: "8px 12px", lineHeight: 1.5 }}>
            {probleme ?? (combo ? "Absence venue de Combo : le type et les dates se modifient dans Combo, les heures comptées ici." : `${shiftsDessus} shift${shiftsDessus > 1 ? "s sont déjà planifiés" : " est déjà planifié"} sur ces dates : pense à ${shiftsDessus > 1 ? "les" : "le"} retirer.`)}
          </div>
        )}
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          {a && !combo && <button type="button" onClick={onSupprimer} disabled={occupe} style={{ border: "none", background: "none", color: MAUVAIS, fontWeight: 700, fontSize: 13, cursor: "pointer", fontFamily: "inherit", padding: "6px 4px" }}>Supprimer</button>}
          <span style={{ flex: 1 }} />
          <button type="button" onClick={onFermer} style={BTN}>Annuler</button>
          <button type="button" disabled={!!probleme || occupe} onClick={() => onEnregistrer({ type, date_debut: debut, date_fin: fin, nb_jours: ouvres, heures: saisie, note: note.trim() || null }, employeId)} style={{ ...BTN, background: ACCENT, borderColor: ACCENT, color: "#fff", fontWeight: 700, opacity: probleme || occupe ? 0.5 : 1 }}>Enregistrer</button>
        </div>
      </div>
    </div>
  );
}
