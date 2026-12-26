"use client";

import React, { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { AlertTriangle, AtSign, CalendarDays, CalendarPlus, ChevronDown, ChevronRight, Clock, History, LayoutGrid, Mail, MapPin, MessageSquare, NotebookPen, Phone, Sun, Timer, Undo2, User, Users, type LucideIcon } from "lucide-react";
import { ACCENT, BON, BORD, BORD_LIGNE, BTN, CADRE, FAIBLE, FOND_SURVOL, INFO, INTERTITRE, MAUVAIS, MUTED, OCRE_FONCE, OSWALD, SOMBRE, alpha, foncee, pastille, teinte } from "@/components/ui/charte";
import { CasePicto, DELAI_ARME_MS, GRILLE_TUILES, STYLE_TUILES, TuileEtat, type LigneMenu } from "@/components/ui/MenuFlottant";
import { fetchApi } from "@/lib/fetchApi";
import { LIBELLE_ORIGINE, LIBELLE_STATUT, LIBELLE_ZONE, RAISON_VERROU, VENUS, afficherTelephone, dureeTexte, journalEnClair, nomComplet, reglesCreneau, trancheDe, type ReglagesResa, type Reservation } from "@/lib/reservations";
import { accordEnClair, venuesEnBref } from "@/lib/reservationsImport";
import { tempsATable } from "@/lib/reservationsAssises";
import type { Absence } from "@/lib/reservationsAbsence";
import type { CleFrequence } from "@/lib/reservationsFrequence";
import { venuesHorsVisite, type NiveauHabitue } from "@/lib/reservationsNiveaux";
import { ID_ALLERGIES, etiquettesDe, type CatalogueEtiquettes } from "@/lib/reservationsEtiquettes";
import { MAX_ETIQUETTES_RESA } from "@/lib/reservationsPrise";
import { contexteService, hautContexte } from "@/lib/reservationsContexte";
import { auteurDe, fil, lignesChangement, quandEnClair, reprisePossible, type ReponseHistorique, type Reprise } from "@/lib/reservationsHistorique";
import { COULEUR_RETARD } from "@/lib/reservationsSurTable";
import { COULEUR_STATUT, ETIQUETTES_MASQUEES, Fenetre, LIBELLE_SERVICE, PRINCIPAL, PilulesClient, lireErreur, message, type ClientLu } from "@/components/reservations/commun";
import { PICTO_STATUT } from "@/components/reservations/Pictos";
import { ListeEtiquettes } from "@/components/reservations/PiluleEtiquette";
import { SelecteurEtiquettes } from "@/components/reservations/SelecteurEtiquettes";
import { EtiquettesResa, PastilleOption, type InstantParis } from "@/components/reservations/Reperes";

/**
 * La page d'une réservation (25/12/2026, demande de Paul d'après l'application Zenchef) : la date, l'heure, les couverts et
 * la table en haut, puis quatre onglets. Sur téléphone, toucher une réservation l'ouvre en plein écran, à la place du
 * pop-up ; ailleurs elle s'ouvre par « Détails et historique ». Elle lit, et mène aux gestes qui existent déjà : la
 * modification passe par la fiche, l'état par les mêmes boutons que la liste, l'e-mail par « Envoyer un message ».
 */
export type OngletPage = "reservation" | "contexte" | "client" | "historique";
const ONGLETS: { cle: OngletPage; libelle: string }[] = [{ cle: "reservation", libelle: "Réservation" }, { cle: "contexte", libelle: "Contexte" }, { cle: "client", libelle: "Client" }, { cle: "historique", libelle: "Historique" }];
const PRISE = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" });
const jourLong = (j: string) => new Date(`${j}T12:00:00`).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short", year: "numeric" });

const GROUPE: CSSProperties = { ...CADRE, padding: "0 14px" };
/** Une ligne d'information : un picto, un nom, une valeur ; `texte` sur sa propre ligne quand il est long */
function Info({ picto: Picto, nom, valeur, texte, geste, fin = false }: { picto: LucideIcon; nom: string; valeur?: ReactNode; texte?: ReactNode; /** Un bouton à droite */ geste?: ReactNode; fin?: boolean }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10, minHeight: 50, padding: "6px 0", boxSizing: "border-box", borderBottom: fin ? "none" : `1px solid ${BORD_LIGNE}` }}>
      <Picto size={18} aria-hidden="true" style={{ flex: "none", color: MUTED }} />
      <div style={{ flex: 1, minWidth: 0, display: "grid", gap: 3 }}>
        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: "2px 10px", fontSize: 14.5 }}><span style={{ color: texte || valeur ? MUTED : FAIBLE }}>{nom}</span>{valeur && <span style={{ fontWeight: 600, minWidth: 0, overflowWrap: "anywhere", textAlign: "right" }}>{valeur}</span>}</div>
        {texte && <div style={{ fontSize: 14.5, lineHeight: 1.45, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{texte}</div>}
      </div>
      {geste}
    </div>
  );
}
const ROND: CSSProperties = { ...BTN, boxSizing: "border-box", width: 44, height: 44, padding: 0, borderRadius: 12, display: "inline-flex", alignItems: "center", justifyContent: "center", flex: "none", textDecoration: "none", color: SOMBRE };

