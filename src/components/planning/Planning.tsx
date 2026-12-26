"use client";

import { useCallback, useEffect, useMemo, useState, type CSSProperties, type DragEvent } from "react";
import { BandeBudget } from "@/components/planning/BandeBudget";
import { ConseilEffectif } from "@/components/planning/ConseilEffectif";
import Link from "next/link";
import { supabase } from "@/lib/supabaseClient";
import { fetchApi } from "@/lib/fetchApi";
import { useEtablissement } from "@/lib/EtablissementContext";
import { useProfile } from "@/lib/ProfileContext";
import { gereesDuCompte, peutGerer, phraseGerees } from "@/lib/planning/equipesGerees";
import { useBureau, useLarge } from "@/hooks/useBureau";
import { useReglageDemande } from "@/hooks/useReglageDemande";
import { useVoirMontants } from "@/lib/useVoirMontants";
import { Tuile } from "@/components/ui/Tuile";
import { EtatVide } from "@/components/ui/EtatVide";
import { VoletDroit } from "@/components/produits/BaseProduits";
import PublicationSemaines from "@/components/planning/PublicationSemaines";
import { ACCENT, ATTENTION, BON, BORD, BORD_LIGNE, BTN, CADRE, CHAMP, FAIBLE, FOND_SURVOL, INFO, INTERTITRE, MAUVAIS, MUTED, OSWALD, SOMBRE, TH, alpha, filtre, h1, pastille } from "@/components/ui/charte";
import { couleurTexteSur, degradeCategorie, stylePastilleBarre } from "@/lib/styleCategories";
import type { ContratInput } from "@/hooks/useConventionLegale";
import { loadEtabParam, saveEtabParam } from "@/lib/etabParams";
import { CLE_ORDRE, deplacerDansOrdre, libelleJours, normaliserOrdre, segmentsAbsence, trierSelonOrdre } from "@/lib/planning/grille";
import { CLE_POINTEUSE, normaliserPointeuse } from "@/lib/planning/controle";
import { INDISPO_COLONNES, gene, indisposDuJour, plageIndispo, type Indisponibilite } from "@/lib/planning/indisponibilites";
import { NotesJour } from "@/components/planning/NotesJour";
import { ArrowUpDown, BarChart3, CalendarOff, Check, ChevronDown, ChevronUp, Copy, MoreHorizontal, Move, Settings, SlidersHorizontal, Star, Trash2, UserPlus, Utensils } from "lucide-react";
import { AffichageJour, AlertesEtPublication, FicheShift, type OptionsAffichage } from "@/components/planning/VoletsMobile";
import { APourvoir } from "@/components/planning/APourvoir";
import { EchangesAValider } from "@/components/planning/Echanges";
import { EffectifsJour, type GroupeEffectifs } from "@/components/planning/EffectifsJour";
import { FriseJour, type GroupeFrise } from "@/components/planning/FriseJour";
import { PlanningMois } from "@/components/planning/PlanningMois";
import { correspondRecherche } from "@/lib/planning/recherche";
import { CLE_EQUIPES_PERSONNES, equipeDansEtablissement, hachures, normaliserEquipesPersonnes, type EquipesPersonnes } from "@/lib/planning/equipesPersonnes";
import { VueEtiquettes, type CibleEtiquette } from "@/components/planning/VueEtiquettes";
import { vueEtiquettes } from "@/lib/planning/vueEtiquettes";
import { bornesService, pausesApres, type ModeGlisse } from "@/lib/planning/frise";
import { estHebdo, ALERTES_DEFAUT, CLE_ALERTES, normaliserAlertes, type ReglesAlertes } from "@/lib/planning/alertes";
import { etiquetteProposee, etiquettesPour, nomEtiquettePropre, problemeNomEtiquette } from "@/lib/planning/etiquettes";
import { CLE_HORAIRES, CLE_SHIFTS_TYPES, PALETTE, favorisPour, joursFermes, normaliserHoraires, normaliserShiftsTypes, type ShiftType } from "@/lib/planning/config";
import { AbsenceModal, type AbsenceEdition, type AbsenceLigne } from "./AbsenceModal";
import { ComparaisonCombo } from "./ComparaisonCombo";
import { SemainesFavorites } from "./SemainesFavorites";
import { CLE_SEMAINES_FAVORITES, appliquerSemaine, normaliserSemainesFavorites, semaineDepuisShifts, type SemaineFavorite } from "@/lib/planning/semainesFavorites";
import type { Comparaison } from "@/lib/planning/comparaisonCombo";
import { heuresAbsenceSemaine, libelleAbsence as libelleLongAbsence, libelleCourtAbsence } from "@/lib/planning/absences";
import { NATURES_REPAS, avecDuree, dureePause, minutesPauses, normaliserPauses, normaliserRepas, pauseProposeeAuMilieu, problemePauses, resumeRepas, type Pause } from "@/lib/planning/pauses";
import { ecartContrat, estTri, fonce, initiales, nomComplet, teinte, trierCartes, type Ecart, type Tri } from "@/lib/planning/affichage";
import {
  ajouterJours, bilanPersonne, dureeBruteMinutes, etatSemaine, formatDuree, hhmm, jourSemaine, joursSemaine, lundiDe,
  ecartReelMinutes, formatEcartMinutes, heuresComptees, numeroSemaine, pauseProposee, seChevauchent, type AlertePlan, type ShiftPlan,
  signatureValidation,
} from "@/lib/planning/semaine";

/**
 * Planning de la semaine (étape 1 du module Planning, 17/12/2026) : une ligne par personne, une colonne
 * par jour, regroupé par équipe. Grille sur grand écran, un jour à la fois sur téléphone et tablette.
 * Les shifts restent en brouillon tant que la semaine n'est pas publiée.
 * Style inspiré de Combo (18/12/2026), limité au planning : cartes teintées à la couleur de l'étiquette,
 * écart au contrat en pastille, publication équipe par équipe.
 */

type Employe = { id: string; prenom: string; nom: string; poste_id: string | null; equipes_access: string[] | null; affichage_planning: boolean | null };
type Poste = { id: string; nom: string; equipe: string; couleur: string; type: "metier" | "etiquette"; actif: boolean; employes_ids?: string[] | null };
type Equipe = { nom: string; couleur: string | null; ordre: number };
type Contrat = { employe_id: string; type: string; heures_semaine: number; jours_semaine: number | null; date_debut: string; mesure_temps?: string | null };
type Absence = AbsenceLigne;
type Edition = { shift: ShiftPlan | null; employe_id: string; date: string };
type Ligne = { renfort?: string; employe: Employe; nom: string; poste: Poste | null; equipe: string; contratHeures: number | null; forfait: boolean; joursContrat: number | null; heures: number; alertes: AlertePlan[]; shifts: ShiftPlan[] };
type Vue = "jour" | "semaine" | "mois" | "etiquettes";
const VUES: { cle: Vue; libelle: string }[] = [{ cle: "jour", libelle: "Jour" }, { cle: "semaine", libelle: "Semaine" }, { cle: "mois", libelle: "Mois" }, { cle: "etiquettes", libelle: "Étiquettes" }];
const estVue = (v: string | null): v is Vue => VUES.some((x) => x.cle === v);

const COULEUR_EQUIPE_DEFAUT = "#6667AB";
const SHIFT_COLONNES = "id, employe_id, poste_id, date, heure_debut, heure_fin, pause_minutes, note, statut, source, heures_reelles_debut, heures_reelles_fin, pause_reelle_minutes, pauses, repas, valide_par_nom, valide_le";
const CLE_VUE = "planning_vue";
const CLE_TRI = "planning_tri";
const CLE_OPTIONS = "planning_affichage";
const TON: Record<Ecart["ton"], string> = { ok: BON, moins: ATTENTION, plus: MAUVAIS };
const lireLocal = (cle: string): string | null => { try { return typeof window === "undefined" ? null : window.localStorage.getItem(cle); } catch { return null; } };
const ecrireLocal = (cle: string, v: string) => { try { window.localStorage.setItem(cle, v); } catch { /* stockage indisponible */ } };
const JOURS_COURTS = ["dim.", "lun.", "mar.", "mer.", "jeu.", "ven.", "sam."];
// Barre du planning (23/12/2026) : les actions secondaires sont des icônes rondes, le reste est dans le menu « … »
const ICONE_BARRE: CSSProperties = { width: 38, height: 38, padding: 0, boxSizing: "border-box", display: "inline-grid", placeItems: "center", borderRadius: 19, border: `1px solid ${BORD}`, background: "#fff", color: SOMBRE, cursor: "pointer", flexShrink: 0 };
const ICONE_ACTIVE: CSSProperties = { borderColor: ACCENT, background: "#f5e9e2", color: ACCENT };
const LIGNE_MENU: CSSProperties = { display: "block", width: "100%", textAlign: "left", padding: "9px 10px", border: "none", background: "none", fontFamily: "inherit", fontSize: 13.5, color: SOMBRE, cursor: "pointer" };
const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const JOURS_LONGS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];

