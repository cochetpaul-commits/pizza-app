"use client";

import { useCallback, useEffect, useMemo, useState, type CSSProperties, type DragEvent } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabaseClient";
import { useEtablissement } from "@/lib/EtablissementContext";
import { useBureau, useLarge } from "@/hooks/useBureau";
import { useVoirMontants } from "@/lib/useVoirMontants";
import { Tuile } from "@/components/ui/Tuile";
import { EtatVide } from "@/components/ui/EtatVide";
import { ACCENT, ATTENTION, BON, BORD, BORD_LIGNE, BTN, CADRE, CHAMP, FAIBLE, FOND_SURVOL, INTERTITRE, MAUVAIS, MUTED, OSWALD, SOMBRE, TH, alpha, filtre, h1, pastille } from "@/components/ui/charte";
import { couleurTexteSur, degradeCategorie, stylePastilleBarre } from "@/lib/styleCategories";
import type { ContratInput } from "@/hooks/useConventionLegale";
import { loadEtabParam } from "@/lib/etabParams";
import { CLE_HORAIRES, CLE_SHIFTS_TYPES, joursFermes, normaliserHoraires, normaliserShiftsTypes, type ShiftType } from "@/lib/planning/config";
import {
  ajouterJours, bilanPersonne, dureeBruteMinutes, etatSemaine, formatDuree, heuresNettes, hhmm, jourSemaine, joursSemaine, lundiDe,
  numeroSemaine, pauseProposee, seChevauchent, type AlertePlan, type ShiftPlan,
} from "@/lib/planning/semaine";

/**
 * Planning de la semaine (étape 1 du module Planning, 17/12/2026) : une ligne par personne, une colonne
 * par jour, regroupé par équipe. Grille sur grand écran, un jour à la fois sur téléphone et tablette.
 * Les shifts restent en brouillon tant que la semaine n'est pas publiée.
 */

type Employe = { id: string; prenom: string; nom: string; poste_id: string | null; equipes_access: string[] | null; affichage_planning: boolean | null };
type Poste = { id: string; nom: string; equipe: string; couleur: string; type: "metier" | "etiquette"; actif: boolean };
type Equipe = { nom: string; couleur: string | null; ordre: number };
type Contrat = { employe_id: string; type: string; heures_semaine: number; date_debut: string };
type Absence = { employe_id: string; type: string; date_debut: string; date_fin: string; statut: string };
type Edition = { shift: ShiftPlan | null; employe_id: string; date: string };
type Ligne = { employe: Employe; poste: Poste | null; equipe: string; contratHeures: number | null; heures: number; alertes: AlertePlan[]; shifts: ShiftPlan[] };

const COULEUR_EQUIPE_DEFAUT = "#6667AB";
const ABSENCES: Record<string, string> = { CP: "Congé payé", conge_special: "Congé", maladie: "Maladie" };
const SHIFT_COLONNES = "id, employe_id, poste_id, date, heure_debut, heure_fin, pause_minutes, note, statut";
const JOURS_COURTS = ["dim.", "lun.", "mar.", "mer.", "jeu.", "ven.", "sam."];
const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const JOURS_LONGS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];

