"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { ACCENT, ATTENTION, BON, BORD, BORD_LIGNE, BTN, CADRE, CHAMP, FAIBLE, INFO, INTERTITRE, MAUVAIS, MUTED, OSWALD, SOMBRE, TD, TH, filtre, h1, liseret, pastille } from "@/components/ui/charte";
import { Tuile } from "@/components/ui/Tuile";
import { EtatVide } from "@/components/ui/EtatVide";
import { MenuFlottant, ancreDe, type LigneMenu } from "@/components/ui/MenuFlottant";
import type { AncreMenu } from "@/lib/menuFlottant";
import { CelluleProduit, TableauMobile } from "@/components/ui/TableauMobile";
import { VoletDroit } from "@/components/produits/BaseProduits";
import { StepperInput } from "@/components/StepperInput";
import { PlanSalle } from "@/components/reservations/PlanSalle";
import { AtelierPlan } from "@/components/reservations/AtelierPlan";
import { useReglageDemande, useReglageNomme } from "@/hooks/useReglageDemande";
import { estAncreReglages, lienReglagesCahier } from "@/lib/reservationsReglages";
import { LIBELLE_TABLE_PREFEREE, PLAN_BELLO_MIO, cleNom, ecrireTables, lirePlan, occupationTables, placesDes, proposerTables, tablesDe, tablesInconnues, tablesPrises as tablesPrisesA, toutesTables, type PlanSalle as Plan, type TableSituee } from "@/lib/reservationsPlan";
import { useBureau } from "@/hooks/useBureau";
import { useEtablissement } from "@/lib/EtablissementContext";
import { fetchApi } from "@/lib/fetchApi";
import { getParisDate } from "@/lib/dateHelpers";
import { doitConfirmer } from "@/lib/reservationsPublic";
import { ERREUR_FICHE_DEPASSEE, ficheDepassee, messagePossible, propositionEnAttente, propositionPossible } from "@/lib/reservationsEchanges";
import type { CatalogueEtiquettes } from "@/lib/reservationsEtiquettes";
import { ListePlats } from "@/components/reservations/PreferencesClient";
import { COULEUR_STATUT, ETIQUETTE, PRINCIPAL, ResumeClient, jourCourt, lireErreur, message, plein, type ClientConnu } from "@/components/reservations/commun";
import { FicheClientCahier } from "@/components/reservations/FicheClientCahier";
import { EchangesClient, FenetreHoraire, FenetreMessage, noteEchange } from "@/components/reservations/FenetresEchanges";
import {
  LIBELLE_ORIGINE, LIBELLE_STATUT, LIBELLE_ZONE, ORIGINES, STATUTS, ZONES, afficherTelephone, annuleeParClient, journalEnClair, compte, couvertsParCreneau, creneaux, decalerJour, fermetureDu,
  jardinDu, meteoManquante, sansPrevisionsPassees, texteZone, jourFerme, lireHeure, normaliserTelephone, CIVILITES, LIBELLE_CIVILITE, ETAPE_SUIVANTE, champManquant, etatsProposes, estPassage, nomComplet, type CiviliteResa, creneauEnCours, dureeTexte, enRetard, finPrevue, occupation, reglagesDefaut, reglesCreneau, reglesDu, trancheDe, semaineDe, serviceDe, totalService, trier, zoneComptee,
  type Capacites, type OrigineResa, type ReglagesResa, type Reservation, type ServiceResa, type StatutResa, type ZoneResa,
} from "@/lib/reservations";

/**
 * Cahier de réservations (23/12/2026), Bello Mio. Une journée à l'écran, midi puis soir : qui vient, à
 * quelle heure, combien, où. Les réservations se prennent ici au téléphone ou sur place ; un numéro déjà
 * connu ramène le nom du client, ses venues et sa note. L'écran se rafraîchit seul toutes les 30 secondes
 * pour que l'iPad de l'accueil et le bureau voient la même chose.
 */
type Donnees = { cle: string; liste: Reservation[]; lienSuivi: boolean; capacites: Capacites; reglages: ReglagesResa | null; equipe: string[]; plan: Plan; planDispose: boolean; planVersion: string | null; planIllisible: boolean; modifiable: boolean };

const SERVICES: ServiceResa[] = ["midi", "soir"];
const LIBELLE_SERVICE: Record<ServiceResa, string> = { midi: "Midi", soir: "Soir" };
const SANS_PLACES: Capacites = { salle: null, pergolas: null, jardin: null };
const OU_ZONE: Record<ZoneResa, string> = { salle: "en salle", pergolas: "sous les pergolas", jardin: "au jardin" };
/** Gros boutons de la prise de réservation : faits pour le doigt, au téléphone en plein service */
const GROS: CSSProperties = { padding: "10px 6px", fontSize: 14.5, borderRadius: 12, minHeight: 44, whiteSpace: "normal" };
/** Heure qu'il est à Paris, HH:MM */
const PASSAGE = "Client de passage";
/** L'heure qu'il est à Paris, HH:MM */
const maintenant = () => {
  const p = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date());
  const h = Number(p.find((x) => x.type === "hour")?.value ?? 0), m = Number(p.find((x) => x.type === "minute")?.value ?? 0);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
};

