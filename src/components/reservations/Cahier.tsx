"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ACCENT, ATTENTION, BON, BORD_LIGNE, BTN, CADRE, CHAMP, FAIBLE, INFO, INTERTITRE, MAUVAIS, MUTED, OSWALD, OCRE_FONCE, SOMBRE, TD, TH, filtre, h1, ligneSurlignee, pastille } from "@/components/ui/charte";
import { Bolt, BookOpen, UserPlus } from "lucide-react";
import { Tuile } from "@/components/ui/Tuile";
import { EtatVide } from "@/components/ui/EtatVide";
import { MenuFlottant, ancreDe, type LigneMenu } from "@/components/ui/MenuFlottant";
import type { AncreMenu } from "@/lib/menuFlottant";
import { CelluleProduit, TableauMobile } from "@/components/ui/TableauMobile";
import { PlanSalle } from "@/components/reservations/PlanSalle";
import { AtelierPlan } from "@/components/reservations/AtelierPlan";
import { useReglageDemande, useReglageNomme } from "@/hooks/useReglageDemande";
import { estAncreReglages, lienReglagesCahier } from "@/lib/reservationsReglages";
import { PLAN_BELLO_MIO, lirePlan, type PlanSalle as Plan, type TableSituee } from "@/lib/reservationsPlan";
import { useBureau, useLarge } from "@/hooks/useBureau";
import { useEtablissement } from "@/lib/EtablissementContext";
import { fetchApi } from "@/lib/fetchApi";
import { getParisDate } from "@/lib/dateHelpers";
import { doitConfirmer } from "@/lib/reservationsPublic";
import { messagePossible, propositionEnAttente, propositionPossible } from "@/lib/reservationsEchanges";
import { COULEUR_STATUT, LIBELLE_SERVICE, PRINCIPAL, SERVICES, lireClient, lireErreur, maintenant, message, plein, type ClientConnu, type ClientLu } from "@/components/reservations/commun";
import { BulleReservation, useBulle } from "@/components/reservations/BulleReservation";
import { PiluleEtiquette, PiluleNiveau } from "@/components/reservations/PiluleEtiquette";
import { Compteurs, EtiquettesResa, PastilleOption, PastilleOrigine, fondCouleur, type InstantParis } from "@/components/reservations/Reperes";
import { venuesHorsVisite } from "@/lib/reservationsNiveaux";
import { compteursService, etatOption, nouveauxClients } from "@/lib/reservationsPrise";
import { COULEUR_TEINTE, type CatalogueEtiquettes, type EtiquetteTeintee } from "@/lib/reservationsEtiquettes";
import { FicheReservation, modeleClient, type Courriel, type Ecrite, type Modele } from "@/components/reservations/FicheReservation";
import { FicheClientCahier } from "@/components/reservations/FicheClientCahier";
import { FenetreHoraire, FenetreMessage, noteEchange } from "@/components/reservations/FenetresEchanges";
import {
  LIBELLE_STATUT, LIBELLE_ZONE, VENUS, afficherTelephone, annuleeParClient, avecPrenomFiche, compte, decalerJour, fermetureDu,
  jardinDu, meteoManquante, sansPrevisionsPassees, texteZone, jourFerme, ETAPE_SUIVANTE, etatsProposes, estPassage, sousOption, nomComplet, ouEnBref, enRetard, occupation, reglagesDefaut, reglesCreneau, reglesDu, semaineDe, serviceDe, totalService, trier,
  type Capacites, type ReglagesResa, type Reservation, type ServiceResa, type StatutResa,
} from "@/lib/reservations";

/**
 * Cahier de réservations (23/12/2026), Bello Mio. Une journée à l'écran, midi puis soir : qui vient, à
 * quelle heure, combien, où. Les réservations se prennent ici au téléphone ou sur place ; un numéro déjà
 * connu ramène le nom du client, ses venues et sa note. L'écran se rafraîchit seul toutes les 30 secondes
 * pour que l'iPad de l'accueil et le bureau voient la même chose.
 */
type Donnees = { cle: string; liste: Reservation[]; /** Venues par client, pour son niveau d'habitué */ venues: Record<string, number>; /** Ses venues d'avant la semaine, pour reconnaître un nouveau client ; null : pas lues */ avant: Record<string, number> | null; vip: Record<string, EtiquetteTeintee[]>; /** Nom et prénom des fiches, pour une réservation sans prénom */ fiches: Record<string, { nom: string | null; prenom: string; civilite?: string | null }>; /** La base porte étiquettes, couleur et option */ enrichie: boolean; /** Les étiquettes « pour les réservations » que cette personne voit ; null : pas lues */ catalogueResa: CatalogueEtiquettes | null; lienSuivi: boolean; capacites: Capacites; reglages: ReglagesResa | null; equipe: string[]; plan: Plan; planDispose: boolean; planVersion: string | null; planIllisible: boolean; modifiable: boolean };

/** Une fiche client relue par le pop-up sert encore ce temps-là : la souris qui revient sur la ligne ne la redemande pas */
const FICHE_FRAICHE_MS = 60000;
const SANS_PLACES: Capacites = { salle: null, pergolas: null, jardin: null };

const jourLong = (jour: string) => new Date(`${jour}T12:00:00`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const couvertsTexte = (n: number) => `${n} couvert${n > 1 ? "s" : ""}`;

/** Un bouton de l'en-tête réduit à son picto : 44 px de côté, pour le doigt */
const PICTO: CSSProperties = { ...BTN, boxSizing: "border-box", width: 44, height: 44, padding: 0, borderRadius: 12, display: "inline-flex", alignItems: "center", justifyContent: "center", flex: "none", textDecoration: "none" };
/** Un bonhomme qui marche : lucide-react n'en a pas, celui-ci reprend son trait */
const Marcheur = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <circle cx="13.5" cy="4" r="2" /><path d="M12.5 9 11 14.5l3.5 3L16 22" /><path d="M10.5 16.5 9.5 19 7 22" /><path d="m6.5 13 1.7-3 4.3-1.5 2.2 2.8 3.3 1.2" />
  </svg>
);

