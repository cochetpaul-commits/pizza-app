"use client";

import React, { useCallback, useEffect, useId, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ACCENT, ATTENTION, BORD, BORD_LIGNE, BTN, CADRE, CHAMP, FAIBLE, INFO, MAUVAIS, MUTED, OCRE_FONCE, OSWALD, SOMBRE, pastille, surligne } from "@/components/ui/charte";
import { LIBELLE_TABLE_PREFEREE, cleNom, couvertsPresents, ecrireTables, occupationTables, tablesDe, tablesInconnues, tablesPrises as tablesPrisesA, toutesTables, type PlanSalle as Plan, type TableSituee } from "@/lib/reservationsPlan";
import { OU_ZONE, attribuerTables, motifSansTable, occupeUneTable, phraseHorsZone, phrasePlaces, phraseTouchee, phrasesHorsHeures, tablesHorsZone, tropPetit } from "@/lib/reservationsPlacement";
import { plagesEnClair, plagesOuvertes, tableOuverte } from "@/lib/reservationsHeures";
import { useLargeurMin } from "@/hooks/useBureau";
import { fetchApi } from "@/lib/fetchApi";
import { getParisDate } from "@/lib/dateHelpers";
import { doitConfirmer } from "@/lib/reservationsPublic";
import { ERREUR_FICHE_DEPASSEE, ficheDepassee } from "@/lib/reservationsEchanges";
import { LIBELLE_TEINTE, type CatalogueEtiquettes, type TeinteEtiquette } from "@/lib/reservationsEtiquettes";
import { MAX_ETIQUETTES_RESA, adresseRemplacee, limiteEnParis, limiteOption, limiteParDefaut, type AccordsPrise } from "@/lib/reservationsPrise";
import { AccordsClient, ChoixCouleur, EtiquettesResa } from "@/components/reservations/Reperes";
import { SelecteurEtiquettes } from "@/components/reservations/SelecteurEtiquettes";
import { adresseApresNumero, adresseDuChoix, texteProposition, type ClientPropose } from "@/lib/reservationsFichier";
import { usePropositions } from "@/components/reservations/PropositionsClient";
import { ListePlats } from "@/components/reservations/PreferencesClient";
import { ETIQUETTE, ETIQUETTES_MASQUEES, Fenetre, LIBELLE_SERVICE, PRINCIPAL, ResumeClient, SERVICES, lireClient, lireErreur, maintenant, message, plein, type ClientConnu } from "@/components/reservations/commun";
import { EchangesClient } from "@/components/reservations/FenetresEchanges";
import {
  ATTENDUS, CIVILITES, LIBELLE_CIVILITE, LIBELLE_ORIGINE, LIBELLE_STATUT, LIBELLE_ZONE, ORIGINES, STATUTS, ZONES, afficherTelephone, champManquant, compte, couvertsParCreneau, creneauEnCours, creneaux, decalerJour,
  dureeTexte, estPassage, finPrevue, jardinDu, journalEnClair, lireHeure, nomComplet, normaliserTelephone, occupation, ouEnBref, placesOuvertes, prenomDeFiche, reglesCreneau, reglesDu, remplissage, resumeReservation, sansPrevisionsPassees,
  semaineDe, serviceDe, sousOption, texteZone, totalService, trancheDe, zoneComptee,
  type Capacites, type CiviliteResa, type OrigineResa, type PrevisionsJardin, type ReglagesResa, type Remplissage, type Reservation, type ServiceResa, type StatutResa, type ZoneResa,
  jourFerme,
} from "@/lib/reservations";
import { absenceAvant } from "@/lib/reservationsAbsence";
import { decalerMois } from "@/lib/reservationsCahier";
import { CalendrierMois } from "@/components/reservations/CalendrierMois";

/**
 * La fiche d'une réservation (sortie du cahier et refaite le 24/12/2026 à la demande de Paul). Tout l'écran sur
 * téléphone, grande fenêtre ailleurs ; le bouton principal reste collé en bas, au-dessus du clavier.
 * - Nouvelle réservation : deux temps. « Quand » (couverts, date, service, zone, horaires avec leur remplissage), puis
 *   « Qui et où » (numéro d'abord, client reconnu, table, détails). Un résumé reste en haut et ramène au premier temps ;
 *   rien ne se perd en allant de l'un à l'autre. À partir de 1000 px de large, les deux temps sont côte à côte.
 * - Modifier, ou client de passage : tout est sur la même page, sans parcours.
 * Les accords du client (e-mails, SMS) se demandent dans « Qui » et s'écrivent sur sa fiche, seulement si l'équipe a touché
 * la case. « Repères » : étiquettes, couleur et option de la réservation, « bientôt disponible » tant que la base ne les porte pas.
 * Les options rares sont des lignes repliées qui montrent leur valeur (`Ligne`). Le cahier prévient, il ne bloque pas :
 * un créneau plein se choisit quand même. Rien n'est enregistré avant le bouton du bas.
 * À la création, la table s'attribue seule (reservationsPlacement.ts) et suit l'heure, les couverts, la zone et le client,
 * jusqu'à ce que l'équipe en choisisse une ou demande « Sans table pour l'instant ». Seule chose qui bloque : une table
 * choisie trop petite, sauf « Placer quand même ». En modification, rien ne se déplace d'office.
 */
const PASSAGE = "Client de passage";
/**
 * Le nom interne du champ Numéro. Sur un champ de type « tel », ou nommé téléphone, l'iPhone propose et remplit le numéro
 * de la personne qui le tient, donc de l'employé, même avec autocomplete="off". Un champ de texte nommé comme une recherche
 * n'est pas pris pour ses coordonnées ; `inputMode="tel"` garde le clavier des chiffres.
 */
const CHAMP_NUMERO = "search-numero";

/** Ce que le serveur dit de l'e-mail de confirmation après une écriture ; « aucun » : rien n'était à envoyer */
export type Courriel = "envoye" | "non_envoye" | "aucun";
export type Ecrite = { reservation: Reservation; courriel?: Courriel; /** Les accords du client n'ont pas pu être notés : la phrase à montrer ; null si tout est noté */ accords?: string | null; /** Création avec une table attribuée d'office : celle que le serveur a retenue ; null sinon */ attribution?: { table_label: string | null; zone: ZoneResa | null } | null };
/** Ce que le cahier dit de la table retenue après l'enregistrement ; `alerte` : pas celle que la fiche montrait, ou aucune */
export type AvisPlace = { texte: string; alerte: boolean };

/**
 * Ce qu'une nouvelle fiche reprend : une réservation copiée (« Dupliquer »), ou un client seul (« Nouvelle réservation »
 * sur sa fiche : `id` et `couverts` sont alors null). Jamais la date, l'heure, la zone ni la table.
 */
export type Modele = Pick<Reservation, "nom" | "prenom" | "prenom_fiche" | "civilite" | "telephone" | "email" | "notes"> & { id: string | null; couverts: number | null };
export const modeleClient = (c: ClientConnu): Modele => ({
  id: null, couverts: null, nom: c.nom, prenom: c.prenom ?? null, civilite: (CIVILITES as string[]).includes(c.civilite ?? "") ? (c.civilite as CiviliteResa) : null, telephone: c.telephone, email: c.email, notes: null,
});

/* ── Présentation ──────────────────────────────────────── */

