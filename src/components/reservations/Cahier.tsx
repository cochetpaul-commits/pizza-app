"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from "react";
import { flushSync } from "react-dom";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ACCENT, ATTENTION, BON, BORD, BTN, CADRE, INTERTITRE, MAUVAIS, MUTED, SOMBRE, foncee, pastille } from "@/components/ui/charte";
import { ChartColumn, Bolt, BookOpen, ChevronLeft, Ellipsis, LayoutGrid, LockOpen, Printer, Search, UserPlus, PhoneIncoming } from "lucide-react";
import { EtatVide } from "@/components/ui/EtatVide";
import { MenuFlottant, ancreDe, type LigneMenu } from "@/components/ui/MenuFlottant";
import type { AncreMenu } from "@/lib/menuFlottant";
import { ChoixJour, ChoixService, CouvertsPlaces, type PlacesService } from "@/components/reservations/BarreCahier";
import { type CoteOuvert, type Raccourci } from "@/components/reservations/RaccourcisLigne";
import { EnteteCreneau, LigneResa, OngletsListe, RechercheListe, VoletListe, type FormeLigne, type GestesLigne } from "@/components/reservations/ListeCahier";
import { PlanSalle } from "@/components/reservations/PlanSalle";
import { FeuilleService } from "@/components/reservations/FeuilleService";
import { feuilleService } from "@/lib/reservationsFeuille";
import { useDeplacement } from "@/components/reservations/Deplacement";
import { deplacable } from "@/lib/reservationsDeplacement";
import { AtelierPlan } from "@/components/reservations/AtelierPlan";
import { useReglageDemande, useReglageNomme } from "@/hooks/useReglageDemande";
import { estAncreReglages, lienReglagesCahier } from "@/lib/reservationsReglages";
import { PLAN_BELLO_MIO, cleNom, lirePlan, tablesDe, tablesPrises, type PlanSalle as Plan, type TableSituee } from "@/lib/reservationsPlan";
import { useBureau, useDeuxVolets, useLargeurMin } from "@/hooks/useBureau";
import { useEtablissement } from "@/lib/EtablissementContext";
import { fetchApi } from "@/lib/fetchApi";
import { getParisDate } from "@/lib/dateHelpers";
import { doitConfirmer } from "@/lib/reservationsPublic";
import { messagePossible, propositionEnAttente, propositionPossible } from "@/lib/reservationsEchanges";
import { COULEUR_STATUT, LIBELLE_SERVICE, PRINCIPAL, SERVICES, lireClient, lireErreur, maintenant, message, type ClientConnu, type ClientLu } from "@/components/reservations/commun";
import { PICTO_ACTION, PICTO_STATUT } from "@/components/reservations/Pictos";
import { BulleReservation, useBulle } from "@/components/reservations/BulleReservation";
import { PageReservation, type OngletPage } from "@/components/reservations/PageReservation";
import type { Reprise } from "@/lib/reservationsHistorique";
import { PiluleEtiquette } from "@/components/reservations/PiluleEtiquette";
import { absenceAvant, type Absence } from "@/lib/reservationsAbsence";
import { TagAbsence, TagFrequence, TagStatut } from "@/components/reservations/TagsClient";
import type { CleFrequence } from "@/lib/reservationsFrequence";
import { venuesHorsVisite } from "@/lib/reservationsNiveaux";
import { compteursService } from "@/lib/reservationsPrise";
import { fermerAppel, useAppels } from "@/lib/appelsEcran";
import type { ReponseAppels } from "@/lib/reservationsAppels";
import { chercherResas, choixTient, dansOnglet, groupesCreneaux, horsTotal, libelleOnglet, serviceDuJour, servicesVus, sortieOnglet, statutCourt, type GroupeCreneau, type Onglet, type Vue } from "@/lib/reservationsCahier";
import { COULEUR_TEINTE, type CatalogueEtiquettes, type EtiquetteTeintee } from "@/lib/reservationsEtiquettes";
import { FicheReservation, modeleClient, type Courriel, type Ecrite, type Modele } from "@/components/reservations/FicheReservation";
import { FicheClientCahier } from "@/components/reservations/FicheClientCahier";
import { FenetreHoraire, FenetreMessage, noteEchange } from "@/components/reservations/FenetresEchanges";
import {
  LIBELLE_STATUT, VENUS, afficherTelephone, avecPrenomFiche, compte, fermetureDu, fermetureDuJour,
  jardinDu, meteoManquante, sansPrevisionsPassees, texteZone, jourFerme, etatsProposes, verrouillee, RAISON_VERROU, estPassage, sousOption, nomComplet, ouEnBref, enRetard, occupation, reglagesDefaut, reglesDu, semaineDe, serviceDe, totalService, trier,
  type Capacites, type ReglagesResa, type Reservation, type ServiceResa, type StatutResa,
} from "@/lib/reservations";

/**
 * Cahier de réservations (23/12/2026), Bello Mio. Un service à l'écran : qui vient, à quelle heure,
 * combien, où. Sur ordinateur et iPad couché, la liste à gauche et le plan de salle à droite, chacun défilant de son côté ;
 * sur iPad debout et téléphone, la liste, et le plan en plein écran d'un appui. Les réservations se prennent ici au téléphone ou sur place ; un numéro déjà
 * connu ramène le nom du client, ses venues et sa note. L'écran se rafraîchit seul toutes les 15 secondes
 * pour que l'iPad de l'accueil et le bureau voient la même chose.
 */
type Donnees = { cle: string; /** Quand le serveur a répondu pour la dernière fois */ lu: { jour: string; heure: string } | null; liste: Reservation[]; /** Venues par client, pour son statut */ venues: Record<string, number>; /** Son dernier no-show, tant qu'il n'est pas revenu */ absences: Record<string, Absence>; /** Son tag de fréquence, quand il est calculable */ frequences: Record<string, CleFrequence>; /** Ses venues d'avant la semaine, pour reconnaître un nouveau client ; null : pas lues */ avant: Record<string, number> | null; vip: Record<string, EtiquetteTeintee[]>; /** Nom et prénom des fiches, pour une réservation sans prénom */ fiches: Record<string, { nom: string | null; prenom: string; civilite?: string | null }>; /** La base porte étiquettes, couleur et option */ enrichie: boolean; /** Les étiquettes « pour les réservations » que cette personne voit ; null : pas lues */ catalogueResa: CatalogueEtiquettes | null; lienSuivi: boolean; capacites: Capacites; reglages: ReglagesResa | null; equipe: string[]; plan: Plan; planDispose: boolean; planVersion: string | null; planIllisible: boolean; modifiable: boolean };

/** Une fiche client relue par le pop-up sert encore ce temps-là : la souris qui revient sur la ligne ne la redemande pas */
const FICHE_FRAICHE_MS = 60000;
const SANS_PLACES: Capacites = { salle: null, pergolas: null, jardin: null };

const jourEnBref = (jour: string) => new Date(`${jour}T12:00:00`).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" });
const couvertsTexte = (n: number) => `${n} couvert${n > 1 ? "s" : ""}`;

/** Une feuille par service qui a des réservations ; aucune ce jour-là : les deux, vides */
const feuillesDe = (vue: Vue, duJour: readonly Reservation[]): ServiceResa[] => {
  const l = servicesVus(vue), pleins = l.filter((s) => duJour.some((r) => r.service === s));
  return pleins.length > 0 ? pleins : l;
};
const VUES: readonly Vue[] = [...SERVICES, "jour"];
/** Un bouton de l'en-tête réduit à son picto : 44 px de côté, pour le doigt */
const PICTO: CSSProperties = { ...BTN, boxSizing: "border-box", width: 44, height: 44, padding: 0, borderRadius: 12, display: "inline-flex", alignItems: "center", justifyContent: "center", flex: "none", textDecoration: "none" };
/** Téléphone : chercher et prendre une réservation, posés en bas de l'écran. Une ombre légère : ils flottent sur la liste. */
const BAS_FLOTTANT = "calc(14px + env(safe-area-inset-bottom, 0px))";
const FLOTTANT: CSSProperties = { boxSizing: "border-box", padding: 0, borderRadius: "50%", display: "inline-flex", alignItems: "center", justifyContent: "center", cursor: "pointer", pointerEvents: "auto", boxShadow: "0 4px 14px rgba(26,26,26,.18)" };
/** Un bonhomme qui marche : lucide-react n'en a pas, celui-ci reprend son trait */
const Marcheur = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="13.5" cy="4" r="2" /><path d="M12.5 9 11 14.5l3.5 3L16 22" /><path d="M10.5 16.5 9.5 19 7 22" /><path d="m6.5 13 1.7-3 4.3-1.5 2.2 2.8 3.3 1.2" />
  </svg>
);

