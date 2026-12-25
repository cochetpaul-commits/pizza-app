"use client";

import React, { useEffect, useRef, useState, type CSSProperties } from "react";
import { useSearchParams } from "next/navigation";
import { ACCENT, BORD, MAUVAIS, MUTED, OSWALD, SOMBRE } from "@/components/ui/charte";
import { ADRESSE_CONTACT, estJeton, heureEnClair, jourEnClair, lireGeste, telephonePublic } from "@/lib/reservationsPublic";
import { estJour } from "@/lib/reservations";
import { lireChoix } from "@/lib/reservationsEchanges";
import { lireInformation, type InformationPublique } from "@/lib/reservationsDonnees";
import { InformationDonnees } from "@/components/reservations/InformationDonnees";

/**
 * Suivi d'une réservation par le client (24/12/2026) : la page publique /reserver/suivi?r=<jeton>, ouverte depuis
 * le lien de l'e-mail. Sans menu ni connexion : elle ne parle qu'à /api/public/reservations/suivi, qui ne rend que
 * le prénom, la date, l'heure, le nombre de personnes et l'état. Le client y confirme sa venue (après le rappel de
 * la veille) ou annule, avec une question avant d'annuler. Pour modifier, il écrit à l'adresse de contact.
 * Quand le restaurant lui propose un nouvel horaire (25/12/2026), la page le montre à côté de l'horaire actuel, avec
 * deux boutons : « J'accepte » et « Je garde mon horaire ». Les boutons de l'e-mail mènent ici (`&choix=accepter` ou
 * `&choix=garder`, `&geste=confirmer` ou `&geste=annuler` met en avant le bouton choisi) ; ouvrir le lien ne change rien, c'est l'appui sur la page qui répond.
 */
const API = "/api/public/reservations/suivi";
const PANNE = "Le suivi de votre réservation ne répond pas pour le moment. Réessayez dans un instant.";

/** La réservation telle que la route la rend ; `libelle` est l'état dit au client (« confirmée », « annulée »...) */
type Suivi = { etabNom: string; /** Le téléphone du restaurant, s'il est réglé dans le cahier */ telephone: string | null; prenom: string | null; jour: string; heure: string; couverts: number; libelle: string; annulable: boolean; reconfirmable: boolean; /** Le nouvel horaire proposé par le restaurant, tant que le client n'a pas répondu */ proposition: { jour: string; heure: string } | null; information: InformationPublique | null };
type Lecture = { etat: "inconnu" } | { etat: "panne"; message: string } | { etat: "lu"; suivi: Suivi };
type Geste = "annuler" | "reconfirmer" | "accepter_horaire" | "garder_horaire";
const FAIT: Record<Geste, string> = {
  annuler: "Votre réservation est annulée.", reconfirmer: "Merci, votre venue est confirmée.",
  accepter_horaire: "C'est noté. Votre réservation passe au nouvel horaire.", garder_horaire: "C'est noté. Votre réservation garde son horaire.",
};

async function lire(jeton: string): Promise<Lecture> {
  const res = await fetch(`${API}?r=${encodeURIComponent(jeton)}`, { cache: "no-store" }).catch(() => null);
  const j = res ? ((await res.json().catch(() => null)) as Record<string, unknown> | null) : null;
  if (res?.status === 404) return { etat: "inconnu" };
  if (!res || !res.ok || !j || typeof j.jour !== "string" || typeof j.heure !== "string") return { etat: "panne", message: typeof j?.error === "string" ? j.error : PANNE };
  const etab = j.etablissement as { nom?: unknown; telephone?: unknown } | null | undefined;
  const p = j.proposition as { jour?: unknown; heure?: unknown } | null | undefined;
  return {
    etat: "lu",
    suivi: {
      etabNom: typeof etab?.nom === "string" ? etab.nom : "", telephone: typeof etab?.telephone === "string" ? etab.telephone : null, prenom: typeof j.prenom === "string" && j.prenom.trim() ? j.prenom.trim() : null,
      jour: j.jour, heure: j.heure, couverts: Number(j.couverts) || 0, libelle: typeof j.etat === "string" ? j.etat : "",
      annulable: j.annulable === true, reconfirmable: j.reconfirmable === true, information: lireInformation(j.information),
      proposition: p && estJour(p.jour) && typeof p.heure === "string" && /^\d{2}:\d{2}$/.test(p.heure) ? { jour: p.jour, heure: p.heure } : null,
    },
  };
}