const jourLong = (jour: string) => new Date(`${jour}T12:00:00`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const couvertsTexte = (n: number) => `${n} couvert${n > 1 ? "s" : ""}`;

/** Ce que le serveur dit de l'e-mail de confirmation après une écriture ; « aucun » : rien n'était à envoyer */
type Courriel = "envoye" | "non_envoye" | "aucun";
type Ecrite = { reservation: Reservation; courriel?: Courriel };

/**
 * Ce qu'une nouvelle fiche reprend : une réservation copiée (« Dupliquer »), ou un client seul (« Nouvelle réservation »
 * sur sa fiche : `id` et `couverts` sont alors null). Jamais la date, l'heure, la zone ni la table.
 */
type Modele = Pick<Reservation, "nom" | "prenom" | "civilite" | "telephone" | "email" | "notes"> & { id: string | null; couverts: number | null };
const modeleClient = (c: ClientConnu): Modele => ({
  id: null, couverts: null, nom: c.nom, prenom: c.prenom ?? null, civilite: (CIVILITES as string[]).includes(c.civilite ?? "") ? (c.civilite as CiviliteResa) : null, telephone: c.telephone, email: c.email, notes: null,
});

/** La fiche du client de ce numéro et le catalogue des étiquettes (leurs couleurs) ; client null s'il n'en a pas, ou si la lecture n'a pas abouti */
type ClientLu = { client: ClientConnu | null; catalogue: CatalogueEtiquettes | null };
async function lireClient(telephone: string): Promise<ClientLu> {
  const res = await fetchApi(`/api/reservations?telephone=${encodeURIComponent(telephone)}`).catch(() => null);
  const j = res && res.ok ? ((await res.json().catch(() => null)) as { client: ClientConnu | null; catalogueEtiquettes?: CatalogueEtiquettes } | null) : null;
  return { client: j?.client ?? null, catalogue: j?.catalogueEtiquettes ?? null };
}

export function Cahier() {
  const bureau = useBureau();
  const { current: etab, isGroupView } = useEtablissement();
  const etabId = etab?.id ?? "";
  const piccola = !!etab?.slug?.includes("piccola");
  const aujourdhui = getParisDate();
  const [jour, setJour] = useState(aujourdhui);
  const [service, setService] = useState<ServiceResa | null>(null);
  const [donnees, setDonnees] = useState<Donnees>({ cle: "", liste: [], lienSuivi: true, capacites: SANS_PLACES, reglages: null, equipe: [], plan: PLAN_BELLO_MIO, planDispose: false, planVersion: null, planIllisible: true, modifiable: false });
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
  // Le focus revient toujours à la pastille de la ligne, même quand le menu vient du liseré ou de la case d'état (qui ne
  // prennent pas le focus) ; elle est gardée pour le rendre aussi à la fermeture de la fiche client ouverte depuis le menu
  const dernierRetour = useRef<HTMLElement | null>(null);
  const ouvrirMenu = useCallback((r: Reservation, el: HTMLElement) => {
    const retour = el.closest("tr")?.querySelector<HTMLElement>(".resa-etat") ?? el;
    dernierRetour.current = retour;
    setMenu({ id: r.id, ancre: ancreDe(el), retour });
  }, []);
  const retourMenu = menu?.retour;
  const fermerMenu = useCallback((rendreFocus: boolean) => { if (rendreFocus) retourMenu?.focus(); setMenu(null); }, [retourMenu]);
  // La fiche du client d'une réservation, ouverte depuis le menu : elle se lit et se modifie dans sa fenêtre (FicheClientCahier)
  const [clientVu, setClientVu] = useState<{ tel: string; nom: string } | null>(null);
  const fermerClient = useCallback(() => { setClientVu(null); dernierRetour.current?.focus(); }, []);
  const voirClient = (r: Reservation) => { if (r.telephone) setClientVu({ tel: r.telephone, nom: nomComplet(r) }); };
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
      const j = (await res.json()) as { reservations: Reservation[]; capacites: Capacites; reglages?: ReglagesResa; equipe?: string[]; plan?: unknown; planDispose?: boolean; planVersion?: string | null; planIllisible?: boolean; modifiable?: boolean; lienSuivi?: boolean };
      if (annule) return;
      setErreur(null);
      // Un plan illisible ne casse pas le cahier : les tables de départ s'affichent, sans pouvoir être réenregistrées
      const lu = j.plan ? lirePlan(j.plan) : null, planLu = lu && lu.salles.length > 0 ? lu : null;
      setDonnees({ cle: `${etabId}|${lundi}`, liste: j.reservations ?? [], lienSuivi: j.lienSuivi !== false, capacites: { ...SANS_PLACES, ...j.capacites }, reglages: j.reglages ?? null, equipe: Array.isArray(j.equipe) ? j.equipe : [], plan: planLu ?? PLAN_BELLO_MIO, planDispose: !!planLu && !!j.planDispose, planVersion: j.planVersion ?? null, planIllisible: !!j.planIllisible || (j.plan != null && !planLu), modifiable: !!j.modifiable });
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
  const duJour = useMemo(() => (chargement ? [] : trier(donnees.liste.filter((r) => r.jour === jour))), [donnees, jour, chargement]);
  // La réservation du menu n'est plus dans la liste du jour (autre jour, minuit passé, retirée ailleurs) : le menu est
  // refermé pour de bon, il ne ressurgit pas à son ancienne place si la ligne revient
  if (menu && !duJour.some((x) => x.id === menu.id)) setMenu(null);
  const totaux = useMemo(() => ({ midi: totalService(duJour, "midi"), soir: totalService(duJour, "soir") }), [duJour]);
  const parJour = useMemo(() => {
    const m = new Map<string, number>();
    if (!chargement) for (const r of donnees.liste) if (compte(r)) m.set(r.jour, (m.get(r.jour) ?? 0) + r.couverts);
    return m;
  }, [donnees, chargement]);

  /** Après un enregistrement : la ligne est remplacée tout de suite, puis le cahier est relu */
  const appliquer = useCallback((r: Reservation | null, retiree?: string) => {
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
    if (!res || !res.ok) { setErreur(res ? await lireErreur(res) : "Connexion perdue : la proposition n'est pas retirée."); return; }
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
  const changerStatut = useCallback(async (r: Reservation, statut: StatutResa, reprise = false) => {
    if (enCours.current.has(r.id)) return;
    // Ce geste écrirait au client (même règle que le serveur) : on le demande avant, un e-mail parti ne se reprend pas
    const ecrit = doitConfirmer({ emailsActifs, email: r.email, origine: r.origine, statutAvant: r.statut, statutApres: statut, jour: r.jour, heure: r.heure, maintenant: { jour: getParisDate(), heure: maintenant() } });
    if (ecrit && !window.confirm(`Confirmer la réservation de ${r.nom} et envoyer l'e-mail de confirmation à ${r.email} ?`)) return;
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
  }, [appliquer, charger, direCourriel, emailsActifs]);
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
  const attendus = totaux.midi.attendus + totaux.soir.attendus;
  const arrives = totaux.midi.arrives + totaux.soir.arrives;
  const affiches = SERVICES.filter((s) => !service || service === s);

  return (
    <div className="resa-page" style={{ margin: "0 auto", padding: marge }}>
    <div style={{ display: "grid", gap: 14, gridTemplateColumns: "minmax(0, 1fr)", alignContent: "start" }}>
      {/* Le retard clignote doucement ; sans animation pour qui l'a demandé dans son système.
          Écran large : la liste à gauche, le plan de salle à droite ; sinon le plan passe sous la liste. */}
      <style>{".resa-page{max-width:900px;display:grid;gap:18px;grid-template-columns:minmax(0,1fr)}@media (min-width:1560px){.resa-page{max-width:1700px;grid-template-columns:minmax(0,1.25fr) minmax(480px,1fr)}.resa-plan{position:sticky;top:72px;align-self:start}}@keyframes resa-retard{50%{opacity:.3}}.resa-retard{animation:resa-retard 1.2s ease-in-out infinite}.resa-etat:focus-visible{outline:2px solid #1a1a1a;outline-offset:-10px}@media (prefers-reduced-motion:reduce){.resa-retard{animation:none}}"}</style>
      <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <div>
          <h1 style={h1(bureau)}>Réservations</h1>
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
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {donnees.modifiable && !chargement && <Link href={lienReglagesCahier()} style={{ ...BTN, textDecoration: "none" }}>Réglages</Link>}
          {donnees.modifiable && !chargement && <Link href="/reservations/clients" style={{ ...BTN, textDecoration: "none" }}>Fichier clients</Link>}
          <button type="button" style={BTN} onClick={() => { setJour(aujourdhui); setFiche({ resa: null, passage: true }); }}>Client de passage</button>
          <button type="button" style={PRINCIPAL} onClick={() => setFiche({ resa: null, service: service ?? undefined })}>Nouvelle réservation</button>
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

      <div style={{ display: "grid", gridTemplateColumns: bureau ? "repeat(4, minmax(0, 1fr))" : "repeat(2, minmax(0, 1fr))", gap: bureau ? 12 : 8 }}>
        {SERVICES.map((s) => {
          const p = places(s);
          return <Tuile key={s} libelle={`Couverts du ${LIBELLE_SERVICE[s].toLowerCase()}`} valeur={p.valeur} sous={p.sous} couleur={p.couleur} icone="couverts" compacte={!bureau} active={service === s} onClick={() => setService(service === s ? null : s)} />;
        })}
        <Tuile libelle="Encore attendus" valeur={attendus} sous="couverts pas encore arrivés" couleur={INFO} icone="attente" compacte={!bureau} />
        <Tuile libelle="Arrivés" valeur={arrives} sous="couverts installés" couleur={BON} icone="recu" compacte={!bureau} />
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
        const lignes = duJour.filter((r) => r.service === s);
        return (
          <div key={s} style={{ display: "grid", gap: 8 }}>
            <div style={{ display: "flex", alignItems: "baseline", justifyContent: "space-between", gap: 8 }}>
              <span style={INTERTITRE}>{LIBELLE_SERVICE[s]} · {couvertsTexte(totaux[s].couverts)}{noteService(s)}</span>
              <button type="button" style={{ ...BTN, padding: "4px 10px", fontSize: 12.5 }} onClick={() => setFiche({ resa: null, service: s })}>Ajouter</button>
            </div>
            {lignes.length === 0 ? (
              <div style={{ ...CADRE, padding: "14px 16px", color: MUTED, fontSize: 13 }}>Aucune réservation pour le {LIBELLE_SERVICE[s].toLowerCase()}.</div>
            ) : bureau ? (
              <div style={CADRE}>
                <table style={{ borderCollapse: "collapse", width: "100%" }}>
                  <thead>
                    <tr>
                      <th style={{ ...TH, padding: 0, width: 6 }} />
                      <th style={TH}>Client</th>
                      <th style={{ ...TH, textAlign: "right", width: 80 }}>Couverts</th>
                      <th style={{ ...TH, width: 110 }}>Zone</th>
                      <th style={{ ...TH, width: 70, textAlign: "center" }}>Table</th>
                      <th style={{ ...TH, width: 100 }}>État</th>
                      <th style={{ ...TH, width: 110 }} />
                    </tr>
                  </thead>
                  <tbody>
                    {parCreneau(lignes).map((g) => (
                      <React.Fragment key={g.heure}>
                        <tr><td colSpan={7} style={ENTETE_CRENEAU}><Creneau g={g} max={reglesCreneau(jour, s, g.heure, reglages).maxCouverts} /></td></tr>
                        {g.lignes.map((r) => <LigneBureau key={r.id} r={r} retard={enRetard(r, aujourdhui, heureActuelle, reglages)} ouvrir={() => setFiche({ resa: r })} ouvrirMenu={ouvrirMenu} menuOuvert={menu?.id === r.id} changerStatut={changerStatut} annuler={annulerPour(r)} allumee={survol === r.id} surSurvol={setSurvol} echange={noteEchange(r, instant)} />)}
                      </React.Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <TableauMobile entete={false} colonnes={[{ largeur: 44 }, {}, { largeur: 92, align: "right" }]}>
                {parCreneau(lignes).map((g) => (
                  <React.Fragment key={g.heure}>
                    <tr><td colSpan={4} style={{ ...ENTETE_CRENEAU, padding: "7px 10px" }}><Creneau g={g} max={reglesCreneau(jour, s, g.heure, reglages).maxCouverts} /></td></tr>
                    {g.lignes.map((r) => <LigneMobile key={r.id} r={r} retard={enRetard(r, aujourdhui, heureActuelle, reglages)} ouvrir={() => setFiche({ resa: r })} ouvrirMenu={ouvrirMenu} menuOuvert={menu?.id === r.id} changerStatut={changerStatut} annuler={annulerPour(r)} echange={noteEchange(r, instant)} />)}
                  </React.Fragment>
                ))}
              </TableauMobile>
            )}
          </div>
        );
      })}

      {fiche && (
        <Fiche key={fiche.resa?.id ?? (fiche.modele ? `copie-${fiche.modele.id ?? fiche.modele.telephone}` : fiche.passage ? "passage" : `nouvelle-${fiche.table?.nom ?? ""}`)} resa={fiche.resa} modele={fiche.modele} plan={donnees.plan} tableDepart={fiche.table} jour={fiche.passage ? aujourdhui : jour} semaine={semaine} service={fiche.service} passage={!!fiche.passage} duJour={donnees.liste} capacites={donnees.capacites} reglages={reglages} equipe={donnees.equipe} charge={!chargement}
          fermer={() => setFiche(null)} heureActuelle={heureActuelle} relire={charger} lienSuivi={donnees.lienSuivi}
          echanger={(quoi) => { const r = fiche.resa; if (!r) return; if (quoi === "retirer") void retirerProposition(r); else setEchange({ id: r.id, quoi }); }} enregistree={(r, retiree, courriel) => { setFiche(null); direCourriel(courriel, r); appliquer(r, retiree); if (r && r.jour !== jour) setJour(r.jour); }} />
      )}
    </div>
    {!chargement && (
      <div className="resa-plan">
        <PlanSalle plan={donnees.plan} dispose={donnees.planDispose} modifiable={donnees.modifiable && !donnees.planIllisible} liste={duJour} jour={jour}
          service={svcPlan} changerService={(x) => setServicePlan({ s: x, jour, auto: serviceAuto })} survol={survol} surSurvol={setSurvol}
          ouvrirResa={(r) => { setSurvol(null); setFiche({ resa: r }); }} nouvelleSur={(t) => { setSurvol(null); setFiche({ resa: null, service: svcPlan, table: t }); }}
          ouvrirAtelier={() => setAtelier(true)} />
      </div>
    )}
    {avisCourriel && (
      // En bas de l'écran, par-dessus la liste : visible même quand le geste est fait loin sous l'en-tête, sur téléphone
      <div style={{ position: "fixed", left: 12, right: 12, bottom: 16, zIndex: 900, display: "flex", justifyContent: "center", pointerEvents: "none" }}>
        <div role="status" style={{ ...message(avisCourriel.couleur), border: `1px solid ${BORD}`, width: "100%", maxWidth: 560, boxSizing: "border-box", display: "flex", alignItems: "center", gap: 10, pointerEvents: "auto" }}>
          <span style={{ flex: 1, minWidth: 0, fontWeight: 600 }}>{avisCourriel.texte}</span>
          <button type="button" style={{ ...BTN, padding: "4px 10px", fontSize: 12.5 }} onClick={() => setAvisCourriel(null)}>Fermer</button>
        </div>
      </div>
    )}
    {(() => {
      // La réservation du menu, relue dans la liste du jour : si elle n'y est plus (autre jour, supprimée ailleurs), le menu ne s'affiche pas
      const r = menu ? duJour.find((x) => x.id === menu.id) : undefined;
      return menu && r && <MenuFlottant nom={`Réservation de ${nomComplet(r)}`} titre={`${nomComplet(r)} · ${r.heure} · ${couvertsTexte(r.couverts)}`} lignes={lignesMenu(r)} ancre={menu.ancre} fermer={fermerMenu} />;
    })()}
    {clientVu && <FicheClientCahier key={clientVu.tel} nom={clientVu.nom} telephone={clientVu.tel} fermer={fermerClient}
      nouvelleReservation={(c) => { setClientVu(null); setFiche({ resa: null, modele: modeleClient(c) }); }} />}
    {(() => {
      // La réservation est relue dans le cahier : si elle n'y est plus (supprimée ailleurs, autre semaine), la fenêtre ne s'affiche pas
      const r = echange ? donnees.liste.find((x) => x.id === echange.id) : undefined;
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
  return [r.zone ? LIBELLE_ZONE[r.zone] : null, r.jardin_souhaite && r.zone !== "jardin" ? "jardin si beau" : null, r.table_label ? `table ${r.table_label}` : null].filter(Boolean).join(" · ");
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
function Creneau({ g, max }: { g: GroupeCreneau; max: number | null }) {
  const plein = max != null && g.couverts >= max;
  return (
    <div style={{ display: "flex", alignItems: "baseline", gap: 10 }}>
      <span style={{ fontFamily: OSWALD, fontWeight: 700, fontSize: 15, color: SOMBRE }}>{g.heure}</span>
      <span style={{ fontSize: 12, color: MUTED }}>{g.lignes.filter(compte).length} réservation{g.lignes.filter(compte).length > 1 ? "s" : ""}</span>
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

/** « prise le 22/12 par Léa » : la date à laquelle la réservation a été notée, à l'heure de Paris */
function priseLe(r: Reservation): string | null {
  if (!r.created_at) return null;
  const d = new Date(r.created_at);
  if (Number.isNaN(d.getTime())) return null;
  const date = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "2-digit", month: "2-digit" }).format(d);
  return `prise le ${date}${r.pris_par ? ` par ${r.pris_par}` : ""}`;
}

/**
 * La pastille d'état d'une ligne, devenue un bouton : elle ouvre le menu de la réservation sans ouvrir la fiche.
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

function LigneBureau({ r, retard, ouvrir, ouvrirMenu, menuOuvert, changerStatut, annuler, allumee, surSurvol, echange }: { /** Un nouvel horaire qui attend la réponse du client, ou une table à replacer après son accord */ echange: string | null; r: Reservation; retard: boolean; ouvrir: () => void; ouvrirMenu: (r: Reservation, el: HTMLElement) => void; menuOuvert: boolean; changerStatut: (r: Reservation, s: StatutResa) => void; annuler?: () => void; allumee: boolean; surSurvol: (id: string | null) => void }) {
  const survol = allumee;
  const setSurvol = (v: boolean) => surSurvol(v ? r.id : null);
  const efface = !compte(r);
  return (
    <tr onClick={ouvrir} onPointerEnter={(e) => { if (e.pointerType === "mouse") setSurvol(true); }} onPointerLeave={() => setSurvol(false)} style={{ cursor: "pointer", background: survol ? "#f5e9e2" : "#fff" }}>
      {/* Le liseré et la case d'état ouvrent le menu ; le reste de la ligne ouvre la fiche */}
      <td style={liseret(COULEUR_STATUT[r.statut])} onClick={(e) => { e.stopPropagation(); ouvrirMenu(r, e.currentTarget); }} />
      <td style={{ ...TD, opacity: efface ? 0.5 : 1 }}>
        <div style={{ fontWeight: 600, fontSize: 14, textDecoration: r.statut === "annulee" ? "line-through" : "none" }}>{nomComplet(r)}{r.origine === "en_ligne" && <span style={{ ...pastille(MUTED), marginLeft: 8, textDecoration: "none" }}>En ligne</span>}</div>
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

function LigneMobile({ r, retard, ouvrir, ouvrirMenu, menuOuvert, changerStatut, annuler, echange }: { echange: string | null; r: Reservation; retard: boolean; ouvrir: () => void; ouvrirMenu: (r: Reservation, el: HTMLElement) => void; menuOuvert: boolean; changerStatut: (r: Reservation, s: StatutResa) => void; annuler?: () => void }) {
  const efface = !compte(r);
  const cellule: CSSProperties = { padding: "9px 8px 9px 10px", borderBottom: "1px solid #ece6db", verticalAlign: "top" };
  return (
    <tr onClick={ouvrir} style={{ cursor: "pointer" }}>
      <td style={{ padding: 0, background: COULEUR_STATUT[r.statut], borderBottom: "1px solid #ece6db" }} onClick={(e) => { e.stopPropagation(); ouvrirMenu(r, e.currentTarget); }} />
      <td style={{ ...cellule, fontFamily: OSWALD, fontWeight: 700, fontSize: 15, opacity: efface ? 0.5 : 1, whiteSpace: "nowrap" }}>{r.couverts} p.</td>
      <CelluleProduit style={cellule} titre={<span style={{ position: "relative", opacity: efface ? 0.5 : 1, textDecoration: r.statut === "annulee" ? "line-through" : "none" }}>{nomComplet(r)}</span>}
        droite={ETAPE_SUIVANTE[r.statut] || annuler ? <ActionRapide r={r} changerStatut={changerStatut} annuler={annuler} /> : undefined}>
        <div style={{ color: MUTED, fontSize: 12, lineHeight: 1.35 }}>
          {/* L'état est toujours écrit, « Confirmé » compris : c'est le bouton qui ouvre le menu de la réservation */}
          <PastilleEtat r={r} retard={retard} ouvrirMenu={ouvrirMenu} menuOuvert={menuOuvert} marges="-13px 6px -9px 0" />
          {r.origine === "en_ligne" && <span style={{ ...pastille(MUTED), marginRight: 6 }}>En ligne</span>}
          {[place(r), r.notes, annuleeParClient(r) ? "annulée par le client" : null].filter(Boolean).join(" · ")}
          {echange && <div style={{ color: ATTENTION, fontWeight: 600 }}>{echange}</div>}
        </div>
      </CelluleProduit>
    </tr>
  );
}

/** Volet de saisie : nouvelle réservation ou modification */
function Fiche({ resa, modele, jour, semaine, service, passage, duJour, capacites, reglages, equipe, plan, tableDepart, charge, heureActuelle, fermer, enregistree, relire, lienSuivi, echanger }: {
  /** Les e-mails peuvent porter le lien de suivi (il en faut un pour proposer un nouvel horaire) */
  lienSuivi: boolean;
  /** Ouvre la fenêtre du message ou du nouvel horaire pour cette réservation, ou retire le nouvel horaire proposé */
  echanger: (quoi: "message" | "horaire" | "retirer") => void;
  resa: Reservation | null;
  /**
   * « Dupliquer » : une nouvelle fiche préremplie depuis cette réservation (même client, téléphone, e-mail, couverts,
   * note). La date, l'heure et la table restent à choisir, et rien n'est enregistré avant « Enregistrer ».
   */
  modele?: Modele | null;
  jour: string;
  /** Les sept jours chargés à l'écran */
  semaine: string[];
  /** Client de passage : installé tout de suite, sans réservation */
  passage: boolean;
  service?: ServiceResa;
  /** Les réservations déjà chargées (la semaine affichée), pour prévenir quand un service déborde */
  duJour: Reservation[];
  capacites: Capacites;
  reglages: ReglagesResa;
  /** Faux tant que la semaine affichée n'est pas lue : la fiche ne prétend alors rien sur ce qui est déjà pris */
  equipe: string[];
  plan: Plan;
  /** Table touchée sur le plan pour ouvrir cette fiche */
  tableDepart?: TableSituee;
  charge: boolean;
  /** L'heure qu'il est à Paris, celle du cahier */
  heureActuelle: string;
  fermer: () => void;
  enregistree: (r: Reservation | null, retiree?: string, courriel?: Courriel) => void;
  /** Relit le cahier, quand le serveur refuse une modification parce que la réservation a changé entre-temps */
  relire: () => void;
}) {
  // La réservation telle que la fiche l'a lue à son ouverture : ses champs en viennent, « ce qui a changé » se compare
  // à elle. `resa` peut être relue pendant que la fiche est ouverte (message envoyé, nouvel horaire proposé ou retiré) :
  // elle ne sert alors qu'à l'affichage. Si elle ne dit plus le même jour, la même heure, la même table ou le même état,
  // la fiche ne s'enregistre plus (ses champs écraseraient ce que le client ou un autre poste vient de faire).
  const [ouverte] = useState(resa);
  const depassee = !!resa && !!ouverte && ficheDepassee(ouverte, resa);
  const [date, setDate] = useState(resa?.jour ?? (modele ? getParisDate() : jour));
  // Une copie n'a pas encore de date : aucun bouton n'est allumé tant qu'elle n'est pas choisie, et l'enregistrement la demande
  const [dateAChoisir, setDateAChoisir] = useState(!!modele);
  const choisirDate = (d: string) => { setDate(d); setDateAChoisir(false); };
  const [heure, setHeure] = useState(resa?.heure ?? (passage ? creneauEnCours(maintenant(), jour, reglages) : ""));
  const [svcChoisi, setSvcChoisi] = useState<ServiceResa | null>(service ?? null);
  const [autreDate, setAutreDate] = useState(false);
  // Ce qu'une copie reprend de son modèle : le client et sa demande, jamais la date, l'heure, la zone ni la table
  const source = resa ?? modele ?? null;
  const [autreNombre, setAutreNombre] = useState((source?.couverts ?? 2) > 9);
  const [couverts, setCouverts] = useState<number | "">(source?.couverts ?? 2);
  const [nom, setNom] = useState(source?.nom ?? (passage ? PASSAGE : ""));
  const [prenom, setPrenom] = useState(source?.prenom ?? "");
  const [civilite, setCivilite] = useState<CiviliteResa | null>(source?.civilite ?? null);
  const [prisPar, setPrisPar] = useState(resa?.pris_par ?? "");
  const [jardin, setJardin] = useState(resa?.jardin_souhaite ?? false);
  const [autreNom, setAutreNom] = useState(false);
  const [telephone, setTelephone] = useState(afficherTelephone(source?.telephone));
  const [email, setEmail] = useState(source?.email ?? "");
  const [zone, setZone] = useState<ZoneResa | null>(resa?.zone ?? tableDepart?.zone ?? null);
  const [table, setTable] = useState(resa?.table_label ?? tableDepart?.nom ?? "");
  const [notes, setNotes] = useState(source?.notes ?? "");
  const [origine, setOrigine] = useState<OrigineResa>(resa?.origine ?? (passage ? "sur_place" : "telephone"));
  const [statut, setStatut] = useState<StatutResa>(resa?.statut ?? (passage ? "assise" : "confirmee"));
  const [client, setClient] = useState<ClientConnu | null>(null);
  const [catalogue, setCatalogue] = useState<CatalogueEtiquettes | null>(null);
  const [noteClient, setNoteClient] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  // E-mail de confirmation : Oui quand l'adresse vient d'être dictée et tapée ; Non quand elle s'est remplie seule depuis la
  // fiche d'un client connu (un essai sur le numéro d'un vrai client ne lui écrit pas), tant que l'équipe n'a pas choisi
  const [courrielChoisi, setCourrielChoisi] = useState<boolean | null>(null);
  const [emailFiche, setEmailFiche] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [aSupprimer, setASupprimer] = useState(false);
  const cherche = useRef("");

  /** Un numéro connu ramène le client : son nom si le champ est vide, ses venues, sa note */
  const rempli = useRef({ nom: passage ? PASSAGE : "", email: "" });
  const montrer = useCallback((c: ClientConnu | null) => {
    setClient(c);
    setNoteClient(c?.notes ?? null);
    // Ce que la fiche a rempli seule suit le client ; ce que l'équipe a tapé ne bouge pas. Sans cela, un numéro
    // corrigé garderait le nom du client précédent.
    const avant = rempli.current, apres = { nom: c?.nom ?? (passage ? PASSAGE : ""), email: c?.email ?? "" };
    setNom((n) => (!n.trim() || n === avant.nom ? apres.nom : n));
    setEmail((m) => (!m.trim() || m === avant.email ? apres.email : m));
    setEmailFiche(apres.email);
    rempli.current = apres;
  }, [passage]);
  const chercher = async (brut: string) => {
    const tel = normaliserTelephone(brut);
    if (!tel) { cherche.current = ""; montrer(null); return; }
    if (cherche.current === tel) return;
    cherche.current = tel;
    const lu = await lireClient(tel);
    if (cherche.current === tel) { setCatalogue(lu.catalogue); montrer(lu.client); }
  };
  const telInitial = source?.telephone ?? "";
  useEffect(() => {
    if (!telInitial) return;
    let annule = false;
    cherche.current = telInitial;
    (async () => {
      const lu = await lireClient(telInitial);
      if (!annule && cherche.current === telInitial) { setCatalogue(lu.catalogue); montrer(lu.client); }
    })();
    return () => { annule = true; };
  }, [telInitial, montrer]);

  const heureLue = lireHeure(heure);
  const svc = heureLue ? serviceDe(heureLue) : svcChoisi;
  const aujourdhui = getParisDate(), demain = decalerJour(aujourdhui, 1);
  const telValide = !!normaliserTelephone(telephone);

  // Prévenir sans bloquer : c'est l'équipe qui décide de prendre une table de plus
  // Seule la semaine à l'écran est chargée : pour une autre date, on ne sait pas ce qui est déjà pris
  const connu = charge && semaine.includes(date);
  const pris = useMemo(() => (connu ? couvertsParCreneau(duJour, date, resa?.id) : new Map<string, number>()), [connu, duJour, date, resa]);
  // Durée prévue de la table, selon le créneau et la taille du groupe
  const tablePrevue = useMemo(() => {
    if (!heureLue || !svc || typeof couverts !== "number" || couverts < 1) return null;
    const m = reglesCreneau(date, svc, heureLue, reglages).durees[trancheDe(couverts)];
    return { fin: finPrevue(heureLue, m), duree: dureeTexte(m) };
  }, [heureLue, svc, couverts, date, reglages]);
  const alertes = useMemo(() => {
    const liste: string[] = [];
    if (!svc || !compte({ statut })) return liste;
    const regles = reglesDu(date, svc, reglages);
    if (!regles.ouvert) liste.push(`Le restaurant n'est pas ouvert à ce moment-là : ${regles.motif}.`);
    else if (!passage && heureLue && (heureLue < regles.debut || heureLue > regles.fin)) liste.push(`${heureLue} est en dehors des horaires de réservation ce jour-là (${regles.debut} à ${regles.fin}).`);
    const jardinLa = jardinDu(date, svc, reglages);
    if (zone === "jardin" && !jardinLa.ouvert) liste.push(`Le jardin est fermé ce jour-là sur ce service : ${jardinLa.motif}.`);
    if (zone && svc && reglages.enLigne.zones[svc][zone] === "fermee") liste.push(`${LIBELLE_ZONE[zone]} : zone fermée sur le ${LIBELLE_SERVICE[svc].toLowerCase()} (réglage « Zones par service »).`);
    if (typeof couverts !== "number") return liste;
    if (reglages.groupeMax != null && couverts > reglages.groupeMax) liste.push(`Groupe de ${couverts} : au-delà de ${reglages.groupeMax} couverts, à valider avec un responsable.`);
    const creneau = heureLue ? reglesCreneau(date, svc, heureLue, reglages) : null;
    if (creneau?.maxResa != null && couverts > creneau.maxResa && !passage) liste.push(`${couverts} couverts : ce créneau est prévu pour ${creneau.maxResa} au plus par réservation.`);
    if (!connu) return liste;
    if (heureLue && creneau?.maxCouverts != null) {
      const surCreneau = (pris.get(heureLue) ?? 0) + couverts;
      if (surCreneau > creneau.maxCouverts) liste.push(`${surCreneau} couverts arriveraient à ${heureLue}, pour ${creneau.maxCouverts} au plus sur ce créneau.`);
    }
    const autres = duJour.filter((r) => r.jour === date && r.id !== resa?.id);
    const t = totalService(autres, svc);
    const ou = zoneComptee(zone || null, capacites), z = occupation(t, capacites).find((x) => x.zone === ou)!;
    const total = z.pris + couverts;
    if (z.places != null && total > z.places) liste.push(`Avec cette réservation, le ${LIBELLE_SERVICE[svc].toLowerCase()} passe à ${total} couverts ${OU_ZONE[ou]} pour ${z.places} places.`);
    return liste;
  }, [svc, couverts, statut, duJour, date, resa, zone, capacites, reglages, heureLue, pris, connu, passage]);

  // Les tables du plan pour la zone choisie (toutes si aucune), et celles déjà prises sur ce service par d'autres
  const tablesPlan = useMemo(() => toutesTables(plan), [plan]);
  const tablesZone = useMemo(() => tablesPlan.filter((t) => !zone || t.zone === zone).sort((a, b) => a.nom.localeCompare(b.nom, "fr", { numeric: true })), [tablesPlan, zone]);
  // Avec une heure et des couverts, une table est prise si une autre réservation l'occupe pendant ce temps de table ;
  // sinon on ne sait dire que « déjà réservée sur ce service »
  const pour = useMemo(() => (svc && heureLue && typeof couverts === "number" && couverts > 0 ? { jour: date, service: svc, heure: heureLue, couverts } : null), [svc, heureLue, couverts, date]);
  // Une réservation annulée, pas venue, en liste d'attente ou terminée n'occupe pas de table : ni proposition ni alerte
  const occupe = compte({ statut }) && statut !== "terminee";
  const tablesPrises = useMemo(() => {
    // Jour pas encore chargé : on ne sait rien de ses tables
    if (!connu || !occupe) return new Map<string, Reservation[]>();
    if (pour) return tablesPrisesA(duJour, pour, reglages, resa?.id, { jour: aujourdhui, heure: maintenant() });
    return svc ? occupationTables(duJour.filter((r) => r.id !== resa?.id), date, svc) : new Map<string, Reservation[]>();
  }, [connu, occupe, pour, duJour, resa, date, svc, reglages, aujourdhui]);
  // Les tables préférées du client reconnu par son numéro passent d'abord, dans son ordre
  const preferees = client?.tables_preferees;
  const proposition = useMemo(() => (connu && occupe && pour ? proposerTables(plan, duJour, pour, reglages, { zone, sauf: resa?.id, maintenant: { jour: aujourdhui, heure: maintenant() }, preferees }) : null), [connu, occupe, pour, plan, duJour, reglages, zone, resa, aujourdhui, preferees]);
  const choisies = tablesDe(table).map(cleNom);
  const inconnues = tablesInconnues(table, plan);
  const bloquees = tablesPlan.filter((t) => t.bloquee && choisies.includes(cleNom(t.nom))).map((t) => t.nom);
  const basculerTable = (nom: string) => {
    const actuelles = tablesDe(table);
    const reste = actuelles.filter((n) => cleNom(n) !== cleNom(nom));
    setTable(ecrireTables(reste.length === actuelles.length ? [...actuelles, nom] : reste));
    if (!zone) { const t = tablesPlan.find((x) => x.nom === nom); if (t && reste.length === actuelles.length) setZone(t.zone); }
  };

  // La ligne « E-mail de confirmation » : à la création seulement, quand le réglage est actif, qu'une adresse est saisie et
  // que le serveur écrirait bien au client (même règle que doitConfirmer : pas de client de passage, pas de date passée)
  /** Ce qui a été envoyé au client et ce qu'il a fait depuis son lien, en clair */
  const suivi = (resa?.journal ?? []).flatMap((l) => { const texte = journalEnClair(l); return texte ? [{ texte, rate: l.issue === "non_envoye" }] : []; });
  const courrielPropose = !resa && !passage && doitConfirmer({ emailsActifs: reglages.enLigne.emails, email, origine, statutApres: statut, jour: date, heure: heureLue, maintenant: { jour: aujourdhui, heure: heureActuelle } });
  // Une adresse reprise (de la fiche du client, ou de la réservation copiée) n'a pas été dictée pour cette réservation-ci
  const adresseCopiee = modele?.id != null && !!modele.email && email === modele.email;
  const adresseReprise = (emailFiche !== "" && email === emailFiche) || adresseCopiee;
  const avecCourriel = courrielChoisi ?? !adresseReprise;
  // Un client de passage n'a rien à fournir
  const sansExigence = estPassage(origine, statut);
  const exige = { prenom: reglages.obligatoires.prenom && !sansExigence, telephone: reglages.obligatoires.telephone && !sansExigence, email: reglages.obligatoires.email && !sansExigence, prisPar: reglages.obligatoires.prisPar && !sansExigence };
  // Le nom déjà noté reste proposé même si la personne a quitté l'équipe
  const choixEquipe = prisPar && !equipe.includes(prisPar) ? [...equipe, prisPar] : equipe;

  const enregistrer = async () => {
    if (depassee) { setErreur(ERREUR_FICHE_DEPASSEE); return; }
    if (dateAChoisir) { setErreur("Choisissez la date de cette nouvelle réservation."); return; }
    if (!heureLue) { setErreur("Choisissez une heure."); return; }
    if (typeof couverts !== "number" || couverts < 1) { setErreur("Indiquez le nombre de couverts."); return; }
    if (!nom.trim()) { setErreur("Le nom est obligatoire."); return; }
    if (telephone.trim() && !telValide) { setErreur("Le numéro de téléphone n'est pas reconnu."); return; }
    // Un numéro crée ou retrouve une fiche client : elle ne doit pas s'appeler « Client de passage »
    if (telValide && nom.trim() === PASSAGE) { setErreur("Avec un numéro, indiquez le nom du client : il sera gardé dans le fichier clients."); return; }
    // Création : tout ce qui est exigé. Modification : contrôlé plus bas, sur ce qui change seulement
    const saisis = { prenom: prenom.trim(), telephone: telephone.trim(), email: email.trim(), pris_par: prisPar.trim() };
    const manque = resa ? null : champManquant(saisis, reglages.obligatoires, sansExigence);
    if (manque) { setErreur(manque); return; }
    setEnvoi(true); setErreur(null);
    const corps: Record<string, unknown> = { jour: date, heure: heureLue, couverts, nom, prenom, civilite, pris_par: prisPar, jardin_souhaite: jardin, telephone, email, zone, table_label: table, notes, origine, statut };
    if (telValide && noteClient !== null && noteClient !== (client?.notes ?? "")) corps.note_client = noteClient;
    if (courrielPropose && !avecCourriel) corps.sans_courriel = true;
    if (resa) {
      // Seulement ce qui a changé depuis l'ouverture de la fiche : elle a pu rester ouverte pendant qu'un autre poste notait l'arrivée
      const lue = ouverte ?? resa;
      const depart: Record<string, unknown> = { jour: lue.jour, heure: lue.heure, couverts: lue.couverts, nom: lue.nom, prenom: lue.prenom ?? "", civilite: lue.civilite, pris_par: lue.pris_par ?? "", jardin_souhaite: lue.jardin_souhaite ?? false, telephone: afficherTelephone(lue.telephone), email: lue.email ?? "", zone: lue.zone, table_label: lue.table_label ?? "", notes: lue.notes ?? "", origine: lue.origine, statut: lue.statut };
      for (const cle of Object.keys(depart)) {
        const v = corps[cle];
        if ((typeof v === "string" ? v.trim() : v) === depart[cle]) delete corps[cle];
      }
      if (Object.keys(corps).length === 0) { setEnvoi(false); fermer(); return; }
      // Une fiche ancienne sans « prise par » reste modifiable : seul un champ exigé qu'on vide est refusé
      const touches = Object.fromEntries(Object.entries(saisis).filter(([c]) => c in corps));
      const vide = champManquant(touches, reglages.obligatoires, estPassage(resa.origine, resa.statut) && origine === "sur_place", true);
      if (vide) { setEnvoi(false); setErreur(vide); return; }
      corps.id = resa.id;
      // L'état que la fiche affichait : s'il a changé entre-temps, le serveur refuse au lieu d'écraser
      if ("statut" in corps) corps.statut_avant = lue.statut;
    }
    const res = await fetchApi("/api/reservations", { method: resa ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) }).catch(() => null);
    setEnvoi(false);
    if (res?.status === 409) { setErreur("Cette réservation vient de changer pendant que la fiche était ouverte. Fermez la fiche et rouvrez-la."); relire(); return; }
    if (!res || !res.ok) { setErreur(res ? await lireErreur(res) : "Connexion perdue : la réservation n'est pas enregistrée."); return; }
    const ecrite = (await res.json()) as Ecrite;
    enregistree(ecrite.reservation, undefined, ecrite.courriel);
  };

  const supprimer = async () => {
    if (!resa) return;
    setEnvoi(true);
    const res = await fetchApi(`/api/reservations?id=${resa.id}`, { method: "DELETE" }).catch(() => null);
    setEnvoi(false);
    if (!res || !res.ok) { setErreur(res ? await lireErreur(res) : "Connexion perdue : la réservation n'est pas supprimée."); return; }
    enregistree(null, resa.id);
  };

  const large: CSSProperties = { ...CHAMP, width: "100%" };
  const deuxColonnes: CSSProperties = { display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 12 };
  const rangee: CSSProperties = { display: "flex", flexWrap: "wrap", gap: 6 };

  return (
    <VoletDroit titre={resa ? resa.nom : passage ? "Client de passage" : "Nouvelle réservation"} sousTitre={resa ? `${jourCourt(resa.jour)} à ${resa.heure}` : modele ? `${modele.id == null ? "Pour" : "Copie de la réservation de"} ${nomComplet(modele)} : la date, l'heure et la table sont à choisir` : passage ? "Installé tout de suite, sans réservation" : "Prise au téléphone ou sur place"} onFermer={fermer} largeur={520}
      pied={aSupprimer ? (
        <>
          <span style={{ fontSize: 13, color: MUTED, flex: 1 }}>Supprimer cette réservation ?</span>
          <button type="button" style={BTN} onClick={() => setASupprimer(false)}>Non</button>
          <button type="button" style={plein(MAUVAIS)} disabled={envoi} onClick={supprimer}>Supprimer</button>
        </>
      ) : (
        <>
          {resa && <button type="button" style={{ ...BTN, border: "none", background: "transparent", color: MAUVAIS, padding: "6px 4px" }} onClick={() => setASupprimer(true)}>Supprimer</button>}
          <span style={{ flex: 1 }} />
          <button type="button" style={BTN} onClick={fermer}>Fermer</button>
          <button type="button" style={{ ...PRINCIPAL, opacity: envoi || depassee ? 0.6 : 1 }} disabled={envoi || depassee} onClick={enregistrer}>{envoi ? "Enregistrement…" : "Enregistrer"}</button>
        </>
      )}>
      <div style={{ display: "grid", gap: 16 }}>
        <div>
          <span style={ETIQUETTE}>Nombre de couverts</span>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(5, minmax(0, 1fr))", gap: 6 }}>
            {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => (
              <button key={n} type="button" style={{ ...filtre(!autreNombre && couverts === n), ...GROS }} onClick={() => { setCouverts(n); setAutreNombre(false); }}>{n}</button>
            ))}
            <button type="button" style={{ ...filtre(autreNombre), ...GROS }} aria-label="Plus de 9 couverts" onClick={() => { setAutreNombre(true); if (typeof couverts !== "number" || couverts < 10) setCouverts(10); }}>+</button>
          </div>
          {autreNombre && <div style={{ marginTop: 8 }}><StepperInput value={couverts} onChange={setCouverts} step={1} min={1} max={200} placeholder="10" /></div>}
        </div>

        {!passage && (
          <div>
            <span style={ETIQUETTE}>Date</span>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 6 }}>
              <button type="button" style={{ ...filtre(!dateAChoisir && !autreDate && date === aujourdhui), ...GROS }} onClick={() => { choisirDate(aujourdhui); setAutreDate(false); }}>Aujourd&apos;hui</button>
              <button type="button" style={{ ...filtre(!dateAChoisir && !autreDate && date === demain), ...GROS }} onClick={() => { choisirDate(demain); setAutreDate(false); }}>Demain</button>
              <button type="button" style={{ ...filtre(autreDate || (date !== aujourdhui && date !== demain)), ...GROS }} onClick={() => setAutreDate(true)}>
                {date !== aujourdhui && date !== demain ? new Date(`${date}T12:00:00`).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" }) : "Autre"}
              </button>
            </div>
            {(autreDate || (date !== aujourdhui && date !== demain)) && <input type="date" value={dateAChoisir ? "" : date} onChange={(e) => { if (e.target.value) choisirDate(e.target.value); }} style={{ ...large, marginTop: 8 }} aria-label="Date de la réservation" />}
            {dateAChoisir && <div style={{ color: MUTED, fontSize: 13, marginTop: 8 }}>Choisissez la date : les horaires et les tables libres s&apos;afficheront ensuite.</div>}
          </div>
        )}

        {!passage && !dateAChoisir && (
          <div>
            <span style={ETIQUETTE}>Service</span>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 6 }}>
              {SERVICES.map((s) => {
                const o = reglesDu(date, s, reglages), t = connu ? occupation(totalService(duJour.filter((r) => r.jour === date && r.id !== resa?.id), s), capacites) : null;
                return (
                  <button key={s} type="button" style={{ ...filtre(svc === s), ...GROS, display: "grid", justifyItems: "center", lineHeight: 1.25 }}
                    onClick={() => { setSvcChoisi(s); if (heureLue && serviceDe(heureLue) !== s) setHeure(""); }}>
                    <span>{LIBELLE_SERVICE[s]}</span>
                    <span style={{ fontSize: 11, fontWeight: 600, color: o.ouvert ? MUTED : MAUVAIS }}>
                      {!o.ouvert ? "Fermé" : t ? t.map((z) => texteZone(z, jardinDu(date, s, reglages))).filter(Boolean).join(" · ") : o.exception ? "Horaires particuliers" : ""}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {!dateAChoisir && (
        <div>
          <span style={ETIQUETTE}>{passage ? "Heure d'arrivée" : "Horaire"}</span>
          <div style={{ display: "grid", gap: 8 }}>
            {!passage && svc && (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(84px, 1fr))", gap: 6 }}>
                {creneaux(svc, reglages, date).map((c) => {
                  const n = pris.get(c) ?? 0, max = reglesCreneau(date, svc, c, reglages).maxCouverts, complet = max != null && n >= max;
                  return (
                    <button key={c} type="button" style={{ ...filtre(heureLue === c), padding: "6px 4px", fontVariantNumeric: "tabular-nums", display: "grid", justifyItems: "center", lineHeight: 1.25 }} onClick={() => setHeure(c)}>
                      <span style={{ fontSize: 14 }}>{c}</span>
                      {connu && <span style={{ fontSize: 11, fontWeight: 600, color: complet ? MAUVAIS : n > 0 ? MUTED : FAIBLE }}>{max != null ? `${n} / ${max}` : n > 0 ? `${n} couv.` : "libre"}</span>}
                    </button>
                  );
                })}
              </div>
            )}
            {!passage && !svc && <span style={{ fontSize: 13, color: MUTED }}>Choisissez le service pour voir les horaires.</span>}
            {!connu && !passage && <span style={{ fontSize: 12.5, color: MUTED }}>Les couverts déjà pris ne s&apos;affichent que pour la semaine à l&apos;écran : vérifiez le cahier de ce jour-là avant de confirmer.</span>}
            <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: MUTED }}>{passage ? "" : "Autre heure"}
              <input type="time" value={heureLue ?? ""} onChange={(e) => setHeure(e.target.value)} style={{ ...CHAMP, width: 130 }} aria-label="Heure" />
            </label>
            {tablePrevue && <span style={{ fontSize: 13, color: MUTED }}>Table prévue jusqu&apos;à <b style={{ color: SOMBRE }}>{tablePrevue.fin}</b> ({tablePrevue.duree}).</span>}
          </div>
        </div>
        )}

        <div style={deuxColonnes}>
          <label><span style={ETIQUETTE}>Téléphone{exige.telephone ? " *" : ""}</span>
            <input type="tel" inputMode="tel" autoComplete="off" value={telephone} placeholder="06 12 34 56 78" style={large}
              onChange={(e) => { setTelephone(e.target.value); if (normaliserTelephone(e.target.value)) void chercher(e.target.value); }} onBlur={() => void chercher(telephone)} />
          </label>
          <label><span style={ETIQUETTE}>Nom *</span><input value={nom} onChange={(e) => setNom(e.target.value)} autoComplete="off" style={large} /></label>
        </div>

        <div style={deuxColonnes}>
          <label><span style={ETIQUETTE}>Prénom{exige.prenom ? " *" : ""}</span><input value={prenom} onChange={(e) => setPrenom(e.target.value)} autoComplete="off" style={large} /></label>
          <div>
            <span style={ETIQUETTE}>Civilité</span>
            <div style={rangee}>{CIVILITES.map((c) => <button key={c} type="button" style={filtre(civilite === c)} onClick={() => setCivilite(civilite === c ? null : c)}>{LIBELLE_CIVILITE[c]}</button>)}</div>
          </div>
        </div>

        {client?.bloque && (
          <div role="alert" style={{ ...message(MAUVAIS), display: "grid", gap: 2 }}>
            <b style={{ color: MAUVAIS }}>Client bloqué</b>
            <span>Ce numéro était bloqué dans l&apos;ancien outil de réservation. Vous pouvez quand même enregistrer la réservation.</span>
          </div>
        )}
        {client && <ResumeClient client={client} catalogue={catalogue} />}
        {client && (client.plats_habituels ?? []).length > 0 && (
          <details style={{ ...CADRE, padding: "0 14px" }}>
            <summary style={{ cursor: "pointer", fontSize: 13.5, fontWeight: 600, padding: "12px 0" }}>Ses plats habituels ({(client.plats_habituels ?? []).length})</summary>
            <div style={{ paddingBottom: 12 }}><ListePlats plats={client.plats_habituels ?? []} carteLue={client.carte_lue} /></div>
          </details>
        )}

        <label><span style={ETIQUETTE}>E-mail{exige.email ? " *" : ""}</span><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" style={large} /></label>

        {courrielPropose && (
          <div>
            <span style={ETIQUETTE}>E-mail de confirmation</span>
            <div style={rangee}>
              <button type="button" aria-pressed={avecCourriel} style={filtre(avecCourriel)} onClick={() => setCourrielChoisi(true)}>Oui</button>
              <button type="button" aria-pressed={!avecCourriel} style={filtre(!avecCourriel)} onClick={() => setCourrielChoisi(false)}>Non</button>
            </div>
            <div style={{ color: MUTED, fontSize: 12.5, marginTop: 4 }}>
              {avecCourriel ? "Le client reçoit sa confirmation à cette adresse à l'enregistrement."
                : courrielChoisi === null ? `Adresse reprise de ${adresseCopiee ? "la réservation copiée" : "la fiche du client"} : aucun e-mail ne part, sauf si vous choisissez Oui.`
                : "Aucun e-mail ne part pour cette réservation."}
            </div>
          </div>
        )}

        {/* Jardin fermé par le réglage ou hors saison : la météo n'y changera rien, la question ne se pose pas (comme sur le site).
            Pluie annoncée : elle reste, la prévision peut changer. Un souhait déjà noté reste visible, pour pouvoir le retirer. */}
        {(jardin || !svc || !(["ferme", "hors_saison"] as string[]).includes(jardinDu(date, svc, reglages).raison)) && (
        <div>
          <span style={ETIQUETTE}>Installation au jardin si la météo le permet ?</span>
          <div style={rangee}>
            <button type="button" style={filtre(jardin)} onClick={() => setJardin(true)}>Oui</button>
            <button type="button" style={filtre(!jardin)} onClick={() => setJardin(false)}>Non</button>
          </div>
        </div>
        )}

        <div style={deuxColonnes}>
          <div>
            <span style={ETIQUETTE}>Zone</span>
            <div style={rangee}>{ZONES.map((z) => <button key={z} type="button" style={filtre(zone === z)} onClick={() => setZone(zone === z ? null : z)}>{LIBELLE_ZONE[z]}</button>)}</div>
          </div>
          <label><span style={ETIQUETTE}>Table</span><input value={table} onChange={(e) => setTable(e.target.value)} placeholder="Numéro" maxLength={200} style={large} /></label>
        </div>
        {client && (preferees ?? []).length > 0 && (
          <div role="group" aria-label="Tables préférées du client" style={{ display: "grid", gap: 6 }}>
            <span style={{ fontSize: 13, color: MUTED }}>Ses tables préférées, dans l&apos;ordre :</span>
            <div style={rangee}>
              {(preferees ?? []).map((nomTable, i) => {
                const t = tablesPlan.find((x) => cleNom(x.nom) === cleNom(nomTable)), choisie = choisies.includes(cleNom(nomTable)), prise = tablesPrises.get(cleNom(nomTable));
                const suite = !t ? "plus dans le plan" : prise ? `prise à ${prise[0].heure}` : t.bloquee ? "bloquée" : `${LIBELLE_ZONE[t.zone].toLowerCase()}, ${t.max} p`;
                return (
                  <button key={nomTable} type="button" disabled={!t} aria-pressed={choisie} style={{ ...filtre(choisie), minHeight: 40, opacity: !t || (prise && !choisie) ? 0.5 : 1 }}
                    // Ce sont des choix, l'un ou l'autre : la table touchée remplace celle qui était posée, et la zone suit.
                    // Déjà posée, elle seule s'en va : une table réunie avec elle reste
                    onClick={() => { if (!t) return; if (choisie) basculerTable(t.nom); else { setTable(t.nom); setZone(t.zone); } }}>
                    <span style={{ color: MUTED, fontWeight: 400 }}>{i + 1}.</span> <b>{nomTable}</b> <span style={{ color: MUTED, fontWeight: 400 }}>{suite}</span>
                  </button>
                );
              })}
            </div>
          </div>
        )}
        {table.trim() === "" && proposition && (
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", fontSize: 13 }}>
            <span style={{ color: MUTED }}>Table libre à cette heure :</span>
            <button type="button" style={filtre(false)} onClick={() => { setTable(ecrireTables(proposition.tables)); if (!zone) setZone(proposition.zone); }}>
              <b>{ecrireTables(proposition.tables)}</b> <span style={{ color: MUTED, fontWeight: 400 }}>{LIBELLE_ZONE[proposition.zone]}{proposition.preferee ? ` · ${LIBELLE_TABLE_PREFEREE}` : ""} · placer</span>
            </button>
          </div>
        )}
        {connu && occupe && table.trim() === "" && pour && !proposition && tablesPlan.length > 0 && <div style={{ color: ATTENTION, fontSize: 12.5 }}>Aucune table libre{zone ? ` ${LIBELLE_ZONE[zone].toLowerCase()}` : ""} pour {pour.couverts} à cette heure.</div>}
        {pour && tablesDe(table).filter((n) => tablesPrises.has(cleNom(n))).map((n) => (
          <div key={n} style={{ color: ATTENTION, fontSize: 12.5 }}>La table {n} est déjà prise à {tablesPrises.get(cleNom(n))!.map((r) => `${r.heure} (${r.nom})`).join(", ")}.</div>
        ))}
        {pour && (placesDes(tablesDe(table), plan) ?? Infinity) < pour.couverts && <div style={{ color: ATTENTION, fontSize: 12.5 }}>{placesDes(tablesDe(table), plan)} places pour {pour.couverts} couverts.</div>}
        {bloquees.length > 0 && <div style={{ color: ATTENTION, fontSize: 12.5 }}>{bloquees.length > 1 ? `Les tables ${bloquees.join(", ")} sont bloquées` : `La table ${bloquees[0]} est bloquée`} dans le plan de salle : elle{bloquees.length > 1 ? "s ne sont" : " n'est"} jamais proposée{bloquees.length > 1 ? "s" : ""} d&apos;office. Vous pouvez quand même y placer cette réservation.</div>}
        {inconnues.length > 0 && <div style={{ color: ATTENTION, fontSize: 12.5 }}>{inconnues.join(", ")} : pas dans le plan de salle. Pour réunir des tables, séparez-les par +.</div>}

        {tablesZone.length > 0 && (
          <div>
            <span style={ETIQUETTE}>Tables {zone ? LIBELLE_ZONE[zone].toLowerCase() : ""}{svc ? ` · ${LIBELLE_SERVICE[svc].toLowerCase()}` : ""}</span>
            <div style={rangee}>
              {tablesZone.map((t) => {
                const choisie = choisies.includes(cleNom(t.nom)), prise = tablesPrises.get(cleNom(t.nom));
                return (
                  <button key={t.id} type="button" title={prise ? `Déjà prise à ${prise.map((r) => r.heure).join(", ")}` : t.bloquee ? "Table bloquée dans le plan de salle" : undefined}
                    style={{ ...filtre(choisie), opacity: prise && !choisie ? 0.5 : 1, minWidth: 54, ...(t.bloquee ? { borderStyle: "dashed", color: choisie ? SOMBRE : FAIBLE } : {}) }} onClick={() => basculerTable(t.nom)}>
                    <b>{t.nom}</b> <span style={{ color: t.bloquee ? FAIBLE : MUTED, fontWeight: 400 }}>{t.max} p{prise ? ` · ${prise[0].heure}` : t.bloquee ? " · bloquée" : ""}</span>
                  </button>
                );
              })}
            </div>
            <div style={{ color: MUTED, fontSize: 12.5, marginTop: 4 }}>Plusieurs tables peuvent être réunies. Une table grisée est prise pendant le temps de table de cette réservation.{tablesZone.some((t) => t.bloquee) ? " Une table en pointillé est bloquée dans le plan de salle." : ""}</div>
          </div>
        )}

        <label><span style={ETIQUETTE}>Prise par{exige.prisPar ? " *" : ""}</span>
          {equipe.length > 0 && !autreNom ? (
            <select value={prisPar} onChange={(e) => { if (e.target.value === "__autre") { setAutreNom(true); setPrisPar(""); } else setPrisPar(e.target.value); }} style={large}>
              <option value="">Choisir…</option>
              {choixEquipe.map((p) => <option key={p} value={p}>{p}</option>)}
              <option value="__autre">Autre…</option>
            </select>
          ) : <input value={prisPar} onChange={(e) => setPrisPar(e.target.value)} placeholder="Votre prénom" autoComplete="off" style={large} />}
        </label>

        <label><span style={ETIQUETTE}>Note pour cette réservation</span>
          <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder="Anniversaire, chaise haute, poussette…" style={{ ...large, height: "auto", resize: "vertical" }} />
        </label>

        {telValide && (
          <label><span style={ETIQUETTE}>Note sur le client</span>
            <textarea value={noteClient ?? ""} onChange={(e) => setNoteClient(e.target.value)} rows={2} placeholder="Ce qu'il est bon de savoir pour ses prochaines venues" style={{ ...large, height: "auto", resize: "vertical" }} />
          </label>
        )}

        <div>
          <span style={ETIQUETTE}>Prise</span>
          <div style={rangee}>{ORIGINES.filter((o) => o !== "en_ligne" || origine === "en_ligne").map((o) => <button key={o} type="button" style={filtre(origine === o)} onClick={() => setOrigine(o)}>{LIBELLE_ORIGINE[o]}</button>)}</div>
        </div>

        {resa && (
          <div>
            <span style={ETIQUETTE}>État</span>
            <div style={rangee}>{STATUTS.map((s) => <button key={s} type="button" style={filtre(statut === s)} onClick={() => setStatut(s)}>{LIBELLE_STATUT[s]}</button>)}</div>
          </div>
        )}

        {resa && !estPassage(resa.origine, resa.statut) && (
          <EchangesClient resa={resa} reglages={reglages} lienSuivi={lienSuivi} maintenant={{ jour: aujourdhui, heure: heureActuelle }}
            ouvrirMessage={() => echanger("message")} ouvrirHoraire={() => echanger("horaire")} retirer={() => echanger("retirer")} />
        )}

        {suivi.length > 0 && (
          <div>
            <span style={ETIQUETTE}>Suivi</span>
            <div style={{ display: "grid", gap: 3, fontSize: 13 }}>
              {suivi.map((l, i) => <div key={i} style={{ color: l.rate ? ATTENTION : SOMBRE }}>{l.texte}</div>)}
            </div>
          </div>
        )}

        {alertes.map((a) => <div key={a} style={message(ATTENTION)}>{a}</div>)}
        {depassee && <div role="alert" style={message(MAUVAIS)}>{ERREUR_FICHE_DEPASSEE}</div>}
        {erreur && erreur !== ERREUR_FICHE_DEPASSEE && <div style={message(MAUVAIS)}>{erreur}</div>}
      </div>
    </VoletDroit>
  );
}