export function PageReservation({ r, retard, instant, duJour, reglages, niveaux, venues, frequence, absence, catalogueResa, enrichie, manager, note, lire, etats, actions, modifier, choisirTable, voirClient, ecrire, voirService, reprendre, appliquer, tables, version, onglet: depart = "reservation", fermer }: {
  r: Reservation; retard: boolean; instant: InstantParis; duJour: Reservation[]; reglages: ReglagesResa;
  niveaux: readonly NiveauHabitue[]; venues: number | null; frequence: CleFrequence | null; absence: Absence | null;
  catalogueResa: CatalogueEtiquettes | null; /** La base porte les étiquettes d'une réservation */ enrichie: boolean; manager: boolean;
  /** Un nouvel horaire en attente de réponse, ou une table à replacer */
  note: string | null;
  lire: (clientId: string) => Promise<ClientLu>;
  /** Les changements d'état possibles, et les autres gestes, les mêmes que dans le menu de la liste */
  etats: LigneMenu[]; actions: LigneMenu[];
  /** Absent : réservation terminée, verrouillée (ni fiche, ni étiquettes, ni retour en arrière depuis l'historique) */ modifier?: () => void; /** Absent : elle ne se déplace pas */ choisirTable?: () => void; voirClient: () => void;
  /** « Envoyer un message » ; `inactif` dit pourquoi ce n'est pas possible */
  ecrire: LigneMenu | null;
  voirService: () => void;
  reprendre: (x: Reprise) => Promise<void> | void;
  /** La réservation relue après un enregistrement fait ici (ses étiquettes) */
  appliquer: (r: Reservation) => void;
  /** Les noms des tables du plan : une table disparue ne se reprend pas depuis l'historique */
  tables: ReadonlySet<string>;
  /** Change quand une fiche ou un client vient d'être enregistré : la fiche du client se relit */
  version: number;
  onglet?: OngletPage;
  fermer: () => void;
}) {
  const [onglet, setOnglet] = useState<OngletPage>(depart), [etatsOuverts, setEtatsOuverts] = useState(false);
  const idOnglets = useId(), clientId = r.client_id ?? null;
  const [lu, setLu] = useState<({ id: string } & ClientLu) | null>(null);
  useEffect(() => {
    if (!clientId) return;
    let perimee = false;
    void lire(clientId).then((x) => { if (!perimee) setLu({ id: clientId, ...x }); });
    return () => { perimee = true; };
    // L'état change ses venues : la fiche se relit
  }, [clientId, lire, r.statut, version]);
  // Le second appui d'un double toucher sur la ligne ne tombe pas sur un bouton de la page qui s'ouvre
  const arme = useRef(false);
  useEffect(() => { const t = window.setTimeout(() => { arme.current = true; }, DELAI_ARME_MS); return () => window.clearTimeout(t); }, []);
  const fiche = lu && lu.id === clientId ? lu : null, client = fiche?.client ?? null;
  const allergies = client && fiche?.catalogue ? etiquettesDe(fiche.catalogue, client.etiquettes ?? [], [ID_ALLERGIES]).map((e) => e.nom) : [];
  const nVenues = venues ?? (client ? venuesHorsVisite(client.visites, VENUS.includes(r.statut)) : null);
  const temps = tempsATable(r, instant), couleur = retard ? COULEUR_RETARD : COULEUR_STATUT[r.statut], Picto = retard ? Clock : PICTO_STATUT[r.statut];
  const prise = r.created_at ? new Date(r.created_at) : null, priseLe = prise && !Number.isNaN(prise.getTime()) ? PRISE.format(prise) : null;

  // Les étiquettes de la réservation se posent d'ici, sans ouvrir la fiche
  const [choix, setChoix] = useState(false), [envoi, setEnvoi] = useState(false), [refus, setRefus] = useState<string | null>(null);
  const poserEtiquettes = async (noms: string[]) => {
    setEnvoi(true); setRefus(null);
    const res = await fetchApi("/api/reservations", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: r.id, etiquettes: noms, etiquettes_depart: r.etiquettes ?? [] }) }).catch(() => null);
    setEnvoi(false);
    if (!res || !res.ok) { setRefus(res ? await lireErreur(res) : "Connexion perdue : les étiquettes ne sont pas enregistrées."); return; }
    const j = (await res.json().catch(() => null)) as { reservation?: Reservation } | null;
    if (j?.reservation) appliquer(j.reservation);
    setChoix(false);
  };

  const tuile = (Dessin: LucideIcon, texte: string, dit: string, action?: () => void) => {
    const style: CSSProperties = { ...BTN, borderRadius: 10, minHeight: 44, padding: "4px 12px", display: "flex", alignItems: "center", gap: 8, fontSize: 14.5, fontWeight: 600, background: FOND_SURVOL, minWidth: 0, textAlign: "left" };
    const dedans = <><Dessin size={17} aria-hidden="true" style={{ flex: "none", color: MUTED }} /><span style={{ minWidth: 0, overflowWrap: "anywhere", lineHeight: 1.25 }}>{texte}</span></>;
    return action ? <button type="button" aria-label={dit} style={style} onClick={action}>{dedans}</button> : <div aria-label={dit} style={{ ...style, cursor: "default" }}>{dedans}</div>;
  };
  const aller = (n: number) => { const i = ONGLETS.findIndex((o) => o.cle === onglet), suivant = ONGLETS[(i + n + ONGLETS.length) % ONGLETS.length].cle; setOnglet(suivant); document.getElementById(`${idOnglets}-${suivant}`)?.focus(); };
  const bandeau = (
    <div style={{ background: "#fff", borderBottom: `1px solid ${BORD}`, padding: "10px 14px 0", display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 10 }}>
      <style>{STYLE_TUILES}</style>
      <button type="button" aria-expanded={etatsOuverts} disabled={etats.length === 0} onClick={() => setEtatsOuverts(!etatsOuverts)}
        style={{ minHeight: 44, border: `1.5px solid ${foncee(couleur)}`, borderRadius: 12, background: teinte(couleur, 0.14), color: foncee(couleur), font: "inherit", fontSize: 15, fontWeight: 700, display: "flex", alignItems: "center", gap: 10, padding: "0 14px", cursor: etats.length > 0 ? "pointer" : "default" }}>
        <Picto size={19} aria-hidden="true" /><span style={{ flex: 1, textAlign: "left" }}>{retard ? "En retard" : LIBELLE_STATUT[r.statut]}{temps ? ` · à table depuis ${temps}` : ""}</span>{etats.length > 0 && <ChevronDown size={19} aria-hidden="true" style={{ transform: etatsOuverts ? "rotate(180deg)" : "none" }} />}
      </button>
      {etatsOuverts && <div role="group" aria-label="Changer l'état" style={GRILLE_TUILES}>{etats.map((l) => <TuileEtat key={l.cle} ligne={l} choisir={() => { setEtatsOuverts(false); l.action?.(); }} />)}</div>}
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1.25fr) minmax(0, 1fr)", gap: 8 }}>
        {tuile(CalendarDays, jourLong(r.jour), `Date : ${jourLong(r.jour)}. Modifier`, modifier)}{tuile(Clock, r.heure, `Heure : ${r.heure}. Modifier`, modifier)}
        {tuile(Users, `${r.couverts} couvert${r.couverts > 1 ? "s" : ""}`, `${r.couverts} couverts. Modifier`, modifier)}{tuile(LayoutGrid, r.table_label ? `Table ${r.table_label}` : "Sans table", `${r.table_label ? `Table ${r.table_label}` : "Sans table"}${choisirTable ? ". Choisir sur le plan" : ""}`, choisirTable)}
      </div>
      <div role="tablist" aria-label="Détails de la réservation" style={{ display: "flex", margin: "0 -14px", padding: "0 6px" }}>
        {ONGLETS.map((o) => (
          <button key={o.cle} type="button" role="tab" className="barre-sous-categorie" id={`${idOnglets}-${o.cle}`} aria-controls={`${idOnglets}-page`} aria-selected={onglet === o.cle} tabIndex={onglet === o.cle ? 0 : -1} onClick={() => setOnglet(o.cle)}
            onKeyDown={(e) => { if (e.key === "ArrowRight") aller(1); else if (e.key === "ArrowLeft") aller(-1); }}
            style={{ flex: "1 1 auto", minWidth: 0, minHeight: 44, padding: "0 4px", border: "none", borderBottom: `3px solid ${onglet === o.cle ? ACCENT : "transparent"}`, background: "transparent", fontFamily: "inherit", fontSize: 14, fontWeight: onglet === o.cle ? 700 : 500, color: onglet === o.cle ? SOMBRE : MUTED, cursor: "pointer" }}>{o.libelle}</button>
        ))}
      </div>
    </div>
  );

  const pied = onglet === "contexte" ? { texte: `Voir le ${LIBELLE_SERVICE[r.service].toLowerCase()}`, action: voirService }
    : onglet === "client" ? (r.telephone || clientId ? { texte: "Voir la fiche client", action: voirClient } : null)
      : onglet === "historique" ? (ecrire ? { texte: ecrire.libelle, action: ecrire.action, inactif: ecrire.inactif } : null)
        : modifier ? { texte: "Modifier la réservation", action: modifier } : { texte: "Modifier la réservation", action: undefined, inactif: RAISON_VERROU };

  return (
    <div style={{ display: "contents" }} onClickCapture={(e) => { if (!arme.current && e.detail > 0) { e.preventDefault(); e.stopPropagation(); } }}>
      <Fenetre nom={`Réservation de ${nomComplet(r)}`} grande largeur={620} fermer={fermer} bandeau={bandeau}
        titre={<span style={{ textTransform: "none", letterSpacing: 0, fontFamily: "inherit", fontSize: 19 }}>{nomComplet(r)}</span>}
        sousTitre={
          <span style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center", marginTop: 4 }}>
            {client?.bloque && <span style={pastille(MAUVAIS)}>Bloqué</span>}
            <PilulesClient noms={client?.etiquettes ?? []} catalogue={fiche?.catalogue ?? null} niveaux={niveaux} venues={nVenues} frequence={frequence ?? client?.frequence ?? null} absence={absence} />
          </span>
        }
        actions={<button type="button" aria-label="Fermer" style={{ ...BTN, width: 44, height: 44, flex: "none", fontSize: 20, lineHeight: 1, padding: 0 }} onClick={fermer}>×</button>}
        pied={
          <>
            {pied && "inactif" in pied && pied.inactif && <span style={{ flex: "1 1 100%", color: MUTED, fontSize: 13, textAlign: "center" }}>{pied.inactif}</span>}
            {pied
              ? <button type="button" disabled={!pied.action} style={{ ...PRINCIPAL, minHeight: 48, flex: 1, fontSize: 15, opacity: pied.action ? 1 : 0.5 }} onClick={pied.action}>{pied.texte}</button>
              : <button type="button" style={{ ...BTN, minHeight: 48, flex: 1 }} onClick={fermer}>Fermer</button>}
          </>
        }>
        <div role="tabpanel" id={`${idOnglets}-page`} aria-labelledby={`${idOnglets}-${onglet}`} style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 12, color: SOMBRE }}>
          {onglet === "reservation" && (
            <>
              {note && <div style={{ ...message(OCRE_FONCE), fontWeight: 600 }}>{note}</div>}
              {clientId && fiche && !client && <div role="status" style={message(OCRE_FONCE)}>La fiche du client n&apos;a pas pu être lue : allergies et notes ne sont pas affichées.</div>}
              {enrichie && (
                <button type="button" disabled={!modifier} onClick={() => { setRefus(null); setChoix(true); }} style={{ ...GROUPE, width: "100%", boxSizing: "border-box", minHeight: 52, padding: "8px 14px", font: "inherit", color: SOMBRE, textAlign: "left", cursor: "pointer", display: "flex", alignItems: "center", gap: 10 }}>
                  <span style={{ flex: 1, minWidth: 0, display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
                    {(r.etiquettes ?? []).length > 0 ? <EtiquettesResa r={r} catalogue={catalogueResa} /> : <span style={{ fontSize: 14.5, color: MUTED }}>Étiquettes de la réservation</span>}
                    <PastilleOption r={r} instant={instant} />
                  </span>
                  <ChevronRight size={19} aria-hidden="true" style={{ color: MUTED, flex: "none" }} />
                </button>
              )}
              {r.etiquettes_masquees && <div style={{ fontSize: 13, fontWeight: 600 }}>Sur la réservation : {ETIQUETTES_MASQUEES.charAt(0).toLowerCase() + ETIQUETTES_MASQUEES.slice(1)}</div>}
              <div style={GROUPE}>
                <Info picto={AlertTriangle} nom="Allergies" valeur={allergies.length > 0 ? <span style={{ display: "flex", flexWrap: "wrap", gap: 5, justifyContent: "flex-end" }}><ListeEtiquettes catalogue={fiche?.catalogue} noms={allergies} /></span> : clientId && !fiche ? "Lecture…" : !clientId || !client ? "Non connues, à demander" : client.etiquettes_masquees ? "À vérifier avec un responsable" : "Rien de noté, à demander"} />
                {client?.etiquettes_masquees && <div style={{ fontSize: 13, fontWeight: 600, padding: "8px 0", borderBottom: `1px solid ${BORD_LIGNE}` }}>{ETIQUETTES_MASQUEES}</div>}
                <Info picto={NotebookPen} nom="Note de la réservation" texte={r.notes} />
                <Info picto={User} nom="Note sur le client" texte={client?.notes} fin />
              </div>
              <div style={GROUPE}>
                <Info picto={Phone} nom="Téléphone" valeur={r.telephone ? afficherTelephone(r.telephone) : "Aucun"} geste={r.telephone ? <a href={`tel:${r.telephone}`} aria-label="Appeler le client" style={ROND}><Phone size={19} aria-hidden="true" /></a> : undefined} />
                <Info picto={Mail} nom="E-mail" valeur={r.email ?? "Aucun"} geste={ecrire?.action ? <button type="button" aria-label="Envoyer un message" style={ROND} onClick={ecrire.action}><Mail size={19} aria-hidden="true" /></button> : undefined} fin />
              </div>
              <div style={GROUPE}>
                <Info picto={MapPin} nom="Zone" valeur={r.zone ? LIBELLE_ZONE[r.zone] : "Aucune"} />
                {enrichie && <Info picto={MapPin} nom="Demandée par le client" valeur={r.zone_souhaitee ? LIBELLE_ZONE[r.zone_souhaitee] : "Sans préférence"} />}
                <Info picto={Sun} nom="Jardin si la météo le permet" valeur={r.jardin_souhaite ? "Oui" : "Non"} />
                <Info picto={Timer} nom="Temps de table prévu" valeur={dureeTexte(reglesCreneau(r.jour, r.service, r.heure, reglages).durees[trancheDe(r.couverts)])} />
                <Info picto={AtSign} nom="Origine" valeur={LIBELLE_ORIGINE[r.origine] ?? LIBELLE_ORIGINE.autre} />
                <Info picto={CalendarPlus} nom="Prise" valeur={[priseLe, r.pris_par ? `par ${r.pris_par}` : null].filter(Boolean).join(", ") || "Date inconnue"} fin />
              </div>
              {actions.length > 0 && (
                <div role="group" aria-label="Autres actions" style={{ ...CADRE, padding: 6 }}>
                  {actions.map((l) => {
                    const style: CSSProperties = { display: "flex", alignItems: "center", gap: 10, width: "100%", minHeight: 48, boxSizing: "border-box", padding: "4px 8px", border: "none", borderRadius: 10, background: "transparent", font: "inherit", fontSize: 14.5, fontWeight: 500, textAlign: "left", textDecoration: "none", color: l.inactif ? FAIBLE : SOMBRE, cursor: l.inactif ? "default" : "pointer" };
                    const dedans = <><CasePicto ligne={l} /><span style={{ flex: 1, minWidth: 0, display: "grid", lineHeight: 1.25 }}><span>{l.libelle}</span>{l.inactif && <span style={{ fontSize: 12, color: MUTED }}>{l.inactif}</span>}</span>{l.detail && <span style={{ color: MUTED, fontSize: 13 }}>{l.detail}</span>}</>;
                    return l.href ? <a key={l.cle} href={l.href} style={style}>{dedans}</a> : <button key={l.cle} type="button" aria-disabled={l.inactif ? true : undefined} style={style} onClick={() => { if (!l.inactif) l.action?.(); }}>{dedans}</button>;
                  })}
                </div>
              )}
            </>
          )}
          {onglet === "contexte" && <Contexte r={r} duJour={duJour} reglages={reglages} />}
          {onglet === "client" && (!clientId
            ? <div style={message(MUTED)}>{r.telephone ? "Ce numéro n'a pas encore de fiche client." : "Sans numéro de téléphone, cette réservation n'a pas de fiche client."}</div>
            : !fiche ? <div role="status" style={{ textAlign: "center", color: MUTED, padding: 30 }}>Lecture de la fiche…</div>
              : !client ? <div role="alert" style={message(OCRE_FONCE)}>La fiche du client n&apos;a pas pu être lue. Fermez cette page, puis rouvrez-la.</div>
                : (
                  <>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 8 }}>
                      {([["Venues", client.visites, SOMBRE], ["Annulations", client.annulations ?? 0, SOMBRE], ["No-show", client.absences, client.absences > 0 ? MAUVAIS : SOMBRE]] as const).map(([nom, n, c]) => (
                        <div key={nom} style={{ ...CADRE, padding: "10px 6px", display: "grid", justifyItems: "center", gap: 2 }}><b style={{ fontFamily: OSWALD, fontSize: 22, lineHeight: 1.1, color: c }}>{n}</b><span style={{ fontSize: 12.5, color: MUTED }}>{nom}</span></div>
                      ))}
                    </div>
                    <div style={{ fontSize: 13, color: MUTED }}>{venuesEnBref(client.visites, client.derniere, instant.jour)}{client.absence_importee ? " · déjà pas venu, d'après l'ancien outil" : ""}</div>
                    <div style={GROUPE}>
                      <Info picto={User} nom="Nom" valeur={nomComplet(client)} />
                      <Info picto={Phone} nom="Téléphone" valeur={afficherTelephone(client.telephone)} />
                      <Info picto={Mail} nom="E-mail" valeur={client.email ?? "Aucun"} />
                      <Info picto={MessageSquare} nom="E-mails d'information" valeur={accordEnClair(client.optin_email, client.optin_email_le)} fin />
                    </div>
                    <div style={GROUPE}>
                      <Info picto={NotebookPen} nom="Note" texte={client.notes} />
                      <Info picto={LayoutGrid} nom="Tables préférées" valeur={(client.tables_preferees ?? []).join(", ") || "Aucune"} />
                      <Info picto={Users} nom="Plats habituels" valeur={(client.plats_habituels ?? []).map((p) => p.nom).join(", ") || "Aucun"} fin />
                    </div>
                  </>
                ))}
          {onglet === "historique" && <Historique r={r} tables={tables} reprendre={reprendre} verrou={!modifier} />}
        </div>
      </Fenetre>
      {choix && <SelecteurEtiquettes pourResa max={MAX_ETIQUETTES_RESA} qui={nomComplet(r)} catalogue={catalogueResa ?? { categories: [] }} depart={r.etiquettes ?? []} libre={manager} bouton="Enregistrer" envoi={envoi} erreur={refus} valider={(noms) => void poserEtiquettes(noms)} fermer={() => setChoix(false)} />}
    </div>
  );
}