export function Cahier() {
  const bureau = useBureau();
  // Le tableau à six colonnes écrase le nom du client sur une tablette debout : elle garde la liste du téléphone
  const enTableau = useLarge();
  const { current: etab, isGroupView } = useEtablissement();
  const etabId = etab?.id ?? "";
  const piccola = !!etab?.slug?.includes("piccola");
  const aujourdhui = getParisDate();
  const [jour, setJour] = useState(aujourdhui);
  const [service, setService] = useState<ServiceResa | null>(null);
  const [donnees, setDonnees] = useState<Donnees>({ cle: "", liste: [], venues: {}, avant: null, vip: {}, fiches: {}, enrichie: false, catalogueResa: null, lienSuivi: true, capacites: SANS_PLACES, reglages: null, equipe: [], plan: PLAN_BELLO_MIO, planDispose: false, planVersion: null, planIllisible: true, modifiable: false });
  const [erreur, setErreur] = useState<string | null>(null);
  const [jardinEnvoi, setJardinEnvoi] = useState(false);
  // Ce qu'il est advenu de l'e-mail de confirmation, dit en bas de l'écran après l'enregistrement : « envoyé » s'efface
  // seul après dix secondes, « non envoyé » reste jusqu'à ce qu'on le ferme (c'est celui qu'il ne faut pas manquer)
  const [avisCourriel, setAvisCourriel] = useState<{ texte: string; couleur: string; reste: boolean } | null>(null);
  useEffect(() => {
    if (!avisCourriel || avisCourriel.reste) return;
    const t = setTimeout(() => setAvisCourriel(null), 10000);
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
  const [menu, setMenu] = useState<{ id: string; ancre: AncreMenu; retour: HTMLElement } | null>(null);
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
  const ouvrirMenu = useCallback((r: Reservation, el: HTMLElement) => {
    refermerBulle();
    const retour = el.closest("tr")?.querySelector<HTMLElement>(".resa-etat") ?? el;
    dernierRetour.current = retour;
    setMenu({ id: r.id, ancre: ancreDe(el), retour });
  }, [refermerBulle]);
  const retourMenu = menu?.retour;
  const fermerMenu = useCallback((rendreFocus: boolean) => { if (rendreFocus) retourMenu?.focus(); setMenu(null); }, [retourMenu]);
  // La fiche du client d'une réservation, ouverte depuis le menu ou le pop-up : elle se lit et se modifie dans sa fenêtre (FicheClientCahier)
  const [clientVu, setClientVu] = useState<{ id?: string; tel: string; nom: string } | null>(null);
  const fermerClient = useCallback(() => { fichesLues.current.clear(); setClientVu(null); dernierRetour.current?.focus(); }, []);
  const voirClient = (r: Reservation) => { if (r.client_id || r.telephone) setClientVu({ id: r.client_id ?? undefined, tel: r.telephone ?? "", nom: nomComplet(r) }); };
  // Les deux fenêtres d'échange avec le client d'une réservation : le message libre et le nouvel horaire proposé
  const [echange, setEchange] = useState<{ id: string; quoi: "message" | "horaire" } | null>(null);
  // Le plan montre un service à la fois : celui de l'heure qu'il est, tant qu'on n'en choisit pas un autre
  // Ce choix ne vaut que pour le jour et le moment où il a été fait : le lendemain, ou le soir venu, le plan suit de nouveau l'heure
  const [servicePlan, setServicePlan] = useState<{ s: ServiceResa; jour: string; auto: ServiceResa } | null>(null);
  const [atelier, setAtelier] = useState(false);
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

  // Relecture : à l'ouverture, au changement de semaine, toutes les 30 secondes et au retour sur l'onglet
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
      const j = (await res.json()) as { reservations: Reservation[]; venues?: Record<string, number>; avant?: Record<string, number> | null; vip?: Record<string, EtiquetteTeintee[]>; fiches?: Donnees["fiches"]; enrichie?: boolean; catalogueReservations?: CatalogueEtiquettes | null; capacites: Capacites; reglages?: ReglagesResa; equipe?: string[]; plan?: unknown; planDispose?: boolean; planVersion?: string | null; planIllisible?: boolean; modifiable?: boolean; lienSuivi?: boolean };
      if (annule) return;
      setErreur(null);
      // Un plan illisible ne casse pas le cahier : les tables de départ s'affichent, sans pouvoir être réenregistrées
      const lu = j.plan ? lirePlan(j.plan) : null, planLu = lu && lu.salles.length > 0 ? lu : null;
      setDonnees({ cle: `${etabId}|${lundi}`, liste: j.reservations ?? [], venues: j.venues ?? {}, avant: j.avant ?? null, vip: j.vip ?? {}, fiches: j.fiches ?? {}, enrichie: j.enrichie === true, catalogueResa: j.catalogueReservations ?? null, lienSuivi: j.lienSuivi !== false, capacites: { ...SANS_PLACES, ...j.capacites }, reglages: j.reglages ?? null, equipe: Array.isArray(j.equipe) ? j.equipe : [], plan: planLu ?? PLAN_BELLO_MIO, planDispose: !!planLu && !!j.planDispose, planVersion: j.planVersion ?? null, planIllisible: !!j.planIllisible || (j.plan != null && !planLu), modifiable: !!j.modifiable });
    })();
    return () => { annule = true; };
  }, [etabId, lundi, piccola, tic]);
  useEffect(() => {
    const relire = () => { if (document.visibilityState === "visible") setTic((t) => t + 1); };
    const minuteur = setInterval(relire, 30000);
    document.addEventListener("visibilitychange", relire);
    return () => { clearInterval(minuteur); document.removeEventListener("visibilitychange", relire); };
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
  const totaux = useMemo(() => ({ midi: totalService(duJour, "midi"), soir: totalService(duJour, "soir") }), [duJour]);
  const parJour = useMemo(() => {
    const m = new Map<string, number>();
    if (!chargement) for (const r of donnees.liste) if (compte(r)) m.set(r.jour, (m.get(r.jour) ?? 0) + r.couverts);
    return m;
  }, [donnees, chargement]);

  /** Après un enregistrement : la ligne est remplacée tout de suite, puis le cahier est relu */
  const appliquer = useCallback((r: Reservation | null, retiree?: string) => {
    // Une arrivée ou un no-show change le compte de ses venues ou de ses absences : la fiche se relit au prochain pop-up
    fichesLues.current.clear();
    setDonnees((d) => ({ ...d, liste: [...d.liste.filter((x) => x.id !== (r?.id ?? retiree)), ...(r ? [r] : [])] }));
    // La fiche restée ouverte sur cette réservation suit pour ce qu'elle montre (son journal, le nouvel horaire proposé)
    // sans perdre ce qui y est saisi ; ce qu'elle enregistre se compare toujours à la réservation lue à son ouverture
    if (r) setFiche((f) => (f?.resa?.id === r.id ? { ...f, resa: r } : f));
    charger();
  }, [charger]);
  /** L'heure et le jour qu'il est à Paris, pour ce qui dépend du moment (un nouvel horaire proposé s'éteint quand l'heure passe) */
  const instant = useMemo(() => ({ jour: aujourdhui, heure: heureActuelle }), [aujourdhui, heureActuelle]);
  const dire = useCallback((texte: string, couleur: string = BON) => setAvisCourriel({ texte, couleur, reste: couleur !== BON }), []);
  // `/reservations?client=<identifiant>` : le fichier clients demande une réservation pour ce client. La fiche est relue
  // par son identifiant, la prise de réservation s'ouvre préremplie, et l'adresse redevient celle du cahier.
  const clientDemande = useSearchParams().get("client");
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
      if (!res || !res.ok) { setErreur(j?.error ?? "Connexion perdue : l'option n'est pas levée."); if (!j?.reservation) charger(); return; }
      setErreur(null); setDernier(null);
      if (j?.courriel === "envoye" || j?.courriel === "non_envoye") direCourriel(j.courriel, j.reservation);
      else dire(`Option levée : la réservation de ${nomComplet(r)} est confirmée${r.email ? ", aucun e-mail n'est parti" : ""}.`);
    } finally { enCours.current.delete(r.id); }
  }, [appliquer, charger, dire, direCourriel, emailsActifs]);
  const changerStatut = useCallback(async (r: Reservation, statut: StatutResa, reprise = false) => {
    // Confirmer une demande sous option, c'est lever l'option
    if (!reprise && statut === "confirmee" && r.statut === "en_attente" && sousOption(r)) { void leverOption(r); return; }
    if (enCours.current.has(r.id)) return;
    // Ce geste écrirait au client (même règle que le serveur) : on le demande avant, un e-mail parti ne se reprend pas
    const ecrit = doitConfirmer({ emailsActifs, email: r.email, origine: r.origine, statutAvant: r.statut, statutApres: statut, jour: r.jour, heure: r.heure, option: r.option_jusqu_au, maintenant: { jour: getParisDate(), heure: maintenant() } });
    if (ecrit && !window.confirm(`Confirmer la réservation de ${nomComplet(r)} et envoyer l'e-mail de confirmation à ${r.email} ?`)) return;
    enCours.current.add(r.id);
    try {
      const res = await fetchApi("/api/reservations", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: r.id, statut, statut_avant: r.statut }) }).catch(() => null);
      // L'état a changé entre-temps (le client vient d'annuler depuis son lien, le rappel vient de partir) : rien
      // n'est écrasé, la ligne prend l'état que le serveur rend et l'équipe le voit
      if (res?.status === 409) {
        const j = (await res.json().catch(() => null)) as { error?: string; reservation?: Reservation } | null;
        setErreur(j?.error ?? "Cette réservation vient de changer.");
        if (j?.reservation) appliquer(j.reservation); else charger();
        return;
      }
      if (!res || !res.ok) { setErreur(res ? await lireErreur(res) : "Connexion perdue : le changement n'est pas enregistré."); return; }
      const j = (await res.json()) as Ecrite;
      // Pas de reprise en un appui quand le geste a écrit au client : revenir en attente puis reconfirmer lui écrirait deux fois
      setDernier(reprise || j.courriel === "envoye" ? null : { id: r.id, avant: r.statut });
      direCourriel(j.courriel, j.reservation);
      appliquer(j.reservation);
    } finally { enCours.current.delete(r.id); }
  }, [appliquer, charger, direCourriel, emailsActifs, leverOption]);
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
      { cle: "message", libelle: "Envoyer un message", separe: true, ...(ecrire.possible ? { action: () => setEchange({ id: r.id, quoi: "message" }) } : { inactif: ecrire.raison }) },
      enAttente
        ? { cle: "retirer-horaire", libelle: "Retirer le nouvel horaire proposé", detail: enAttente.heure, action: () => void retirerProposition(r) }
        : { cle: "horaire", libelle: "Proposer un nouvel horaire", ...(proposer.possible ? { action: () => setEchange({ id: r.id, quoi: "horaire" }) } : { inactif: proposer.raison }) },
    ];
  };
  const lignesMenu = (r: Reservation): LigneMenu[] => {
    const etats: LigneMenu[] = etatsProposes(r, aujourdhui).map((e) => ({ cle: e.vers, libelle: e.libelle, couleur: COULEUR_STATUT[e.vers], action: () => void changerStatut(r, e.vers) }));
    const tel = r.telephone;
    return [
      ...(sousOption(r) && r.statut !== "en_attente" ? [{ cle: "option", libelle: "Lever l'option (confirmer)", couleur: BON, action: () => void leverOption(r) }] : []),
      ...etats,
      { cle: "modifier", libelle: "Modifier la réservation", separe: true, action: () => setFiche({ resa: r }) },
      ...(estPassage(r.origine, r.statut) ? [] : [{ cle: "dupliquer", libelle: "Dupliquer la réservation", action: () => setFiche({ resa: null, modele: r }) }]),
      // Écrire au client : grisé, avec la raison, quand la réservation n'a pas d'adresse ou que les e-mails sont éteints
      ...(estPassage(r.origine, r.statut) ? [] : lignesEchange(r)),
      ...(tel ? [
        { cle: "client", libelle: "Voir la fiche client", separe: true, action: () => voirClient(r) },
        { cle: "appeler", libelle: "Appeler le client", detail: afficherTelephone(tel), href: `tel:${tel}` },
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
  const exceptionnelle = fermetureDu(jour, reglages);
  const etatJour = exceptionnelle ? ` · fermeture exceptionnelle${exceptionnelle.motif ? ` (${exceptionnelle.motif})` : ""}` : ferme(jour) ? " · jour de fermeture" : "";
  /** Ce qui sort de l'ordinaire pour ce service aujourd'hui : fermé, ou ouvert sur d'autres horaires */
  const noteService = (s: ServiceResa) => {
    const regles = reglesDu(jour, s, reglages), e = regles.exception;
    if (!regles.ouvert) return ` · fermé${e?.motif ? ` (${e.motif})` : ""}`;
    if (!e) return "";
    if (e.debut == null && e.maxParCreneau == null && reglages.ouverture[new Date(`${jour}T12:00:00Z`).getUTCDay()]?.[s]) return e.motif ? ` · ${e.motif}` : "";
    const partout = e.debut == null && e.maxParCreneau == null ? "ouverture exceptionnelle" : [e.debut != null ? `de ${regles.debut} à ${regles.fin}` : null, e.maxParCreneau != null ? `${e.maxParCreneau} couverts par créneau` : null].filter(Boolean).join(", ");
    return ` · ce jour-là : ${partout}${e.motif ? ` (${e.motif})` : ""}`;
  };
  // Les exceptions du jour se lisent dès l'en-tête, même sans aucune réservation
  const exceptionsDuJour = exceptionnelle ? [] : SERVICES.filter((s) => reglesDu(jour, s, reglages).exception).map((s) => `${LIBELLE_SERVICE[s]}${noteService(s).replace(/^ · (ce jour-là : )?/, " ")}`);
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
  const places = (s: ServiceResa) => {
    const t = totaux[s], cap = donnees.capacites;
    const zones = occupation(t, cap);
    // Le chiffre : les couverts à l'abri face aux places à l'abri ; le jardin, qui dépend du temps, est donné à part
    const abri = zones.filter((z) => z.zone !== "jardin"), aLAbri = abri.reduce((n, z) => n + z.pris, 0);
    const placesAbri = abri.every((z) => z.places != null) ? abri.reduce((n, z) => n + (z.places ?? 0), 0) : null;
    // Le jardin de ce service : ses places quand il est ouvert (capacité d'été), rien quand il est fermé (capacité d'hiver)
    const jardin = jardinDu(jour, s, reglages), lignes = zones.map((z) => texteZone(z, jardin));
    const detail = cap.pergolas != null
      ? lignes.filter((l): l is string => l != null)
      : [`${t.reservations} réservation${t.reservations > 1 ? "s" : ""}`, ...lignes.filter((l, i): l is string => l != null && zones[i].zone === "jardin")];
    // Une zone ouverte qui déborde est en rouge ; des couverts placés dans un jardin fermé sont à regarder
    const plein = zones.some((z) => z.places != null && z.pris > z.places && (z.zone !== "jardin" || jardin.ouvert));
    return { valeur: placesAbri != null ? `${aLAbri} / ${placesAbri}` : String(t.couverts), sous: detail.join(" · "), couleur: plein ? MAUVAIS : !jardin.ouvert && t.jardin > 0 ? ATTENTION : SOMBRE };
  };
  const serviceAuto = serviceDe(heureActuelle);
  const svcPlan: ServiceResa = (servicePlan && servicePlan.jour === jour && servicePlan.auto === serviceAuto ? servicePlan.s : null) ?? service ?? (jour === aujourdhui ? serviceAuto : "midi");
  // Celle dont le pop-up est ouvert reste allumée, dans la liste et sur le plan, même quand la souris est dans le pop-up
  const allumee = survol ?? bulle?.id ?? null;
  /** Les gestes d'une ligne : la souris qui survole, puis le clic, le toucher ou Entrée (sans position : le nom du client sert d'ancre) */
  const gestes = (r: Reservation): GestesLigne => ({
    onClick: (e) => fixer(r.id, e.currentTarget, e.detail > 0 ? e.clientX : null),
    onPointerEnter: (e) => { if (e.pointerType === "mouse") { setSurvol(r.id); survoler(r.id, e.currentTarget, { x: e.clientX, y: e.clientY }); } },
    onPointerMove: (e) => { if (e.pointerType === "mouse") bouger(r.id, e.currentTarget, { x: e.clientX, y: e.clientY }); },
    onPointerLeave: (e) => { setSurvol(null); if (e.pointerType === "mouse") quitterBulle(); },
  });
  const affiches = SERVICES.filter((s) => !service || service === s);

  return (
    <div className="resa-page" style={{ margin: "0 auto", padding: marge }}>
    <div style={{ display: "grid", gap: 14, gridTemplateColumns: "minmax(0, 1fr)", alignContent: "start" }}>
      {/* Le retard clignote doucement ; sans animation pour qui l'a demandé dans son système.
          Écran large : la liste à gauche, le plan de salle à droite ; sinon le plan passe sous la liste. */}
      <style>{".resa-page{max-width:900px;display:grid;gap:18px;grid-template-columns:minmax(0,1fr)}@media (min-width:1560px){.resa-page{max-width:1700px;grid-template-columns:minmax(0,1.25fr) minmax(480px,1fr)}.resa-plan{position:sticky;top:72px;align-self:start}}@keyframes resa-retard{50%{opacity:.3}}.resa-retard{animation:resa-retard 1.2s ease-in-out infinite}.resa-etat:focus-visible{outline:2px solid #1a1a1a;outline-offset:-10px}.resa-nom{border:0;background:none;padding:0;margin:0;font:inherit;color:inherit;text-align:left;cursor:pointer;overflow-wrap:anywhere}.resa-nom:focus-visible{outline:2px solid #1a1a1a;outline-offset:2px}@media (prefers-reduced-motion:reduce){.resa-retard{animation:none}}"}</style>
      <div>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <h1 style={{ ...h1(bureau), ...(bureau ? {} : { fontSize: "clamp(14px, calc((100vw - 218px) / 7), 22px)" }), minWidth: 0 }}>Réservations</h1>
          {/* Des pictos à la place des mots (demande de Paul du 24/12/2026) ; le nom de chacun se lit au survol et par un lecteur d'écran */}
          <div style={{ display: "flex", gap: bureau ? 8 : 6, flex: "none" }}>
            {donnees.modifiable && !chargement && <Link href={lienReglagesCahier()} title="Réglages" aria-label="Réglages" style={PICTO}><Bolt size={22} aria-hidden="true" /></Link>}
            {donnees.modifiable && !chargement && <Link href="/reservations/clients" title="Fichier clients" aria-label="Fichier clients" style={PICTO}><BookOpen size={22} aria-hidden="true" /></Link>}
            <button type="button" title="Client de passage" aria-label="Client de passage" style={PICTO} onClick={() => { setJour(aujourdhui); setFiche({ resa: null, passage: true }); }}><Marcheur /></button>
            <button type="button" title="Nouvelle réservation" aria-label="Nouvelle réservation" style={{ ...PICTO, background: ACCENT, border: `1px solid ${ACCENT}`, color: "#fff" }} onClick={() => setFiche({ resa: null, service: service ?? undefined })}><UserPlus size={22} aria-hidden="true" /></button>
          </div>
        </div>
        <div>
          <div style={{ color: MUTED, fontSize: 13, marginTop: 4 }}>{jourLong(jour)}{etatJour}</div>
          {exceptionsDuJour.map((e) => <div key={e} style={{ color: ATTENTION, fontSize: 13, fontWeight: 600, marginTop: 2 }}>{e}</div>)}
          {!chargement && (jardinUneLigne ? jardinDuJour.slice(0, 1) : jardinDuJour).map(({ s, etat }) => {
            // Fermé par le réglage ou hors saison : l'état ordinaire de tous les jours, dit sans insister. La couleur d'attention reste à la météo.
            const ordinaire = etat.raison === "ferme" || etat.raison === "hors_saison";
            return (
            <div key={s} style={{ color: ordinaire ? MUTED : ATTENTION, fontSize: 13, fontWeight: ordinaire ? 400 : 600, marginTop: 2, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <span>{etat.ouvert ? `Jardin, le ${LIBELLE_SERVICE[s].toLowerCase()} : ${etat.motif}` : etat.raison === "ferme" ? "Jardin fermé dans les réglages" : `Jardin fermé${jardinUneLigne ? "" : ` le ${LIBELLE_SERVICE[s].toLowerCase()}`} : ${etat.motif}`}</span>
              {donnees.modifiable && etat.raison === "pluie" && jour >= aujourdhui && <button type="button" style={{ ...BTN, padding: "3px 12px", fontSize: 12.5 }} disabled={jardinEnvoi} onClick={() => forcerJardin(s, true)}>Ouvrir quand même</button>}
              {donnees.modifiable && etat.raison === "malgre_pluie" && jour >= aujourdhui && <button type="button" style={{ ...BTN, padding: "3px 12px", fontSize: 12.5 }} disabled={jardinEnvoi} onClick={() => forcerJardin(s, false)}>Refermer</button>}
            </div>
            );
          })}
          {!chargement && meteoNonLue.length > 0 && (
            <div style={{ color: MUTED, fontSize: 13, marginTop: 2 }}>Météo non lue{meteoNonLue.length < SERVICES.filter((s) => reglesDu(jour, s, reglages).ouvert).length ? ` pour le ${LIBELLE_SERVICE[meteoNonLue[0]].toLowerCase()}` : ""} : le jardin suit son réglage, la pluie ne le ferme pas.</div>
          )}
        </div>
      </div>

      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <button type="button" style={BTN} aria-label="Jour précédent" onClick={() => setJour(decalerJour(jour, -1))}>‹</button>
        <button type="button" style={filtre(jour === aujourdhui)} onClick={() => setJour(aujourdhui)}>Aujourd&apos;hui</button>
        <button type="button" style={BTN} aria-label="Jour suivant" onClick={() => setJour(decalerJour(jour, 1))}>›</button>
        <input type="date" value={jour} onChange={(e) => { if (e.target.value) setJour(e.target.value); }} style={{ ...CHAMP, width: 160 }} aria-label="Choisir une date" />
      </div>

      <div style={{ display: "grid", gridTemplateColumns: "repeat(7, minmax(0, 1fr))", gap: bureau ? 8 : 4 }}>
        {semaine.map((j) => {
          const actif = j === jour, n = parJour.get(j) ?? 0, d = new Date(`${j}T12:00:00`);
          return (
            <button key={j} type="button" onClick={() => setJour(j)} style={{ ...filtre(actif), borderRadius: 12, padding: bureau ? "8px 6px" : "6px 2px", display: "grid", gap: 2, justifyItems: "center", whiteSpace: "normal", minWidth: 0 }}>
              <span style={{ fontSize: 10.5, textTransform: "uppercase", letterSpacing: ".06em", color: j === aujourdhui ? ACCENT : MUTED, fontWeight: 700 }}>{d.toLocaleDateString("fr-FR", { weekday: "short" }).replace(".", "")}</span>
              <span style={{ fontFamily: OSWALD, fontWeight: 700, fontSize: bureau ? 18 : 15, lineHeight: 1 }}>{d.getDate()}</span>
              <span style={{ fontSize: 11, color: n > 0 ? SOMBRE : FAIBLE, fontWeight: n > 0 ? 700 : 500 }}>{n > 0 ? `${n} couv.` : ferme(j) ? "Fermé" : "Aucune"}</span>
            </button>
          );
        })}
      </div>

      {/* Attendus et arrivés se lisent dans les compteurs de chaque service : ces deux tuiles ne gardent que les places et le choix du service */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: bureau ? 12 : 8 }}>
        {SERVICES.map((s) => {
          const p = places(s);
          return <Tuile key={s} unie libelle={`Couverts du ${LIBELLE_SERVICE[s].toLowerCase()}`} valeur={p.valeur} sous={p.sous} couleur={p.couleur} icone="couverts" compacte={!bureau} active={service === s} onClick={() => setService(service === s ? null : s)} />;
        })}
      </div>

      {erreur && <div style={message(MAUVAIS)}>{erreur}</div>}

      {chargement ? (
        <div style={{ textAlign: "center", color: MUTED, padding: 40 }}>Chargement…</div>
      ) : duJour.length === 0 ? (
        <div style={CADRE}>
          <EtatVide titre="Aucune réservation ce jour" texte={ferme(jour) ? "Le restaurant est fermé ce jour-là." : "Les réservations prises au téléphone ou sur place apparaîtront ici."}
            action={<button type="button" style={PRINCIPAL} onClick={() => setFiche({ resa: null })}>Nouvelle réservation</button>} />
        </div>
      ) : affiches.map((s) => {
        const lignes = duJour.filter((r) => r.service === s), compteurs = compteursService(lignes, s), n = compteurs.total.reservations;
        const reperes = (r: Reservation) => ({
          instant, catalogue: donnees.catalogueResa, leverOption,
          niveau: <>{(r.client_id ? donnees.vip[r.client_id] ?? [] : []).map((e) => <PiluleEtiquette key={e.nom} nom={e.nom} couleur={COULEUR_TEINTE[e.couleur]} choisie />)}<PiluleNiveau niveaux={reglages.habitues} venues={r.client_id ? venuesHorsVisite(donnees.venues[r.client_id], VENUS.includes(r.statut)) : null} /></>,
        });
        return (
          <div key={s} style={{ display: "grid", gap: 8 }}>
            <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 8 }}>
              <span style={INTERTITRE}>{LIBELLE_SERVICE[s]} · {n > 0 && `${n} réservation${n > 1 ? "s" : ""} · `}{couvertsTexte(totaux[s].couverts)}{noteService(s)}</span>
              <button type="button" style={{ ...BTN, padding: "4px 10px", fontSize: 12.5 }} onClick={() => setFiche({ resa: null, service: s })}>Ajouter</button>
            </div>
            {lignes.length > 0 && <Compteurs compteurs={compteurs} listeAttente={lignes.filter((r) => r.statut === "liste_attente").length} bureau={bureau} />}
            {lignes.length === 0 ? (
              <div style={{ ...CADRE, padding: "14px 16px", color: MUTED, fontSize: 13 }}>Aucune réservation pour le {LIBELLE_SERVICE[s].toLowerCase()}.</div>
            ) : enTableau ? (
              <div style={CADRE}>
                <table style={{ borderCollapse: "collapse", width: "100%" }}>
                  <thead>
                    <tr>
                      <th style={TH}>Client</th>
                      <th style={{ ...TH, textAlign: "right", width: 80 }}>Couverts</th>
                      <th style={{ ...TH, width: 110 }}>Zone</th>
                      <th style={{ ...TH, width: 96, textAlign: "center" }}>Table</th>
                      <th style={{ ...TH, width: 100 }}>État</th>
                      <th style={{ ...TH, width: 110 }} />
                    </tr>
                  </thead>
                  <tbody>
                    {parCreneau(lignes).map((g) => (
                      <React.Fragment key={g.heure}>
                        <tr><td colSpan={6} style={ENTETE_CRENEAU}><Creneau g={g} max={reglesCreneau(jour, s, g.heure, reglages).maxCouverts} nouveaux={nouveauxClients(g.lignes, donnees.liste, donnees.avant)} /></td></tr>
                        {g.lignes.map((r) => <LigneBureau key={r.id} r={r} retard={enRetard(r, aujourdhui, heureActuelle, reglages)} gestes={gestes(r)} ouvrirMenu={ouvrirMenu} menuOuvert={menu?.id === r.id} changerStatut={changerStatut} annuler={annulerPour(r)} allumee={allumee === r.id} echange={noteEchange(r, instant)} {...reperes(r)} />)}
                      </React.Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <TableauMobile sansLisere entete={false} colonnes={[{ largeur: 44 }, {}, { largeur: 92, align: "right" }]}>
                {parCreneau(lignes).map((g) => (
                  <React.Fragment key={g.heure}>
                    <tr><td colSpan={3} style={{ ...ENTETE_CRENEAU, padding: "7px 10px" }}><Creneau g={g} max={reglesCreneau(jour, s, g.heure, reglages).maxCouverts} nouveaux={nouveauxClients(g.lignes, donnees.liste, donnees.avant)} /></td></tr>
                    {g.lignes.map((r) => <LigneMobile key={r.id} r={r} retard={enRetard(r, aujourdhui, heureActuelle, reglages)} gestes={gestes(r)} ouvrirMenu={ouvrirMenu} menuOuvert={menu?.id === r.id} changerStatut={changerStatut} annuler={annulerPour(r)} allumee={allumee === r.id} echange={noteEchange(r, instant)} {...reperes(r)} />)}
                  </React.Fragment>
                ))}
              </TableauMobile>
            )}
          </div>
        );
      })}

      {fiche && (
        <FicheReservation key={fiche.resa?.id ?? (fiche.modele ? `copie-${fiche.modele.id ?? fiche.modele.telephone}` : fiche.passage ? "passage" : `nouvelle-${fiche.table?.nom ?? ""}`)} resa={resaFiche} modele={fiche.modele} plan={donnees.plan} tableDepart={fiche.table} jour={fiche.passage ? aujourdhui : jour} semaine={semaine} service={fiche.service} passage={!!fiche.passage} duJour={donnees.liste} capacites={donnees.capacites} reglages={reglages} equipe={donnees.equipe} charge={!chargement}
          fermer={() => setFiche(null)} enrichie={donnees.enrichie} catalogueResa={donnees.catalogueResa} manager={donnees.modifiable} heureActuelle={heureActuelle} relire={charger} lienSuivi={donnees.lienSuivi}
          echanger={(quoi) => { const r = fiche.resa; if (!r) return; if (quoi === "retirer") void retirerProposition(r); else setEchange({ id: r.id, quoi }); }} enregistree={(r, retiree, courriel, accords, place) => { fichesLues.current.clear(); setFiche(null); direCourriel(courriel, r); if (accords || place) dire([place?.texte ?? "Réservation enregistrée.", courriel === "non_envoye" ? "E-mail de confirmation non envoyé." : courriel === "envoye" ? `E-mail de confirmation envoyé à ${r?.email ?? "l'adresse du client"}.` : null, accords].filter(Boolean).join(" "), accords || place?.alerte || courriel === "non_envoye" ? ATTENTION : BON); appliquer(r, retiree); if (r && r.jour !== jour) setJour(r.jour); }} />
      )}
    </div>
    {!chargement && (
      <div className="resa-plan">
        <PlanSalle plan={donnees.plan} dispose={donnees.planDispose} modifiable={donnees.modifiable && !donnees.planIllisible} liste={duJour} jour={jour} reglages={reglages} instant={instant} catalogue={donnees.catalogueResa}
          service={svcPlan} changerService={(x) => setServicePlan({ s: x, jour, auto: serviceAuto })} survol={allumee} surSurvol={setSurvol} survoler={(r, el, p) => survoler(r.id, el, p, true)} bouger={(r, el, p) => bouger(r.id, el, p, true)} quitter={quitterBulle}
          ouvrirResa={(r, el) => fixer(r.id, el, null)} nouvelleSur={(t) => { setSurvol(null); refermerBulle(); setFiche({ resa: null, service: svcPlan, table: t }); }}
          ouvrirAtelier={() => setAtelier(true)} />
      </div>
    )}
    {avisCourriel && (
      // En bas de l'écran, par-dessus la liste : visible même quand le geste est fait loin sous l'en-tête, sur téléphone
      <div style={{ position: "fixed", left: 12, right: 12, bottom: fiche ? "calc(92px + env(safe-area-inset-bottom, 0px))" : 16, zIndex: fiche ? 1100 : 900, display: "flex", justifyContent: "center", pointerEvents: "none" }}>
        <div role="status" style={{ ...message(avisCourriel.couleur), width: "100%", maxWidth: 560, boxSizing: "border-box", display: "flex", alignItems: "center", gap: 10, pointerEvents: "auto" }}>
          <span style={{ flex: 1, minWidth: 0, fontWeight: 600 }}>{avisCourriel.texte}</span>
          <button type="button" style={{ ...BTN, padding: "4px 10px", fontSize: 12.5 }} onClick={() => setAvisCourriel(null)}>Fermer</button>
        </div>
      </div>
    )}
    {(() => {
      // La réservation du menu, relue dans la liste du jour : si elle n'y est plus (autre jour, supprimée ailleurs), le menu ne s'affiche pas
      const r = menu ? duJour.find((x) => x.id === menu.id) : undefined;
      return menu && r && <MenuFlottant nom={`Réservation de ${nomComplet(r)}`} titre={[nomComplet(r), r.heure, couvertsTexte(r.couverts), ouEnBref(r.zone, r.table_label)].filter(Boolean).join(" · ")} lignes={lignesMenu(r)} ancre={menu.ancre} fermer={fermerMenu} />;
    })()}
    {(() => {
      const r = bulle ? duJour.find((x) => x.id === bulle.id) : undefined;
      if (!bulle || !r) return null;
      const venues = r.client_id ? venuesHorsVisite(donnees.venues[r.client_id], VENUS.includes(r.statut)) : null;
      const partir = (action: () => void) => { dernierRetour.current = bulle.retour; setSurvol(null); refermerBulle(); action(); };
      return <BulleReservation key={r.id} bulle={bulle} r={r} ou={place(r)} retard={enRetard(r, aujourdhui, heureActuelle, reglages)} instant={instant} vip={r.client_id ? donnees.vip[r.client_id] ?? [] : []} venues={venues} niveaux={reglages.habitues} catalogueResa={donnees.catalogueResa} note={noteEchange(r, instant)}
        lire={lireFiche} retenir={retenirBulle} quitter={quitterBulle} fermer={fermerBulle} voirClient={() => partir(() => voirClient(r))} modifier={() => partir(() => setFiche({ resa: r }))} />;
    })()}
    {clientVu && <FicheClientCahier key={clientVu.id ?? clientVu.tel} id={clientVu.id} nom={clientVu.nom} telephone={clientVu.tel} fermer={fermerClient}
      nouvelleReservation={(c) => { setClientVu(null); setFiche({ resa: null, modele: modeleClient(c) }); }} />}
    {(() => {
      // La réservation est relue dans le cahier : si elle n'y est plus (supprimée ailleurs, autre semaine), la fenêtre ne s'affiche pas
      const r = echange ? liste.find((x) => x.id === echange.id) : undefined;
      if (!echange || !r) return null;
      const fermer = () => { setEchange(null); dernierRetour.current?.focus(); };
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

/** La journée se lit créneau par créneau : l'heure, le nombre de réservations, les couverts face à la limite du créneau */
type GroupeCreneau = { heure: string; lignes: Reservation[]; couverts: number };
function parCreneau(lignes: Reservation[]): GroupeCreneau[] {
  const groupes: GroupeCreneau[] = [];
  for (const r of lignes) {
    let g = groupes[groupes.length - 1];
    if (!g || g.heure !== r.heure) { g = { heure: r.heure, lignes: [], couverts: 0 }; groupes.push(g); }
    g.lignes.push(r);
    if (compte(r)) g.couverts += r.couverts;
  }
  return groupes;
}
const ENTETE_CRENEAU: CSSProperties = { background: "#faf7f1", borderBottom: `1px solid ${BORD_LIGNE}`, padding: "7px 14px" };
function Creneau({ g, max, nouveaux }: { g: GroupeCreneau; max: number | null; /** Clients jamais venus ; null : pas lu, rien n'est dit */ nouveaux: number | null }) {
  const plein = max != null && g.couverts >= max;
  return (
    <div style={{ display: "flex", alignItems: "baseline", gap: "2px 10px", flexWrap: "wrap" }}>
      <span style={{ fontFamily: OSWALD, fontWeight: 700, fontSize: 15, color: SOMBRE }}>{g.heure}</span>
      <span style={{ fontSize: 12, color: MUTED }}>{g.lignes.filter(compte).length} réservation{g.lignes.filter(compte).length > 1 ? "s" : ""}</span>
      {!!nouveaux && <span style={pastille(INFO)}>{nouveaux} nouveau{nouveaux > 1 ? "x" : ""} client{nouveaux > 1 ? "s" : ""}</span>}
      <span style={{ marginLeft: "auto", fontSize: 12.5, fontWeight: 700, color: plein ? (g.couverts > max! ? MAUVAIS : ATTENTION) : MUTED, fontVariantNumeric: "tabular-nums" }}>
        {max != null ? `${g.couverts} / ${max} couverts` : couvertsTexte(g.couverts)}
      </span>
    </div>
  );
}

/** Le geste le plus fréquent en service, sans ouvrir la fiche */
function ActionRapide({ r, changerStatut, annuler }: { r: Reservation; changerStatut: (r: Reservation, s: StatutResa) => void; annuler?: () => void }) {
  const etape = ETAPE_SUIVANTE[r.statut];
  // Juste après un geste : de quoi le reprendre s'il est parti trop vite
  if (annuler) return <button type="button" style={{ ...BTN, padding: "5px 12px", fontWeight: 500 }} onClick={(e) => { e.stopPropagation(); annuler(); }}>Annuler</button>;
  if (etape) {
    // L'arrivée est le geste du service : bouton plein ; les étapes suivantes sont plus discrètes
    const style = etape.vers === "arrivee" ? { ...plein(BON), padding: "5px 12px" } : { ...BTN, padding: "5px 12px", fontWeight: 500 };
    return <button type="button" style={style} onClick={(e) => { e.stopPropagation(); changerStatut(r, etape.vers); }}>{etape.libelle}</button>;
  }
  return null;
}

type ReperesLigne = { /** Sa pastille VIP et son niveau d'habitué, s'il en a */ niveau: React.ReactNode; instant: InstantParis; catalogue: CatalogueEtiquettes | null; leverOption: (r: Reservation) => void };
/** Sous le nom : l'option et le geste pour la lever, puis les étiquettes de la réservation */
function Reperes({ r, instant, catalogue, leverOption }: { r: Reservation } & Omit<ReperesLigne, "niveau">) {
  const option = etatOption(r, instant);
  if (!option && !(r.etiquettes ?? []).length) return null;
  return (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center", marginTop: 4 }}>
      {option && <PastilleOption r={r} instant={instant} />}
      {option && <button type="button" style={{ ...BTN, padding: "4px 12px", minHeight: 36, fontSize: 12.5, color: OCRE_FONCE }} onClick={(e) => { e.stopPropagation(); leverOption(r); }}>Lever l&apos;option</button>}
      <EtiquettesResa r={r} catalogue={catalogue} />
    </div>
  );
}

/** « prise le 22/12 par Léa » : la date à laquelle la réservation a été notée, à l'heure de Paris */
function priseLe(r: Reservation): string | null {
  if (!r.created_at) return null;
  const d = new Date(r.created_at);
  if (Number.isNaN(d.getTime())) return null;
  const date = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "2-digit", month: "2-digit" }).format(d);
  return `prise le ${date}${r.pris_par ? ` par ${r.pris_par}` : ""}`;
}

/**
 * La pastille d'état d'une ligne, devenue un bouton : elle ouvre le menu de la réservation sans ouvrir son pop-up.
 * Sa zone sensible fait 44 px de haut pour le doigt (marges négatives autour de la pastille). Sur téléphone elle ne
 * dépasse pas sous la ligne (marge basse dans celle de la cellule) et le nom du client, posé au-dessus, passe devant elle.
 */
function PastilleEtat({ r, retard, ouvrirMenu, menuOuvert, marges }: { r: Reservation; retard: boolean; ouvrirMenu: (r: Reservation, el: HTMLElement) => void; menuOuvert: boolean; marges: string }) {
  return (
    <button type="button" className="resa-etat" aria-haspopup="menu" aria-expanded={menuOuvert} aria-label={`${nomComplet(r)} : ${retard ? "en retard, " : ""}${LIBELLE_STATUT[r.statut]}. Changer l'état ou ouvrir les actions`}
      style={{ display: "inline-flex", alignItems: "center", gap: 3, minHeight: 44, margin: marges, padding: 0, border: "none", background: "transparent", font: "inherit", cursor: "pointer", verticalAlign: "middle", borderRadius: 8 }}
      onClick={(e) => { e.stopPropagation(); ouvrirMenu(r, e.currentTarget); }}>
      {retard ? <span className="resa-retard" style={pastille(ATTENTION)}>En retard</span> : <span style={pastille(COULEUR_STATUT[r.statut])}>{LIBELLE_STATUT[r.statut]}</span>}
      <span aria-hidden="true" style={{ color: FAIBLE, fontSize: 10, lineHeight: 1 }}>▾</span>
    </button>
  );
}

type GestesLigne = Required<Pick<React.HTMLAttributes<HTMLTableRowElement>, "onClick" | "onPointerEnter" | "onPointerMove" | "onPointerLeave">>;
/** Le nom du client, bouton de la ligne au clavier : Entrée remonte à la ligne et ouvre le pop-up de la réservation */
const NomResa = ({ r, style }: { r: Reservation; style?: CSSProperties }) => <button type="button" className="resa-nom" aria-haspopup="dialog" style={{ ...style, textDecoration: r.statut === "annulee" ? "line-through" : "none" }}>{nomComplet(r)}</button>;

function LigneBureau({ niveau, instant, catalogue, leverOption, r, retard, gestes, ouvrirMenu, menuOuvert, changerStatut, annuler, allumee, echange }: ReperesLigne & { /** Un nouvel horaire qui attend la réponse du client, ou une table à replacer après son accord */ echange: string | null; r: Reservation; retard: boolean; gestes: GestesLigne; ouvrirMenu: (r: Reservation, el: HTMLElement) => void; menuOuvert: boolean; changerStatut: (r: Reservation, s: StatutResa) => void; annuler?: () => void; allumee: boolean }) {
  const efface = !compte(r);
  return (
    <tr {...gestes} style={{ cursor: "pointer", ...ligneSurlignee(COULEUR_STATUT[r.statut]), ...fondCouleur(r.couleur), ...(allumee ? { background: "#f5e9e2" } : {}) }}>
      {/* La case d'état ouvre le menu ; le reste de la ligne ouvre le pop-up de la réservation */}
      <td style={{ ...TD, opacity: efface ? 0.5 : 1 }}>
        <div style={{ fontWeight: 600, fontSize: 14 }}><NomResa r={r} /><span style={{ display: "inline-flex", flexWrap: "wrap", gap: 6, marginLeft: 8, verticalAlign: "middle" }}><PastilleOrigine origine={r.origine} />{niveau}</span></div>
        <Reperes r={r} instant={instant} catalogue={catalogue} leverOption={leverOption} />
        {(r.telephone || r.notes || r.created_at) && <div style={{ color: MUTED, fontSize: 12.5, marginTop: 1 }}>{[afficherTelephone(r.telephone), r.notes, priseLe(r)].filter(Boolean).join(" · ")}</div>}
        {annuleeParClient(r) && <div style={{ color: MUTED, fontSize: 12, marginTop: 1 }}>Annulée par le client</div>}
        {echange && <div style={{ color: ATTENTION, fontSize: 12, fontWeight: 600, marginTop: 1 }}>{echange}</div>}
      </td>
      <td style={{ ...TD, textAlign: "right", fontFamily: OSWALD, fontWeight: 700, fontSize: 16, opacity: efface ? 0.5 : 1 }}>{r.couverts}</td>
      <td style={{ ...TD, color: MUTED }}>{r.zone ? LIBELLE_ZONE[r.zone] : ""}{r.jardin_souhaite && r.zone !== "jardin" && <div style={{ fontSize: 11.5, color: BON }}>jardin si beau</div>}</td>
      <td style={{ ...TD, textAlign: "center", fontFamily: OSWALD, fontWeight: 700, fontSize: 16 }}>{r.table_label ?? ""}</td>
      <td style={TD} onClick={(e) => { e.stopPropagation(); ouvrirMenu(r, e.currentTarget); }}><PastilleEtat r={r} retard={retard} ouvrirMenu={ouvrirMenu} menuOuvert={menuOuvert} marges="-9px 0" /></td>
      <td style={{ ...TD, textAlign: "right" }}><ActionRapide r={r} changerStatut={changerStatut} annuler={annuler} /></td>
    </tr>
  );
}

function LigneMobile({ niveau, instant, catalogue, leverOption, r, retard, gestes, ouvrirMenu, menuOuvert, changerStatut, annuler, allumee, echange }: ReperesLigne & { echange: string | null; r: Reservation; retard: boolean; gestes: GestesLigne; ouvrirMenu: (r: Reservation, el: HTMLElement) => void; menuOuvert: boolean; changerStatut: (r: Reservation, s: StatutResa) => void; annuler?: () => void; allumee: boolean }) {
  const efface = !compte(r);
  const cellule: CSSProperties = { padding: "9px 8px 9px 10px", borderBottom: "1px solid #ece6db", verticalAlign: "top" };
  return (
    <tr {...gestes} style={{ cursor: "pointer", ...ligneSurlignee(COULEUR_STATUT[r.statut]), ...fondCouleur(r.couleur), ...(allumee ? { background: "#f5e9e2" } : {}) }}>
      <td style={{ ...cellule, fontFamily: OSWALD, fontWeight: 700, fontSize: 15, opacity: efface ? 0.5 : 1, whiteSpace: "nowrap" }}>{r.couverts} p.</td>
      <CelluleProduit style={cellule} titre={<NomResa r={r} style={{ position: "relative", opacity: efface ? 0.5 : 1 }} />}
        droite={ETAPE_SUIVANTE[r.statut] || annuler ? <ActionRapide r={r} changerStatut={changerStatut} annuler={annuler} /> : undefined}>
        <div style={{ color: MUTED, fontSize: 12, lineHeight: 1.35 }}>
          {/* L'état est toujours écrit, « Confirmé » compris : c'est le bouton qui ouvre le menu de la réservation */}
          <PastilleEtat r={r} retard={retard} ouvrirMenu={ouvrirMenu} menuOuvert={menuOuvert} marges="-13px 6px -9px 0" />
          <span style={{ display: "inline-flex", flexWrap: "wrap", gap: 6, marginRight: 6 }}><PastilleOrigine origine={r.origine} />{niveau}</span>
          {[place(r), r.notes, annuleeParClient(r) ? "annulée par le client" : null].filter(Boolean).join(" · ")}
          {echange && <div style={{ color: ATTENTION, fontWeight: 600 }}>{echange}</div>}
          <Reperes r={r} instant={instant} catalogue={catalogue} leverOption={leverOption} />
        </div>
      </CelluleProduit>
    </tr>
  );
}
