"use client";

import React, { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import { ATTENTION, BON, BTN, CHAMP, MAUVAIS, MUTED, SOMBRE, filtre } from "@/components/ui/charte";
import { fetchApi } from "@/lib/fetchApi";
import { creneaux, decalerJour, nomComplet, reglesDu, type ReglagesResa, type Reservation, type ServiceResa } from "@/lib/reservations";
import { heureEnClair, jourEnClair, prenomPourCourriel } from "@/lib/reservationsPublic";
import {
  MESSAGE_MAX, MESSAGES_PAR_JOUR, messagePossible, messagesRestants, propositionEnAttente, propositionEnClair, propositionPossible, tableAReplacer, texteMessage, validerMessage,
  type Maintenant,
} from "@/lib/reservationsEchanges";
import { ETIQUETTE, Fenetre, PRINCIPAL, message } from "@/components/reservations/commun";

/**
 * Les deux fenêtres d'échange avec le client d'une réservation (25/12/2026), ouvertes depuis le menu de la pastille
 * d'état ou depuis la fiche : « Envoyer un message » et « Proposer un nouvel horaire ». Et le cadre « Échanges avec le
 * client » de la fiche. Les règles sont dans src/lib/reservationsEchanges.ts ; le serveur les revérifie toutes.
 */
type Reponse = { reservation?: Reservation; alertes?: string[]; error?: string };
const lireReponse = async (res: Response | null): Promise<Reponse> => (res ? (((await res.json().catch(() => null)) as Reponse | null) ?? {}) : {});
/** Ce qui tient lieu de lien dans l'aperçu : le vrai lien est secret, il n'arrive jamais jusqu'au cahier */
const LIEN_APERCU = "(le lien vers sa réservation)";

export function FenetreMessage({ resa, etabNom, reglages, lienSuivi, fermer, envoye, relue }: {
  resa: Reservation; etabNom: string; reglages: ReglagesResa;
  /** Les e-mails peuvent porter le lien de suivi */
  lienSuivi: boolean;
  fermer: () => void;
  /** Le message est parti : la réservation revient avec son journal */
  envoye: (r: Reservation) => void;
  /** L'envoi a échoué mais la réservation a été relue (journal « Message non envoyé ») */
  relue: (r: Reservation) => void;
}) {
  const [texte, setTexte] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  // Compté une fois à l'ouverture : le serveur recompte de toute façon à l'envoi
  const [restants] = useState(() => messagesRestants(resa.journal, new Date()));
  const valide = validerMessage(texte);
  const apercu = texteMessage({
    etabNom, prenom: prenomPourCourriel(resa.prenom), message: "texte" in valide ? valide.texte : "…", jour: resa.jour, heure: resa.heure, couverts: resa.couverts,
    lien: lienSuivi && resa.origine !== "sur_place" ? LIEN_APERCU : null, telephone: reglages.telephoneRestaurant, statut: resa.statut,
  });
  // Un clic à côté, Échap ou « Fermer » ne perd pas un message déjà tapé sans le demander
  const aPerdre = texte.trim() !== "" && !envoi;
  const quitter = useCallback(() => {
    if (aPerdre && !window.confirm("Fermer sans envoyer le message que vous avez écrit ?")) return;
    fermer();
  }, [aPerdre, fermer]);
  const envoyer = async () => {
    if (envoi) return;
    if ("erreur" in valide) { setErreur(valide.erreur); return; }
    setEnvoi(true); setErreur(null);
    const res = await fetchApi("/api/reservations/message", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: resa.id, message: valide.texte }) }).catch(() => null);
    const j = await lireReponse(res);
    setEnvoi(false);
    if (res?.ok && j.reservation) { envoye(j.reservation); return; }
    if (j.reservation) relue(j.reservation);
    setErreur(res ? j.error ?? "Le message n'est pas parti. Réessayez." : "Connexion perdue : le message n'est pas parti.");
  };
  return (
    <Fenetre nom={`Envoyer un message à ${nomComplet(resa)}`} titre="Envoyer un message" sousTitre={`À ${nomComplet(resa)} · ${resa.email ?? ""}`} fermer={quitter}
      pied={
        <>
          <button type="button" style={{ ...BTN, minHeight: 44 }} onClick={quitter}>Fermer</button>
          <button type="button" style={{ ...PRINCIPAL, minHeight: 44, opacity: envoi || restants === 0 ? 0.5 : 1 }} disabled={envoi || restants === 0} onClick={() => void envoyer()}>{envoi ? "Envoi…" : "Envoyer l'e-mail"}</button>
        </>
      }>
      <label>
        <span style={ETIQUETTE}>Votre message</span>
        <textarea autoFocus value={texte} maxLength={MESSAGE_MAX} rows={4} onChange={(e) => setTexte(e.target.value)} placeholder="Ce que vous voulez dire au client" style={{ ...CHAMP, width: "100%", height: "auto", resize: "vertical" }} />
        <span style={{ display: "flex", justifyContent: "space-between", gap: 8, color: MUTED, fontSize: 12.5, marginTop: 4 }}>
          <span>{restants === 0 ? `Déjà ${MESSAGES_PAR_JOUR} messages envoyés aujourd'hui pour cette réservation.` : `Encore ${restants} message${restants > 1 ? "s" : ""} possible${restants > 1 ? "s" : ""} aujourd'hui pour cette réservation.`}</span>
          <span style={{ fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{texte.length} / {MESSAGE_MAX}</span>
        </span>
      </label>
      <div>
        <span style={ETIQUETTE}>Aperçu de l&apos;e-mail</span>
        <div style={{ ...message(MUTED), display: "grid", gap: 6 }}>
          <b>{apercu.objet}</b>
          <div style={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{apercu.texte}</div>
        </div>
        <div style={{ color: MUTED, fontSize: 12.5, marginTop: 4 }}>Le client peut répondre à cet e-mail : sa réponse arrive à l&apos;adresse de contact du restaurant.</div>
      </div>
      {erreur && <div role="alert" style={message(MAUVAIS)}>{erreur}</div>}
    </Fenetre>
  );
}

const LIBELLE_SERVICE: Record<ServiceResa, string> = { midi: "Midi", soir: "Soir" };
export function FenetreHoraire({ resa, reglages, maintenant, fermer, proposee, relue }: {
  resa: Reservation; reglages: ReglagesResa;
  /** Le jour et l'heure qu'il est à Paris */
  maintenant: Maintenant;
  fermer: () => void;
  /** La proposition est partie : la réservation revient avec elle */
  proposee: (r: Reservation) => void;
  /** Refus ou échec, mais la réservation a été relue */
  relue: (r: Reservation) => void;
}) {
  const [jour, setJour] = useState(resa.jour);
  const [autreJour, setAutreJour] = useState(false);
  const [heure, setHeure] = useState("");
  // Les alertes du serveur pour l'horaire choisi ; null tant qu'elles ne sont pas revenues
  const [controle, setControle] = useState<{ cle: string; alertes: string[] | null; erreur?: string } | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const cle = heure ? `${jour}|${heure}` : "";
  const demande = useRef("");

  // Dès qu'un horaire est choisi, le serveur dit ce qu'il bouscule (il connaît le cahier de ce jour-là, la météo, les tables)
  useEffect(() => {
    demande.current = cle;
    if (!cle) return;
    let annule = false;
    (async () => {
      const res = await fetchApi("/api/reservations/proposition", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: resa.id, jour, heure, verifier: true }) }).catch(() => null);
      const j = await lireReponse(res);
      if (annule || demande.current !== cle) return;
      setControle(res?.ok ? { cle, alertes: j.alertes ?? [] } : { cle, alertes: null, erreur: res ? j.error ?? "Cet horaire n'a pas pu être vérifié." : "Connexion perdue : l'horaire n'est pas vérifié." });
    })();
    return () => { annule = true; };
  }, [cle, jour, heure, resa.id]);
  const vu = controle && controle.cle === cle ? controle : null;

  const envoyer = async () => {
    if (envoi || !heure) return;
    setEnvoi(true); setErreur(null);
    const res = await fetchApi("/api/reservations/proposition", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: resa.id, jour, heure }) }).catch(() => null);
    const j = await lireReponse(res);
    setEnvoi(false);
    if (res?.ok && j.reservation) { proposee(j.reservation); return; }
    if (j.reservation) relue(j.reservation);
    setErreur(res ? j.error ?? "La proposition n'est pas partie. Réessayez." : "Connexion perdue : la proposition n'est pas partie.");
  };

  const services = (["midi", "soir"] as ServiceResa[]).map((s) => ({ s, ouvert: reglesDu(jour, s, reglages).ouvert, heures: creneaux(s, reglages, jour).filter((h) => (jour > maintenant.jour || h > maintenant.heure) && !(jour === resa.jour && h === resa.heure)) }));
  const actuel = `${jourEnClair(resa.jour)} à ${heureEnClair(resa.heure)}`;
  const propose = heure ? (jour === resa.jour ? heureEnClair(heure) : `le ${jourEnClair(jour)} à ${heureEnClair(heure)}`) : "";
  const grille: CSSProperties = { display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(72px, 1fr))", gap: 6 };
  return (
    <Fenetre nom={`Proposer un nouvel horaire à ${nomComplet(resa)}`} titre="Proposer un nouvel horaire" sousTitre={`${nomComplet(resa)} · ${resa.couverts} couvert${resa.couverts > 1 ? "s" : ""} · prévue ${actuel}`} largeur={520} fermer={fermer}
      pied={
        <>
          <button type="button" style={{ ...BTN, minHeight: 44 }} onClick={fermer}>Fermer</button>
          <button type="button" style={{ ...PRINCIPAL, minHeight: 44, opacity: envoi || !heure || !vu?.alertes ? 0.5 : 1 }} disabled={envoi || !heure || !vu?.alertes} onClick={() => void envoyer()}>{envoi ? "Envoi…" : "Envoyer la proposition"}</button>
        </>
      }>
      <div>
        <span style={ETIQUETTE}>Jour</span>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
          <button type="button" aria-pressed={!autreJour} style={filtre(!autreJour)} onClick={() => { setAutreJour(false); setJour(resa.jour); setHeure(""); }}>Le même jour</button>
          <button type="button" aria-pressed={autreJour} style={filtre(autreJour)} onClick={() => setAutreJour(true)}>Un autre jour</button>
          {autreJour && <input type="date" value={jour} min={maintenant.jour} max={decalerJour(maintenant.jour, 365)} onChange={(e) => { if (e.target.value) { setJour(e.target.value); setHeure(""); } }} style={{ ...CHAMP, width: 160 }} aria-label="Jour proposé" />}
        </div>
      </div>
      <div style={{ display: "grid", gap: 10 }}>
        <span style={{ ...ETIQUETTE, marginBottom: 0 }}>Heure proposée</span>
        {services.map(({ s, ouvert, heures }) => (
          <div key={s}>
            <div style={{ fontSize: 12.5, color: MUTED, marginBottom: 4 }}>{LIBELLE_SERVICE[s]}{!ouvert ? " · fermé ce jour-là" : heures.length === 0 ? " · plus d'horaire à venir" : ""}</div>
            {ouvert && heures.length > 0 && <div style={grille}>{heures.map((h) => <button key={h} type="button" aria-pressed={heure === h} style={{ ...filtre(heure === h), padding: "8px 4px", fontVariantNumeric: "tabular-nums" }} onClick={() => setHeure(h)}>{h}</button>)}</div>}
          </div>
        ))}
        <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: MUTED }}>Autre heure
          <input type="time" value={heure} onChange={(e) => setHeure(e.target.value)} style={{ ...CHAMP, width: 130 }} aria-label="Autre heure" />
        </label>
      </div>
      {heure && !vu && <div style={{ color: MUTED, fontSize: 13 }}>Vérification de cet horaire…</div>}
      {vu?.erreur && <div role="alert" style={message(MAUVAIS)}>{vu.erreur}</div>}
      {vu?.alertes && vu.alertes.length === 0 && <div style={message(BON)}>Rien ne s&apos;y oppose : {heure} est réservable pour {resa.couverts} couvert{resa.couverts > 1 ? "s" : ""}.</div>}
      {vu?.alertes && vu.alertes.length > 0 && (
        <div style={{ display: "grid", gap: 6 }}>
          {vu.alertes.map((a) => <div key={a} style={message(ATTENTION)}>{a}</div>)}
          <span style={{ color: MUTED, fontSize: 12.5 }}>Ces alertes préviennent : vous pouvez quand même proposer cet horaire.</span>
        </div>
      )}
      {heure && vu?.alertes && (
        <div style={{ fontSize: 13, lineHeight: 1.45, color: SOMBRE }}>
          Le client reçoit un e-mail à <b>{resa.email}</b> : « Nous vous proposons {propose} {jour === resa.jour ? `à la place de ${heureEnClair(resa.heure)}` : `à la place du ${actuel}`} », avec deux boutons, « J&apos;accepte » et « Je garde mon horaire ». Sa réservation ne change que s&apos;il accepte.
        </div>
      )}
      {erreur && <div role="alert" style={message(MAUVAIS)}>{erreur}</div>}
    </Fenetre>
  );
}

