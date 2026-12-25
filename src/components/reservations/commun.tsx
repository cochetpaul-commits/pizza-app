"use client";

import React, { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ACCENT, ATTENTION, BON, BORD, BTN, FOND_SURVOL, INFO, INTERTITRE, MAUVAIS, MUTED, OCRE_FONCE, OSWALD, SOMBRE, foncee, messageEtat, pastille } from "@/components/ui/charte";
import { fetchApi } from "@/lib/fetchApi";
import { absenceEnClair, type Absence } from "@/lib/reservationsAbsence";
import { getParisDate } from "@/lib/dateHelpers";
import { langueEnClair, venuesEnBref } from "@/lib/reservationsImport";
import { COULEUR_TEINTE, ID_ALLERGIES, ID_VIP, etiquettesDe, type CatalogueEtiquettes } from "@/lib/reservationsEtiquettes";
import type { CleFrequence } from "@/lib/reservationsFrequence";
import type { NiveauHabitue } from "@/lib/reservationsNiveaux";
import type { PlatHabituelLu } from "@/lib/reservationsPreferences";
import { afficherTelephone, nomComplet, type ServiceResa } from "@/lib/reservations";
import { useBureau } from "@/hooks/useBureau";
import { ListeEtiquettes, PiluleEtiquette } from "@/components/reservations/PiluleEtiquette";
import { TagAbsence, TagFrequence, TagStatut } from "@/components/reservations/TagsClient";

/**
 * Ce que le cahier et ses fenêtres (fiche client, message, nouvel horaire) ont en commun : quelques styles de la
 * charte, la fenêtre posée par-dessus la page, et le résumé d'un client connu.
 */
