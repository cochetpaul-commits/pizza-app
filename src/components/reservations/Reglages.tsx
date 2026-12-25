"use client";

import React, { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import { ACCENT, ATTENTION, BORD, BORD_LIGNE, BTN, CADRE, CHAMP, INFO, MAUVAIS, MUTED, OSWALD, SOMBRE, TD, TH, filtre, h1, messageEtat, surligne } from "@/components/ui/charte";
import { EtatVide } from "@/components/ui/EtatVide";
import { Bloc, CadreReglage, Ligne, Rangee, type EtatCadre } from "@/components/reservations/CadreReglage";
import { HeuresTables } from "@/components/reservations/HeuresTables";
import { ListeOrdre, OrdreTables } from "@/components/reservations/OrdreTables";
import { TagFrequence, VisageClient } from "@/components/reservations/TagsClient";
import { ReglagesAppels } from "@/components/reservations/ReglagesAppels";
import { ReglagesEtiquettes } from "@/components/reservations/ReglagesEtiquettes";
import { useBureau, useLargeurMin } from "@/hooks/useBureau";
import { choisirReglage, useReglageNomme } from "@/hooks/useReglageDemande";
import { getParisDate } from "@/lib/dateHelpers";
import { fetchApi } from "@/lib/fetchApi";
import { useEtablissement } from "@/lib/EtablissementContext";
import { useProfile } from "@/lib/ProfileContext";
import {
  CADRES_REGLAGES, ETATS_ZONE, LIBELLE_ETAT_ZONE, LIBELLE_OBLIGATOIRE, LIBELLE_POSITION_JARDIN, LIBELLE_TYPE_PLUIE, LIBELLE_ZONE, PAS_POSSIBLES, POSITIONS_JARDIN,
  TRANCHES, TYPES_PLUIE, ZONES, debutFermeture, dureeTexte, estJourMois, fermetureEnClair, finFermeture, jourMoisEnClair, miseAJourDuCadre,
  type CadreReglages, type Capacites, type Fermeture, type Obligatoires, type ReglagesResa, type ServiceResa, type ZoneResa,
  ETATS_MENU, LIBELLE_STATUT, RACCOURCIS_MAX,
} from "@/lib/reservations";
import {
  CRENEAU_VIDE, EXCEPTION_VIDE, FERMETURE_VIDE, NIVEAU_VIDE, apresEnregistrement, brouillonsDe, changerFermeture, cleOrdreGarde, cleSaisieGardee, controlerCadre, corpsCadre, creneauxProposes, lienReglagesCahier, listeCreneaux, memeBrouillon,
  poserBrouillon, reprendreOrdre, reprendreSaisie, retirerBrouillon, sujetDemande, sujetsDesCadres, sujetsVisibles, texteOrdre, texteSaisie,
  type AncreReglages, type Brouillons, type ContexteReglages, type DatesAvant, type SaisieCreneau, type SaisieException, type SaisieNiveau, type SaisieReglages,
} from "@/lib/reservationsReglages";
import { RENOUVELLEMENT_MINUTES, lirePlan, ordreParZone, planAvec, reperesDe, type PlanSalle } from "@/lib/reservationsPlan";
import { FREQUENCES, REGLE_FREQUENCE } from "@/lib/reservationsFrequence";
import { BORNES_NIVEAUX, LIBELLE_TEINTE_NIVEAU, TEINTES_NIVEAU, visageDuNiveau, type TeinteNiveau } from "@/lib/reservationsNiveaux";
import { gardePosee, peutSortir, poserGarde } from "@/lib/sortieGardee";
import { dureeLisible, type ComptePurge, type DonneesClients } from "@/lib/reservationsDonnees";

/**
 * Réglages du cahier de réservations (24/12/2026), managers et direction : des sous-menus par sujet (une colonne à
 * gauche sur ordinateur et iPad couché, une rangée de pilules en haut sur iPad debout et téléphone), et pour le sujet
 * choisi un ou plusieurs cadres. Chaque cadre a son bouton « Enregistrer », qui n'envoie que ses champs
 * (PUT /api/reservations/reglages : le serveur garde tout le reste). Le sujet choisi est dans l'adresse
 * (`?reglage=<cle>`, clés de SUJETS_REGLAGES) : un lien, le bouton Précédent et un rechargement y ramènent.
 * Changer de sous-menu ne perd rien : les saisies de tous les cadres sont tenues ici tant qu'on reste sur la page, et
 * le sous-menu qui en a une le montre par un point. Quitter la page avec des changements en attente demande
 * confirmation (liens, menus et recherche de l'application par `sortieGardee`, fermeture ou rechargement de l'onglet).
 * Le bouton Précédent du navigateur, quand il sort de la page, ne pose pas la question : les saisies en attente sont
 * donc aussi gardées dans l'onglet (sessionStorage, par établissement) et retrouvées en revenant sur la page, avec
 * leur point « Non enregistré » ; le garde-fou du serveur (`vu`) joue toujours si le cadre a changé entre-temps.
 * Le cahier prévient quand une réservation sort de ces règles, il ne la refuse pas.
 */
const SERVICES: ServiceResa[] = ["midi", "soir"];
const LIBELLE: Record<ServiceResa, string> = { midi: "Midi", soir: "Soir" };
// Du lundi au dimanche à l'écran ; l'indice est celui du calendrier (0 = dimanche)
const JOURS: { indice: number; nom: string }[] = [
  { indice: 1, nom: "Lundi" }, { indice: 2, nom: "Mardi" }, { indice: 3, nom: "Mercredi" }, { indice: 4, nom: "Jeudi" },
  { indice: 5, nom: "Vendredi" }, { indice: 6, nom: "Samedi" }, { indice: 0, nom: "Dimanche" },
];
/** Durées proposées pour une table : de 45 minutes à 4 heures, par quart d'heure */
const DUREES = Array.from({ length: 14 }, (_, i) => 45 + i * 15);
const NOMS_MOIS = ["Janvier", "Février", "Mars", "Avril", "Mai", "Juin", "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre"];
const deuxChiffres = (n: number) => String(n).padStart(2, "0");
const COURT: CSSProperties = { ...CHAMP, width: 110 };
const MOYEN: CSSProperties = { ...CHAMP, width: 130 };
const PETIT_CHAMP: CSSProperties = { display: "grid", gap: 4, fontSize: 13 };
const RETIRER: CSSProperties = { ...BTN, border: "none", background: "transparent", color: MAUVAIS, padding: "6px 4px" };
/** La colonne de l'heure reste en vue quand le tableau des créneaux défile de côté ; le fond vient de la cellule */
const FIGEE: CSSProperties = { position: "sticky", left: 0, zIndex: 1 };
const QUITTER = "Des changements ne sont pas enregistrés. Quitter la page sans les enregistrer ?";
/** La liste des sous-menus tient dans une colonne à gauche à partir de cette largeur de fenêtre (iPad couché, ordinateur) */
const LARGEUR_COLONNE = 1000;
/** Sous la barre du haut de l'application, fixe */
const SOUS_LA_BARRE = "calc(84px + env(safe-area-inset-top, 0px))";
/** Liste en pilules : le titre du sujet s'arrête plus bas, pour que la rangée de pilules, juste au-dessus, reste en vue sous la barre */
const SOUS_LES_PILULES = "calc(140px + env(safe-area-inset-top, 0px))";
const POINT = (couleur: string): CSSProperties => ({ flex: "none", width: 8, height: 8, borderRadius: 4, background: couleur });
/** Lu par les lecteurs d'écran, pas affiché */
const HORS_ECRAN: CSSProperties = { position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)", whiteSpace: "nowrap" };

/**
 * Le code à coller dans le site : le cadre, et quelques lignes qui lui donnent la hauteur que la page annonce
 * (message { reserverHauteur } envoyé par ReserverEnLigne), pour qu'il n'y ait qu'un seul défilement. Seuls les
 * messages venus de ce cadre sont écoutés. Si le site retire le script, le cadre garde 1400 px de haut.
 */
const codeIntegration = (adresse: string, slug: string): string => {
  const id = `reserver-${slug.replace(/[^a-z0-9]+/gi, "-")}`;
  return `<iframe id="${id}" src="${adresse}" title="Réserver une table" style="width:100%;max-width:560px;height:1400px;border:0;" loading="lazy"></iframe>
<script>window.addEventListener("message",function(e){var f=document.getElementById("${id}");if(f&&e.source===f.contentWindow&&e.data&&e.data.reserverHauteur>0){f.style.height=Math.ceil(e.data.reserverHauteur)+"px";}});</script>`;
};

type Donnees = { etabId: string; reglages: ReglagesResa; capacites: Capacites; lienSuivi: boolean; plansLisibles: boolean; modifiable: boolean; plans: Plans | null };
/** Les plans de salle lus avec les réglages ; `version` null : jamais enregistrés, ce sont ceux de départ */
type Plans = { plan: PlanSalle; version: string | null };
type Reponse = { reglages?: ReglagesResa; capacites?: Capacites; dates?: DatesAvant; lienSuivi?: boolean; plansLisibles?: boolean; plan?: unknown; planVersion?: string | null; modifiable?: boolean; error?: string; conflit?: boolean; cadreChange?: boolean };
const SANS_PLACES: Capacites = { salle: null, pergolas: null, jardin: null };
const entetes = (etabId: string) => ({ "Content-Type": "application/json", "x-etablissement-id": etabId });

export function ReglagesCahier() {
  const bureau = useBureau();
  const { current: etab, isGroupView } = useEtablissement();
  const { role } = useProfile();
  const demande = useReglageNomme();
  const etabId = etab?.id ?? null;
  const piccola = (etab?.slug ?? "").includes("piccola");
  const direction = role === "group_admin";
  const [donnees, setDonnees] = useState<Donnees | null>(null);
  const [panne, setPanne] = useState<{ etabId: string; message: string } | null>(null);
  const [tour, setTour] = useState(0);
  useEffect(() => {
    if (!etabId || piccola || isGroupView) return;
    let annule = false;
    (async () => {
      const res = await fetchApi("/api/reservations/reglages", { headers: entetes(etabId) }).catch(() => null);
      const j = res ? ((await res.json().catch(() => null)) as Reponse | null) : null;
      if (annule) return;
      if (!res || !res.ok || !j?.reglages) { setPanne({ etabId, message: j?.error ?? "Connexion perdue : les réglages n'ont pas pu être lus." }); return; }
      setPanne(null);
      setDonnees({ etabId, reglages: j.reglages, capacites: { ...SANS_PLACES, ...j.capacites }, lienSuivi: j.lienSuivi !== false, plansLisibles: j.plansLisibles !== false, modifiable: !!j.modifiable, plans: j.plan ? { plan: lirePlan(j.plan), version: j.planVersion ?? null } : null });
    })();
    return () => { annule = true; };
  }, [etabId, piccola, isGroupView, tour]);

  // Plus large que les autres pages (900) : la colonne des sous-menus prend sa place à gauche, les champs gardent la leur
  const page: CSSProperties = { maxWidth: 1100, margin: "0 auto", padding: bureau ? "18px 28px 80px" : "12px 14px 80px" };
  const tete = (
    <div style={{ marginBottom: 16 }}>
      <Link href="/reservations" style={{ fontSize: 13, color: MUTED, textDecoration: "none" }}>‹ Cahier de réservations</Link>
      <h1 style={{ ...h1(bureau), marginTop: 8 }}>Réglages du cahier</h1>
      <div style={{ fontSize: 13, color: MUTED, marginTop: 4 }}>Le cahier prévient quand une réservation sort de ces règles, il ne la refuse pas. Choisissez un sujet ; chaque cadre s&apos;enregistre seul.</div>
    </div>
  );
  if (isGroupView || !etab || !etabId) return <div style={page}>{tete}<EtatVide titre="Choisissez un établissement" texte="Les réglages du cahier se tiennent par restaurant." /></div>;
  if (piccola) return <div style={page}>{tete}<EtatVide titre="Cahier ouvert à Bello Mio" texte="Les réservations de Piccola Mia ne sont pas encore tenues ici." /></div>;
  const lues = donnees && donnees.etabId === etabId ? donnees : null;
  if (!lues) {
    const message = panne && panne.etabId === etabId ? panne.message : null;
    return (
      <div style={page}>{tete}
        {message
          ? <EtatVide titre="Réglages non lus" texte={message} action={<button type="button" style={BTN} onClick={() => setTour((t) => t + 1)}>Réessayer</button>} />
          : <div style={{ textAlign: "center", color: MUTED, fontSize: 13, padding: 40 }}>Chargement…</div>}
      </div>
    );
  }
  if (!lues.modifiable) return <div style={page}>{tete}<EtatVide titre="Réglages réservés" texte="Les réglages du cahier sont réservés aux managers et à la direction." /></div>;
  return (
    <div style={page}>{tete}
      {panne && panne.etabId === etabId && (
        <div role="alert" style={{ ...messageEtat(MAUVAIS), display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10, marginBottom: 16 }}>
          <span style={{ flex: "1 1 200px", minWidth: 0 }}>Les réglages n&apos;ont pas pu être relus : la page montre ceux qu&apos;elle avait lus avant.</span>
          <button type="button" style={BTN} onClick={() => setTour((t) => t + 1)}>Réessayer</button>
        </div>
      )}
      <Cadres key={etabId} donnees={lues} slug={etab.slug ?? ""} direction={direction} sujet={sujetDemande(demande, direction)} nomme={demande != null}
        relire={() => setTour((t) => t + 1)}
        enregistres={(reglages, capacites) => setDonnees((d) => (d && d.etabId === etabId ? { ...d, reglages, capacites } : d))}
        plansEnregistres={(plans) => setDonnees((d) => (d && d.etabId === etabId ? { ...d, plans } : d))} />
    </div>
  );
}

type PropsCadre<C extends CadreReglages> = { b: Brouillons[C]; poser: (v: Brouillons[C]) => void; ctx: ContexteReglages };

function Cadres({ donnees, slug, direction, sujet, nomme, relire, enregistres, plansEnregistres }: {
  donnees: Donnees; slug: string; direction: boolean;
  /** Le sous-menu que dit l'adresse (le premier si elle n'en dit aucun) */
  sujet: AncreReglages;
  /** L'adresse nomme un sous-menu : à l'arrivée, le clavier part de son titre */
  nomme: boolean;
  relire: () => void;
  enregistres: (r: ReglagesResa, c: Capacites) => void;
  plansEnregistres: (p: Plans) => void;
}) {
  const colonne = useLargeurMin(LARGEUR_COLONNE);
  const { reglages, capacites, etabId } = donnees;
  const ctx = useMemo<ContexteReglages>(() => ({ reglages, capacites }), [reglages, capacites]);
  const base = useMemo(() => brouillonsDe(ctx), [ctx]);
  // Ce que chaque cadre a en cours de saisie, quel que soit le sous-menu affiché ; absent tant qu'on n'y a pas touché
  // (le cadre montre alors ce qui est enregistré), avec la date de modification du cadre lue quand la saisie a commencé (`vus`)
  // Les créneaux proposés (horaires et écart enregistrés) : « Créneau par créneau » ne compte que ceux-là
  const proposes = useMemo(() => creneauxProposes(reglages), [reglages]);
  // Au premier affichage, la saisie gardée dans l'onglet est reprise (sortie de la page par le bouton Précédent)
  const [saisie, setSaisie] = useState<SaisieReglages>(() => {
    let texte: string | null = null;
    try { texte = window.sessionStorage.getItem(cleSaisieGardee(etabId)); } catch { /* onglet sans mémoire : rien à reprendre */ }
    return reprendreSaisie(texte, base, proposes);
  });
  useEffect(() => {
    try {
      const texte = texteSaisie(saisie);
      if (texte) window.sessionStorage.setItem(cleSaisieGardee(etabId), texte);
      else window.sessionStorage.removeItem(cleSaisieGardee(etabId));
    } catch { /* onglet sans mémoire : la saisie reste tenue par la page */ }
  }, [saisie, etabId]);
  const { brouillons } = saisie;
  const [etats, setEtats] = useState<Partial<Record<CadreReglages, EtatCadre>>>({});
  const valeur = <C extends CadreReglages>(c: C): Brouillons[C] => (brouillons[c] ?? base[c]) as Brouillons[C];
  const modifie = <C extends CadreReglages>(c: C): boolean => brouillons[c] != null && !memeBrouillon(c, brouillons[c] as Brouillons[C], base[c], proposes);
  const poserEtat = (c: CadreReglages, e: EtatCadre | null) => setEtats((p) => ({ ...p, [c]: e ?? undefined }));
  // Toucher un cadre efface son « Enregistré » ou son message d'erreur, pas un envoi en cours
  const poser = <C extends CadreReglages>(c: C) => (v: Brouillons[C]) => { setSaisie((s) => poserBrouillon(s, c, v, base, reglages.modifs, proposes)); setEtats((p) => (p[c]?.envoi ? p : { ...p, [c]: undefined })); };
  const annuler = (c: CadreReglages) => { setSaisie((s) => retirerBrouillon(s, c)); poserEtat(c, null); };
  const modifies = CADRES_REGLAGES.filter((c) => modifie(c));
  // L'ordre des tables se range dans les plans de salle : il a sa saisie et son envoi à lui (/api/reservations/plan), avec
  // la version des plans lue quand la saisie a commencé
  const { plans } = donnees;
  const [ordre, setOrdre] = useState<{ liste: string[]; depuis: Plans } | null>(() => {
    if (!plans) return null;
    let texte: string | null = null;
    try { texte = window.sessionStorage.getItem(cleOrdreGarde(etabId)); } catch { /* onglet sans mémoire : rien à reprendre */ }
    const gardee = reprendreOrdre(texte, plans.version);
    return gardee ? { liste: gardee, depuis: plans } : null;
  });
  // Gardé dans l'onglet comme les autres saisies. Plans illisibles : ce qui était gardé attend
  const plansLus = plans != null;
  useEffect(() => {
    try {
      if (ordre) window.sessionStorage.setItem(cleOrdreGarde(etabId), texteOrdre(ordre.liste, ordre.depuis.version));
      else if (plansLus) window.sessionStorage.removeItem(cleOrdreGarde(etabId));
    } catch { /* onglet sans mémoire : la saisie reste tenue par la page */ }
  }, [ordre, etabId, plansLus]);
  const [etatOrdre, setEtatOrdre] = useState<EtatCadre>({});
  const planOrdre = ordre?.depuis.plan ?? plans?.plan ?? null;
  const reperes = planOrdre ? reperesDe(planOrdre) : null, reperesVus = reperes && ordre ? { ...reperes, ordre: ordre.liste } : reperes;
  const ordreModifie = !!planOrdre && !!reperes && !!reperesVus && !!ordre && JSON.stringify(ordreParZone(planOrdre.salles, reperesVus)) !== JSON.stringify(ordreParZone(planOrdre.salles, reperes));
  const enregistrerOrdre = async () => {
    if (!ordre || !reperesVus || !ordreModifie || etatOrdre.envoi) return;
    setEtatOrdre({ envoi: true });
    const { depuis } = ordre;
    const res = await fetchApi("/api/reservations/plan", { method: "PUT", headers: entetes(etabId), body: JSON.stringify({ plan: planAvec(depuis.plan.salles, reperesVus), version: depuis.version }) }).catch(() => null);
    const j = res ? ((await res.json().catch(() => null)) as { plan?: unknown; version?: string | null; error?: string } | null) : null;
    if (!res || !res.ok || !j?.plan) {
      const change = res?.status === 409;
      setEtatOrdre({ erreur: change ? "Les plans de salle ont été modifiés sur un autre poste : la page les relit, refaites votre changement." : j?.error ?? (res ? "L'ordre n'a pas pu être enregistré. Réessayez." : "Connexion perdue : l'enregistrement n'est pas confirmé. La page relit les plans : vérifiez l'ordre.") });
      // Sans réponse ou plans changés ailleurs : la saisie repart de ce qui est en base
      if (!res || change) { setOrdre(null); relire(); }
      return;
    }
    plansEnregistres({ plan: lirePlan(j.plan), version: j.version ?? null });
    setOrdre(null); setEtatOrdre({ ok: true });
  };
  const enAttente = modifies.length > 0 || ordreModifie;

  const sujets = sujetsVisibles(direction);
  const rang = Math.max(0, sujets.findIndex((s) => s.cle === sujet));
  const courant = sujets[rang];
  const avecPlans = (l: AncreReglages[], oui: boolean): AncreReglages[] => (oui && !l.includes("plans") ? [...l, "plans"] : l);
  const nonEnregistres = avecPlans(sujetsDesCadres(modifies), ordreModifie);
  const enErreur = avecPlans(sujetsDesCadres(CADRES_REGLAGES.filter((c) => !!etats[c]?.erreur)), !!etatOrdre.erreur);
  const titreSujet = (cle: AncreReglages) => sujets.find((s) => s.cle === cle)?.titre ?? "";

  // Changer de sous-menu : le clavier et le lecteur d'écran repartent du titre du sujet, ramené en vue s'il ne l'était
  // plus. À l'arrivée sur la page, seulement si l'adresse nomme un sous-menu (Paramètres, lien copié, rechargement).
  const titre = useRef<HTMLHeadingElement>(null);
  const arrivee = useRef(true);
  useEffect(() => {
    const premiere = arrivee.current;
    arrivee.current = false;
    const el = titre.current;
    if (!el || (premiere && !nomme)) return;
    el.focus({ preventScroll: true });
    el.scrollIntoView({ block: "nearest" });
  }, [sujet, nomme]);
  // La rangée de pilules défile de côté : celle du sujet choisi est ramenée au milieu
  const liste = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const rangee = liste.current;
    const pilule = rangee?.querySelector<HTMLElement>("[aria-current=\"page\"]");
    if (colonne || !rangee || !pilule) return;
    rangee.scrollTo({ left: pilule.offsetLeft - (rangee.clientWidth - pilule.offsetWidth) / 2 });
  }, [sujet, colonne]);
  // Des changements pas encore enregistrés, dans n'importe quel sous-menu : fermer l'onglet, recharger, suivre un lien
  // de l'application ou en sortir par un menu (compte, notifications, recherche, établissement, déconnexion : ils
  // demandent `peutSortir`) demande confirmation
  useEffect(() => {
    if (!enAttente) return;
    poserGarde(() => window.confirm(QUITTER));
    // La garde est levée dès qu'une sortie a été acceptée : la question n'est pas reposée par le navigateur
    const fermeture = (e: BeforeUnloadEvent) => { if (gardePosee()) e.preventDefault(); };
    const lien = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>("a[href]") : null;
      // Un lien vers cette même page (un autre sous-menu) ne fait rien perdre : pas de question
      if (!a || a.target === "_blank" || a.origin !== window.location.origin || a.pathname === window.location.pathname) return;
      if (!peutSortir()) { e.preventDefault(); e.stopPropagation(); }
    };
    window.addEventListener("beforeunload", fermeture);
    document.addEventListener("click", lien, true);
    return () => { poserGarde(null); window.removeEventListener("beforeunload", fermeture); document.removeEventListener("click", lien, true); };
  }, [enAttente]);

  const enregistrer = async <C extends CadreReglages>(c: C) => {
    const b = brouillons[c] as Brouillons[C] | undefined;
    if (!b || etats[c]?.envoi) return;
    const probleme = controlerCadre(c, b, ctx);
    if (probleme) { poserEtat(c, { erreur: probleme }); return; }
    poserEtat(c, { envoi: true });
    // `vu` : la dernière modification de ce cadre lue quand cette saisie a commencé (pas celle des réglages relus
    // depuis) ; le serveur refuse si un autre poste a changé le cadre entre-temps
    const corps = { ...corpsCadre(c, b, ctx), cadre: c, vu: saisie.vus[c] ?? null };
    const res = await fetchApi("/api/reservations/reglages", { method: "PUT", headers: entetes(etabId), body: JSON.stringify(corps) }).catch(() => null);
    const j = res ? ((await res.json().catch(() => null)) as Reponse | null) : null;
    if (!res || !res.ok || !j?.reglages) {
      // Sans réponse, la page ne sait pas si le serveur a écrit : elle ne dit pas que rien n'est enregistré, elle relit
      poserEtat(c, { erreur: j?.error ?? (res ? "Ce cadre n'a pas pu être enregistré. Réessayez." : "Connexion perdue : l'enregistrement n'est pas confirmé. La page relit les réglages : vérifiez que ce cadre est bien enregistré.") });
      // Le cadre a été changé sur un autre poste : la saisie est abandonnée, pour que le cadre montre ce qui est en base
      // (la garder afficherait les anciennes valeurs, et un second appui passerait par-dessus le changement de l'autre)
      if (j?.cadreChange) setSaisie((s) => retirerBrouillon(s, c));
      // Tout sauf une saisie à corriger (changé sur un autre poste, enregistrement à moitié fait, réponse perdue) : on relit ce qui est en base
      if (!res || res.status !== 400) relire();
      return;
    }
    const lus = j.reglages;
    enregistres(lus, { ...SANS_PLACES, ...j.capacites });
    // Ce qui a été saisi pendant l'envoi reste à l'écran, à enregistrer à son tour. Les autres cadres que cet envoi a
    // datés (`dates`) ne passent pas pour changés sur un autre poste
    const dates = j.dates;
    setSaisie((s) => apresEnregistrement(s, c, b, lus.modifs, dates));
    poserEtat(c, { ok: true });
  };

  /** Ce que tout cadre qui s'enregistre reçoit : son état, sa date de mise à jour, ses deux boutons */
  const commun = <C extends CadreReglages>(c: C) => ({
    id: c, modifie: modifie(c), etat: etats[c], miseAJour: miseAJourDuCadre(reglages.modifs, c),
    enregistrer: () => { void enregistrer(c); }, annuler: () => annuler(c),
  });
  const passe = <C extends CadreReglages>(c: C): PropsCadre<C> => ({ b: valeur(c), poser: poser(c), ctx });

  /** Les cadres du sous-menu choisi */
  const cadresDe = (cle: AncreReglages): ReactNode => {
    switch (cle) {
      case "horaires": return (
        <>
          <CadreReglage titre="Horaires de réservation" sous="Premier et dernier créneau proposés à la réservation, pas les heures d'ouverture de la porte." {...commun("heures")}><CadreHeures {...passe("heures")} /></CadreReglage>
          <CadreReglage titre="Jours d'ouverture" sous="Les services ouverts chaque jour de la semaine." {...commun("ouverture")}><CadreOuverture {...passe("ouverture")} /></CadreReglage>
        </>
      );
      case "creneaux": return (
        <>
          <CadreReglage titre="Écart et couverts par créneau" {...commun("ecart")}><CadreEcart {...passe("ecart")} /></CadreReglage>
          <CadreReglage titre="Durée d'une table" sous="Le temps prévu à table selon la taille du groupe. Il sert à dire quand la table se libère ; un créneau peut avoir ses propres durées, dans le cadre « Créneau par créneau »." {...commun("durees")}><CadreDurees {...passe("durees")} /></CadreReglage>
          <CadreReglage titre="Créneau par créneau"
            sous="Ce qui est laissé vide ou en gris suit la règle du service. « En ligne : non » ferme le créneau à la réservation en ligne du site (le client lit « Cet horaire se réserve par téléphone ») ; l'équipe peut toujours y prendre une réservation. Les créneaux sont ceux des horaires (sous-menu « Horaires ») et de l'écart enregistrés."
            {...commun("par-creneau")}><CadreParCreneau {...passe("par-creneau")} /></CadreReglage>
        </>
      );
      case "places": {
        const p = valeur("capacites");
        return (
          <>
            <CadreReglage titre="Places"
              sous={<>
                {/^\d+$/.test(p.salle.trim()) && /^\d+$/.test(p.pergolas.trim()) ? `${Number(p.salle) + Number(p.pergolas)} places à l'abri, salle et pergolas ensemble. ` : "Pour compter les pergolas à part, indiquez leurs places et retirez-les de la salle. "}
                Les places à l&apos;abri et celles du jardin sont les mêmes que dans Objectifs : les changer ici change aussi le taux de remplissage des analyses.
              </>}
              {...commun("capacites")}><CadreCapacites {...passe("capacites")} /></CadreReglage>
            <CadreReglage titre="Le jardin et la pluie" {...commun("jardin")}><CadreJardin {...passe("jardin")} /></CadreReglage>
          </>
        );
      }
      case "zones": return <CadreReglage titre="Zones par service" sous="En ligne : proposée au client sur le site. À la main : placée par l'équipe seulement. Fermée : jamais proposée sur ce service ; la fiche prévient si l'équipe y place quand même une réservation." {...commun("zones")}><CadreZones {...passe("zones")} /></CadreReglage>;
      case "prise": return (
        <>
          <CadreReglage titre="Prise de réservation" {...commun("prise")}><CadrePrise {...passe("prise")} /></CadreReglage>
          <CadreReglage titre="Boutons rapides de la liste" {...commun("raccourcis")}><CadreRaccourcis {...passe("raccourcis")} /></CadreReglage>
        </>
      );
      case "exceptions": return (
        <>
          <CadreReglage titre="Exceptions sur un service"
            sous="Pour un jour ou une période : un service fermé, ou ouvert avec d'autres horaires ou une autre limite par créneau. Ce qui est laissé vide garde le réglage habituel. Une exception « ouvert » ouvre aussi un jour habituellement fermé. Si un créneau a sa propre limite de couverts, la plus stricte des deux s'applique."
            {...commun("exceptions-service")}><CadreExceptions {...passe("exceptions-service")} /></CadreReglage>
          <CadreReglage titre="Fermetures exceptionnelles" sous="Le restaurant entier est fermé, du premier service choisi au dernier compris (congés, privatisation…). Ouvert le midi et fermé le soir d'un jour : ce jour des deux côtés, « Soir » des deux côtés." {...commun("fermetures")}><CadreFermetures {...passe("fermetures")} /></CadreReglage>
        </>
      );
      case "en-ligne": return (
        <>
          <CadreReglage titre="Ouverture et règles" {...commun("regles-en-ligne")}><CadreReglesEnLigne {...passe("regles-en-ligne")} /></CadreReglage>
          <CadreReglage titre="E-mails et rappel" {...commun("emails")}><CadreEmails {...passe("emails")} lienSuivi={donnees.lienSuivi} /></CadreReglage>
          <CadreReglage titre="Après la visite" sous="Ces e-mails partent le lendemain en fin de matinée, pour vous laisser le temps de corriger un état." {...commun("suites")}><CadreSuites {...passe("suites")} /></CadreReglage>
          <CadreLien slug={slug} />
        </>
      );
      case "telephone": return <><CadreReglage titre="Téléphone du restaurant" {...commun("telephone")}><CadreTelephone {...passe("telephone")} /></CadreReglage><ReglagesAppels key={etabId} etabId={etabId} /></>;
      case "plans": return (
        <>
        <CadreReglage id="plans" titre="Plans de salle"
          sous={donnees.plansLisibles ? "Créer les salles, choisir leur taille, poser et placer les tables rondes, carrées ou rectangles." : "Les plans de salle n'ont pas pu être lus : l'atelier ne peut pas s'ouvrir pour le moment."}
          action={donnees.plansLisibles ? <Link href="/reservations?reglage=atelier" style={{ ...BTN, textDecoration: "none" }}>Ouvrir l&apos;atelier</Link> : undefined} />
        <CadreReglage titre="Ordre des zones" sous="Quand le client n'a pas de préférence, on cherche une table dans cet ordre : d'abord une table à la bonne taille dans chaque zone, puis seulement une table plus grande. La bonne taille se lit entre « au moins » et « au plus » dans l'atelier : une table de 8 réglée à 1 au moins compte comme à la bonne taille pour 2. Le jardin ne compte que lorsqu'il est ouvert." {...commun("ordre-zones")}>
          <Bloc><div style={{ maxWidth: 420, minWidth: 0 }}><ListeOrdre nom="Ordre des zones" elements={valeur("ordre-zones").ordreZones.map((z) => ({ cle: z, nom: LIBELLE_ZONE[z] }))} changer={(l) => poser("ordre-zones")({ ordreZones: l as ZoneResa[] })} /></div></Bloc>
        </CadreReglage>
        <CadreReglage titre="Deuxième service" {...commun("deuxieme-service")}>
          <Ligne large libelle="Regrouper le deuxième service" aide={`À taille et zone égales, on reprend d'abord une table qui se libère juste avant, ${RENOUVELLEMENT_MINUTES} minutes au plus avant l'heure demandée. Éteint : seul l'ordre des tables compte.`}>
            <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, cursor: "pointer", minHeight: 40 }}>
              <input type="checkbox" checked={valeur("deuxieme-service").regrouper} onChange={(e) => poser("deuxieme-service")({ regrouper: e.target.checked })} />
              Reprendre d&apos;abord les tables qui se libèrent
            </label>
          </Ligne>
        </CadreReglage>
        <CadreReglage titre="Heures d'ouverture des tables" sous="Les heures d'arrivée acceptées par une zone ou par quelques tables. En dehors, la table n'est jamais attribuée d'office et le site ne la propose pas ; l'équipe peut la choisir à la main, la fiche prévient. Une table suit à la fois ses règles et celles de sa zone." {...commun("heures-tables")}>
          {plans ? <HeuresTables regles={valeur("heures-tables").regles} poser={(regles) => poser("heures-tables")({ regles })} plan={plans.plan} horaires={reglages.horaires} />
            : <Bloc><div style={{ fontSize: 13, color: MUTED }}>Les plans de salle n&apos;ont pas pu être lus : les règles ne se modifient pas pour le moment.</div></Bloc>}
        </CadreReglage>
        {/* En dernier : ses trois listes sont longues */}
        {planOrdre && reperesVus && (
          <CadreReglage id="ordre-tables" titre="Ordre des tables" sous={`Dans chaque zone, la table qui laisse le moins de places vides passe en premier. À égalité, c'est la première de sa liste.${plans && plans.version === null ? " Vos plans n'ont jamais été enregistrés : enregistrer l'ordre enregistre aussi les plans de départ." : ""}`}
            modifie={ordreModifie} etat={etatOrdre} enregistrer={() => { void enregistrerOrdre(); }} annuler={() => { setOrdre(null); setEtatOrdre({}); }}>
            <Bloc><OrdreTables salles={planOrdre.salles} reperes={reperesVus} changer={(liste) => { if (etatOrdre.envoi || !(ordre?.depuis ?? plans)) return; setOrdre({ liste, depuis: ordre?.depuis ?? plans! }); setEtatOrdre({}); }} /></Bloc>
          </CadreReglage>
        )}
        </>
      );
      case "etiquettes": return <ReglagesEtiquettes etabId={etabId} />;
      case "habitues": return <CadreReglage titre="Statut selon le nombre de visites" sous="Un visage à côté du nom du client, posé tout seul par le cahier, sans rien écrire sur sa fiche." {...commun("habitues")}><CadreHabitues {...passe("habitues")} /></CadreReglage>;
      case "clients": return (
        <>
        <CadreReglage titre="Données des clients" sous="Ce que la page de réservation dit aux clients sur leurs données, et combien de temps elles sont gardées. La réservation en ligne ne s'ouvre pas tant que la société et l'adresse ne sont pas enregistrées." {...commun("donnees")}><CadreDonnees {...passe("donnees")} etabId={etabId} enregistre={reglages.donnees} /></CadreReglage>
        <CadreReglage id="clients" titre="Fichier clients"
          sous="Voir, chercher et créer les fiches des clients. L'import reprend dans le cahier les clients enregistrés dans Zenchef : une fiche par numéro de téléphone, avec ses étiquettes, ses notes et ses venues passées."
          action={
            <span style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <Link href="/reservations/clients" style={{ ...BTN, textDecoration: "none" }}>Fichier clients</Link>
              <Link href="/reservations/import-clients" style={{ ...BTN, textDecoration: "none" }}>Importer depuis Zenchef</Link>
            </span>
          } />
        </>
      );
    }
  };

  /** Un appui simple change de sous-menu sur place, sans recharger ; un appui avec une touche (nouvel onglet…) suit le lien */
  const aller = (e: React.MouseEvent, cle: AncreReglages) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    choisirReglage(cle);
  };
  const lienSujet = (actif: boolean): CSSProperties => (colonne
    ? { display: "flex", alignItems: "center", gap: 8, margin: 4, padding: "9px 12px", borderRadius: 10, fontSize: 14, color: SOMBRE, textDecoration: "none", fontWeight: actif ? 700 : 500, ...(actif ? surligne(ACCENT) : { background: "transparent", border: "1px solid transparent" }) }
    : { ...filtre(actif), display: "inline-flex", alignItems: "center", gap: 6, padding: "8px 14px", textDecoration: "none", whiteSpace: "nowrap" });
  const autresEnErreur = enErreur.filter((cle) => cle !== courant.cle);
  // Le sujet affiché dit déjà ses changements en attente (pastille du cadre, point dans la liste) : le bandeau ne parle
  // que des autres, et n'apparaît donc pas sous le doigt pendant une saisie
  const autresNonEnregistres = nonEnregistres.filter((cle) => cle !== courant.cle);
  const precedent = rang > 0 ? sujets[rang - 1] : null, suivant = rang < sujets.length - 1 ? sujets[rang + 1] : null;

  return (
    <div style={{ display: "grid", gridTemplateColumns: colonne ? "210px minmax(0, 1fr)" : "minmax(0, 1fr)", gap: colonne ? 20 : 14, alignItems: "start" }}>
      <nav aria-label="Sous-menus des réglages" style={colonne ? { position: "sticky", top: "calc(var(--topbar-desktop-height, 0px) + 14px)", minWidth: 0 } : { minWidth: 0 }}>
        <ul ref={liste} style={colonne
          ? { ...CADRE, listStyle: "none", margin: 0, padding: 0 }
          : { listStyle: "none", margin: 0, padding: "2px 0 6px", display: "flex", gap: 6, overflowX: "auto", position: "relative" }}>
          {sujets.map((s, i) => {
            const actif = s.cle === courant.cle, erreur = enErreur.includes(s.cle), attente = nonEnregistres.includes(s.cle);
            return (
              <li key={s.cle} style={colonne ? { borderTop: i > 0 ? `1px solid ${BORD_LIGNE}` : undefined } : { flex: "none" }}>
                <Link href={lienReglagesCahier(s.cle)} prefetch={false} scroll={false} aria-current={actif ? "page" : undefined} onClick={(e) => aller(e, s.cle)} style={lienSujet(actif)}>
                  <span style={colonne ? { flex: 1, minWidth: 0 } : undefined}>{s.titre}</span>
                  {(erreur || attente) && (
                    <>
                      <span aria-hidden="true" title={erreur ? "Enregistrement à revoir" : "Non enregistré"} style={POINT(erreur ? MAUVAIS : ATTENTION)} />
                      <span style={HORS_ECRAN}>{erreur ? ", enregistrement à revoir" : ", non enregistré"}</span>
                    </>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
      <section aria-labelledby="sujet-titre" style={{ display: "grid", gap: 16, minWidth: 0 }}>
        <h2 id="sujet-titre" ref={titre} tabIndex={-1} style={{ fontFamily: OSWALD, fontWeight: 700, fontSize: 20, textTransform: "uppercase", letterSpacing: ".03em", color: SOMBRE, margin: 0, outline: "none", scrollMarginTop: colonne ? SOUS_LA_BARRE : SOUS_LES_PILULES }}>{courant.titre}</h2>
        {autresNonEnregistres.length > 0 && (
          <div role="status" style={messageEtat(ATTENTION)}>
            Changements non enregistrés dans : {autresNonEnregistres.map(titreSujet).join(", ")}. Ils restent en mémoire tant que vous êtes sur cette page ; chaque cadre a son bouton « Enregistrer ».
          </div>
        )}
        {autresEnErreur.length > 0 && (
          <div role="alert" style={messageEtat(MAUVAIS)}>Un enregistrement n&apos;a pas abouti dans : {autresEnErreur.map(titreSujet).join(", ")}. Le cadre concerné dit pourquoi.</div>
        )}
        {cadresDe(courant.cle)}
        {!colonne && (precedent || suivant) && (
          <nav aria-label="Sous-menu précédent et suivant" style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
            {precedent ? <Link href={lienReglagesCahier(precedent.cle)} prefetch={false} scroll={false} onClick={(e) => aller(e, precedent.cle)} style={{ ...BTN, textDecoration: "none" }}>‹ {precedent.titre}</Link> : <span />}
            {suivant ? <Link href={lienReglagesCahier(suivant.cle)} prefetch={false} scroll={false} onClick={(e) => aller(e, suivant.cle)} style={{ ...BTN, textDecoration: "none" }}>{suivant.titre} ›</Link> : <span />}
          </nav>
        )}
      </section>
    </div>
  );
}

function CadreHeures({ b, poser, ctx }: PropsCadre<"heures">) {
  const changerHeure = (s: ServiceResa, borne: "debut" | "fin", v: string) => poser({ horaires: { ...b.horaires, [s]: { ...b.horaires[s], [borne]: v } } });
  // Les créneaux que donnent les horaires en cours de saisie, avec l'écart enregistré (sous-menu « Créneaux »)
  const apercu = (s: ServiceResa) => {
    const liste = listeCreneaux(s, b.horaires, ctx.reglages.pas, ctx.reglages);
    return liste.length === 0 ? undefined : `${liste.length} créneau${liste.length > 1 ? "x" : ""}, de ${liste[0]} à ${liste[liste.length - 1]}`;
  };
  return (
    <>
      {SERVICES.map((s) => (
        <Ligne key={s} libelle={LIBELLE[s]} aide={apercu(s)}>
          <Rangee>
            <input type="time" value={b.horaires[s].debut} onChange={(e) => changerHeure(s, "debut", e.target.value)} style={COURT} aria-label={`Premier créneau du ${LIBELLE[s].toLowerCase()}`} />
            <span style={{ color: MUTED, fontSize: 13 }}>à</span>
            <input type="time" value={b.horaires[s].fin} onChange={(e) => changerHeure(s, "fin", e.target.value)} style={COURT} aria-label={`Dernier créneau du ${LIBELLE[s].toLowerCase()}`} />
          </Rangee>
        </Ligne>
      ))}
    </>
  );
}

function CadreOuverture({ b, poser }: PropsCadre<"ouverture">) {
  const basculer = (indice: number, s: ServiceResa) => poser({ ouverture: b.ouverture.map((j, i) => (i === indice ? { ...j, [s]: !j[s] } : j)) });
  return (
    <Bloc>
      <div style={{ border: `1px solid ${BORD}`, borderRadius: 14, overflow: "hidden" }}>
        <table style={{ borderCollapse: "collapse", width: "100%" }}>
          <thead>
            <tr><th style={TH}>Jour</th>{SERVICES.map((s) => <th key={s} style={{ ...TH, textAlign: "center", width: 110 }}>{LIBELLE[s]}</th>)}</tr>
          </thead>
          <tbody>
            {JOURS.map(({ indice, nom }) => (
              <tr key={indice}>
                <td style={{ ...TD, fontWeight: 600 }}>{nom}</td>
                {SERVICES.map((s) => {
                  const ouvert = b.ouverture[indice][s];
                  return (
                    <td key={s} style={{ ...TD, textAlign: "center" }}>
                      <button type="button" aria-pressed={ouvert} aria-label={`${nom} ${LIBELLE[s].toLowerCase()}`} style={{ ...filtre(ouvert), minWidth: 78, color: ouvert ? "#1a1a1a" : MUTED }} onClick={() => basculer(indice, s)}>{ouvert ? "Ouvert" : "Fermé"}</button>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Bloc>
  );
}

function CadreEcart({ b, poser }: PropsCadre<"ecart">) {
  return (
    <>
      <Ligne libelle="Un créneau toutes les">
        <Rangee gap={6}>
          {PAS_POSSIBLES.map((p) => <button key={p} type="button" aria-pressed={b.pas === p} style={filtre(b.pas === p)} onClick={() => poser({ ...b, pas: p })}>{p} min</button>)}
        </Rangee>
      </Ligne>
      <Ligne libelle="Couverts au plus par créneau" aide="La limite par créneau étale les arrivées pour la cuisine. Vide : pas de limite.">
        <input inputMode="numeric" value={b.maxParCreneau} onChange={(e) => poser({ ...b, maxParCreneau: e.target.value })} placeholder="Sans limite" style={MOYEN} aria-label="Couverts au plus par créneau" />
      </Ligne>
    </>
  );
}

function CadreDurees({ b, poser }: PropsCadre<"durees">) {
  return (
    <Bloc>
      <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
        {TRANCHES.map((t, i) => (
          <label key={t.min} style={PETIT_CHAMP}>{t.libelle} couverts
            <select value={b.durees[i]} onChange={(e) => poser({ durees: b.durees.map((x, k) => (k === i ? Number(e.target.value) : x)) })} style={COURT}>
              {DUREES.map((m) => <option key={m} value={m}>{dureeTexte(m)}</option>)}
            </select>
          </label>
        ))}
      </div>
    </Bloc>
  );
}

function CadreParCreneau({ b, poser, ctx }: PropsCadre<"par-creneau">) {
  const [serviceVu, setServiceVu] = useState<ServiceResa>("soir");
  const changerCreneau = (s: ServiceResa, h: string, maj: Partial<SaisieCreneau>) => poser({ parCreneau: { ...b.parCreneau, [s]: { ...b.parCreneau[s], [h]: { ...(b.parCreneau[s][h] ?? CRENEAU_VIDE), ...maj } } } });
  // Les créneaux, la limite du service et les durées habituelles sont ceux qui sont enregistrés (les autres cadres), jamais une saisie voisine
  const r = ctx.reglages;
  const liste = listeCreneaux(serviceVu, r.horaires, r.pas, r);
  return (
    <Bloc>
      <div style={{ display: "flex", gap: 6 }}>
        {SERVICES.map((s) => <button key={s} type="button" aria-pressed={serviceVu === s} style={filtre(serviceVu === s)} onClick={() => setServiceVu(s)}>{LIBELLE[s]}</button>)}
      </div>
      <div style={{ border: `1px solid ${BORD}`, borderRadius: 14, overflowX: "auto", minWidth: 0 }}>
        <table style={{ borderCollapse: "collapse", width: "100%", minWidth: 720 }}>
          <thead>
            <tr>
              <th style={{ ...TH, ...FIGEE }}>Créneau</th>
              <th style={{ ...TH, textAlign: "center" }}>En ligne</th>
              <th style={TH}>Par résa</th>
              <th style={TH}>Au total</th>
              {TRANCHES.map((t) => <th key={t.min} style={TH}>{t.libelle}</th>)}
            </tr>
          </thead>
          <tbody>
            {liste.map((h) => {
              const c = b.parCreneau[serviceVu][h] ?? CRENEAU_VIDE, serre: CSSProperties = { ...TD, padding: "6px 5px" };
              return (
                <tr key={h}>
                  <td style={{ ...serre, ...FIGEE, background: "#fff", fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>{h}</td>
                  <td style={{ ...serre, textAlign: "center" }}>
                    <button type="button" aria-pressed={c.enLigne} aria-label={`Créneau de ${h} ouvert en ligne`} style={{ ...filtre(c.enLigne), padding: "4px 10px", color: c.enLigne ? "#1a1a1a" : MUTED }} onClick={() => changerCreneau(serviceVu, h, { enLigne: !c.enLigne })}>{c.enLigne ? "Oui" : "Non"}</button>
                  </td>
                  <td style={serre}><input inputMode="numeric" value={c.maxResa} placeholder={r.maxParReservation != null ? String(r.maxParReservation) : "—"} onChange={(e) => changerCreneau(serviceVu, h, { maxResa: e.target.value })} style={{ ...CHAMP, width: 52, padding: "0 6px" }} aria-label={`Couverts au plus par réservation à ${h}`} /></td>
                  <td style={serre}><input inputMode="numeric" value={c.maxCouverts} placeholder={r.maxParCreneau != null ? String(r.maxParCreneau) : "—"} onChange={(e) => changerCreneau(serviceVu, h, { maxCouverts: e.target.value })} style={{ ...CHAMP, width: 52, padding: "0 6px" }} aria-label={`Couverts au plus au total à ${h}`} /></td>
                  {TRANCHES.map((t, i) => (
                    <td key={t.min} style={serre}>
                      <select value={c.durees[i] ?? ""} onChange={(e) => changerCreneau(serviceVu, h, { durees: c.durees.map((x, k) => (k === i ? (e.target.value ? Number(e.target.value) : null) : x)) })} style={{ ...CHAMP, width: 70, padding: "0 2px", color: c.durees[i] == null ? MUTED : "#1a1a1a" }} aria-label={`Durée pour ${t.libelle} couverts à ${h}`}>
                        <option value="">{dureeTexte(r.durees[i])}</option>
                        {DUREES.map((m) => <option key={m} value={m}>{dureeTexte(m)}</option>)}
                      </select>
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </Bloc>
  );
}

/**
 * Un jour de l'année sans l'année (« MM-JJ ») : le jour puis le mois. Tant que l'un des deux manque, la valeur reste
 * incomplète (« 05- », « -12 ») et n'est pas enregistrable. Le 30 février n'est pas proposé.
 */
function JourMois({ libelle, valeur, changer }: { libelle: string; valeur: string; changer: (v: string) => void }) {
  const [mois = "", jour = ""] = valeur.split("-");
  const joursDuMois = mois ? new Date(Date.UTC(2024, Number(mois), 0)).getUTCDate() : 31;
  const choisir = (m: string, j: string) => changer(m || j ? `${m}-${j && m && Number(j) > new Date(Date.UTC(2024, Number(m), 0)).getUTCDate() ? "" : j}` : "");
  const liste: CSSProperties = { ...CHAMP, width: "auto", padding: "0 10px" };
  return (
    <div style={PETIT_CHAMP}>{libelle}
      <div style={{ display: "flex", gap: 6 }}>
        <select aria-label={`${libelle} : jour`} value={jour} onChange={(e) => choisir(mois, e.target.value)} style={liste}>
          <option value="">Jour</option>
          {Array.from({ length: joursDuMois }, (_, i) => <option key={i} value={deuxChiffres(i + 1)}>{i + 1 === 1 ? "1er" : i + 1}</option>)}
        </select>
        <select aria-label={`${libelle} : mois`} value={mois} onChange={(e) => choisir(e.target.value, jour)} style={liste}>
          <option value="">Mois</option>
          {NOMS_MOIS.map((nom, i) => <option key={nom} value={deuxChiffres(i + 1)}>{nom}</option>)}
        </select>
      </div>
    </div>
  );
}

function CadreCapacites({ b, poser }: PropsCadre<"capacites">) {
  return (
    <Bloc>
      <Rangee gap={16} debut>
        <label style={PETIT_CHAMP}>{b.pergolas.trim() ? "Salle" : "Salle, pergolas comprises"}
          <input inputMode="numeric" value={b.salle} onChange={(e) => poser({ ...b, salle: e.target.value })} style={COURT} />
        </label>
        <label style={PETIT_CHAMP}>Pergolas
          <input inputMode="numeric" value={b.pergolas} onChange={(e) => poser({ ...b, pergolas: e.target.value })} placeholder="Avec la salle" style={COURT} />
        </label>
        <label style={PETIT_CHAMP}>Jardin
          <input inputMode="numeric" value={b.jardin} onChange={(e) => poser({ ...b, jardin: e.target.value })} style={COURT} />
        </label>
      </Rangee>
    </Bloc>
  );
}

function CadreJardin({ b, poser }: PropsCadre<"jardin">) {
  const saisonComplete = estJourMois(b.saisonDu) && estJourMois(b.saisonAu);
  return (
    <>
      <Ligne libelle="Le jardin"
        aide={<>
          {b.position === "ouvert" && "Le jardin sert toute l'année : ses places comptent et ses tables sont proposées."}
          {b.position === "ferme" && "Le jardin ne sert pas : ses places ne comptent plus et ses tables ne sont proposées ni par le cahier ni sur le site."}
          {b.position === "saison" && (saisonComplete
            ? `Chaque année, le jardin sert du ${jourMoisEnClair(b.saisonDu)} au ${jourMoisEnClair(b.saisonAu)}${b.saisonDu > b.saisonAu ? " de l'année suivante" : ""}. En dehors, ses places ne comptent plus et ses tables ne sont pas proposées.`
            : "Choisissez le premier et le dernier jour de la saison : le jardin ouvrira et fermera tout seul à ces dates, chaque année.")}
          {" "}Une réservation déjà placée au jardin un jour où il est fermé n&apos;est ni déplacée ni annulée : le cahier la signale.
        </>}>
        <Rangee gap={6}>
          {POSITIONS_JARDIN.map((p) => (
            <button key={p} type="button" aria-pressed={b.position === p} style={filtre(b.position === p)} onClick={() => poser({ ...b, position: p })}>{LIBELLE_POSITION_JARDIN[p]}</button>
          ))}
        </Rangee>
        {b.position === "saison" && (
          <Rangee gap={16}>
            <JourMois libelle="Ouvert à partir du" valeur={b.saisonDu} changer={(v) => poser({ ...b, saisonDu: v })} />
            <JourMois libelle="Jusqu'au (compris)" valeur={b.saisonAu} changer={(v) => poser({ ...b, saisonAu: v })} />
          </Rangee>
        )}
      </Ligne>
      {b.position !== "ferme" && (
        <Ligne libelle="Jardin et pluie"
          aide={<>
            {b.pluieActive
              ? "Au départ les quatre sont cochés : la prévision enregistrée dit quel temps il fera (bruine, pluie, orage, neige), pas si la pluie sera faible ou forte. Décochez ce qui ne vous gêne pas. "
              : "Éteint : la météo ne ferme jamais le jardin. "}
            La prévision est prise une fois par jour, le matin, pour les cinq jours à venir, midi et soir séparément. Sans prévision (plus loin dans le temps, si elle manque, ou si elle a plus d&apos;un jour et demi), le jardin suit le réglage ci-dessus, et le haut du cahier écrit « Météo non lue ». Un jour de pluie annoncée, le haut du cahier le dit et propose « Ouvrir quand même ».
          </>}>
          <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, cursor: "pointer" }}>
            <input type="checkbox" checked={b.pluieActive} onChange={(e) => poser({ ...b, pluieActive: e.target.checked })} />
            Fermer le jardin quand la pluie est annoncée
          </label>
          {b.pluieActive && (
            <>
              <div style={{ fontSize: 13 }}>Le jardin ferme quand la prévision du service annonce :</div>
              <Rangee gap={6}>
                {TYPES_PLUIE.map((t) => {
                  const coche = b.typesPluie.includes(t);
                  return <button key={t} type="button" aria-pressed={coche} style={filtre(coche)} onClick={() => poser({ ...b, typesPluie: coche ? b.typesPluie.filter((x) => x !== t) : TYPES_PLUIE.filter((x) => x === t || b.typesPluie.includes(x)) })}>{LIBELLE_TYPE_PLUIE[t]}</button>;
                })}
              </Rangee>
            </>
          )}
        </Ligne>
      )}
    </>
  );
}

function CadreZones({ b, poser }: PropsCadre<"zones">) {
  return (
    <>
      {SERVICES.map((sv) => (
        <Ligne key={sv} libelle={LIBELLE[sv]}>
          {ZONES.map((z) => (
            <Rangee key={z}>
              <span style={{ fontSize: 13, width: 70 }}>{LIBELLE_ZONE[z]}</span>
              {ETATS_ZONE.map((e) => (
                <button key={e} type="button" aria-pressed={b.zones[sv][z] === e} aria-label={`${LIBELLE_ZONE[z]}, ${LIBELLE[sv].toLowerCase()} : ${LIBELLE_ETAT_ZONE[e]}`} style={filtre(b.zones[sv][z] === e)} onClick={() => poser({ zones: { ...b.zones, [sv]: { ...b.zones[sv], [z]: e } } })}>{LIBELLE_ETAT_ZONE[e]}</button>
              ))}
            </Rangee>
          ))}
        </Ligne>
      ))}
    </>
  );
}

/** Les états découverts en glissant une ligne de la liste ; l'ordre des appuis est celui des boutons */
function CadreRaccourcis({ b, poser }: PropsCadre<"raccourcis">) {
  const plein = b.etats.length >= RACCOURCIS_MAX;
  return (
    <Ligne libelle="En glissant une ligne vers la gauche" aide="Trois boutons au plus, dans l'ordre où vous les choisissez. Aucun choisi : la ligne ne glisse pas. Le bouton de couleur, à gauche de la ligne, garde tous les états.">
      <Rangee gap={6}>
        {ETATS_MENU.map((x) => {
          const rang = b.etats.indexOf(x), choisi = rang >= 0;
          return <button key={x} type="button" aria-pressed={choisi} disabled={!choisi && plein} style={{ ...filtre(choisi), opacity: !choisi && plein ? 0.5 : 1 }} onClick={() => poser({ etats: choisi ? b.etats.filter((y) => y !== x) : [...b.etats, x] })}>{choisi ? `${rang + 1}. ` : ""}{LIBELLE_STATUT[x]}</button>;
        })}
      </Rangee>
    </Ligne>
  );
}
function CadrePrise({ b, poser }: PropsCadre<"prise">) {
  return (
    <>
      <Ligne libelle="Champs obligatoires" aide="Ce qui est coché doit être rempli pour enregistrer une réservation. Le nom l'est toujours ; un client de passage n'a rien à fournir.">
        <Rangee gap={6}>
          <button type="button" style={{ ...filtre(true), opacity: 0.6, cursor: "default" }} disabled>Nom</button>
          {(Object.keys(LIBELLE_OBLIGATOIRE) as (keyof Obligatoires)[]).map((c) => (
            <button key={c} type="button" aria-pressed={b.obligatoires[c]} style={filtre(b.obligatoires[c])} onClick={() => poser({ ...b, obligatoires: { ...b.obligatoires, [c]: !b.obligatoires[c] } })}>{LIBELLE_OBLIGATOIRE[c]}</button>
          ))}
        </Rangee>
      </Ligne>
      <Ligne libelle="Couverts au plus par réservation" aide="Vide : pas de limite. C'est aussi le plus grand nombre de personnes que propose la page de réservation du site. Un créneau peut avoir sa propre limite (sous-menu « Créneaux »).">
        <input inputMode="numeric" value={b.maxParReservation} onChange={(e) => poser({ ...b, maxParReservation: e.target.value })} placeholder="Sans limite" style={MOYEN} aria-label="Couverts au plus par réservation" />
      </Ligne>
      <Ligne libelle="Groupe à partir de plus de" aide="Au-delà du seuil de groupe, la réservation est signalée à valider par un responsable.">
        <input inputMode="numeric" value={b.groupeMax} onChange={(e) => poser({ ...b, groupeMax: e.target.value })} placeholder="Sans seuil" style={MOYEN} aria-label="Groupe à partir de plus de (couverts)" />
      </Ligne>
      <Ligne libelle="Client en retard après (minutes)" aide="Passé le délai de retard, une réservation encore attendue clignote dans la liste du jour.">
        <input inputMode="numeric" value={b.retard} onChange={(e) => poser({ ...b, retard: e.target.value })} placeholder="Jamais" style={MOYEN} aria-label="Client en retard après (minutes)" />
      </Ligne>
    </>
  );
}

const DATE: CSSProperties = { ...CHAMP, width: 150 };

function CadreExceptions({ b, poser }: PropsCadre<"exceptions-service">) {
  const changerException = (i: number, maj: Partial<SaisieException>) => poser({ exceptions: b.exceptions.map((e, k) => (k === i ? { ...e, ...maj, ...(maj.du && (!e.au || e.au < maj.du) ? { au: maj.du } : {}) } : e)) });
  return (
    <Bloc>
      {b.exceptions.length === 0 && <span style={{ fontSize: 13, color: MUTED }}>Aucune exception prévue.</span>}
      {b.exceptions.map((e, i) => (
        <div key={i} style={{ display: "grid", gap: 8, background: "#f7f3ec", borderRadius: 10, padding: "10px 12px", minWidth: 0 }}>
          <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
            <input type="date" value={e.du} onChange={(x) => changerException(i, { du: x.target.value })} style={DATE} aria-label="Premier jour de l'exception" />
            <span style={{ color: MUTED, fontSize: 13 }}>au</span>
            <input type="date" value={e.au} min={e.du || undefined} onChange={(x) => changerException(i, { au: x.target.value })} style={DATE} aria-label="Dernier jour de l'exception" />
            <span style={{ flex: 1 }} />
            <button type="button" style={RETIRER} onClick={() => poser({ exceptions: b.exceptions.filter((_, k) => k !== i) })}>Retirer</button>
          </div>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {SERVICES.map((s) => <button key={s} type="button" aria-pressed={e.service === s} style={filtre(e.service === s)} onClick={() => { if (e.service !== s) changerException(i, { service: s, debut: "", fin: "" }); }}>{LIBELLE[s]}</button>)}
            <span style={{ width: 8 }} />
            <button type="button" aria-pressed={e.ferme} style={filtre(e.ferme)} onClick={() => changerException(i, { ferme: true })}>Fermé</button>
            <button type="button" aria-pressed={!e.ferme} style={filtre(!e.ferme)} onClick={() => changerException(i, { ferme: false })}>Ouvert autrement</button>
          </div>
          {!e.ferme && (
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", fontSize: 13 }}>
              <span style={{ color: MUTED }}>Créneaux de</span>
              <input type="time" value={e.debut} onChange={(x) => changerException(i, { debut: x.target.value })} style={COURT} aria-label="Premier créneau ce jour-là" />
              <span style={{ color: MUTED }}>à</span>
              <input type="time" value={e.fin} onChange={(x) => changerException(i, { fin: x.target.value })} style={COURT} aria-label="Dernier créneau ce jour-là" />
              <input inputMode="numeric" value={e.max} onChange={(x) => changerException(i, { max: x.target.value })} placeholder="Habituel" style={{ ...CHAMP, width: 96 }} aria-label="Couverts par créneau ce jour-là" />
              <span style={{ color: MUTED }}>couverts par créneau</span>
            </div>
          )}
          <input value={e.motif} onChange={(x) => changerException(i, { motif: x.target.value })} placeholder="Motif (réveillon, privatisation, jour férié…)" style={{ ...CHAMP, width: "100%" }} aria-label="Motif de l'exception" />
        </div>
      ))}
      <div><button type="button" style={BTN} onClick={() => poser({ exceptions: [...b.exceptions, { ...EXCEPTION_VIDE }] })}>Ajouter une exception</button></div>
    </Bloc>
  );
}

function CadreFermetures({ b, poser }: PropsCadre<"fermetures">) {
  const changer = (i: number, maj: Partial<Fermeture>) => poser({ fermetures: b.fermetures.map((x, k) => (k === i ? changerFermeture(x, maj) : x)) });
  const annee = getParisDate().slice(0, 4);
  const choixService = (valeur: ServiceResa, libelle: string, choisir: (s: ServiceResa) => void) => (
    <div role="group" aria-label={libelle} style={{ display: "flex", gap: 6 }}>
      {SERVICES.map((s) => <button key={s} type="button" aria-pressed={valeur === s} style={{ ...filtre(valeur === s), minHeight: 36 }} onClick={() => choisir(s)}>{LIBELLE[s]}</button>)}
    </div>
  );
  return (
    <Bloc>
      {b.fermetures.length === 0 && <span style={{ fontSize: 13, color: MUTED }}>Aucune fermeture prévue.</span>}
      {b.fermetures.map((f, i) => {
        const phrase = fermetureEnClair(f, annee);
        return (
          <div key={i} style={{ display: "grid", gap: 8, background: "#f7f3ec", borderRadius: 10, padding: "10px 12px", minWidth: 0 }}>
            <div style={{ display: "flex", gap: "8px 16px", alignItems: "center", flexWrap: "wrap" }}>
              <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                <span style={{ color: MUTED, fontSize: 13, width: 20 }}>Du</span>
                <input type="date" value={f.du} onChange={(e) => changer(i, { du: e.target.value })} style={DATE} aria-label="Premier jour de fermeture" />
                {choixService(debutFermeture(f), "Premier service fermé", (duService) => changer(i, { duService }))}
              </div>
              <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                <span style={{ color: MUTED, fontSize: 13, width: 20 }}>au</span>
                <input type="date" value={f.au} min={f.du || undefined} onChange={(e) => changer(i, { au: e.target.value })} style={DATE} aria-label="Dernier jour de fermeture" />
                {choixService(finFermeture(f), "Dernier service fermé", (auService) => changer(i, { auService }))}
              </div>
            </div>
            <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
              <input value={f.motif} onChange={(e) => changer(i, { motif: e.target.value })} placeholder="Motif (congés, privatisation…)" style={{ ...CHAMP, flex: "1 1 140px", minWidth: 0 }} aria-label="Motif de la fermeture" />
              <button type="button" style={RETIRER} onClick={() => poser({ fermetures: b.fermetures.filter((_, k) => k !== i) })}>Retirer</button>
            </div>
            {phrase && <span style={{ fontSize: 13, fontWeight: 600 }}>Fermé : {phrase[0].toLowerCase()}{phrase.slice(1)}.</span>}
          </div>
        );
      })}
      <div><button type="button" style={BTN} onClick={() => poser({ fermetures: [...b.fermetures, { ...FERMETURE_VIDE }] })}>Ajouter une fermeture</button></div>
    </Bloc>
  );
}

/** Deux pilules : oui ou non */
function OuiNon({ valeur, changer, oui = "Oui", non = "Non", ouiInactif, libelle }: { valeur: boolean; changer: (v: boolean) => void; oui?: string; non?: string; ouiInactif?: boolean; libelle: string }) {
  return (
    <Rangee gap={6}>
      <button type="button" aria-label={`${libelle} : ${oui}`} aria-pressed={valeur} disabled={ouiInactif} style={{ ...filtre(valeur), ...(ouiInactif ? { opacity: 0.5, cursor: "default" } : {}) }} onClick={() => changer(true)}>{oui}</button>
      <button type="button" aria-label={`${libelle} : ${non}`} aria-pressed={!valeur} style={filtre(!valeur)} onClick={() => changer(false)}>{non}</button>
    </Rangee>
  );
}

function CadreReglesEnLigne({ b, poser }: PropsCadre<"regles-en-ligne">) {
  return (
    <>
      <Ligne libelle="Réservation en ligne ouverte au public"
        aide={<>Ouverte : n&apos;importe qui peut réserver depuis la page du site, sans compte, selon les règles ci-dessous. La demande arrive dans le cahier, d&apos;origine « En ligne ».
          Fermée : la page dit seulement que la réservation en ligne n&apos;est pas encore ouverte. Le choix compte une fois ce cadre enregistré.</>}>
        <OuiNon libelle="Réservation en ligne" valeur={b.ouvert} changer={(v) => poser({ ...b, ouvert: v })} oui="Ouverte" non="Fermée" />
      </Ligne>
      <Ligne libelle="Confirmée d'office jusqu'à (couverts)" aide="Au-delà du nombre de couverts indiqué, une demande en ligne attend votre réponse dans le cahier. Vide : toujours confirmée.">
        <input inputMode="numeric" value={b.confirmationAuto} onChange={(e) => poser({ ...b, confirmationAuto: e.target.value })} placeholder="Toujours" style={COURT} aria-label="Confirmée d'office jusqu'à (couverts)" />
      </Ligne>
      <Ligne libelle="Au plus tôt (jours avant)" aide="On ne réserve pas sur le site plus de tant de jours à l'avance.">
        <input inputMode="numeric" value={b.avanceMax} onChange={(e) => poser({ ...b, avanceMax: e.target.value })} style={COURT} aria-label="Au plus tôt (jours avant)" />
      </Ligne>
      <Ligne libelle="Au plus tard (minutes avant le service)" aide="La réservation sur le site s'arrête tant de minutes avant le début du service. Ces règles sont celles de la page de réservation du site.">
        <input inputMode="numeric" value={b.delai} onChange={(e) => poser({ ...b, delai: e.target.value })} style={COURT} aria-label="Au plus tard (minutes avant le service)" />
      </Ligne>
    </>
  );
}

function CadreEmails({ b, poser, lienSuivi }: PropsCadre<"emails"> & {
  /** Faux : l'adresse publique de l'application n'est pas réglée, les e-mails partent sans lien et le rappel ne peut pas partir */
  lienSuivi: boolean;
}) {
  return (
    <>
      <Ligne libelle="Envoyer un e-mail de confirmation au client"
        aide={<>Vaut pour le site et pour le cahier. Oui : un e-mail part à chaque réservation prise avec une adresse e-mail, sur le site comme dans le cahier,
          et quand vous confirmez une demande en attente. Rien ne part pour un client de passage, une date passée, une annulation faite par l&apos;équipe ou un changement de table ou d&apos;heure.
          Si le client annule depuis son lien, un e-mail le lui confirme.
          Dans la fiche, « E-mail de confirmation : Non » l&apos;évite pour une réservation. Le choix compte une fois ce cadre enregistré.
          {lienSuivi && " L'e-mail porte un lien : le client annule sa réservation d'un appui, sans téléphoner."}</>}>
        <OuiNon libelle="E-mail de confirmation" valeur={b.emails} changer={(v) => poser({ ...b, emails: v })} />
      </Ligne>
      <Ligne libelle="Rappel la veille avec demande de reconfirmation"
        aide={<>Oui : la veille en fin de matinée, un e-mail part aux réservations confirmées du lendemain qui ont une adresse e-mail. La réservation passe
          « En attente de reconfirmation ». Le client confirme sa venue ou annule d&apos;un appui : elle passe alors « Reconfirmé » ou « Annulé », et la fiche le note.
          Un seul rappel part par réservation. Rien ne part pour un client de passage, ni pour une réservation prise après l&apos;envoi ou dans les douze heures qui le précèdent.
          Le rappel part même si l&apos;e-mail de confirmation est sur Non. Le choix compte une fois ce cadre enregistré.
          {!lienSuivi && <span style={{ display: "block", color: ATTENTION, marginTop: 6 }}>L&apos;adresse publique de l&apos;application n&apos;est pas réglée : les e-mails partent sans lien d&apos;annulation et le rappel ne peut pas être activé.</span>}</>}>
        <OuiNon libelle="Rappel la veille" valeur={b.rappel} changer={(v) => poser({ ...b, rappel: v })} ouiInactif={!lienSuivi && !b.rappel} />
      </Ligne>
    </>
  );
}

/** L'adresse de la page publique et le code à coller dans le site : rien à enregistrer, seulement à copier */
function CadreLien({ slug }: { slug: string }) {
  const [copie, setCopie] = useState<"adresse" | "code" | null>(null);
  // La page publique de cet établissement, à l'adresse où l'application est ouverte
  const adressePage = slug && typeof window !== "undefined" ? `${window.location.origin}/reserver?etab=${encodeURIComponent(slug)}` : "";
  if (!adressePage) return null;
  const codeIframe = codeIntegration(adressePage, slug);
  const copier = (quoi: "adresse" | "code", texte: string) => { void navigator.clipboard?.writeText(texte).then(() => setCopie(quoi)).catch(() => setCopie(null)); };
  return (
    <CadreReglage id="lien" titre="Lien et code à copier" sous="Rien à enregistrer ici : l'adresse et le code sont à copier.">
      <Ligne large libelle="Adresse de la page" aide="La page publique de réservation de ce restaurant.">
        <div style={{ display: "flex", gap: 6, alignItems: "center", minWidth: 0 }}>
          <input readOnly value={adressePage} onFocus={(e) => e.target.select()} style={{ ...CHAMP, flex: 1 }} aria-label="Adresse de la page de réservation" />
          <button type="button" style={BTN} onClick={() => copier("adresse", adressePage)}>{copie === "adresse" ? "Copié" : "Copier"}</button>
        </div>
      </Ligne>
      <Ligne large libelle="Code à coller dans le site" aide="Il affiche la page de réservation dans une page du site.">
        <div style={{ display: "flex", gap: 6, alignItems: "flex-start", minWidth: 0 }}>
          <textarea readOnly value={codeIframe} onFocus={(e) => e.target.select()} style={{ ...CHAMP, flex: 1, height: 132, fontSize: 12.5, fontFamily: "ui-monospace, Menlo, monospace", resize: "vertical" }} aria-label="Code à coller dans le site" />
          <button type="button" style={BTN} onClick={() => copier("code", codeIframe)}>{copie === "code" ? "Copié" : "Copier"}</button>
        </div>
      </Ligne>
    </CadreReglage>
  );
}

/** Le statut des clients : un nom, à partir de combien de visites, une couleur ; puis ce que veulent dire les tags de fréquence, qui ne se règlent pas. NIVEAUX_DEPART tant que rien n'est enregistré. */
function CadreHabitues({ b, poser }: PropsCadre<"habitues">) {
  const changer = (i: number, maj: Partial<SaisieNiveau>) => poser({ niveaux: b.niveaux.map((n, k) => (k === i ? { ...n, ...maj } : n)) });
  // Le visage suit le rang du nombre de visites, pendant la saisie comme après l'enregistrement
  const ranges = b.niveaux.map((n) => ({ nom: n.nom, des: Number(n.des) || 0, couleur: n.couleur }));
  const libre = TEINTES_NIVEAU.find((t) => !b.niveaux.some((n) => n.couleur === t)) ?? NIVEAU_VIDE.couleur;
  return (
    <Bloc>
      <div style={{ fontSize: 13, color: MUTED, lineHeight: 1.45 }}>
        {b.niveaux.length === 0
          ? "Aucun statut réglé : le cahier montre seulement le nombre de visites de chaque client."
          : "Un client prend le statut le plus haut qu'il a atteint. Ses visites du cahier et celles d'avant le cahier comptent ensemble. Avant sa première visite, il est « Client normal », en gris. À l'enregistrement, les statuts se rangent du plus petit nombre de visites au plus grand."}
      </div>
      {b.niveaux.map((n, i) => (
        <div key={i} role="group" aria-label={`Statut ${i + 1}`} style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "flex-end", border: `1px solid ${BORD_LIGNE}`, borderRadius: 10, padding: "10px 12px" }}>
          <label style={{ ...PETIT_CHAMP, flex: "1 1 180px", minWidth: 0 }}>Nom
            <input value={n.nom} maxLength={BORNES_NIVEAUX.nom} autoComplete="off" onChange={(e) => changer(i, { nom: e.target.value })} style={{ ...CHAMP, width: "100%" }} />
          </label>
          <label style={PETIT_CHAMP}>À partir de (visites)
            <input inputMode="numeric" value={n.des} maxLength={4} autoComplete="off" onChange={(e) => changer(i, { des: e.target.value })} style={COURT} />
          </label>
          <label style={PETIT_CHAMP}>Couleur
            <select value={n.couleur} onChange={(e) => changer(i, { couleur: e.target.value as TeinteNiveau })} style={COURT}>
              {TEINTES_NIVEAU.map((t) => <option key={t} value={t}>{LIBELLE_TEINTE_NIVEAU[t]}</option>)}
            </select>
          </label>
          <span style={{ minHeight: 36, display: "inline-flex", alignItems: "center", minWidth: 0 }}><VisageClient taille={30} couleur={n.couleur} visage={visageDuNiveau(ranges, { nom: n.nom, des: Number(n.des) || 0, couleur: n.couleur })} /></span>
          <button type="button" style={{ ...RETIRER, marginLeft: "auto", minHeight: 36 }} aria-label={`Retirer le statut ${n.nom.trim() || i + 1}`} onClick={() => poser({ niveaux: b.niveaux.filter((_, k) => k !== i) })}>Retirer</button>
        </div>
      ))}
      <Rangee debut>
        <button type="button" style={{ ...BTN, minHeight: 40, opacity: b.niveaux.length >= BORNES_NIVEAUX.niveaux ? 0.5 : 1 }} disabled={b.niveaux.length >= BORNES_NIVEAUX.niveaux} onClick={() => poser({ niveaux: [...b.niveaux, { ...NIVEAU_VIDE, couleur: libre }] })}>Ajouter un statut</button>
        {b.niveaux.length >= BORNES_NIVEAUX.niveaux && <span style={{ fontSize: 13, color: MUTED }}>{BORNES_NIVEAUX.niveaux} statuts au plus.</span>}
      </Rangee>
      <div style={{ borderTop: `1px solid ${BORD_LIGNE}`, paddingTop: 12, display: "grid", gap: 8 }}>
        <b style={{ fontSize: 14 }}>La fréquence, à côté du statut</b>
        <div style={{ fontSize: 13, color: MUTED, lineHeight: 1.45 }}>Ce second tag se calcule tout seul, d&apos;après les dates de visite. Il ne se règle pas. Les visites importées n&apos;ont pas de date : pour ces clients, il n&apos;apparaît que lorsque le cahier a assez de dates pour être sûr.</div>
        {FREQUENCES.map((f) => <div key={f} style={{ display: "flex", flexWrap: "wrap", gap: "4px 10px", alignItems: "center", fontSize: 13 }}><span style={{ minWidth: 124, display: "inline-flex" }}><TagFrequence frequence={f} /></span><span style={{ flex: "1 1 200px", minWidth: 0 }}>{REGLE_FREQUENCE[f]}</span></div>)}
      </div>
    </Bloc>
  );
}

function CadreSuites({ b, poser }: PropsCadre<"suites">) {
  return (
    <>
      <Ligne libelle="Prendre des nouvelles après un no-show" aide="Oui : un e-mail bienveillant part à chaque client noté « No-show » qui a une adresse e-mail. Il peut répondre en un appui. Rien ne part si l'état a été corrigé, ou si le client est revenu entre-temps.">
        <OuiNon libelle="Message après un no-show" valeur={b.absence} changer={(v) => poser({ ...b, absence: v })} />
      </Ligne>
      <Ligne libelle="Lien « Demander des avis » de Google" aide="Sur votre fiche Google, « Demander des avis » donne un lien à copier ici. Le client note et publie lui-même sur Google : un avis ne peut pas s'écrire depuis un e-mail.">
        <input type="url" inputMode="url" autoComplete="off" value={b.lienAvis} onChange={(e) => poser({ ...b, lienAvis: e.target.value, ...(e.target.value.trim() ? {} : { avis: false }) })} placeholder="https://g.page/r/…" maxLength={500} style={{ ...CHAMP, width: 340, maxWidth: "100%", boxSizing: "border-box" }} aria-label="Lien d'avis Google" />
      </Ligne>
      <Ligne libelle="Demander un avis Google" aide="Oui : un e-mail de remerciement avec le lien, après la prochaine visite de chaque client, habitués compris, puis une seconde et dernière fois cinq visites plus tard. Il part à tous de la même façon, contents ou non : Google interdit de trier. N'en reçoivent pas : les clients bloqués, et ceux qui portent l'étiquette « Pas d'e-mail après visite » sur leur fiche.">
        <OuiNon libelle="Demande d'avis Google" valeur={b.avis} changer={(v) => poser({ ...b, avis: v })} ouiInactif={!b.lienAvis.trim() && !b.avis} />
      </Ligne>
    </>
  );
}
/** Ce que l'effacement retirerait aujourd'hui avec la durée ENREGISTRÉE : relu à chaque enregistrement du cadre */
function CadreDonnees({ b, poser, etabId, enregistre }: PropsCadre<"donnees"> & { etabId: string; enregistre: DonneesClients }) {
  const [compte, setCompte] = useState<(ComptePurge & { cle: string }) | "panne" | null>(null);
  const cle = `${etabId}:${enregistre.dureeMois}:${enregistre.purge}`;
  useEffect(() => {
    let annule = false;
    void fetchApi("/api/reservations/conservation", { headers: entetes(etabId) }).then(async (res) => {
      const j = res.ok ? ((await res.json().catch(() => null)) as ComptePurge | null) : null;
      if (!annule) setCompte(j && typeof j.reservations === "number" ? { ...j, cle } : "panne");
    }).catch(() => { if (!annule) setCompte("panne"); });
    return () => { annule = true; };
  }, [etabId, cle]);
  const lu = compte && compte !== "panne" && compte.cle === cle ? compte : null;
  const large: CSSProperties = { ...CHAMP, width: 300, maxWidth: "100%", boxSizing: "border-box" };
  return (
    <>
      <Ligne libelle="Société responsable des données" aide="Le nom de la société qui exploite le restaurant, tel qu'il figure sur vos factures. Les clients le lisent sous le bouton de réservation.">
        <input type="text" autoComplete="off" value={b.responsable} onChange={(e) => poser({ ...b, responsable: e.target.value })} maxLength={120} style={large} aria-label="Société responsable des données" />
      </Ligne>
      <Ligne libelle="Adresse où les clients peuvent écrire" aide="Pour demander à voir, corriger ou effacer leurs données. Une adresse lue régulièrement : la réponse est due dans le mois.">
        <input type="email" inputMode="email" autoComplete="off" value={b.contact} onChange={(e) => poser({ ...b, contact: e.target.value })} maxLength={120} style={large} aria-label="Adresse de contact pour les données" />
      </Ligne>
      <Ligne libelle="Durée de conservation" aide="Comptée depuis la dernière réservation du client. Trois ans est la durée habituelle pour un fichier de clients. Elle est écrite aux clients sur la page de réservation.">
        <Rangee gap={6}>
          <input type="text" inputMode="numeric" value={b.ans} onChange={(e) => poser({ ...b, ans: e.target.value })} maxLength={2} style={{ ...CHAMP, width: 64, textAlign: "center" }} aria-label="Durée de conservation, en années" />
          <span style={{ fontSize: 13 }}>ans</span>
        </Rangee>
      </Ligne>
      <Ligne libelle="Effacement automatique" aide="Oui : chaque nuit, les réservations plus anciennes que cette durée perdent leur nom, leur numéro, leur adresse et leurs notes (la ligne reste pour les statistiques), et les fiches des clients qui ne sont pas revenus depuis sont effacées. 500 au plus par nuit. Ce qui est effacé ne revient que par une sauvegarde.">
        <OuiNon libelle="Effacement automatique" valeur={b.purge} changer={(v) => poser({ ...b, purge: v })} />
      </Ligne>
      <Bloc>
        {compte === "panne" && <div style={{ fontSize: 13, color: MUTED }}>Le compte de ce qui serait effacé n&apos;a pas pu être fait.</div>}
        {compte !== "panne" && !lu && <div style={{ fontSize: 13, color: MUTED }}>Compte en cours…</div>}
        {lu && (
          <div style={messageEtat(lu.reservations + lu.fiches > 0 ? ATTENTION : INFO)}>
            Avec la durée enregistrée ({dureeLisible(enregistre.dureeMois)}), tout ce qui date d&apos;avant le {jourCourt(lu.limite)} est concerné :{" "}
            <b>{lu.reservations} réservation{lu.reservations > 1 ? "s" : ""}</b> perdrai{lu.reservations > 1 ? "ent leur" : "t son"} identité et{" "}
            <b>{lu.fiches}{lu.reste ? " ou plus" : ""} fiche{lu.fiches > 1 ? "s" : ""}</b> serai{lu.fiches > 1 ? "ent" : "t"} effacée{lu.fiches > 1 ? "s" : ""}.{" "}
            {enregistre.purge ? "L'effacement automatique est allumé : c'est ce qui partira cette nuit et les suivantes." : "L'effacement automatique est éteint : rien ne s'efface."}
          </div>
        )}
        {!enregistre.purge && <div style={{ fontSize: 13, color: MUTED, lineHeight: 1.45 }}>Tant qu&apos;il est éteint, la durée annoncée aux clients n&apos;est pas appliquée par l&apos;application.</div>}
      </Bloc>
    </>
  );
}
const jourCourt = (j: string) => j.split("-").reverse().join("/");
function CadreTelephone({ b, poser }: PropsCadre<"telephone">) {
  return (
    <Ligne libelle="Numéro du restaurant"
      aide="Le numéro que vos clients appellent. Une fois saisi, la page de réservation du site, la page de suivi et les e-mails écrivent « appelez-nous au » suivi de ce numéro. Laissé vide, ils écrivent seulement « appelez-nous » ou l'adresse e-mail de contact. Le numéro compte une fois ce cadre enregistré.">
      <input type="tel" inputMode="tel" autoComplete="off" value={b.tel} onChange={(e) => poser({ tel: e.target.value })} placeholder="Numéro du restaurant" maxLength={40} style={{ ...CHAMP, width: 200, maxWidth: "100%" }} aria-label="Téléphone du restaurant" />
    </Ligne>
  );
}
