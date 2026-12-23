"use client";

import React, { useEffect, useRef, useState, type CSSProperties } from "react";
import Link from "next/link";
import { ACCENT, ATTENTION, BON, BORD_LIGNE, BTN, CADRE, INTERTITRE, MAUVAIS, MUTED, SOMBRE, h1 } from "@/components/ui/charte";
import { Tuile } from "@/components/ui/Tuile";
import { EtatVide } from "@/components/ui/EtatVide";
import { useBureau } from "@/hooks/useBureau";
import { useEtablissement } from "@/lib/EtablissementContext";
import { fetchApi } from "@/lib/fetchApi";
import { analyserExport, enLots, type BilanImport, type FicheImport } from "@/lib/reservationsImport";

/**
 * Import du fichier clients de Zenchef (24/12/2026), ouvert depuis Paramètres, module Réservations, pour la direction.
 * Le fichier est lu dans le navigateur et n'est jamais envoyé entier : après le bilan, les fiches partent par lots
 * vers /api/reservations/clients/import, qui les revalide une à une. Un lot en échec n'arrête rien : l'import
 * reprend à ce lot. Aucun nom de client n'est affiché ici, seulement des nombres.
 * L'établissement est celui du moment où le fichier a été choisi : chaque envoi le nomme, et l'import s'arrête si
 * l'établissement en cours change (ici ou dans un autre onglet), pour ne jamais écrire chez l'autre restaurant.
 */

/** Fiches par envoi : sous la limite de la route (500), pour que chaque envoi reste court */
const TAILLE_LOT = 400;
/** Au-delà, ce n'est pas l'export des clients d'un restaurant (le vrai pèse quelques mégaoctets) */
const TAILLE_MAX_FICHIER = 40 * 1024 * 1024;

type Lu = { /** L'établissement pour lequel le fichier a été choisi : tous les envois vont à lui */ etabId: string; nomFichier: string; fiches: FicheImport[]; bilan: BilanImport; bloques: number; absents: number; accords: number };
type Resultat = { crees: number; mis_a_jour: number; completes: number; refuses: number };
type Envoi = { etat: "pret" | "en_cours" | "arrete" | "fini"; lotsFaits: number; fichesFaites: number; resultat: Resultat; erreur: string | null };

const ZERO: Resultat = { crees: 0, mis_a_jour: 0, completes: 0, refuses: 0 };
const DEPART: Envoi = { etat: "pret", lotsFaits: 0, fichesFaites: 0, resultat: ZERO, erreur: null };
const nombre = (n: number) => n.toLocaleString("fr-FR");
const pluriel = (n: number, un: string, plusieurs: string) => `${nombre(n)} ${n > 1 ? plusieurs : un}`;

const CORPS: CSSProperties = { padding: "14px 16px 16px" };
const TITRE_CADRE: CSSProperties = { ...INTERTITRE, padding: "12px 16px 10px", borderBottom: `1px solid ${BORD_LIGNE}` };
const PHRASE: CSSProperties = { fontSize: 13.5, lineHeight: 1.5, color: SOMBRE, margin: 0 };
const DISCRET: CSSProperties = { fontSize: 13, lineHeight: 1.5, color: MUTED, margin: 0 };
const message = (couleur: string): CSSProperties => ({ borderRadius: 10, background: "#f7f3ec", boxShadow: `inset 6px 0 0 ${couleur}`, padding: "10px 14px 10px 18px", fontSize: 13, lineHeight: 1.45 });
const plein = (couleur: string): CSSProperties => ({ ...BTN, background: couleur, border: `1px solid ${couleur}`, color: "#fff" });