/** Bouton plein : le bord s'écrit en une seule propriété, React se plaint sinon quand le bouton change d'état */
export const plein = (couleur: string): CSSProperties => ({ ...BTN, background: couleur, border: `1px solid ${couleur}`, color: "#fff" });
export const PRINCIPAL: CSSProperties = plein(ACCENT);
/** Message d'état : surligné à la couleur de l'état (charte) */
export const message = messageEtat;
export const ETIQUETTE: CSSProperties = { ...INTERTITRE, display: "block", marginBottom: 6 };
export const jourCourt = (jour: string) => new Date(`${jour}T12:00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });

export const SERVICES: ServiceResa[] = ["midi", "soir"];
export const LIBELLE_SERVICE: Record<ServiceResa, string> = { midi: "Midi", soir: "Soir" };
/** L'heure qu'il est à Paris, HH:MM */
export const maintenant = () => {
  const p = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date());
  const h = Number(p.find((x) => x.type === "hour")?.value ?? 0), m = Number(p.find((x) => x.type === "minute")?.value ?? 0);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
};

/** La couleur d'un état, dans la liste du jour comme sur la fiche client */
export { COULEUR_ETAT as COULEUR_STATUT } from "@/lib/reservationsSurTable";

export async function lireErreur(res: Response): Promise<string> {
  const j = (await res.json().catch(() => null)) as { error?: string } | null;
  return j?.error ?? "L'enregistrement n'a pas abouti. Réessayez.";
}

/**
 * Fermer avec Échap, pour une fenêtre posée par-dessus le cahier. La touche est prise avant le volet ouvert dessous
 * (la fiche d'une réservation) : Échap ne ferme que la fenêtre du dessus. Deux fenêtres l'une sur l'autre (le choix
 * des étiquettes par-dessus la fiche client) : la pile dit laquelle est au-dessus.
 */
const PILE_FENETRES: object[] = [];
const dessus = (jeton: object) => PILE_FENETRES[PILE_FENETRES.length - 1] === jeton;
export function useEchap(fermer: () => void) {
  const jeton = useRef<object>({});
  useEffect(() => {
    const moi = jeton.current;
    PILE_FENETRES.push(moi);
    return () => { const i = PILE_FENETRES.indexOf(moi); if (i >= 0) PILE_FENETRES.splice(i, 1); };
  }, []);
  useEffect(() => {
    const touche = (e: KeyboardEvent) => { if (e.key === "Escape" && dessus(jeton.current)) { e.stopPropagation(); fermer(); } };
    document.addEventListener("keydown", touche, true);
    return () => document.removeEventListener("keydown", touche, true);
  }, [fermer]);
  return jeton;
}

/** En dessous, ce n'est pas un clavier (barre d'adresse qui se replie) */
const CLAVIER_MIN = 120;
/** Clavier ouvert, sous cette hauteur visible (téléphone couché) : titre et boutons fixes ne laisseraient plus voir le contenu */
const HAUTEUR_SERREE = 320;
/**
 * La place que le clavier de l'écran prend sur la page, en haut et en bas. L'iPhone et l'iPad ne réduisent pas la page
 * quand le clavier s'ouvre : sans cela, le bouton collé en bas d'une fenêtre passerait dessous.
 * `serre` : ce qui reste à l'écran est trop bas pour garder des bandes fixes.
 */
export function useClavier(actif: boolean): { haut: number; bas: number; serre: boolean } {
  const [marges, setMarges] = useState({ haut: 0, bas: 0, serre: false });
  useEffect(() => {
    const vue = window.visualViewport;
    if (!actif || !vue) return;
    const mesurer = () => {
      // Page agrandie avec deux doigts : la partie visible rétrécit sans clavier
      const ouvert = vue.scale < 1.05 && window.innerHeight - vue.height > CLAVIER_MIN;
      const haut = ouvert ? Math.round(vue.offsetTop) : 0, bas = ouvert ? Math.max(0, Math.round(window.innerHeight - vue.offsetTop - vue.height)) : 0;
      const serre = ouvert && vue.height < HAUTEUR_SERREE;
      setMarges((m) => (m.haut === haut && m.bas === bas && m.serre === serre ? m : { haut, bas, serre }));
    };
    mesurer();
    vue.addEventListener("resize", mesurer);
    vue.addEventListener("scroll", mesurer);
    return () => { vue.removeEventListener("resize", mesurer); vue.removeEventListener("scroll", mesurer); };
  }, [actif]);
  return marges;
}

const FOCUSABLES = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
/**
 * Une fenêtre centrée par-dessus la page (rayon 16) : titre, sous-titre, contenu qui défile, pied de boutons.
 * Elle prend le clavier à son ouverture (sauf si un de ses champs l'a déjà pris) et le garde : Tab tourne dans la
 * fenêtre, il ne retombe pas sur le bouton resté dessous. Un clic à côté ne la ferme que s'il a commencé à côté :
 * une sélection de texte relâchée sur le voile ne ferme rien. `fermer` peut poser une question avant de fermer.
 * `grande` : tout l'écran sur téléphone ; ailleurs une hauteur fixe, qui ne saute pas quand le contenu change (onglets,
 * recherche), et un fond crème sous les cadres blancs. Clavier de l'écran ouvert, elle se loge au-dessus de lui.
 * `bandeau` : une bande sous le titre, qui reste en vue quand le contenu défile ; elle s'efface clavier ouvert, pour laisser
 * la place à la saisie (n'y mettre aucun champ). Téléphone couché, clavier ouvert : titre et pied défilent avec le contenu.
 */
export function Fenetre({ nom, titre, sousTitre, fermer, pied, largeur = 480, grande = false, actions, bandeau, children }: {
  nom: string; titre: ReactNode; sousTitre?: ReactNode; fermer: () => void; pied: ReactNode; largeur?: number; grande?: boolean;
  /** À droite du titre (appeler, fermer) */
  actions?: ReactNode; bandeau?: ReactNode; children: ReactNode;
}) {
  const clavier = useClavier(grande);
  const jeton = useEchap(fermer);
  const pleinEcran = !useBureau() && grande;
  const cadre = useRef<HTMLDivElement>(null);
  const appuiSurVoile = useRef(false);
  useEffect(() => {
    const c = cadre.current;
    if (c && !c.contains(document.activeElement)) c.focus();
  }, []);
  // Le clavier vient de réduire la fenêtre : le champ où l'on écrit reste en vue
  useEffect(() => {
    if (clavier.bas > 0 && cadre.current?.contains(document.activeElement)) document.activeElement?.scrollIntoView({ block: "nearest" });
  }, [clavier.bas, clavier.serre]);
  // Le clavier se referme sur un téléphone couché : le contenu défile de nouveau seul, et repartirait du haut
  const dernierChamp = useRef<Element | null>(null), etaitSerre = useRef(false);
  useEffect(() => {
    if (etaitSerre.current && !clavier.serre) dernierChamp.current?.scrollIntoView({ block: "nearest" });
    etaitSerre.current = clavier.serre;
  }, [clavier.serre]);
  // Écouté sur la page entière : le bouton qu'on vient d'actionner a pu disparaître (« Modifier », « Retirer »), le
  // clavier n'est alors plus sur rien, et la touche Tab doit quand même revenir dans la fenêtre du dessus
  useEffect(() => {
    const tourner = (e: KeyboardEvent) => {
      const c = cadre.current;
      if (e.key !== "Tab" || !c || !dessus(jeton.current)) return;
      const liste = Array.from(c.querySelectorAll<HTMLElement>(FOCUSABLES)).filter((x) => x.getClientRects().length > 0);
      if (liste.length === 0) { e.preventDefault(); c.focus(); return; }
      const premier = liste[0], dernier = liste[liste.length - 1], actif = document.activeElement;
      if (!c.contains(actif)) { e.preventDefault(); (e.shiftKey ? dernier : premier).focus(); }
      else if (e.shiftKey && (actif === premier || actif === c)) { e.preventDefault(); dernier.focus(); }
      else if (!e.shiftKey && actif === dernier) { e.preventDefault(); premier.focus(); }
    };
    document.addEventListener("keydown", tourner);
    return () => document.removeEventListener("keydown", tourner);
  }, [jeton]);
  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 1000, background: "rgba(26,26,26,.35)", display: "flex", alignItems: "center", justifyContent: "center", padding: pleinEcran ? `${clavier.haut}px 0 ${clavier.bas}px` : `${clavier.haut + 12}px 12px ${clavier.bas + 12}px`, boxSizing: "border-box" }}
      onMouseDown={(e) => { appuiSurVoile.current = e.target === e.currentTarget; }}
      onClick={() => { const dehors = appuiSurVoile.current; appuiSurVoile.current = false; if (dehors) fermer(); }}>
      <div ref={cadre} tabIndex={-1} role="dialog" aria-modal="true" aria-label={nom} onClick={(e) => e.stopPropagation()} onFocus={(e) => { dernierChamp.current = e.target; }}
        style={{ outline: "none", background: grande ? FOND_SURVOL : "#fff", border: pleinEcran ? "none" : `1px solid ${BORD}`, borderRadius: pleinEcran ? 0 : 16, width: "100%", maxWidth: pleinEcran ? "none" : largeur, height: pleinEcran ? "100%" : grande ? "min(100%, 860px)" : undefined, maxHeight: "100%", boxSizing: "border-box", display: "flex", flexDirection: "column", overflow: "hidden", ...(clavier.serre ? { overflowY: "auto", overscrollBehavior: "contain" } : {}) }}>
        <div style={{ padding: pleinEcran ? "calc(14px + env(safe-area-inset-top, 0px)) 14px 12px" : "16px 18px 10px", display: "flex", gap: 10, alignItems: "flex-start", ...(grande ? { background: "#fff", borderBottom: `1px solid ${BORD}` } : {}) }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontFamily: OSWALD, fontWeight: 700, fontSize: 18, textTransform: "uppercase", letterSpacing: ".02em", lineHeight: 1.15, color: SOMBRE, overflowWrap: "anywhere" }}>{titre}</div>
            {sousTitre && <div style={{ color: MUTED, fontSize: 13, marginTop: 2 }}>{sousTitre}</div>}
          </div>
          {actions}
        </div>
        {clavier.bas > 0 ? null : bandeau}
        <div style={{ ...(clavier.serre ? { flex: "none" } : { flex: 1, minHeight: 0, overflowY: "auto" }), overscrollBehavior: "contain", padding: grande ? (pleinEcran ? 14 : 18) : "4px 18px 14px", display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 14, alignContent: "start" }}>{children}</div>
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", alignItems: "center", flexWrap: "wrap", padding: pleinEcran ? (clavier.bas > 0 ? "8px 14px" : "10px 14px calc(12px + env(safe-area-inset-bottom, 0px))") : "10px 18px 14px", borderTop: `1px solid ${BORD}`, ...(grande ? { background: "#fff" } : {}) }}>{pied}</div>
      </div>
    </div>
  );
}

/** Le client connu sous un numéro, tel que /api/reservations et /api/reservations/clients le rendent */
export type ClientConnu = {
  id: string; nom: string; telephone: string; email: string | null; notes: string | null;
  /** Venues du cahier et réservations comptées par l'ancien outil, ensemble */
  visites: number; derniere: string | null; absences: number;
  /** Réservations annulées dans le cahier */
  annulations?: number;
  /** Ce que l'import du fichier clients a repris (absent tant que la base ne le porte pas) */
  prenom?: string | null; civilite?: string | null; visites_importees?: number; /** Son tag de fréquence ; null : pas encore calculable */ frequence?: CleFrequence | null; /** Son dernier no-show, tant qu'il n'est pas revenu */ absence?: Absence | null; absence_importee?: boolean; bloque?: boolean; etiquettes?: string[]; langue?: string | null; optin_email?: boolean; optin_email_le?: string | null;
  optin_sms?: boolean; optin_sms_le?: string | null;
  /** Vrai : la fiche porte des étiquettes que cette personne n'a pas le droit de lire */
  etiquettes_masquees?: boolean;
  /** Ses tables préférées, dans l'ordre (noms de tables du plan) ; vide tant que la base ne porte pas la colonne */
  tables_preferees?: string[];
  /** Celles de ses tables préférées qui ne sont plus dans le plan de salle */
  tables_hors_plan?: string[];
  /** Ses plats habituels, chacun marqué « plus à la carte » s'il n'y est plus */
  plats_habituels?: PlatHabituelLu[];
  /** Faux : la carte n'a pas pu être lue, « plus à la carte » n'est donc pas vérifié */
  carte_lue?: boolean;
  /** Faux tant que la base ne porte pas les deux colonnes des préférences (elles ne s'écrivent pas encore) */
  preferences?: boolean;
  /** Faux tant que la base ne porte pas les colonnes de l'import */
  complete?: boolean;
  /** Ses réservations du cahier, de la plus récente à la plus ancienne (50 au plus) */
  reservations?: { jour: string; heure: string; couverts: number; statut: string; zone?: string | null; table_label?: string | null; pris_par?: string | null; origine?: string | null; created_at?: string | null }[];
  reservations_total?: number;
};

/** À la place de « aucune étiquette » quand il en existe que la personne ne peut pas lire : ce peut être une allergie */
export const ETIQUETTES_MASQUEES = "D'autres informations sont réservées : demandez à un manager.";

/** La fiche d'un client par son numéro ou son identifiant (le numéro ne passe alors pas dans l'adresse) et le catalogue des étiquettes (leurs couleurs) ; client null s'il n'en a pas, ou si la lecture n'a pas abouti */
export type ClientLu = { client: ClientConnu | null; catalogue: CatalogueEtiquettes | null };
export async function lireClient(par: { telephone: string } | { id: string }): Promise<ClientLu> {
  const res = await fetchApi(`/api/reservations?${"id" in par ? `client=${encodeURIComponent(par.id)}` : `telephone=${encodeURIComponent(par.telephone)}`}`).catch(() => null);
  const j = res && res.ok ? ((await res.json().catch(() => null)) as { client: ClientConnu | null; catalogueEtiquettes?: CatalogueEtiquettes } | null) : null;
  return { client: j?.client ?? null, catalogue: j?.catalogueEtiquettes ?? null };
}

/** Les pilules d'un client, à la suite : VIP, statut et fréquence d'abord, allergies, puis les autres étiquettes. Rend un fragment. */
export function PilulesClient({ noms, catalogue, niveaux, venues, frequence, absence }: { absence?: Absence | null; noms: readonly string[]; /** Pour les couleurs ; sans lui, tout est en gris */ catalogue: CatalogueEtiquettes | null; niveaux: readonly NiveauHabitue[]; venues: number | null; frequence: CleFrequence | null | undefined }) {
  const de = (id: string) => (catalogue ? etiquettesDe(catalogue, noms, [id]) : []);
  const vip = de(ID_VIP), allergies = de(ID_ALLERGIES), vues = new Set([...vip, ...allergies].map((e) => e.nom));
  return (
    <>
      {vip.map((e) => <PiluleEtiquette key={e.nom} nom={e.nom} couleur={COULEUR_TEINTE[e.couleur]} choisie />)}
      <TagStatut niveaux={niveaux} venues={venues} />
      <TagFrequence frequence={frequence} />
      <TagAbsence absence={absence} />
      {allergies.map((e) => <PiluleEtiquette key={e.nom} nom={e.nom} couleur={COULEUR_TEINTE[e.couleur]} />)}
      <ListeEtiquettes catalogue={catalogue} noms={noms.filter((e) => !vues.has(e))} />
    </>
  );
}

/** « 2 absences », ou « déjà pas venu » quand seul l'ancien outil le dit ; null : rien à dire */
export const absencesEnBref = (c: Pick<ClientConnu, "absences" | "absence_importee">): string | null =>
  (c.absences > 0 ? `${c.absences} absence${c.absences > 1 ? "s" : ""}` : c.absence_importee ? "déjà pas venu" : null);

/** Un client reconnu, en bref : nom, étiquettes, numéro et e-mail, venues et absences. L'accord pour les e-mails se lit sur sa fiche et dans les cases de la prise. */
export function ResumeClient({ client, catalogue, niveaux, absence }: { /** Le no-show à rappeler pour cette réservation ; null : aucun */ absence: Absence | null; client: ClientConnu; /** Les niveaux d'habitués réglés ; vide : seul le nombre de venues se montre */ niveaux: readonly NiveauHabitue[]; catalogue: CatalogueEtiquettes | null }) {
  const absences = absencesEnBref(client), langue = langueEnClair(client.langue);
  const PETIT: CSSProperties = { fontSize: 13, color: MUTED, overflowWrap: "anywhere" };
  return (
    <div role="group" aria-label="Client connu" style={{ ...message(client.bloque ? MAUVAIS : absences ? ATTENTION : BON), padding: "8px 12px", display: "grid", gap: 3 }}>
      <span style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
        <b style={{ fontSize: 15.5, lineHeight: 1.25, color: SOMBRE, overflowWrap: "anywhere" }}>{nomComplet(client) || "Sans nom"}</b>
        <PilulesClient noms={client.etiquettes ?? []} catalogue={catalogue} niveaux={niveaux} venues={client.visites} frequence={client.frequence} absence={absence} />
        {langue && <span style={pastille(INFO)}>Langue : {langue}</span>}
      </span>
      <span style={PETIT}>{[afficherTelephone(client.telephone), client.email].filter(Boolean).join(" · ")}</span>
      <span style={PETIT}>{venuesEnBref(client.visites, client.derniere, getParisDate())}{absences && <b style={{ color: OCRE_FONCE }}> · {absences}</b>}</span>
      {absence && <span role="alert" style={{ fontWeight: 700, color: foncee(MAUVAIS) }}>{absenceEnClair(absence, getParisDate())} Vérifiez son numéro et sa venue avec lui.</span>}
      {client.etiquettes_masquees && <span style={{ fontWeight: 600 }}>{ETIQUETTES_MASQUEES}</span>}
    </div>
  );
}