/** 16 px au moins : en dessous, l'iPhone agrandit la page quand on touche le champ */
const SAISIE: CSSProperties = { ...CHAMP, width: "100%", height: 48, fontSize: 16, padding: "10px 12px" };
const ZONE_TEXTE: CSSProperties = { ...SAISIE, height: "auto", resize: "vertical", lineHeight: 1.4 };
const AIDE: CSSProperties = { color: MUTED, fontSize: 13, lineHeight: 1.45 };
const RANGEE: CSSProperties = { display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" };
const PILE: CSSProperties = { display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 14, alignContent: "start", minWidth: 0 };
const grille = (n: number): CSSProperties => ({ display: "grid", gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))`, gap: 8 });
/** Un choix à toucher : bord et fond terracotta quand il est pris (le bord en une seule propriété, voir `plein`) */
const choix = (actif: boolean): CSSProperties => ({ ...BTN, border: `1px solid ${actif ? ACCENT : BORD}`, background: actif ? "#f5e9e2" : "#fff", fontWeight: actif ? 700 : 500, fontSize: 15, minHeight: 44, padding: "8px 14px", whiteSpace: "normal" });
const gros = (actif: boolean): CSSProperties => ({ ...choix(actif), minHeight: 56, padding: "8px 6px", fontSize: 16, display: "grid", justifyItems: "center", alignContent: "center", gap: 2, lineHeight: 1.2 });
/** Pour du texte : ATTENTION serait trop pâle à lire */
const COULEUR_REMPLISSAGE: Record<Remplissage, string> = { libre: SOMBRE, presque: OCRE_FONCE, plein: MAUVAIS };
const jourBref = (jour: string) => new Date(`${jour}T12:00:00`).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" });

function Cadre({ titre, id, sansMarge = false, children }: { titre: string; id?: string; /** Des lignes repliables, qui vont d'un bord à l'autre */ sansMarge?: boolean; children: ReactNode }) {
  const idTitre = useId();
  return (
    <section id={id} tabIndex={-1} aria-labelledby={idTitre} style={{ ...CADRE, outline: "none", minWidth: 0 }}>
      <h3 id={idTitre} style={{ fontFamily: OSWALD, fontWeight: 700, fontSize: 15, textTransform: "uppercase", letterSpacing: ".04em", color: SOMBRE, margin: 0, padding: "12px 16px 10px", borderBottom: `1px solid ${BORD_LIGNE}` }}>{titre}</h3>
      <div style={sansMarge ? { marginBottom: -1 } : { ...PILE, gap: 18, padding: "14px 16px 16px" }}>{children}</div>
    </section>
  );
}

/** Une option repliée : son nom, sa valeur, et la saisie dessous quand on la touche */
function Ligne({ titre, valeur, vide = false, ouvert, basculer, encadree = false, children }: { titre: string; valeur: string; /** Rien n'est choisi : la valeur s'écrit en retrait */ vide?: boolean; ouvert: boolean; basculer: () => void; /** Seule dans un cadre à marges : elle porte son propre bord */ encadree?: boolean; children: ReactNode }) {
  const id = useId(), entete = useRef<HTMLButtonElement>(null), etaitOuvert = useRef(ouvert);
  // Le choix fait replie la ligne et retire le bouton touché : le clavier revient sur la ligne, pas en haut de la fenêtre
  useEffect(() => {
    if (etaitOuvert.current && !ouvert && document.activeElement === document.body) entete.current?.focus({ preventScroll: true });
    etaitOuvert.current = ouvert;
  }, [ouvert]);
  return (
    <div style={encadree ? { border: `1px solid ${BORD}`, borderRadius: 10, overflow: "hidden" } : { borderBottom: `1px solid ${BORD_LIGNE}` }}>
      <button ref={entete} type="button" className="barre-sous-categorie" aria-expanded={ouvert} aria-controls={id} onClick={basculer}
        style={{ width: "100%", minHeight: 50, padding: encadree ? "8px 12px" : "8px 16px", border: "none", background: "transparent", font: "inherit", fontSize: 15, color: SOMBRE, display: "flex", alignItems: "center", gap: 12, textAlign: "left", cursor: "pointer" }}>
        <span style={{ fontWeight: 600, flex: "none", maxWidth: "60%" }}>{titre}</span>
        <span style={{ flex: 1, minWidth: 0, textAlign: "right", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: vide ? MUTED : SOMBRE }}>{valeur}</span>
        <span aria-hidden="true" style={{ color: MUTED, fontSize: 20, lineHeight: 1, transform: ouvert ? "rotate(90deg)" : "none" }}>›</span>
      </button>
      <div id={id} style={ouvert ? { ...PILE, gap: 10, padding: encadree ? "2px 12px 12px" : "2px 16px 16px" } : { display: "none" }}>{ouvert && children}</div>
    </div>
  );
}

const Interdit = () => (
  <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" style={{ flex: "none", display: "inline-block", verticalAlign: "-3px" }}><circle cx="8" cy="8" r="6.5" fill="none" stroke={MUTED} strokeWidth="1.6" /><path d="M3.6 12.4 12.4 3.6" stroke={MUTED} strokeWidth="1.6" /></svg>
);

type CreneauVu = { heure: string; arrivent: number; limite: number | null; presents: number; places: number | null; etat: Remplissage; enLigne: boolean };
const pire = (a: Remplissage, b: Remplissage): Remplissage => (a === "plein" || b === "plein" ? "plein" : a === "presque" || b === "presque" ? "presque" : "libre");

/** Un horaire : l'heure à gauche ; à droite les couverts qui arrivent face à la limite du créneau, et ceux déjà à table face aux places */
function TuileHoraire({ c, actif, connu, choisir }: { c: CreneauVu; actif: boolean; /** Faux : on ne sait pas ce qui est pris, rien n'est affiché */ connu: boolean; choisir: () => void }) {
  const mot = !connu || c.etat === "libre" ? "" : c.etat === "plein" ? "plein" : "presque plein";
  const face = (n: number, max: number | null) => (max != null ? `${n} / ${max}` : String(n));
  const compteur = (n: number, max: number | null, nom: string) => (
    <span style={{ display: "grid", justifyItems: "end", lineHeight: 1.2, minWidth: 58 }}>
      <span style={{ fontSize: 14.5, fontWeight: 700, color: COULEUR_REMPLISSAGE[remplissage(n, max)], fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{face(n, max)}</span>
      <span style={{ fontSize: 11.5, fontWeight: 500, color: MUTED }}>{nom}</span>
    </span>
  );
  const dit = [c.heure, connu ? `${c.arrivent} couverts arrivent${c.limite != null ? ` sur ${c.limite}` : ""}, ${c.presents} à table${c.places != null ? ` sur ${c.places}` : ""}` : "", mot, c.enLigne ? "" : "fermé en ligne"].filter(Boolean).join(", ");
  return (
    <button type="button" aria-pressed={actif} aria-label={dit} onClick={choisir}
      // Choisi : fond et bord épais terracotta. Plein ou presque : fond à la couleur de l'état. Les deux à la fois : le choix
      // prend le fond, et la pastille dit toujours que l'horaire est plein
      style={{ ...choix(actif), ...(mot && !actif ? surligne(c.etat === "plein" ? MAUVAIS : OCRE_FONCE) : {}), ...(actif ? { border: `2px solid ${ACCENT}` } : {}), minHeight: 58, padding: actif ? "5px 11px" : "6px 12px", display: "flex", alignItems: "center", gap: 10, textAlign: "left" }}>
      <span style={{ flex: 1, minWidth: 0, display: "grid", lineHeight: 1.2 }}>
        <span style={{ fontFamily: OSWALD, fontWeight: 700, fontSize: 19, fontVariantNumeric: "tabular-nums" }}>{c.heure} {!c.enLigne && <Interdit />}</span>
        {mot && <span style={{ ...pastille(COULEUR_REMPLISSAGE[c.etat]), justifySelf: "start", marginTop: 2 }}>{mot}</span>}
      </span>
      {connu && compteur(c.arrivent, c.limite, "arrivent")}
      {connu && compteur(c.presents, c.places, "à table")}
    </button>
  );
}

/* ── La fiche ──────────────────────────────────────────── */

/** Un champ que l'enregistrement peut réclamer : la fiche y mène */
type Champ = "table" | "couverts" | "date" | "heure" | "telephone" | "nom" | "prenom" | "email" | "prisPar" | "option";
const CHAMPS_QUAND: Champ[] = ["couverts", "date", "heure"];
type Repli = "zone" | "heure" | "table" | "note" | "prisPar" | "email" | "courriel" | "jardin" | "civilite" | "noteClient" | "origine" | "accords" | "couleur" | "option";

export function FicheReservation({ resa, modele, jour, semaine, service, passage, duJour, capacites, reglages: reglagesCahier, equipe, plan, tableDepart, charge, heureActuelle, fermer, enregistree, relire, lienSuivi, echanger, enrichie, catalogueResa, manager }: {
  /** La base porte étiquettes, couleur et option : sinon ils ne se proposent pas encore */
  enrichie: boolean;
  /** Les étiquettes « pour les réservations » que cette personne voit ; null : pas lues */
  catalogueResa: CatalogueEtiquettes | null;
  /** Manager ou direction : peut poser une étiquette hors catalogue */
  manager: boolean;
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
  equipe: string[];
  plan: Plan;
  /** Table touchée sur le plan pour ouvrir cette fiche */
  tableDepart?: TableSituee;
  /** Faux tant que la semaine affichée n'est pas lue : la fiche ne prétend alors rien sur ce qui est déjà pris */
  charge: boolean;
  /** L'heure qu'il est à Paris, celle du cahier */
  heureActuelle: string;
  fermer: () => void;
  enregistree: (r: Reservation | null, retiree?: string, courriel?: Courriel, accords?: string | null, place?: AvisPlace) => void;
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
  // Une copie n'a pas encore de date, « Autres » touché sans date non plus : aucun jour n'est retenu tant qu'il n'est pas
  // choisi, et l'enregistrement le demande
  const [dateAChoisir, setDateAChoisir] = useState(!!modele);
  const choisirDate = (d: string) => { setDate(d); setDateAChoisir(false); };
  const [heure, setHeure] = useState(resa?.heure ?? (passage ? creneauEnCours(maintenant(), jour, reglagesCahier) : ""));
  const [svcChoisi, setSvcChoisi] = useState<ServiceResa | null>(service ?? (resa ? serviceDe(resa.heure) : null));
  const [autreDate, setAutreDate] = useState(false);
  /** Le mois montré par le calendrier de « Autres » ; null : calendrier fermé */
  const [moisVu, setMoisVu] = useState<string | null>(null);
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
  const [emailDepart] = useState(email);
  // Les tables montrées : celles de la zone de la réservation, tant qu'on n'a pas demandé à en voir d'autres
  const [zoneTables, setZoneTables] = useState<ZoneResa | null | undefined>(undefined);
  // La table : attribuée d'office (`auto`, à la création tant que l'équipe n'a rien choisi), ou posée à la main avec sa zone.
  // `zoneVoulue` : la zone demandée, seule contrainte de l'attribution ; `depart` : la table touchée sur le plan.
  const [auto, setAuto] = useState(!resa);
  const [depart, setDepart] = useState(tableDepart ?? null);
  const [zoneVoulue, setZoneVoulue] = useState<ZoneResa | null>(resa?.zone ?? null);
  // La zone que le client a demandée, à part de celle où il est placé ; vide : sans préférence
  const [souhait, setSouhait] = useState<ZoneResa | null>(resa?.zone_souhaitee ?? null);
  const [placeMain, setPlaceMain] = useState<{ table: string; zone: ZoneResa | null }>({ table: resa?.table_label ?? "", zone: resa?.zone ?? null });
  // « Placer quand même » vaut pour ces tables et ce nombre de couverts, pas pour la suite
  const [quandMeme, setQuandMeme] = useState<string | null>(null);
  const [notes, setNotes] = useState(source?.notes ?? "");
  const [origine, setOrigine] = useState<OrigineResa>(resa?.origine ?? (passage ? "sur_place" : "telephone"));
  const [statut, setStatut] = useState<StatutResa>(resa?.statut ?? (passage ? "assise" : "confirmee"));
  const [client, setClient] = useState<ClientConnu | null>(null);
  const [catalogue, setCatalogue] = useState<CatalogueEtiquettes | null>(null);
  const [noteClient, setNoteClient] = useState<string | null>(null);
  // Repères de la réservation : jamais repris d'une copie, ils valent pour une réservation précise
  const [etiquettes, setEtiquettes] = useState<string[]>(resa?.etiquettes ?? []);
  const [choixEtiquettes, setChoixEtiquettes] = useState(false);
  const [couleur, setCouleur] = useState<TeinteEtiquette | null>(resa?.couleur ?? null);
  // Lue même sur une réservation annulée ou pas venue : la rétablir remet l'option en vigueur, l'équipe doit la voir
  const [optionDepart] = useState(() => (resa ? limiteEnParis(resa.option_jusqu_au) : null));
  const [option, setOption] = useState<{ jour: string; heure: string } | null>(optionDepart);
  // Les accords touchés par l'équipe ; ils valent pour la personne à qui on les a demandés
  const [accords, setAccords] = useState<AccordsPrise>({});
  const [envoi, setEnvoi] = useState(false);
  // E-mail de confirmation : Oui quand l'adresse vient d'être dictée et tapée ; Non quand elle s'est remplie seule depuis la
  // fiche d'un client connu (un essai sur le numéro d'un vrai client ne lui écrit pas), tant que l'équipe n'a pas choisi
  const [courrielChoisi, setCourrielChoisi] = useState<boolean | null>(null);
  const [emailFiche, setEmailFiche] = useState("");
  const [erreur, setErreur] = useState<{ texte: string; champ?: Champ; saisie?: string } | null>(null);
  const [aSupprimer, setASupprimer] = useState(false);
  const cherche = useRef("");

  // Le parcours en deux temps : une nouvelle réservation, quand les deux colonnes ne tiennent pas côte à côte
  const large = useLargeurMin(1000);
  const [etape, setEtape] = useState<1 | 2>(1);
  const parcours = !resa && !passage && !large;
  const [ouverts, setOuverts] = useState<Partial<Record<Repli, boolean>>>(passage && !tableDepart ? { table: true } : {});
  const repli = (cle: Repli) => ({ ouvert: !!ouverts[cle], basculer: () => setOuverts((o) => ({ ...o, [cle]: !o[cle] })) });
  const replier = (cle: Repli) => setOuverts((o) => ({ ...o, [cle]: false }));
  // Modifier sur un petit écran : l'heure retenue seule, les autres horaires à la demande
  const [tousHoraires, setTousHoraires] = useState(!resa);
  const idFiche = useId(), idDe = (c: string) => `${idFiche}-${c}`;
  const hautDuTemps = useRef<HTMLDivElement>(null);

  /** Un numéro connu ramène le client : son nom si le champ est vide, ses venues, sa note */
  const rempli = useRef<{ nom: string; prenom: string; civilite: CiviliteResa | null; email: string }>({ nom: passage ? PASSAGE : "", prenom: "", civilite: null, email: "" });
  // Le nom tel que l'équipe le voit : le prénom et la civilité de la fiche n'arrivent qu'avec le nom de la fiche
  const nomVu = useRef(nom);
  const nouvelle = !resa;
  // Un autre client connu prend la place : ce qui a été répondu pour le précédent ne vaut pas pour lui
  const clientVu = useRef<string | null>(null);
  const suivreClient = useCallback((id: string | null) => { if (clientVu.current && clientVu.current !== id) setAccords({}); clientVu.current = id; }, []);
  const montrer = useCallback((c: ClientConnu | null) => {
    setClient(c);
    suivreClient(c?.id ?? null);
    setNoteClient(c?.notes ?? null);
    // Ce que la fiche a rempli seule suit le client ; ce que l'équipe a tapé ne bouge pas. Sans cela, un numéro
    // corrigé garderait le nom du client précédent.
    const avant = rempli.current, apres = {
      nom: c?.nom ?? (passage ? PASSAGE : ""), prenom: c?.prenom ?? "", email: c?.email ?? "",
      civilite: (CIVILITES as string[]).includes(c?.civilite ?? "") ? (c?.civilite as CiviliteResa) : null,
    };
    if (!nomVu.current.trim() || nomVu.current === avant.nom) {
      nomVu.current = apres.nom;
      setNom(apres.nom);
      setPrenom((v) => (!v.trim() || v === avant.prenom ? apres.prenom : v));
      setCivilite((v) => (v == null || v === avant.civilite ? apres.civilite : v));
    }
    // En modification, l'adresse de la fiche client ne s'écrit pas seule : elle partirait avec le reste, et la confirmation
    // aussi. Celle d'une proposition choisie puis corrigée s'en va de même.
    setEmail((m) => adresseApresNumero({ vue: m, remplie: avant.email, fiche: apres.email, depart: emailDepart, creation: nouvelle }));
    // Un « Oui » donné pour l'adresse du client précédent ne vaut pas pour celle-ci ; un « Non » reste
    if (apres.email !== avant.email) setCourrielChoisi((v) => (v === true ? null : v));
    setEmailFiche(apres.email);
    rempli.current = apres;
  }, [passage, nouvelle, emailDepart, suivreClient]);
  const chercher = async (brut: string) => {
    const tel = normaliserTelephone(brut);
    if (!tel) { cherche.current = ""; montrer(null); return; }
    if (cherche.current === tel) return;
    cherche.current = tel;
    const lu = await lireClient({ telephone: tel });
    if (cherche.current === tel) { setCatalogue(lu.catalogue); montrer(lu.client); }
  };
  /**
   * Une proposition touchée : elle remplit le numéro, le nom, le prénom, la civilité et l'e-mail, puis ramène toute la
   * fiche comme un numéro reconnu. L'adresse suit adresseDuChoix. L'adresse de la
   * fiche n'envoie rien : un « Oui » donné pour une autre adresse ne vaut pas pour celle-ci.
   */
  const [enSaisie, setEnSaisie] = useState<"telephone" | "nom" | "prenom" | null>(null);
  const prendreClient = (c: ClientPropose) => {
    const adresse = c.email ?? "";
    setTelephone(afficherTelephone(c.telephone));
    nomVu.current = c.nom; setNom(c.nom);
    setPrenom(c.prenom ?? ""); setCivilite(c.civilite);
    setEmail(adresseDuChoix({ vue: email, remplie: rempli.current.email, fiche: adresse, depart: emailDepart, departSansNumero: !source?.telephone }));
    setEmailFiche(adresse); setCourrielChoisi(null);
    rempli.current = { nom: c.nom, prenom: c.prenom ?? "", civilite: c.civilite, email: adresse };
    setClient(null); setNoteClient(null); suivreClient(c.id);
    cherche.current = c.telephone;
    void lireClient({ id: c.id }).then((lu) => {
      // Fiche illisible : ce qui vient d'être rempli reste, seul le résumé du client manque
      if (cherche.current === c.telephone && lu.client) { setCatalogue(lu.catalogue); montrer(lu.client); }
    });
  };
  const fermerChoix = useCallback(() => setChoixEtiquettes(false), []);
  const finSaisie = useCallback(() => setEnSaisie(null), []);
  // Ce que l'équipe a tapé en dernier dans chaque champ : ce qu'une fiche a rempli ne resserre pas la recherche
  const [tapes, setTapes] = useState({ nom: "", prenom: "" });
  // Dans le prénom, le nom déjà tapé resserre la recherche, et l'inverse ; « Client de passage » n'est pas un nom à chercher
  const propositions = usePropositions({
    actif: enSaisie, type: enSaisie === "telephone" ? "telephone" : "nom", texte: enSaisie === "telephone" ? telephone : texteProposition(enSaisie ?? "nom", { nom: nom === PASSAGE ? "" : nom, prenom }, tapes),
    sauf: client?.id ?? null, niveaux: reglagesCahier.habitues, choisir: prendreClient, quitter: finSaisie,
  });
  const { quitterChamp } = propositions;
  const champsCoteACote = useLargeurMin(480);
  const telInitial = source?.telephone ?? "";
  useEffect(() => {
    if (!telInitial) return;
    let annule = false;
    cherche.current = telInitial;
    (async () => {
      const lu = await lireClient({ telephone: telInitial });
      if (!annule && cherche.current === telInitial) { setCatalogue(lu.catalogue); montrer(lu.client); }
    })();
    return () => { annule = true; };
  }, [telInitial, montrer]);

  const heureLue = lireHeure(heure);
  const svc = heureLue ? serviceDe(heureLue) : svcChoisi;
  // En texte neuf : sans cela le contrôle du code croit que ce jour peut changer après coup, et refuse les calculs gardés
  const aujourdhui = `${getParisDate()}`, demain = decalerJour(aujourdhui, 1);
  const instant = useMemo(() => ({ jour: aujourdhui, heure: heureActuelle }), [aujourdhui, heureActuelle]);
  const telValide = !!normaliserTelephone(telephone);

  // Prévenir sans bloquer : c'est l'équipe qui décide de prendre une table de plus.
  // Le cahier a chargé la semaine à l'écran. Pour une autre date, la fiche lit elle-même la semaine de cette date (et la
  // refait toutes les 30 secondes) ; tant qu'elle ne l'a pas, elle ne prétend rien sur ce qui est pris.
  const horsEcran = !dateAChoisir && !semaine.includes(date) && date >= "2000-01-01", lundi = horsEcran ? semaineDe(date)[0] : "";
  const [autreSemaine, setAutreSemaine] = useState<{ lundi: string; liste: Reservation[]; previsions?: PrevisionsJardin } | null>(null);
  const [semaineIllisible, setSemaineIllisible] = useState("");
  useEffect(() => {
    if (!lundi) return;
    let annule = false;
    const lire = async () => {
      if (document.visibilityState !== "visible") return;
      const jours = semaineDe(lundi);
      const res = await fetchApi(`/api/reservations?du=${jours[0]}&au=${jours[6]}`).catch(() => null);
      const j = res && res.ok ? ((await res.json().catch(() => null)) as { reservations?: Reservation[]; reglages?: ReglagesResa } | null) : null;
      if (annule) return;
      setSemaineIllisible(j ? "" : lundi);
      if (j) setAutreSemaine({ lundi, liste: j.reservations ?? [], previsions: j.reglages?.previsions });
    };
    void lire();
    const minuteur = setInterval(() => void lire(), 30000);
    return () => { annule = true; clearInterval(minuteur); };
  }, [lundi]);
  const lueAilleurs = horsEcran && autreSemaine?.lundi === lundi ? autreSemaine : null;
  const connu = !dateAChoisir && (horsEcran ? !!lueAilleurs : charge && semaine.includes(date));
  const liste = lueAilleurs ? lueAilleurs.liste : duJour;
  // La météo de cette autre semaine décide du jardin comme dans le cahier
  const reglages = useMemo(() => (lueAilleurs ? { ...reglagesCahier, previsions: sansPrevisionsPassees(lueAilleurs.previsions, aujourdhui) } : reglagesCahier), [lueAilleurs, reglagesCahier, aujourdhui]);
  const sauf = resa?.id;
  const autres = useMemo(() => (connu ? liste.filter((r) => r.jour === date && r.id !== sauf) : []), [connu, liste, date, sauf]);
  const pris = useMemo(() => couvertsParCreneau(autres, date), [autres, date]);
  const jardinSvc = svc ? jardinDu(date, svc, reglages) : null;

  // Les places du service et leurs zones : les couverts à table se comptent sur les mêmes
  const placesSvc = useMemo(() => (svc && !dateAChoisir ? placesOuvertes(capacites, jardinDu(date, svc, reglages).ouvert, reglages.enLigne.zones[svc]) : null), [svc, dateAChoisir, capacites, date, reglages]);
  /** Les horaires du service, avec leur remplissage */
  const horaires = useMemo((): CreneauVu[] => {
    if (!svc || !placesSvc) return [];
    const { places, zones } = placesSvc;
    const surPlaces = autres.filter((r) => zones.includes(zoneComptee(r.zone, capacites)));
    return creneaux(svc, reglages, date).map((h) => {
      const regles = reglesCreneau(date, svc, h, reglages), arrivent = pris.get(h) ?? 0, presents = couvertsPresents(surPlaces, date, h, reglages, null, instant);
      return { heure: h, arrivent, limite: regles.maxCouverts, presents, places, etat: pire(remplissage(arrivent, regles.maxCouverts), remplissage(presents, places)), enLigne: regles.enLigne };
    });
  }, [svc, placesSvc, capacites, date, reglages, pris, autres, instant]);
  const zonesDites = !placesSvc || placesSvc.places == null ? "" : placesSvc.zones.map((z) => (z === "salle" && capacites.pergolas == null ? "Salle et pergolas" : LIBELLE_ZONE[z])).join(", ");
  const horsCreneau = !!heureLue && !horaires.some((c) => c.heure === heureLue);
  // Rien de retenu parmi les horaires (heure à choisir) : tous s'affichent
  const horairesVus = tousHoraires || large || !heureLue ? horaires : horaires.filter((c) => c.heure === heureLue);

  // Durée prévue de la table, selon le créneau et la taille du groupe
  const tablePrevue = useMemo(() => {
    if (!heureLue || !svc || typeof couverts !== "number" || couverts < 1) return null;
    const m = reglesCreneau(date, svc, heureLue, reglages).durees[trancheDe(couverts)];
    return { fin: finPrevue(heureLue, m), duree: dureeTexte(m) };
  }, [heureLue, svc, couverts, date, reglages]);
  // Avec une heure et des couverts, une table est prise si une autre réservation l'occupe pendant ce temps de table ;
  // sinon on ne sait dire que « déjà réservée sur ce service »
  const pour = useMemo(() => (!dateAChoisir && svc && heureLue && typeof couverts === "number" && couverts > 0 ? { jour: date, service: svc, heure: heureLue, couverts } : null), [dateAChoisir, svc, heureLue, couverts, date]);
  // Une réservation annulée, pas venue, en liste d'attente ou terminée n'occupe pas de table : ni proposition ni alerte
  const occupe = occupeUneTable(statut);
  // Les tables préférées du client reconnu par son numéro passent d'abord, dans son ordre
  const preferees = client?.tables_preferees;
  const tableTouchee = depart && (!zoneVoulue || zoneVoulue === depart.zone) ? depart : null, nomTouchee = tableTouchee?.nom;
  /** La table retenue d'office */
  const attribuee = useMemo(() => (auto && connu && occupe && pour ? attribuerTables(plan, autres, pour, reglages, { zone: zoneVoulue, maintenant: instant, preferees, depart: nomTouchee }) : null), [auto, connu, occupe, pour, plan, autres, reglages, zoneVoulue, instant, preferees, nomTouchee]);
  // La table touchée se montre tout de suite, avant même l'heure, tant que la réservation y tient ; elle compte comme un choix de l'équipe
  const garde = auto && !!tableTouchee && (typeof couverts !== "number" || couverts <= tableTouchee.max);
  const table = !auto ? placeMain.table : garde ? tableTouchee!.nom : attribuee ? ecrireTables(attribuee.tables) : "";
  const zone = !auto ? placeMain.zone : zoneVoulue ?? (garde ? null : attribuee?.zone) ?? tableTouchee?.zone ?? null;
  const zoneVue = zoneTables === undefined ? zone : zoneTables;
  /** La table est attribuée par la règle : le serveur la revérifie, et en reprend une autre au besoin */
  const dOffice = auto && !garde && occupe;

  /** Rien ne convient : le constat, et les heures d'ouverture des tables quand ce sont elles qui empêchent */
  const sansRien = useMemo(() => (connu && occupe && pour && plan.salles.length > 0 && (auto ? dOffice && !attribuee : table.trim() === "") ? motifSansTable(plan, autres, pour, reglages, { zone: resa ? null : zoneVoulue, maintenant: instant }) : null), [connu, occupe, pour, plan, auto, dOffice, attribuee, table, autres, reglages, resa, zoneVoulue, instant]);

  const alertes = useMemo(() => {
    const liste: string[] = [];
    if (dateAChoisir || !svc || !compte({ statut })) return liste;
    const regles = reglesDu(date, svc, reglages);
    if (!regles.ouvert) liste.push(`Le restaurant n'est pas ouvert à ce moment-là : ${regles.motif}.`);
    else if (!passage && heureLue && (heureLue < regles.debut || heureLue > regles.fin)) liste.push(`${heureLue} est en dehors des horaires de réservation ce jour-là (${regles.debut} à ${regles.fin}).`);
    const jardinLa = jardinDu(date, svc, reglages);
    if (zone === "jardin" && !jardinLa.ouvert) liste.push(`Le jardin est fermé ce jour-là sur ce service : ${jardinLa.motif}.`);
    if (zone && reglages.enLigne.zones[svc][zone] === "fermee") liste.push(`${LIBELLE_ZONE[zone]} : zone fermée sur le ${LIBELLE_SERVICE[svc].toLowerCase()} (réglage « Zones par service »).`);
    if (typeof couverts !== "number") return liste;
    if (reglages.groupeMax != null && couverts > reglages.groupeMax) liste.push(`Groupe de ${couverts} : au-delà de ${reglages.groupeMax} couverts, à valider avec un responsable.`);
    const creneau = heureLue ? reglesCreneau(date, svc, heureLue, reglages) : null;
    if (creneau?.maxResa != null && couverts > creneau.maxResa && !passage) liste.push(`${couverts} couverts : ce créneau est prévu pour ${creneau.maxResa} au plus par réservation.`);
    if (!connu) return liste;
    if (dOffice && sansRien) liste.push(`${sansRien.constat} : la réservation sera sans table.`);
    if (heureLue && creneau?.maxCouverts != null) {
      const surCreneau = (pris.get(heureLue) ?? 0) + couverts;
      if (surCreneau > creneau.maxCouverts) liste.push(`${surCreneau} couverts arriveraient à ${heureLue}, pour ${creneau.maxCouverts} au plus sur ce créneau.`);
    }
    const ou = zoneComptee(zone || null, capacites), z = occupation(totalService(autres, svc), capacites).find((x) => x.zone === ou)!;
    const total = z.pris + couverts;
    if (z.places != null && total > z.places) liste.push(`Avec cette réservation, le ${LIBELLE_SERVICE[svc].toLowerCase()} passe à ${total} couverts ${OU_ZONE[ou]} pour ${z.places} places.`);
    return liste;
  }, [dateAChoisir, svc, couverts, statut, autres, date, zone, capacites, reglages, heureLue, pris, connu, passage, dOffice, sansRien]);

  // Les tables du plan pour la zone choisie (toutes si aucune), et celles déjà prises sur ce service par d'autres
  const tablesPlan = useMemo(() => toutesTables(plan), [plan]);
  const tablesZone = useMemo(() => tablesPlan.filter((t) => !zoneVue || t.zone === zoneVue).sort((a, b) => a.nom.localeCompare(b.nom, "fr", { numeric: true })), [tablesPlan, zoneVue]);
  const tablesPrises = useMemo(() => {
    // Jour pas encore chargé : on ne sait rien de ses tables
    if (!connu || !occupe) return new Map<string, Reservation[]>();
    if (pour) return tablesPrisesA(autres, pour, reglages, null, instant);
    return svc ? occupationTables(autres, date, svc) : new Map<string, Reservation[]>();
  }, [connu, occupe, pour, autres, date, svc, reglages, instant]);
  const tablesChoisies = tablesDe(table), choisies = tablesChoisies.map(cleNom);
  const inconnues = tablesInconnues(table, plan);
  const bloquees = tablesPlan.filter((t) => t.bloquee && choisies.includes(cleNom(t.nom))).map((t) => t.nom);
  /** Fermées à cette heure d'arrivée (heures d'ouverture des tables) : l'équipe peut quand même les prendre, la fiche prévient */
  const horsHeures = occupe && pour ? phrasesHorsHeures(table, plan, pour, reglages) : [];
  const fermee = (t: TableSituee) => !!pour && !tableOuverte(t, pour, reglages);
  const heuresDe = (t: TableSituee) => { const l = pour ? plagesOuvertes(t, pour.jour, pour.service, reglages) : null; return l && l.length > 0 ? `Arrivées ${plagesEnClair(l)} seulement` : "Fermée sur ce service"; };
  const dejaPrises = pour ? tablesChoisies.filter((n) => tablesPrises.has(cleNom(n))) : [];
  // Trop petite : bloque l'enregistrement, sauf « Placer quand même ». Une réservation ancienne déjà serrée reste modifiable
  // tant que ni ses couverts ni sa table ne changent. Remise en service (elle était en attente ou annulée) : à contrôler,
  // rien ne l'avait été.
  const placesTrop = occupe && typeof couverts === "number" ? tropPetit(table, couverts, plan) : null;
  const clePlace = `${couverts}|${choisies.join("+")}`, force = quandMeme === clePlace;
  const placeTouchee = !ouverte || !occupeUneTable(ouverte.statut) || couverts !== ouverte.couverts || table.trim() !== (ouverte.table_label ?? "").trim();
  const bloquePlace = placesTrop != null && placeTouchee && !force;
  // La table habituelle, à poser en un appui quand celle de la réservation manque ou ne convient pas. En modification, rien
  // de libre dans sa zone : une autre zone est proposée, écrite sur le bouton.
  const sansBonneTable = !auto && table.trim() === "" || placesTrop != null || dejaPrises.length > 0 || horsHeures.length > 0;
  const proposition = useMemo(() => {
    if (!sansBonneTable || !connu || !occupe || !pour) return null;
    const chercher = (z: ZoneResa | null) => attribuerTables(plan, autres, pour, reglages, { zone: z, maintenant: instant, preferees });
    return chercher(zoneVoulue) ?? (sauf && zoneVoulue ? chercher(null) : null);
  }, [sansBonneTable, connu, occupe, pour, plan, autres, reglages, zoneVoulue, instant, preferees, sauf]);
  const horsZone = phraseHorsZone(table, zone, plan);
  const explication = auto && tableTouchee && typeof couverts === "number" ? phraseTouchee(tableTouchee, couverts, attribuee) : null;
  const poser = (nouvelle: string, z: ZoneResa | null) => { setAuto(false); setPlaceMain({ table: nouvelle, zone: z }); };
  const prendreProposition = () => {
    if (!proposition) return;
    if (resa) poser(ecrireTables(proposition.tables), proposition.zone);
    else { setDepart(null); setAuto(true); }
  };
  const basculerTable = (t: TableSituee) => {
    const reste = tablesChoisies.filter((n) => cleNom(n) !== cleNom(t.nom));
    if (reste.length < tablesChoisies.length) { poser(ecrireTables(reste), reste.length > 0 || resa ? zone : zoneVoulue); return; }
    // Une table attribuée d'office laisse la place à celle qu'on touche ; une fois le choix fait à la main, les suivantes s'y réunissent.
    // La première table posée donne sa zone à la réservation ; une table réunie ensuite ne la change pas.
    if (dOffice || tablesChoisies.length === 0) poser(t.nom, t.zone);
    else poser(ecrireTables([...tablesChoisies, t.nom]), zone ?? t.zone);
  };
  // Appelé à chaque frappe : un numéro inconnu revient à la zone demandée, pas à celle d'un numéro à moitié tapé
  const ecrireTable = (v: string) => {
    const premiere = cleNom(tablesDe(v)[0] ?? "");
    poser(v, tablesPlan.find((t) => cleNom(t.nom) === premiere)?.zone ?? zoneVoulue);
  };
  // À la création, demander une zone où ne se trouve aucune des tables choisies relance l'attribution dans cette zone.
  // En modification rien ne se déplace d'office : la table reste, et la fiche le signale.
  const choisirZone = (z: ZoneResa | null) => {
    if (!resa && !auto && tablesHorsZone(table, z, plan).length > 0) { setDepart(null); setAuto(true); }
    setZoneVoulue(z); if (!resa) setSouhait(z); setPlaceMain((m) => ({ ...m, zone: z })); setZoneTables(undefined);
  };

  /** Ce qui a été envoyé au client et ce qu'il a fait depuis son lien, en clair */
  const suivi = (resa?.journal ?? []).flatMap((l) => { const texte = journalEnClair(l); return texte ? [{ texte, rate: l.issue === "non_envoye" }] : []; });
  // La ligne « E-mail de confirmation » : à la création, quand le réglage est actif, qu'une adresse est saisie et
  // que le serveur écrirait bien au client (même règle que doitConfirmer : pas de client de passage, pas de date passée)
  // Une adresse reprise (de la fiche du client, ou de la réservation copiée) n'a pas été dictée pour cette réservation-ci
  const adresseCopiee = modele?.id != null && !!modele.email && email === modele.email;
  const adresseReprise = (emailFiche !== "" && email === emailFiche) || adresseCopiee;
  // En modification, seulement quand l'adresse vient d'être reprise d'une fiche client et que confirmer écrirait au client
  // Sous option : jamais d'e-mail de confirmation. La lever dans la fiche le propose, sans rien envoyer d'office.
  const optionPosee = option != null && !passage && (ATTENDUS as string[]).includes(statut), limite = option ? limiteOption(option.jour, option.heure) : null;
  const optionLevee = !!ouverte && sousOption(ouverte) && !!optionDepart && !option && statut === "confirmee";
  const levablePar = optionLevee && doitConfirmer({ emailsActifs: reglages.enLigne.emails, email, origine, statutApres: statut, jour: date, heure: heureLue, maintenant: instant });
  const courrielPropose = levablePar || !passage && !optionPosee && !optionLevee && (!resa || (adresseReprise && email !== (ouverte?.email ?? ""))) && doitConfirmer({ emailsActifs: reglages.enLigne.emails, email, origine, statutAvant: resa ? (ouverte ?? resa).statut : undefined, statutApres: statut, jour: date, heure: heureLue, maintenant: instant });
  const avecCourriel = courrielChoisi ?? (!adresseReprise && !levablePar);
  // Un client de passage n'a rien à fournir
  const sansExigence = estPassage(origine, statut);
  const exige = { prenom: reglages.obligatoires.prenom && !sansExigence, telephone: reglages.obligatoires.telephone && !sansExigence, email: reglages.obligatoires.email && !sansExigence, prisPar: reglages.obligatoires.prisPar && !sansExigence };
  // Déjà noté à l'ouverture, ou facultatif : le membre du personnel se range avec les options
  const prisParEnVue = exige.prisPar && !ouverte?.pris_par;
  // Le nom déjà noté reste proposé même si la personne a quitté l'équipe
  const choixEquipe = prisPar && !equipe.includes(prisPar) ? [...equipe, prisPar] : equipe;

  // L'adresse de la fiche client va être remplacée par celle-ci : l'accord donné pour l'ancienne tombera
  const noteTouchee = telValide && noteClient !== null && noteClient !== (client?.notes ?? "");
  const adresseChange = !!client && adresseRemplacee({
    fiche: client.email, saisie: { email, telephone, nom },
    depart: resa ? { email: ouverte?.email ?? "", telephone: afficherTelephone(ouverte?.telephone), nom: ouverte?.nom ?? "" } : null,
    rattachee: noteTouchee || (!ouverte?.client_id && accords.sms !== undefined),
  });
  // Seulement ce qui peut s'écrire : pas d'accord sans numéro, ni d'accord e-mail sans adresse ou déjà donné et gardé
  const accordsEcrits: AccordsPrise = telValide ? { ...(accords.sms !== undefined ? { sms: accords.sms } : {}), ...(accords.email === false || (accords.email && email.trim() && (client?.optin_email !== true || adresseChange)) ? { email: accords.email } : {}) } : {};
  const accordsDonnes = [client?.optin_email && !adresseChange ? "E-mails" : null, client?.optin_sms ? "SMS" : null].filter(Boolean).join(" et ");
  // L'accord e-mail tombe avec l'ancienne adresse : la ligne repliée le dit aussi
  const accordTombe = client?.optin_email === true && adresseChange;
  const accordsTouches = Object.keys(accordsEcrits).length > 0;

  // Tout ce qui est saisi, à plat. Ce que la fiche du client a rempli seule n'est pas une saisie à perdre.
  const saisie = JSON.stringify([
    dateAChoisir ? "" : date, heureLue, couverts, !source?.nom && client && nom === client.nom ? (passage ? PASSAGE : "") : nom.trim(), prenom.trim(), civilite, prisPar.trim(), jardin, telephone.trim(),
    nouvelle && !source?.email && email === emailFiche ? "" : email.trim(), ...(auto ? ["auto", zoneVoulue] : [zone, table.trim()]), notes.trim(), origine, statut, noteClient === null || noteClient === (client?.notes ?? "") ? "" : noteClient,
    etiquettes, couleur, option, accordsEcrits, enrichie ? souhait : null,
  ]);
  const [saisieDepart] = useState(saisie);
  const enAttente = saisie !== saisieDepart;
  const quitter = useCallback(() => {
    if (envoi) return;
    if (enAttente && !window.confirm(resa ? "Fermer sans enregistrer ce que vous avez changé ?" : "Fermer sans enregistrer cette réservation ? Ce que vous avez saisi sera perdu.")) return;
    fermer();
  }, [envoi, enAttente, resa, fermer]);
  useEffect(() => {
    if (!enAttente) return;
    const fermeture = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", fermeture);
    return () => window.removeEventListener("beforeunload", fermeture);
  }, [enAttente]);

  // Ce qui manque encore, dit au-dessus du bouton avant même qu'on le touche
  const manqueQuand: [Champ, string][] = [
    ...(typeof couverts !== "number" || couverts < 1 ? [["couverts", "le nombre de couverts"] as [Champ, string]] : []),
    ...(dateAChoisir ? [["date", "la date"] as [Champ, string]] : []),
    ...(!heureLue ? [["heure", "l'heure"] as [Champ, string]] : []),
  ];
  const manqueQui: [Champ, string][] = [
    ...(!resa && exige.telephone && !telephone.trim() ? [["telephone", "le téléphone"] as [Champ, string]] : []),
    ...(!nom.trim() ? [["nom", "le nom"] as [Champ, string]] : []),
    ...(!resa && exige.prenom && !prenom.trim() ? [["prenom", "le prénom"] as [Champ, string]] : []),
    ...(!resa && exige.email && !email.trim() ? [["email", "l'e-mail"] as [Champ, string]] : []),
    ...(!resa && exige.prisPar && !prisPar.trim() ? [["prisPar", "qui prend la réservation"] as [Champ, string]] : []),
  ];
  // Trop petite : dit au-dessus du bouton, avec le geste pour passer outre
  const phraseTrop = placesTrop != null ? `${phrasePlaces(tablesChoisies, placesTrop)}, pas assez pour ${couverts}.` : "";
  const manques = parcours && etape === 1 ? manqueQuand : [...manqueQuand, ...manqueQui];

  // Aller au champ réclamé : son temps du parcours s'affiche, sa ligne se déplie, puis il prend le clavier
  const [viser, setViser] = useState<{ id: string } | null>(null);
  useEffect(() => {
    if (!viser) return;
    const el = document.getElementById(viser.id);
    el?.scrollIntoView({ block: "center" });
    el?.focus({ preventScroll: true });
  }, [viser]);
  const refuser = (texte: string, champ?: Champ) => {
    setErreur({ texte, champ, saisie });
    if (!champ) return;
    if (parcours) setEtape(CHAMPS_QUAND.includes(champ) ? 1 : 2);
    if (champ === "email" || champ === "prisPar" || champ === "option") setOuverts((o) => ({ ...o, [champ]: true }));
    setViser({ id: idDe(champ === "telephone" ? CHAMP_NUMERO : champ) });
  };
  // Une erreur sur un champ s'efface dès qu'on corrige la saisie ; un refus du serveur reste jusqu'au prochain essai
  const erreurVue = erreur && erreur.texte !== ERREUR_FICHE_DEPASSEE && (!erreur.champ || erreur.saisie === saisie) ? erreur : null;
  const enErreur = (c: Champ): CSSProperties => (erreurVue?.champ === c ? { border: `1px solid ${MAUVAIS}` } : {});

  const allerA = (e: 1 | 2) => { setErreur(null); setEtape(e); };
  const etapeVue = useRef(etape);
  useEffect(() => {
    if (etapeVue.current === etape) return;
    etapeVue.current = etape;
    if (viser && document.activeElement?.id === viser.id) return;
    hautDuTemps.current?.scrollIntoView({ block: "start" });
    hautDuTemps.current?.focus({ preventScroll: true });
  }, [etape, viser]);
  const controlerQuand = (): boolean => {
    if (dateAChoisir) { refuser(resa ? "Choisissez la date." : "Choisissez la date de cette nouvelle réservation.", "date"); return false; }
    if (!heureLue) { refuser(svc ? "Choisissez une heure." : "Choisissez le service, puis l'heure.", "heure"); return false; }
    if (typeof couverts !== "number" || couverts < 1) { refuser("Indiquez le nombre de couverts.", "couverts"); return false; }
    return true;
  };

  const enregistrer = async () => {
    if (depassee) { setErreur({ texte: ERREUR_FICHE_DEPASSEE }); return; }
    if (!controlerQuand()) return;
    if (!nom.trim()) { refuser("Le nom est obligatoire.", "nom"); return; }
    if (telephone.trim() && !telValide) { refuser("Le numéro de téléphone n'est pas reconnu.", "telephone"); return; }
    // Un numéro crée ou retrouve une fiche client : elle ne doit pas s'appeler « Client de passage »
    if (telValide && nom.trim() === PASSAGE) { refuser("Avec un numéro, indiquez le nom du client : il sera gardé dans le fichier clients.", "nom"); return; }
    // Création : tout ce qui est exigé. Modification : contrôlé plus bas, sur ce qui change seulement
    const saisis: Record<string, string> = { prenom: prenom.trim(), telephone: telephone.trim(), email: email.trim(), pris_par: prisPar.trim() };
    const premierVide = (v: Record<string, unknown>): Champ | undefined =>
      reglages.obligatoires.prenom && v.prenom === "" ? "prenom" : reglages.obligatoires.telephone && v.telephone === "" ? "telephone" : reglages.obligatoires.email && v.email === "" ? "email" : reglages.obligatoires.prisPar && v.pris_par === "" ? "prisPar" : undefined;
    const manque = resa ? null : champManquant(saisis, reglages.obligatoires, sansExigence);
    if (manque) { refuser(manque, premierVide(saisis)); return; }
    if (bloquePlace) { refuser(`${phraseTrop} Choisissez une autre table, ou touchez « Placer quand même ».`, "table"); return; }
    const corps: Record<string, unknown> = { jour: date, heure: heureLue, couverts, nom, prenom, civilite, pris_par: prisPar, jardin_souhaite: jardin, telephone, email, zone, table_label: table, notes, origine, statut };
    if (noteTouchee) corps.note_client = noteClient;
    if (dOffice) { corps.attribution_auto = true; corps.zone_voulue = zoneVoulue; corps.table_depart = tableTouchee?.nom ?? null; }
    // Le refus se dit aussi : si l'option a été levée ailleurs entre-temps, la règle ordinaire écrirait au client
    if (levablePar) corps[avecCourriel ? "avec_courriel" : "sans_courriel"] = true;
    else if (courrielPropose && !avecCourriel) corps.sans_courriel = true;
    // Repères : seulement quand la base les porte, et seulement ce qui a changé (une création n'envoie que ce qui est posé)
    if (enrichie && option && optionPosee && !limite) { refuser("Indiquez la date et l'heure limites de l'option.", "option"); return; }
    const reperes: Record<string, unknown> = {};
    if (enrichie) {
      const lues = ouverte?.etiquettes ?? [];
      if (JSON.stringify(etiquettes) !== JSON.stringify(lues)) { reperes.etiquettes = etiquettes; if (resa) reperes.etiquettes_depart = lues; }
      if (couleur !== (ouverte?.couleur ?? null)) reperes.couleur = couleur;
      if (souhait !== (ouverte?.zone_souhaitee ?? null)) reperes.zone_souhaitee = souhait;
      if (option ? optionPosee && JSON.stringify(option) !== JSON.stringify(optionDepart) : optionDepart) reperes.option_jusqu_au = option ? limite : null;
    }
    if (accordsTouches) reperes.accords = accordsEcrits;
    if (resa) {
      // Seulement ce qui a changé depuis l'ouverture de la fiche : elle a pu rester ouverte pendant qu'un autre poste notait l'arrivée
      const lue = ouverte ?? resa;
      const depart: Record<string, unknown> = { jour: lue.jour, heure: lue.heure, couverts: lue.couverts, nom: lue.nom, prenom: lue.prenom ?? "", civilite: lue.civilite, pris_par: lue.pris_par ?? "", jardin_souhaite: lue.jardin_souhaite ?? false, telephone: afficherTelephone(lue.telephone), email: lue.email ?? "", zone: lue.zone, table_label: lue.table_label ?? "", notes: lue.notes ?? "", origine: lue.origine, statut: lue.statut };
      for (const cle of Object.keys(depart)) {
        const v = corps[cle];
        if ((typeof v === "string" ? v.trim() : v) === depart[cle]) delete corps[cle];
      }
      if (Object.keys(corps).length === 0 && Object.keys(reperes).length === 0) { fermer(); return; }
      // Une fiche ancienne sans « prise par » reste modifiable : seul un champ exigé qu'on vide est refusé
      const touches = Object.fromEntries(Object.entries(saisis).filter(([c]) => c in corps));
      const vide = champManquant(touches, reglages.obligatoires, estPassage(resa.origine, resa.statut) && origine === "sur_place", true);
      if (vide) { refuser(vide, premierVide(touches)); return; }
      corps.id = resa.id;
      // L'état que la fiche affichait : s'il a changé entre-temps, le serveur refuse au lieu d'écraser
      if ("statut" in corps) corps.statut_avant = lue.statut;
    }
    Object.assign(corps, reperes);
    if (placesTrop != null && placeTouchee && force) corps.placer_quand_meme = true;
    setEnvoi(true); setErreur(null);
    const res = await fetchApi("/api/reservations", { method: resa ? "PATCH" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) }).catch(() => null);
    setEnvoi(false);
    if (res?.status === 409) {
      // Sans réservation jointe, le refus a sa propre raison (étiquettes changées ailleurs, mise à jour de la base) : on la dit
      const refus = (await res.json().catch(() => null)) as { error?: string; reservation?: unknown } | null;
      setErreur({ texte: refus?.error && !refus.reservation ? refus.error : "Cette réservation vient de changer pendant que la fiche était ouverte. Fermez la fiche et rouvrez-la." });
      relire(); return;
    }
    if (!res || !res.ok) {
      setErreur({ texte: res ? await lireErreur(res) : "Connexion perdue : la réservation n'est pas enregistrée." });
      // Refusée pour une table trop petite que la fiche croyait assez grande : le plan a changé ailleurs, il se relit
      if (res?.status === 400) relire();
      return;
    }
    const ecrite = (await res.json()) as Ecrite;
    enregistree(ecrite.reservation, undefined, ecrite.courriel, ecrite.accords, ecrite.attribution ? avisPlace(ecrite.attribution) : undefined);
  };

  /** La table que le serveur a retenue, face à celle que la fiche montrait */
  const avisPlace = (a: { table_label: string | null; zone: ZoneResa | null }): AvisPlace => {
    if (!a.table_label) return { alerte: true, texte: `Réservation enregistrée sans table : aucune n'est disponible pour ${couverts} à cette heure.` };
    const change = table !== "" && a.table_label !== table;
    return { alerte: change, texte: `${change ? `${ouEnBref(zone, table)} n'est plus libre. ` : ""}Réservation enregistrée : ${ouEnBref(a.zone, a.table_label)}.` };
  };

  const supprimer = async () => {
    if (!resa) return;
    setEnvoi(true);
    const res = await fetchApi(`/api/reservations?id=${resa.id}`, { method: "DELETE" }).catch(() => null);
    setEnvoi(false);
    // Le pied normal revient : c'est lui qui montre l'erreur
    if (!res || !res.ok) { setErreur({ texte: res ? await lireErreur(res) : "Connexion perdue : la réservation n'est pas supprimée." }); setASupprimer(false); return; }
    enregistree(null, resa.id);
  };

  /** Avant un bouton qui disparaît une fois touché : le clavier reste dans son cadre */
  const garderClavier = (c: string) => document.getElementById(idDe(c))?.focus({ preventScroll: true });

  /* ── Les cadres ── */

  const jourAutre = date !== aujourdhui && date !== demain, autreActif = autreDate || (jourAutre && !dateAChoisir);
  const resume = resumeReservation({ couverts: typeof couverts === "number" ? couverts : null, jour: dateAChoisir ? null : date, heure: heureLue, zone, table }, aujourdhui);
  const parZone = svc && connu ? occupation(totalService(autres, svc), capacites) : [];
  const detailZone = (z: ZoneResa): string => {
    if (z === "jardin" && jardinSvc && !jardinSvc.ouvert) return `fermé : ${jardinSvc.motif}`;
    if (svc && reglages.enLigne.zones[svc][z] === "fermee") return `fermée le ${LIBELLE_SERVICE[svc].toLowerCase()}`;
    const o = parZone.find((x) => x.zone === z);
    return o ? `${o.pris}${o.places != null ? ` / ${o.places}` : ""} couverts` : "";
  };
  const blocAlertes = alertes.length > 0 && <div role="status" style={{ ...PILE, gap: 8 }}>{alertes.map((a) => <div key={a} style={message(ATTENTION)}>{a}</div>)}</div>;
  const saisieHeure = <input type="time" id={passage ? idDe("heure") : undefined} value={heureLue ?? ""} onChange={(e) => setHeure(e.target.value)} style={{ ...SAISIE, maxWidth: 200, ...enErreur("heure") }} aria-label={passage ? "Heure d'arrivée" : "Autre heure"} />;

  const boutonJour = (libelle: string, d: string) => {
    const actif = !dateAChoisir && !autreDate && date === d;
    return <button type="button" aria-pressed={actif} style={gros(actif)} onClick={() => { choisirDate(d); setAutreDate(false); setMoisVu(null); }}><span>{libelle}</span><span style={{ fontSize: 12, fontWeight: 500, color: MUTED }}>{jourBref(d)}</span></button>;
  };
  const cadreQuand = (
    <Cadre titre="Quand">
      <div role="group" aria-label="Nombre de couverts" id={idDe("couverts")} tabIndex={-1} style={{ outline: "none" }}>
        <span style={ETIQUETTE}>Nombre de couverts</span>
        <div style={grille(5)}>
          {[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => {
            const actif = !autreNombre && couverts === n;
            return <button key={n} type="button" aria-pressed={actif} style={{ ...gros(actif), fontFamily: OSWALD, fontWeight: 700, fontSize: 20 }} onClick={() => { setCouverts(n); setAutreNombre(false); }}>{n}</button>;
          })}
          <button type="button" aria-pressed={autreNombre} style={{ ...gros(autreNombre), fontFamily: OSWALD, fontWeight: 700, fontSize: 20 }} aria-label="Plus de 9 couverts" onClick={() => { setAutreNombre(true); if (typeof couverts !== "number" || couverts < 10) setCouverts(10); }}>+</button>
        </div>
        {autreNombre && (
          <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 8 }}>
            <button type="button" aria-label="Un couvert de moins" style={{ ...choix(false), width: 56, minHeight: 48, fontSize: 20 }} onClick={() => setCouverts(Math.max(1, (couverts || 1) - 1))}>−</button>
            <input type="number" inputMode="numeric" min={1} max={200} value={couverts} aria-label="Nombre de couverts" style={{ ...SAISIE, width: 96, textAlign: "center", fontFamily: OSWALD, fontWeight: 700, fontSize: 20, ...enErreur("couverts") }}
              onChange={(e) => { const n = Math.trunc(Number(e.target.value)); setCouverts(e.target.value === "" || !Number.isFinite(n) || n < 1 ? "" : Math.min(200, n)); }} />
            <button type="button" aria-label="Un couvert de plus" style={{ ...choix(false), width: 56, minHeight: 48, fontSize: 20 }} onClick={() => setCouverts(Math.min(200, (couverts || 0) + 1))}>+</button>
          </div>
        )}
      </div>

      {!passage && (
        <div role="group" aria-label="Date" id={idDe("date")} tabIndex={-1} style={{ outline: "none" }}>
          <span style={ETIQUETTE}>Date</span>
          <div style={grille(3)}>
            {boutonJour("Aujourd'hui", aujourdhui)}
            {boutonJour("Demain", demain)}
            <button type="button" aria-pressed={autreActif} aria-expanded={!!moisVu} style={gros(autreActif)}
              onClick={() => {
                // Aujourd'hui et demain ne restent pas retenus en silence : une autre date est demandée
                setAutreDate(true); if (!jourAutre) setDateAChoisir(true);
                setMoisVu((m) => (m && !dateAChoisir ? null : m ?? date.slice(0, 7)));
              }}>
              <span>{autreActif && !dateAChoisir && jourAutre ? jourBref(date) : "Autres"}</span>{autreActif && !dateAChoisir && jourAutre && <span style={{ fontSize: 12, fontWeight: 500, color: MUTED }}>Changer</span>}
            </button>
          </div>
          {moisVu && (
            <div style={{ marginTop: 8, padding: 8, background: "#fff", border: `1px solid ${BORD}`, borderRadius: 14, maxWidth: 420, ...enErreur("date") }}>
              <CalendrierMois mois={moisVu} changer={(n) => setMoisVu((m) => m && decalerMois(m, n))} jour={dateAChoisir ? null : date} aujourdhui={aujourdhui} ferme={(j) => jourFerme(j, reglages)} choisir={(j) => { choisirDate(j); setAutreDate(j !== aujourdhui && j !== demain); garderClavier("date"); setMoisVu(null); }} />
            </div>
          )}
          {dateAChoisir && <div style={{ ...AIDE, marginTop: 8 }}>Choisissez la date : les horaires et les tables libres s&apos;afficheront ensuite.</div>}
        </div>
      )}

      {!passage && !dateAChoisir && (
        <div role="group" aria-label="Service">
          <span style={ETIQUETTE}>Service</span>
          <div style={grille(2)}>
            {SERVICES.map((s) => {
              const o = reglesDu(date, s, reglages), t = connu ? occupation(totalService(autres, s), capacites) : null;
              return (
                <button key={s} type="button" aria-pressed={svc === s} style={gros(svc === s)} onClick={() => { setSvcChoisi(s); if (heureLue && serviceDe(heureLue) !== s) setHeure(""); }}>
                  <span>{LIBELLE_SERVICE[s]}</span>
                  <span style={{ fontSize: 12, fontWeight: 600, color: o.ouvert ? MUTED : MAUVAIS }}>
                    {!o.ouvert ? "Fermé" : t ? t.map((z) => texteZone(z, jardinDu(date, s, reglages))?.replace(/ /g, "\u00a0")).filter(Boolean).join(" · ") : o.exception ? "Horaires particuliers" : ""}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <Ligne encadree titre="Zone" valeur={auto && !zoneVoulue ? `Pas de préférence${zone ? ` (${LIBELLE_ZONE[zone]})` : ""}` : zone ? LIBELLE_ZONE[zone] : "Pas de préférence"} vide={auto ? !zoneVoulue : !zone} {...repli("zone")}>
        <div role="group" aria-label="Zone" style={{ display: "grid", gap: 8 }}>
          {([null, ...ZONES] as (ZoneResa | null)[]).map((z) => (
            <button key={z ?? "aucune"} type="button" aria-pressed={(auto ? zoneVoulue : zone) === z} style={{ ...choix((auto ? zoneVoulue : zone) === z), minHeight: 48, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, textAlign: "left" }} onClick={() => { choisirZone(z); if (!resa || !enrichie) replier("zone"); }}>
              <span>{z ? LIBELLE_ZONE[z] : "Pas de préférence"}</span>
              {z && <span style={{ color: MUTED, fontWeight: 500, fontSize: 13, textAlign: "right" }}>{detailZone(z)}</span>}
            </button>
          ))}
        </div>
        {/* Déplacer quelqu'un ne change pas ce qu'il a demandé : en modification, la demande se choisit à part */}
        {resa && enrichie && (
          <div role="group" aria-label="Zone demandée par le client" style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, marginTop: 12 }}>
            <span style={{ ...ETIQUETTE, flexBasis: "100%" }}>Demandée par le client</span>
            {([null, ...ZONES] as (ZoneResa | null)[]).map((z) => <button key={z ?? "aucune"} type="button" aria-pressed={souhait === z} style={{ ...choix(souhait === z), minHeight: 44 }} onClick={() => setSouhait(z)}>{z ? LIBELLE_ZONE[z] : "Sans préférence"}</button>)}
          </div>
        )}
      </Ligne>

      {!dateAChoisir && (
        <div role="group" aria-label={passage ? "Heure d'arrivée" : "Horaires"} id={passage ? undefined : idDe("heure")} tabIndex={-1} style={{ ...PILE, gap: 10, outline: "none" }}>
          <span style={{ ...ETIQUETTE, marginBottom: -4 }}>{passage ? "Heure d'arrivée" : "Horaires"}</span>
          {passage && saisieHeure}
          {!passage && !svc && <span style={AIDE}>Choisissez le service pour voir les horaires.</span>}
          {!passage && svc && (
            <>
              {!connu && (horsEcran || !charge) && <span role="status" style={AIDE}>{semaineIllisible === lundi && lundi ? "Les couverts déjà pris ce jour-là n'ont pas pu être lus : vérifiez le cahier avant de confirmer." : "Lecture des couverts déjà pris ce jour-là…"}</span>}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 225px), 1fr))", gap: 8 }}>
                {horairesVus.map((c) => <TuileHoraire key={c.heure} c={c} actif={heureLue === c.heure} connu={connu} choisir={() => { setHeure(c.heure); replier("heure"); }} />)}
              </div>
              {horairesVus.length < horaires.length && <button type="button" style={choix(false)} onClick={() => { garderClavier("heure"); setTousHoraires(true); }}>Changer d&apos;horaire</button>}
              {connu && horairesVus.length > 0 && (
                <span style={{ ...AIDE, fontSize: 12.5 }}>
                  « Arrivent » : les couverts qui arrivent à cette heure{horairesVus.some((c) => c.limite != null) ? ", face à la limite du créneau" : ""}. « À table » : tous ceux présents à cette heure{zonesDites ? `, face aux places (${zonesDites})` : ""}.{resa ? " Cette réservation n'est pas comptée." : ""}
                  {horairesVus.some((c) => !c.enLigne) && <> <Interdit /> : fermé à la réservation en ligne.</>}
                </span>
              )}
              <Ligne encadree titre="Autre heure" valeur={horsCreneau && heureLue ? heureLue : "Hors des horaires proposés"} vide={!horsCreneau} {...repli("heure")}>{saisieHeure}</Ligne>
            </>
          )}
          {tablePrevue && <span style={{ ...AIDE, fontSize: 13.5 }}>Table prévue jusqu&apos;à <b style={{ color: SOMBRE }}>{tablePrevue.fin}</b> ({tablePrevue.duree}).</span>}
        </div>
      )}
    </Cadre>
  );

  const etiquette = (texte: string, obligatoire: boolean) => <span style={ETIQUETTE}>{texte}{obligatoire ? " (obligatoire)" : ""}</span>;
  const champEmail = <input type="email" inputMode="email" id={idDe("email")} aria-label="E-mail" aria-required={exige.email} value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="off" placeholder="Adresse e-mail" style={{ ...SAISIE, ...enErreur("email") }} />;
  const champPrisPar = equipe.length > 0 && !autreNom ? (
    <select id={idDe("prisPar")} aria-label="Prise par" aria-required={exige.prisPar} value={prisPar} onChange={(e) => { if (e.target.value === "__autre") { setAutreNom(true); setPrisPar(""); } else setPrisPar(e.target.value); }} style={{ ...SAISIE, ...enErreur("prisPar") }}>
      <option value="">Choisir…</option>
      {choixEquipe.map((p) => <option key={p} value={p}>{p}</option>)}
      <option value="__autre">Autre…</option>
    </select>
  ) : <input id={idDe("prisPar")} aria-label="Prise par" aria-required={exige.prisPar} value={prisPar} onChange={(e) => setPrisPar(e.target.value)} placeholder="Votre prénom" autoComplete="off" style={{ ...SAISIE, ...enErreur("prisPar") }} />;

  // Montré en retrait, jamais saisi à la place de l'équipe : l'enregistrement n'envoie que ce qui est tapé
  const prenomFiche = prenomDeFiche(nom, civilite, client);
  const cadreQui = (
    <Cadre titre={passage ? "Qui (facultatif)" : "Qui"}>
      <div style={{ ...PILE, gap: 8 }}>
        <label>{etiquette("Numéro du client", exige.telephone)}
          <input {...propositions.proprietes("telephone")} type="text" inputMode="tel" autoComplete="off" autoCorrect="off" spellCheck={false} name={CHAMP_NUMERO} data-1p-ignore data-lpignore="true" data-form-type="other" id={idDe(CHAMP_NUMERO)} aria-required={exige.telephone} value={telephone} placeholder="06 12 34 56 78" style={{ ...SAISIE, ...enErreur("telephone") }}
            onChange={(e) => { setTelephone(e.target.value); setEnSaisie("telephone"); if (normaliserTelephone(e.target.value)) void chercher(e.target.value); }} onBlur={(e) => { quitterChamp(e); void chercher(telephone); }} />
        </label>
        {propositions.liste("telephone")}
      </div>
      {client?.bloque && (
        <div role="alert" style={{ ...message(MAUVAIS), display: "grid", gap: 2 }}>
          <b style={{ color: MAUVAIS }}>Client bloqué</b>
          <span>Ce numéro est bloqué dans le fichier clients. Vous pouvez quand même enregistrer la réservation.</span>
        </div>
      )}
      {client && <ResumeClient client={client} absence={!resa ? client.absence ?? null : ATTENDUS.includes(resa.statut) ? absenceAvant(client.absence, resa) : null} catalogue={catalogue} niveaux={reglagesCahier.habitues} />}
      <div style={{ display: "grid", gridTemplateColumns: champsCoteACote ? "repeat(2, minmax(0, 1fr))" : "minmax(0, 1fr)", gap: 14 }}>
        <label>{etiquette("Nom", !passage)}<input {...propositions.proprietes("nom")} id={idDe("nom")} aria-required="true" value={nom} onChange={(e) => { nomVu.current = e.target.value; setNom(e.target.value); setTapes({ ...tapes, nom: e.target.value }); setEnSaisie("nom"); }} onBlur={quitterChamp} autoComplete="off" style={{ ...SAISIE, ...enErreur("nom") }} /></label>
        {!champsCoteACote && enSaisie === "nom" && <div>{propositions.liste("nom")}</div>}
        <label>{etiquette("Prénom", exige.prenom)}<input {...propositions.proprietes("prenom")} id={idDe("prenom")} aria-required={exige.prenom} value={prenom} onChange={(e) => { setPrenom(e.target.value); setTapes({ ...tapes, prenom: e.target.value }); setEnSaisie("prenom"); }} onBlur={quitterChamp} autoComplete="off" placeholder={prenomFiche ? `${prenomFiche} (sur sa fiche)` : undefined} style={{ ...SAISIE, ...enErreur("prenom") }} /></label>
        {(enSaisie === "prenom" || (champsCoteACote && enSaisie === "nom")) && <div style={{ gridColumn: "1 / -1" }}>{propositions.liste(enSaisie)}</div>}
      </div>
      {exige.email && <label>{etiquette("E-mail", true)}{champEmail}</label>}
      {prisParEnVue && <label>{etiquette("Prise par", true)}{champPrisPar}</label>}
      <Ligne encadree titre="Accords du client" valeur={accordsTouches ? "À noter à l'enregistrement" : accordTombe ? `E-mails : à redemander${client?.optin_sms ? ", SMS acceptés" : ""}` : accordsDonnes ? `${accordsDonnes} acceptés` : "e-mails, SMS"} vide={!accordsTouches && !accordTombe && !accordsDonnes} {...repli("accords")}>
        <AccordsClient client={client} touches={accords} changer={setAccords} adresse={email} telephone={telValide} adresseChange={adresseChange} />
      </Ligne>
      {client && (client.plats_habituels ?? []).length > 0 && (
        <details style={{ border: `1px solid ${BORD}`, borderRadius: 10, padding: "0 12px" }}>
          <summary style={{ cursor: "pointer", fontSize: 15, fontWeight: 600, padding: "13px 0" }}>Ses plats habituels ({(client.plats_habituels ?? []).length})</summary>
          <div style={{ paddingBottom: 12 }}><ListePlats plats={client.plats_habituels ?? []} carteLue={client.carte_lue} /></div>
        </details>
      )}
    </Cadre>
  );

  const aSavoir: CSSProperties = { color: OCRE_FONCE, fontSize: 13.5, fontWeight: 600, lineHeight: 1.4 };
  const cadreTable = (
    <Cadre titre="Table" id={idDe("table")}>
      {client && (preferees ?? []).length > 0 && (
        <div role="group" aria-label="Tables préférées du client" style={{ display: "grid", gap: 8 }}>
          <span style={AIDE}>Ses tables préférées, dans l&apos;ordre :</span>
          <div style={RANGEE}>
            {(preferees ?? []).map((nomTable, i) => {
              const t = tablesPlan.find((x) => cleNom(x.nom) === cleNom(nomTable)), choisie = choisies.includes(cleNom(nomTable)), prise = tablesPrises.get(cleNom(nomTable));
              const suite = !t ? "plus dans le plan" : prise ? `prise à ${prise[0].heure}` : t.bloquee ? "bloquée" : fermee(t) ? "fermée à cette heure" : `${LIBELLE_ZONE[t.zone].toLowerCase()}, ${t.max} p`;
              return (
                <button key={nomTable} type="button" disabled={!t} aria-pressed={choisie} style={{ ...choix(choisie), opacity: !t || ((prise || fermee(t)) && !choisie) ? 0.5 : 1 }}
                  // Ce sont des choix, l'un ou l'autre : la table touchée remplace celle qui était posée, et la zone suit.
                  // Déjà posée, elle seule s'en va : une table réunie avec elle reste
                  onClick={() => { if (!t) return; if (choisie) basculerTable(t); else poser(t.nom, t.zone); }}>
                  <span style={{ color: MUTED, fontWeight: 400 }}>{i + 1}.</span> <b>{nomTable}</b> <span style={{ color: MUTED, fontWeight: 400 }}>{suite}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}
      {table.trim() !== "" && (
        <div style={{ ...surligne(ACCENT), borderRadius: 10, padding: "8px 8px 8px 12px", display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <span style={{ flex: "1 1 130px", fontSize: 16, minWidth: 0, overflowWrap: "anywhere" }}>
            <b>{ouEnBref(zone, table)}</b>
            {dOffice && <span style={{ display: "block", ...AIDE }}>Attribuée automatiquement{attribuee?.preferee ? `, ${LIBELLE_TABLE_PREFEREE}` : ""}</span>}
          </span>
          <button type="button" style={{ ...choix(false), flex: "0 1 auto", fontSize: 14 }} onClick={() => { garderClavier("table"); poser("", resa ? zone : zoneVoulue); }}>{resa ? "Retirer" : "Sans table pour l'instant"}</button>
        </div>
      )}
      {explication && <div style={AIDE}>{explication}</div>}
      {!auto && !resa && table.trim() === "" && <span style={{ fontSize: 15 }}>Sans table pour l&apos;instant.</span>}
      {placesTrop != null && (bloquePlace ? (
        <div role="alert" style={{ ...message(MAUVAIS), display: "grid", gap: 8, justifyItems: "start" }}>
          <span><b>{phraseTrop}</b> La réservation ne s&apos;enregistre pas ainsi.</span>
          <button type="button" style={choix(false)} onClick={() => { garderClavier("table"); setQuandMeme(clePlace); setErreur(null); }}>Placer quand même</button>
        </div>
      ) : <div style={aSavoir}>{phraseTrop}{force ? " Placée quand même." : ""}</div>)}
      {horsZone && <div style={aSavoir}>{horsZone}</div>}
      {horsHeures.length > 0 && <div role="status" style={aSavoir}>{horsHeures.join(" ")} Vous pouvez quand même y placer cette réservation.</div>}
      {dejaPrises.map((n) => (
        <div key={n} style={aSavoir}>La table {n} est déjà prise à {tablesPrises.get(cleNom(n))!.map((r) => `${r.heure} (${r.nom})`).join(", ")}.</div>
      ))}
      {proposition && (
        <button type="button" style={{ ...choix(false), minHeight: 56, display: "flex", alignItems: "center", gap: 10, textAlign: "left" }} onClick={() => { garderClavier("table"); prendreProposition(); }}>
          <span style={{ flex: 1, minWidth: 0 }}>
            <b style={{ fontSize: 16 }}>{ouEnBref(proposition.zone, ecrireTables(proposition.tables))}</b>
            <span style={{ display: "block", ...AIDE }}>{proposition.preferee ? `Libre à cette heure, ${LIBELLE_TABLE_PREFEREE}` : "Libre à cette heure"}</span>
          </span>
          <b>Placer</b>
        </button>
      )}
      {table.trim() === "" && !pour && occupe && <span style={AIDE}>{auto ? "La table s'attribue" : "La table proposée s'affiche"} dès que la date et l&apos;heure sont choisies.</span>}
      {dOffice && pour && !connu && <span role="status" style={AIDE}>La table sera attribuée à l&apos;enregistrement.</span>}
      {dOffice && sansRien && <span style={{ fontSize: 15, lineHeight: 1.4 }}>Sans table. {sansRien.constat}.{sansRien.raison ? ` ${sansRien.raison}` : ""}</span>}
      {!auto && sansRien && !proposition && <div style={aSavoir}>{sansRien.constat}.{sansRien.raison ? ` ${sansRien.raison}` : ""}</div>}
      {bloquees.length > 0 && <div style={aSavoir}>{bloquees.length > 1 ? `Les tables ${bloquees.join(", ")} sont bloquées` : `La table ${bloquees[0]} est bloquée`} dans le plan de salle : elle{bloquees.length > 1 ? "s ne sont" : " n'est"} jamais proposée{bloquees.length > 1 ? "s" : ""} d&apos;office. Vous pouvez quand même y placer cette réservation.</div>}
      {inconnues.length > 0 && <div style={aSavoir}>{inconnues.join(", ")} : pas dans le plan de salle. Pour réunir des tables, séparez-les par +.</div>}

      <Ligne encadree titre={table.trim() ? "Changer ou réunir" : "Choisir une table"} valeur={zoneVue ? LIBELLE_ZONE[zoneVue] : "Toutes les zones"} vide {...repli("table")}>
        <div role="group" aria-label="Voir les tables de" style={RANGEE}>
          <span style={{ ...ETIQUETTE, margin: 0, flex: "1 1 100%" }}>Voir les tables de</span>
          {([null, ...ZONES] as (ZoneResa | null)[]).map((z) => <button key={z ?? "toutes"} type="button" aria-pressed={zoneVue === z} style={choix(zoneVue === z)} onClick={() => setZoneTables(z)}>{z ? LIBELLE_ZONE[z] : "Toutes"}</button>)}
        </div>
        {tablesZone.length > 0 && (
          <>
            <div role="group" aria-label="Tables" style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(92px, 1fr))", gap: 8 }}>
              {tablesZone.map((t) => {
                const choisie = choisies.includes(cleNom(t.nom)), prise = tablesPrises.get(cleNom(t.nom)), close = fermee(t);
                return (
                  <button key={t.id} type="button" aria-pressed={choisie} title={prise ? `Déjà prise à ${prise.map((r) => r.heure).join(", ")}` : t.bloquee ? "Table bloquée dans le plan de salle" : close ? heuresDe(t) : undefined}
                    style={{ ...choix(choisie), padding: "6px 4px", minHeight: 52, display: "grid", justifyItems: "center", lineHeight: 1.25, opacity: (prise || close) && !choisie ? 0.5 : 1, ...(t.bloquee ? { border: `1px dashed ${choisie ? ACCENT : BORD}`, color: choisie ? SOMBRE : FAIBLE } : {}) }} onClick={() => basculerTable(t)}>
                    <b style={{ fontSize: 16 }}>{t.nom}</b> <span style={{ color: t.bloquee ? FAIBLE : MUTED, fontWeight: 500, fontSize: 12.5 }}>{t.max} p{prise ? ` · ${prise[0].heure}` : t.bloquee ? " · bloquée" : close ? " · fermée" : ""}</span>
                  </button>
                );
              })}
            </div>
            <div style={AIDE}>{dOffice && table ? "Touchez une table pour la choisir à la place, puis d'autres pour les réunir." : "Touchez plusieurs tables pour les réunir."} Une table grisée est prise pendant le temps de table de cette réservation{tablesZone.some(fermee) ? ", ou fermée à cette heure d'arrivée" : ""}.{tablesZone.some((t) => t.bloquee) ? " Une table en pointillé est bloquée dans le plan de salle." : ""}</div>
          </>
        )}
        <label><span style={ETIQUETTE}>Ou écrire le numéro</span><input value={table} onChange={(e) => ecrireTable(e.target.value)} placeholder="12, ou 12 + 13" maxLength={200} autoComplete="off" style={SAISIE} /></label>
      </Ligne>
    </Cadre>
  );

  const ouiNon = (valeur: boolean, choisir: (v: boolean) => void) => (
    <div style={RANGEE}>{[true, false].map((v) => <button key={String(v)} type="button" aria-pressed={valeur === v} style={{ ...choix(valeur === v), minWidth: 80 }} onClick={() => choisir(v)}>{v ? "Oui" : "Non"}</button>)}</div>
  );
  const cadreDetails = (
    <Cadre titre="Détails" sansMarge>
      <Ligne titre="Note" valeur={notes.trim() || "Anniversaire, chaise haute…"} vide={!notes.trim()} {...repli("note")}>
        <textarea aria-label="Note pour cette réservation" value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} maxLength={500} placeholder="Anniversaire, chaise haute, poussette…" style={ZONE_TEXTE} />
      </Ligne>
      {!prisParEnVue && <Ligne titre="Prise par" valeur={prisPar || "Non précisé"} vide={!prisPar} {...repli("prisPar")}>{champPrisPar}</Ligne>}
      {!exige.email && <Ligne titre="E-mail" valeur={email || "Aucun"} vide={!email} {...repli("email")}>{champEmail}</Ligne>}
      {courrielPropose && (
        <Ligne titre="E-mail de confirmation" valeur={avecCourriel ? "Oui" : "Non"} {...repli("courriel")}>
          {ouiNon(avecCourriel, setCourrielChoisi)}
          <div style={AIDE}>
            {levablePar && !avecCourriel ? "L'option est levée : aucun e-mail ne part, sauf si vous choisissez Oui." : avecCourriel ? "Le client reçoit sa confirmation à cette adresse à l'enregistrement."
              : courrielChoisi === null ? `Adresse reprise de ${adresseCopiee ? "la réservation copiée" : "la fiche du client"} : aucun e-mail ne part, sauf si vous choisissez Oui.`
              : "Aucun e-mail ne part pour cette réservation."}
          </div>
        </Ligne>
      )}
      {/* Jardin fermé par le réglage ou hors saison : la météo n'y changera rien, la question ne se pose pas (comme sur le site).
          Pluie annoncée : elle reste, la prévision peut changer. Un souhait déjà noté reste visible, pour pouvoir le retirer. */}
      {(jardin || !jardinSvc || !(["ferme", "hors_saison"] as string[]).includes(jardinSvc.raison)) && (
        <Ligne titre="Jardin s'il fait beau" valeur={jardin ? "Oui" : "Non"} vide={!jardin} {...repli("jardin")}>{ouiNon(jardin, setJardin)}</Ligne>
      )}
      <Ligne titre="Civilité" valeur={civilite ? LIBELLE_CIVILITE[civilite] : "Non précisée"} vide={!civilite} {...repli("civilite")}>
        <div style={RANGEE}>{CIVILITES.map((c) => <button key={c} type="button" aria-pressed={civilite === c} style={{ ...choix(civilite === c), minWidth: 80 }} onClick={() => setCivilite(civilite === c ? null : c)}>{LIBELLE_CIVILITE[c]}</button>)}</div>
      </Ligne>
      {telValide && (
        <Ligne titre="Note sur le client" valeur={noteClient?.trim() || "Aucune"} vide={!noteClient?.trim()} {...repli("noteClient")}>
          <textarea aria-label="Note sur le client" value={noteClient ?? ""} onChange={(e) => setNoteClient(e.target.value)} rows={3} placeholder="Ce qu'il est bon de savoir pour ses prochaines venues" style={ZONE_TEXTE} />
          <div style={AIDE}>Gardée sur la fiche du client, pour ses prochaines venues.</div>
        </Ligne>
      )}
      <Ligne titre="Réservé par" valeur={LIBELLE_ORIGINE[origine]} {...repli("origine")}>
        <div style={RANGEE}>{ORIGINES.filter((o) => o !== "en_ligne" || origine === "en_ligne").map((o) => <button key={o} type="button" aria-pressed={origine === o} style={choix(origine === o)} onClick={() => setOrigine(o)}>{LIBELLE_ORIGINE[o]}</button>)}</div>
      </Ligne>
    </Cadre>
  );

  const instantOption = option && limite && (option.jour < instant.jour || (option.jour === instant.jour && option.heure <= instant.heure));
  const dateCourte = (d: { jour: string; heure: string }) => `${d.jour ? `${d.jour.slice(8)}/${d.jour.slice(5, 7)}` : "date à choisir"} à ${d.heure || "…"}`;
  const cadreReperes = !enrichie ? (
    <div style={{ ...AIDE, padding: "0 4px" }}>Étiquettes (type d&apos;événement), couleur et « sous option » : bientôt disponible.</div>
  ) : (
    <Cadre titre="Repères" sansMarge>
      <div style={{ padding: "12px 16px", borderBottom: `1px solid ${BORD_LIGNE}`, display: "grid", gap: 8 }}>
        <div style={{ ...RANGEE, justifyContent: "space-between" }}>
          <span style={{ fontSize: 15, fontWeight: 600 }}>Étiquettes</span>
          <button type="button" style={choix(false)} disabled={!catalogueResa} onClick={() => setChoixEtiquettes(true)}>{etiquettes.length > 0 ? "Changer" : "Choisir"}</button>
        </div>
        {etiquettes.length > 0 ? <div style={RANGEE}><EtiquettesResa r={{ etiquettes }} catalogue={catalogueResa} /></div>
          : <span style={AIDE}>{!catalogueResa ? "Les étiquettes n'ont pas pu être lues." : resa?.etiquettes_masquees ? "" : "Anniversaire, mariage, séminaire…"}</span>}
        {resa?.etiquettes_masquees && <span style={{ ...AIDE, fontWeight: 600 }}>{ETIQUETTES_MASQUEES}</span>}
      </div>
      <Ligne titre="Couleur" valeur={couleur ? LIBELLE_TEINTE[couleur] : "Aucune"} vide={!couleur} {...repli("couleur")}>
        <ChoixCouleur valeur={couleur} choisir={setCouleur} />
        <div style={AIDE}>Pour la repérer dans la liste et sur le plan. La couleur de l&apos;état ne change pas.</div>
      </Ligne>
      {!passage && (ATTENDUS as string[]).includes(statut) && (
        <Ligne titre="Sous option" valeur={option ? `Jusqu'au ${dateCourte(option)}` : "Non"} vide={!option} {...repli("option")}>
          <div style={RANGEE}>
            <button type="button" aria-pressed={!!option} style={{ ...choix(!!option), minWidth: 80 }} onClick={() => setOption(option ?? optionDepart ?? limiteParDefaut(dateAChoisir ? "" : date, instant) ?? { jour: "", heure: "" })}>Oui</button>
            <button type="button" aria-pressed={!option} style={{ ...choix(!option), minWidth: 80 }} onClick={() => setOption(null)}>{optionDepart ? "Lever l'option" : "Non"}</button>
          </div>
          {option && (
            <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 8 }}>
              <label><span style={ETIQUETTE}>Date limite</span><input id={idDe("option")} type="date" value={option.jour} onChange={(e) => setOption({ ...option, jour: e.target.value })} style={{ ...SAISIE, ...enErreur("option") }} /></label>
              <label><span style={ETIQUETTE}>Heure limite</span><input type="time" value={option.heure} onChange={(e) => setOption({ ...option, heure: e.target.value })} style={{ ...SAISIE, ...enErreur("option") }} /></label>
            </div>
          )}
          {instantOption && <div style={{ color: OCRE_FONCE, fontSize: 13.5, fontWeight: 600 }}>Cette limite est déjà passée.</div>}
          {option && limite && !dateAChoisir && heureLue && `${option.jour} ${option.heure}` > `${date} ${heureLue}` && <div style={{ color: OCRE_FONCE, fontSize: 13.5, fontWeight: 600 }}>Cette limite tombe après l&apos;heure de la réservation.</div>}
          <div style={AIDE}>{option ? "La table est gardée comme pour une réservation confirmée. Le client ne reçoit pas d'e-mail de confirmation tant que l'option n'est pas levée, et rien ne s'annule seul quand la limite passe." : "Pour garder une table en attendant la réponse du client."}</div>
        </Ligne>
      )}
    </Cadre>
  );

  const cadreEtat = resa && (
    <Cadre titre="État">
      <div role="group" aria-label="État" style={RANGEE}>{STATUTS.map((s) => <button key={s} type="button" aria-pressed={statut === s} style={choix(statut === s)} onClick={() => setStatut(s)}>{LIBELLE_STATUT[s]}</button>)}</div>
    </Cadre>
  );
  const cadreEchanges = resa && (!estPassage(resa.origine, resa.statut) || suivi.length > 0) && (
    <Cadre titre="Suivi">
      {!estPassage(resa.origine, resa.statut) && (
        <EchangesClient resa={resa} reglages={reglages} lienSuivi={lienSuivi} maintenant={instant}
          ouvrirMessage={() => echanger("message")} ouvrirHoraire={() => echanger("horaire")} retirer={() => echanger("retirer")} />
      )}
      {suivi.length > 0 && <div style={{ display: "grid", gap: 4, fontSize: 13.5 }}>{suivi.map((l, i) => <div key={i} style={{ color: l.rate ? OCRE_FONCE : SOMBRE }}>{l.texte}</div>)}</div>}
    </Cadre>
  );

  const deuxColonnes: CSSProperties = large ? { display: "grid", gridTemplateColumns: "minmax(0, 1fr) minmax(0, 1fr)", gap: 14, alignItems: "start" } : PILE;
  const contenu = parcours ? (
    etape === 1 ? <>{cadreQuand}{explication && <div role="status" style={message(INFO)}>{explication}</div>}{blocAlertes}</> : <>{blocAlertes}{cadreQui}{cadreTable}{cadreReperes}{cadreDetails}</>
  ) : (
    <div style={deuxColonnes}>
      <div style={PILE}>{cadreQuand}{blocAlertes}{passage && cadreTable}{cadreEtat}</div>
      <div style={PILE}>{cadreQui}{!passage && cadreTable}{cadreReperes}{cadreDetails}{cadreEchanges}</div>
    </div>
  );

  const grosBouton: CSSProperties = { ...PRINCIPAL, minHeight: 50, fontSize: 16, flex: "1 1 200px", maxWidth: 460 };
  const avisPied: CSSProperties = { ...message(MAUVAIS), flex: "1 1 100%", boxSizing: "border-box", fontWeight: 600 };
  const pied = aSupprimer ? (
    <>
      <span style={{ fontSize: 14.5, fontWeight: 600, flex: "1 1 200px" }}>Supprimer cette réservation ?</span>
      <button type="button" style={{ ...BTN, minHeight: 48, minWidth: 80 }} onClick={() => setASupprimer(false)}>Non</button>
      <button type="button" style={{ ...plein(MAUVAIS), minHeight: 48 }} disabled={envoi} onClick={supprimer}>Oui, supprimer</button>
    </>
  ) : (
    <>
      {depassee && <div role="alert" style={avisPied}>{ERREUR_FICHE_DEPASSEE}</div>}
      {erreurVue ? <div role="alert" style={avisPied}>{erreurVue.texte}</div>
        : manques.length > 0 && !depassee && <div style={{ ...AIDE, flex: "1 1 100%" }}>Il manque : {manques.map(([, libelle]) => libelle).join(", ")}.</div>}
      {/* Supprimer ne laisse aucune trace : managers et direction seulement (le serveur le contrôle aussi). Les autres ont « Annulé ». */}
      {resa && manager && <button type="button" style={{ ...BTN, border: "none", background: "transparent", color: MAUVAIS, minHeight: 48 }} onClick={() => setASupprimer(true)}>Supprimer</button>}
      {parcours && etape === 2 && <button type="button" style={{ ...BTN, minHeight: 50, fontSize: 15 }} onClick={() => allerA(1)}>Retour</button>}
      {parcours && etape === 1
        ? <button type="button" style={grosBouton} onClick={() => { if (controlerQuand()) allerA(2); }}>Continuer</button>
        : <button type="button" style={{ ...grosBouton, opacity: envoi || depassee ? 0.6 : 1 }} disabled={envoi || depassee} onClick={() => void enregistrer()}>{envoi ? "Enregistrement…" : resa ? "Enregistrer" : "Enregistrer la réservation"}</button>}
    </>
  );

  const bandeStyle: CSSProperties = { background: "#fff", borderBottom: `1px solid ${BORD}`, padding: "8px 14px", fontSize: 15, lineHeight: 1.35 };
  const bandeau = !resume ? null : parcours && etape === 2 ? (
    <div style={bandeStyle}>
      <button type="button" aria-label={`Modifier : ${resume}`} onClick={() => allerA(1)} style={{ ...choix(false), width: "100%", minHeight: 48, display: "flex", alignItems: "center", gap: 10, textAlign: "left" }}>
        <b style={{ flex: 1, minWidth: 0 }}>{resume}</b><span style={{ color: MUTED, fontSize: 13.5 }}>Modifier</span>
      </button>
    </div>
  ) : <div role="status" style={{ ...bandeStyle, padding: "8px 18px", fontWeight: 700 }}>{resume}</div>;

  const titre = resa ? nomComplet(resa) : passage ? "Client de passage" : "Nouvelle réservation";
  const pourQui = modele ? `${modele.id == null ? "Pour" : "Copie de la réservation de"} ${nomComplet(modele)}` : null;
  const sousTitre = resa ? "Modifier la réservation" : passage ? "Installé tout de suite, sans réservation"
    : [parcours ? (etape === 1 ? "Étape 1 sur 2 : quand" : "Étape 2 sur 2 : qui et où") : null, pourQui ?? (parcours ? null : "Prise au téléphone ou sur place")].filter(Boolean).join(" · ");
  return (
    <>
    <Fenetre nom={titre} titre={titre} sousTitre={sousTitre} grande largeur={large ? 1080 : 820} fermer={quitter} bandeau={bandeau} pied={pied}
      actions={<button type="button" aria-label="Fermer" style={{ ...BTN, minHeight: 44, minWidth: 44, fontSize: 20, lineHeight: 1, padding: 0, flex: "none" }} onClick={quitter}>×</button>}>
      <div ref={hautDuTemps} tabIndex={-1} style={{ ...PILE, outline: "none", scrollMarginTop: 18 }}>{contenu}</div>
    </Fenetre>
    {choixEtiquettes && catalogueResa && (
      <SelecteurEtiquettes pourResa max={MAX_ETIQUETTES_RESA} qui={nom.trim() ? nomComplet({ nom: nom.trim(), prenom: prenom.trim() }) : undefined} catalogue={catalogueResa} depart={etiquettes} libre={manager} bouton="Choisir"
        fermer={fermerChoix} valider={(e) => { setEtiquettes(e); setChoixEtiquettes(false); }} />
    )}
    </>
  );
}