/** « 08:45:00 » → « 8h45 », « 14:00 » → « 14h » : l'écriture courte des cases de la grille */
const hCourt = (t: string | null | undefined) => { const [h, m] = (t ?? "").split(":"); return h ? `${Number(h)}h${m && m !== "00" ? m : ""}` : ""; };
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
  const [recherche, setRecherche] = useState("");
  // Équipe choisie pour chacun dans cet établissement, et services faits dans un autre établissement (affichés hachurés)
  const [equipesPersonnes, setEquipesPersonnes] = useState<EquipesPersonnes>({});
  const [ailleursServices, setAilleursServices] = useState<{ id: string; employe_id: string; date: string; heure_debut: string; heure_fin: string; etab: string; couleur: string }[]>([]);
  // Ordre des personnes choisi par le responsable, et personnes d'un autre établissement ajoutées en renfort
  const [ordre, setOrdre] = useState<string[]>([]);
  const [modeOrdre, setModeOrdre] = useState(false);
  const [alerteVue, setAlerteVue] = useState<string | null>(null);
  // Service en cours de glisser : la case survolée propose Déplacer ou Dupliquer, et une zone Supprimer apparaît en bas
  const [glisse, setGlisse] = useState<string | null>(null);
  const [menuBarre, setMenuBarreBrut] = useState(false);
  // Le menu se place sous son bouton sans sortir de l'écran (le bouton peut être à gauche sur téléphone)
  const [posMenu, setPosMenu] = useState<{ top: number; left: number }>({ top: 0, left: 0 });
  const setMenuBarre = useCallback((v: boolean) => setMenuBarreBrut(v), []);
  // Bande des shifts favoris, à glisser sur une case (l'étoile de la barre)
  const [bandeFavoris, setBandeFavoris] = useState(false);
  const [bandeBudget, setBandeBudget] = useState(false);
  const [detailAlertes, setDetailAlertes] = useState(false);
  useEffect(() => {
    if (!menuBarre) return;
    const fermer = () => setMenuBarre(false);
    window.addEventListener("click", fermer);
    window.addEventListener("scroll", fermer, true);
    return () => { window.removeEventListener("click", fermer); window.removeEventListener("scroll", fermer, true); };
  }, [menuBarre, setMenuBarre]);
  // Encadré au survol d'un service : étiquette, jour, horaires, pause, repas, note
  const [apercu, setApercu] = useState<{ id: string; x: number; y: number; gauche: boolean } | null>(null);
  const [zone, setZone] = useState<string | null>(null);
  useEffect(() => {
    if (!alerteVue) return;
    const fermer = () => setAlerteVue(null);
    window.addEventListener("click", fermer);
    return () => window.removeEventListener("click", fermer);
  }, [alerteVue]);
  const [ailleurs, setAilleurs] = useState<(Employe & { etablissement_id: string | null; origine: string; equipeOrigine: string | null })[]>([]);
  const [invites, setInvites] = useState<Record<string, { id: string; equipe: string }[]>>({});
  const [ajoutRenfort, setAjoutRenfort] = useState<{ id: string; equipe: string } | null>(null);
  const [employes, setEmployes] = useState<Employe[]>([]);
  const [postes, setPostes] = useState<Poste[]>([]);
  const [equipesConfig, setEquipesConfig] = useState<Equipe[]>([]);
  const [fermesConfig, setFermesConfig] = useState<number[] | null>(null);
  const [shiftsTypes, setShiftsTypes] = useState<ShiftType[]>([]);
  const [semainesFav, setSemainesFav] = useState<SemaineFavorite[]>([]);
  const [voletSemaines, setVoletSemaines] = useState(false);
  const [contrats, setContrats] = useState<Contrat[]>([]);
  const [shifts, setShifts] = useState<ShiftPlan[]>([]);
  const [absences, setAbsences] = useState<Absence[]>([]);
  const [semaineChargee, setSemaineChargee] = useState<string | null>(null);
  const [regles, setRegles] = useState<ReglesAlertes>(ALERTES_DEFAUT);
  const [repasDefaut, setRepasDefaut] = useState(false);
  const [debutSoir, setDebutSoir] = useState(16);
  const [indispos, setIndispos] = useState<Indisponibilite[]>([]);
  const [erreur, setErreur] = useState<string | null>(null);
  const { isGroupAdmin } = useProfile();
  const [forcage, setForcage] = useState<{ ids: string[] | null; message: string; texte: string; alertes: string[] } | null>(null);
  // Équipes que ce responsable gère (null = toutes) : les autres sont en lecture seule, et la base applique la même règle
  const [gerees, setGerees] = useState<string[] | null>(null);
  useEffect(() => {
    (async () => {
      if (isGroupAdmin) { setGerees(null); return; }
      const { data: u } = await supabase.auth.getUser();
      if (!u.user) return;
      const { data } = await supabase.from("employes").select("equipes_gerees").eq("auth_user_id", u.user.id);
      setGerees(gereesDuCompte((data ?? []) as { equipes_gerees?: unknown }[]));
    })();
  }, [isGroupAdmin]);
  const [info, setInfo] = useState<string | null>(null);
  const [comparaison, setComparaison] = useState<Comparaison | null>(null);
  const [edition, setEditionBrut] = useState<Edition | null>(null);
  const [editionAbsence, setEditionAbsenceBrut] = useState<AbsenceEdition | null>(null);
  const [menuPlus, setMenuPlus] = useState(false);
  // Téléphone et tablette : fiche d'un service, équipes repliées, options d'affichage, alertes et publication
  const [fiche, setFiche] = useState<ShiftPlan | null>(null);
  const [replies, setReplies] = useState<ReadonlySet<string>>(new Set());
  const [options, setOptions] = useState<OptionsAffichage>(() => { try { const o = JSON.parse(lireLocal(CLE_OPTIONS) ?? "{}") as Partial<OptionsAffichage>; return { grouper: o.grouper !== false, absences: o.absences !== false, aPourvoir: o.aPourvoir !== false }; } catch { return { grouper: true, absences: true, aPourvoir: true }; } });
  const [voletAffichage, setVoletAffichage] = useState(false);
  const [voletPlus, setVoletPlus] = useState(false);
  const [voletPublication, setVoletPublication] = useState(false);
  const [occupe, setOccupe] = useState(false);
  const [survol, setSurvol] = useState<string | null>(null);
  const [vue, setVue] = useState<Vue>(() => {
    // La dernière vue choisie sur cet appareil ; sinon la semaine sur grand écran (comme Combo), le jour ailleurs
    const v = lireLocal(CLE_VUE);
    if (estVue(v)) return v;
    return typeof window !== "undefined" && window.matchMedia("(min-width: 1100px)").matches ? "semaine" : "jour";
  });
  const [tri, setTri] = useState<Tri>(() => { const v = lireLocal(CLE_TRI); return estTri(v) ? v : "heure"; });
  const [ouvert, setOuvert] = useState<string | null>(null);

  // Paramètres : ?reglage=affichage, ordre ou semaines ouvre le réglage dès l'arrivée
  const demandeAffichage = useReglageDemande("affichage");
  const demandeOrdre = useReglageDemande("ordre");
  const demandeSemaines = useReglageDemande("semaines");
  // Les options d'affichage n'existent qu'en vue Jour, hors grand écran
  if (demandeAffichage.aOuvrir) { demandeAffichage.vu(); if (!large) { setVue("jour"); setVoletAffichage(true); } }
  // L'ordre des personnes ne se change que sur la grille du grand écran
  if (demandeOrdre.aOuvrir) { demandeOrdre.vu(); if (large) setModeOrdre(true); }
  if (demandeSemaines.aOuvrir) { demandeSemaines.vu(); setVoletSemaines(true); }

  const jours = useMemo(() => joursSemaine(lundi), [lundi]);
  const veille = ajouterJours(lundi, -1);
  // Huit jours avant le lundi : assez pour compter jusqu'à 9 jours travaillés d'affilée (plafond réglable jusqu'à 8)
  const debutAvant = ajouterJours(lundi, -8);
  const dimanche = jours[6];
  const etabId = etab?.id ?? null;

  // ?lundi=AAAA-MM-JJ ouvre cette semaine, ?vue=mois (ou jour, semaine, etiquettes) ouvre cette vue.
  useEffect(() => { (async () => {
    const q = new URLSearchParams(window.location.search), v = q.get("lundi"), w = q.get("vue");
    await Promise.resolve();
    if (v && /^\d{4}-\d{2}-\d{2}$/.test(v)) { setLundi(lundiDe(v)); setJour(v); }
    if (estVue(w)) setVue(w);
  })(); }, []);

  /* ── Chargement ── */
  useEffect(() => {
    if (!etabId) return;
    let annule = false;
    (async () => {
      const [e, p, q, h, t] = await Promise.all([
        supabase.from("employes").select("id, prenom, nom, poste_id, equipes_access, affichage_planning").contains("etablissements_ids", [etabId]).eq("actif", true).order("prenom"),
        supabase.from("postes").select("id, nom, equipe, couleur, type, actif, employes_ids").eq("etablissement_id", etabId),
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
      setSemainesFav(normaliserSemainesFavorites(await loadEtabParam<unknown>(etabId, CLE_SEMAINES_FAVORITES)));
      setRegles(normaliserAlertes(await loadEtabParam<unknown>(etabId, CLE_ALERTES)));
      const pointeuse = normaliserPointeuse(await loadEtabParam<unknown>(etabId, CLE_POINTEUSE));
      setRepasDefaut(pointeuse.repasDefaut);
      setDebutSoir(pointeuse.debutSoir);
      setOrdre(normaliserOrdre(await loadEtabParam<unknown>(etabId, CLE_ORDRE)));
      setEquipesPersonnes(normaliserEquipesPersonnes(await loadEtabParam<unknown>(etabId, CLE_EQUIPES_PERSONNES)));
      // Les personnes des autres établissements, qu'on peut ajouter en renfort sur une semaine
      const [autres, noms] = await Promise.all([
        supabase.from("employes").select("id, prenom, nom, poste_id, equipes_access, affichage_planning, etablissement_id, postes(equipe)").eq("actif", true).not("etablissements_ids", "cs", `{${etabId}}`).order("prenom"),
        supabase.from("etablissements").select("id, nom"),
      ]);
      const nomEtab = new Map(((noms.data ?? []) as { id: string; nom: string }[]).map((x) => [x.id, x.nom]));
      const dehors = ((autres.data ?? []) as unknown as (Employe & { etablissement_id: string | null; postes: { equipe: string | null } | { equipe: string | null }[] | null })[])
        .map((x) => ({ id: x.id, prenom: x.prenom, nom: x.nom, poste_id: null, equipes_access: x.equipes_access, affichage_planning: true, etablissement_id: x.etablissement_id, origine: (x.etablissement_id ? nomEtab.get(x.etablissement_id) : null) ?? "autre établissement", equipeOrigine: (Array.isArray(x.postes) ? x.postes[0]?.equipe : x.postes?.equipe) ?? x.equipes_access?.[0] ?? null }));
      if (!annule) setAilleurs(dehors);
      setIndispos(((await supabase.from("indisponibilites").select(INDISPO_COLONNES).eq("etablissement_id", etabId)).data ?? []) as Indisponibilite[]);
      if (liste.length > 0) {
        const c = await supabase.from("contrats").select("employe_id, type, heures_semaine, jours_semaine, date_debut, mesure_temps").in("employe_id", [...liste, ...dehors].map((x) => x.id)).eq("actif", true);
        if (!annule) setContrats((c.data ?? []) as Contrat[]);
      }
      if (e.error) setErreur("Impossible de charger l'équipe.");
    })();
    return () => { annule = true; };
  }, [etabId]);

  const chargerSemaine = useCallback(async () => {
    if (!etabId) return;
    const [s, a] = await Promise.all([
      supabase.from("shifts").select(SHIFT_COLONNES).eq("etablissement_id", etabId).gte("date", debutAvant).lte("date", dimanche).order("heure_debut"),
      supabase.from("absences").select("id, employe_id, type, date_debut, date_fin, statut, heures, note, source").eq("etablissement_id", etabId).in("statut", ["valide", "en_attente"]).lte("date_debut", dimanche).gte("date_fin", lundi),
    ]);
    if (s.error) setErreur("Impossible de charger les shifts de la semaine.");
    setShifts((s.data ?? []) as ShiftPlan[]);
    setAbsences((a.data ?? []) as Absence[]);
    setSemaineChargee(`${etabId}|${lundi}`);
  }, [etabId, debutAvant, dimanche, lundi]);

  useEffect(() => { (async () => { await chargerSemaine(); })(); }, [chargerSemaine]);

  // Les services que les personnes d'ici font dans un autre établissement, avec la couleur de leur équipe là-bas.
  // Lecture seule : si le compte n'a pas le droit de les lire, la liste reste vide.
  useEffect(() => {
    if (!etabId || employes.length === 0) return;
    let annule = false;
    (async () => {
      const ids = employes.map((e) => e.id);
      const s = await supabase.from("shifts").select("id, employe_id, date, heure_debut, heure_fin, etablissement_id").in("employe_id", ids).neq("etablissement_id", etabId).gte("date", lundi).lte("date", dimanche).order("heure_debut");
      const lus = (s.data ?? []) as { id: string; employe_id: string; date: string; heure_debut: string; heure_fin: string; etablissement_id: string }[];
      if (lus.length === 0) { if (!annule) setAilleursServices([]); return; }
      const etabs = [...new Set(lus.map((x) => x.etablissement_id))];
      const [n, q, p, c] = await Promise.all([
        supabase.from("etablissements").select("id, nom").in("id", etabs),
        supabase.from("equipes").select("etablissement_id, nom, couleur").in("etablissement_id", etabs).eq("actif", true),
        supabase.from("postes").select("id, equipe, etablissement_id").in("etablissement_id", etabs).eq("type", "metier"),
        supabase.from("etablissement_params").select("etablissement_id, valeur").in("etablissement_id", etabs).eq("cle", CLE_EQUIPES_PERSONNES),
      ]);
      const nom = new Map(((n.data ?? []) as { id: string; nom: string }[]).map((x) => [x.id, x.nom]));
      const eq = (q.data ?? []) as { etablissement_id: string; nom: string; couleur: string | null }[];
      const metier = new Map(((p.data ?? []) as { id: string; equipe: string | null; etablissement_id: string }[]).map((x) => [x.id, x]));
      const choix = new Map(((c.data ?? []) as { etablissement_id: string; valeur: unknown }[]).map((x) => [x.etablissement_id, normaliserEquipesPersonnes(x.valeur)]));
      const fiche = new Map(employes.map((e) => [e.id, e]));
      if (annule) return;
      setAilleursServices(lus.map((x) => {
        const e = fiche.get(x.employe_id), m = e?.poste_id ? metier.get(e.poste_id) : null, la = eq.filter((y) => y.etablissement_id === x.etablissement_id);
        const equipeLa = e ? equipeDansEtablissement({ id: e.id, equipeMetier: m && m.etablissement_id === x.etablissement_id ? m.equipe : null, equipesAccess: e.equipes_access }, choix.get(x.etablissement_id) ?? {}, la.map((y) => y.nom)) : null;
        return { id: x.id, employe_id: x.employe_id, date: x.date, heure_debut: x.heure_debut, heure_fin: x.heure_fin, etab: nom.get(x.etablissement_id) ?? "autre établissement", couleur: la.find((y) => y.nom === equipeLa)?.couleur ?? COULEUR_EQUIPE_DEFAUT };
      }));
    })();
    return () => { annule = true; };
  }, [etabId, employes, lundi, dimanche]);
  /** Présence dans un autre établissement : hachurée dans la couleur de l'équipe de là-bas, non modifiable */
  const presencesAilleurs = (employeId: string, j: string, compact: boolean) => ailleursServices.filter((x) => x.employe_id === employeId && x.date === j).map((x) => (
    <div key={x.id} onClick={(e) => e.stopPropagation()} title={`${x.etab}, ${hCourt(x.heure_debut)} à ${hCourt(x.heure_fin)} : service prévu dans l'autre établissement, à modifier là-bas`}
      style={{ display: "grid", gap: 1, padding: compact ? "3px 6px" : "6px 10px", borderRadius: 3, border: `1px solid ${x.couleur}`, background: hachures(x.couleur), color: SOMBRE, fontSize: compact ? 11 : 13, lineHeight: 1.25, cursor: "default", minWidth: 0 }}>
      <b style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{x.etab}</b>
      <span style={{ whiteSpace: "nowrap" }}>{hCourt(x.heure_debut)}–{hCourt(x.heure_fin)}</span>
    </div>
  ));
  const chargement = semaineChargee !== `${etabId}|${lundi}`;

  /* ── Calculs ── */
  const posteDe = useMemo(() => new Map(postes.map((p) => [p.id, p])), [postes]);
  const convention = (etab?.convention === "RAPIDE_1501" ? "RAPIDE_1501" : "HCR_1979") as ContratInput["convention"];
  const shiftsSemaine = useMemo(() => shifts.filter((s) => s.date >= lundi), [shifts, lundi]);

  // Renforts de la semaine : ajoutés à la main, ou déjà planifiés ici cette semaine
  const renforts = useMemo(() => {
    const choisis = new Map((invites[`${etabId}|${lundi}`] ?? []).map((x) => [x.id, x.equipe]));
    const connus = new Set(employes.map((e) => e.id));
    return ailleurs.filter((a) => !connus.has(a.id) && (choisis.has(a.id) || shiftsSemaine.some((s) => s.employe_id === a.id))).map((a) => {
      const sien = shiftsSemaine.find((s) => s.employe_id === a.id && s.poste_id);
      return { ...a, equipeIci: choisis.get(a.id) ?? (sien?.poste_id ? posteDe.get(sien.poste_id)?.equipe : null) ?? a.equipeOrigine ?? "Renfort" };
    });
  }, [ailleurs, invites, etabId, lundi, employes, shiftsSemaine, posteDe]);

  const lignes = useMemo<Ligne[]>(() => [...employes, ...renforts].map((employe) => {
    const renfort = "origine" in employe ? (employe as (typeof renforts)[number]) : null;
    const poste = employe.poste_id ? posteDe.get(employe.poste_id) ?? null : null;
    const contrat = contrats.filter((c) => c.employe_id === employe.id).sort((a, b) => b.date_debut.localeCompare(a.date_debut))[0];
    const siens = shiftsSemaine.filter((s) => s.employe_id === employe.id);
    const avant = shifts.filter((s) => s.employe_id === employe.id && s.date < lundi);
    const bilan = bilanPersonne(siens, avant, { type: contrat?.type ?? "CDI", heures_semaine: contrat?.heures_semaine ?? 35, convention }, employe.id, regles, aujourdhui());
    return { renfort: renfort?.origine, employe, nom: nomComplet(employe.prenom, employe.nom), poste, equipe: renfort?.equipeIci ?? equipeDansEtablissement({ id: employe.id, equipeMetier: poste?.equipe ?? null, equipesAccess: employe.equipes_access }, equipesPersonnes, equipesConfig.map((q) => q.nom)) ?? "Autres", contratHeures: contrat?.mesure_temps === "forfait_jour" ? null : contrat?.heures_semaine ?? null, forfait: contrat?.mesure_temps === "forfait_jour", joursContrat: contrat?.jours_semaine ?? null, heures: bilan.heures, alertes: bilan.alertes, shifts: siens };
  }), [employes, renforts, posteDe, contrats, shiftsSemaine, shifts, lundi, convention, regles, equipesPersonnes, equipesConfig]);

  const gerable = (employeId: string) => gerees === null || !employeId || peutGerer(gerees, lignes.find((l) => l.employe.id === employeId)?.equipe);
  const refusEquipe = () => { setInfo(null); setErreur("Cette personne n'est pas dans une équipe que tu gères : son planning est en lecture seule pour toi."); };
  const setEdition = (ed: Edition | null) => { if (ed && !gerable(ed.employe_id)) { refusEquipe(); return; } setEditionBrut(ed); };
  const setEditionAbsence = (ed: AbsenceEdition | null) => { if (ed && !gerable(ed.employe_id)) { refusEquipe(); return; } setEditionAbsenceBrut(ed); };

  const couleurEquipe = useCallback((nom: string) => equipesConfig.find((e) => e.nom === nom)?.couleur ?? COULEUR_EQUIPE_DEFAUT, [equipesConfig]);
  const equipes = useMemo(() => {
    const rang = (nom: string) => equipesConfig.find((e) => e.nom === nom)?.ordre ?? 99;
    return [...new Set(lignes.map((l) => l.equipe))].sort((a, b) => rang(a) - rang(b) || a.localeCompare(b, "fr"));
  }, [lignes, equipesConfig]);
  const groupes = useMemo(() => equipes.filter((n) => !equipe || n === equipe).map((nom) => ({ nom, lignes: trierSelonOrdre(lignes.filter((l) => l.equipe === nom).map((l) => ({ ...l, id: l.employe.id })), ordre) as Ligne[] })), [equipes, equipe, lignes, ordre]);
  const visibles = useMemo(() => groupes.flatMap((g) => g.lignes), [groupes]);
  // Recherche d'une personne : elle ne filtre que l'affichage ; les totaux, les alertes et les listes des volets restent ceux de toute l'équipe
  const groupesVus = useMemo(() => recherche.trim() ? groupes.map((g) => ({ ...g, lignes: g.lignes.filter((l) => correspondRecherche(l.nom, recherche)) })).filter((g) => g.lignes.length > 0) : groupes, [groupes, recherche]);
  const vus = useMemo(() => groupesVus.flatMap((g) => g.lignes), [groupesVus]);

  const totalHeures = visibles.reduce((t, l) => t + l.heures, 0);
  const totalContrat = visibles.reduce((t, l) => t + (l.contratHeures ?? 0), 0);
  const toutesAlertes = visibles.flatMap((l) => l.alertes);
  const etat = etatSemaine(shiftsSemaine);
  const brouillons = shiftsSemaine.filter((s) => s.statut === "brouillon").length;
  const fermes = useMemo(() => new Set(fermesConfig ?? etab?.jours_fermeture ?? []), [fermesConfig, etab?.jours_fermeture]);
  const absenceDe = useCallback((employeId: string, date: string) => absences.find((a) => a.employe_id === employeId && a.date_debut <= date && a.date_fin >= date) ?? null, [absences]);
  const joursAbsence = visibles.reduce((t, l) => t + jours.filter((j) => absenceDe(l.employe.id, j)?.statut === "valide").length, 0);
  const coutHeure = (etab?.taux_horaire_moyen ?? 0) * (1 + (etab?.cotisations_patronales ?? 0) / 100);
  const heuresDe = (liste: Ligne[], j: string) => liste.reduce((t, l) => t + l.shifts.filter((s) => s.date === j).reduce((x, s) => x + heuresComptees(s), 0), 0);
  const bouger = (g: { lignes: Ligne[] }, id: string, sens: -1 | 1) => {
    if (!etabId) return;
    const suite = deplacerDansOrdre(g.lignes.map((l) => l.employe.id), ordre, id, sens);
    if (suite === ordre) return;
    setOrdre(suite);
    void saveEtabParam(etabId, CLE_ORDRE, suite).catch(() => setErreur("L'ordre n'a pas pu être enregistré."));
  };
  const inviter = () => {
    if (!ajoutRenfort?.id || !etabId) return;
    const cle = `${etabId}|${lundi}`;
    setInvites((v) => ({ ...v, [cle]: [...(v[cle] ?? []).filter((x) => x.id !== ajoutRenfort.id), { id: ajoutRenfort.id, equipe: ajoutRenfort.equipe || "Renfort" }] }));
    setAjoutRenfort(null);
  };
  const retirerRenfort = (id: string) => { const cle = `${etabId}|${lundi}`; setInvites((v) => ({ ...v, [cle]: (v[cle] ?? []).filter((x) => x.id !== id) })); };
  const heuresJour = (j: string) => visibles.reduce((t, l) => t + l.shifts.filter((s) => s.date === j).reduce((x, s) => x + heuresComptees(s), 0), 0);
  const couleurShift = (s: ShiftPlan, l: Ligne) => (s.poste_id ? posteDe.get(s.poste_id)?.couleur : null) ?? l.poste?.couleur ?? couleurEquipe(l.equipe);

  const etiquetteDe = (s: ShiftPlan) => { const p = s.poste_id ? posteDe.get(s.poste_id) : null; return p && p.type === "etiquette" ? sansEmoji(p.nom) : null; };
  const absenceHeures = (l: Ligne) => Math.round(absences.filter((a) => a.employe_id === l.employe.id && a.statut === "valide").reduce((t, a) => t + heuresAbsenceSemaine(a, lundi, l.contratHeures, l.joursContrat, fermes), 0) * 100) / 100;
  const ecartDe = (l: Ligne) => ecartContrat(l.heures, absenceHeures(l), l.contratHeures);
  const brouillonsDe = (liste: Ligne[]) => liste.flatMap((l) => l.shifts.filter((s) => s.statut === "brouillon").map((s) => s.id));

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
    if (!gerable(employeId) || !gerable(s.employe_id)) { refusEquipe(); return; }
    if (shiftsSemaine.some((x) => x.id !== id && x.employe_id === employeId && x.date === date && seChevauchent(x, s))) { setErreur("Ce shift chevauche un autre shift de la même personne."); return; }
    if (copie) {
      void agir(() => supabase.from("shifts").insert({ employe_id: employeId, etablissement_id: etabId, poste_id: s.poste_id, date, heure_debut: s.heure_debut, heure_fin: s.heure_fin, pause_minutes: s.pause_minutes ?? 0, pauses: normaliserPauses(s.pauses), repas: normaliserRepas(s.repas), note: s.note, statut: "brouillon" }), "Le shift n'a pas pu être copié.");
    } else {
      void agir(() => supabase.from("shifts").update({ employe_id: employeId, date, poste_id: s.poste_id, statut: "brouillon" }).eq("id", id), "Le shift n'a pas pu être déplacé.");
    }
  };

  /** Pose un shift favori glissé sur la case d'une personne */
  const poserFavori = (rang: number, employeId: string, date: string) => {
    const t = shiftsTypes[rang];
    if (!t || !etabId || !etab) return;
    if (!gerable(employeId)) { refusEquipe(); return; }
    const debut = `${t.debut}:00`.slice(0, 8), fin = `${t.fin}:00`.slice(0, 8);
    if (shiftsSemaine.some((x) => x.employe_id === employeId && x.date === date && seChevauchent(x, { heure_debut: debut, heure_fin: fin }))) { setErreur("Ce favori chevauche un autre shift de la même personne."); return; }
    const pauses = normaliserPauses(t.pauses);
    const pause = pauses.length ? pauses.reduce((n, x) => n + Math.max(0, dureeBruteMinutes(x.debut, x.fin)), 0) : t.pause ?? pauseProposee(t.debut, t.fin, etab as unknown as Parameters<typeof pauseProposee>[2]);
    void agir(() => supabase.from("shifts").insert({ employe_id: employeId, etablissement_id: etabId, poste_id: t.poste_id ?? null, date, heure_debut: t.debut, heure_fin: t.fin, pause_minutes: pause, pauses, repas: [], note: null, statut: "brouillon" }), "Le shift n'a pas pu être créé.");
  };

  const supprimerGlisse = async (id: string) => {
    const s = shifts.find((x) => x.id === id);
    setGlisse(null); setZone(null); setSurvol(null);
    if (!s || !etabId) return;
    if (!gerable(s.employe_id)) { refusEquipe(); return; }
    if (s.statut === "validé") { setInfo(null); setErreur("Un service validé ne se supprime pas en le glissant : dévalide-le d'abord."); return; }
    if (await agir(() => supabase.from("shifts").delete().eq("id", s.id), "Le shift n'a pas pu être supprimé.") && s.statut !== "brouillon") {
      void fetchApi("/api/planning/avis", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "service_supprime", etablissement_id: etabId, employe_id: s.employe_id, date: s.date, heure_debut: s.heure_debut, heure_fin: s.heure_fin }) }).catch(() => undefined);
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
    await agir(() => supabase.from("shifts").insert(source.map((s) => ({ employe_id: s.employe_id, etablissement_id: etabId, poste_id: s.poste_id, date: ajouterJours(s.date, 7), heure_debut: s.heure_debut, heure_fin: s.heure_fin, pause_minutes: s.pause_minutes ?? 0, pauses: normaliserPauses(s.pauses), repas: normaliserRepas(s.repas), note: s.note, statut: "brouillon" }))), "La semaine n'a pas pu être copiée.");
  };

  /* ── Semaines favorites ── */
  const enregistrerSemaines = async (liste: SemaineFavorite[], message: string) => {
    if (!etabId) return;
    try { await saveEtabParam(etabId, CLE_SEMAINES_FAVORITES, liste); setSemainesFav(liste); setInfo(message); } catch { setErreur("La semaine favorite n'a pas pu être enregistrée."); }
  };
  const garderSemaine = (nom: string, employeId: string) => {
    const f = semaineDepuisShifts(nom, shiftsSemaine.filter((x) => x.employe_id === employeId), lundi);
    if (!f) { setErreur("Cette personne n'a aucun shift sur la semaine affichée."); return; }
    void enregistrerSemaines(normaliserSemainesFavorites([...semainesFav, f]), `« ${nom} » gardée comme semaine favorite.`);
  };
  const appliquerFavorite = async (f: SemaineFavorite, employeId: string) => {
    if (!etabId) return;
    const plan = appliquerSemaine(f, lundi, { fermes, absent: (d) => absenceDe(employeId, d)?.statut === "valide", existants: shiftsSemaine.filter((x) => x.employe_id === employeId) });
    const qui = lignes.find((l) => l.employe.id === employeId)?.nom ?? "";
    const sautes = plan.sautes.length ? ` ${plan.sautes.length} sauté${plan.sautes.length > 1 ? "s" : ""} (${[...new Set(plan.sautes.map((x) => x.raison))].join(", ")}).` : "";
    if (plan.creations.length === 0) { setErreur(`Rien à créer pour ${qui} :${sautes || " le modèle est vide."}`); return; }
    const ok = await agir(() => supabase.from("shifts").insert(plan.creations.map((c) => ({ ...c, employe_id: employeId, etablissement_id: etabId, statut: "brouillon" }))), "La semaine favorite n'a pas pu être appliquée.");
    if (ok) { setInfo(`« ${f.nom} » appliquée à ${qui} : ${plan.creations.length} shift${plan.creations.length > 1 ? "s" : ""} en brouillon.${sautes}`); setVoletSemaines(false); }
  };

  // La publication passe par le serveur : il prévient chaque salarié concerné.
  // Une alerte bloquante sur une personne dont un brouillon part à la publication : on refuse, en disant pourquoi.
  const blocage = (ids: string[] | null) => {
    const qui = lignes.filter((l) => l.alertes.some((a) => a.bloquante) && l.shifts.some((s) => s.statut === "brouillon" && (!ids || ids.includes(s.id))));
    if (qui.length === 0) return null;
    const detail = qui.map((l) => `${l.nom} (${[...new Set(l.alertes.filter((a) => a.bloquante).map((a) => a.libelle))].join(", ")})`);
    return { detail, texte: `Publication bloquée par une alerte : ${detail.join(" ; ")}.` };
  };
  // Un admin peut passer outre, après confirmation : c'est tracé au journal. Un responsable doit corriger.
  const publierIds = (ids: string[] | null, message: string) => {
    const b = blocage(ids);
    if (!b) return publierSansControle(ids, message);
    setInfo(null);
    if (isGroupAdmin) { setErreur(null); setForcage({ ids, message, texte: b.texte, alertes: b.detail }); }
    else setErreur(`${b.texte} Corrige ces services, ou demande à un administrateur de publier.`);
    return Promise.resolve();
  };
  const publierSansControle = (ids: string[] | null, message: string, forcees?: string[]) => agir(async () => {
    const r = await fetchApi("/api/planning/publier", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ etablissement_id: etabId, lundi, ids, alertes_forcees: forcees ?? [] }) });
    return { error: r.ok ? null : { message } };
  }, message);
  const publier = () => {
    if (!etabId) return;
    if (gerees === null) return void publierIds(null, "La semaine n'a pas pu être publiée.");
    const ids = brouillonsDe(lignes.filter((l) => peutGerer(gerees, l.equipe)));
    if (ids.length === 0) { setErreur(null); setInfo("Aucun brouillon à publier dans tes équipes."); return; }
    void publierIds(ids, "Tes équipes n'ont pas pu être publiées.");
  };

  // Combo n'est plus lu tout seul (20/12/2026) : ce bouton recopie sa semaine à la demande, pour comparer les exports.
  const recopierCombo = async () => {
    if (!etabId) return;
    const saisis = shiftsSemaine.filter((s) => s.source !== "combo" && s.statut !== "brouillon").length;
    if (saisis > 0 && !window.confirm(`Cette semaine contient déjà ${saisis} service${saisis > 1 ? "s" : ""} saisi${saisis > 1 ? "s" : ""} dans l'appli. La recopie ajoutera ceux de Combo à côté : les heures seront comptées deux fois. Continuer ?`)) return;
    setOccupe(true); setErreur(null); setInfo(null);
    try {
      const r = await fetchApi("/api/planning/recopier-combo", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ etablissement_id: etabId, lundi }) });
      const c = (await r.json().catch(() => ({}))) as { error?: string; inseres?: number; misAJour?: number; retires?: number; sansFiche?: string[]; etiquettesCreees?: string[]; absences?: number | null };
      if (!r.ok) setErreur(c.error ?? "Combo n'a pas pu être recopié.");
      else setInfo([
        `Combo recopié : ${c.inseres ?? 0} shift${(c.inseres ?? 0) > 1 ? "s" : ""} ajouté${(c.inseres ?? 0) > 1 ? "s" : ""}, ${c.misAJour ?? 0} corrigé${(c.misAJour ?? 0) > 1 ? "s" : ""}, ${c.retires ?? 0} retiré${(c.retires ?? 0) > 1 ? "s" : ""}.`,
        c.absences == null ? "Les absences de Combo n'ont pas pu être relues." : `Absences de Combo relues : ${c.absences}.`,
        c.etiquettesCreees?.length ? `Étiquettes créées : ${c.etiquettesCreees.join(", ")}.` : "",
        c.sansFiche?.length ? `Sans fiche employé dans l'appli, donc non recopiés : ${c.sansFiche.join(", ")}.` : "",
      ].filter(Boolean).join(" "));
    } catch { setErreur("Combo n'a pas pu être recopié."); }
    await chargerSemaine();
    setOccupe(false);
  };

  const comparerCombo = async () => {
    if (!etabId) return;
    setOccupe(true); setErreur(null); setInfo(null);
    try {
      const r = await fetchApi("/api/planning/comparer-combo", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ etablissement_id: etabId, lundi }) });
      const c = (await r.json().catch(() => ({}))) as Partial<Comparaison> & { error?: string };
      if (!r.ok || !Array.isArray(c.lignes)) setErreur(c.error ?? "La comparaison avec Combo a échoué.");
      else setComparaison({ lignes: c.lignes, identiques: c.identiques ?? 0, differents: c.differents ?? 0 });
    } catch { setErreur("La comparaison avec Combo a échoué."); }
    await chargerSemaine();
    setOccupe(false);
  };

  const publierEquipe = (nom: string, liste: Ligne[]) => {
    const ids = brouillonsDe(liste);
    if (ids.length > 0) void publierIds(ids, `L'équipe ${nom} n'a pas pu être publiée.`);
  };
  const choisirVue = (v: Vue) => { setVue(v); ecrireLocal(CLE_VUE, v); };
  const choisirTri = (t: Tri) => { setTri(t); ecrireLocal(CLE_TRI, t); };
  const choisirOptions = (o: OptionsAffichage) => { setOptions(o); ecrireLocal(CLE_OPTIONS, JSON.stringify(o)); };
  const basculerEquipe = (nom: string) => setReplies((r) => { const n = new Set(r); if (n.has(nom)) n.delete(nom); else n.add(nom); return n; });
  // Valider en un toucher : les heures prévues sont retenues. Pour d'autres heures, le volet de modification ou le Contrôle du jour.
  const validerRapide = async (s: ShiftPlan) => {
    if (await agir(() => supabase.from("shifts").update({ heures_reelles_debut: hhmm(s.heure_debut), heures_reelles_fin: hhmm(s.heure_fin), pause_reelle_minutes: s.pause_minutes ?? 0, statut: "validé" }).eq("id", s.id), "Le service n'a pas pu être validé.")) { setFiche(null); setInfo("Le service a été validé."); }
  };
  const devaliderRapide = async (s: ShiftPlan) => {
    if (await agir(() => supabase.from("shifts").update({ heures_reelles_debut: null, heures_reelles_fin: null, pause_reelle_minutes: null, statut: "publié" }).eq("id", s.id), "Le service n'a pas pu être dévalidé.")) { setFiche(null); setInfo("Le service a été dévalidé."); }
  };
  const publiesGerables = shiftsSemaine.filter((s) => s.statut === "publié" && gerable(s.employe_id)).map((s) => s.id);
  const depublier = async () => {
    if (publiesGerables.length === 0) return;
    const n = publiesGerables.length;
    if (await agir(() => supabase.from("shifts").update({ statut: "brouillon" }).in("id", publiesGerables), "La semaine n'a pas pu être dépubliée.")) { setVoletPlus(false); setInfo(`${n} service${n > 1 ? "s" : ""} repassé${n > 1 ? "s" : ""} en brouillon.`); }
  };

  /** Dépublie une seule équipe : ses services publiés repassent en brouillon (les validés ne bougent pas) */
  const depublierEquipe = async (nom: string, liste: Ligne[]) => {
    if (!peutGerer(gerees, nom)) { refusEquipe(); return; }
    const ids = liste.flatMap((l) => l.shifts.filter((x) => x.statut === "publié").map((x) => x.id));
    if (ids.length === 0) return;
    if (!window.confirm(`Dépublier l'équipe ${nom} ? Ses ${ids.length} service${ids.length > 1 ? "s" : ""} publié${ids.length > 1 ? "s" : ""} de la semaine repassent en brouillon et ne sont plus visibles par l'équipe.`)) return;
    if (await agir(() => supabase.from("shifts").update({ statut: "brouillon" }).in("id", ids), `L'équipe ${nom} n'a pas pu être dépubliée.`)) setInfo(`Équipe ${nom} : ${ids.length} service${ids.length > 1 ? "s" : ""} repassé${ids.length > 1 ? "s" : ""} en brouillon.`);
  };

  const allerA = (nouveau: string) => { setLundi(nouveau); setJour(nouveau); };

  if (!etab) return <p style={{ textAlign: "center", color: MUTED, padding: 40 }}>Chargement…</p>;

  /* ── Morceaux d'affichage ── */
  const pastilleEtat = etat === "vide" ? null
    : etat === "publie" ? <span style={pastille(BON)}>Publié</span>
    : <span style={pastille(ATTENTION)}>{etat === "brouillon" ? "Brouillon, non publié" : `${brouillons} modification${brouillons > 1 ? "s" : ""} à publier`}</span>;

  const etiquette = (s: ShiftPlan, l: Ligne, glisser: boolean) => {
    const couleur = couleurShift(s, l);
    const brouillon = s.statut === "brouillon";
    const nom = etiquetteDe(s);
    const reel = ecartReelMinutes(s);
    const aRepas = normaliserRepas(s.repas).length > 0;
    const pausePrevue = s.pause_minutes ?? 0;
    return (
      <button
        key={s.id} type="button" className="case-planning" draggable={glisser}
        onDragStart={glisser ? (e: DragEvent) => { e.dataTransfer.setData("text/plain", s.id); e.dataTransfer.effectAllowed = "copyMove"; setApercu(null); window.setTimeout(() => setGlisse(s.id), 0); } : undefined}
        onDragEnd={glisser ? () => { setGlisse(null); setZone(null); setSurvol(null); } : undefined}
        onClick={(e) => { e.stopPropagation(); setEdition({ shift: s, employe_id: s.employe_id, date: s.date }); }}
        onMouseEnter={(e) => { const r = e.currentTarget.getBoundingClientRect(); const gauche = r.right + 268 > window.innerWidth; setApercu({ id: s.id, x: gauche ? r.left - 8 : r.right + 8, y: Math.max(70, Math.min(r.top, window.innerHeight - 200)), gauche }); }}
        onMouseLeave={() => setApercu((a) => (a?.id === s.id ? null : a))}
        style={{ display: "grid", gap: 2, width: "100%", boxSizing: "border-box", minWidth: 0, overflow: "hidden", border: "none", outline: brouillon ? `1.5px dashed ${FAIBLE}` : "none", outlineOffset: -1.5, borderRadius: 3, background: teinte(couleur, 0.55), boxShadow: `inset 5px 0 0 ${s.statut === "validé" ? SOMBRE : fonce(couleur, 0.72)}`, padding: "5px 6px 5px 11px", fontFamily: "inherit", fontSize: 12, cursor: "pointer", textAlign: "left", color: SOMBRE }}
      >
        {(nom || aRepas) && (
          <span style={{ display: "flex", alignItems: "center", gap: 4, minWidth: 0 }}>
            {nom && <span style={{ fontSize: 12, fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", minWidth: 0 }}>{nom}</span>}
            {aRepas && <Utensils size={11} strokeWidth={2.2} aria-label="Repas" style={{ flexShrink: 0, color: fonce(couleur, 0.38) }} />}
          </span>
        )}
        {reel === null ? (
          // La pause passe à la ligne et disparaît quand la case est trop étroite : l'horaire reste entier
          <span style={{ display: "flex", flexWrap: "wrap", columnGap: 3, height: 15, lineHeight: "15px", overflow: "hidden", fontSize: 11, fontWeight: nom ? 500 : 700, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums", letterSpacing: -0.1 }}>
            <span>{hCourt(s.heure_debut)}–{hCourt(s.heure_fin)}</span>{pausePrevue > 0 && <span>({pausePrevue}mn)</span>}
          </span>
        ) : (
          // Heures réelles : sur fond blanc, avec l'écart au prévu dans une pastille sombre (dessous si la case est étroite)
          <span style={{ display: "flex", flexWrap: "wrap", gap: 2, minWidth: 0, fontSize: 11, lineHeight: "15px", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums", letterSpacing: -0.1 }}>
            <span style={{ background: "#fff", borderRadius: 3, padding: "0 4px", fontWeight: 600 }}>{hCourt(s.heures_reelles_debut ?? s.heure_debut)}–{hCourt(s.heures_reelles_fin ?? s.heure_fin)}</span>
            {reel !== 0 && <span style={{ background: SOMBRE, color: "#fff", borderRadius: 3, padding: "0 4px", fontWeight: 700 }}>{formatEcartMinutes(reel).replace(" mn", "mn")}</span>}
          </span>
        )}
      </button>
    );
  };

  // Alerte discrète (23/12/2026) : un petit signe, et la raison au clic, au lieu d'un texte dans la grille
  const signalAlerte = (alertes: AlertePlan[], cle: string, pos: CSSProperties, cote: "left" | "right") => {
    if (alertes.length === 0) return null;
    const c = alertes.some((a) => a.bloquante) ? MAUVAIS : ATTENTION;
    const ouvert = alerteVue === cle;
    return (
      <span style={{ ...pos, display: "inline-block", lineHeight: 0 }} onClick={(e) => e.stopPropagation()} onMouseEnter={() => setAlerteVue(cle)} onMouseLeave={() => setAlerteVue((v) => (v === cle ? null : v))}>
        <button type="button" className="bouton-rond" aria-expanded={ouvert} aria-label={`${alertes.length} alerte${alertes.length > 1 ? "s" : ""} : voir la raison`} onClick={() => setAlerteVue(cle)}
          style={{ width: 18, height: 18, minWidth: 0, minHeight: 0, padding: 0, border: "2px solid #fff", background: c, color: "#fff", fontFamily: "inherit", fontSize: 11, fontWeight: 800, lineHeight: "14px", textAlign: "center", cursor: "pointer", boxSizing: "border-box" }}>!</button>
        {ouvert && (
          <span role="dialog" style={{ position: "absolute", top: 22, [cote]: 0, zIndex: 8, width: 230, display: "grid", gap: 6, padding: "10px 12px", background: "#fff", border: `1px solid ${BORD}`, borderRadius: 10, boxShadow: "0 6px 18px rgba(0,0,0,.12)", fontSize: 12.5, lineHeight: 1.45, color: SOMBRE, textAlign: "left", whiteSpace: "normal", cursor: "default" }}>
            {alertes.map((a, i) => <span key={i} style={{ display: "block", boxShadow: `inset 3px 0 0 ${a.bloquante ? MAUVAIS : ATTENTION}`, paddingLeft: 9 }}><b style={{ display: "block", fontWeight: 700 }}>{a.libelle}{a.bloquante ? " · bloquante" : ""}</b>{a.detail}</span>)}
          </span>
        )}
      </span>
    );
  };

  const pastilleEcart = (l: Ligne) => {
    const e = ecartDe(l);
    if (l.forfait) return <span title="Contrat au forfait jour : pas de compteur d'heures" style={{ ...pastille(MUTED), whiteSpace: "nowrap", flexShrink: 0 }}>Forfait jour</span>;
    return e ? <span title="Planifié + absence − contrat" style={{ ...pastille(TON[e.ton]), whiteSpace: "nowrap", flexShrink: 0 }}>{e.libelle}</span> : null;
  };

  const compteurs = (l: Ligne) => {
    const abs = absenceHeures(l);
    return (
      <span style={{ display: "flex", gap: "2px 10px", flexWrap: "wrap", fontSize: 12, color: MUTED }}>
        <span>{l.forfait ? "Forfait jour" : `Contrat ${l.contratHeures != null ? formatDuree(l.contratHeures) : "non renseigné"}`}</span>
        <span>Planifié {formatDuree(l.heures)}</span>
        {abs > 0 && <span>Absence {formatDuree(abs)}</span>}
      </span>
    );
  };

  const libelleAbsence = (a: Absence) => `${libelleCourtAbsence(a.type)}${a.statut === "en_attente" ? " demandé" : ""}${a.heures != null ? ` · ${formatDuree(a.heures)}` : ""}`;
  const ouvrirAbsence = (a: Absence) => setEditionAbsence({ absence: a, employe_id: a.employe_id, date: a.date_debut });
  const fondAbsence = (a: Absence): CSSProperties => (a.statut === "valide"
    ? { background: "repeating-linear-gradient(135deg, #f7f3ec 0 10px, #ece6db 10px 20px)", border: "1px dashed #cfc7b8" }
    : { background: "#faf7f1", border: `1px dashed ${BORD}` });

  const celluleAbsence = (a: Absence) => (
    <button type="button" onClick={(e) => { e.stopPropagation(); ouvrirAbsence(a); }} title="Modifier l'absence et ses heures comptées" style={{ display: "block", width: "100%", textAlign: "left", fontFamily: "inherit", cursor: "pointer", borderRadius: 10, padding: "6px 8px", fontSize: 12, fontWeight: 600, color: MUTED, minHeight: 30, boxSizing: "border-box", ...fondAbsence(a) }}>{libelleAbsence(a)}</button>
  );

  // Bande d'absence de la grille : un trait fin, d'un seul tenant sur les jours d'affilée (23/12/2026)
  const PAYEES = new Set(["CP", "ferie", "RTT", "repos_compensateur", "evenement_familial"]);
  const bandeAbsence = (a: Absence, longueur: number, total: number) => {
    const attente = a.statut !== "valide";
    const fond = PAYEES.has(a.type) ? BON : MUTED;
    return (
      <button type="button" className="case-planning" onClick={(e) => { e.stopPropagation(); ouvrirAbsence(a); }}
        title={`${libelleLongAbsence(a.type)}${attente ? " (demande en attente)" : ""} · du ${numeroJour(a.date_debut)} ${nomMois(a.date_debut)} au ${numeroJour(a.date_fin)} ${nomMois(a.date_fin)}${a.heures != null ? ` · ${formatDuree(a.heures)} comptées` : ""}${a.note ? ` · ${a.note}` : ""}`}
        style={{ position: "absolute", left: 5, bottom: 5, zIndex: 1, display: "block", width: `calc(${longueur * 100}% + ${longueur - 11}px)`, height: 20, boxSizing: "border-box", padding: "0 8px", border: attente ? `1px dashed ${MUTED}` : "none", borderRadius: 3, background: attente ? "#fff" : fond, color: attente ? MUTED : "#fff", fontFamily: "inherit", fontSize: 11, fontWeight: 600, lineHeight: attente ? "18px" : "20px", textAlign: "left", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis", cursor: "pointer" }}>
        {longueur > 1 ? libelleLongAbsence(a.type) : libelleCourtAbsence(a.type)} ({libelleJours(total)}){attente ? " · demandé" : ""}
      </button>
    );
  };

  // Barre d'équipe de la grille : le nom à gauche, puis les heures de l'équipe jour par jour
  const barreEquipeGrille = (nom: string, liste: Ligne[]) => {
    const c = couleurEquipe(nom);
    const texte = couleurTexteSur(c);
    const aPublier = brouillonsDe(liste).length;
    const planifie = liste.some((l) => l.shifts.length > 0);
    const h = liste.reduce((t, l) => t + l.heures, 0);
    return (
      <div style={{ display: "grid", gridTemplateColumns: "184px repeat(7, minmax(0, 1fr))", alignItems: "center", minHeight: 46, background: degradeCategorie(c), color: texte }}>
        <div style={{ padding: "6px 12px", minWidth: 0 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
            <span style={{ fontFamily: OSWALD, fontWeight: 700, fontSize: 15, textTransform: "uppercase", letterSpacing: "0.04em", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{nom}</span>
            {aPublier > 0 && !peutGerer(gerees, nom)
              ? <span style={stylePastilleBarre(c)}>{aPublier} à publier</span>
              : aPublier > 0
              ? <button type="button" disabled={occupe} onClick={() => publierEquipe(nom, liste)} title={`Publier les ${aPublier} shift${aPublier > 1 ? "s" : ""} en brouillon de l'équipe ${nom}`} style={{ ...stylePastilleBarre(c), border: "none", cursor: "pointer", fontFamily: "inherit", whiteSpace: "nowrap" }}>Publier ({aPublier})</button>
              : planifie ? <span style={stylePastilleBarre(c)}>Publié</span> : null}
          </div>
          <div style={{ fontSize: 11.5, opacity: 0.92, whiteSpace: "nowrap" }}>{liste.length} personne{liste.length > 1 ? "s" : ""} · {formatDuree(h)}
            {peutGerer(gerees, nom) && liste.some((l) => l.shifts.some((x) => x.statut === "publié")) && <> · <button type="button" disabled={occupe} onClick={() => void depublierEquipe(nom, liste)} title={`Repasser en brouillon les services publiés de l'équipe ${nom}`} style={{ border: "none", background: "none", padding: 0, color: "inherit", fontFamily: "inherit", fontSize: 11.5, textDecoration: "underline", cursor: "pointer" }}>Dépublier</button></>}
          </div>
        </div>
        {jours.map((j) => { const hj = heuresDe(liste, j); return <div key={j} title={`Heures de l'équipe ${nom} ce jour-là`} style={{ padding: "0 10px", fontFamily: OSWALD, fontWeight: 700, fontSize: 14, opacity: hj > 0 ? 1 : 0.55, fontVariantNumeric: "tabular-nums" }}>{hj > 0 ? formatDuree(hj) : "–"}</div>; })}
      </div>
    );
  };

  const barreEquipe = (nom: string, liste: Ligne[], arrondie: boolean) => {
    const c = couleurEquipe(nom);
    const texte = couleurTexteSur(c);
    const duJour = !large && vue === "jour";
    const presents = duJour ? liste.filter((l) => l.shifts.some((s) => s.date === jour)) : liste;
    const h = liste.reduce((t, l) => t + (duJour ? l.shifts.filter((s) => s.date === jour).reduce((x, s) => x + heuresComptees(s), 0) : l.heures), 0);
    const aPublier = brouillonsDe(liste).length;
    const planifie = liste.some((l) => l.shifts.length > 0);
    return (
      <div style={{ display: "flex", alignItems: "center", gap: 8, minHeight: 46, padding: "0 14px", background: degradeCategorie(c), borderRadius: arrondie ? 16 : 0 }}>
        <span style={{ fontFamily: OSWALD, fontWeight: 700, fontSize: 15, textTransform: "uppercase", letterSpacing: "0.04em", color: texte }}>{nom}</span>
        {aPublier > 0 && !peutGerer(gerees, nom)
          ? <span style={stylePastilleBarre(c)}>{aPublier} à publier</span>
          : aPublier > 0
          ? <button type="button" disabled={occupe} onClick={() => publierEquipe(nom, liste)} title={`Publier les ${aPublier} shift${aPublier > 1 ? "s" : ""} en brouillon de l'équipe ${nom}`} style={{ ...stylePastilleBarre(c), border: "none", cursor: "pointer", fontFamily: "inherit" }}>Publier ({aPublier})</button>
          : planifie ? <span style={stylePastilleBarre(c)}>Publié</span> : null}
        <span style={{ marginLeft: "auto", fontSize: 12, color: texte, opacity: 0.92, whiteSpace: "nowrap" }}>{presents.length} personne{presents.length > 1 ? "s" : ""} · {formatDuree(h)}</span>
        {duJour && <button type="button" aria-expanded={!replies.has(nom)} aria-label={`${replies.has(nom) ? "Déplier" : "Replier"} l'équipe ${nom}`} onClick={() => basculerEquipe(nom)} style={{ border: "none", background: "none", color: texte, cursor: "pointer", padding: 4, margin: "0 -6px 0 0", display: "grid", placeItems: "center" }}>{replies.has(nom) ? <ChevronDown size={20} /> : <ChevronUp size={20} />}</button>}
      </div>
    );
  };

  const tuiles = (
    <div style={{ display: "grid", gridTemplateColumns: bureau ? "repeat(4, minmax(0, 1fr))" : "repeat(2, minmax(0, 1fr))", gap: bureau ? 12 : 8 }}>
      <Tuile libelle="Heures planifiées" valeur={formatDuree(totalHeures)} sous={totalContrat > 0 ? `pour ${formatDuree(totalContrat)} de contrat` : undefined} couleur={SOMBRE} compacte={!bureau} />
      <Tuile libelle="Alertes" active={detailAlertes && toutesAlertes.length > 0} onClick={toutesAlertes.length > 0 ? () => setDetailAlertes(!detailAlertes) : undefined} valeur={toutesAlertes.length} sous={toutesAlertes.length === 0 ? "repos, amplitude et durées respectés" : [...new Set(toutesAlertes.map((a) => a.libelle.split(" ")[0].toLowerCase()))].join(", ")} couleur={toutesAlertes.length > 0 ? MAUVAIS : BON} compacte={!bureau} />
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
        <colgroup><col style={{ width: 184 }} />{jours.map((j) => <col key={j} />)}</colgroup>
        <thead>
          <tr>
            <th style={TH}>Équipe</th>
            {jours.map((j) => (
              <th key={j} style={{ ...TH, color: j === aujourdhui() ? SOMBRE : fermes.has(jourSemaine(j)) ? FAIBLE : MUTED }}>{JOURS_COURTS[jourSemaine(j)]} {numeroJour(j)}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {etabId && <tr><td colSpan={8} style={{ padding: 0, borderBottom: `1px solid ${BORD}` }}><NotesJour etablissementId={etabId} semaine={jours} jours={jours} aligne /></td></tr>}
          {groupesVus.map((g) => [
            <tr key={`b-${g.nom}`}><td colSpan={8} style={{ padding: 0 }}>{barreEquipeGrille(g.nom, g.lignes)}</td></tr>,
            ...g.lignes.map((l, rang) => { const segments = segmentsAbsence(absences, l.employe.id, jours); return (
              <tr key={l.employe.id}>
                <td style={{ padding: "10px 12px", borderBottom: `1px solid ${BORD_LIGNE}`, verticalAlign: "top" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                    <Link href={`/rh/employe/${l.employe.id}`} className="lien-nom" title={`Ouvrir la fiche de ${l.nom}`} style={{ flex: 1, minWidth: 0, fontWeight: 700, fontSize: 14, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: SOMBRE, textDecoration: "none" }}>{l.nom}</Link>
                    {modeOrdre && [-1, 1].map((sens) => { const bout = sens === -1 ? rang === 0 : rang === g.lignes.length - 1; return (
                      <button key={sens} type="button" className="bouton-rond" disabled={bout} aria-label={`${sens === -1 ? "Monter" : "Descendre"} ${l.nom}`} onClick={() => bouger(g, l.employe.id, sens as -1 | 1)} style={{ width: 24, height: 24, padding: 0, flexShrink: 0, display: "grid", placeItems: "center", border: `1px solid ${BORD}`, background: "#fff", color: SOMBRE, cursor: bout ? "default" : "pointer", opacity: bout ? 0.3 : 1 }}>{sens === -1 ? <ChevronUp size={14} /> : <ChevronDown size={14} />}</button>
                    ); })}
                  </div>
                  <div style={{ fontSize: 12, color: MUTED, display: "flex", alignItems: "center", gap: 5, margin: "1px 0 3px" }}>
                    <span style={{ width: 8, height: 8, borderRadius: "50%", background: l.poste?.couleur ?? couleurEquipe(l.equipe), flexShrink: 0 }} />
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{l.renfort ? `Renfort · ${l.renfort}` : l.poste ? sansEmoji(l.poste.nom) : "Sans poste"}</span>
                    {l.renfort && l.shifts.length === 0 && <button type="button" onClick={() => retirerRenfort(l.employe.id)} style={{ border: "none", background: "none", padding: 0, color: MAUVAIS, fontFamily: "inherit", fontSize: 12, cursor: "pointer", flexShrink: 0 }}>Retirer</button>}
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                    <span style={{ fontSize: 12, color: MUTED, whiteSpace: "nowrap" }} title={absenceHeures(l) > 0 ? `dont absence ${formatDuree(absenceHeures(l))}` : undefined}>{formatDuree(l.heures)}{l.contratHeures != null ? ` / ${formatDuree(l.contratHeures)}` : ""}</span>
                    {pastilleEcart(l)}
                    {signalAlerte(l.alertes.filter((a) => estHebdo(a)), `${l.employe.id}|semaine`, { position: "relative" }, "left")}
                  </div>
                </td>
                {jours.map((j) => {
                  const cle = `${l.employe.id}|${j}`;
                  const duJour = l.shifts.filter((s) => s.date === j);
                  const absence = absenceDe(l.employe.id, j);
                  const bloque = false; // une absence prévient dans le volet, elle n'empêche plus de planifier
                  const seg = segments.get(j);
                  return (
                    <td
                      key={j}
                      onClick={bloque ? undefined : () => setEdition({ shift: null, employe_id: l.employe.id, date: j })}
                      onDragOver={bloque ? undefined : (e) => { e.preventDefault(); setSurvol(cle); }}
                      onDragLeave={() => setSurvol((s) => (s === cle ? null : s))}
                      onDrop={bloque ? undefined : (e) => { e.preventDefault(); setSurvol(null); const d = e.dataTransfer.getData("text/plain"); if (d.startsWith("fav:")) poserFavori(Number(d.slice(4)), l.employe.id, j); else deplacer(d, l.employe.id, j, e.altKey || e.ctrlKey); }}
                      onMouseEnter={() => setSurvol(cle)} onMouseLeave={() => setSurvol((s) => (s === cle ? null : s))}
                      style={{ position: "relative", padding: 5, paddingBottom: segments.size > 0 ? 30 : 5, borderBottom: `1px solid ${BORD_LIGNE}`, borderLeft: `1px solid ${BORD_LIGNE}`, verticalAlign: "top", overflow: (seg?.debut && seg.longueur > 1) || alerteVue === cle ? "visible" : "hidden", cursor: bloque ? "default" : "pointer", background: survol === cle && !bloque ? FOND_SURVOL : "transparent", height: 72 }}
                    >
                      <div style={{ display: "grid", gap: 4, gridTemplateColumns: "minmax(0, 1fr)" }}>
                        {duJour.map((s) => etiquette(s, l, true))}
                        {presencesAilleurs(l.employe.id, j, true)}
                        {!absence && indisposDuJour(indispos, l.employe.id, j).map((i) => <span key={i.id} title={`Indisponible ${plageIndispo(i)}${i.note ? ` : ${i.note}` : ""}`} style={{ ...pastille(MUTED), alignSelf: "flex-start", justifySelf: "start", fontSize: 10.5, padding: "2px 6px", whiteSpace: "normal" }}>Indispo{i.heure_debut ? ` ${plageIndispo(i)}` : ""}</span>)}
                        {glisse && survol === cle && !duJour.some((x) => x.id === glisse) && (
                          <div style={{ position: "absolute", inset: 2, zIndex: 6, display: "grid", gridTemplateColumns: "1fr 1fr", gap: 3 }}>
                            {([["deplacer", "Déplacer", false], ["dupliquer", "Dupliquer", true]] as const).map(([code, texte, copie]) => { const actif = zone === `${cle}|${code}`; return (
                              <div key={code}
                                onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); setSurvol(cle); setZone(`${cle}|${code}`); }}
                                onDrop={(e) => { e.preventDefault(); e.stopPropagation(); const id = e.dataTransfer.getData("text/plain") || glisse; setSurvol(null); setGlisse(null); setZone(null); deplacer(id, l.employe.id, j, copie); }}
                                style={{ display: "grid", placeItems: "center", alignContent: "center", gap: 3, borderRadius: 6, border: `1px solid ${actif ? INFO : BORD}`, background: actif ? "#eef3fe" : "rgba(255,255,255,.96)", color: actif ? INFO : SOMBRE, fontSize: 11, fontWeight: 600, minWidth: 0 }}>
                                {copie ? <Copy size={15} /> : <Move size={15} />}
                                <span style={{ overflow: "hidden", textOverflow: "ellipsis", maxWidth: "100%" }}>{texte}</span>
                              </div>
                            ); })}
                          </div>
                        )}
                        {seg?.debut && bandeAbsence(seg.absence, seg.longueur, seg.total)}
                        {signalAlerte(l.alertes.filter((a) => a.date === j && !estHebdo(a)), cle, { position: "absolute", top: 1, right: 1, zIndex: alerteVue === cle ? 8 : 2 }, j >= jours[4] ? "right" : "left")}
                        {duJour.length === 0 && !absence && indisposDuJour(indispos, l.employe.id, j).length === 0 && (
                          <div style={{ textAlign: "center", color: FAIBLE, fontSize: fermes.has(jourSemaine(j)) ? 10.5 : 16, letterSpacing: fermes.has(jourSemaine(j)) ? ".08em" : 0, textTransform: "uppercase", paddingTop: 20 }}>
                            {survol === cle ? "+" : fermes.has(jourSemaine(j)) ? "Fermé" : ""}
                          </div>
                        )}
                      </div>
                    </td>
                  );
                })}
              </tr>
            ); }),
          ])}
          <tr>
            <td style={{ ...TH, borderBottom: "none" }}>Heures du jour</td>
            {jours.map((j) => <td key={j} style={{ padding: "8px 10px", background: "#faf7f1", borderLeft: `1px solid ${BORD_LIGNE}`, fontFamily: OSWALD, fontWeight: 700, fontSize: 16 }}>{heuresJour(j) > 0 ? formatDuree(heuresJour(j)) : "–"}</td>)}
          </tr>
        </tbody>
      </table>
    </div>
  );

  /* ── Un jour à la fois (téléphone, tablette) : une carte par shift ── */
  const bandeJours = (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(7, minmax(0, 1fr))", gap: 5 }}>
      {jours.map((j) => (
        <button key={j} type="button" onClick={() => setJour(j)} aria-pressed={j === jour} style={{ ...filtre(j === jour), borderRadius: 14, padding: "6px 0", display: "grid", gap: 1, justifyItems: "center", minHeight: 52 }}>
          <span style={{ fontSize: 11, color: fermes.has(jourSemaine(j)) ? FAIBLE : MUTED, fontWeight: 400 }}>{JOURS_COURTS[jourSemaine(j)].replace(".", "")}</span>
          <span style={{ fontFamily: OSWALD, fontWeight: 700, fontSize: 18, color: fermes.has(jourSemaine(j)) && j !== jour ? FAIBLE : SOMBRE }}>{numeroJour(j)}</span>
        </button>
      ))}
    </div>
  );

  const carteShift = (s: ShiftPlan, l: Ligne, premier: boolean) => {
    const couleur = couleurShift(s, l);
    const brouillon = s.statut === "brouillon";
    const nom = etiquetteDe(s);
    const valide = s.statut === "validé";
    const ecart = ecartReelMinutes(s);
    const duJourAlertes = premier ? l.alertes.filter((a) => a.date === s.date && !estHebdo(a)) : [];
    return (
      <div key={s.id} style={{ position: "relative", minWidth: 0 }}>
      {signalAlerte(duJourAlertes, `${l.employe.id}|${s.date}`, { position: "absolute", top: -7, right: valide ? 22 : -4, zIndex: alerteVue === `${l.employe.id}|${s.date}` ? 8 : 2 }, "right")}
      <button
        type="button" className="case-planning" onClick={() => setFiche(s)}
        style={{ position: "relative", display: "grid", gap: 9, width: "100%", minWidth: 0, boxSizing: "border-box", textAlign: "left", border: "none", outline: brouillon ? `1.5px dashed ${FAIBLE}` : "none", outlineOffset: -1.5, borderRadius: 3, padding: "13px 14px 13px 20px", background: teinte(couleur, 0.5), boxShadow: `inset 6px 0 0 ${valide ? SOMBRE : fonce(couleur, 0.72)}`, fontFamily: "inherit", color: SOMBRE, cursor: "pointer" }}
      >
        <span style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, minWidth: 0 }}>
          <span style={{ fontSize: 15.5, fontWeight: 600, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{l.nom}</span>
          {ecart === null ? (
            // Prévu : horaires et pause, sans fond (même écriture que la grille)
            <span style={{ flexShrink: 0, fontSize: 14.5, fontWeight: 600, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>{hCourt(s.heure_debut)}–{hCourt(s.heure_fin)}{(s.pause_minutes ?? 0) > 0 && <span style={{ fontWeight: 400 }}> ({s.pause_minutes}mn)</span>}</span>
          ) : (
            // Heures réelles : fond blanc, écart au prévu en pastille sombre
            <span style={{ display: "flex", flexShrink: 0, gap: 3, fontSize: 14.5, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>
              <span style={{ background: "#fff", borderRadius: 4, padding: "2px 7px", fontWeight: 600 }}>{hCourt(s.heures_reelles_debut ?? s.heure_debut)}–{hCourt(s.heures_reelles_fin ?? s.heure_fin)}</span>
              {ecart !== 0 && <span style={{ background: SOMBRE, color: "#fff", borderRadius: 4, padding: "2px 6px", fontWeight: 700 }}>{formatEcartMinutes(ecart).replace(" mn", "mn")}</span>}
            </span>
          )}
        </span>
        {valide && <span aria-hidden style={{ position: "absolute", top: -7, right: -5, width: 24, height: 24, borderRadius: 12, background: BON, color: "#fff", display: "grid", placeItems: "center", boxShadow: "0 0 0 2px #f2ede4" }}><Check size={15} strokeWidth={3} /></span>}
        <span style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", minWidth: 0 }}>
          {nom && <span style={{ fontSize: 13.5, fontWeight: 700, color: fonce(couleur, 0.38) }}>{nom}</span>}
          {brouillon && <span style={{ fontSize: 12, color: MUTED, fontWeight: 600 }}>Brouillon</span>}
          {normaliserRepas(s.repas).length > 0 && <Utensils size={14} strokeWidth={2.2} aria-label={`${normaliserRepas(s.repas).length} repas`} style={{ flexShrink: 0, color: fonce(couleur, 0.38) }} />}
          <span style={{ marginLeft: "auto", fontSize: 12, color: valide ? SOMBRE : MUTED, fontWeight: valide ? 600 : 400, whiteSpace: "nowrap" }}>{valide ? "Validé · " : ""}{formatDuree(heuresComptees(s))}</span>
        </span>
      </button>
      </div>
    );
  };

  const carteAbsence = (l: Ligne, a: Absence) => (
    <button type="button" className="case-planning" key={`abs-${l.employe.id}`} onClick={() => ouvrirAbsence(a)} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, width: "100%", fontFamily: "inherit", color: SOMBRE, cursor: "pointer", textAlign: "left", borderRadius: 3, padding: "8px 14px 8px 20px", boxSizing: "border-box", minWidth: 0, ...fondAbsence(a) }}>
      <span style={{ fontSize: 15.5, fontWeight: 600, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{l.nom}</span>
      <span style={{ fontSize: 13.5, color: MUTED, fontWeight: 500, whiteSpace: "nowrap" }}>{libelleAbsence(a)}</span>
    </button>
  );

  /* ── Effectifs par demi-heure du jour choisi (brouillons compris) ── */
  const jourEffectifs = jours.includes(jour) ? jour : jours[0];
  const groupesEffectifs: GroupeEffectifs[] = groupesVus.map((g) => ({
    nom: g.nom, couleur: couleurEquipe(g.nom),
    personnes: g.lignes.map((l) => ({ nom: l.nom, services: l.shifts.filter((s) => s.date === jourEffectifs).map((s) => ({ heure_debut: s.heure_debut, heure_fin: s.heure_fin, pauses: normaliserPauses(s.pauses), couleur: couleurShift(s, l), brouillon: s.statut === "brouillon" })) })),
  }));
  /** Frise du jour (ordinateur) : services à déplacer ou à étirer sur l'axe des heures */
  const groupesFrise: GroupeFrise[] = groupesVus.map((g) => ({
    nom: g.nom, couleur: couleurEquipe(g.nom),
    personnes: g.lignes.map((l) => ({ id: l.employe.id, nom: l.nom, modifiable: peutGerer(gerees, l.equipe), services: l.shifts.filter((s) => s.date === jourEffectifs).map((s) => ({ id: s.id, heure_debut: s.heure_debut, heure_fin: s.heure_fin, pauses: normaliserPauses(s.pauses), couleur: couleurShift(s, l), brouillon: s.statut === "brouillon", valide: s.statut === "validé", libelle: (s.poste_id ? posteDe.get(s.poste_id)?.nom : null) ?? "" })) })),
  }));
  const changerHoraires = (id: string, debut: string, fin: string, mode: ModeGlisse) => {
    const s = shifts.find((x) => x.id === id);
    if (!s) return;
    if (!gerable(s.employe_id)) { refusEquipe(); return; }
    if (s.statut === "validé") { setInfo(null); setErreur("Ce service est validé : dévalide-le avant de changer ses horaires."); return; }
    const nouveau = { heure_debut: debut, heure_fin: fin };
    if (shiftsSemaine.some((x) => x.id !== id && x.employe_id === s.employe_id && x.date === s.date && seChevauchent(x, nouveau))) { setInfo(null); setErreur("Ces horaires chevauchent un autre service de la même personne."); return; }
    const pauses = pausesApres(normaliserPauses(s.pauses), bornesService(s), bornesService(nouveau), mode);
    if (!pauses) { setInfo(null); setErreur("Une pause à heure fixe sortirait du service : change les horaires depuis le volet du service."); return; }
    void agir(() => supabase.from("shifts").update({ heure_debut: debut, heure_fin: fin, pauses, statut: "brouillon" }).eq("id", id), "Les horaires n'ont pas pu être changés.").then((ok) => { if (ok) setInfo(`Service passé à ${debut} – ${fin}${s.statut === "publié" ? " : il repasse en brouillon, à republier" : ""}.`); });
  };
  const titreJourEffectifs = `${JOURS_LONGS[jourSemaine(jourEffectifs)]} ${numeroJour(jourEffectifs)} ${nomMois(jourEffectifs)}`;
  const choixJourEffectifs = jours.map((j) => ({ cle: j, libelle: `${JOURS_COURTS[jourSemaine(j)]} ${numeroJour(j)}`, actif: j === jourEffectifs, onChoisir: () => setJour(j) }));
  const blocFrise = <FriseJour titre={titreJourEffectifs} groupes={groupesFrise} choixJour={choixJourEffectifs} occupe={occupe} onChanger={changerHoraires} onOuvrir={(id) => { const s = shifts.find((x) => x.id === id); if (s) setFiche(s); }} />;
  const blocEffectifs = (
    <EffectifsJour titre={`${JOURS_LONGS[jourSemaine(jourEffectifs)]} ${numeroJour(jourEffectifs)} ${nomMois(jourEffectifs)}`} groupes={groupesEffectifs}
      choixJour={large ? jours.map((j) => ({ cle: j, libelle: `${JOURS_COURTS[jourSemaine(j)]} ${numeroJour(j)}`, actif: j === jourEffectifs, onChoisir: () => setJour(j) })) : undefined} />
  );

  const selecteurVue = (
    <>
      <select aria-label="Vue du planning" value={vue} onChange={(e) => { if (estVue(e.target.value)) choisirVue(e.target.value); }} style={{ ...BTN, height: 34, borderColor: ACCENT, background: "#f5e9e2", fontWeight: 700 }}>
        {VUES.map((v) => <option key={v.cle} value={v.cle}>{v.libelle}</option>)}
      </select>
      <span style={{ position: "relative", display: "inline-flex", flex: bureau ? "0 0 210px" : "1 1 150px", minWidth: 0 }}>
        <input type="text" enterKeyHint="search" autoComplete="off" aria-label="Rechercher une personne" placeholder="Rechercher une personne" value={recherche} onChange={(e) => setRecherche(e.target.value)}
          style={{ ...CHAMP, width: "100%", borderRadius: 999, padding: "7px 30px 7px 14px", borderColor: recherche.trim() ? ACCENT : BORD }} />
        {recherche && <button type="button" aria-label="Effacer la recherche" onClick={() => setRecherche("")} style={{ position: "absolute", right: 4, top: 4, width: 28, height: 28, border: "none", background: "none", color: MUTED, cursor: "pointer", fontSize: 16, lineHeight: 1, fontFamily: "inherit" }}>×</button>}
      </span>
    </>
  );
  const ligneDe = new Map(vus.map((l) => [l.employe.id, l]));
  /** Vue Étiquettes : une carte glissée sur une autre ligne change d'étiquette, sur une autre colonne change de jour */
  const deplacerEtiquette = (s: ShiftPlan, c: CibleEtiquette) => {
    const l = ligneDe.get(s.employe_id);
    if (!l) return;
    if (!gerable(s.employe_id)) { refusEquipe(); return; }
    if (s.statut === "validé") { setInfo(null); setErreur("Ce service est validé : dévalide-le avant de le déplacer."); return; }
    if (c.equipe !== l.equipe) { setInfo(null); setErreur(`${l.nom} est dans l'équipe ${l.equipe} : son service ne se glisse pas dans une ligne de l'équipe ${c.equipe}.`); return; }
    const actuelle = etiquetteDe(s) ? s.poste_id : null;
    const memeEtiquette = actuelle === c.etiquetteId, memeJour = s.date === c.date;
    if (memeEtiquette && memeJour) { setErreur(null); setInfo("Le midi ou le soir dépend de l'heure de début du service : change ses horaires pour le passer de l'un à l'autre."); return; }
    if (!memeJour && shiftsSemaine.some((x) => x.id !== s.id && x.employe_id === s.employe_id && x.date === c.date && seChevauchent(x, s))) { setInfo(null); setErreur("Ce service chevauche un autre service de la même personne ce jour-là."); return; }
    const nom = c.etiquetteId ? sansEmoji(posteDe.get(c.etiquetteId)?.nom ?? "") : "";
    const quoi = [memeEtiquette ? null : c.etiquetteId ? `à l'étiquette « ${nom} »` : "sans étiquette", memeJour ? null : `au ${JOURS_LONGS[jourSemaine(c.date)]} ${numeroJour(c.date)}`].filter(Boolean).join(", ");
    void agir(() => supabase.from("shifts").update({ date: c.date, poste_id: memeEtiquette ? s.poste_id : c.etiquetteId, statut: "brouillon" }).eq("id", s.id), "Le service n'a pas pu être déplacé.")
      .then((ok) => { if (ok) setInfo(`Service de ${l.nom} passé ${quoi}${s.statut === "publié" ? " : il repasse en brouillon, à republier" : ""}.`); });
  };
  const blocEtiquettes = (
    <VueEtiquettes
      blocs={vueEtiquettes(shiftsSemaine.filter((s) => ligneDe.has(s.employe_id)), (s) => {
        const p = s.poste_id ? posteDe.get(s.poste_id) : null, l = ligneDe.get(s.employe_id)!;
        return { equipe: l.equipe, etiquette: p && p.type === "etiquette" ? { id: p.id, nom: sansEmoji(p.nom), couleur: p.couleur } : null };
      }, debutSoir, equipes)}
      jours={jours} aujourdhui={aujourdhui()} fermes={fermes} debutSoir={debutSoir} etroit={!large}
      nomDe={(s) => ligneDe.get(s.employe_id)?.nom ?? ""} couleurEquipe={couleurEquipe}
      onOuvrir={(s) => setEdition({ shift: s, employe_id: s.employe_id, date: s.date })} onDeplacer={occupe ? undefined : deplacerEtiquette} />
  );

  const vueJour = (
    <div style={{ display: "grid", gap: 12 }}>
      {(options.grouper ? groupesVus : [{ nom: "Toute l'équipe", lignes: vus }]).map((g) => {
        const cartes = trierCartes(g.lignes.flatMap((l) => {
          const duJour = l.shifts.filter((s) => s.date === jour);
          return duJour.map((s, i) => ({ s, l, premier: i === 0, debut: hhmm(s.heure_debut), nom: l.nom, etiquette: etiquetteDe(s) }));
        }), tri);
        const absents = options.absences ? g.lignes.flatMap((l) => { const a = absenceDe(l.employe.id, jour); return a ? [{ l, a }] : []; }) : [];
        if (replies.has(g.nom)) return <div key={g.nom}>{barreEquipe(g.nom, g.lignes, true)}</div>;
        return (
          <div key={g.nom} style={{ display: "grid", gap: 8 }}>
            {barreEquipe(g.nom, g.lignes, true)}
            {(() => { const ind = g.lignes.flatMap((l) => indisposDuJour(indispos, l.employe.id, jour).map((i) => `${l.nom} (${plageIndispo(i)})`)); return ind.length > 0 ? <p style={{ margin: 0, padding: "0 6px", fontSize: 12.5, color: MUTED, lineHeight: 1.45 }}>Indisponible{ind.length > 1 ? "s" : ""} : {ind.join(", ")}</p> : null; })()}
            {cartes.length + absents.length === 0
              ? <p style={{ margin: 0, padding: "4px 6px", fontSize: 13, color: MUTED }}>{fermes.has(jourSemaine(jour)) ? "Jour de fermeture, personne de planifié." : "Personne de planifié ce jour-là."}</p>
              : (
                <div style={{ display: "grid", gap: 8, gridTemplateColumns: bureau ? "repeat(2, minmax(0, 1fr))" : "minmax(0, 1fr)" }}>
                  {cartes.map((c) => carteShift(c.s, c.l, c.premier))}
                  {absents.map(({ l, a }) => carteAbsence(l, a))}
                </div>
              )}
          </div>
        );
      })}
      <p style={{ margin: 0, fontSize: 12.5, color: MUTED, textAlign: "center" }}>{JOURS_LONGS[jourSemaine(jour)]} {numeroJour(jour)} {nomMois(jour)} : {formatDuree(heuresJour(jour))} planifiées{fermes.has(jourSemaine(jour)) ? " · jour de fermeture" : ""}</p>
    </div>
  );

  /* ── La semaine par personne (téléphone, tablette) : contrat, planifié, absence et écart ── */
  const vueSemaine = (
    <div style={{ display: "grid", gap: 12 }}>
      {groupesVus.map((g) => (
        <div key={g.nom} style={{ display: "grid", gap: 8 }}>
          {barreEquipe(g.nom, g.lignes, true)}
          <div style={{ ...CADRE, borderRadius: 18, overflow: "hidden" }}>
            {g.lignes.map((l, i) => {
              const deplie = ouvert === l.employe.id;
              return (
                <div key={l.employe.id} style={{ borderTop: i ? `1px solid ${BORD_LIGNE}` : "none" }}>
                  <button type="button" aria-expanded={deplie} onClick={() => setOuvert(deplie ? null : l.employe.id)} style={{ display: "flex", alignItems: "center", gap: 11, width: "100%", boxSizing: "border-box", padding: "12px 14px", border: "none", background: deplie ? "#faf7f1" : "#fff", fontFamily: "inherit", color: SOMBRE, textAlign: "left", cursor: "pointer" }}>
                    <span aria-hidden style={{ width: 40, height: 40, borderRadius: "50%", background: "#f5e9e2", color: "#9a4f35", fontWeight: 700, fontSize: 14, display: "grid", placeItems: "center", flexShrink: 0 }}>{initiales(l.employe.prenom, l.employe.nom)}</span>
                    <span style={{ flex: 1, minWidth: 0, display: "grid", gap: 3 }}>
                      <span style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 0 }}>
                        <span style={{ fontSize: 15, fontWeight: 600, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{l.nom}</span>
                        {l.alertes.length > 0 && <span aria-label={`${l.alertes.length} alerte${l.alertes.length > 1 ? "s" : ""}`} style={{ width: 18, height: 18, borderRadius: "50%", flexShrink: 0, background: l.alertes.some((a) => a.bloquante) ? MAUVAIS : ATTENTION, color: "#fff", fontSize: 11, fontWeight: 800, display: "grid", placeItems: "center" }}>!</span>}
                      </span>
                      {compteurs(l)}
                    </span>
                    {pastilleEcart(l)}
                  </button>
                  {deplie && l.alertes.length > 0 && (
                    <div style={{ display: "grid", gap: 6, padding: "10px 14px 2px", background: "#faf7f1", fontSize: 12.5, lineHeight: 1.45 }}>
                      {l.alertes.map((a, k) => <div key={k} style={{ boxShadow: `inset 3px 0 0 ${a.bloquante ? MAUVAIS : ATTENTION}`, paddingLeft: 9 }}><b style={{ display: "block" }}>{a.libelle}{a.bloquante ? " · bloquante" : ""}</b>{a.detail}</div>)}
                    </div>
                  )}
                  {deplie && <div style={{ padding: "0 14px 8px", background: "#faf7f1" }}><Link href={`/rh/employe/${l.employe.id}`} style={{ fontSize: 13, fontWeight: 700, color: ACCENT, textDecoration: "none" }}>Ouvrir la fiche de {l.employe.prenom}</Link></div>}
                  {deplie && (
                    <div style={{ display: "grid", gap: 6, padding: "4px 14px 14px", background: "#faf7f1" }}>
                      {jours.map((j) => {
                        const duJour = l.shifts.filter((s) => s.date === j);
                        const absence = absenceDe(l.employe.id, j);
                        return (
                          <div key={j} style={{ display: "grid", gridTemplateColumns: "58px minmax(0, 1fr) 34px", gap: 8, alignItems: "start" }}>
                            <span style={{ fontSize: 12.5, color: fermes.has(jourSemaine(j)) ? FAIBLE : MUTED, paddingTop: 7 }}>{JOURS_COURTS[jourSemaine(j)]} {numeroJour(j)}</span>
                            <div style={{ display: "grid", gap: 4, gridTemplateColumns: "minmax(0, 1fr)" }}>
                              {absence && celluleAbsence(absence)}
                              {duJour.map((s) => etiquette(s, l, false))}
                              {presencesAilleurs(l.employe.id, j, false)}
                              {duJour.length === 0 && !absence && !ailleursServices.some((x) => x.employe_id === l.employe.id && x.date === j) && <span style={{ fontSize: 12.5, color: FAIBLE, paddingTop: 7 }}>{fermes.has(jourSemaine(j)) ? "Fermé" : "Repos"}</span>}
                            </div>
                            {absence?.statut !== "valide" && <button type="button" aria-label={`Ajouter un shift à ${l.nom} ${JOURS_LONGS[jourSemaine(j)]}`} onClick={() => setEdition({ shift: null, employe_id: l.employe.id, date: j })} style={{ ...BTN, borderStyle: "dashed", color: MUTED, padding: 0, width: 34, height: 30, textAlign: "center" }}>+</button>}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );

  if (vue === "mois") return <PlanningMois selecteur={selecteurVue} recherche={recherche} moisInitial={lundi.slice(0, 7)} onOuvrirJour={(j) => { setLundi(lundiDe(j)); setJour(j); choisirVue("semaine"); }} />;

  return (
    <div style={{ maxWidth: 1400, margin: "0 auto", padding: bureau ? "18px 28px 40px" : "12px 14px 32px", paddingBottom: vue === "jour" || vue === "etiquettes" ? 96 : undefined, display: "grid", gap: bureau ? 16 : 12 }}>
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
        {selecteurVue}
        {equipes.length > 1 && (
          <span role="group" aria-label="Filtrer par équipe" style={{ display: "flex", gap: 6, flexWrap: "wrap", marginLeft: bureau ? 8 : 0 }}>
            <button type="button" style={filtre(equipe === null)} onClick={() => setEquipe(null)}>Toutes</button>
            {equipes.map((n) => <button key={n} type="button" style={filtre(equipe === n)} onClick={() => setEquipe(equipe === n ? null : n)}>{n}</button>)}
          </span>
        )}
        <span style={{ flex: 1 }} />
        <button type="button" aria-label="Ajouter une absence" title="Ajouter une absence" style={ICONE_BARRE} onClick={() => setEditionAbsence({ absence: null, employe_id: "", date: large ? lundi : jour })}><CalendarOff size={17} /></button>
        {ailleurs.length > 0 && <button type="button" aria-label="Ajouter une personne d'un autre établissement" title="Ajouter une personne d'un autre établissement" aria-pressed={ajoutRenfort !== null} style={{ ...ICONE_BARRE, ...(ajoutRenfort !== null ? ICONE_ACTIVE : null) }} onClick={() => setAjoutRenfort(ajoutRenfort ? null : { id: "", equipe: equipe ?? equipes[0] ?? "" })}><UserPlus size={17} /></button>}
        {large && vue === "semaine" && <button type="button" aria-label={modeOrdre ? "Terminer l'ordre" : "Changer l'ordre des personnes"} title={modeOrdre ? "Terminer l'ordre" : "Changer l'ordre des personnes"} aria-pressed={modeOrdre} style={{ ...ICONE_BARRE, ...(modeOrdre ? ICONE_ACTIVE : null) }} onClick={() => setModeOrdre(!modeOrdre)}><ArrowUpDown size={17} /></button>}
        {large && <button type="button" aria-label="Budget de la semaine" title="Budget de la semaine : ventes, heures, productivité, coût, effectif conseillé" aria-pressed={bandeBudget} style={{ ...ICONE_BARRE, ...(bandeBudget ? ICONE_ACTIVE : null) }} onClick={() => setBandeBudget(!bandeBudget)}><BarChart3 size={17} /></button>}
        {large && vue === "semaine" && <button type="button" aria-label="Shifts favoris à glisser dans le planning" title="Shifts favoris à glisser dans le planning" aria-pressed={bandeFavoris} style={{ ...ICONE_BARRE, ...(bandeFavoris ? ICONE_ACTIVE : null) }} onClick={() => setBandeFavoris(!bandeFavoris)}><Star size={17} /></button>}
        {isGroupAdmin && <Link href="/rh/planning/configuration" aria-label="Configurer le planning" title="Configurer le planning" style={{ ...ICONE_BARRE, textDecoration: "none" }}><Settings size={17} /></Link>}
        <span style={{ position: "relative" }} onClick={(e) => e.stopPropagation()}>
          <button type="button" aria-label="Autres actions" title="Autres actions" aria-expanded={menuBarre} style={{ ...ICONE_BARRE, ...(menuBarre ? ICONE_ACTIVE : null) }} onClick={(e) => { const r = e.currentTarget.getBoundingClientRect(); setPosMenu({ top: r.bottom + 6, left: Math.max(8, Math.min(r.right - 250, window.innerWidth - 258)) }); setMenuBarre(!menuBarre); }}><MoreHorizontal size={17} /></button>
          {menuBarre && (
            <span role="menu" style={{ position: "fixed", top: posMenu.top, left: posMenu.left, zIndex: 30, width: 250, display: "grid", padding: 6, background: "#fff", border: `1px solid ${BORD}`, borderRadius: 12, boxShadow: "0 8px 24px rgba(0,0,0,.14)" }}>
              <button type="button" role="menuitem" className="barre-sous-categorie" onClick={() => { setMenuBarre(false); setVoletPublication(true); }} style={LIGNE_MENU}>Publier plusieurs semaines</button>
              <button type="button" role="menuitem" className="barre-sous-categorie" onClick={() => { setMenuBarre(false); setVoletSemaines(true); }} style={LIGNE_MENU}>Semaines favorites</button>
              <button type="button" role="menuitem" className="barre-sous-categorie" disabled={etat !== "vide" || occupe} title={etat === "vide" ? undefined : "Possible seulement sur une semaine vide"} onClick={() => { setMenuBarre(false); void copierSemaineAvant(); }} style={{ ...LIGNE_MENU, opacity: etat === "vide" && !occupe ? 1 : 0.45 }}>Copier la semaine d&apos;avant</button>
              <button type="button" role="menuitem" className="barre-sous-categorie" disabled={occupe} title="Recopie dans ce planning la semaine telle qu'elle est dans Combo, avec ses absences, pour comparer les exports. Plus rien n'est recopié automatiquement. Les shifts créés ici ne sont pas touchés." onClick={() => { setMenuBarre(false); void recopierCombo(); }} style={{ ...LIGNE_MENU, opacity: occupe ? 0.45 : 1 }}>Recopier Combo</button>
              <button type="button" role="menuitem" className="barre-sous-categorie" disabled={occupe} title="Recopie la semaine depuis Combo, puis compare contrat, heures planifiées et absences de chaque personne." onClick={() => { setMenuBarre(false); void comparerCombo(); }} style={{ ...LIGNE_MENU, opacity: occupe ? 0.45 : 1 }}>Comparer avec Combo</button>
            </span>
          )}
        </span>
        <button type="button" disabled={brouillons === 0 || occupe} onClick={() => void publier()} style={{ ...BTN, background: ACCENT, borderColor: ACCENT, color: "#fff", fontWeight: 700, opacity: brouillons === 0 || occupe ? 0.5 : 1 }}>{etat === "modifie" ? "Publier les modifications" : "Publier la semaine"}</button>
      </div>

      {apercu && !glisse && !edition && (() => {
        const s = shiftsSemaine.find((x) => x.id === apercu.id);
        const l = s ? lignes.find((x) => x.employe.id === s.employe_id) : null;
        if (!s || !l) return null;
        const couleur = couleurShift(s, l), pauses = normaliserPauses(s.pauses), repas = resumeRepas(normaliserRepas(s.repas)), reel = ecartReelMinutes(s);
        const rang = (k: string, v: string) => <span style={{ display: "grid", gridTemplateColumns: "62px minmax(0, 1fr)", gap: 8 }}><span style={{ color: MUTED }}>{k}</span><span>{v}</span></span>;
        return (
          <div role="tooltip" style={{ position: "fixed", top: apercu.y, left: apercu.gauche ? undefined : apercu.x, right: apercu.gauche ? window.innerWidth - apercu.x : undefined, zIndex: 50, width: 250, boxSizing: "border-box", display: "grid", gap: 5, padding: "11px 13px", background: "#fff", border: `1px solid ${BORD}`, borderRadius: 12, boxShadow: "0 8px 24px rgba(0,0,0,.14)", fontSize: 12.5, lineHeight: 1.4, color: SOMBRE, pointerEvents: "none" }}>
            <span style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14, fontWeight: 700 }}><span style={{ width: 10, height: 10, borderRadius: "50%", background: couleur, flexShrink: 0 }} />{etiquetteDe(s) ?? "Sans étiquette"}</span>
            <span style={{ color: MUTED, marginBottom: 2 }}>{l.nom} · {JOURS_LONGS[jourSemaine(s.date)]} {numeroJour(s.date)} {nomMois(s.date)}</span>
            {rang("Horaires", `${hhmm(s.heure_debut)} – ${hhmm(s.heure_fin)} (${formatDuree(heuresComptees(s))})`)}
            {rang("Pause", pauses.length ? pauses.map((x) => `${x.debut} – ${x.fin}`).join(", ") : (s.pause_minutes ?? 0) > 0 ? `${s.pause_minutes} min` : "aucune")}
            {repas && rang("Repas", repas)}
            {rang("État", s.statut === "validé" ? `validé${reel ? ` · écart ${formatEcartMinutes(reel)}` : ""}` : s.statut === "brouillon" ? "brouillon, pas encore publié" : "publié")}
            {s.note && rang("Note", s.note)}
          </div>
        );
      })()}

      {glisse && (
        <div onDragOver={(e) => { e.preventDefault(); setZone("supprimer"); }} onDragLeave={() => setZone((z) => (z === "supprimer" ? null : z))}
          onDrop={(e) => { e.preventDefault(); void supprimerGlisse(e.dataTransfer.getData("text/plain") || glisse); }}
          style={{ position: "fixed", left: "50%", bottom: 22, transform: "translateX(-50%)", zIndex: 60, width: 260, padding: "12px 16px", display: "grid", justifyItems: "center", gap: 2, borderRadius: 14, border: `2px dashed ${MAUVAIS}`, background: zone === "supprimer" ? "#f3cfcb" : "#fbe9e7", color: MAUVAIS, boxShadow: "0 8px 24px rgba(0,0,0,.14)" }}>
          <Trash2 size={18} />
          <b style={{ fontSize: 14 }}>Supprimer</b>
          <span style={{ fontSize: 12 }}>Glisser ici</span>
        </div>
      )}

      {ajoutRenfort && (
        <div style={{ ...CADRE, padding: 14, display: "grid", gap: 10 }}>
          <div style={INTERTITRE}>Ajouter une personne d&apos;un autre établissement pour cette semaine</div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <select aria-label="Personne à ajouter" value={ajoutRenfort.id} onChange={(e) => { const a = ailleurs.find((x) => x.id === e.target.value); setAjoutRenfort({ id: e.target.value, equipe: a?.equipeOrigine && equipes.includes(a.equipeOrigine) ? a.equipeOrigine : ajoutRenfort.equipe }); }} style={{ ...CHAMP, flex: "2 1 220px", minWidth: 0, boxSizing: "border-box" }}>
              <option value="">Choisir une personne…</option>
              {ailleurs.filter((a) => !lignes.some((l) => l.employe.id === a.id)).map((a) => <option key={a.id} value={a.id}>{nomComplet(a.prenom, a.nom)} · {a.origine}{a.equipeOrigine ? ` · ${a.equipeOrigine}` : ""}</option>)}
            </select>
            <select aria-label="Équipe où la placer" value={ajoutRenfort.equipe} onChange={(e) => setAjoutRenfort({ ...ajoutRenfort, equipe: e.target.value })} style={{ ...CHAMP, flex: "1 1 140px", minWidth: 0, boxSizing: "border-box" }}>
              {[...new Set([...equipes, ...equipesConfig.map((q) => q.nom)])].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
            <button type="button" disabled={!ajoutRenfort.id} onClick={inviter} style={{ ...BTN, background: ACCENT, borderColor: ACCENT, color: "#fff", fontWeight: 700, opacity: ajoutRenfort.id ? 1 : 0.45 }}>Ajouter au planning</button>
            <button type="button" style={BTN} onClick={() => setAjoutRenfort(null)}>Annuler</button>
          </div>
          <p style={{ margin: 0, fontSize: 12, color: MUTED, lineHeight: 1.5 }}>La personne apparaît dans cette semaine. Elle y reste tant qu&apos;elle a un service ; sans service, elle disparaît au rechargement.</p>
        </div>
      )}

      {!large && (
        <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
          <span role="group" aria-label="Affichage" style={{ display: "flex", gap: 6 }}>
            <Link href="/mon-planning" style={{ ...filtre(false), textDecoration: "none" }}>Mes shifts</Link>
          </span>
          <span style={{ flex: 1 }} />
          {vue === "jour" && <button type="button" aria-label="Options d'affichage" onClick={() => setVoletAffichage(true)} style={{ ...BTN, width: 40, height: 40, padding: 0, display: "grid", placeItems: "center" }}><SlidersHorizontal size={18} /></button>}
          <button type="button" aria-label={`Alertes et publication${toutesAlertes.length ? ` : ${toutesAlertes.length} alerte${toutesAlertes.length > 1 ? "s" : ""}` : ""}`} onClick={() => setVoletPlus(true)} style={{ ...BTN, position: "relative", width: 40, height: 40, padding: 0, display: "grid", placeItems: "center" }}>
            <MoreHorizontal size={18} />
            {toutesAlertes.length > 0 && <span aria-hidden style={{ position: "absolute", top: -5, right: -5, minWidth: 18, height: 18, borderRadius: 9, padding: "0 4px", boxSizing: "border-box", background: toutesAlertes.some((a) => a.bloquante) ? MAUVAIS : ATTENTION, color: "#fff", fontSize: 11, fontWeight: 700, display: "grid", placeItems: "center" }}>{toutesAlertes.length}</span>}
          </button>
        </div>
      )}

      {!large && vue === "jour" && bandeJours}

      {etabId && <EchangesAValider etablissementId={etabId} onValide={chargerSemaine} />}

      {large && vue === "semaine" && bandeFavoris && (
        <div style={{ ...CADRE, padding: "10px 12px", display: "flex", gap: 8, alignItems: "center", overflowX: "auto" }}>
          <span style={{ ...INTERTITRE, flexShrink: 0 }}>Favoris</span>
          {shiftsTypes.length === 0
            ? <span style={{ fontSize: 13, color: MUTED }}>Aucun shift favori. Crée un service, puis « Ajouter aux favoris » dans son volet.</span>
            : shiftsTypes.map((t, i) => { const p = t.poste_id ? posteDe.get(t.poste_id) : null; const c = p?.couleur ?? (t.equipe ? couleurEquipe(t.equipe) : MUTED); return (
              <div key={`${t.nom}-${i}`} draggable onDragStart={(e) => { e.dataTransfer.setData("text/plain", `fav:${i}`); e.dataTransfer.effectAllowed = "copy"; }} title="Glisse ce favori sur la case d'une personne"
                style={{ flexShrink: 0, display: "grid", gap: 1, padding: "5px 10px 5px 12px", borderRadius: 3, background: teinte(c, 0.45), boxShadow: `inset 5px 0 0 ${fonce(c, 0.72)}`, fontSize: 12, cursor: "grab", userSelect: "none" }}>
                <b style={{ whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>{t.debut} – {t.fin}</b>
                <span style={{ fontSize: 10.5, fontWeight: 700, color: fonce(c, 0.38), whiteSpace: "nowrap" }}>{sansEmoji(t.nom)}</span>
              </div>
            ); })}
        </div>
      )}

      {etabId && !large && vue === "jour" && <NotesJour etablissementId={etabId} semaine={jours} jours={[jours.includes(jour) ? jour : jours[0]]} />}

      {etabId && !chargement && visibles.length > 0 && (large || (vue === "jour" && options.aPourvoir)) && (
        <APourvoir etablissementId={etabId} semaine={jours} jours={large ? jours : [jours.includes(jour) ? jour : jours[0]]} equipes={equipes}
          etiquettes={postes.filter((p) => p.type === "etiquette" && p.actif).map((p) => ({ id: p.id, nom: sansEmoji(p.nom), equipe: p.equipe, couleur: p.couleur })).sort((a, b) => a.nom.localeCompare(b.nom, "fr"))}
          personnes={lignes.filter((l) => peutGerer(gerees, l.equipe)).map((l) => ({ id: l.employe.id, nom: l.nom, equipe: l.equipe }))}
          refus={(employeId, date, debut, fin) => shiftsSemaine.some((x) => x.employe_id === employeId && x.date === date && seChevauchent(x, { heure_debut: debut, heure_fin: fin })) ? "Ce service chevauche un autre service de cette personne." : null}
          onAttribue={chargerSemaine} />
      )}

      {gerees && <div role="note" style={{ color: MUTED, fontSize: 12.5 }}>{phraseGerees(gerees)}</div>}
      {info && (large
        ? <div role="status" style={{ ...CADRE, boxShadow: `inset 6px 0 0 ${BON}`, padding: "10px 14px 10px 18px", fontSize: 13, display: "flex", justifyContent: "space-between", gap: 10 }}><span>{info}</span><button type="button" onClick={() => setInfo(null)} style={{ border: "none", background: "none", color: MUTED, cursor: "pointer", fontFamily: "inherit" }}>Fermer</button></div>
        : <div role="status" style={{ position: "fixed", left: 14, right: 14, bottom: 84, zIndex: 70, maxWidth: 520, margin: "0 auto", background: SOMBRE, color: "#fff", borderRadius: 14, padding: "14px 16px", fontSize: 14.5, display: "flex", alignItems: "center", gap: 12, boxShadow: "0 8px 24px rgba(0,0,0,0.25)" }}><Check size={20} style={{ flexShrink: 0 }} /><span style={{ flex: 1, minWidth: 0 }}>{info}</span><button type="button" aria-label="Fermer le message" onClick={() => setInfo(null)} style={{ border: "none", background: "none", color: "#fff", cursor: "pointer", fontSize: 20, lineHeight: 1, padding: 2 }}>×</button></div>)}

      {forcage && (
        <div role="alert" style={{ ...CADRE, boxShadow: `inset 6px 0 0 ${MAUVAIS}`, padding: "10px 14px 10px 18px", fontSize: 13, display: "grid", gap: 8 }}>
          <span>{forcage.texte} En tant qu{"'"}administrateur, tu peux publier quand même : ce sera noté au journal.</span>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button type="button" onClick={() => { const f = forcage; setForcage(null); void publierSansControle(f.ids, f.message, f.alertes); }} style={{ ...BTN, background: MAUVAIS, borderColor: MAUVAIS, color: "#fff" }}>Publier quand même</button>
            <button type="button" onClick={() => setForcage(null)} style={BTN}>Annuler</button>
          </div>
        </div>
      )}
      {erreur && <div role="alert" style={{ ...CADRE, boxShadow: `inset 6px 0 0 ${MAUVAIS}`, padding: "10px 14px 10px 18px", fontSize: 13, display: "flex", justifyContent: "space-between", gap: 10 }}><span>{erreur}</span><button type="button" onClick={() => setErreur(null)} style={{ border: "none", background: "none", color: MUTED, cursor: "pointer", fontFamily: "inherit" }}>Fermer</button></div>}

      {tuiles}

      {detailAlertes && toutesAlertes.length > 0 && (
        <div style={{ ...CADRE, padding: "12px 14px", display: "grid", gap: 6 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
            <span style={INTERTITRE}>Alertes de la semaine</span>
            <button type="button" onClick={() => setDetailAlertes(false)} style={{ border: "none", background: "none", color: MUTED, fontFamily: "inherit", fontSize: 13, cursor: "pointer" }}>Fermer</button>
          </div>
          {visibles.filter((l) => l.alertes.length > 0).map((l) => (
            <div key={l.employe.id} style={{ display: "grid", gridTemplateColumns: large ? "190px minmax(0, 1fr)" : "minmax(0, 1fr)", gap: large ? 10 : 2, padding: "7px 0 7px 12px", borderTop: `1px solid ${BORD_LIGNE}`, boxShadow: `inset 4px 0 0 ${l.alertes.some((a) => a.bloquante) ? MAUVAIS : ATTENTION}`, fontSize: 13 }}>
              <b>{l.nom}</b>
              <span style={{ display: "grid", gap: 3 }}>
                {l.alertes.map((a, i) => <span key={i}><b style={{ color: a.bloquante ? MAUVAIS : ATTENTION }}>{a.libelle}</b>{a.date ? ` · ${JOURS_LONGS[jourSemaine(a.date)]} ${numeroJour(a.date)}` : " · sur la semaine"}{a.detail ? ` : ${a.detail}` : ""}{a.bloquante ? " (bloquante)" : ""}</span>)}
              </span>
            </div>
          ))}
        </div>
      )}

      {large && bandeBudget && etabId && <BandeBudget etabId={etabId} lundi={lundi} jours={jours} version={shiftsSemaine.filter((s) => s.statut !== "brouillon").map((s) => `${s.id}${s.heure_debut}${s.heure_fin}${s.pause_minutes ?? 0}`).join("|")} />}
      {large && bandeBudget && etabId && <ConseilEffectif etabId={etabId} lundi={lundi} jours={jours} version={shiftsSemaine.map((s) => `${s.id}${s.employe_id}${s.date}${s.heure_debut}${s.heure_fin}`).join("|")} />}

      {chargement ? <p style={{ textAlign: "center", color: MUTED, padding: 30 }}>Chargement du planning…</p>
        : visibles.length === 0 ? <div style={CADRE}><EtatVide titre="Personne à planifier" texte="Aucun employé actif n'est rattaché à cet établissement, ou tous sont masqués du planning." /></div>
        : vus.length === 0 ? <div style={{ ...CADRE, padding: 28, textAlign: "center", color: MUTED, fontSize: 14 }}>Personne ne correspond à « {recherche.trim()} ». <button type="button" onClick={() => setRecherche("")} style={{ border: "none", background: "none", color: ACCENT, fontWeight: 700, cursor: "pointer", fontFamily: "inherit", fontSize: 14 }}>Effacer la recherche</button></div>
        : vue === "etiquettes" ? blocEtiquettes
        : large ? (vue === "jour" ? blocFrise : grille)
        : vue === "semaine" ? vueSemaine : vueJour}

      {!chargement && visibles.length > 0 && !large && vue === "jour" && blocEffectifs}

      {!chargement && visibles.length > 0 && (
        <p style={{ margin: 0, fontSize: 12, color: MUTED, lineHeight: 1.6 }}>
          Contour en pointillé : shift en brouillon, pas encore publié. Case hachurée : service prévu dans l’autre établissement, dans la couleur de son équipe là-bas. La pastille à côté du nom donne l’écart au contrat (planifié + absence − contrat).{large && vue === "semaine" ? " Glisser un shift pour le déplacer, avec la touche Alt pour le copier." : ""}{large && vue === "jour" ? " Dans la frise, tirer un bord pour changer les horaires." : ""}{vue === "etiquettes" ? " Un service est rangé au midi ou au soir d'après son heure de début ; les absences ne figurent pas dans cette vue. Glisser une carte vers une autre ligne pour changer son étiquette, vers une autre colonne pour changer son jour ; au doigt, garder l'appui un instant avant de glisser." : ""}
        </p>
      )}

      {(vue === "jour" || vue === "etiquettes") && !chargement && visibles.length > 0 && (
        <div style={{ position: "fixed", right: 18, bottom: 18, zIndex: 30, display: "grid", gap: 8, justifyItems: "end" }}>
          {menuPlus && (
            <div role="menu" style={{ display: "grid", gap: 6, justifyItems: "end" }}>
              <button type="button" role="menuitem" onClick={() => { setMenuPlus(false); setEditionAbsence({ absence: null, employe_id: "", date: jour }); }} style={{ ...BTN, background: "#fff", fontWeight: 700, boxShadow: "0 4px 12px rgba(0,0,0,0.15)" }}>Absence</button>
              <button type="button" role="menuitem" onClick={() => { setMenuPlus(false); setEdition({ shift: null, employe_id: "", date: jour }); }} style={{ ...BTN, background: "#fff", fontWeight: 700, boxShadow: "0 4px 12px rgba(0,0,0,0.15)" }}>Shift</button>
            </div>
          )}
          <button type="button" aria-label={menuPlus ? "Fermer le menu d'ajout" : "Ajouter un shift ou une absence"} aria-expanded={menuPlus} className="bouton-rond" onClick={() => setMenuPlus((m) => !m)} style={{ width: 54, height: 54, borderRadius: 27, padding: 0, display: "grid", placeItems: "center", border: "none", background: ACCENT, color: "#fff", fontSize: 30, lineHeight: 1, cursor: "pointer", boxShadow: "0 6px 16px rgba(0,0,0,0.2)", fontFamily: "inherit" }}>{menuPlus ? "×" : "+"}</button>
        </div>
      )}

      {fiche && (() => {
        const l = lignes.find((x) => x.employe.id === fiche.employe_id);
        const reel = fiche.statut === "validé" && fiche.heures_reelles_debut && fiche.heures_reelles_fin ? `${hhmm(fiche.heures_reelles_debut)} – ${hhmm(fiche.heures_reelles_fin)}` : null;
        const pause = fiche.pause_minutes ? `${fiche.pause_minutes} min${normaliserPauses(fiche.pauses).length ? ` (${normaliserPauses(fiche.pauses).map((p) => `${p.debut} – ${p.fin}`).join(", ")})` : ""}` : "Aucune";
        return (
          <FicheShift
            d={{ nom: l?.nom ?? "", initiales: l ? initiales(l.employe.prenom, l.employe.nom) : "", lieu: `${etab.nom} · ${l?.equipe ?? ""}`, date: `${JOURS_LONGS[jourSemaine(fiche.date)]} ${numeroJour(fiche.date)} ${nomMois(fiche.date)}`, debut: hhmm(fiche.heure_debut), fin: hhmm(fiche.heure_fin), pause, etiquette: etiquetteDe(fiche), repas: resumeRepas(normaliserRepas(fiche.repas)), note: fiche.note ?? null, couleur: l ? couleurShift(fiche, l) : ACCENT, etat: fiche.statut === "validé" ? "validé" : fiche.statut === "brouillon" ? "brouillon" : "publié", reel, signature: signatureValidation(fiche) }}
            modifiable={gerable(fiche.employe_id)} validable={fiche.statut !== "brouillon" && fiche.date <= aujourdhui()} occupe={occupe}
            onFermer={() => setFiche(null)}
            onModifier={() => { const f = fiche; setFiche(null); setEdition({ shift: f, employe_id: f.employe_id, date: f.date }); }}
            onValider={() => void validerRapide(fiche)} onDevalider={() => void devaliderRapide(fiche)}
          />
        );
      })()}
      {voletAffichage && <AffichageJour options={options} tri={tri} onOptions={choisirOptions} onTri={choisirTri} onFermer={() => setVoletAffichage(false)} />}
      {voletPlus && (
        <AlertesEtPublication
          alertes={visibles.flatMap((l) => l.alertes.map((a) => ({ nom: l.nom, libelle: a.libelle, detail: a.detail, bloquante: a.bloquante, jour: a.date ? `${JOURS_COURTS[jourSemaine(a.date)]} ${numeroJour(a.date)}` : "Semaine" })))}
          publies={publiesGerables.length} occupe={occupe} onDepublier={() => void depublier()} onFermer={() => setVoletPlus(false)}
        />
      )}
      {voletPublication && etabId && (
        <PublicationSemaines etabId={etabId} lundi={lundi} equipes={equipes.filter((n) => peutGerer(gerees, n))} equipeParEmploye={new Map(lignes.map((l) => [l.employe.id, l.equipe]))}
          toutGere={gerees === null} blocageAffiche={blocage(null)?.texte ?? null} onChange={() => void chargerSemaine()} onFermer={() => setVoletPublication(false)} />
      )}
      {voletSemaines && (
        <SemainesFavorites favorites={semainesFav} personnes={lignes.filter((l) => peutGerer(gerees, l.equipe)).map((l) => ({ id: l.employe.id, nom: l.nom }))} avecShifts={new Set(shiftsSemaine.map((x) => x.employe_id))}
          titreSemaine={`Semaine ${numeroSemaine(lundi)}, du ${numeroJour(lundi)} ${nomMois(lundi)}`} occupe={occupe} onFermer={() => setVoletSemaines(false)}
          onAppliquer={(f, id) => void appliquerFavorite(f, id)} onGarder={garderSemaine}
          onRetirer={(nom) => void enregistrerSemaines(semainesFav.filter((f) => f.nom !== nom), `« ${nom} » retirée des semaines favorites.`)} />
      )}
      {comparaison && <ComparaisonCombo comparaison={comparaison} titreSemaine={`Semaine ${numeroSemaine(lundi)}, du ${numeroJour(lundi)} ${nomMois(lundi)}`} onFermer={() => setComparaison(null)} />}

      {editionAbsence && (
        <AbsenceModal
          edition={editionAbsence}
          personnes={visibles.filter((l) => peutGerer(gerees, l.equipe)).map((l) => ({ id: l.employe.id, nom: l.nom, equipe: l.equipe, contratHeures: l.contratHeures, joursContrat: l.joursContrat }))}
          autres={absences}
          shifts={shiftsSemaine}
          fermes={fermes}
          occupe={occupe}
          onFermer={() => setEditionAbsence(null)}
          onEnregistrer={async (v, employeId) => {
            const existante = editionAbsence.absence;
            let ok: boolean;
            if (existante) {
              const champs = v;
              ok = await agir(() => supabase.from("absences").update(champs).eq("id", existante.id), "L'absence n'a pas pu être enregistrée.");
            } else {
              const { data } = await supabase.auth.getUser();
              ok = await agir(() => supabase.from("absences").insert({ ...v, employe_id: employeId, etablissement_id: etab.id, statut: "valide", source: "app", valideur_id: data.user?.id ?? null, validated_at: new Date().toISOString() }), "L'absence n'a pas pu être créée.");
            }
            if (ok) setEditionAbsence(null);
          }}
          onSupprimer={async () => {
            if (await agir(() => supabase.from("absences").delete().eq("id", editionAbsence.absence!.id), "L'absence n'a pas pu être supprimée.")) setEditionAbsence(null);
          }}
        />
      )}

      {edition && (
        <ShiftModal
          edition={edition}
          personnes={visibles.filter((l) => peutGerer(gerees, l.equipe)).map((l) => ({ id: l.employe.id, nom: l.nom, equipe: l.equipe }))}
          absents={visibles.filter((l) => absenceDe(l.employe.id, edition.date)?.statut === "valide").map((l) => l.employe.id)}
          postes={postes.filter((p) => p.type === "etiquette" && (p.actif || p.id === edition.shift?.poste_id))}
          etiquetteDefaut={derniereEtiquette}
          onCreerEtiquette={async (nom, couleur, equipe, employeId) => {
            const { data, error } = await supabase.from("postes").insert({ etablissement_id: etab.id, nom, couleur, equipe, type: "etiquette", actif: true, employes_ids: employeId ? [employeId] : [] }).select("id, nom, equipe, couleur, type, actif, employes_ids").single();
            if (error || !data) return null;
            setPostes((p) => [...p, data as Poste]);
            return (data as Poste).id;
          }}
          shiftsTypes={shiftsTypes}
          onFavori={async (t) => {
            const liste = normaliserShiftsTypes([...shiftsTypes, t]);
            try { await saveEtabParam(etab.id, CLE_SHIFTS_TYPES, liste); setShiftsTypes(liste); setInfo(`« ${t.nom} » ajouté aux shifts favoris.`); }
            catch { setErreur("Le favori n'a pas pu être enregistré."); }
          }}
          shiftsJour={shiftsSemaine.filter((s) => s.date === edition.date && s.id !== edition.shift?.id)}
          jours={jours}
          onAbsence={(employeId) => { const d = edition.date; setEditionBrut(null); setEditionAbsence({ absence: null, employe_id: employeId, date: d }); }}
          reglage={etab as unknown as Parameters<typeof pauseProposee>[2]}
          repasDefaut={repasDefaut}
          indispos={indispos.filter((i) => indisposDuJour([i], i.employe_id, edition.date).length > 0)}
          natureRepas={(etab as unknown as { type_indemnisation_repas?: string | null }).type_indemnisation_repas ?? "AN"}
          occupe={occupe}
          onFermer={() => setEdition(null)}
          onEnregistrer={async (v, employeId, dates) => {
            const ok = edition.shift
              ? await agir(() => {
                  // Horaires et étiquette inchangés (repas, note) : le shift garde son état, publié ou validé.
                  const a = edition.shift!;
                  const memes = hhmm(a.heure_debut) === v.heure_debut && hhmm(a.heure_fin) === v.heure_fin && (a.pause_minutes ?? 0) === v.pause_minutes && (a.poste_id ?? null) === v.poste_id;
                  return supabase.from("shifts").update({ ...v, statut: memes ? a.statut : "brouillon" }).eq("id", a.id);
                }, "Le shift n'a pas pu être enregistré.")
              : await (async () => {
                  // Répété sur plusieurs jours : un service par jour choisi, sauf là où il chevaucherait un service existant
                  const voulus = dates.length ? dates : [edition.date];
                  const libres = voulus.filter((d) => !shiftsSemaine.some((x) => x.employe_id === employeId && x.date === d && seChevauchent(x, v)));
                  if (libres.length === 0) { setErreur("Ce créneau chevauche déjà un service sur chacun des jours choisis."); return false; }
                  const fait = await agir(() => supabase.from("shifts").insert(libres.map((d) => ({ ...v, employe_id: employeId, etablissement_id: etab.id, date: d, statut: "brouillon" }))), "Le shift n'a pas pu être créé.");
                  if (fait && voulus.length > 1) setInfo(`${libres.length} service${libres.length > 1 ? "s créés" : " créé"}${libres.length < voulus.length ? `, ${voulus.length - libres.length} jour${voulus.length - libres.length > 1 ? "s" : ""} laissé${voulus.length - libres.length > 1 ? "s" : ""} de côté (un service y chevauche)` : ""}.`);
                  return fait;
                })();
            if (ok) setEdition(null);
          }}
          onValider={async (reel) => {
            if (await agir(() => supabase.from("shifts").update({ heures_reelles_debut: reel.debut, heures_reelles_fin: reel.fin, pause_reelle_minutes: reel.pause, statut: "validé" }).eq("id", edition.shift!.id), "Le service n'a pas pu être validé.")) setEdition(null);
          }}
          onDevalider={async () => {
            if (await agir(() => supabase.from("shifts").update({ heures_reelles_debut: null, heures_reelles_fin: null, pause_reelle_minutes: null, statut: "publié" }).eq("id", edition.shift!.id), "Le service n'a pas pu être dévalidé.")) setEdition(null);
          }}
          onSupprimer={async () => {
            const s = edition.shift!;
            if (await agir(() => supabase.from("shifts").delete().eq("id", s.id), "Le shift n'a pas pu être supprimé.")) {
              setEdition(null);
              // Un service déjà publié disparaît : la personne est prévenue
              if (s.statut !== "brouillon" && etabId) void fetchApi("/api/planning/avis", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "service_supprime", etablissement_id: etabId, employe_id: s.employe_id, date: s.date, heure_debut: s.heure_debut, heure_fin: s.heure_fin }) }).catch(() => undefined);
            }
          }}
        />
      )}
    </div>
  );
}

/* ── Fenêtre de création et de modification d'un shift ── */

type Valeurs = { heure_debut: string; heure_fin: string; pause_minutes: number; pauses: Pause[]; repas: string[]; poste_id: string | null; note: string | null };

function ShiftModal({ edition, personnes, absents, postes, etiquetteDefaut, onCreerEtiquette, shiftsTypes, shiftsJour, jours, onAbsence, reglage, natureRepas, repasDefaut, indispos, occupe, onFermer, onEnregistrer, onSupprimer, onValider, onDevalider, onFavori }: {
  edition: Edition;
  personnes: { id: string; nom: string; equipe: string }[];
  absents: string[];
  postes: Poste[];
  etiquetteDefaut: (employeId: string) => string;
  /** Crée une étiquette dans l'équipe de la personne et renvoie son identifiant (null en cas d'échec) */
  onCreerEtiquette: (nom: string, couleur: string, equipe: string, employeId: string | null) => Promise<string | null>;
  shiftsTypes: ShiftType[];
  shiftsJour: ShiftPlan[];
  /** Les sept jours de la semaine affichée, pour répéter un nouveau service */
  jours: string[];
  /** Bascule vers la saisie d'une absence pour la même personne et le même jour */
  onAbsence: (employeId: string) => void;
  reglage: Parameters<typeof pauseProposee>[2];
  /** Nature de repas par défaut de l'établissement (AN, IR, TR, PP) */
  natureRepas: string;
  /** Un repas est posé d'office sur un nouveau service */
  repasDefaut: boolean;
  /** Indisponibilités déclarées pour ce jour, toutes personnes confondues */
  indispos: Indisponibilite[];
  occupe: boolean;
  onFermer: () => void;
  onEnregistrer: (v: Valeurs, employeId: string, dates: string[]) => void;
  onSupprimer: () => void;
  /** Valide le service avec ses heures réelles (pointage du responsable) */
  onValider: (reel: { debut: string; fin: string; pause: number }) => void;
  onDevalider: () => void;
  /** Garde les réglages du volet comme shift favori */
  onFavori: (t: ShiftType) => void;
}) {
  const s = edition.shift;
  const aChoisir = !s && !edition.employe_id;
  const proposee = (id: string) => etiquetteProposee(etiquetteDefaut(id), etiquettesPour(postes.filter((p) => p.actif), id, null).siennes);
  const [employeId, setEmployeId] = useState(edition.employe_id);
  const personne = personnes.find((x) => x.id === employeId) ?? null;
  const equipe = personne?.equipe ?? null;
  const autres = shiftsJour.filter((a) => a.employe_id === employeId);
  // Un nouveau shift s'ouvre sans horaires : on les saisit ou on touche un favori.
  const [debut, setDebut] = useState(s ? hhmm(s.heure_debut) : "");
  const [fin, setFin] = useState(s ? hhmm(s.heure_fin) : "");
  const [nomFavori, setNomFavori] = useState<string | null>(null);
  const [pause, setPause] = useState<number | null>(s ? s.pause_minutes ?? 0 : null);
  const [posteId, setPosteId] = useState<string>(s ? s.poste_id ?? "" : edition.employe_id ? proposee(edition.employe_id) : "");
  const [nouvelle, setNouvelle] = useState<{ nom: string; couleur: string; rattacher: boolean } | null>(null);
  const [erreurEtiquette, setErreurEtiquette] = useState<string | null>(null);
  const [note, setNote] = useState(s?.note ?? "");
  const [pauses, setPauses] = useState<Pause[]>(normaliserPauses(s?.pauses));
  const [repas, setRepas] = useState<string[]>(s ? normaliserRepas(s.repas) : repasDefaut ? [NATURES_REPAS.some((n) => n.cle === natureRepas) ? natureRepas : "AN"] : []);
  // Heures réelles : proposées égales au planning, corrigées par le responsable au moment de valider.
  const [reelDebut, setReelDebut] = useState(s ? hhmm(s.heures_reelles_debut ?? s.heure_debut) : "");
  const [reelFin, setReelFin] = useState(s ? hhmm(s.heures_reelles_fin ?? s.heure_fin) : "");
  const [reelPause, setReelPause] = useState<number>(s ? s.pause_reelle_minutes ?? s.pause_minutes ?? 0 : 0);
  const validable = !!s && s.statut !== "brouillon" && s.date <= aujourdhui();
  const dejaValide = s?.statut === "validé";
  const reelOk = /^\d{2}:\d{2}$/.test(reelDebut) && /^\d{2}:\d{2}$/.test(reelFin) && reelDebut !== reelFin && reelPause < dureeBruteMinutes(reelDebut || "00:00", reelFin || "00:01");
  const reelNet = reelOk ? (dureeBruteMinutes(reelDebut, reelFin) - reelPause) / 60 : 0;
  const reelEcart = s && reelOk ? Math.round((reelNet - (dureeBruteMinutes(hhmm(s.heure_debut), hhmm(s.heure_fin)) - (s.pause_minutes ?? 0)) / 60) * 60) : 0;

  const valide = /^\d{2}:\d{2}$/.test(debut) && /^\d{2}:\d{2}$/.test(fin) && debut !== fin;
  // Des pauses à heure choisie fixent le total ; sinon la durée saisie (ou proposée) s'applique.
  const pauseRetenue = pauses.length > 0 ? minutesPauses(pauses) : pause ?? (valide ? pauseProposee(debut, fin, reglage) : 0);
  const soucisPauses = valide ? problemePauses(pauses, debut, fin) : null;
  const chevauche = valide && autres.some((a) => seChevauchent(a, { heure_debut: debut, heure_fin: fin }));
  const pauseTropLongue = valide && pauseRetenue >= dureeBruteMinutes(debut, fin);
  const net = valide ? Math.max(0, dureeBruteMinutes(debut, fin) - pauseRetenue) / 60 : 0;
  const genants = indispos.filter((i) => i.employe_id === employeId && (!debut || !fin || debut === fin || gene(i, debut, fin)));
  // Rien de faux tant que la personne ou les heures ne sont pas saisies : simple rappel, pas une erreur
  const aCompleter = !employeId || !valide;
  const [autresJours, setAutresJours] = useState<string[]>([]);
  const absentCeJour = !!employeId && absents.includes(employeId);
  const probleme = !employeId ? "Choisis la personne à planifier." : !valide ? "Indique une heure de début et une heure de fin différentes." : chevauche ? "Ce créneau chevauche un autre shift de la même personne ce jour-là." : soucisPauses ? soucisPauses : pauseTropLongue ? "La pause est aussi longue que le shift." : null;
  const date = `${JOURS_LONGS[jourSemaine(edition.date)]} ${numeroJour(edition.date)} ${nomMois(edition.date)}`;
  const libelle: CSSProperties = { ...INTERTITRE, display: "grid", gap: 5 };
  const choix = etiquettesPour(postes, employeId || null, equipe ?? null);
  const problemeNouvelle = nouvelle ? problemeNomEtiquette(nouvelle.nom, employeId ? equipe ?? null : null, postes) : null;
  const creerEtiquette = async () => {
    if (!nouvelle || problemeNouvelle || !equipe) return;
    setErreurEtiquette(null);
    const id = await onCreerEtiquette(nomEtiquettePropre(nouvelle.nom), nouvelle.couleur, equipe, nouvelle.rattacher ? employeId : null);
    if (!id) { setErreurEtiquette("L'étiquette n'a pas pu être créée."); return; }
    setPosteId(id); setNouvelle(null);
  };
  const raccourcis = favorisPour(shiftsTypes, equipe, posteId || null);
  const appliquer = (t: ShiftType) => {
    setDebut(t.debut); setFin(t.fin); setPause(t.pause ?? null); setPauses(t.pauses ?? []); setRepas(t.repas ?? []);
    if (t.poste_id && postes.some((x) => x.id === t.poste_id)) setPosteId(t.poste_id);
  };

  return (
    <VoletDroit
      largeur={440}
      titre={s ? "Modifier le shift" : "Nouveau shift"}
      sousTitre={aChoisir ? date.charAt(0).toUpperCase() + date.slice(1) : `${personne?.nom ?? "Employé"} · ${date}`}
      onFermer={onFermer}
      pied={<>
        {s && <button type="button" onClick={onSupprimer} disabled={occupe} style={{ border: "none", background: "none", color: MAUVAIS, fontWeight: 700, fontSize: 13, cursor: "pointer", fontFamily: "inherit", padding: "6px 4px" }}>Supprimer</button>}
        <span style={{ flex: 1 }} />
        <button type="button" onClick={onFermer} style={BTN}>Annuler</button>
        <button type="button" disabled={!!probleme || occupe} onClick={() => onEnregistrer({ heure_debut: debut, heure_fin: fin, pause_minutes: pauseRetenue, pauses, repas, poste_id: posteId || null, note: note.trim() || null }, employeId, s ? [] : [...autresJours, edition.date].sort())} style={{ ...BTN, background: ACCENT, borderColor: ACCENT, color: "#fff", fontWeight: 700, opacity: probleme || occupe ? 0.5 : 1 }}>Enregistrer</button>
      </>}
    >
      <div style={{ display: "grid", gap: 14, gridTemplateColumns: "minmax(0, 1fr)" }}>
        {!s && (
          <div role="group" aria-label="Type de saisie" style={{ display: "flex", gap: 6 }}>
            <button type="button" aria-pressed style={{ ...filtre(true), flex: 1 }}>Nouveau shift</button>
            <button type="button" aria-pressed={false} style={{ ...filtre(false), flex: 1 }} onClick={() => onAbsence(employeId)}>Nouvelle absence</button>
          </div>
        )}
        {!s && (
          <div style={{ display: "grid", gap: 6 }}>
            <span style={INTERTITRE}>Répéter sur plusieurs jours{autresJours.length > 0 ? ` · ${autresJours.length + 1} jours` : ""}</span>
            <div style={{ display: "flex", gap: 5, flexWrap: "wrap" }}>
              {jours.map((j) => { const base = j === edition.date; const pris = base || autresJours.includes(j); return (
                <button key={j} type="button" aria-pressed={pris} disabled={base} onClick={() => setAutresJours((l) => (l.includes(j) ? l.filter((x) => x !== j) : [...l, j]))} style={{ ...filtre(pris), padding: "6px 9px", fontSize: 12.5, opacity: 1, cursor: base ? "default" : "pointer" }}>{JOURS_COURTS[jourSemaine(j)].replace(".", "")} {numeroJour(j)}</button>
              ); })}
              <button type="button" onClick={() => setAutresJours(autresJours.length === jours.length - 1 ? [] : jours.filter((j) => j !== edition.date))} style={{ ...BTN, padding: "6px 10px", fontSize: 12.5 }}>{autresJours.length === jours.length - 1 ? "Ce jour seulement" : "Toute la semaine"}</button>
            </div>
          </div>
        )}
        {aChoisir && (
          <label style={libelle}>Personne
            <select value={employeId} onChange={(e) => {
              const id = e.target.value;
              setEmployeId(id);
              setPosteId(id ? proposee(id) : "");
            }} style={{ ...CHAMP, width: "100%", boxSizing: "border-box" }}>
              <option value="">Choisir…</option>
              {[...new Set(personnes.map((x) => x.equipe))].map((eq) => (
                <optgroup key={eq} label={eq}>
                  {personnes.filter((x) => x.equipe === eq).map((x) => <option key={x.id} value={x.id}>{x.nom}{absents.includes(x.id) ? " (absent)" : ""}</option>)}
                </optgroup>
              ))}
            </select>
          </label>
        )}
        {raccourcis.length > 0 && (
          <div role="group" aria-label="Shifts favoris" style={{ display: "grid", gap: 6 }}>
            <span style={INTERTITRE}>Shifts favoris</span>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {raccourcis.map((t, i) => <button key={i} type="button" onClick={() => appliquer(t)} style={filtre(debut === t.debut && fin === t.fin)}>{t.nom} <span style={{ color: MUTED, fontWeight: 400 }}>{t.debut} – {t.fin}</span></button>)}
            </div>
          </div>
        )}
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1fr)", gap: 10 }}>
          <label style={libelle}>Début<input type="time" value={debut} onChange={(e) => setDebut(e.target.value)} style={{ ...CHAMP, width: "100%", boxSizing: "border-box" }} /></label>
          <label style={libelle}>Fin<input type="time" value={fin} onChange={(e) => setFin(e.target.value)} style={{ ...CHAMP, width: "100%", boxSizing: "border-box" }} /></label>
          <label style={libelle}>Pause (min)<input type="number" min={0} step={5} value={pauseRetenue} disabled={pauses.length > 0} title={pauses.length > 0 ? "Total des pauses saisies ci-dessous" : undefined} onChange={(e) => setPause(Math.max(0, Number(e.target.value) || 0))} style={{ ...CHAMP, width: "100%", boxSizing: "border-box" }} /></label>
        </div>
        <div role="group" aria-label="Pauses" style={{ display: "grid", gap: 6 }}>
          <span style={INTERTITRE}>Pauses à heure fixe <span style={{ textTransform: "none", letterSpacing: 0, fontWeight: 400 }}>· début, fin, durée en minutes</span></span>
          {pauses.map((p, i) => (
            <div key={i} style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.2fr) minmax(0, 1.2fr) minmax(0, 0.8fr) auto", gap: 8, alignItems: "center" }}>
              <input type="time" aria-label={`Début de la pause ${i + 1}`} value={p.debut} onChange={(e) => setPauses(pauses.map((x, k) => (k === i ? { ...x, debut: e.target.value } : x)))} style={{ ...CHAMP, width: "100%", minWidth: 0, boxSizing: "border-box" }} />
              <input type="time" aria-label={`Fin de la pause ${i + 1}`} value={p.fin} onChange={(e) => setPauses(pauses.map((x, k) => (k === i ? { ...x, fin: e.target.value } : x)))} style={{ ...CHAMP, width: "100%", minWidth: 0, boxSizing: "border-box" }} />
              <input type="number" aria-label={`Durée de la pause ${i + 1} en minutes`} title="Durée en minutes" min={5} step={5} value={dureePause(p) || ""} onChange={(e) => setPauses(pauses.map((x, k) => (k === i ? avecDuree(x, Number(e.target.value) || 0) : x)))} style={{ ...CHAMP, width: "100%", minWidth: 0, boxSizing: "border-box" }} />
              <button type="button" aria-label={`Retirer la pause ${i + 1}`} onClick={() => setPauses(pauses.filter((_, k) => k !== i))} style={{ border: "none", background: "none", color: MAUVAIS, fontWeight: 700, fontSize: 13, cursor: "pointer", fontFamily: "inherit", padding: "6px 4px" }}>Retirer</button>
            </div>
          ))}
          <button type="button" disabled={!valide} onClick={() => setPauses([...pauses, pauseProposeeAuMilieu(debut, fin, pauses.length === 0 && pauseRetenue > 0 ? pauseRetenue : 30)])} style={{ ...BTN, justifySelf: "start", opacity: valide ? 1 : 0.5 }}>+ Ajouter une pause</button>
        </div>
        <div role="group" aria-label="Repas" style={{ display: "grid", gap: 6 }}>
          <span style={INTERTITRE}>Repas</span>
          {repas.map((r, i) => (
            <div key={i} style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto", gap: 8, alignItems: "center" }}>
              <select aria-label={`Nature du repas ${i + 1}`} value={r} onChange={(e) => setRepas(repas.map((x, k) => (k === i ? e.target.value : x)))} style={{ ...CHAMP, width: "100%", minWidth: 0, boxSizing: "border-box" }}>
                {NATURES_REPAS.map((n) => <option key={n.cle} value={n.cle} title={n.aide}>{n.libelle}</option>)}
              </select>
              <button type="button" aria-label={`Retirer le repas ${i + 1}`} onClick={() => setRepas(repas.filter((_, k) => k !== i))} style={{ border: "none", background: "none", color: MAUVAIS, fontWeight: 700, fontSize: 13, cursor: "pointer", fontFamily: "inherit", padding: "6px 4px" }}>Retirer</button>
            </div>
          ))}
          <button type="button" onClick={() => setRepas([...repas, NATURES_REPAS.some((n) => n.cle === natureRepas) ? natureRepas : "AN"])} style={{ ...BTN, justifySelf: "start" }}>+ Ajouter un repas</button>
        </div>
        <label style={libelle}>Étiquette
          <select value={posteId} onChange={(e) => setPosteId(e.target.value)} style={{ ...CHAMP, width: "100%", boxSizing: "border-box" }}>
            <option value="">Sans étiquette</option>
            {choix.siennes.length > 0 && <optgroup label={`Étiquettes de ${personne?.nom ?? "la personne"}`}>{choix.siennes.map((p) => <option key={p.id} value={p.id}>{sansEmoji(p.nom)}</option>)}</optgroup>}
            {choix.siennes.length > 0
              ? <optgroup label="Autres étiquettes">{choix.autres.map((p) => <option key={p.id} value={p.id}>{p.equipe} · {sansEmoji(p.nom)}</option>)}</optgroup>
              : choix.autres.map((p) => <option key={p.id} value={p.id}>{p.equipe} · {sansEmoji(p.nom)}</option>)}
          </select>
        </label>
        {nouvelle === null
          ? <button type="button" onClick={() => { setErreurEtiquette(null); setNouvelle({ nom: "", couleur: PALETTE[postes.length % PALETTE.length], rattacher: true }); }} style={{ border: "none", background: "none", color: MUTED, fontWeight: 700, fontSize: 13, cursor: "pointer", fontFamily: "inherit", padding: 0, justifySelf: "start", textDecoration: "underline" }}>Créer une étiquette</button>
          : (
            <div role="group" aria-label="Nouvelle étiquette" style={{ border: `1px solid ${BORD}`, borderRadius: 12, padding: 12, display: "grid", gap: 10, background: "#faf7f1" }}>
              <input type="text" aria-label="Nom de l'étiquette" autoFocus placeholder="Nom de l'étiquette" maxLength={40} value={nouvelle.nom} onChange={(e) => setNouvelle({ ...nouvelle, nom: e.target.value })} style={{ ...CHAMP, width: "100%", boxSizing: "border-box" }} />
              <span role="group" aria-label="Couleur de l'étiquette" style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {PALETTE.map((c) => <button key={c} type="button" aria-label={`Couleur ${c}`} aria-pressed={nouvelle.couleur === c} className="bouton-rond" onClick={() => setNouvelle({ ...nouvelle, couleur: c })} style={{ width: 24, height: 24, borderRadius: "50%", background: c, border: nouvelle.couleur === c ? `2px solid ${SOMBRE}` : "2px solid #fff", boxShadow: `0 0 0 1px ${BORD}`, cursor: "pointer", padding: 0 }} />)}
              </span>
              {personne && <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, color: SOMBRE }}><input type="checkbox" checked={nouvelle.rattacher} onChange={(e) => setNouvelle({ ...nouvelle, rattacher: e.target.checked })} />Rattacher à {personne.nom}</label>}
              <div style={{ fontSize: 12, color: nouvelle.nom.trim() && problemeNouvelle ? MAUVAIS : MUTED }}>{nouvelle.nom.trim() && problemeNouvelle ? problemeNouvelle : !employeId ? "Choisis d'abord la personne : l'étiquette sera créée dans son équipe." : `Elle sera créée dans l'équipe ${equipe}.`}</div>
              {erreurEtiquette && <div role="alert" style={{ fontSize: 12, color: MAUVAIS }}>{erreurEtiquette}</div>}
              <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
                <button type="button" style={BTN} onClick={() => setNouvelle(null)}>Annuler</button>
                <button type="button" disabled={!!problemeNouvelle} onClick={() => void creerEtiquette()} style={{ ...BTN, background: ACCENT, borderColor: ACCENT, color: "#fff", fontWeight: 700, opacity: problemeNouvelle ? 0.5 : 1 }}>Créer</button>
              </div>
            </div>
          )}
        <label style={libelle}>Note (facultatif)<input type="text" value={note} onChange={(e) => setNote(e.target.value)} maxLength={140} style={{ ...CHAMP, width: "100%", boxSizing: "border-box" }} /></label>
        {valide && !probleme && (
          nomFavori === null
            ? <button type="button" onClick={() => setNomFavori("")} style={{ border: "none", background: "none", color: MUTED, fontWeight: 700, fontSize: 13, cursor: "pointer", fontFamily: "inherit", padding: 0, justifySelf: "start", textDecoration: "underline" }}>Garder comme shift favori</button>
            : (
              <div role="group" aria-label="Nouveau favori" style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) auto auto", gap: 8, alignItems: "center" }}>
                <input type="text" aria-label="Nom du favori" autoFocus placeholder="Nom du favori" maxLength={24} value={nomFavori} onChange={(e) => setNomFavori(e.target.value)} style={{ ...CHAMP, width: "100%", minWidth: 0, boxSizing: "border-box" }} />
                <button type="button" disabled={!nomFavori.trim()} onClick={() => { onFavori({ nom: nomFavori.trim(), debut, fin, equipe, poste_id: posteId || null, pause: pauses.length > 0 ? null : pauseRetenue, pauses, repas }); setNomFavori(null); }} style={{ ...BTN, opacity: nomFavori.trim() ? 1 : 0.5 }}>Ajouter</button>
                <button type="button" onClick={() => setNomFavori(null)} style={{ border: "none", background: "none", color: MUTED, fontSize: 13, cursor: "pointer", fontFamily: "inherit", padding: "6px 2px" }}>Annuler</button>
              </div>
            )
        )}
        {validable && s && (
          <div role="group" aria-label="Heures réelles" style={{ display: "grid", gap: 8, border: `1px solid ${BORD}`, borderRadius: 14, boxShadow: `inset 6px 0 0 ${dejaValide ? BON : ATTENTION}`, padding: "10px 12px 12px 18px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <span style={INTERTITRE}>Heures réelles</span>
              <span style={pastille(dejaValide ? BON : ATTENTION)}>{dejaValide ? "Service validé" : "À valider"}</span>
              {dejaValide && s && signatureValidation(s) && <span style={{ fontSize: 12, color: MUTED }}>{signatureValidation(s)}</span>}
            </div>
            {!dejaValide && s.heures_reelles_debut && (
              <div style={{ fontSize: 12, color: MUTED }}>Pointé sur la tablette : arrivée {hhmm(s.heures_reelles_debut)}{s.heures_reelles_fin ? `, départ ${hhmm(s.heures_reelles_fin)}` : ", pas encore de départ"}.</div>
            )}
            <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr) minmax(0, 1fr)", gap: 10 }}>
              <label style={libelle}>Arrivée<input type="time" aria-label="Arrivée réelle" value={reelDebut} onChange={(e) => setReelDebut(e.target.value)} style={{ ...CHAMP, width: "100%", minWidth: 0, boxSizing: "border-box" }} /></label>
              <label style={libelle}>Départ<input type="time" aria-label="Départ réel" value={reelFin} onChange={(e) => setReelFin(e.target.value)} style={{ ...CHAMP, width: "100%", minWidth: 0, boxSizing: "border-box" }} /></label>
              <label style={libelle}>Pause (min)<input type="number" aria-label="Pause réelle" min={0} step={5} value={reelPause} onChange={(e) => setReelPause(Math.max(0, Number(e.target.value) || 0))} style={{ ...CHAMP, width: "100%", minWidth: 0, boxSizing: "border-box" }} /></label>
            </div>
            <div style={{ fontSize: 13, color: reelOk ? MUTED : MAUVAIS }}>
              {reelOk ? <>Travaillé : <b style={{ color: SOMBRE }}>{formatDuree(reelNet)}</b>{reelEcart !== 0 ? <> · <b style={{ color: SOMBRE }}>{formatEcartMinutes(reelEcart)}</b> par rapport au planning</> : " · comme prévu"}</> : "Indique une arrivée et un départ différents, et une pause plus courte que le service."}
            </div>
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <button type="button" disabled={!reelOk || occupe} onClick={() => onValider({ debut: reelDebut, fin: reelFin, pause: reelPause })} style={{ ...BTN, background: BON, borderColor: BON, color: "#fff", fontWeight: 700, opacity: !reelOk || occupe ? 0.5 : 1 }}>{dejaValide ? "Corriger les heures réelles" : "Valider le service"}</button>
              {dejaValide && <button type="button" disabled={occupe} onClick={onDevalider} style={{ border: "none", background: "none", color: MAUVAIS, fontWeight: 700, fontSize: 13, cursor: "pointer", fontFamily: "inherit", padding: "6px 4px" }}>Dévalider</button>}
            </div>
          </div>
        )}
        {s?.source === "combo" && <div style={{ fontSize: 12.5, color: MUTED, background: "#faf7f1", borderRadius: 10, padding: "8px 12px", lineHeight: 1.5 }}>Shift recopié de Combo : tu peux le modifier ici. Si tu relances « Recopier Combo » sur cette semaine, il reprendra les horaires de Combo.</div>}
        {genants.length > 0 && <div role="note" style={{ fontSize: 12.5, lineHeight: 1.45, color: SOMBRE, background: "#faf7f1", border: `1px solid ${BORD}`, borderRadius: 10, padding: "8px 10px", marginBottom: 8 }}>Cette personne s&apos;est déclarée indisponible ce jour-là : {genants.map((i) => `${plageIndispo(i)}${i.note ? ` (${i.note})` : ""}`).join(" ; ")}. Tu peux quand même enregistrer.</div>}
        <div style={{ fontSize: 13, color: probleme && !aCompleter ? MAUVAIS : MUTED, background: probleme && !aCompleter ? alpha(MAUVAIS, 0.08) : "#faf7f1", borderRadius: 10, padding: "8px 12px" }}>
          {probleme ?? <>{absentCeJour && <span style={{ display: "block", color: ATTENTION, fontWeight: 600, marginBottom: 2 }}>Cette personne a une absence ce jour-là : vérifie avant d&apos;enregistrer.</span>}Durée payée : <b style={{ color: SOMBRE }}>{formatDuree(net)}</b>{pauseRetenue > 0 ? ` · ${pauseRetenue} min de pause` : ""}{resumeRepas(repas) ? ` · ${resumeRepas(repas)}` : ""}{fin < debut ? " · se termine le lendemain" : ""}</>}
        </div>
      </div>
    </VoletDroit>
  );
}