const sansEmoji = (s: string) => s.replace(/[\p{Extended_Pictographic}\uFE0F]/gu, "").trim();
const numeroJour = (jour: string) => Number(jour.slice(8, 10));
const nomMois = (jour: string) => MOIS[Number(jour.slice(5, 7)) - 1];
function aujourdhui(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function titrePeriode(lundi: string): string {
  const dim = ajouterJours(lundi, 6);
  const debut = `lundi ${numeroJour(lundi)}${nomMois(lundi) === nomMois(dim) ? "" : ` ${nomMois(lundi)}`}`;
  return `du ${debut} au dimanche ${numeroJour(dim)} ${nomMois(dim)} ${dim.slice(0, 4)}`;
}

export function Planning() {
  const { current: etab } = useEtablissement();
  const bureau = useBureau();
  const large = useLarge();
  const voirMontants = useVoirMontants();
  const [lundi, setLundi] = useState(() => lundiDe(aujourdhui()));
  const [jour, setJour] = useState(() => aujourdhui());
  const [equipe, setEquipe] = useState<string | null>(null);
  const [employes, setEmployes] = useState<Employe[]>([]);
  const [postes, setPostes] = useState<Poste[]>([]);
  const [equipesConfig, setEquipesConfig] = useState<Equipe[]>([]);
  const [fermesConfig, setFermesConfig] = useState<number[] | null>(null);
  const [shiftsTypes, setShiftsTypes] = useState<ShiftType[]>([]);
  const [contrats, setContrats] = useState<Contrat[]>([]);
  const [shifts, setShifts] = useState<ShiftPlan[]>([]);
  const [absences, setAbsences] = useState<Absence[]>([]);
  const [semaineChargee, setSemaineChargee] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [edition, setEdition] = useState<Edition | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [survol, setSurvol] = useState<string | null>(null);

  const jours = useMemo(() => joursSemaine(lundi), [lundi]);
  const veille = ajouterJours(lundi, -1);
  const dimanche = jours[6];
  const etabId = etab?.id ?? null;

  /* ── Chargement ── */
  useEffect(() => {
    if (!etabId) return;
    let annule = false;
    (async () => {
      const [e, p, q, h, t] = await Promise.all([
        supabase.from("employes").select("id, prenom, nom, poste_id, equipes_access, affichage_planning").contains("etablissements_ids", [etabId]).eq("actif", true).order("prenom"),
        supabase.from("postes").select("id, nom, equipe, couleur, type, actif").eq("etablissement_id", etabId),
        supabase.from("equipes").select("nom, couleur, ordre").eq("etablissement_id", etabId).eq("actif", true),
        loadEtabParam<unknown>(etabId, CLE_HORAIRES),
        loadEtabParam<unknown>(etabId, CLE_SHIFTS_TYPES),
      ]);
      if (annule) return;
      const liste = ((e.data ?? []) as Employe[]).filter((x) => x.affichage_planning !== false);
      setEmployes(liste);
      setPostes((p.data ?? []) as Poste[]);
      setEquipesConfig((q.data ?? []) as Equipe[]);
      setFermesConfig(h ? joursFermes(normaliserHoraires(h, [])) : null);
      setShiftsTypes(normaliserShiftsTypes(t));
      if (liste.length > 0) {
        const c = await supabase.from("contrats").select("employe_id, type, heures_semaine, date_debut").in("employe_id", liste.map((x) => x.id)).eq("actif", true);
        if (!annule) setContrats((c.data ?? []) as Contrat[]);
      }
      if (e.error) setErreur("Impossible de charger l'équipe.");
    })();
    return () => { annule = true; };
  }, [etabId]);

  const chargerSemaine = useCallback(async () => {
    if (!etabId) return;
    const [s, a] = await Promise.all([
      supabase.from("shifts").select(SHIFT_COLONNES).eq("etablissement_id", etabId).gte("date", veille).lte("date", dimanche).order("heure_debut"),
      supabase.from("absences").select("employe_id, type, date_debut, date_fin, statut").eq("etablissement_id", etabId).in("statut", ["valide", "en_attente"]).lte("date_debut", dimanche).gte("date_fin", lundi),
    ]);
    if (s.error) setErreur("Impossible de charger les shifts de la semaine.");
    setShifts((s.data ?? []) as ShiftPlan[]);
    setAbsences((a.data ?? []) as Absence[]);
    setSemaineChargee(`${etabId}|${lundi}`);
  }, [etabId, veille, dimanche, lundi]);

  useEffect(() => { (async () => { await chargerSemaine(); })(); }, [chargerSemaine]);
  const chargement = semaineChargee !== `${etabId}|${lundi}`;

  /* ── Calculs ── */
  const posteDe = useMemo(() => new Map(postes.map((p) => [p.id, p])), [postes]);
  const convention = (etab?.convention === "RAPIDE_1501" ? "RAPIDE_1501" : "HCR_1979") as ContratInput["convention"];
  const shiftsSemaine = useMemo(() => shifts.filter((s) => s.date >= lundi), [shifts, lundi]);

  const lignes = useMemo<Ligne[]>(() => employes.map((employe) => {
    const poste = employe.poste_id ? posteDe.get(employe.poste_id) ?? null : null;
    const contrat = contrats.filter((c) => c.employe_id === employe.id).sort((a, b) => b.date_debut.localeCompare(a.date_debut))[0];
    const siens = shiftsSemaine.filter((s) => s.employe_id === employe.id);
    const avant = shifts.filter((s) => s.employe_id === employe.id && s.date === veille);
    const bilan = bilanPersonne(siens, avant, { type: contrat?.type ?? "CDI", heures_semaine: contrat?.heures_semaine ?? 35, convention }, employe.id);
    return { employe, poste, equipe: poste?.equipe ?? employe.equipes_access?.[0] ?? "Autres", contratHeures: contrat?.heures_semaine ?? null, heures: bilan.heures, alertes: bilan.alertes, shifts: siens };
  }), [employes, posteDe, contrats, shiftsSemaine, shifts, veille, convention]);

  const couleurEquipe = useCallback((nom: string) => equipesConfig.find((e) => e.nom === nom)?.couleur ?? COULEUR_EQUIPE_DEFAUT, [equipesConfig]);
  const equipes = useMemo(() => {
    const rang = (nom: string) => equipesConfig.find((e) => e.nom === nom)?.ordre ?? 99;
    return [...new Set(lignes.map((l) => l.equipe))].sort((a, b) => rang(a) - rang(b) || a.localeCompare(b, "fr"));
  }, [lignes, equipesConfig]);
  const groupes = useMemo(() => equipes.filter((n) => !equipe || n === equipe).map((nom) => ({ nom, lignes: lignes.filter((l) => l.equipe === nom) })), [equipes, equipe, lignes]);
  const visibles = useMemo(() => groupes.flatMap((g) => g.lignes), [groupes]);

  const totalHeures = visibles.reduce((t, l) => t + l.heures, 0);
  const totalContrat = visibles.reduce((t, l) => t + (l.contratHeures ?? 0), 0);
  const toutesAlertes = visibles.flatMap((l) => l.alertes);
  const etat = etatSemaine(shiftsSemaine);
  const brouillons = shiftsSemaine.filter((s) => s.statut === "brouillon").length;
  const fermes = useMemo(() => new Set(fermesConfig ?? etab?.jours_fermeture ?? []), [fermesConfig, etab?.jours_fermeture]);
  const absenceDe = useCallback((employeId: string, date: string) => absences.find((a) => a.employe_id === employeId && a.date_debut <= date && a.date_fin >= date) ?? null, [absences]);
  const joursAbsence = visibles.reduce((t, l) => t + jours.filter((j) => absenceDe(l.employe.id, j)?.statut === "valide").length, 0);
  const coutHeure = (etab?.taux_horaire_moyen ?? 0) * (1 + (etab?.cotisations_patronales ?? 0) / 100);
  const heuresJour = (j: string) => visibles.reduce((t, l) => t + l.shifts.filter((s) => s.date === j).reduce((x, s) => x + heuresNettes(s), 0), 0);
  const couleurShift = (s: ShiftPlan, l: Ligne) => (s.poste_id ? posteDe.get(s.poste_id)?.couleur : null) ?? l.poste?.couleur ?? couleurEquipe(l.equipe);

  const derniereEtiquette = (employeId: string) => [...shifts].reverse().find((s) => s.employe_id === employeId && s.poste_id && posteDe.get(s.poste_id)?.type === "etiquette")?.poste_id ?? "";

  /* ── Actions ── */
  const agir = async (action: () => PromiseLike<{ error: { message: string } | null }>, message: string) => {
    setOccupe(true);
    setErreur(null);
    const { error } = await action();
    if (error) setErreur(message);
    await chargerSemaine();
    setOccupe(false);
    return !error;
  };

  const deplacer = (id: string, employeId: string, date: string, copie: boolean) => {
    const s = shifts.find((x) => x.id === id);
    if (!s || !etabId || (s.employe_id === employeId && s.date === date)) return;
    if (absenceDe(employeId, date)?.statut === "valide") { setErreur("Cette personne est absente ce jour-là."); return; }
    if (shiftsSemaine.some((x) => x.id !== id && x.employe_id === employeId && x.date === date && seChevauchent(x, s))) { setErreur("Ce shift chevauche un autre shift de la même personne."); return; }
    if (copie) {
      void agir(() => supabase.from("shifts").insert({ employe_id: employeId, etablissement_id: etabId, poste_id: s.poste_id, date, heure_debut: s.heure_debut, heure_fin: s.heure_fin, pause_minutes: s.pause_minutes ?? 0, note: s.note, statut: "brouillon" }), "Le shift n'a pas pu être copié.");
    } else {
      void agir(() => supabase.from("shifts").update({ employe_id: employeId, date, poste_id: s.poste_id, statut: "brouillon" }).eq("id", id), "Le shift n'a pas pu être déplacé.");
    }
  };

  const copierSemaineAvant = async () => {
    if (!etabId) return;
    setOccupe(true);
    setErreur(null);
    const ids = new Set(employes.map((e) => e.id));
    const { data, error } = await supabase.from("shifts").select(SHIFT_COLONNES).eq("etablissement_id", etabId).gte("date", ajouterJours(lundi, -7)).lte("date", veille);
    const source = ((data ?? []) as ShiftPlan[]).filter((s) => ids.has(s.employe_id) && absenceDe(s.employe_id, ajouterJours(s.date, 7))?.statut !== "valide");
    if (error || source.length === 0) {
      setErreur(error ? "La semaine précédente n'a pas pu être lue." : "La semaine précédente ne contient aucun shift à copier.");
      setOccupe(false);
      return;
    }
    await agir(() => supabase.from("shifts").insert(source.map((s) => ({ employe_id: s.employe_id, etablissement_id: etabId, poste_id: s.poste_id, date: ajouterJours(s.date, 7), heure_debut: s.heure_debut, heure_fin: s.heure_fin, pause_minutes: s.pause_minutes ?? 0, note: s.note, statut: "brouillon" }))), "La semaine n'a pas pu être copiée.");
  };

  const publier = () => etabId && agir(() => supabase.from("shifts").update({ statut: "publié" }).eq("etablissement_id", etabId).gte("date", lundi).lte("date", dimanche).eq("statut", "brouillon"), "La semaine n'a pas pu être publiée.");

  const allerA = (nouveau: string) => { setLundi(nouveau); setJour(nouveau); };

  if (!etab) return <p style={{ textAlign: "center", color: MUTED, padding: 40 }}>Chargement…</p>;

  /* ── Morceaux d'affichage ── */
  const pastilleEtat = etat === "vide" ? null
    : etat === "publie" ? <span style={pastille(BON)}>Publié</span>
    : <span style={pastille(ATTENTION)}>{etat === "brouillon" ? "Brouillon, non publié" : `${brouillons} modification${brouillons > 1 ? "s" : ""} à publier`}</span>;

  const etiquette = (s: ShiftPlan, l: Ligne, glisser: boolean) => {
    const couleur = couleurShift(s, l);
    const brouillon = s.statut === "brouillon";
    return (
      <button
        key={s.id} type="button" draggable={glisser}
        onDragStart={glisser ? (e: DragEvent) => { e.dataTransfer.setData("text/plain", s.id); e.dataTransfer.effectAllowed = "copyMove"; } : undefined}
        onClick={(e) => { e.stopPropagation(); setEdition({ shift: s, employe_id: s.employe_id, date: s.date }); }}
        title={[formatDuree(heuresNettes(s)), s.note].filter(Boolean).join(" · ")}
        style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 6, width: "100%", boxSizing: "border-box", minWidth: 0, overflow: "hidden", border: `1px ${brouillon ? "dashed" : "solid"} ${BORD}`, borderRadius: 8, background: "#fff", boxShadow: `inset 6px 0 0 ${couleur}`, padding: glisser ? "5px 4px 5px 12px" : "5px 7px 5px 13px", fontFamily: "inherit", fontSize: glisser ? 12 : 12.5, cursor: "pointer", textAlign: "left", color: SOMBRE }}
      >
        <span style={{ fontWeight: 700, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>{hhmm(s.heure_debut)} – {hhmm(s.heure_fin)}</span>
        {!glisser && <span style={{ color: FAIBLE, whiteSpace: "nowrap", fontSize: 11.5 }}>{formatDuree(heuresNettes(s))}</span>}
      </button>
    );
  };

  const pastillesAlerte = (alertes: AlertePlan[]) => alertes.map((a, i) => (
    <span key={i} title={a.detail} style={{ ...pastille(a.type === "repos" ? MAUVAIS : ATTENTION), alignSelf: "flex-start", justifySelf: "start", whiteSpace: "normal", fontSize: 10.5, padding: "2px 6px" }}>{a.libelle}</span>
  ));

  const compteur = (l: Ligne) => {
    const c = l.contratHeures;
    const couleur = c == null ? MUTED : l.heures > c + 0.01 ? ATTENTION : l.heures < c - 0.01 ? MUTED : BON;
    return <span style={{ fontSize: 12.5 }}><b style={{ color: couleur }}>{formatDuree(l.heures)}</b>{c != null && <span style={{ color: MUTED }}> / {formatDuree(c)}</span>}</span>;
  };

  const celluleAbsence = (a: Absence) => (
    <div style={{ borderRadius: 8, padding: "6px 8px", fontSize: 12, fontWeight: 600, color: MUTED, minHeight: 30, background: a.statut === "valide" ? `repeating-linear-gradient(135deg, #f2ede4 0 8px, #e9e2d5 8px 16px)` : "#faf7f1", border: a.statut === "valide" ? "none" : `1px dashed ${BORD}` }}>
      {ABSENCES[a.type] ?? "Absence"}{a.statut === "en_attente" ? " demandé" : ""}
    </div>
  );

  const barreEquipe = (nom: string, liste: Ligne[], arrondie: boolean) => {
    const c = couleurEquipe(nom);
    const h = liste.reduce((t, l) => t + (large ? l.heures : l.shifts.filter((s) => s.date === jour).reduce((x, s) => x + heuresNettes(s), 0)), 0);
    return (
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, minHeight: 44, padding: "0 14px", background: degradeCategorie(c), borderRadius: arrondie ? "14px 14px 0 0" : 0 }}>
        <span style={{ fontFamily: OSWALD, fontWeight: 700, fontSize: 15, textTransform: "uppercase", letterSpacing: "0.04em", color: couleurTexteSur(c) }}>{nom}</span>
        <span style={stylePastilleBarre(c)}>{liste.length} personne{liste.length > 1 ? "s" : ""} · {formatDuree(h)}</span>
      </div>
    );
  };

  const tuiles = (
    <div style={{ display: "grid", gridTemplateColumns: bureau ? "repeat(4, minmax(0, 1fr))" : "repeat(2, minmax(0, 1fr))", gap: bureau ? 12 : 8 }}>
      <Tuile libelle="Heures planifiées" valeur={formatDuree(totalHeures)} sous={totalContrat > 0 ? `pour ${formatDuree(totalContrat)} de contrat` : undefined} couleur={SOMBRE} compacte={!bureau} />
      <Tuile libelle="Alertes" valeur={toutesAlertes.length} sous={toutesAlertes.length === 0 ? "repos, amplitude et durées respectés" : [...new Set(toutesAlertes.map((a) => a.libelle.split(" ")[0].toLowerCase()))].join(", ")} couleur={toutesAlertes.length > 0 ? MAUVAIS : BON} compacte={!bureau} />
      {voirMontants
        ? <Tuile libelle="Coût estimé de l'équipe" valeur={`${Math.round(totalHeures * coutHeure).toLocaleString("fr-FR")} €`} sous="heures planifiées au taux horaire moyen chargé" couleur={SOMBRE} compacte={!bureau} />
        : <Tuile libelle="Personnes planifiées" valeur={visibles.filter((l) => l.shifts.length > 0).length} sous={`sur ${visibles.length}`} couleur={SOMBRE} compacte={!bureau} />}
      <Tuile libelle="Absences" valeur={`${joursAbsence} jour${joursAbsence > 1 ? "s" : ""}`} sous={joursAbsence === 0 ? "aucune absence validée cette semaine" : "congés et absences validés"} couleur={SOMBRE} compacte={!bureau} />
    </div>
  );

  /* ── Grille (grand écran) ── */
  const grille = (
    <div style={CADRE}>
      <table style={{ borderCollapse: "collapse", width: "100%", tableLayout: "fixed" }}>
        <colgroup><col style={{ width: 168 }} />{jours.map((j) => <col key={j} />)}</colgroup>
        <thead>
          <tr>
            <th style={TH}>Équipe</th>
            {jours.map((j) => (
              <th key={j} style={{ ...TH, color: j === aujourdhui() ? SOMBRE : fermes.has(jourSemaine(j)) ? FAIBLE : MUTED }}>{JOURS_COURTS[jourSemaine(j)]} {numeroJour(j)}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {groupes.map((g) => [
            <tr key={`b-${g.nom}`}><td colSpan={8} style={{ padding: 0 }}>{barreEquipe(g.nom, g.lignes, false)}</td></tr>,
            ...g.lignes.map((l) => (
              <tr key={l.employe.id}>
                <td style={{ padding: "10px 12px", borderBottom: `1px solid ${BORD_LIGNE}`, verticalAlign: "top" }}>
                  <div style={{ fontWeight: 700, fontSize: 14, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{l.employe.prenom}</div>
                  <div style={{ fontSize: 12, color: MUTED, display: "flex", alignItems: "center", gap: 5, margin: "1px 0 3px" }}>
                    <span style={{ width: 8, height: 8, borderRadius: "50%", background: l.poste?.couleur ?? couleurEquipe(l.equipe), flexShrink: 0 }} />
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{l.poste ? sansEmoji(l.poste.nom) : "Sans poste"}</span>
                  </div>
                  {compteur(l)}
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 4 }}>{pastillesAlerte(l.alertes.filter((a) => a.type === "semaine"))}</div>
                </td>
                {jours.map((j) => {
                  const cle = `${l.employe.id}|${j}`;
                  const duJour = l.shifts.filter((s) => s.date === j);
                  const absence = absenceDe(l.employe.id, j);
                  const bloque = absence?.statut === "valide";
                  return (
                    <td
                      key={j}
                      onClick={bloque ? undefined : () => setEdition({ shift: null, employe_id: l.employe.id, date: j })}
                      onDragOver={bloque ? undefined : (e) => { e.preventDefault(); setSurvol(cle); }}
                      onDragLeave={() => setSurvol((s) => (s === cle ? null : s))}
                      onDrop={bloque ? undefined : (e) => { e.preventDefault(); setSurvol(null); deplacer(e.dataTransfer.getData("text/plain"), l.employe.id, j, e.altKey || e.ctrlKey); }}
                      onMouseEnter={() => setSurvol(cle)} onMouseLeave={() => setSurvol((s) => (s === cle ? null : s))}
                      style={{ padding: 5, borderBottom: `1px solid ${BORD_LIGNE}`, borderLeft: `1px solid ${BORD_LIGNE}`, verticalAlign: "top", overflow: "hidden", cursor: bloque ? "default" : "pointer", background: survol === cle && !bloque ? FOND_SURVOL : "transparent", height: 72 }}
                    >
                      <div style={{ display: "grid", gap: 4, gridTemplateColumns: "minmax(0, 1fr)" }}>
                        {absence && celluleAbsence(absence)}
                        {duJour.map((s) => etiquette(s, l, true))}
                        {pastillesAlerte(l.alertes.filter((a) => a.date === j && a.type !== "semaine"))}
                        {duJour.length === 0 && !absence && (
                          <div style={{ textAlign: "center", color: FAIBLE, fontSize: fermes.has(jourSemaine(j)) ? 10.5 : 16, letterSpacing: fermes.has(jourSemaine(j)) ? ".08em" : 0, textTransform: "uppercase", paddingTop: 20 }}>
                            {survol === cle ? "+" : fermes.has(jourSemaine(j)) ? "Fermé" : ""}
                          </div>
                        )}
                      </div>
                    </td>
                  );
                })}
              </tr>
            )),
          ])}
          <tr>
            <td style={{ ...TH, borderBottom: "none" }}>Heures du jour</td>
            {jours.map((j) => <td key={j} style={{ padding: "8px 10px", background: "#faf7f1", borderLeft: `1px solid ${BORD_LIGNE}`, fontFamily: OSWALD, fontWeight: 700, fontSize: 16 }}>{heuresJour(j) > 0 ? formatDuree(heuresJour(j)) : "–"}</td>)}
          </tr>
        </tbody>
      </table>
    </div>
  );

  /* ── Un jour à la fois (téléphone, tablette) ── */
  const vueJour = (
    <div style={{ display: "grid", gap: 12 }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, minmax(0, 1fr))", gap: 5 }}>
        {jours.map((j) => (
          <button key={j} type="button" onClick={() => setJour(j)} aria-pressed={j === jour} style={{ ...filtre(j === jour), borderRadius: 12, padding: "6px 0", display: "grid", gap: 1, justifyItems: "center", minHeight: 52 }}>
            <span style={{ fontSize: 11, color: fermes.has(jourSemaine(j)) ? FAIBLE : MUTED, fontWeight: 400 }}>{JOURS_COURTS[jourSemaine(j)].replace(".", "")}</span>
            <span style={{ fontFamily: OSWALD, fontWeight: 700, fontSize: 18 }}>{numeroJour(j)}</span>
          </button>
        ))}
      </div>
      {groupes.map((g) => (
        <div key={g.nom}>
          {barreEquipe(g.nom, g.lignes, true)}
          <div style={{ ...CADRE, borderTop: "none", borderRadius: "0 0 14px 14px" }}>
            {g.lignes.map((l, i) => {
              const duJour = l.shifts.filter((s) => s.date === jour);
              const absence = absenceDe(l.employe.id, jour);
              return (
                <div key={l.employe.id} style={{ display: "flex", gap: 10, alignItems: "flex-start", padding: "10px 12px 10px 16px", borderTop: i ? `1px solid ${BORD_LIGNE}` : "none", boxShadow: `inset 6px 0 0 ${l.poste?.couleur ?? couleurEquipe(l.equipe)}` }}>
                  <div style={{ flex: 1, minWidth: 0, display: "grid", gap: 2 }}>
                    <span style={{ fontWeight: 700, fontSize: 15 }}>{l.employe.prenom}</span>
                    <span style={{ fontSize: 12.5, color: MUTED }}>{l.poste ? sansEmoji(l.poste.nom) : "Sans poste"} · {compteur(l)}</span>
                    <span style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>{pastillesAlerte(l.alertes.filter((a) => a.date === jour || a.type === "semaine"))}</span>
                  </div>
                  <div style={{ width: 172, flexShrink: 0, display: "grid", gap: 4 }}>
                    {absence && celluleAbsence(absence)}
                    {duJour.map((s) => etiquette(s, l, false))}
                    {absence?.statut !== "valide" && (
                      <button type="button" onClick={() => setEdition({ shift: null, employe_id: l.employe.id, date: jour })} aria-label={`Ajouter un shift à ${l.employe.prenom}`} style={{ ...BTN, borderStyle: "dashed", color: MUTED, padding: "4px 0", textAlign: "center" }}>+ Ajouter</button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ))}
      <p style={{ margin: 0, fontSize: 12.5, color: MUTED, textAlign: "center" }}>{JOURS_LONGS[jourSemaine(jour)]} {numeroJour(jour)} {nomMois(jour)} : {formatDuree(heuresJour(jour))} planifiées{fermes.has(jourSemaine(jour)) ? " · jour de fermeture" : ""}</p>
    </div>
  );

  return (
    <div style={{ maxWidth: 1400, margin: "0 auto", padding: bureau ? "18px 28px 40px" : "12px 14px 32px", display: "grid", gap: bureau ? 16 : 12 }}>
      <div>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          <h1 style={h1(bureau)}>Planning</h1>
          {pastilleEtat}
        </div>
        <p style={{ margin: "2px 0 0", fontSize: 13, color: MUTED }}>{etab.nom} · semaine {numeroSemaine(lundi)} · {titrePeriode(lundi)}</p>
      </div>

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <button type="button" style={BTN} onClick={() => allerA(ajouterJours(lundi, -7))} aria-label="Semaine précédente">‹</button>
        <button type="button" style={filtre(lundi === lundiDe(aujourdhui()))} onClick={() => { setLundi(lundiDe(aujourdhui())); setJour(aujourdhui()); }}>{lundi === lundiDe(aujourdhui()) ? "Cette semaine" : `Semaine ${numeroSemaine(lundi)}`}</button>
        <button type="button" style={BTN} onClick={() => allerA(ajouterJours(lundi, 7))} aria-label="Semaine suivante">›</button>
        {equipes.length > 1 && (
          <span role="group" aria-label="Filtrer par équipe" style={{ display: "flex", gap: 6, flexWrap: "wrap", marginLeft: bureau ? 8 : 0 }}>
            <button type="button" style={filtre(equipe === null)} onClick={() => setEquipe(null)}>Toutes</button>
            {equipes.map((n) => <button key={n} type="button" style={filtre(equipe === n)} onClick={() => setEquipe(equipe === n ? null : n)}>{n}</button>)}
          </span>
        )}
        <span style={{ flex: 1 }} />
        <Link href="/rh/planning/configuration" style={{ ...BTN, textDecoration: "none", color: SOMBRE }}>Configurer</Link>
        <button type="button" style={{ ...BTN, opacity: etat === "vide" && !occupe ? 1 : 0.5 }} disabled={etat !== "vide" || occupe} onClick={copierSemaineAvant} title={etat === "vide" ? undefined : "Possible seulement sur une semaine vide"}>Copier la semaine d’avant</button>
        <button type="button" disabled={brouillons === 0 || occupe} onClick={() => void publier()} style={{ ...BTN, background: ACCENT, borderColor: ACCENT, color: "#fff", fontWeight: 700, opacity: brouillons === 0 || occupe ? 0.5 : 1 }}>{etat === "modifie" ? "Publier les modifications" : "Publier la semaine"}</button>
      </div>

      {erreur && <div role="alert" style={{ ...CADRE, boxShadow: `inset 6px 0 0 ${MAUVAIS}`, padding: "10px 14px 10px 18px", fontSize: 13, display: "flex", justifyContent: "space-between", gap: 10 }}><span>{erreur}</span><button type="button" onClick={() => setErreur(null)} style={{ border: "none", background: "none", color: MUTED, cursor: "pointer", fontFamily: "inherit" }}>Fermer</button></div>}

      {tuiles}

      {chargement ? <p style={{ textAlign: "center", color: MUTED, padding: 30 }}>Chargement du planning…</p>
        : visibles.length === 0 ? <div style={CADRE}><EtatVide titre="Personne à planifier" texte="Aucun employé actif n'est rattaché à cet établissement, ou tous sont masqués du planning." /></div>
        : large ? grille : vueJour}

      {!chargement && visibles.length > 0 && (
        <p style={{ margin: 0, fontSize: 12, color: MUTED, lineHeight: 1.6 }}>
          Bord en pointillé : shift en brouillon, pas encore publié.{large ? " Glisser un shift pour le déplacer, avec la touche Alt pour le copier." : ""}
        </p>
      )}

      {edition && (
        <ShiftModal
          edition={edition}
          employe={employes.find((e) => e.id === edition.employe_id) ?? null}
          postes={postes.filter((p) => p.type === "etiquette" && (p.actif || p.id === edition.shift?.poste_id))}
          equipe={lignes.find((l) => l.employe.id === edition.employe_id)?.equipe ?? null}
          etiquetteDefaut={derniereEtiquette(edition.employe_id)}
          shiftsTypes={shiftsTypes}
          autres={shiftsSemaine.filter((s) => s.employe_id === edition.employe_id && s.date === edition.date && s.id !== edition.shift?.id)}
          reglage={etab as unknown as Parameters<typeof pauseProposee>[2]}
          occupe={occupe}
          onFermer={() => setEdition(null)}
          onEnregistrer={async (v) => {
            const ok = edition.shift
              ? await agir(() => supabase.from("shifts").update({ ...v, statut: "brouillon" }).eq("id", edition.shift!.id), "Le shift n'a pas pu être enregistré.")
              : await agir(() => supabase.from("shifts").insert({ ...v, employe_id: edition.employe_id, etablissement_id: etab.id, date: edition.date, statut: "brouillon" }), "Le shift n'a pas pu être créé.");
            if (ok) setEdition(null);
          }}
          onSupprimer={async () => {
            if (await agir(() => supabase.from("shifts").delete().eq("id", edition.shift!.id), "Le shift n'a pas pu être supprimé.")) setEdition(null);
          }}
        />
      )}
    </div>
  );
}

/* ── Fenêtre de création et de modification d'un shift ── */

type Valeurs = { heure_debut: string; heure_fin: string; pause_minutes: number; poste_id: string | null; note: string | null };

function ShiftModal({ edition, employe, postes, equipe, etiquetteDefaut, shiftsTypes, autres, reglage, occupe, onFermer, onEnregistrer, onSupprimer }: {
  edition: Edition;
  employe: Employe | null;
  postes: Poste[];
  equipe: string | null;
  etiquetteDefaut: string;
  shiftsTypes: ShiftType[];
  autres: ShiftPlan[];
  reglage: Parameters<typeof pauseProposee>[2];
  occupe: boolean;
  onFermer: () => void;
  onEnregistrer: (v: Valeurs) => void;
  onSupprimer: () => void;
}) {
  const s = edition.shift;
  const soir = !s && autres.some((a) => hhmm(a.heure_debut) < "15:00");
  const [debut, setDebut] = useState(s ? hhmm(s.heure_debut) : soir ? "18:00" : "10:00");
  const [fin, setFin] = useState(s ? hhmm(s.heure_fin) : soir ? "23:00" : "14:30");
  const [pause, setPause] = useState<number | null>(s ? s.pause_minutes ?? 0 : null);
  const [posteId, setPosteId] = useState<string>(s ? s.poste_id ?? "" : etiquetteDefaut);
  const [note, setNote] = useState(s?.note ?? "");

  useEffect(() => {
    const touche = (e: KeyboardEvent) => { if (e.key === "Escape") onFermer(); };
    window.addEventListener("keydown", touche);
    return () => window.removeEventListener("keydown", touche);
  }, [onFermer]);

  const valide = /^\d{2}:\d{2}$/.test(debut) && /^\d{2}:\d{2}$/.test(fin) && debut !== fin;
  const pauseRetenue = pause ?? (valide ? pauseProposee(debut, fin, reglage) : 0);
  const chevauche = valide && autres.some((a) => seChevauchent(a, { heure_debut: debut, heure_fin: fin }));
  const pauseTropLongue = valide && pauseRetenue >= dureeBruteMinutes(debut, fin);
  const net = valide ? Math.max(0, dureeBruteMinutes(debut, fin) - pauseRetenue) / 60 : 0;
  const probleme = !valide ? "Indique une heure de début et une heure de fin différentes." : chevauche ? "Ce créneau chevauche un autre shift de la même personne ce jour-là." : pauseTropLongue ? "La pause est aussi longue que le shift." : null;
  const date = `${JOURS_LONGS[jourSemaine(edition.date)]} ${numeroJour(edition.date)} ${nomMois(edition.date)}`;
  const libelle: CSSProperties = { ...INTERTITRE, display: "grid", gap: 5 };
  const choix = [...postes].sort((a, b) => Number(b.equipe === equipe) - Number(a.equipe === equipe) || a.equipe.localeCompare(b.equipe, "fr") || sansEmoji(a.nom).localeCompare(sansEmoji(b.nom), "fr"));
  const raccourcis = shiftsTypes.filter((t) => !t.equipe || t.equipe === equipe);

  return (
    <div onClick={onFermer} style={{ position: "fixed", inset: 0, background: "rgba(26,26,26,0.45)", zIndex: 1000, display: "grid", placeItems: "center", padding: 14 }}>
      <div role="dialog" aria-modal="true" aria-label={s ? "Modifier le shift" : "Nouveau shift"} onClick={(e) => e.stopPropagation()} style={{ background: "#fff", borderRadius: 16, boxShadow: "0 18px 50px rgba(0,0,0,0.25)", width: "100%", maxWidth: 420, padding: 20, display: "grid", gap: 14 }}>
        <div>
          <div style={{ fontFamily: OSWALD, fontWeight: 700, fontSize: 20, textTransform: "uppercase" }}>{s ? "Modifier le shift" : "Nouveau shift"}</div>
          <div style={{ fontSize: 13, color: MUTED }}>{employe?.prenom ?? "Employé"} · {date}</div>
        </div>
        {raccourcis.length > 0 && (
          <div role="group" aria-label="Shifts types" style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {raccourcis.map((t, i) => <button key={i} type="button" onClick={() => { setDebut(t.debut); setFin(t.fin); setPause(null); }} style={filtre(debut === t.debut && fin === t.fin)}>{t.nom} <span style={{ color: MUTED, fontWeight: 400 }}>{t.debut} – {t.fin}</span></button>)}
          </div>
        )}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 10 }}>
          <label style={libelle}>Début<input type="time" value={debut} onChange={(e) => setDebut(e.target.value)} style={{ ...CHAMP, width: "100%", boxSizing: "border-box" }} /></label>
          <label style={libelle}>Fin<input type="time" value={fin} onChange={(e) => setFin(e.target.value)} style={{ ...CHAMP, width: "100%", boxSizing: "border-box" }} /></label>
          <label style={libelle}>Pause (min)<input type="number" min={0} step={5} value={pauseRetenue} onChange={(e) => setPause(Math.max(0, Number(e.target.value) || 0))} style={{ ...CHAMP, width: "100%", boxSizing: "border-box" }} /></label>
        </div>
        <label style={libelle}>Étiquette
          <select value={posteId} onChange={(e) => setPosteId(e.target.value)} style={{ ...CHAMP, width: "100%", boxSizing: "border-box" }}>
            <option value="">Sans étiquette</option>
            {choix.map((p) => <option key={p.id} value={p.id}>{p.equipe} · {sansEmoji(p.nom)}</option>)}
          </select>
        </label>
        <label style={libelle}>Note (facultatif)<input type="text" value={note} onChange={(e) => setNote(e.target.value)} maxLength={140} style={{ ...CHAMP, width: "100%", boxSizing: "border-box" }} /></label>
        <div style={{ fontSize: 13, color: probleme ? MAUVAIS : MUTED, background: probleme ? alpha(MAUVAIS, 0.08) : "#faf7f1", borderRadius: 10, padding: "8px 12px" }}>
          {probleme ?? <>Durée payée : <b style={{ color: SOMBRE }}>{formatDuree(net)}</b>{fin < debut ? " · se termine le lendemain" : ""}</>}
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          {s && <button type="button" onClick={onSupprimer} disabled={occupe} style={{ border: "none", background: "none", color: MAUVAIS, fontWeight: 700, fontSize: 13, cursor: "pointer", fontFamily: "inherit", padding: "6px 4px" }}>Supprimer</button>}
          <span style={{ flex: 1 }} />
          <button type="button" onClick={onFermer} style={BTN}>Annuler</button>
          <button type="button" disabled={!!probleme || occupe} onClick={() => onEnregistrer({ heure_debut: debut, heure_fin: fin, pause_minutes: pauseRetenue, poste_id: posteId || null, note: note.trim() || null })} style={{ ...BTN, background: ACCENT, borderColor: ACCENT, color: "#fff", fontWeight: 700, opacity: probleme || occupe ? 0.5 : 1 }}>Enregistrer</button>
        </div>
      </div>
    </div>
  );
}