/** Les couverts qui arrivent à chaque créneau du service ; toucher un créneau montre ses chiffres */
function Contexte({ r, duJour, reglages }: { r: Reservation; duJour: Reservation[]; reglages: ReglagesResa }) {
  const [heure, setHeure] = useState(r.heure);
  const liste = contexteService(duJour, r.jour, r.service, reglages), vu = liste.find((c) => c.heure === heure) ?? liste.find((c) => c.heure === r.heure) ?? liste[0];
  if (!vu) return <div style={message(MUTED)}>Aucun créneau ce jour-là.</div>;
  const haut = hautContexte(liste, vu.heure), pct = (n: number) => `${Math.min(100, (n / haut) * 100)}%`, total = liste.reduce((n, c) => n + c.couverts, 0), nombre = liste.reduce((n, c) => n + c.reservations, 0);
  // Au-delà de huit créneaux, une heure sur deux est écrite : les chiffres ne se touchent pas
  const pas = liste.length > 8 ? 2 : 1;
  return (
    <>
      <div style={{ ...CADRE, padding: "12px 14px", display: "flex", justifyContent: "space-between", gap: 10, fontSize: 14.5 }}><b>{LIBELLE_SERVICE[r.service]}</b><span>{nombre} réservation{nombre > 1 ? "s" : ""} · <b>{total} couvert{total > 1 ? "s" : ""}</b></span></div>
      <div style={{ ...CADRE, padding: 14, display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 12 }}>
        <div role="status" style={{ display: "flex", alignItems: "baseline", flexWrap: "wrap", gap: "2px 12px" }}>
          <b style={{ fontFamily: OSWALD, fontSize: 20 }}>{vu.heure}</b>{vu.heure === r.heure && <span style={{ fontSize: 13, color: MUTED }}>son heure</span>}
          <span style={{ marginLeft: "auto", fontSize: 14 }}><b>{vu.couverts}</b>{vu.limite != null ? ` / ${vu.limite}` : ""} couvert{vu.couverts > 1 ? "s" : ""} · {vu.reservations} réservation{vu.reservations > 1 ? "s" : ""}</span>
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <div aria-hidden="true" style={{ height: 180, display: "flex", flexDirection: "column", justifyContent: "space-between", fontSize: 11.5, color: MUTED, textAlign: "right", lineHeight: 1, fontVariantNumeric: "tabular-nums" }}><span>{haut}</span><span>{haut / 2}</span><span>0</span></div>
          <div role="group" aria-label="Couverts par créneau" style={{ flex: 1, minWidth: 0, display: "flex", gap: 2, backgroundImage: `linear-gradient(${BORD_LIGNE}, ${BORD_LIGNE}), linear-gradient(${BORD_LIGNE}, ${BORD_LIGNE}), linear-gradient(${BORD}, ${BORD})`, backgroundSize: "100% 1px", backgroundRepeat: "no-repeat", backgroundPosition: "0 0, 0 90px, 0 179px" }}>
            {liste.map((c, i) => {
              const choisi = c.heure === vu.heure;
              return (
                <button key={c.heure} type="button" aria-pressed={choisi} aria-label={`${c.heure} : ${c.couverts} couverts, ${c.reservations} réservations`} onClick={() => setHeure(c.heure)} className="barre-sous-categorie"
                  style={{ flex: 1, minWidth: 0, border: "none", padding: 0, background: "transparent", cursor: "pointer", font: "inherit", display: "grid", gridTemplateRows: "180px 24px" }}>
                  <span style={{ position: "relative", display: "block" }}>
                    {choisi && c.limite != null && <span style={{ position: "absolute", left: 1, right: 1, bottom: 0, height: pct(c.limite), background: alpha(INFO, 0.12), borderRadius: "4px 4px 0 0" }} />}
                    <span style={{ position: "absolute", left: 1, right: 1, bottom: 0, height: c.couverts > 0 ? pct(c.couverts) : 2, background: choisi ? (c.limite != null && c.couverts > c.limite ? MAUVAIS : INFO) : "#cfc8bb", borderRadius: "4px 4px 0 0" }} />
                  </span>
                  <span style={{ fontSize: 11.5, lineHeight: "24px", color: choisi ? SOMBRE : MUTED, fontWeight: choisi ? 700 : 500, whiteSpace: "nowrap", justifySelf: "center", fontVariantNumeric: "tabular-nums" }}>{choisi || (i % pas === 0 && liste[i - 1]?.heure !== vu.heure && liste[i + 1]?.heure !== vu.heure) || (pas === 1) ? c.heure : ""}</span>
                </button>
              );
            })}
          </div>
        </div>
        {vu.limite != null && <span style={{ fontSize: 12.5, color: MUTED }}>Le fond bleu pâle montre la limite de ce créneau.</span>}
      </div>
    </>
  );
}

