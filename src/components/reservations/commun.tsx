"use client";

import React, { useEffect, useRef, type CSSProperties, type ReactNode } from "react";
import { ACCENT, ATTENTION, BON, BORD, BTN, INFO, INTERTITRE, MAUVAIS, MUTED, OSWALD, SOMBRE, pastille } from "@/components/ui/charte";
import { accordEnClair, langueEnClair, venuesEnClair } from "@/lib/reservationsImport";

/**
 * Ce que le cahier et ses fenêtres (fiche client, message, nouvel horaire) ont en commun : quelques styles de la
 * charte, la fenêtre posée par-dessus la page, et le résumé d'un client connu.
 */
/** Bouton plein : le bord s'écrit en une seule propriété, React se plaint sinon quand le bouton change d'état */
export const plein = (couleur: string): CSSProperties => ({ ...BTN, background: couleur, border: `1px solid ${couleur}`, color: "#fff" });
export const PRINCIPAL: CSSProperties = plein(ACCENT);
/** Message d'état : fond neutre et liseré de couleur (un cadre blanc à bord perdrait son liseré, une règle globale lui pose une ombre) */
export const message = (couleur: string): CSSProperties => ({ borderRadius: 10, background: "#f7f3ec", boxShadow: `inset 6px 0 0 ${couleur}`, padding: "10px 14px 10px 18px", fontSize: 13, lineHeight: 1.45 });
export const ETIQUETTE: CSSProperties = { ...INTERTITRE, display: "block", marginBottom: 6 };
export const jourCourt = (jour: string) => new Date(`${jour}T12:00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });

export async function lireErreur(res: Response): Promise<string> {
  const j = (await res.json().catch(() => null)) as { error?: string } | null;
  return j?.error ?? "L'enregistrement n'a pas abouti. Réessayez.";
}

/**
 * Fermer avec Échap, pour une fenêtre posée par-dessus le cahier. La touche est prise avant le volet ouvert dessous
 * (la fiche d'une réservation) : Échap ne ferme que la fenêtre du dessus.
 */
export function useEchap(fermer: () => void) {
  useEffect(() => {
    const touche = (e: KeyboardEvent) => { if (e.key === "Escape") { e.stopPropagation(); fermer(); } };
    document.addEventListener("keydown", touche, true);
    return () => document.removeEventListener("keydown", touche, true);
  }, [fermer]);
}

const FOCUSABLES = 'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
/**
 * Une fenêtre centrée par-dessus la page (rayon 16) : titre, sous-titre, contenu qui défile, pied de boutons.
 * Elle prend le clavier à son ouverture (sauf si un de ses champs l'a déjà pris) et le garde : Tab tourne dans la
 * fenêtre, il ne retombe pas sur le bouton resté dessous. Un clic à côté ne la ferme que s'il a commencé à côté :
 * une sélection de texte relâchée sur le voile ne ferme rien. `fermer` peut poser une question avant de fermer.
 */
export function Fenetre({ nom, titre, sousTitre, fermer, pied, largeur = 480, children }: { nom: string; titre: ReactNode; sousTitre?: ReactNode; fermer: () => void; pied: ReactNode; largeur?: number; children: ReactNode }) {
  useEchap(fermer);
  const cadre = useRef<HTMLDivElement>(null);
  const appuiSurVoile = useRef(false);
  useEffect(() => {
    const c = cadre.current;
    if (c && !c.contains(document.activeElement)) c.focus();
  }, []);
  const tourner = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const c = cadre.current;
    if (e.key !== "Tab" || !c) return;
    const liste = Array.from(c.querySelectorAll<HTMLElement>(FOCUSABLES)).filter((x) => x.getClientRects().length > 0);
    if (liste.length === 0) { e.preventDefault(); c.focus(); return; }
    const premier = liste[0], dernier = liste[liste.length - 1], actif = document.activeElement;
    if (e.shiftKey && (actif === premier || actif === c)) { e.preventDefault(); dernier.focus(); }
    else if (!e.shiftKey && actif === dernier) { e.preventDefault(); premier.focus(); }
  };
  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 1000, background: "rgba(26,26,26,.35)", display: "flex", alignItems: "center", justifyContent: "center", padding: 12 }}
      onMouseDown={(e) => { appuiSurVoile.current = e.target === e.currentTarget; }}
      onClick={() => { const dehors = appuiSurVoile.current; appuiSurVoile.current = false; if (dehors) fermer(); }}>
      <div ref={cadre} tabIndex={-1} role="dialog" aria-modal="true" aria-label={nom} onKeyDown={tourner} onClick={(e) => e.stopPropagation()}
        style={{ outline: "none", background: "#fff", border: `1px solid ${BORD}`, borderRadius: 16, width: "100%", maxWidth: largeur, maxHeight: "100%", boxSizing: "border-box", display: "flex", flexDirection: "column", overflow: "hidden" }}>
        <div style={{ padding: "16px 18px 10px" }}>
          <div style={{ fontFamily: OSWALD, fontWeight: 700, fontSize: 18, textTransform: "uppercase", letterSpacing: ".02em", lineHeight: 1.15, color: SOMBRE }}>{titre}</div>
          {sousTitre && <div style={{ color: MUTED, fontSize: 13, marginTop: 2 }}>{sousTitre}</div>}
        </div>
        <div style={{ flex: 1, minHeight: 0, overflowY: "auto", padding: "4px 18px 14px", display: "grid", gap: 14, alignContent: "start" }}>{children}</div>
        <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", alignItems: "center", flexWrap: "wrap", padding: "10px 18px 14px", borderTop: `1px solid ${BORD}` }}>{pied}</div>
      </div>
    </div>
  );
}

/** Le client connu sous un numéro, tel que /api/reservations et /api/reservations/clients le rendent */
export type ClientConnu = {
  id: string; nom: string; telephone: string; email: string | null; notes: string | null;
  /** Venues du cahier et réservations comptées par l'ancien outil, ensemble */
  visites: number; derniere: string | null; absences: number;
  /** Ce que l'import du fichier clients a repris (absent tant que la base ne le porte pas) */
  prenom?: string | null; civilite?: string | null; visites_importees?: number; absence_importee?: boolean; bloque?: boolean; etiquettes?: string[]; langue?: string | null; optin_email?: boolean; optin_email_le?: string | null;
  optin_sms?: boolean; optin_sms_le?: string | null;
  /** Faux tant que la base ne porte pas les colonnes de l'import */
  complete?: boolean;
  /** Ses dernières réservations, de la plus récente à la plus ancienne (10 au plus) */
  reservations?: { jour: string; heure: string; couverts: number; statut: string }[];
};

/** Ce que le cahier sait d'un client connu : venues (cahier et ancien outil), absences, étiquettes, langue, accord pour les e-mails */
export function ResumeClient({ client, sansEtiquettes = false }: { client: ClientConnu; /** La fiche modifiable montre elle-même les étiquettes et l'accord */ sansEtiquettes?: boolean }) {
  const importees = client.visites_importees ?? 0;
  const dejaAbsent = client.absences > 0 || client.absence_importee === true;
  const langue = langueEnClair(client.langue);
  const etiquettes = sansEtiquettes ? [] : client.etiquettes ?? [];
  const qui = [client.prenom, client.nom].filter(Boolean).join(" ");
  return (
    <div style={{ ...message(client.bloque ? MAUVAIS : dejaAbsent ? ATTENTION : BON), display: "grid", gap: 4 }}>
      <b>{qui ? `Client connu : ${qui}` : "Client connu"}</b>
      <span style={{ color: MUTED }}>
        {venuesEnClair(client.visites, importees)}
        {client.derniere ? `, la dernière le ${jourCourt(client.derniere)}` : ""}
        {client.absences > 0 ? ` · ${client.absences} réservation${client.absences > 1 ? "s" : ""} non honorée${client.absences > 1 ? "s" : ""}` : ""}
      </span>
      {(client.absence_importee || langue || etiquettes.length > 0) && (
        <span style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
          {client.absence_importee && <span style={pastille(ATTENTION)}>Déjà pas venu</span>}
          {langue && <span style={pastille(INFO)}>Langue : {langue}</span>}
          {etiquettes.map((e) => <span key={e} style={{ ...pastille(SOMBRE), whiteSpace: "normal" }}>{e}</span>)}
        </span>
      )}
      {!sansEtiquettes && client.optin_email !== undefined && <span style={{ color: MUTED }}>E-mails d&apos;information : {accordEnClair(client.optin_email, client.optin_email_le)}</span>}
    </div>
  );
}