export function Cahier() {
  const bureau = useBureau(), grandeDate = useLargeurMin(1280);
  // La liste et le plan côte à côte ; sinon la liste seule, et le plan en plein écran
  const deuxVolets = useDeuxVolets();
  const { current: etab, isGroupView } = useEtablissement();
  const etabId = etab?.id ?? "";
  const piccola = !!etab?.slug?.includes("piccola");
  const aujourdhui = getParisDate();
  const [jour, setJour] = useState(aujourdhui);
  // Le service choisi vaut pour la liste et pour le plan. Le choix tient d'un jour à l'autre, tant que le moment où il a été
  // fait dure : le soir venu, ou le lendemain, l'écran laissé ouvert suit de nouveau l'heure.
  const [serviceChoisi, setServiceChoisi] = useState<{ s: Vue; /** « Total » : le service montré sur le plan, quand il a été choisi */ plan?: ServiceResa; moment: string } | null>(null);
  // L'onglet qui filtre la liste : il ne vaut que pour le jour et le service où il a été choisi, un filtre oublié cacherait des réservations
  const [filtreListe, setFiltreListe] = useState<{ cle: string; onglet: Onglet } | null>(null);
  /** La recherche en cours ; null : fermée */
  const [recherche, setRecherche] = useState<string | null>(null);
  const [planOuvert, setPlanOuvert] = useState(false);
  // La feuille de service, invisible à l'écran : posée au premier appui, elle suit ensuite le jour et le service affichés
  const [feuille, setFeuille] = useState(false);
  const boutonPlan = useRef<HTMLButtonElement | null>(null);
  const [salleId, setSalleId] = useState<string | null>(null);
  /** La ligne dont les boutons rapides sont découverts */
  const [tiree, setTiree] = useState<{ id: string; cote: CoteOuvert } | null>(null);
  /** La page d'une réservation : plein écran sur téléphone, fenêtre ailleurs */
  const [page, setPage] = useState<{ id: string; onglet?: OngletPage; retour: HTMLElement | null } | null>(null);
  /** La réservation dont on choisit la table sur le plan, et la place qu'elle avait : dès qu'elle change, c'est fait */
  const [aPlacer, setAPlacer] = useState<{ id: string; table: string | null; zone: string | null } | null>(null);
  const [donnees, setDonnees] = useState<Donnees>({ cle: "", lu: null, liste: [], venues: {}, absences: {}, frequences: {}, avant: null, vip: {}, fiches: {}, enrichie: false, catalogueResa: null, lienSuivi: true, capacites: SANS_PLACES, reglages: null, equipe: [], plan: PLAN_BELLO_MIO, planDispose: false, planVersion: null, planIllisible: true, modifiable: false });
  const [erreur, setErreur] = useState<string | null>(null);
  const [jardinEnvoi, setJardinEnvoi] = useState(false);
  // Ce qu'il est advenu de l'e-mail de confirmation, dit en bas de l'écran après l'enregistrement : « envoyé » s'efface
  // seul après dix secondes, « non envoyé » reste jusqu'à ce qu'on le ferme (c'est celui qu'il ne faut pas manquer)
  const [avisCourriel, setAvisCourriel] = useState<{ texte: string; couleur: string; reste: boolean; /** Revenir en arrière, proposé huit secondes */ annuler?: () => void; /** Le dernier changement d'état, quand la ligne est sortie de l'onglet avec son bouton « Annuler » */ reprise?: { r: Reservation; vers: StatutResa } } | null>(null);
  useEffect(() => {
    if (!avisCourriel || avisCourriel.reste) return;
    const t = setTimeout(() => setAvisCourriel(null), avisCourriel.annuler || avisCourriel.reprise ? 8000 : 10000);
    return () => clearTimeout(t);
  }, [avisCourriel]);
  const direCourriel = useCallback((courriel: Courriel | undefined, r: Pick<Reservation, "nom" | "email"> | null | undefined) => {
    if (courriel === "envoye") setAvisCourriel({ texte: `E-mail de confirmation envoyé à ${r?.email ?? "l'adresse du client"}`, couleur: BON, reste: false });
    else if (courriel === "non_envoye") setAvisCourriel({ texte: `E-mail de confirmation non envoyé${r?.nom ? ` (${r.nom})` : ""}`, couleur: ATTENTION, reste: true });
    // Un geste sans e-mail n'efface pas un « non envoyé » encore affiché
    else setAvisCourriel((a) => (a?.reste ? a : null));
  }, []);
  const [fiche, setFiche] = useState<{ resa: Reservation | null; service?: ServiceResa; passage?: boolean; table?: TableSituee; /** La réservation copiée (« Dupliquer »), ou le client dont la fiche demande une réservation */ modele?: Modele } | null>(null);
  // Le menu ouvert depuis la pastille d'état d'une ligne : la réservation, où poser le menu, et le bouton qui reprendra le focus
  const [menu, setMenu] = useState<{ id: string; ancre: AncreMenu; retour: HTMLElement; /** « Plus » d'une ligne glissée : les actions, sans les états */ court?: boolean } | null>(null);
  // Le focus revient toujours à la pastille de la ligne, même quand le menu vient de la case d'état (qui ne
  // prennent pas le focus) ; elle est gardée pour le rendre aussi à la fermeture de la fiche client ouverte depuis le menu
  const dernierRetour = useRef<HTMLElement | null>(null);
  // Le pop-up d'une réservation : au survol de la souris, fixé par un clic, un toucher ou Entrée
  const { bulle, survoler, bouger, quitter: quitterBulle, retenir: retenirBulle, fixer, oublier: oublierBulle, fermer: refermerBulle } = useBulle();
  const retourBulle = bulle?.retour;
  const fermerBulle = useCallback((rendreFocus: boolean) => { if (rendreFocus) retourBulle?.focus({ preventScroll: true }); refermerBulle(); }, [retourBulle, refermerBulle]);
  const fichesLues = useRef(new Map<string, { le: number; lecture: Promise<ClientLu> }>());
  const lireFiche = useCallback((id: string): Promise<ClientLu> => {
    const connue = fichesLues.current.get(id);
    if (connue && Date.now() - connue.le < FICHE_FRAICHE_MS) return connue.lecture;
    const lecture = lireClient({ id });
    fichesLues.current.set(id, { le: Date.now(), lecture });
    // Une lecture ratée se refait à la prochaine ouverture
    void lecture.then((x) => { if (!x.client && fichesLues.current.get(id)?.lecture === lecture) fichesLues.current.delete(id); });
    return lecture;
  }, []);
  const ouvrirMenu = useCallback((r: Reservation, el: HTMLElement, court = false) => {
    refermerBulle();
    const retour = el.closest("[data-resa]")?.querySelector<HTMLElement>(".resa-etat") ?? el;
    dernierRetour.current = retour;
    setMenu({ id: r.id, ancre: ancreDe(el), retour, court });
  }, [refermerBulle]);
  const retourMenu = menu?.retour;
  const fermerMenu = useCallback((rendreFocus: boolean) => { if (rendreFocus) retourMenu?.focus(); setMenu(null); }, [retourMenu]);
  // La fiche du client d'une réservation, ouverte depuis le menu ou le pop-up : elle se lit et se modifie dans sa fenêtre (FicheClientCahier)
  const [clientVu, setClientVu] = useState<{ id?: string; tel: string; nom: string } | null>(null);
  /** Change quand une fiche ou un client vient d'être enregistré : la page ouverte relit la fiche du client */
  const [versionFiche, setVersionFiche] = useState(0);
  // La page d'une réservation cache le cahier : ce qui s'y passe se dit par-dessus, et le clavier y revient
  const surPage = useRef(false);
  useEffect(() => { surPage.current = !!page; }, [page]);
  const rendreFocus = useCallback(() => (surPage.current ? document.querySelector<HTMLElement>('[role="dialog"][aria-label^="Réservation de"] button') : dernierRetour.current)?.focus({ preventScroll: true }), []);
  const fermerClient = useCallback(() => { fichesLues.current.clear(); setVersionFiche((n) => n + 1); setClientVu(null); rendreFocus(); }, [rendreFocus]);
  const voirClient = (r: Reservation) => { if (r.client_id || r.telephone) setClientVu({ id: r.client_id ?? undefined, tel: r.telephone ?? "", nom: nomComplet(r) }); };
  // Les deux fenêtres d'échange avec le client d'une réservation : le message libre et le nouvel horaire proposé
  const [echange, setEchange] = useState<{ id: string; quoi: "message" | "horaire" } | null>(null);
  const [atelier, setAtelier] = useState(false);
  const appels = useAppels();
  // La réservation survolée, dans la liste ou sur le plan : l'autre côté l'allume
  const [survol, setSurvol] = useState<string | null>(null);
  // Écran laissé ouvert la nuit : s'il était sur « aujourd'hui », il passe au nouveau jour (sauf fiche en cours de saisie)
  const [vu, setVu] = useState(aujourdhui);
  if (vu !== aujourdhui) {
    setVu(aujourdhui);
    if (jour === vu && !fiche && !atelier) setJour(aujourdhui);
  }

  const semaine = useMemo(() => semaineDe(jour), [jour]);
  const lundi = semaine[0];
  const cle = `${etabId}|${lundi}`;

  // Relecture : à l'ouverture, au changement de semaine, toutes les 15 secondes (deux postes se voient vite), au retour sur l'onglet et dès que la connexion revient
  const [tic, setTic] = useState(0);
  // L'heure qu'il est, rafraîchie à chaque relecture du cahier : elle sert à signaler les retards
  const [heureActuelle, setHeureActuelle] = useState(maintenant);
  const charger = useCallback(() => setTic((t) => t + 1), []);
  useEffect(() => {
    if (!etabId || piccola) return;
    let annule = false;
    (async () => {
      const jours = semaineDe(lundi);
      const res = await fetchApi(`/api/reservations?du=${jours[0]}&au=${jours[6]}`).catch(() => null);
      if (annule) return;
      // L'heure avance même sans réponse du serveur : les retards restent signalés hors connexion
      setHeureActuelle(maintenant());
      if (!res || !res.ok) {
        const message = res ? await lireErreur(res) : "Connexion perdue : le cahier affiché n'est peut-être plus à jour.";
        if (!annule) setErreur(message);
        return;
      }
      const j = (await res.json()) as { reservations: Reservation[]; venues?: Record<string, number>; absences?: Record<string, Absence>; frequences?: Record<string, CleFrequence>; avant?: Record<string, number> | null; vip?: Record<string, EtiquetteTeintee[]>; fiches?: Donnees["fiches"]; enrichie?: boolean; catalogueReservations?: CatalogueEtiquettes | null; capacites: Capacites; reglages?: ReglagesResa; equipe?: string[]; plan?: unknown; planDispose?: boolean; planVersion?: string | null; planIllisible?: boolean; modifiable?: boolean; lienSuivi?: boolean };
      if (annule) return;
      setErreur(null);
      // Un plan illisible ne casse pas le cahier : les tables de départ s'affichent, sans pouvoir être réenregistrées
      const lu = j.plan ? lirePlan(j.plan) : null, planLu = lu && lu.salles.length > 0 ? lu : null;
      setDonnees({ cle: `${etabId}|${lundi}`, lu: { jour: getParisDate(), heure: maintenant() }, liste: j.reservations ?? [], venues: j.venues ?? {}, absences: j.absences ?? {}, frequences: j.frequences ?? {}, avant: j.avant ?? null, vip: j.vip ?? {}, fiches: j.fiches ?? {}, enrichie: j.enrichie === true, catalogueResa: j.catalogueReservations ?? null, lienSuivi: j.lienSuivi !== false, capacites: { ...SANS_PLACES, ...j.capacites }, reglages: j.reglages ?? null, equipe: Array.isArray(j.equipe) ? j.equipe : [], plan: planLu ?? PLAN_BELLO_MIO, planDispose: !!planLu && !!j.planDispose, planVersion: j.planVersion ?? null, planIllisible: !!j.planIllisible || (j.plan != null && !planLu), modifiable: !!j.modifiable });
    })();
    return () => { annule = true; };
  }, [etabId, lundi, piccola, tic]);
  useEffect(() => {
    const relire = () => { if (document.visibilityState === "visible") setTic((t) => t + 1); };
    const minuteur = setInterval(relire, 15000);
    document.addEventListener("visibilitychange", relire);
    window.addEventListener("online", relire);
    return () => { clearInterval(minuteur); document.removeEventListener("visibilitychange", relire); window.removeEventListener("online", relire); };
  }, []);

  const chargement = donnees.cle !== cle;
  // Les réglages ont leur page (/reservations/reglages). Les anciennes adresses `?reglage=reglages`, `?reglage=en-ligne`
  // et `?reglage=plans` y mènent, sur le bon sous-menu, pour qui a le droit de les changer ; `?reglage=atelier` ouvre
  // l'atelier des plans de salle, aux mêmes conditions que son bouton (droit de modifier, données chargées, plan lisible).
  const router = useRouter();
  const reglageDemande = useReglageNomme();
  const versReglages = donnees.modifiable && !chargement && reglageDemande != null && reglageDemande !== "atelier"
    ? lienReglagesCahier(estAncreReglages(reglageDemande) ? reglageDemande : undefined) : null;
  useEffect(() => { if (versReglages) router.replace(versReglages); }, [versReglages, router]);
  const demandeAtelier = useReglageDemande("atelier");
  if (demandeAtelier.aOuvrir && donnees.modifiable && !chargement && !donnees.planIllisible) { demandeAtelier.vu(); setAtelier(true); }
  // Tant que les réglages ne sont pas lus : les horaires habituels et les jours de fermeture de l'établissement
  const joursFermeture = etab?.jours_fermeture;
  const reglages = useMemo(() => {
    const defaut = reglagesDefaut(joursFermeture ?? []);
    // Une réponse d'avant cette version n'a pas les règles en ligne : on garde celles par défaut
    // La météo d'un jour passé n'est qu'une prévision restée en base, jamais le temps qu'il a fait : elle ne décide plus rien
    return !chargement && donnees.reglages ? { ...defaut, ...donnees.reglages, enLigne: donnees.reglages.enLigne ?? defaut.enLigne, jardin: donnees.reglages.jardin ?? defaut.jardin, previsions: sansPrevisionsPassees(donnees.reglages.previsions, aujourdhui) } : defaut;
  }, [chargement, donnees.reglages, joursFermeture, aujourdhui]);
  // Une réservation sans prénom montre celui de sa fiche client : un affichage, rien n'est réécrit sur elle
  const { liste: brutes, fiches } = donnees;
  const liste = useMemo(() => brutes.map((r) => avecPrenomFiche(r, fiches)), [brutes, fiches]);
  const resaFiche = useMemo(() => (fiche?.resa ? avecPrenomFiche(fiche.resa, fiches) : null), [fiche?.resa, fiches]);
  const duJour = useMemo(() => (chargement ? [] : trier(liste.filter((r) => r.jour === jour))), [liste, jour, chargement]);
  // La réservation du menu n'est plus dans la liste du jour (autre jour, minuit passé, retirée ailleurs) : le menu est
  // refermé pour de bon, il ne ressurgit pas à son ancienne place si la ligne revient
  if (menu && !duJour.some((x) => x.id === menu.id)) setMenu(null);
  if (bulle && !duJour.some((x) => x.id === bulle.id)) oublierBulle();
  // Supprimée ailleurs, ou partie sur une autre semaine : sa page se ferme
  if (page && !chargement && !liste.some((x) => x.id === page.id)) setPage(null);
  const totaux = useMemo(() => ({ midi: totalService(duJour, "midi"), soir: totalService(duJour, "soir") }), [duJour]);
  const parJour = useMemo(() => {
    const m = new Map<string, number>();
    if (!chargement) for (const r of donnees.liste) if (compte(r)) m.set(r.jour, (m.get(r.jour) ?? 0) + r.couverts);
    return m;
  }, [donnees, chargement]);

  /** Après un enregistrement : la ligne est remplacée tout de suite, puis le cahier est relu */
  const appliquer = useCallback((r: Reservation | null, retiree?: string) => {
    // Une arrivée ou un no-show change le compte de ses venues ou de ses absences : la fiche se relit au prochain pop-up
    fichesLues.current.clear(); setVersionFiche((n) => n + 1);
    // Une réponse qui ne dit pas l'heure d'installation (un changement de table) ne fait pas disparaître le temps à table
    setDonnees((d) => ({ ...d, liste: [...d.liste.filter((x) => x.id !== (r?.id ?? retiree)), ...(r ? [{ ...r, assise_le: r.assise_le !== undefined ? r.assise_le : d.liste.find((x) => x.id === r.id)?.assise_le }] : [])] }));
    // La fiche restée ouverte sur cette réservation suit pour ce qu'elle montre (son journal, le nouvel horaire proposé)
    // sans perdre ce qui y est saisi ; ce qu'elle enregistre se compare toujours à la réservation lue à son ouverture
    if (r) setFiche((f) => (f?.resa?.id === r.id ? { ...f, resa: r } : f));
    charger();
  }, [charger]);
  /** L'heure et le jour qu'il est à Paris, pour ce qui dépend du moment (un nouvel horaire proposé s'éteint quand l'heure passe) */
  const instant = useMemo(() => ({ jour: aujourdhui, heure: heureActuelle }), [aujourdhui, heureActuelle]);
  const dire = useCallback((texte: string, couleur: string = BON, annuler?: () => void) => setAvisCourriel({ texte, couleur, reste: couleur !== BON, annuler }), []);
  // Glisser une réservation sur le plan, ou « Changer de table » dans son pop-up
  const serviceAuto = serviceDe(heureActuelle), moment = `${aujourdhui}|${serviceAuto}`;
  const choix = serviceChoisi && choixTient(serviceChoisi.moment, moment, jour, aujourdhui) ? serviceChoisi : null, entier = choix?.s === "jour";
  // `svc` : le service du plan et d'une nouvelle réservation. En « Total », la liste montre les deux et le plan garde le sien : une table y sert deux fois.
  const svc: ServiceResa = choix && choix.s !== "jour" ? choix.s : choix?.plan ?? serviceDuJour(jour, instant, duJour, reglages), vue: Vue = entier ? "jour" : svc;
  // La table à choisir sur le plan : l'autre service affiché, le choix s'arrête (ses tables ne disent rien d'elle) et le plan reste ;
  // sa table changée, ici ou sur un autre poste, ou la réservation partie, le choix est fait et la liste revient
  if (aPlacer && !chargement) {
    const r = duJour.find((x) => x.id === aPlacer.id);
    if (r && r.service !== svc) setAPlacer(null);
    else if (!r || (r.table_label ?? null) !== aPlacer.table || (r.zone ?? null) !== aPlacer.zone) { setAPlacer(null); if (!deuxVolets) setPlanOuvert(false); }
  }
  // En passant à « Total », le plan et la prochaine réservation gardent le service qu'on regardait
  const choisirService = (s: Vue) => setServiceChoisi(s === "jour" ? { s, plan: choix ? svc : undefined, moment } : { s, moment });
  const choisirPlan = (s: ServiceResa) => setServiceChoisi(entier ? { s: "jour", plan: s, moment } : { s, moment });
  const cleListe = `${jour}|${vue}`, onglet: Onglet = filtreListe?.cle === cleListe ? filtreListe.onglet : "total";
  const choisirOnglet = (o: Onglet) => setFiltreListe({ cle: cleListe, onglet: o });
  // L'onglet réellement à l'écran, lu quand un changement d'état répond : une ligne qui en sort le dit. La recherche montre tout.
  const ongletVu = useRef<Onglet>("total");
  useEffect(() => { ongletVu.current = recherche != null ? "total" : onglet; }, [recherche, onglet]);
  const deplacement = useDeplacement({ plan: donnees.plan, liste: duJour, reglages, instant, appliquer, relire: charger, dire });
  // `/reservations?client=<identifiant>` : le fichier clients demande une réservation pour ce client. La fiche est relue
  // par son identifiant, la prise de réservation s'ouvre préremplie, et l'adresse redevient celle du cahier.
  const parametres = useSearchParams(), clientDemande = parametres.get("client");
  useEffect(() => {
    if (!clientDemande || !etabId || piccola) return;
    let annule = false;
    (async () => {
      const res = await fetchApi(`/api/reservations/clients?id=${encodeURIComponent(clientDemande)}`).catch(() => null);
      const c = res && res.ok ? ((await res.json().catch(() => null)) as { client?: ClientConnu | null } | null)?.client : null;
      if (annule) return;
      if (c) setFiche({ resa: null, modele: modeleClient(c) });
      else dire("La fiche de ce client n'a pas pu être lue : prenez la réservation avec son numéro.", ATTENTION);
      const adresse = new URL(window.location.href);
      adresse.searchParams.delete("client");
      window.history.replaceState(null, "", adresse);
    })();
    return () => { annule = true; };
  }, [clientDemande, etabId, piccola, dire]);
  // `/reservations?appel=<identifiant>[&voir=client|reservation]` : le bandeau d'appel ou la liste des appels. L'appel est relu par
  // son identifiant ; une saisie en cours n'est jamais remplacée, et le bandeau reste alors en place.
  const appelDemande = parametres.get("appel"), voirAppel = parametres.get("voir"), saisieOuverte = useRef(false);
  const [aOuvrir, setAOuvrir] = useState<{ id: string; jour: string } | null>(null);
  useEffect(() => { saisieOuverte.current = !!fiche || !!clientVu || !!echange || atelier || !!page; }, [fiche, clientVu, echange, atelier, page]);
  useEffect(() => {
    if (!appelDemande || !etabId || piccola) return;
    let annule = false;
    const nettoyer = () => { const u = new URL(window.location.href); u.searchParams.delete("appel"); u.searchParams.delete("voir"); window.history.replaceState(null, "", u); };
    (async () => {
      const occupee = () => { if (!saisieOuverte.current) return false; dire("Une fenêtre est déjà ouverte : terminez-la ou fermez-la, puis touchez de nouveau le bandeau de l'appel.", ATTENTION); nettoyer(); return true; };
      if (occupee()) return;
      const res = await fetchApi(`/api/reservations/appels?id=${encodeURIComponent(appelDemande)}`, { headers: { "x-etablissement-id": etabId } }).catch(() => null);
      const a = res && res.ok ? ((await res.json().catch(() => null)) as ReponseAppels | null)?.appels?.[0] : null;
      const fiche = a?.client && !voirAppel ? await fetchApi(`/api/reservations/clients?id=${a.client.id}`, { headers: { "x-etablissement-id": etabId } }).then((x) => (x.ok ? x.json() : null)).then((x: { client?: ClientConnu | null } | null) => x?.client ?? null).catch(() => null) : null;
      if (annule || occupee()) return;
      if (!a || !a.telephone) dire("Cet appel n'a pas pu être relu : prenez la réservation avec le numéro.", ATTENTION);
      else {
        if (voirAppel === "client" && a.client) setClientVu({ id: a.client.id, tel: a.telephone, nom: nomComplet(a.client) });
        else if (voirAppel === "reservation" && a.prochaine) { setJour(a.prochaine.jour); setAOuvrir({ id: a.prochaine.id, jour: a.prochaine.jour }); }
        else setFiche({ resa: null, modele: fiche ? modeleClient(fiche) : { id: null, couverts: null, nom: a.client?.nom ?? a.prochaine?.nom ?? "", prenom: a.client?.prenom ?? a.prochaine?.prenom ?? null, civilite: null, telephone: a.telephone, email: null, notes: null } });
        fermerAppel(a.ids);
      }
      nettoyer();
    })();
    return () => { annule = true; };
  }, [appelDemande, voirAppel, etabId, piccola, dire]);
  // Sa réservation s'ouvre quand son jour est lu ; une fenêtre ouverte entre-temps n'est jamais remplacée
  useEffect(() => {
    if (!aOuvrir || (jour === aOuvrir.jour && chargement)) return;
    const t = window.setTimeout(() => {
      setAOuvrir(null);
      if (jour !== aOuvrir.jour) return;
      const r = liste.find((x) => x.id === aOuvrir.id);
      if (saisieOuverte.current) dire("Sa réservation n'a pas été ouverte : une fenêtre est déjà ouverte.", ATTENTION);
      else if (r) setFiche({ resa: r });
      else { dire("Sa réservation n'est pas encore dans la liste : touchez-la dans un instant.", ATTENTION); charger(); }
    }, 0);
    return () => window.clearTimeout(t);
  }, [aOuvrir, jour, chargement, liste, dire, charger]);
  const retirerProposition = useCallback(async (r: Reservation) => {
    if (!window.confirm(`Retirer le nouvel horaire proposé à ${nomComplet(r)} ? Les boutons de son e-mail ne changeront plus rien.`)) return;
    const res = await fetchApi(`/api/reservations/proposition?id=${r.id}`, { method: "DELETE" }).catch(() => null);
    if (!res || !res.ok) {
      const texte = res ? await lireErreur(res) : "Connexion perdue : la proposition n'est pas retirée.";
      // Demandé depuis la fiche ouverte, le message du cahier serait caché dessous : il est dit aussi en bas de l'écran
      setErreur(texte); dire(texte, MAUVAIS);
      return;
    }
    const j = (await res.json().catch(() => null)) as { reservation?: Reservation } | null;
    setErreur(null);
    if (j?.reservation) appliquer(j.reservation); else charger();
    dire("Nouvel horaire retiré : la réservation garde son horaire.");
  }, [appliquer, charger, dire]);

  // Le dernier geste rapide, repris en un appui pendant quelques secondes (un doigt parti trop vite en plein service)
  const [dernier, setDernier] = useState<{ id: string; avant: StatutResa } | null>(null);
  /** Les réservations terminées qu'un responsable a rouvertes sur cet écran, le temps de les corriger */
  const [rouvertes, setRouvertes] = useState<ReadonlySet<string>>(new Set());
  useEffect(() => {
    if (!dernier) return;
    const t = setTimeout(() => setDernier(null), 8000);
    return () => clearTimeout(t);
  }, [dernier]);
  // Les réservations dont un changement d'état est parti et n'a pas encore sa réponse : un second appui est ignoré
  const enCours = useRef(new Set<string>());
  const emailsActifs = reglages.enLigne.emails;
  /**
   * Lever l'option : la réservation est confirmée (une demande en attente passe « Confirmé »). Le client n'en est averti
   * que si l'équipe le choisit, par une seconde question, et seulement si l'e-mail peut partir.
   */
  const direErreur = useCallback((texte: string) => { setErreur(texte); if (surPage.current) dire(texte, MAUVAIS); }, [dire]);
  const leverOption = useCallback(async (r: Reservation) => {
    if (enCours.current.has(r.id)) return;
    if (!window.confirm(`Confirmer la réservation de ${nomComplet(r)} ? Elle ne sera plus sous option.`)) return;
    const statut: StatutResa = r.statut === "en_attente" ? "confirmee" : r.statut;
    const possible = statut === "confirmee" && doitConfirmer({ emailsActifs, email: r.email, origine: r.origine, statutApres: statut, jour: r.jour, heure: r.heure, maintenant: { jour: getParisDate(), heure: maintenant() } });
    const ecrire = possible && window.confirm(`Envoyer aussi l'e-mail de confirmation à ${r.email} ? « Annuler » : la réservation est confirmée sans e-mail.`);
    enCours.current.add(r.id);
    try {
      const res = await fetchApi("/api/reservations", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: r.id, option_jusqu_au: null, statut, statut_avant: r.statut, ...(ecrire ? { avec_courriel: true } : { sans_courriel: true }) }) }).catch(() => null);
      const j = res ? ((await res.json().catch(() => null)) as (Partial<Ecrite> & { error?: string }) | null) : null;
      if (j?.reservation) appliquer(j.reservation);
      if (!res || !res.ok) { direErreur(j?.error ?? "Connexion perdue : l'option n'est pas levée."); if (!j?.reservation) charger(); return; }
      setErreur(null); setDernier(null);
      if (j?.courriel === "envoye" || j?.courriel === "non_envoye") direCourriel(j.courriel, j.reservation);
      else dire(`Option levée : la réservation de ${nomComplet(r)} est confirmée${r.email ? ", aucun e-mail n'est parti" : ""}.`);
    } finally { enCours.current.delete(r.id); }
  }, [appliquer, charger, dire, direErreur, direCourriel, emailsActifs]);
  const changerStatut = useCallback(async (r: Reservation, statut: StatutResa, reprise = false) => {
    // Confirmer une demande sous option, c'est lever l'option
    if (!reprise && statut === "confirmee" && r.statut === "en_attente" && sousOption(r)) { void leverOption(r); return; }
    if (enCours.current.has(r.id)) return;
    // Ce geste écrirait au client (même règle que le serveur) : on le demande avant, un e-mail parti ne se reprend pas
    const ecrit = doitConfirmer({ emailsActifs, email: r.email, origine: r.origine, statutAvant: r.statut, statutApres: statut, jour: r.jour, heure: r.heure, option: r.option_jusqu_au, maintenant: { jour: getParisDate(), heure: maintenant() } });
    if (ecrit && !window.confirm(`Confirmer la réservation de ${nomComplet(r)} et envoyer l'e-mail de confirmation à ${r.email} ?`)) return;
    enCours.current.add(r.id);
    try {
      const res = await fetchApi("/api/reservations", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: r.id, statut, statut_avant: r.statut, ...(reprise ? { reprise: true } : {}) }) }).catch(() => null);
      // L'état a changé entre-temps (le client vient d'annuler depuis son lien, le rappel vient de partir) : rien
      // n'est écrasé, la ligne prend l'état que le serveur rend et l'équipe le voit
      if (res?.status === 409) {
        const j = (await res.json().catch(() => null)) as { error?: string; reservation?: Reservation } | null;
        direErreur(j?.error ?? "Cette réservation vient de changer.");
        if (j?.reservation) appliquer(j.reservation); else charger();
        return;
      }
      if (!res || !res.ok) { direErreur(res ? await lireErreur(res) : "Connexion perdue : le changement n'est pas enregistré."); return; }
      const j = (await res.json()) as Ecrite;
      // Pas de reprise en un appui quand le geste a écrit au client : revenir en attente puis reconfirmer lui écrirait deux fois
      setDernier(reprise || j.courriel === "envoye" ? null : { id: r.id, avant: r.statut });
      // La ligne sort de l'onglet affiché : on dit où elle est passée, et de quoi revenir en arrière puisque son bouton part avec elle
      // Depuis la page d'une réservation, le bouton « Annuler » de la ligne est caché : le message le porte
      const sortie = sortieOnglet(avecPrenomFiche(j.reservation, fiches), ongletVu.current) ?? (surPage.current ? `${nomComplet(j.reservation)} : ${LIBELLE_STATUT[j.reservation.statut]}.` : null);
      if (sortie) {
        const manque = j.courriel === "non_envoye";
        setAvisCourriel({
          texte: [sortie, manque ? "E-mail de confirmation non envoyé." : j.courriel === "envoye" ? "E-mail de confirmation envoyé." : null].filter(Boolean).join(" "), couleur: manque ? ATTENTION : BON, reste: manque,
          reprise: reprise || j.courriel === "envoye" ? undefined : { r: j.reservation, vers: r.statut },
        });
      } else direCourriel(j.courriel, j.reservation);
      appliquer(j.reservation);
    } finally { enCours.current.delete(r.id); }
  }, [appliquer, charger, direCourriel, direErreur, emailsActifs, leverOption, fiches]);
  const annulerPour = (r: Reservation) => (dernier?.id === r.id ? () => void changerStatut(r, dernier.avant, true) : undefined);
  /**
   * Les lignes du menu de la pastille d'état : les changements d'état qui ont un sens (etatsProposes ; ils passent par
   * changerStatut, donc par la question avant un e-mail, le refus si l'état a changé entre-temps et le bouton « Annuler »
   * de reprise), puis modifier, dupliquer, et, avec un numéro, la fiche du client et l'appel.
   * Un client de passage n'est pas une réservation : pas de « Dupliquer » pour lui (ni « Arrivé » ni « No-show », etatsProposes).
   */
  const lignesEchange = (r: Reservation): LigneMenu[] => {
    const ecrire = messagePossible({ email: r.email, emailsActifs });
    const enAttente = propositionEnAttente(r, instant);
    const proposer = propositionPossible({ email: r.email, emailsActifs, lienSuivi: donnees.lienSuivi, statut: r.statut, jour: r.jour, heure: r.heure, maintenant: instant });
    return [
      { cle: "message", libelle: "Envoyer un message", icone: PICTO_ACTION.message, separe: true, ...(ecrire.possible ? { action: () => setEchange({ id: r.id, quoi: "message" }) } : { inactif: ecrire.raison }) },
      enAttente
        ? { cle: "retirer-horaire", libelle: "Retirer le nouvel horaire proposé", icone: PICTO_ACTION.retirerHoraire, detail: enAttente.heure, action: () => void retirerProposition(r) }
        : { cle: "horaire", libelle: "Proposer un nouvel horaire", icone: PICTO_ACTION.horaire, ...(proposer.possible ? { action: () => setEchange({ id: r.id, quoi: "horaire" }) } : { inactif: proposer.raison }) },
    ];
  };
  /** Au doigt sur un téléphone, une réservation ouvre sa page ; ailleurs, son pop-up */
  const ouvrirResa = (r: Reservation, el: HTMLElement, x: number | null) => {
    if (window.innerWidth >= 768 && window.innerHeight >= 480) { fixer(r.id, el, x); return; }
    refermerBulle(); setSurvol(null);
    const retour = el.matches("button") ? el : el.querySelector<HTMLElement>(".resa-nom");
    dernierRetour.current = retour;
    setPage({ id: r.id, retour });
  };
  const fermerPage = () => { const retour = page?.retour; setPage(null); setTimeout(() => retour?.focus({ preventScroll: true })); };
  /** Le numéro de table touché : le plan s'ouvre sur la salle de cette table, prêt à en choisir une autre */
  const choisirTable = (r: Reservation) => {
    refermerBulle(); setSurvol(null); setTiree(null); setPage(null);
    if (donnees.planIllisible || donnees.plan.salles.every((s) => s.tables.length === 0)) { deplacement.ouvrirChoix(r, null); return; }
    if (r.service !== svc) choisirPlan(r.service);
    const siennes = new Set(tablesDe(r.table_label).map(cleNom)), salle = donnees.plan.salles.find((s) => s.tables.some((t) => siennes.has(cleNom(t.nom)))) ?? donnees.plan.salles.find((s) => s.zone === r.zone);
    if (salle) setSalleId(salle.id);
    setAPlacer({ id: r.id, table: r.table_label ?? null, zone: r.zone ?? null });
    if (!deuxVolets) setPlanOuvert(true);
  };
  const reprendre = async (r: Reservation, x: Reprise) => {
    if (x.quoi === "table") { await deplacement.remettre(r, x); return; }
    // Annulée ou no-show depuis un moment, sa table a pu être donnée : la rétablir mettrait deux réservations dessus
    if (!deplacable(r) && deplacable({ statut: x.vers })) {
      const prises = tablesPrises(duJourDe(r.jour), { ...r, statut: x.vers }, reglages, r.id, instant), prise = tablesDe(r.table_label).find((n) => prises.has(cleNom(n)));
      if (prise) { dire(`La table ${prise} a été donnée entre-temps. Ouvrez « Modifier la réservation » pour en choisir une autre.`, ATTENTION); return; }
    }
    await changerStatut(r, x.vers, true);
  };
  /** Les mêmes lignes dans le menu de la pastille d'état et dans le pop-up d'une réservation touchée ; `retour` : le bouton d'où l'on vient */
  // Terminée : verrouillée, sauf si un responsable vient de la rouvrir sur cet écran
  const verrou = (r: Reservation) => verrouillee(r) && !rouvertes.has(r.id);
  const lignesMenu = (r: Reservation, retour: HTMLElement | null): LigneMenu[] => {
    const etats: LigneMenu[] = etatsProposes(r, aujourdhui, rouvertes.has(r.id)).map((e) => ({ cle: e.vers, libelle: e.libelle, icone: PICTO_STATUT[e.vers], couleur: COULEUR_STATUT[e.vers], tuile: true, action: () => void changerStatut(r, e.vers) }));
    const tel = r.telephone;
    return [
      ...(sousOption(r) && r.statut !== "en_attente" ? [{ cle: "option", libelle: "Lever l'option (confirmer)", icone: PICTO_ACTION.option, couleur: BON, action: () => void leverOption(r) }] : []),
      ...etats,
      { cle: "modifier", libelle: "Modifier la réservation", icone: PICTO_ACTION.modifier, separe: true, ...(verrou(r) ? { inactif: RAISON_VERROU } : { action: () => setFiche({ resa: r }) }) },
      ...(verrou(r) && donnees.modifiable ? [{ cle: "rouvrir", libelle: "Rouvrir la réservation", icone: LockOpen, action: () => { setRouvertes((s) => new Set(s).add(r.id)); dire("Réservation rouverte : son état et sa fiche se modifient de nouveau."); } }] : []),
      ...(deplacable(r) ? [{ cle: "table", libelle: r.table_label ? "Changer de table" : "Choisir une table", icone: PICTO_ACTION.table, action: () => deplacement.ouvrirChoix(r, retour) }] : []),
      ...(estPassage(r.origine, r.statut) ? [] : [{ cle: "dupliquer", libelle: "Dupliquer la réservation", icone: PICTO_ACTION.dupliquer, action: () => setFiche({ resa: null, modele: r }) }]),
      // Écrire au client : grisé, avec la raison, quand la réservation n'a pas d'adresse ou que les e-mails sont éteints
      ...(estPassage(r.origine, r.statut) ? [] : lignesEchange(r)),
      ...(tel || r.client_id ? [{ cle: "client", libelle: "Voir la fiche client", icone: PICTO_ACTION.client, separe: true, action: () => voirClient(r) }] : []),
      { cle: "historique", libelle: "Détails et historique", icone: PICTO_ACTION.historique, separe: !tel && !r.client_id, action: () => setPage({ id: r.id, onglet: "historique", retour }) },
      ...(tel ? [
        { cle: "appeler", libelle: "Appeler le client", icone: PICTO_ACTION.appeler, detail: afficherTelephone(tel), href: `tel:${tel}` },
      ] : []),
    ];
  };

  const marge = bureau ? "18px 28px 80px" : "12px 14px 80px";
  if (isGroupView || !etab) {
    return <div style={{ maxWidth: 900, margin: "0 auto", padding: marge }}><EtatVide titre="Choisissez un établissement" texte="Le cahier de réservations se tient par restaurant." /></div>;
  }
  if (piccola) {
    return <div style={{ maxWidth: 900, margin: "0 auto", padding: marge }}><EtatVide titre="Cahier ouvert à Bello Mio" texte="Les réservations de Piccola Mia ne sont pas encore tenues ici." /></div>;
  }

  const ferme = (j: string) => jourFerme(j, reglages);
  // Fermé toute la journée, ou un seul service (« fermeture exceptionnelle le soir ») : l'en-tête dit lequel
  const fermetureDite = fermetureDuJour(jour, reglages);
  /** Ce qui sort de l'ordinaire pour ce service aujourd'hui : fermé, ou ouvert sur d'autres horaires */
  const noteService = (s: ServiceResa) => {
    const regles = reglesDu(jour, s, reglages), e = regles.exception;
    const motifFerme = fermetureDu(jour, s, reglages)?.motif ?? e?.motif;
    if (!regles.ouvert) return ` · fermé${motifFerme ? ` (${motifFerme})` : ""}`;
    if (!e) return "";
    if (e.debut == null && e.maxParCreneau == null && reglages.ouverture[new Date(`${jour}T12:00:00Z`).getUTCDay()]?.[s]) return e.motif ? ` · ${e.motif}` : "";
    const partout = e.debut == null && e.maxParCreneau == null ? "ouverture exceptionnelle" : [e.debut != null ? `de ${regles.debut} à ${regles.fin}` : null, e.maxParCreneau != null ? `${e.maxParCreneau} couverts par créneau` : null].filter(Boolean).join(", ");
    return ` · ce jour-là : ${partout}${e.motif ? ` (${e.motif})` : ""}`;
  };
  // Les exceptions du jour se lisent dès l'en-tête, même sans aucune réservation
  const exceptionsDuJour = SERVICES.filter((s) => reglesDu(jour, s, reglages).exception).map((s) => `${LIBELLE_SERVICE[s]}${noteService(s).replace(/^ · (ce jour-là : )?/, " ")}`);
  // Le jardin du jour, dit en haut du cahier dès qu'il y a quelque chose à savoir : fermé (réglage, hors saison, pluie
  // annoncée) ou rouvert à la main malgré la pluie. Un service où le restaurant est fermé n'a rien à dire.
  const jardinDuJour = SERVICES.filter((s) => reglesDu(jour, s, reglages).ouvert).map((s) => ({ s, etat: jardinDu(jour, s, reglages) })).filter((x) => x.etat.motif);
  // Fermé pour toute la journée par la même raison (réglage ou saison) : une seule ligne
  const jardinUneLigne = jardinDuJour.length > 0 && jardinDuJour.every((x) => x.etat.raison === jardinDuJour[0].etat.raison && (x.etat.raison === "ferme" || x.etat.raison === "hors_saison"));
  // La pluie devait décider et la prévision manque (lecture en échec, prévision trop vieille) : le jardin suit son réglage, et on le dit
  const meteoNonLue = SERVICES.filter((s) => reglesDu(jour, s, reglages).ouvert && meteoManquante(jour, s, reglages, aujourdhui));
  const forcerJardin = async (s: ServiceResa, ouvrir: boolean) => {
    if (jardinEnvoi) return;
    setJardinEnvoi(true);
    const res = await fetchApi("/api/reservations/jardin", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jour, service: s, ouvrir }) }).catch(() => null);
    setJardinEnvoi(false);
    if (!res || !res.ok) { setErreur(res ? await lireErreur(res) : "Connexion perdue : le jardin n'est pas changé."); return; }
    setErreur(null);
    charger();
  };
  const places = (s: ServiceResa): PlacesService => {
    const t = totaux[s], cap = donnees.capacites;
    const zones = occupation(t, cap);
    // Le chiffre : les couverts à l'abri face aux places à l'abri ; le jardin, qui dépend du temps, est donné à part
    const abri = zones.filter((z) => z.zone !== "jardin"), aLAbri = abri.reduce((n, z) => n + z.pris, 0);
    const placesAbri = abri.every((z) => z.places != null) ? abri.reduce((n, z) => n + (z.places ?? 0), 0) : null;
    // Le jardin de ce service : ses places quand il est ouvert (capacité d'été), rien quand il est fermé (capacité d'hiver)
    const jardin = jardinDu(jour, s, reglages);
    // Une zone ouverte qui déborde est en rouge ; des couverts placés dans un jardin fermé sont à regarder
    const deborde = (z: (typeof zones)[number]) => z.places != null && z.pris > z.places && (z.zone !== "jardin" || jardin.ouvert);
    const jardinPerdu = !jardin.ouvert && t.jardin > 0;
    return {
      valeur: placesAbri != null ? `${aLAbri} / ${placesAbri}` : String(t.couverts), couleur: zones.some(deborde) ? MAUVAIS : jardinPerdu ? ATTENTION : SOMBRE,
      zones: zones.map((z) => ({ texte: texteZone(z, jardin), couleur: deborde(z) ? MAUVAIS : z.zone === "jardin" && jardinPerdu ? ATTENTION : SOMBRE })).filter((z): z is PlacesService["zones"][number] => z.texte != null),
      note: `${t.reservations} réservation${t.reservations > 1 ? "s" : ""}, ${couvertsTexte(t.couverts)} en tout`,
    };
  };
  // Celle dont le pop-up est ouvert reste allumée, dans la liste et sur le plan, même quand la souris est dans le pop-up
  const allumee = survol ?? bulle?.id ?? null;
  /** Les gestes d'une ligne : la souris qui survole, puis le clic, le toucher ou Entrée (sans position : le nom du client sert d'ancre) */
  const gestes = (r: Reservation): GestesLigne => ({
    onClick: (e) => ouvrirResa(r, e.currentTarget, e.detail > 0 ? e.clientX : null),
    onPointerEnter: (e) => { if (e.pointerType === "mouse") { setSurvol(r.id); survoler(r.id, e.currentTarget, { x: e.clientX, y: e.clientY }); } },
    onPointerMove: (e) => { if (e.pointerType === "mouse") bouger(r.id, e.currentTarget, { x: e.clientX, y: e.clientY }); },
    onPointerLeave: (e) => { setSurvol(null); if (e.pointerType === "mouse") quitterBulle(); },
  });
  const autreService: ServiceResa = svc === "midi" ? "soir" : "midi";
  const base = { duJour, jour, reglages, capacites: donnees.capacites, instant, chargees: donnees.liste, avant: donnees.avant };
  const lignesService = duJour.filter((r) => entier || r.service === svc);
  // La recherche porte sur la journée : d'abord le service à l'écran, puis l'autre
  const trouvees = recherche?.trim() ? new Set(chercherResas(duJour, recherche).map((r) => r.id)) : null;
  const groupes: { service: ServiceResa; creneaux: GroupeCreneau[] }[] = trouvees
    ? (entier ? servicesVus("jour") : [svc, autreService]).map((s) => ({ service: s, creneaux: groupesCreneaux({ ...base, service: s, montrer: (r) => trouvees.has(r.id) }) })).filter((g) => g.creneaux.length > 0)
    : servicesVus(vue).map((s) => ({ service: s, creneaux: groupesCreneaux({ ...base, service: s, montrer: (r) => dansOnglet(r.statut, onglet) }) })).filter((g) => !entier || g.creneaux.length > 0);
  const rien = groupes.every((g) => g.creneaux.length === 0), aPart = horsTotal(lignesService);
  const nouvelle = () => setFiche({ resa: null, service: svc });
  const duJourDe = (j: string) => (j === jour ? duJour : liste.filter((r) => r.jour === j));
  /** La feuille est dans la page, à l'heure juste, avant d'ouvrir l'impression ; rien n'est demandé au serveur : elle sort aussi sans réseau */
  const imprimer = () => { flushSync(() => { setFeuille(true); setHeureActuelle(maintenant()); }); window.print(); };
  const fermerPlan = () => { setPlanOuvert(false); setAPlacer(null); setSurvol(null); refermerBulle(); setTimeout(() => boutonPlan.current?.focus({ preventScroll: true })); };
  /** Le bouton « Annuler » du message en bas de l'écran */
  const annulerAvis = avisCourriel?.annuler ?? (avisCourriel?.reprise ? () => void changerStatut(avisCourriel.reprise!.r, avisCourriel.reprise!.vers, true) : undefined);
  const fermes = fermetureDite ? [] : servicesVus(vue).filter((s) => !reglesDu(jour, s, reglages).ouvert && !reglesDu(jour, s, reglages).exception);
  const serviceDit = fermes.length === 0 ? null : fermes.length === 2 ? "Fermé ce jour-là" : `Fermé le ${LIBELLE_SERVICE[fermes[0]].toLowerCase()} ce jour-là`;
  const PETIT_BOUTON: CSSProperties = { ...BTN, padding: "0 14px", minHeight: 36, fontSize: 12.5 };
  const aPlacee = aPlacer ? duJour.find((x) => x.id === aPlacer.id) ?? null : null;
  const annulerChoix = () => { setAPlacer(null); if (!deuxVolets) fermerPlan(); };
  const planVu = (
    <PlanSalle plan={donnees.plan} dispose={donnees.planDispose} modifiable={donnees.modifiable && !donnees.planIllisible} liste={duJour} jour={jour} reglages={reglages} instant={instant} catalogue={donnees.catalogueResa}
      service={svc} salleId={salleId} changerSalle={setSalleId} survol={allumee} surSurvol={setSurvol} survoler={(r, el, p) => survoler(r.id, el, p, true)} bouger={(r, el, p) => bouger(r.id, el, p, true)} quitter={quitterBulle}
      ouvrirResa={(r, el) => ouvrirResa(r, el, null)} nouvelleSur={(t) => { setSurvol(null); refermerBulle(); setFiche({ resa: null, service: svc, table: t }); }}
      ouvrirAtelier={() => setAtelier(true)} deposer={deplacement.deposer} surGlisse={refermerBulle}
      choix={aPlacee ? { r: aPlacee, annuler: annulerChoix, choisir: (table, el) => { if (tablesDe(aPlacee.table_label).some((n) => cleNom(n) === cleNom(table))) annulerChoix(); else deplacement.deposer(aPlacee, table, el); } } : null} />
  );
  const absencePour = (r: Reservation): Absence | null => (r.client_id ? absenceAvant(donnees.absences[r.client_id], r) : null);
  // Les boutons rapides : ceux des réglages qui ont un sens pour cette réservation (un jour à venir, seulement « Annulé »)
  const raccourcisDe = (r: Reservation): Raccourci[] => {
    const possibles = etatsProposes(r, aujourdhui, rouvertes.has(r.id));
    return reglages.raccourcis.flatMap((s) => (possibles.some((e) => e.vers === s) ? [{ cle: s, libelle: LIBELLE_STATUT[s], icone: PICTO_STATUT[s], couleur: COULEUR_STATUT[s], action: () => void changerStatut(r, s) }] : []));
  };
  // Vers la droite : dupliquer, écrire au client quand c'est possible, et la suite
  const actionsDe = (r: Reservation): Raccourci[] => [
    ...lignesMenu(r, null).flatMap((l): Raccourci[] => ((l.cle === "dupliquer" || l.cle === "message") && l.action && !l.inactif ? [{ cle: l.cle, libelle: l.cle === "message" ? "Message" : "Dupliquer", icone: l.icone!, couleur: l.cle === "message" ? "#2f5d8a" : "#6b6459", action: l.action }] : [])),
    { cle: "plus", libelle: "Plus", icone: Ellipsis, couleur: SOMBRE, action: (el) => ouvrirMenu(r, el, true) },
  ];
  const tirerDe = (id: string) => (c: CoteOuvert | null) => { if (c) refermerBulle(); setTiree((t) => (c ? { id, cote: c } : t?.id === id ? null : t)); };
  const ligne = (r: Reservation, forme: FormeLigne) => (
    <LigneResa key={r.id} raccourcis={raccourcisDe(r)} actions={actionsDe(r)} tiree={tiree?.id === r.id ? tiree.cote : null} tirer={tirerDe(r.id)} choisirTable={deplacable(r) ? choisirTable : undefined} r={r} forme={forme} retard={enRetard(r, aujourdhui, heureActuelle, reglages)} gestes={gestes(r)} ouvrirMenu={ouvrirMenu} menuOuvert={menu?.id === r.id} annuler={annulerPour(r)} allumee={allumee === r.id} echange={noteEchange(r, instant)}
      instant={instant} catalogue={donnees.catalogueResa} leverOption={leverOption}
      niveau={<>{(r.client_id ? donnees.vip[r.client_id] ?? [] : []).map((e) => <PiluleEtiquette key={e.nom} nom={e.nom} couleur={COULEUR_TEINTE[e.couleur]} choisie />)}<TagStatut court niveaux={reglages.habitues} venues={r.client_id ? venuesHorsVisite(donnees.venues[r.client_id], VENUS.includes(r.statut)) : null} /><TagFrequence court={forme === "serree"} frequence={r.client_id ? donnees.frequences[r.client_id] : null} /><TagAbsence court={forme === "serree"} absence={absencePour(r)} /></>} />
  );

  const choixJour = (
    <ChoixJour jour={jour} aujourdhui={aujourdhui} choisir={setJour} semaine={semaine} ferme={ferme} forme={!bureau ? "court" : deuxVolets && grandeDate ? "long" : "moyen"}
      dire={(j) => { const n = parJour.get(j) ?? 0; return chargement ? { texte: "…", fort: false } : n > 0 ? { texte: `${n} couv.`, fort: true } : { texte: ferme(j) ? "Fermé" : "0", fort: false }; }} />
  );
  const versAujourdhui = jour !== aujourdhui && <button type="button" style={{ ...BTN, minHeight: 44, padding: bureau ? "0 14px" : "0 10px" }} onClick={() => setJour(aujourdhui)}>Aujourd&apos;hui</button>;
  const titreAppels = appels.reponse?.aRappeler ? `Appels, ${appels.reponse.aRappeler} à rappeler` : "Appels";
  const couvertsLus = chargement ? null : { midi: totaux.midi.couverts, soir: totaux.soir.couverts };
  const choixService = <ChoixService vue={vue} vues={VUES} choisir={choisirService} compact={!bureau} couverts={couvertsLus} />;
  const choixPlan = <ChoixService nom="Service du plan" vue={svc} vues={SERVICES} choisir={choisirPlan} compact={!bureau} couverts={couvertsLus} />;
  /** « Total » : les couverts de la journée, sans places en face (elles servent aux deux services) ; chaque service avec les siennes dans le détail */
  const placesJour = (): PlacesService => {
    const x = SERVICES.map((s) => ({ s, p: places(s) })), n = totaux.midi.reservations + totaux.soir.reservations, c = totaux.midi.couverts + totaux.soir.couverts;
    return { valeur: String(c), couleur: x.some(({ p }) => p.couleur === MAUVAIS) ? MAUVAIS : x.some(({ p }) => p.couleur === ATTENTION) ? ATTENTION : SOMBRE, zones: x.map(({ s, p }) => ({ texte: `${LIBELLE_SERVICE[s]} : ${p.valeur}`, couleur: p.couleur })), note: `${n} réservation${n > 1 ? "s" : ""}, ${couvertsTexte(c)} en tout` };
  };
  const couvertsPlaces = !chargement && <CouvertsPlaces key={cleListe} places={entier ? placesJour() : places(svc)} vue={vue} compact={!bureau} autre={entier ? undefined : `${LIBELLE_SERVICE[autreService]} : ${places(autreService).valeur}`} />;
  // Des pictos à la place des mots (demande de Paul du 24/12/2026) ; le nom de chacun se lit au survol et par un lecteur d'écran
  const pictos = (
    <div style={{ display: "flex", gap: bureau ? 8 : 4, flex: "none", marginLeft: "auto" }}>
      {donnees.modifiable && !chargement && <Link href={lienReglagesCahier()} title="Réglages" aria-label="Réglages" style={PICTO}><Bolt size={22} aria-hidden="true" /></Link>}
      {donnees.modifiable && !chargement && <Link href="/reservations/clients" title="Fichier clients" aria-label="Fichier clients" style={PICTO}><BookOpen size={22} aria-hidden="true" /></Link>}
      {/* Au téléphone la rangée est pleine : le lien reste au bas de la liste */}
      {bureau && appels.reponse?.configure && <Link href="/reservations/appels" title={titreAppels} aria-label={titreAppels} style={{ ...PICTO, position: "relative" }}><PhoneIncoming size={22} aria-hidden="true" />{appels.reponse.aRappeler > 0 && <span aria-hidden="true" style={{ position: "absolute", top: -5, right: -5, minWidth: 19, height: 19, boxSizing: "border-box", padding: "0 5px", borderRadius: 10, background: MAUVAIS, color: "#fff", fontSize: 11.5, fontWeight: 700, lineHeight: "19px", textAlign: "center" }}>{appels.reponse.aRappeler}</span>}</Link>}
      {bureau && donnees.modifiable && !chargement && <Link href="/reservations/statistiques" title="Statistiques" aria-label="Statistiques" style={PICTO}><ChartColumn size={22} aria-hidden="true" /></Link>}
      <button type="button" title="Client de passage" aria-label="Client de passage" style={PICTO} onClick={() => { setJour(aujourdhui); setFiche({ resa: null, passage: true }); }}><Marcheur /></button>
      {/* Au téléphone, il flotte en bas à droite, sous le pouce */}
      {bureau && <button type="button" title="Nouvelle réservation" aria-label="Nouvelle réservation" style={{ ...PICTO, background: ACCENT, border: `1px solid ${ACCENT}`, color: "#fff" }} onClick={nouvelle}><UserPlus size={22} aria-hidden="true" /></button>}
    </div>
  );
  const RANG: CSSProperties = { display: "flex", alignItems: "center", gap: bureau ? 10 : 6 };
  /** Ce qui sort de l'ordinaire ce jour-là : fermeture, exceptions, jardin, météo. Rien à dire : aucune place prise. */
  const alertes = [
    fermetureDite && <span key="fermeture" style={{ color: ATTENTION, fontWeight: 600 }}>{fermetureDite[0].toUpperCase() + fermetureDite.slice(1)}</span>,
    serviceDit && <span key="service" style={{ color: ATTENTION, fontWeight: 600 }}>{serviceDit}</span>,
    ...exceptionsDuJour.map((e) => <span key={e} style={{ color: ATTENTION, fontWeight: 600 }}>{e}</span>),
    ...(chargement ? [] : jardinUneLigne ? jardinDuJour.slice(0, 1) : jardinDuJour).map(({ s, etat }) => {
      // Fermé par le réglage ou hors saison : l'état ordinaire de tous les jours, dit sans insister. La couleur d'attention reste à la météo.
      const ordinaire = etat.raison === "ferme" || etat.raison === "hors_saison";
      return (
        <span key={`jardin-${s}`} style={{ color: ordinaire ? MUTED : ATTENTION, fontWeight: ordinaire ? 400 : 600, display: "inline-flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <span>{etat.ouvert ? `Jardin, le ${LIBELLE_SERVICE[s].toLowerCase()} : ${etat.motif}` : etat.raison === "ferme" ? "Jardin fermé dans les réglages" : `Jardin fermé${jardinUneLigne ? "" : ` le ${LIBELLE_SERVICE[s].toLowerCase()}`} : ${etat.motif}`}</span>
          {donnees.modifiable && etat.raison === "pluie" && jour >= aujourdhui && <button type="button" style={PETIT_BOUTON} disabled={jardinEnvoi} onClick={() => forcerJardin(s, true)}>Ouvrir quand même</button>}
          {donnees.modifiable && etat.raison === "malgre_pluie" && jour >= aujourdhui && <button type="button" style={PETIT_BOUTON} disabled={jardinEnvoi} onClick={() => forcerJardin(s, false)}>Refermer</button>}
        </span>
      );
    }),
    !chargement && meteoNonLue.length > 0 && <span key="meteo" style={{ color: MUTED }}>Météo non lue{meteoNonLue.length < SERVICES.filter((s) => reglesDu(jour, s, reglages).ouvert).length ? ` pour le ${LIBELLE_SERVICE[meteoNonLue[0]].toLowerCase()}` : ""} : le jardin suit son réglage, la pluie ne le ferme pas.</span>,
  ].filter(Boolean);

  return (
    <div className={deuxVolets ? "resa-page resa-deux" : "resa-page"}>
      {/* Le retard clignote doucement ; sans animation pour qui l'a demandé dans son système.
          Deux volets : la page prend la hauteur de l'écran sous le bandeau du haut et ne défile pas, chaque volet défile seul.
          Sinon c'est la page qui défile ; la barre du jour reste en vue, sauf sur un téléphone couché, trop bas pour cela. */}
      <style>{STYLE}</style>
      <h1 className="resa-lu">Réservations</h1>
      <div className="resa-fond" inert={!deuxVolets && planOuvert}>
        <div className="resa-barre">
          {deuxVolets
            ? <div style={{ ...RANG, flexWrap: "wrap" }}>{choixJour}{versAujourdhui}{choixService}{couvertsPlaces}{pictos}</div>
            : (
              <>
                <div style={{ ...RANG, flexWrap: "wrap" }}>{choixJour}{bureau && versAujourdhui}{pictos}</div>
                <div style={{ ...RANG, marginTop: 6, flexWrap: "wrap" }}>
                  {choixService}{bureau ? couvertsPlaces : versAujourdhui || couvertsPlaces}
                  <button ref={boutonPlan} type="button" aria-haspopup="dialog" aria-label="Plan de salle" onClick={() => { refermerBulle(); setPlanOuvert(true); }} style={{ ...BTN, minHeight: 44, padding: bureau ? "0 16px" : "0 13px", marginLeft: "auto", display: "inline-flex", alignItems: "center", gap: 6 }}><LayoutGrid size={18} aria-hidden="true" />{bureau && "Plan de salle"}</button>
                </div>
              </>
            )}
        </div>
        {/* Téléphone : un autre jour qu'aujourd'hui, « Aujourd'hui » prend la place des couverts, qui passent dessous */}
        {(alertes.length > 0 || (!bureau && versAujourdhui)) && <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "4px 16px", fontSize: 13, lineHeight: 1.4 }}>{!bureau && versAujourdhui && couvertsPlaces}{alertes}</div>}
        {erreur && <div role="alert" style={message(MAUVAIS)}>{erreur}</div>}

        <div className="resa-volets">
          <VoletListe defile={deuxVolets} haut={cleListe}
            tete={recherche != null
              ? <RechercheListe texte={recherche} changer={setRecherche} fermer={() => setRecherche(null)} />
              : <OngletsListe compteurs={compteursService(lignesService, entier ? null : svc)} onglet={onglet} choisir={choisirOnglet} chercher={bureau ? () => setRecherche("") : undefined} />}>
            {(forme) => (
              <>
                {chargement && <div style={{ textAlign: "center", color: MUTED, padding: 40 }}>Chargement…</div>}
                {!chargement && !trouvees && onglet !== "total" && (
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, padding: "5px 12px", fontSize: 12.5, color: MUTED, borderBottom: "1px solid #ece6db" }}>
                    <span>Seulement « {libelleOnglet(onglet)} »</span><button type="button" style={PETIT_BOUTON} onClick={() => choisirOnglet("total")}>Tout voir</button>
                  </div>
                )}
                {!chargement && !trouvees && onglet === "total" && aPart && <div style={{ padding: "6px 12px", fontSize: 12.5, color: MUTED, borderBottom: "1px solid #ece6db" }}>Hors du total : {aPart}.</div>}
                {trouvees && <div role="status" style={{ padding: "6px 12px", fontSize: 12.5, color: MUTED, borderBottom: "1px solid #ece6db" }}>{trouvees.size === 0 ? "Personne à ce nom ou à ce numéro ce jour-là." : `${trouvees.size} réservation${trouvees.size > 1 ? "s" : ""} trouvée${trouvees.size > 1 ? "s" : ""}`}</div>}
                {!chargement && !trouvees && rien && (lignesService.length > 0
                  ? <EtatVide compact titre={`Aucune réservation « ${libelleOnglet(onglet)} »`} action={<button type="button" style={{ ...BTN, minHeight: 44 }} onClick={() => choisirOnglet("total")}>{entier ? "Voir toute la journée" : "Voir tout le service"}</button>} />
                  : <EtatVide titre={entier ? "Aucune réservation ce jour-là" : `Aucune réservation le ${LIBELLE_SERVICE[svc].toLowerCase()}`} texte={ferme(jour) ? "Le restaurant est fermé ce jour-là." : !entier && !reglesDu(jour, svc, reglages).ouvert ? "Le restaurant est fermé sur ce service." : "Les réservations prises au téléphone, sur place ou en ligne apparaîtront ici."}
                      action={<span style={{ display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "center" }}>
                        <button type="button" style={{ ...PRINCIPAL, minHeight: 44 }} onClick={nouvelle}>Nouvelle réservation</button>
                        {!entier && totaux[autreService].reservations > 0 && <button type="button" style={{ ...BTN, minHeight: 44 }} onClick={() => choisirService(autreService)}>Voir le {LIBELLE_SERVICE[autreService].toLowerCase()} ({totaux[autreService].reservations})</button>}
                      </span>} />)}
                {!chargement && groupes.map((g) => (
                  <React.Fragment key={g.service}>
                    {(trouvees || entier) && <h2 style={{ ...INTERTITRE, margin: 0, padding: "10px 12px 6px", fontFamily: "inherit" }}>{LIBELLE_SERVICE[g.service]}</h2>}
                    {g.creneaux.map((c) => (
                      <section key={c.heure} aria-label={`${LIBELLE_SERVICE[g.service]}, ${c.heure}`}>
                        <EnteteCreneau g={c} forme={forme} />
                        <ul style={{ margin: 0, padding: 0 }}>{c.lignes.map((r) => ligne(r, forme))}</ul>
                      </section>
                    ))}
                  </React.Fragment>
                ))}
                {/* Au bas de la liste, à toutes les tailles : la barre du haut est pleine sur iPad et sur téléphone */}
                {!chargement && !trouvees && (lignesService.length > 0 || (!bureau && (donnees.modifiable || appels.reponse?.configure))) && (
                  <div style={{ padding: 12, display: "flex", flexWrap: "wrap", gap: 8, justifyContent: "center" }}>
                    {lignesService.length > 0 && <button type="button" style={{ ...BTN, minHeight: 44, padding: "0 16px", display: "inline-flex", alignItems: "center", gap: 8 }} onClick={imprimer}><Printer size={18} aria-hidden="true" />{entier ? "Imprimer la journée" : "Imprimer la feuille de service"}</button>}
                    {!bureau && appels.reponse?.configure && <Link href="/reservations/appels" style={{ ...BTN, minHeight: 44, boxSizing: "border-box", padding: "0 16px", display: "inline-flex", alignItems: "center", gap: 8, textDecoration: "none" }}><PhoneIncoming size={18} aria-hidden="true" />{titreAppels}</Link>}
                    {!bureau && donnees.modifiable && <Link href="/reservations/statistiques" style={{ ...BTN, minHeight: 44, boxSizing: "border-box", padding: "0 16px", display: "inline-flex", alignItems: "center", gap: 8, textDecoration: "none" }}><ChartColumn size={18} aria-hidden="true" />Statistiques</Link>}
                  </div>
                )}
              </>
            )}
          </VoletListe>
          {deuxVolets && <section aria-label="Plan de salle" style={{ ...CADRE, minWidth: 0, minHeight: 0 }}>{!chargement && (entier ? <div style={{ display: "flex", flexDirection: "column", height: "100%", minHeight: 0 }}><div style={{ flex: "none", display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10, padding: "8px 10px 0", fontSize: 13, color: MUTED }}><span>Plan du</span>{choixPlan}</div><div style={{ flex: 1, minHeight: 0 }}>{planVu}</div></div> : planVu)}</section>}
        </div>
      </div>
      {!deuxVolets && planOuvert && (
        <PlanPleinEcran fermer={fermerPlan} tete={<><b style={{ fontSize: 14, minWidth: 0, flex: 1, textAlign: bureau ? "left" : "center" }}>{jourEnBref(jour)}</b>{choixPlan}</>}>
          {erreur && <div role="alert" style={{ ...message(MAUVAIS), margin: 10 }}>{erreur}</div>}
          <div style={{ flex: 1, minHeight: 0 }}>{chargement ? <div style={{ textAlign: "center", color: MUTED, padding: 40 }}>Chargement…</div> : planVu}</div>
        </PlanPleinEcran>
      )}

      {(() => {
        const r = page ? liste.find((x) => x.id === page.id) : undefined;
        if (!page || !r) return null;
        const lignes = lignesMenu(r, page.retour), faites = ["modifier", "table", "message", "client", "historique", "appeler"];
        const service = duJourDe(r.jour);
        return <PageReservation key={r.id} r={r} onglet={page.onglet} retard={enRetard(r, aujourdhui, heureActuelle, reglages)} instant={instant} duJour={service} reglages={reglages} niveaux={reglages.habitues} catalogueResa={donnees.catalogueResa} enrichie={donnees.enrichie} manager={donnees.modifiable}
          venues={r.client_id ? venuesHorsVisite(donnees.venues[r.client_id], VENUS.includes(r.statut)) : null} frequence={r.client_id ? donnees.frequences[r.client_id] ?? null : null} absence={absencePour(r)} note={noteEchange(r, instant)} lire={lireFiche}
          etats={lignes.filter((l) => l.tuile)} actions={lignes.filter((l) => !l.tuile && !faites.includes(l.cle))} ecrire={lignes.find((l) => l.cle === "message") ?? null}
          modifier={verrou(r) ? undefined : () => setFiche({ resa: r })} choisirTable={deplacable(r) && r.jour === jour ? () => choisirTable(r) : undefined} voirClient={() => voirClient(r)}
          tables={new Set(donnees.plan.salles.flatMap((s) => s.tables.map((t) => cleNom(t.nom))))} version={versionFiche}
          voirService={() => { setPage(null); setRecherche(null); setPlanOuvert(false); setJour(r.jour); choisirPlan(r.service); choisirOnglet("total"); }} reprendre={(x) => reprendre(r, x)} appliquer={appliquer} fermer={fermerPage} />;
      })()}
      {fiche && (
        <FicheReservation key={fiche.resa?.id ?? (fiche.modele ? `copie-${fiche.modele.id ?? fiche.modele.telephone}` : fiche.passage ? "passage" : `nouvelle-${fiche.table?.nom ?? ""}`)} resa={resaFiche} modele={fiche.modele} plan={donnees.plan} tableDepart={fiche.table} jour={fiche.passage ? aujourdhui : jour} semaine={semaine} service={fiche.service} passage={!!fiche.passage} duJour={donnees.liste} capacites={donnees.capacites} reglages={reglages} equipe={donnees.equipe} charge={!chargement}
          fermer={() => setFiche(null)} enrichie={donnees.enrichie} catalogueResa={donnees.catalogueResa} manager={donnees.modifiable} heureActuelle={heureActuelle} relire={charger} lienSuivi={donnees.lienSuivi}
          echanger={(quoi) => { const r = fiche.resa; if (!r) return; if (quoi === "retirer") void retirerProposition(r); else setEchange({ id: r.id, quoi }); }} enregistree={(r, retiree, courriel, accords, place) => { fichesLues.current.clear(); setVersionFiche((n) => n + 1); setFiche(null);
            // Une copie ou une autre réservation vient d'être prise : la page de l'ancienne ne reste pas devant
            if (page && r?.id !== page.id) setPage(null);
            direCourriel(courriel, r); if (accords || place) dire([place?.texte ?? "Réservation enregistrée.", courriel === "non_envoye" ? "E-mail de confirmation non envoyé." : courriel === "envoye" ? `E-mail de confirmation envoyé à ${r?.email ?? "l'adresse du client"}.` : null, accords].filter(Boolean).join(" "), accords || place?.alerte || courriel === "non_envoye" ? ATTENTION : BON); appliquer(r, retiree);
            // La réservation enregistrée reste sous les yeux : son jour, son service, et tout le service si l'onglet la cachait
            if (r) { if (r.jour !== jour) setJour(r.jour); if (r.jour !== jour || r.service !== svc) choisirPlan(r.service); if ((entier || (r.jour === jour && r.service === svc)) && !dansOnglet(r.statut, onglet)) choisirOnglet("total");
              // Une recherche en cours la cacherait : elle se ferme, sauf si elle trouve justement cette réservation
              if (recherche != null && chercherResas([avecPrenomFiche(r, fiches)], recherche).length === 0) setRecherche(null); } }} />
      )}
    {!bureau && !planOuvert && (
      <div data-print-hide inert={!!(page || fiche)} style={{ position: "fixed", left: 14, right: 14, bottom: BAS_FLOTTANT, zIndex: 60, display: "flex", justifyContent: "space-between", pointerEvents: "none" }}>
        {recherche == null
          ? <button type="button" className="bouton-rond" aria-label="Chercher un nom ou un numéro" style={{ ...FLOTTANT, width: 50, height: 50, background: "#fff", color: SOMBRE, border: `1px solid ${BORD}` }} onClick={() => { flushSync(() => setRecherche("")); window.scrollTo({ top: 0 }); document.querySelector<HTMLInputElement>('.resa-page [role="search"] input')?.focus({ preventScroll: true }); }}><Search size={22} aria-hidden="true" /></button>
          : <span />}
        <button type="button" className="bouton-rond" aria-label="Nouvelle réservation" style={{ ...FLOTTANT, width: 58, height: 58, background: ACCENT, color: "#fff", border: "none" }} onClick={nouvelle}><UserPlus size={26} aria-hidden="true" /></button>
      </div>
    )}
    {avisCourriel && (
      // En bas de l'écran, par-dessus la liste : visible même quand le geste est fait loin sous l'en-tête, sur téléphone
      <div style={{ position: "fixed", left: 12, right: 12, bottom: `calc(${fiche ? 92 : page ? 84 : !bureau && !planOuvert ? 84 : 16}px + env(safe-area-inset-bottom, 0px))`, zIndex: fiche || page ? 1100 : 900, display: "flex", justifyContent: "center", pointerEvents: "none" }}>
        <div role="status" style={{ ...message(avisCourriel.couleur), width: "100%", maxWidth: 560, boxSizing: "border-box", display: "flex", alignItems: "center", gap: 10, pointerEvents: "auto" }}>
          <span style={{ flex: 1, minWidth: 0, fontWeight: 600 }}>{avisCourriel.texte}</span>
          {annulerAvis && <button type="button" style={{ ...BTN, minHeight: 44, padding: "4px 16px" }} onClick={() => { setAvisCourriel(null); annulerAvis(); }}>Annuler</button>}
          <button type="button" style={{ ...BTN, padding: "4px 10px", fontSize: 12.5 }} onClick={() => setAvisCourriel(null)}>Fermer</button>
        </div>
      </div>
    )}
    {(() => {
      // La réservation du menu, relue dans la liste du jour : si elle n'y est plus (autre jour, supprimée ailleurs), le menu ne s'affiche pas
      const r = menu ? duJour.find((x) => x.id === menu.id) : undefined;
      return menu && r && <MenuFlottant nom={`Réservation de ${nomComplet(r)}`} tiroir tete={
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: 16, fontWeight: 700, lineHeight: 1.25, color: SOMBRE, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{nomComplet(r)}</div>
            <div style={{ fontSize: 13, color: MUTED, lineHeight: 1.35, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{[r.heure, couvertsTexte(r.couverts), ouEnBref(r.zone, r.table_label)].filter(Boolean).join(" · ")}</div>
          </div>
          <span style={{ ...pastille(COULEUR_STATUT[r.statut]), color: foncee(COULEUR_STATUT[r.statut]), fontSize: 12.5, padding: "4px 10px" }}>{statutCourt(r.statut)}</span>
        </div>} lignes={menu.court ? lignesMenu(r, dernierRetour.current).filter((l) => !l.tuile && !["option", "dupliquer", "message"].includes(l.cle)) : lignesMenu(r, dernierRetour.current)} ancre={menu.ancre} fermer={fermerMenu} />;
    })()}
    {(() => {
      const r = bulle ? duJour.find((x) => x.id === bulle.id) : undefined;
      if (!bulle || !r) return null;
      const venues = r.client_id ? venuesHorsVisite(donnees.venues[r.client_id], VENUS.includes(r.statut)) : null;
      const partir = (action: () => void) => { dernierRetour.current = bulle.retour; setSurvol(null); refermerBulle(); bulle.retour?.focus({ preventScroll: true }); action(); };
      return <BulleReservation key={r.id} bulle={bulle} r={r} ou={place(r)} retard={enRetard(r, aujourdhui, heureActuelle, reglages)} instant={instant} vip={r.client_id ? donnees.vip[r.client_id] ?? [] : []} venues={venues} absence={absencePour(r)} frequence={r.client_id ? donnees.frequences[r.client_id] ?? null : null} niveaux={reglages.habitues} catalogueResa={donnees.catalogueResa} note={noteEchange(r, instant)}
        lire={lireFiche} retenir={retenirBulle} quitter={quitterBulle} fermer={fermerBulle} lignes={lignesMenu(r, bulle.retour)} partir={partir} />;
    })()}
    {deplacement.fenetres}
    {feuille && !chargement && feuillesDe(vue, duJour).map((s, i, l) => <FeuilleService key={`${l.join("-")}|${s}`} suite={i > 0} feuille={feuilleService({ duJour, service: s, instant, vip: donnees.vip })} etabNom={etab.nom ?? ""} jour={jour} service={s} edite={instant} lu={donnees.lu} />)}
    {clientVu && <FicheClientCahier key={clientVu.id ?? clientVu.tel} id={clientVu.id} nom={clientVu.nom} telephone={clientVu.tel} fermer={fermerClient}
      nouvelleReservation={(c) => { setClientVu(null); setFiche({ resa: null, modele: modeleClient(c) }); }} />}
    {(() => {
      // La réservation est relue dans le cahier : si elle n'y est plus (supprimée ailleurs, autre semaine), la fenêtre ne s'affiche pas
      const r = echange ? liste.find((x) => x.id === echange.id) : undefined;
      if (!echange || !r) return null;
      const fermer = () => { setEchange(null); rendreFocus(); };
      return echange.quoi === "message"
        ? <FenetreMessage key={`message-${r.id}`} resa={r} etabNom={etab.nom ?? ""} reglages={reglages} lienSuivi={donnees.lienSuivi} fermer={fermer} relue={appliquer}
            envoye={(x) => { setEchange(null); appliquer(x); dire(`Message envoyé à ${x.email ?? "l'adresse du client"}`); }} />
        : <FenetreHoraire key={`horaire-${r.id}`} resa={r} reglages={reglages} maintenant={instant} fermer={fermer} relue={appliquer}
            proposee={(x) => { setEchange(null); appliquer(x); dire(`Nouvel horaire proposé à ${x.email ?? "l'adresse du client"} : la réservation ne change que s'il accepte`); }} />;
    })()}
    {atelier && (
      <AtelierPlan plan={donnees.plan} version={donnees.planVersion} fermer={() => setAtelier(false)}
        enregistre={(p, v) => { setAtelier(false); setDonnees((d) => ({ ...d, plan: p, planDispose: true, planVersion: v })); charger(); }} />
    )}
    </div>
  );
}