/** Tout ce qui est arrivé à la réservation, le plus récent en haut : les changements de l'équipe et du client, et les e-mails */
function Historique({ r, tables, reprendre, verrou }: { r: Reservation; tables: ReadonlySet<string>; reprendre: (x: Reprise) => Promise<void> | void; /** Réservation terminée : plus de retour en arrière */ verrou: boolean }) {
  const [lu, setLu] = useState<ReponseHistorique | null>(null), [erreur, setErreur] = useState<string | null>(null), [envoi, setEnvoi] = useState(false), [essai, setEssai] = useState(0);
  const vivant = useRef(true);
  useEffect(() => { vivant.current = true; return () => { vivant.current = false; }; }, []);
  // Relu dès que la réservation change sous nos yeux : un état, une table, un e-mail parti
  const version = [r.statut, r.jour, r.heure, r.couverts, r.zone, r.table_label, r.notes, (r.etiquettes ?? []).join("|"), (r.journal ?? []).length].join("·");
  useEffect(() => {
    let perimee = false;
    (async () => {
      const res = await fetchApi(`/api/reservations/historique?id=${encodeURIComponent(r.id)}`).catch(() => null);
      const j = res && res.ok ? ((await res.json().catch(() => null)) as ReponseHistorique | null) : null, dit = j ? null : res ? await lireErreur(res) : "Connexion perdue : l'historique n'a pas pu être lu.";
      if (perimee) return;
      if (j) setLu(j);
      setErreur(dit);
    })();
    return () => { perimee = true; };
  }, [r.id, version, essai]);
  if (!lu) return erreur
    ? <div role="alert" style={{ ...message(MAUVAIS), display: "grid", gap: 10, justifyItems: "start" }}>{erreur}<button type="button" style={{ ...BTN, minHeight: 44 }} onClick={() => setEssai(essai + 1)}>Réessayer</button></div>
    : <div role="status" style={{ textAlign: "center", color: MUTED, padding: 30 }}>Lecture de l&apos;historique…</div>;
  const evenements = fil(lu), reprise = verrou ? null : reprisePossible(lu.changements, r, tables);
  const defaire = async () => { if (!reprise || envoi) return; setEnvoi(true); await reprendre(reprise); if (vivant.current) { setEnvoi(false); setEssai((n) => n + 1); } };
  return (
    <>
      {erreur && <div role="alert" style={message(OCRE_FONCE)}>{erreur}</div>}
      {!lu.pret && <div style={message(MUTED)}>Les changements d&apos;état, de table et d&apos;horaire se liront ici après la prochaine mise à jour de la base. Les e-mails envoyés y sont déjà.</div>}
      {evenements.length === 0 && lu.pret && <div style={message(MUTED)}>Rien n&apos;est encore noté : l&apos;historique commence au prochain changement.</div>}
      <ol style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 10 }}>
        {evenements.map((e) => {
          const changement = e.genre === "changement" ? e.c : null, envoiFait = e.genre === "envoi" ? e.e : null;
          const qui = changement ? auteurDe(changement, r.origine) : envoiFait?.qui ?? null;
          return (
            <li key={e.cle} style={{ ...CADRE, padding: "11px 14px", display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 7 }}>
              <div style={{ ...INTERTITRE, display: "flex", alignItems: "center", gap: 7, textTransform: "none", letterSpacing: 0, fontSize: 12.5 }}>
                {changement ? <History size={15} aria-hidden="true" /> : <Mail size={15} aria-hidden="true" />}<span>{quandEnClair(e.quand)}{qui ? ` · ${qui}` : ""}</span>
              </div>
              {changement && (changement.genre === "creation"
                ? <span style={{ fontSize: 14.5, fontWeight: 600 }}>Réservation créée</span>
                : lignesChangement(changement).map((l) => (
                  <div key={l.titre} style={{ fontSize: 14.5, lineHeight: 1.4, overflowWrap: "anywhere" }}>
                    <span style={{ color: l.vers !== undefined ? MUTED : SOMBRE }}>{l.titre}</span>{l.vers !== undefined ? <> : <s style={{ color: MUTED }}>{l.de}</s> <span aria-hidden="true">→</span><span style={{ position: "absolute", width: 1, height: 1, overflow: "hidden", clipPath: "inset(50%)" }}> devient </span> <b>{l.vers}</b></> : null}
                  </div>
                )))}
              {envoiFait && <span style={{ fontSize: 14.5, fontWeight: 600, color: envoiFait.issue === "non_envoye" ? foncee(MAUVAIS) : SOMBRE }}>{(journalEnClair(envoiFait) ?? "Échange avec le client").replace(/ le \d{2}\/\d{2} à \d{2}:\d{2}$/, "")}</span>}
              {envoiFait?.contenu && <div style={{ background: alpha(BON, 0.08), borderRadius: 10, padding: "8px 12px", fontSize: 14, lineHeight: 1.45, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{envoiFait.contenu}</div>}
              {reprise && changement?.id === reprise.id && <button type="button" disabled={envoi} style={{ ...BTN, minHeight: 44, display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 8, opacity: envoi ? 0.5 : 1 }} onClick={() => void defaire()}><Undo2 size={17} aria-hidden="true" />Annuler ce changement</button>}
            </li>
          );
        })}
      </ol>
    </>
  );
}