/** Ce qu'il y a à dire d'une réservation dans la liste du jour : un nouvel horaire qui attend, ou une table à replacer */
export function noteEchange(r: Reservation, maintenant: Maintenant): string | null {
  const p = propositionEnAttente(r, maintenant);
  if (p) return propositionEnClair(p, r.jour);
  return tableAReplacer(r) ? "Nouvel horaire accepté par le client : sans table, à placer" : null;
}

/** Le cadre « Échanges avec le client » de la fiche d'une réservation : la proposition en cours, et les deux gestes */
export function EchangesClient({ resa, reglages, lienSuivi, maintenant, ouvrirMessage, ouvrirHoraire, retirer }: {
  resa: Reservation; reglages: ReglagesResa; lienSuivi: boolean; maintenant: Maintenant;
  ouvrirMessage: () => void; ouvrirHoraire: () => void; retirer: () => void;
}) {
  const p = propositionEnAttente(resa, maintenant);
  const ecrire = messagePossible({ email: resa.email, emailsActifs: reglages.enLigne.emails });
  const proposer = propositionPossible({ email: resa.email, emailsActifs: reglages.enLigne.emails, lienSuivi, statut: resa.statut, jour: resa.jour, heure: resa.heure, maintenant });
  const grise: CSSProperties = { opacity: 0.5, cursor: "default" };
  return (
    <div>
      <span style={ETIQUETTE}>Échanges avec le client</span>
      <div style={{ display: "grid", gap: 8 }}>
        {p && (
          <div style={{ ...message(ATTENTION), display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
            <span style={{ flex: 1, minWidth: 180, fontWeight: 600 }}>{propositionEnClair(p, resa.jour)}</span>
            <button type="button" style={{ ...BTN, minHeight: 44 }} onClick={retirer}>Retirer</button>
          </div>
        )}
        {!p && tableAReplacer(resa) && <div style={message(ATTENTION)}>Nouvel horaire accepté par le client : la réservation est sans table, à placer.</div>}
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
          <button type="button" style={{ ...BTN, minHeight: 44, ...(ecrire.possible ? {} : grise) }} aria-disabled={!ecrire.possible} onClick={() => { if (ecrire.possible) ouvrirMessage(); }}>Envoyer un message</button>
          {!p && <button type="button" style={{ ...BTN, minHeight: 44, ...(proposer.possible ? {} : grise) }} aria-disabled={!proposer.possible} onClick={() => { if (proposer.possible) ouvrirHoraire(); }}>Proposer un nouvel horaire</button>}
        </div>
        {!ecrire.possible && <span style={{ color: MUTED, fontSize: 12.5 }}>Message : {ecrire.raison.toLowerCase()}.</span>}
        {!p && !proposer.possible && (ecrire.possible || proposer.raison !== ecrire.raison) && <span style={{ color: MUTED, fontSize: 12.5 }}>Nouvel horaire : {proposer.raison.toLowerCase()}.</span>}
      </div>
    </div>
  );
}