/** Les en-têtes d'un envoi : l'établissement est nommé, il n'est pas relu dans le navigateur à chaque lot */
const entetes = (etabId: string) => ({ "Content-Type": "application/json", "x-etablissement-id": etabId });
const AUTRE_ETAB = "L'établissement en cours a changé : l'import est arrêté. Revenez sur le restaurant pour lequel vous avez choisi le fichier, puis reprenez.";
const MAL_ENCODE = "Ce fichier a été réenregistré par un tableur : des lettres accentuées y sont abîmées. Refaites l'export dans Zenchef et choisissez le fichier sans l'ouvrir.";

async function lireErreur(res: Response | null): Promise<string> {
  if (!res) return "Connexion perdue pendant l'envoi. Vérifiez la connexion, puis reprenez l'import.";
  const j = (await res.json().catch(() => null)) as { error?: string } | null;
  return j?.error ?? "L'envoi n'a pas abouti. Reprenez l'import.";
}

export function ImportClients() {
  const bureau = useBureau();
  const { current: etab, isGroupView } = useEtablissement();
  const [lu, setLu] = useState<Lu | null>(null);
  const [lecture, setLecture] = useState(false);
  const [erreurFichier, setErreurFichier] = useState<string | null>(null);
  /** La base n'est pas prête (migration non appliquée) : dit dès le bilan, avant tout envoi */
  const [avis, setAvis] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState<Envoi>(DEPART);
  const champFichier = useRef<HTMLInputElement>(null);
  /** Un seul envoi à la fois, même sur deux appuis rapprochés */
  const occupe = useRef(false);
  // Pendant l'envoi, fermer ou recharger la page demande confirmation : l'import s'arrêterait au lot en cours
  const envoiEnCours = envoi.etat === "en_cours";
  useEffect(() => {
    if (!envoiEnCours) return;
    const retenir = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", retenir);
    return () => window.removeEventListener("beforeunload", retenir);
  }, [envoiEnCours]);

  const marge = bureau ? "18px 28px 80px" : "12px 14px 80px";
  const page: CSSProperties = { maxWidth: 900, margin: "0 auto", padding: marge };
  // Pendant l'envoi, le lien de retour est inactif : quitter la page laisserait l'import sans écran pour le suivre
  const retour = envoiEnCours
    ? <span aria-disabled="true" style={{ fontSize: 13, color: MUTED, opacity: 0.6 }}>‹ Réglages des réservations (import en cours)</span>
    : <Link href="/settings/module/reservations" style={{ fontSize: 13, color: MUTED, textDecoration: "none" }}>‹ Réglages des réservations</Link>;
  if (isGroupView || !etab) {
    return <div style={page}>{retour}<EtatVide titre="Choisissez un établissement" texte="Le fichier clients se tient par restaurant." /></div>;
  }
  if ((etab.slug ?? "").includes("piccola")) {
    return <div style={page}>{retour}<EtatVide titre="Cahier ouvert à Bello Mio" texte="Les réservations de Piccola Mia ne sont pas encore tenues ici." /></div>;
  }

  const etabId = etab.id;
  const choisir = async (fichier: File | undefined) => {
    if (!fichier || occupe.current) return;
    setLu(null); setErreurFichier(null); setAvis(null); setEnvoi(DEPART);
    if (fichier.size > TAILLE_MAX_FICHIER) { setErreurFichier("Ce fichier est trop gros pour être l'export des clients. Vérifiez que vous avez choisi le bon fichier."); return; }
    setLecture(true);
    try {
      const texte = await fichier.text();
      // Un fichier qui n'est plus en UTF-8 (réenregistré par un tableur) se lit avec des caractères de remplacement
      if (texte.includes("\uFFFD")) { setErreurFichier(MAL_ENCODE); return; }
      const analyse = analyserExport(texte);
      if ("erreur" in analyse) { setErreurFichier(analyse.erreur); return; }
      const { fiches, bilan } = analyse;
      setLu({
        etabId, nomFichier: fichier.name, fiches, bilan,
        bloques: fiches.filter((f) => f.bloque).length, absents: fiches.filter((f) => f.absence).length, accords: fiches.filter((f) => f.optin_email).length,
      });
      // Un envoi vide : rien n'est écrit, la route dit seulement si la base est prête
      const res = await fetchApi("/api/reservations/clients/import", { method: "POST", headers: entetes(etabId), body: JSON.stringify({ fiches: [] }) }).catch(() => null);
      if (res && (res.status === 409 || res.status === 403)) setAvis(await lireErreur(res));
    } catch {
      setErreurFichier("Le fichier n'a pas pu être lu. Réessayez, ou refaites l'export dans Zenchef.");
    } finally {
      setLecture(false);
      if (champFichier.current) champFichier.current.value = "";
    }
  };

  /** Envoie les lots à partir de `depuis`, tous au même établissement ; au premier échec, s'arrête et garde où reprendre */
  const envoyer = async (fiches: FicheImport[], pour: string, depuis: Envoi) => {
    if (occupe.current) return;
    occupe.current = true;
    const lots = enLots(fiches, TAILLE_LOT);
    let etat: Envoi = { ...depuis, etat: "en_cours", erreur: null };
    setEnvoi(etat);
    try {
      for (let i = etat.lotsFaits; i < lots.length; i++) {
        // L'établissement en cours a changé (ici ou dans un autre onglet) : on s'arrête, rien ne part ailleurs
        const enCoursIci = localStorage.getItem("etab_current_id");
        if (enCoursIci && enCoursIci !== pour) { etat = { ...etat, etat: "arrete", erreur: AUTRE_ETAB }; setEnvoi(etat); return; }
        const res = await fetchApi("/api/reservations/clients/import", { method: "POST", headers: entetes(pour), body: JSON.stringify({ fiches: lots[i] }) }).catch(() => null);
        if (!res || !res.ok) { etat = { ...etat, etat: "arrete", erreur: await lireErreur(res) }; setEnvoi(etat); return; }
        const r = (await res.json().catch(() => null)) as Partial<Resultat> | null;
        const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
        etat = {
          ...etat, lotsFaits: i + 1, fichesFaites: etat.fichesFaites + lots[i].length,
          resultat: { crees: etat.resultat.crees + n(r?.crees), mis_a_jour: etat.resultat.mis_a_jour + n(r?.mis_a_jour), completes: etat.resultat.completes + n(r?.completes), refuses: etat.resultat.refuses + n(r?.refuses) },
        };
        setEnvoi(etat);
      }
      setEnvoi({ ...etat, etat: "fini" });
    } finally { occupe.current = false; }
  };

  // Le fichier a été choisi pour un autre établissement que celui affiché : ni import ni reprise d'ici
  const autreEtab = !!lu && lu.etabId !== etab.id;
  const b = lu?.bilan;
  const ecartees = b ? b.sansTelephone + b.illisibles : 0;
  const part = lu && lu.fiches.length > 0 ? Math.round((envoi.fichesFaites / lu.fiches.length) * 100) : 0;
  const enCours = envoi.etat === "en_cours";
  const grille: CSSProperties = { display: "grid", gridTemplateColumns: `repeat(${bureau ? 4 : 2}, minmax(0, 1fr))`, gap: 10 };

  return (
    <div style={page}>
      {retour}
      <h1 style={{ ...h1(bureau), marginTop: 6 }}>Fichier clients de Zenchef</h1>
      <div style={{ color: MUTED, fontSize: 13, marginTop: 4 }}>Reprendre dans le cahier de {etab.nom} les clients enregistrés dans Zenchef</div>

      <section style={{ ...CADRE, marginTop: 16 }}>
        <div style={TITRE_CADRE}>1. Choisir le fichier</div>
        <div style={{ ...CORPS, display: "grid", gap: 10 }}>
          <p style={PHRASE}>Dans Zenchef, exportez la liste des clients au format CSV, puis choisissez ce fichier ici. Il est lu sur cet appareil : rien n&apos;est enregistré tant que vous n&apos;avez pas appuyé sur « Importer ».</p>
          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
            <button type="button" style={lu ? BTN : plein(ACCENT)} disabled={lecture || enCours} onClick={() => champFichier.current?.click()}>{lecture ? "Lecture du fichier…" : lu ? "Choisir un autre fichier" : "Choisir le fichier"}</button>
            {lu && <span style={{ fontSize: 13, color: MUTED, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis" }}>{lu.nomFichier}</span>}
            <input ref={champFichier} type="file" accept=".csv,text/csv" style={{ display: "none" }} onChange={(e) => void choisir(e.target.files?.[0])} />
          </div>
          {erreurFichier && <div style={message(MAUVAIS)}>{erreurFichier}</div>}
        </div>
      </section>

      <section style={{ ...CADRE, marginTop: 14 }}>
        <div style={TITRE_CADRE}>Ce qui est repris</div>
        <div style={{ ...CORPS, display: "grid", gap: 6 }}>
          <p style={PHRASE}>Une fiche par numéro de téléphone : nom, prénom, civilité, e-mail, langue, vos étiquettes, vos notes, le nombre de réservations passées, « déjà pas venu », « bloqué » et l&apos;accord pour les e-mails et les SMS d&apos;information.</p>
          <p style={DISCRET}>Ne sont pas repris : les dates de naissance, les allergies, l&apos;e-mail et le téléphone professionnels, la société. Les fiches sans numéro de téléphone sont écartées.</p>
          <p style={DISCRET}>Un client déjà noté dans le cahier garde son nom et sa note : sa fiche est seulement complétée.</p>
        </div>
      </section>

      {lu && b && (
        <section style={{ ...CADRE, marginTop: 14 }}>
          <div style={TITRE_CADRE}>2. Ce que contient le fichier</div>
          <div style={{ ...CORPS, display: "grid", gap: 12 }}>
            <div style={grille}>
              <Tuile libelle="Fiches lues" valeur={nombre(b.lues)} couleur={SOMBRE} />
              <Tuile libelle="Clients repris" valeur={nombre(b.reprises)} sous="Un par numéro" couleur={BON} />
              <Tuile libelle="Fiches réunies" valeur={nombre(b.fusionnees)} sous="Même numéro qu&apos;une autre" couleur={SOMBRE} />
              <Tuile libelle="Fiches écartées" valeur={nombre(ecartees)} sous="Sans numéro utilisable" couleur={ecartees > 0 ? ATTENTION : SOMBRE} />
            </div>
            <div style={{ display: "grid", gap: 4 }}>
              {b.fusionnees > 0 && <p style={DISCRET}>{pluriel(b.fusionnees, "fiche porte", "fiches portent")} le numéro d&apos;une autre : elles sont réunies en une seule, au nom de celle qui a le plus de réservations. Les réservations s&apos;additionnent, les étiquettes et les notes sont gardées.</p>}
              {b.sansTelephone > 0 && <p style={DISCRET}>{pluriel(b.sansTelephone, "fiche écartée", "fiches écartées")} : pas de numéro de téléphone.</p>}
              {b.illisibles > 0 && <p style={DISCRET}>{pluriel(b.illisibles, "fiche écartée", "fiches écartées")} : le numéro de téléphone n&apos;est pas lisible.</p>}
              <p style={DISCRET}>Parmi les clients repris : {pluriel(lu.accords, "accepte", "acceptent")} les e-mails d&apos;information, {pluriel(lu.absents, "est déjà noté", "sont déjà notés")} « pas venu », {pluriel(lu.bloques, "est bloqué", "sont bloqués")}.</p>
            </div>
          </div>
        </section>
      )}

      {lu && b && (
        <section style={{ ...CADRE, marginTop: 14 }}>
          <div style={TITRE_CADRE}>3. Importer</div>
          <div style={{ ...CORPS, display: "grid", gap: 12 }}>
            {avis && envoi.etat === "pret" && <div style={message(ATTENTION)}>{avis}</div>}
            {autreEtab && <div style={message(ATTENTION)}>Ce fichier a été choisi pour un autre établissement. Revenez sur cet établissement, ou choisissez de nouveau le fichier ici.</div>}
            {b.reprises === 0 ? <p style={PHRASE}>Ce fichier ne contient aucun client à reprendre.</p> : envoi.etat === "pret" ? (
              <>
                <p style={PHRASE}>{pluriel(b.reprises, "client sera ajouté", "clients seront ajoutés")} au fichier clients de {etab.nom}. Vous pouvez relancer l&apos;import plus tard avec un fichier plus récent : aucun client n&apos;est créé deux fois et les réservations passées ne sont pas comptées deux fois. Une fiche déjà importée que personne n&apos;a corrigée dans le cahier reprend alors les valeurs du nouveau fichier ; ce que l&apos;équipe a corrigé dans le cahier (nom, e-mail, note) est gardé.</p>
                {!autreEtab && <div><button type="button" style={plein(ACCENT)} onClick={() => void envoyer(lu.fiches, lu.etabId, DEPART)}>Importer</button></div>}
              </>
            ) : (
              <>
                <div>
                  <div style={{ display: "flex", justifyContent: "space-between", fontSize: 13, color: MUTED, marginBottom: 6 }}>
                    <span>{envoi.etat === "fini" ? "Import terminé" : enCours ? "Import en cours : gardez cette page ouverte" : "Import arrêté"}</span>
                    <span>{nombre(envoi.fichesFaites)} sur {nombre(lu.fiches.length)}</span>
                  </div>
                  <div role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={part} style={{ height: 10, borderRadius: 5, background: "#ece6db", overflow: "hidden" }}>
                    <div style={{ width: `${part}%`, height: "100%", background: envoi.etat === "arrete" ? ATTENTION : BON, transition: "width .3s" }} />
                  </div>
                </div>
                {envoi.etat === "arrete" && (
                  <>
                    <div style={message(MAUVAIS)}>{envoi.erreur} Ce qui est déjà importé reste enregistré.</div>
                    {!autreEtab && <div><button type="button" style={plein(ACCENT)} onClick={() => void envoyer(lu.fiches, lu.etabId, envoi)}>Reprendre l&apos;import</button></div>}
                  </>
                )}
                {(envoi.etat === "fini" || envoi.etat === "arrete") && (
                  <>
                    <div style={grille}>
                      <Tuile libelle="Clients ajoutés" valeur={nombre(envoi.resultat.crees)} couleur={BON} />
                      <Tuile libelle="Fiches mises à jour" valeur={nombre(envoi.resultat.mis_a_jour)} sous="Déjà importées avant" couleur={SOMBRE} />
                      <Tuile libelle="Fiches complétées" valeur={nombre(envoi.resultat.completes)} sous="Clients du cahier" couleur={SOMBRE} />
                      <Tuile libelle="Fiches refusées" valeur={nombre(envoi.resultat.refuses)} couleur={envoi.resultat.refuses > 0 ? ATTENTION : SOMBRE} />
                    </div>
                    {envoi.etat === "fini" && <div style={message(BON)}>Les clients sont dans le fichier du cahier : en saisissant un numéro dans une réservation, vous retrouvez la fiche, ses venues, ses étiquettes et sa note.</div>}
                    {envoi.resultat.refuses > 0 && <p style={DISCRET}>Une fiche refusée n&apos;a pas été enregistrée : son numéro n&apos;a pas été accepté, ou il venait d&apos;être noté dans le cahier au même moment. Relancer l&apos;import la reprend dans ce second cas.</p>}
                    {envoi.etat === "fini" && <div><Link href="/reservations" style={{ ...BTN, textDecoration: "none" }}>Ouvrir le cahier</Link></div>}
                  </>
                )}
              </>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