const GROS: CSSProperties = { font: "inherit", fontSize: 16, fontWeight: 600, minHeight: 48, borderRadius: 12, border: `1px solid ${BORD}`, background: "#fff", color: SOMBRE, cursor: "pointer", padding: "8px 10px", width: "100%" };
const PRINCIPAL: CSSProperties = { ...GROS, background: ACCENT, borderColor: ACCENT, color: "#fff", fontWeight: 700, minHeight: 52 };
const CARTE: CSSProperties = { background: "#fff", border: `1px solid ${BORD}`, borderRadius: 14, padding: 16 };
const ERREUR: CSSProperties = { color: MAUVAIS, fontSize: 14, fontWeight: 600, lineHeight: 1.4, margin: 0 };
const PAGE: CSSProperties = { maxWidth: 560, margin: "0 auto", padding: "18px 14px 28px", boxSizing: "border-box", color: SOMBRE, fontSize: 15, lineHeight: 1.45 };

export function SuiviReservation() {
  const parametres = useSearchParams();
  const r = parametres.get("r");
  // Le bouton de l'e-mail par lequel le client est arrivé : il est mis en avant, rien de plus
  const choix = lireChoix(parametres.get("choix"));
  const geste = lireGeste(parametres.get("geste"));
  const jeton = estJeton(r) ? r : null;
  /** La dernière lecture, rangée avec le jeton qu'elle concerne : une lecture d'un autre lien ne s'affiche pas */
  const [lue, setLue] = useState<{ jeton: string; lecture: Lecture } | null>(null);
  /** Augmente à chaque « Réessayer » ou après un geste refusé : relance la lecture */
  const [essai, setEssai] = useState(0);
  // « Annuler » dans l'e-mail : la page s'ouvre sur la question ; rien n'est annulé sans la réponse du client
  const [question, setQuestion] = useState(geste === "annuler");
  const [envoi, setEnvoi] = useState<Geste | null>(null);
  const [fait, setFait] = useState<Geste | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);

  useEffect(() => {
    if (!jeton) return;
    let annule = false;
    // Une relecture ratée (après un geste réussi ou refusé) ne remplace pas la réservation déjà affichée par l'écran de panne
    void lire(jeton).then((lecture) => { if (!annule) setLue((p) => (lecture.etat === "panne" && p?.jeton === jeton && p.lecture.etat === "lu" ? p : { jeton, lecture })); });
    return () => { annule = true; };
  }, [jeton, essai]);
  // La question d'annulation prend la main à son ouverture : le lecteur d'écran la lit, le clavier y est
  const titreQuestion = useRef<HTMLParagraphElement>(null);
  // Arrivé par « Annuler », la question est là avant que la réservation soit lue : elle prend la main une fois à l'écran
  const demande = question && lue?.lecture.etat === "lu" && lue.lecture.suivi.annulable;
  useEffect(() => { if (demande) titreQuestion.current?.focus(); }, [demande]);

  const agir = async (action: Geste) => {
    if (!jeton || envoi) return;
    setEnvoi(action); setErreur(null);
    // La réponse à un nouvel horaire porte l'horaire que la page affichait : le serveur refuse si ce n'est plus celui-là
    const montree = lue && lue.lecture.etat === "lu" ? lue.lecture.suivi.proposition : null;
    const horaire = action === "accepter_horaire" || action === "garder_horaire";
    const res = await fetch(API, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ r: jeton, action, ...(horaire && montree ? montree : {}) }) }).catch(() => null);
    const j = res ? ((await res.json().catch(() => null)) as { ok?: boolean; etat?: string; error?: string; jour?: string; heure?: string } | null) : null;
    setEnvoi(null); setQuestion(false);
    if (res?.ok && j?.ok) {
      setFait(action);
      // La page montre tout de suite le nouvel état, puis relit la réservation
      setLue((l) => (l && l.lecture.etat === "lu"
        ? { ...l, lecture: { etat: "lu", suivi: horaire
          ? { ...l.lecture.suivi, libelle: j.etat ?? l.lecture.suivi.libelle, proposition: null, jour: typeof j.jour === "string" ? j.jour : l.lecture.suivi.jour, heure: typeof j.heure === "string" ? j.heure : l.lecture.suivi.heure }
          : { ...l.lecture.suivi, libelle: j.etat ?? l.lecture.suivi.libelle, reconfirmable: false, annulable: action === "annuler" ? false : l.lecture.suivi.annulable } } }
        : l));
      setEssai((n) => n + 1);
      return;
    }
    if (res?.status === 404) { setLue({ jeton, lecture: { etat: "inconnu" } }); return; }
    setErreur(j?.error ?? PANNE);
    // Geste refusé : la réservation a changé entre-temps, la page la relit pour montrer ce qui reste possible
    if (res?.status === 409) setEssai((n) => n + 1);
  };

  const contact = <a href={`mailto:${ADRESSE_CONTACT}`} style={{ color: SOMBRE, fontWeight: 600 }}>{ADRESSE_CONTACT}</a>;
  const titre = <h1 style={{ fontFamily: OSWALD, fontWeight: 700, fontSize: 24, textTransform: "uppercase", letterSpacing: ".02em", margin: "0 0 4px", lineHeight: 1.1 }}>Votre réservation</h1>;
  const lecture: Lecture | null = !jeton ? { etat: "inconnu" } : lue && lue.jeton === jeton ? lue.lecture : null;

  if (!lecture) return <div style={{ ...PAGE, textAlign: "center", color: MUTED }}>Chargement…</div>;
  if (lecture.etat === "inconnu") {
    return (
      <div style={PAGE}>
        {titre}
        <p role="alert" style={{ margin: "20px 0 10px", fontSize: 17, fontWeight: 700 }}>Ce lien n&apos;est plus valable.</p>
        <p style={{ margin: 0 }}>Pour toute question sur votre réservation, écrivez à {contact}.</p>
      </div>
    );
  }
  if (lecture.etat === "panne") {
    return (
      <div style={{ ...PAGE, textAlign: "center" }}>
        <p role="alert" style={{ ...ERREUR, margin: "24px 0 14px" }}>{lecture.message}</p>
        <button type="button" style={{ ...GROS, width: "auto", padding: "8px 18px" }} onClick={() => { setLue(null); setEssai((n) => n + 1); }}>Réessayer</button>
      </div>
    );
  }

  const s = lecture.suivi;
  // Avec le téléphone du restaurant réglé, la page le donne à côté de l'adresse de contact, en lien d'appel
  const tel = telephonePublic(s.telephone);
  const appel = tel ? <> ou appelez-nous au <a href={tel.lien} style={{ color: SOMBRE, fontWeight: 600, whiteSpace: "nowrap" }}>{tel.lisible}</a></> : null;
  // Tant que la venue est à confirmer, la ligne « État » ne dit pas « confirmée » sous la demande de confirmation
  const lignes: [string, string][] = [["Date", jourEnClair(s.jour)], ["Heure", heureEnClair(s.heure)], ["Personnes", String(s.couverts)], ...(s.reconfirmable ? [] : [["État", s.libelle] as [string, string]])];
  const sansGeste = !s.annulable && !s.reconfirmable;
  return (
    <div style={PAGE}>
      {titre}
      <p style={{ margin: "0 0 20px", color: MUTED, fontSize: 14 }}>{s.etabNom}</p>
      <div style={{ display: "grid", gap: 14 }}>
        <p style={{ margin: 0 }}>{s.prenom ? `Bonjour ${s.prenom},` : "Bonjour,"}</p>
        {fait && (
          <p role="status" style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>{FAIT[fait]}</p>
        )}
        {s.proposition && !demande && <p style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>Nous vous proposons un nouvel horaire.</p>}
        {/* Arrivé par un bouton de l'e-mail alors que plus rien n'attend sa réponse (retiré, déjà répondu, heure passée) : la page le dit */}
        {choix && !s.proposition && !fait && !erreur && <p role="status" style={{ margin: 0, fontWeight: 700 }}>Il n&apos;y a plus de nouvel horaire en attente de votre réponse. Voici votre réservation telle qu&apos;elle est maintenant.</p>}
        {/* Second appui sur un bouton de l'e-mail, une fois le geste déjà fait : la page rassure */}
        {geste && !fait && !erreur && !s.annulable && s.libelle === "annulée" && <p role="status" style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>Votre réservation est déjà annulée. Vous n&apos;avez rien d&apos;autre à faire.</p>}
        {geste === "confirmer" && !s.proposition && !fait && !erreur && !s.reconfirmable && s.libelle === "confirmée" && <p role="status" style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>Votre réservation est confirmée. Vous n&apos;avez rien d&apos;autre à faire.</p>}
        {!fait && !s.proposition && s.reconfirmable && !question && <p style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>Merci de nous confirmer votre venue.</p>}
        {/* La question d'annuler est seule à l'écran : l'horaire proposé revient avec « Non, je la garde » */}
        {s.proposition && !demande && (
          <div style={{ ...CARTE, display: "grid", gap: 10 }}>
            <div style={{ display: "grid", gap: 4 }}>
              <div style={{ color: MUTED, fontSize: 13.5 }}>Nouvel horaire proposé</div>
              <div><span style={{ color: MUTED }}>Date : </span><b>{jourEnClair(s.proposition.jour)}</b></div>
              <div><span style={{ color: MUTED }}>Heure : </span><b>{heureEnClair(s.proposition.heure)}</b></div>
              <div><span style={{ color: MUTED }}>Personnes : </span><b>{s.couverts}</b></div>
            </div>
            <button type="button" style={{ ...(choix === "garder" ? GROS : PRINCIPAL), opacity: envoi ? 0.6 : 1 }} disabled={envoi != null} onClick={() => void agir("accepter_horaire")}>{envoi === "accepter_horaire" ? "Envoi…" : "J'accepte"}</button>
            <button type="button" style={{ ...(choix === "garder" ? PRINCIPAL : GROS), opacity: envoi ? 0.6 : 1 }} disabled={envoi != null} onClick={() => void agir("garder_horaire")}>{envoi === "garder_horaire" ? "Envoi…" : "Je garde mon horaire"}</button>
            <p style={{ margin: 0, color: MUTED, fontSize: 13.5 }}>Sans réponse de votre part, votre réservation reste à l&apos;horaire actuel.</p>
          </div>
        )}
        <div style={{ ...CARTE, display: "grid", gap: 4 }}>
          {s.proposition && <div style={{ color: MUTED, fontSize: 13.5 }}>Votre horaire actuel</div>}
          {lignes.map(([cle, valeur]) => <div key={cle}><span style={{ color: MUTED }}>{cle} : </span><b>{valeur}</b></div>)}
        </div>
        {erreur && <p role="alert" style={ERREUR}>{erreur}</p>}

        {demande ? (
          <div style={{ ...CARTE, display: "grid", gap: 10 }}>
            <p ref={titreQuestion} tabIndex={-1} style={{ margin: 0, fontWeight: 700, outline: "none" }}>Voulez-vous vraiment annuler cette réservation ?</p>
            <p style={{ margin: 0, color: MUTED, fontSize: 13.5 }}>Votre table sera libérée.</p>
            {/* « Non » d'abord : un second appui parti trop vite au même endroit tombe sur le bouton sans conséquence */}
            <button type="button" style={GROS} disabled={envoi != null} onClick={() => setQuestion(false)}>Non, je la garde</button>
            <button type="button" style={{ ...GROS, borderColor: MAUVAIS, color: MAUVAIS, fontWeight: 700, opacity: envoi ? 0.6 : 1 }} disabled={envoi != null} onClick={() => void agir("annuler")}>{envoi === "annuler" ? "Annulation…" : "Oui, annuler ma réservation"}</button>
          </div>
        ) : (
          <>
            {s.reconfirmable && <button type="button" style={{ ...PRINCIPAL, opacity: envoi ? 0.6 : 1 }} disabled={envoi != null} onClick={() => void agir("reconfirmer")}>{envoi === "reconfirmer" ? "Envoi…" : "Je confirme ma venue"}</button>}
            {s.annulable && <button type="button" style={GROS} disabled={envoi != null} onClick={() => { setErreur(null); setQuestion(true); }}>Annuler ma réservation</button>}
          </>
        )}

        {!fait && sansGeste && s.libelle === "passée" && <p style={{ margin: 0 }}>L&apos;heure de cette réservation est passée.</p>}
        <p style={{ margin: 0 }}>{sansGeste ? "Pour toute question" : "Pour modifier votre réservation"}, écrivez à {contact}{appel}.</p>
        <p style={{ margin: 0 }}>A presto,<br />Pierre &amp; Paul, et toute la squadra di Bello Mio</p>
        <InformationDonnees etabNom={s.etabNom} information={s.information} />
      </div>
    </div>
  );
}