function place(r: Reservation): string {
  return [ouEnBref(r.zone, r.table_label), r.jardin_souhaite && r.zone !== "jardin" ? "jardin si beau" : null].filter(Boolean).join(" · ");
}

/** Le plan de salle par-dessus toute l'appli (iPad debout, téléphone) : « Liste » ou Échap y ramène, là où elle en était */
function PlanPleinEcran({ fermer, tete, children }: { fermer: () => void; tete: React.ReactNode; children: React.ReactNode }) {
  const cadre = useRef<HTMLDivElement>(null), fermeture = useRef(fermer);
  useEffect(() => { fermeture.current = fermer; }, [fermer]);
  useEffect(() => {
    cadre.current?.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
    // La page dessous ne bouge pas, et retrouve sa place en revenant. Une fenêtre ouverte par-dessus prend Échap avant (elle l'arrête).
    const avant = document.body.style.overflow, touche = (e: globalThis.KeyboardEvent) => { if (e.key === "Escape" && !e.defaultPrevented) fermeture.current(); };
    document.body.style.overflow = "hidden";
    document.addEventListener("keydown", touche);
    return () => { document.body.style.overflow = avant; document.removeEventListener("keydown", touche); };
  }, []);
  const tourner = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "Tab") return;
    const liste = Array.from(cadre.current?.querySelectorAll<HTMLElement>("button, select") ?? []), dernier = liste[liste.length - 1];
    if (e.shiftKey && document.activeElement === liste[0]) { e.preventDefault(); dernier?.focus(); }
    else if (!e.shiftKey && document.activeElement === dernier) { e.preventDefault(); liste[0]?.focus(); }
  };
  return (
    <div ref={cadre} role="dialog" aria-modal="true" aria-label="Plan de salle" onKeyDown={tourner} style={{ position: "fixed", inset: 0, zIndex: 700, background: "#fff", display: "flex", flexDirection: "column", paddingTop: "env(safe-area-inset-top, 0px)" }}>
      <div style={{ flex: "none", display: "flex", alignItems: "center", gap: 8, padding: "8px 10px", background: "#f2ede4", borderBottom: `1px solid ${BORD}` }}>
        <button type="button" onClick={fermer} aria-label="Revenir à la liste" style={{ ...BTN, minHeight: 44, padding: "0 14px 0 8px", display: "inline-flex", alignItems: "center", gap: 4 }}><ChevronLeft size={20} aria-hidden="true" />Liste</button>
        {tete}
      </div>
      {children}
    </div>
  );
}

const STYLE = `
.resa-page{padding:12px 14px 80px}
.resa-fond{display:grid;gap:10px;grid-template-columns:minmax(0,1fr);align-content:start}
.resa-barre{margin:-12px -14px 0;padding:8px 14px;background:#f2ede4;z-index:44}
@media (max-width:767px){.resa-page{padding:8px 10px 96px}.resa-barre{margin:-8px -10px 0;padding:8px 10px}}
@media (min-height:560px){.resa-barre{position:sticky;top:calc(var(--topbar-desktop-height,0px));}}
@media (max-width:767px) and (min-height:560px){.resa-barre{top:calc(52px + var(--mobile-header-extra,0px) + env(safe-area-inset-top,0px))}}
.resa-deux{padding:0;height:calc(100dvh - var(--topbar-desktop-height,56px));min-height:440px;box-sizing:border-box}
.resa-deux .resa-fond{height:100%;box-sizing:border-box;padding:8px 14px 12px;display:flex;flex-direction:column}
.resa-deux .resa-barre{position:relative;top:auto;margin:0;padding:0;flex:none}
.resa-deux .resa-volets{flex:1;min-height:0;display:grid;gap:12px;grid-template-columns:minmax(360px,min(40%,760px)) minmax(0,1fr);grid-template-rows:minmax(0,1fr)}
.resa-lu{position:absolute;width:1px;height:1px;margin:-1px;padding:0;overflow:hidden;clip-path:inset(50%);white-space:nowrap;border:0}
.resa-liste li:last-child{border-bottom:0}
@keyframes resa-retard{50%{opacity:.3}}.resa-retard{animation:resa-retard 1.2s ease-in-out infinite}
.resa-etat:focus-visible,.resa-etat:active,.resa-etat[aria-expanded=true]{outline:2px solid #1a1a1a;outline-offset:2px}.resa-etat::before{content:"";position:absolute;inset:-6px -6px}
.resa-nom{border:0;background:none;padding:0;margin:0;font:inherit;color:inherit;text-align:left;cursor:pointer;overflow-wrap:anywhere;min-width:0}.resa-nom:focus-visible{outline:2px solid #1a1a1a;outline-offset:2px}
[data-resa][style*="--ecart"]>*:not(.resa-tiroir){transform:translateX(var(--ecart));transition:transform var(--ecart-temps) ease-out}
.resa-table,.resa-raccourci{border-radius:0!important}.resa-table::before{content:"";position:absolute;inset:-8px}.resa-table:focus-visible{outline:2px solid #1a1a1a;outline-offset:-2px}.resa-table:active{background:#f5e9e2!important}
@media (prefers-reduced-motion:reduce){.resa-retard{animation:none}[data-resa]>*{transition:none!important}}
`;
