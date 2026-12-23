"use client";

import React, { useEffect, useMemo, useState, type CSSProperties } from "react";
import Link from "next/link";
import { ATTENTION, BORD, BTN, CHAMP, MAUVAIS, MUTED, TD, TH, filtre, h1 } from "@/components/ui/charte";
import { EtatVide } from "@/components/ui/EtatVide";
import { AIDE, CadreReglage, Ligne, Rangee, type EtatCadre } from "@/components/reservations/CadreReglage";
import { useBureau } from "@/hooks/useBureau";
import { useReglageNomme } from "@/hooks/useReglageDemande";
import { fetchApi } from "@/lib/fetchApi";
import { useEtablissement } from "@/lib/EtablissementContext";
import { useProfile } from "@/lib/ProfileContext";
import {
  CADRES_REGLAGES, ETATS_ZONE, LIBELLE_ETAT_ZONE, LIBELLE_OBLIGATOIRE, LIBELLE_POSITION_JARDIN, LIBELLE_TYPE_PLUIE, LIBELLE_ZONE, PAS_POSSIBLES, POSITIONS_JARDIN,
  TRANCHES, TYPES_PLUIE, ZONES, dureeTexte, estJourMois, jourMoisEnClair, miseAJourEnClair,
  type CadreReglages, type Capacites, type Fermeture, type Obligatoires, type ReglagesResa, type ServiceResa,
} from "@/lib/reservations";
import {
  CRENEAU_VIDE, EXCEPTION_VIDE, SAISIE_VIDE, apresEnregistrement, brouillonsDe, controlerCadre, corpsCadre, estAncreReglages, listeCreneaux, memeBrouillon,
  poserBrouillon, retirerBrouillon,
  type AncreReglages, type Brouillons, type ContexteReglages, type SaisieCreneau, type SaisieException, type SaisieReglages,
} from "@/lib/reservationsReglages";
import { gardePosee, peutSortir, poserGarde } from "@/lib/sortieGardee";

/**
 * Réglages du cahier de réservations (24/12/2026), managers et direction : une page, un cadre par sujet, et un
 * bouton « Enregistrer » par cadre, qui n'envoie que les champs de ce cadre (PUT /api/reservations/reglages : le
 * serveur garde tout le reste). Un cadre changé et pas encore enregistré le montre ; quitter la page avec des
 * changements en attente demande confirmation (liens, menus et recherche de l'application par `sortieGardee`,
 * fermeture ou rechargement de l'onglet ; pas le bouton « précédent » du navigateur). `?reglage=<cle>` mène à un cadre (Paramètres).
 * Le cahier prévient quand une réservation sort de ces règles, il ne la refuse pas.
 */
const SERVICES: ServiceResa[] = ["midi", "soir"];
const LIBELLE: Record<ServiceResa, string> = { midi: "Midi", soir: "Soir" };
// Du lundi au dimanche à l'écran ; l'indice est celui du calendrier (0 = dimanche)
const JOURS: { indice: number; nom: string }[] = [
  { indice: 1, nom: "Lundi" }, { indice: 2, nom: "Mardi" }, { indice: 3, nom: "Mercredi" }, { indice: 4, nom: "Jeudi" },
  { indice: 5, nom: "Vendredi" }, { indice: 6, nom: "Samedi" }, { indice: 0, nom: "Dimanche" },
];
/** Durées proposées pour une table : de 45 minutes à 4 heures, par quart d'heure */
const DUREES = Array.from({ length: 14 }, (_, i) => 45 + i * 15);
const NOMS_MOIS = ["Janvier", "Février", "Mars", "Avril", "Mai", "Juin", "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre"];
const deuxChiffres = (n: number) => String(n).padStart(2, "0");
const COURT: CSSProperties = { ...CHAMP, width: 110 };
const MOYEN: CSSProperties = { ...CHAMP, width: 130 };
const PETIT_CHAMP: CSSProperties = { display: "grid", gap: 4, fontSize: 13 };
const RETIRER: CSSProperties = { ...BTN, border: "none", background: "transparent", color: MAUVAIS, padding: "6px 4px" };
/** La colonne de l'heure reste en vue quand le tableau des créneaux défile de côté (téléphone) ; le fond vient de la cellule */
const FIGEE: CSSProperties = { position: "sticky", left: 0, zIndex: 1 };
const QUITTER = "Des changements ne sont pas enregistrés. Quitter la page sans les enregistrer ?";

/**
 * Le code à coller dans le site : le cadre, et quelques lignes qui lui donnent la hauteur que la page annonce
 * (message { reserverHauteur } envoyé par ReserverEnLigne), pour qu'il n'y ait qu'un seul défilement. Seuls les
 * messages venus de ce cadre sont écoutés. Si le site retire le script, le cadre garde 1400 px de haut.
 */
const codeIntegration = (adresse: string, slug: string): string => {
  const id = `reserver-${slug.replace(/[^a-z0-9]+/gi, "-")}`;
  return `<iframe id="${id}" src="${adresse}" title="Réserver une table" style="width:100%;max-width:560px;height:1400px;border:0;" loading="lazy"></iframe>
<script>window.addEventListener("message",function(e){var f=document.getElementById("${id}");if(f&&e.source===f.contentWindow&&e.data&&e.data.reserverHauteur>0){f.style.height=Math.ceil(e.data.reserverHauteur)+"px";}});</script>`;
};

type Donnees = { etabId: string; reglages: ReglagesResa; capacites: Capacites; lienSuivi: boolean; plansLisibles: boolean; modifiable: boolean };
type Reponse = { reglages?: ReglagesResa; capacites?: Capacites; lienSuivi?: boolean; plansLisibles?: boolean; modifiable?: boolean; error?: string; conflit?: boolean; cadreChange?: boolean };
const SANS_PLACES: Capacites = { salle: null, pergolas: null, jardin: null };
const entetes = (etabId: string) => ({ "Content-Type": "application/json", "x-etablissement-id": etabId });

export function ReglagesCahier() {
  const bureau = useBureau();
  const { current: etab, isGroupView } = useEtablissement();
  const { role } = useProfile();
  const demande = useReglageNomme();
  const etabId = etab?.id ?? null;
  const piccola = (etab?.slug ?? "").includes("piccola");
  const [donnees, setDonnees] = useState<Donnees | null>(null);
  const [panne, setPanne] = useState<{ etabId: string; message: string } | null>(null);
  const [tour, setTour] = useState(0);
  useEffect(() => {
    if (!etabId || piccola || isGroupView) return;
    let annule = false;
    (async () => {
      const res = await fetchApi("/api/reservations/reglages", { headers: entetes(etabId) }).catch(() => null);
      const j = res ? ((await res.json().catch(() => null)) as Reponse | null) : null;
      if (annule) return;
      if (!res || !res.ok || !j?.reglages) { setPanne({ etabId, message: j?.error ?? "Connexion perdue : les réglages n'ont pas pu être lus." }); return; }
      setPanne(null);
      setDonnees({ etabId, reglages: j.reglages, capacites: { ...SANS_PLACES, ...j.capacites }, lienSuivi: j.lienSuivi !== false, plansLisibles: j.plansLisibles !== false, modifiable: !!j.modifiable });
    })();
    return () => { annule = true; };
  }, [etabId, piccola, isGroupView, tour]);

  const page: CSSProperties = { maxWidth: 900, margin: "0 auto", padding: bureau ? "18px 28px 80px" : "12px 14px 80px" };
  const tete = (
    <div style={{ marginBottom: 16 }}>
      <Link href="/reservations" style={{ fontSize: 13, color: MUTED, textDecoration: "none" }}>‹ Cahier de réservations</Link>
      <h1 style={{ ...h1(bureau), marginTop: 8 }}>Réglages du cahier</h1>
      <div style={{ fontSize: 13, color: MUTED, marginTop: 4 }}>Le cahier prévient quand une réservation sort de ces règles, il ne la refuse pas. Chaque cadre s&apos;enregistre seul.</div>
    </div>
  );
  if (isGroupView || !etab || !etabId) return <div style={page}>{tete}<EtatVide titre="Choisissez un établissement" texte="Les réglages du cahier se tiennent par restaurant." /></div>;
  if (piccola) return <div style={page}>{tete}<EtatVide titre="Cahier ouvert à Bello Mio" texte="Les réservations de Piccola Mia ne sont pas encore tenues ici." /></div>;
  const lues = donnees && donnees.etabId === etabId ? donnees : null;
  if (!lues) {
    const message = panne && panne.etabId === etabId ? panne.message : null;
    return (
      <div style={page}>{tete}
        {message
          ? <EtatVide titre="Réglages non lus" texte={message} action={<button type="button" style={BTN} onClick={() => setTour((t) => t + 1)}>Réessayer</button>} />
          : <div style={{ textAlign: "center", color: MUTED, fontSize: 13, padding: 40 }}>Chargement…</div>}
      </div>
    );
  }
  if (!lues.modifiable) return <div style={page}>{tete}<EtatVide titre="Réglages réservés" texte="Les réglages du cahier sont réservés aux managers et à la direction." /></div>;
  return (
    <div style={page}>{tete}
      {panne && panne.etabId === etabId && (
        <div role="alert" style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 10, borderRadius: 10, background: "#fff", border: `1px solid ${BORD}`, boxShadow: `inset 6px 0 0 ${MAUVAIS}`, padding: "10px 14px 10px 18px", fontSize: 13, marginBottom: 16 }}>
          <span style={{ flex: "1 1 200px", minWidth: 0 }}>Les réglages n&apos;ont pas pu être relus : la page montre ceux qu&apos;elle avait lus avant.</span>
          <button type="button" style={BTN} onClick={() => setTour((t) => t + 1)}>Réessayer</button>
        </div>
      )}
      <Cadres key={etabId} donnees={lues} slug={etab.slug ?? ""} direction={role === "group_admin"} vise={estAncreReglages(demande) ? demande : null}
        relire={() => setTour((t) => t + 1)}
        enregistres={(reglages, capacites) => setDonnees((d) => (d && d.etabId === etabId ? { ...d, reglages, capacites } : d))} />
    </div>
  );
}

type PropsCadre<C extends CadreReglages> = { b: Brouillons[C]; poser: (v: Brouillons[C]) => void; ctx: ContexteReglages };

function Cadres({ donnees, slug, direction, vise, relire, enregistres }: {
  donnees: Donnees; slug: string; direction: boolean; vise: AncreReglages | null;
  relire: () => void;
  enregistres: (r: ReglagesResa, c: Capacites) => void;
}) {
  const { reglages, capacites, etabId } = donnees;
  const ctx = useMemo<ContexteReglages>(() => ({ reglages, capacites }), [reglages, capacites]);
  const base = useMemo(() => brouillonsDe(ctx), [ctx]);
  // Ce que chaque cadre a en cours de saisie ; absent tant qu'on n'y a pas touché (le cadre montre alors ce qui est
  // enregistré), avec la date de modification du cadre lue quand la saisie a commencé (`vus`)
  const [saisie, setSaisie] = useState<SaisieReglages>(SAISIE_VIDE);
  const { brouillons } = saisie;
  const [etats, setEtats] = useState<Partial<Record<CadreReglages, EtatCadre>>>({});
  const valeur = <C extends CadreReglages>(c: C): Brouillons[C] => (brouillons[c] ?? base[c]) as Brouillons[C];
  const modifie = <C extends CadreReglages>(c: C): boolean => brouillons[c] != null && !memeBrouillon(c, brouillons[c] as Brouillons[C], base[c]);
  const poserEtat = (c: CadreReglages, e: EtatCadre | null) => setEtats((p) => ({ ...p, [c]: e ?? undefined }));
  // Toucher un cadre efface son « Enregistré » ou son message d'erreur, pas un envoi en cours
  const poser = <C extends CadreReglages>(c: C) => (v: Brouillons[C]) => { setSaisie((s) => poserBrouillon(s, c, v, base, reglages.modifs)); setEtats((p) => (p[c]?.envoi ? p : { ...p, [c]: undefined })); };
  const annuler = (c: CadreReglages) => { setSaisie((s) => retirerBrouillon(s, c)); poserEtat(c, null); };
  const enAttente = CADRES_REGLAGES.some((c) => modifie(c));

  // Le cadre demandé par l'adresse (Paramètres, ancien bouton) : on y descend une fois, à l'arrivée
  // (le focus du clavier aussi : Tab repart de ce cadre, pas du haut de la page)
  useEffect(() => {
    const el = vise ? document.getElementById(vise) : null;
    if (!el) return;
    el.scrollIntoView({ block: "start" });
    el.focus({ preventScroll: true });
  }, [vise]);
  // Des changements pas encore enregistrés : fermer l'onglet, recharger, suivre un lien de l'application ou en sortir
  // par un menu (compte, notifications, recherche, établissement, déconnexion : ils demandent `peutSortir`) demande confirmation
  useEffect(() => {
    if (!enAttente) return;
    poserGarde(() => window.confirm(QUITTER));
    // La garde est levée dès qu'une sortie a été acceptée : la question n'est pas reposée par le navigateur
    const fermeture = (e: BeforeUnloadEvent) => { if (gardePosee()) e.preventDefault(); };
    const lien = (e: MouseEvent) => {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = e.target instanceof Element ? e.target.closest<HTMLAnchorElement>("a[href]") : null;
      // Un lien vers cette même page (un autre cadre) ne fait rien perdre
      if (!a || a.target === "_blank" || a.origin !== window.location.origin || a.pathname === window.location.pathname) return;
      if (!peutSortir()) { e.preventDefault(); e.stopPropagation(); }
    };
    window.addEventListener("beforeunload", fermeture);
    document.addEventListener("click", lien, true);
    return () => { poserGarde(null); window.removeEventListener("beforeunload", fermeture); document.removeEventListener("click", lien, true); };
  }, [enAttente]);

  const enregistrer = async <C extends CadreReglages>(c: C) => {
    const b = brouillons[c] as Brouillons[C] | undefined;
    if (!b || etats[c]?.envoi) return;
    const probleme = controlerCadre(c, b, ctx);
    if (probleme) { poserEtat(c, { erreur: probleme }); return; }
    poserEtat(c, { envoi: true });
    // `vu` : la dernière modification de ce cadre lue quand cette saisie a commencé (pas celle des réglages relus
    // depuis) ; le serveur refuse si un autre poste a changé le cadre entre-temps
    const corps = { ...corpsCadre(c, b, ctx), cadre: c, vu: saisie.vus[c] ?? null };
    const res = await fetchApi("/api/reservations/reglages", { method: "PUT", headers: entetes(etabId), body: JSON.stringify(corps) }).catch(() => null);
    const j = res ? ((await res.json().catch(() => null)) as Reponse | null) : null;
    if (!res || !res.ok || !j?.reglages) {
      // Sans réponse, la page ne sait pas si le serveur a écrit : elle ne dit pas que rien n'est enregistré, elle relit
      poserEtat(c, { erreur: j?.error ?? (res ? "Ce cadre n'a pas pu être enregistré. Réessayez." : "Connexion perdue : l'enregistrement n'est pas confirmé. La page relit les réglages : vérifiez que ce cadre est bien enregistré.") });
      // Le cadre a été changé sur un autre poste : la saisie est abandonnée, pour que le cadre montre ce qui est en base
      // (la garder afficherait les anciennes valeurs, et un second appui passerait par-dessus le changement de l'autre)
      if (j?.cadreChange) setSaisie((s) => retirerBrouillon(s, c));
      // Tout sauf une saisie à corriger (changé sur un autre poste, enregistrement à moitié fait, réponse perdue) : on relit ce qui est en base
      if (!res || res.status !== 400) relire();
      return;
    }
    const lus = j.reglages;
    enregistres(lus, { ...SANS_PLACES, ...j.capacites });
    // Ce qui a été saisi pendant l'envoi reste à l'écran, à enregistrer à son tour
    setSaisie((s) => apresEnregistrement(s, c, b, lus.modifs));
    poserEtat(c, { ok: true });
  };

  /** Ce que tout cadre qui s'enregistre reçoit : son état, sa date de mise à jour, ses deux boutons */
  const commun = <C extends CadreReglages>(c: C) => ({
    id: c, vise: vise === c, modifie: modifie(c), etat: etats[c], miseAJour: miseAJourEnClair(reglages.modifs?.[c]),
    enregistrer: () => { void enregistrer(c); }, annuler: () => annuler(c),
  });
  const passe = <C extends CadreReglages>(c: C): PropsCadre<C> => ({ b: valeur(c), poser: poser(c), ctx });

  return (
    <div style={{ display: "grid", gap: 16 }}>
      {enAttente && (
        <div role="status" style={{ borderRadius: 10, background: "#fff", border: `1px solid ${BORD}`, boxShadow: `inset 6px 0 0 ${ATTENTION}`, padding: "10px 14px 10px 18px", fontSize: 13 }}>
          {(() => { const n = CADRES_REGLAGES.filter((c) => modifie(c)).length; return n > 1 ? `${n} cadres ont des changements non enregistrés.` : "Un cadre a des changements non enregistrés."; })()}
          {" "}Chaque cadre a son bouton « Enregistrer ».
        </div>
      )}
      <CadreReglage titre="Horaires et jours d'ouverture" {...commun("horaires")}><CadreHoraires {...passe("horaires")} /></CadreReglage>
      <CadreReglage titre="Créneaux" sous="L'écart entre deux créneaux, la limite de couverts, la durée d'une table, et les réglages créneau par créneau." {...commun("creneaux")}><CadreCreneaux {...passe("creneaux")} /></CadreReglage>
      <CadreReglage titre="Places et jardin" {...commun("places")}><CadrePlaces {...passe("places")} /></CadreReglage>
      <CadreReglage titre="Zones par service" sous="En ligne : proposée au client sur le site. À la main : placée par l'équipe seulement. Fermée : jamais proposée sur ce service ; la fiche prévient si l'équipe y place quand même une réservation." {...commun("zones")}><CadreZones {...passe("zones")} /></CadreReglage>
      <CadreReglage titre="Prise de réservation" {...commun("prise")}><CadrePrise {...passe("prise")} /></CadreReglage>
      <CadreReglage titre="Exceptions et fermetures" {...commun("exceptions")}><CadreExceptions {...passe("exceptions")} /></CadreReglage>
      <CadreReglage titre="Réservation en ligne" {...commun("en-ligne")}><CadreEnLigne {...passe("en-ligne")} lienSuivi={donnees.lienSuivi} slug={slug} /></CadreReglage>
      <CadreReglage titre="Téléphone du restaurant" {...commun("telephone")}><CadreTelephone {...passe("telephone")} /></CadreReglage>
      <CadreReglage id="plans" titre="Plans de salle" vise={vise === "plans"}
        sous={donnees.plansLisibles ? "Créer les salles, choisir leur taille, poser et placer les tables rondes, carrées ou rectangles." : "Les plans de salle n'ont pas pu être lus : l'atelier ne peut pas s'ouvrir pour le moment."}
        action={donnees.plansLisibles ? <Link href="/reservations?reglage=atelier" style={{ ...BTN, textDecoration: "none" }}>Ouvrir l&apos;atelier</Link> : undefined} />
      {direction && (
        <CadreReglage id="clients" titre="Fichier clients" vise={vise === "clients"}
          sous="Reprendre dans le cahier les clients enregistrés dans Zenchef : une fiche par numéro de téléphone, avec ses étiquettes, ses notes et ses venues passées."
          action={<Link href="/reservations/import-clients" style={{ ...BTN, textDecoration: "none" }}>Importer depuis Zenchef</Link>} />
      )}
    </div>
  );
}

function CadreHoraires({ b, poser, ctx }: PropsCadre<"horaires">) {
  const changerHeure = (s: ServiceResa, borne: "debut" | "fin", v: string) => poser({ ...b, horaires: { ...b.horaires, [s]: { ...b.horaires[s], [borne]: v } } });
  const basculer = (indice: number, s: ServiceResa) => poser({ ...b, ouverture: b.ouverture.map((j, i) => (i === indice ? { ...j, [s]: !j[s] } : j)) });
  // Les créneaux que donnent les horaires en cours de saisie, avec l'écart enregistré (cadre « Créneaux »)
  const apercu = (s: ServiceResa) => {
    const liste = listeCreneaux(s, b.horaires, ctx.reglages.pas, ctx.reglages);
    return liste.length === 0 ? "" : `${liste.length} créneau${liste.length > 1 ? "x" : ""}, de ${liste[0]} à ${liste[liste.length - 1]}`;
  };
  return (
    <>
      <Ligne libelle="Horaires de réservation" aide="Premier et dernier créneau proposés à la réservation, pas les heures d'ouverture de la porte.">
        {SERVICES.map((s) => (
          <React.Fragment key={s}>
            <Rangee>
              <b style={{ width: 44, fontSize: 14 }}>{LIBELLE[s]}</b>
              <input type="time" value={b.horaires[s].debut} onChange={(e) => changerHeure(s, "debut", e.target.value)} style={COURT} aria-label={`Premier créneau du ${LIBELLE[s].toLowerCase()}`} />
              <span style={{ color: MUTED, fontSize: 13 }}>à</span>
              <input type="time" value={b.horaires[s].fin} onChange={(e) => changerHeure(s, "fin", e.target.value)} style={COURT} aria-label={`Dernier créneau du ${LIBELLE[s].toLowerCase()}`} />
            </Rangee>
            <span style={AIDE}>{apercu(s)}</span>
          </React.Fragment>
        ))}
      </Ligne>
      <Ligne large libelle="Jours d'ouverture">
        <div style={{ border: `1px solid ${BORD}`, borderRadius: 14, overflow: "hidden" }}>
          <table style={{ borderCollapse: "collapse", width: "100%" }}>
            <thead>
              <tr><th style={TH}>Jour</th>{SERVICES.map((s) => <th key={s} style={{ ...TH, textAlign: "center", width: 110 }}>{LIBELLE[s]}</th>)}</tr>
            </thead>
            <tbody>
              {JOURS.map(({ indice, nom }) => (
                <tr key={indice}>
                  <td style={{ ...TD, fontWeight: 600 }}>{nom}</td>
                  {SERVICES.map((s) => {
                    const ouvert = b.ouverture[indice][s];
                    return (
                      <td key={s} style={{ ...TD, textAlign: "center" }}>
                        <button type="button" aria-pressed={ouvert} aria-label={`${nom} ${LIBELLE[s].toLowerCase()}`} style={{ ...filtre(ouvert), minWidth: 78, color: ouvert ? "#1a1a1a" : MUTED }} onClick={() => basculer(indice, s)}>{ouvert ? "Ouvert" : "Fermé"}</button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Ligne>
    </>
  );
}

function CadreCreneaux({ b, poser, ctx }: PropsCadre<"creneaux">) {
  const [serviceVu, setServiceVu] = useState<ServiceResa>("soir");
  const changerCreneau = (s: ServiceResa, h: string, maj: Partial<SaisieCreneau>) => poser({ ...b, parCreneau: { ...b.parCreneau, [s]: { ...b.parCreneau[s], [h]: { ...(b.parCreneau[s][h] ?? CRENEAU_VIDE), ...maj } } } });
  // Les créneaux que donnent les horaires enregistrés (cadre du dessus) et l'écart en cours de saisie
  const liste = listeCreneaux(serviceVu, ctx.reglages.horaires, b.pas, ctx.reglages);
  const limiteResa = ctx.reglages.maxParReservation;
  return (
    <>
      <Ligne libelle="Un créneau toutes les">
        <Rangee gap={6}>
          {PAS_POSSIBLES.map((p) => <button key={p} type="button" aria-pressed={b.pas === p} style={filtre(b.pas === p)} onClick={() => poser({ ...b, pas: p })}>{p} min</button>)}
        </Rangee>
      </Ligne>
      <Ligne libelle="Couverts au plus par créneau" aide="La limite par créneau étale les arrivées pour la cuisine. Vide : pas de limite.">
        <input inputMode="numeric" value={b.maxParCreneau} onChange={(e) => poser({ ...b, maxParCreneau: e.target.value })} placeholder="Sans limite" style={MOYEN} aria-label="Couverts au plus par créneau" />
      </Ligne>
      <Ligne large libelle="Durée d'une table" aide="Le temps prévu à table selon la taille du groupe. Il sert à dire quand la table se libère ; un créneau peut avoir ses propres durées, ci-dessous.">
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          {TRANCHES.map((t, i) => (
            <label key={t.min} style={PETIT_CHAMP}>{t.libelle} couverts
              <select value={b.durees[i]} onChange={(e) => poser({ ...b, durees: b.durees.map((x, k) => (k === i ? Number(e.target.value) : x)) })} style={COURT}>
                {DUREES.map((m) => <option key={m} value={m}>{dureeTexte(m)}</option>)}
              </select>
            </label>
          ))}
        </div>
      </Ligne>
      <Ligne large libelle="Créneau par créneau" aide="Ce qui est laissé vide ou en gris suit la règle du service. « En ligne : non » ferme le créneau à la réservation en ligne du site (le client lit « Cet horaire se réserve par téléphone ») ; l'équipe peut toujours y prendre une réservation. Les créneaux sont ceux des horaires enregistrés dans le cadre du dessus.">
        <div style={{ display: "flex", gap: 6 }}>
          {SERVICES.map((s) => <button key={s} type="button" aria-pressed={serviceVu === s} style={filtre(serviceVu === s)} onClick={() => setServiceVu(s)}>{LIBELLE[s]}</button>)}
        </div>
        <div style={{ border: `1px solid ${BORD}`, borderRadius: 14, overflowX: "auto", minWidth: 0 }}>
          <table style={{ borderCollapse: "collapse", width: "100%", minWidth: 720 }}>
            <thead>
              <tr>
                <th style={{ ...TH, ...FIGEE }}>Créneau</th>
                <th style={{ ...TH, textAlign: "center" }}>En ligne</th>
                <th style={TH}>Par résa</th>
                <th style={TH}>Au total</th>
                {TRANCHES.map((t) => <th key={t.min} style={TH}>{t.libelle}</th>)}
              </tr>
            </thead>
            <tbody>
              {liste.map((h) => {
                const c = b.parCreneau[serviceVu][h] ?? CRENEAU_VIDE, serre: CSSProperties = { ...TD, padding: "6px 5px" };
                return (
                  <tr key={h}>
                    <td style={{ ...serre, ...FIGEE, background: "#fff", fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>{h}</td>
                    <td style={{ ...serre, textAlign: "center" }}>
                      <button type="button" aria-pressed={c.enLigne} aria-label={`Créneau de ${h} ouvert en ligne`} style={{ ...filtre(c.enLigne), padding: "4px 10px", color: c.enLigne ? "#1a1a1a" : MUTED }} onClick={() => changerCreneau(serviceVu, h, { enLigne: !c.enLigne })}>{c.enLigne ? "Oui" : "Non"}</button>
                    </td>
                    <td style={serre}><input inputMode="numeric" value={c.maxResa} placeholder={limiteResa != null ? String(limiteResa) : "—"} onChange={(e) => changerCreneau(serviceVu, h, { maxResa: e.target.value })} style={{ ...CHAMP, width: 52, padding: "0 6px" }} aria-label={`Couverts au plus par réservation à ${h}`} /></td>
                    <td style={serre}><input inputMode="numeric" value={c.maxCouverts} placeholder={b.maxParCreneau.trim() || "—"} onChange={(e) => changerCreneau(serviceVu, h, { maxCouverts: e.target.value })} style={{ ...CHAMP, width: 52, padding: "0 6px" }} aria-label={`Couverts au plus au total à ${h}`} /></td>
                    {TRANCHES.map((t, i) => (
                      <td key={t.min} style={serre}>
                        <select value={c.durees[i] ?? ""} onChange={(e) => changerCreneau(serviceVu, h, { durees: c.durees.map((x, k) => (k === i ? (e.target.value ? Number(e.target.value) : null) : x)) })} style={{ ...CHAMP, width: 70, padding: "0 2px", color: c.durees[i] == null ? MUTED : "#1a1a1a" }} aria-label={`Durée pour ${t.libelle} couverts à ${h}`}>
                          <option value="">{dureeTexte(b.durees[i])}</option>
                          {DUREES.map((m) => <option key={m} value={m}>{dureeTexte(m)}</option>)}
                        </select>
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Ligne>
    </>
  );
}

/**
 * Un jour de l'année sans l'année (« MM-JJ ») : le jour puis le mois. Tant que l'un des deux manque, la valeur reste
 * incomplète (« 05- », « -12 ») et n'est pas enregistrable. Le 30 février n'est pas proposé.
 */
function JourMois({ libelle, valeur, changer }: { libelle: string; valeur: string; changer: (v: string) => void }) {
  const [mois = "", jour = ""] = valeur.split("-");
  const joursDuMois = mois ? new Date(Date.UTC(2024, Number(mois), 0)).getUTCDate() : 31;
  const choisir = (m: string, j: string) => changer(m || j ? `${m}-${j && m && Number(j) > new Date(Date.UTC(2024, Number(m), 0)).getUTCDate() ? "" : j}` : "");
  const liste: CSSProperties = { ...CHAMP, width: "auto", padding: "0 10px" };
  return (
    <div style={PETIT_CHAMP}>{libelle}
      <div style={{ display: "flex", gap: 6 }}>
        <select aria-label={`${libelle} : jour`} value={jour} onChange={(e) => choisir(mois, e.target.value)} style={liste}>
          <option value="">Jour</option>
          {Array.from({ length: joursDuMois }, (_, i) => <option key={i} value={deuxChiffres(i + 1)}>{i + 1 === 1 ? "1er" : i + 1}</option>)}
        </select>
        <select aria-label={`${libelle} : mois`} value={mois} onChange={(e) => choisir(e.target.value, jour)} style={liste}>
          <option value="">Mois</option>
          {NOMS_MOIS.map((nom, i) => <option key={nom} value={deuxChiffres(i + 1)}>{nom}</option>)}
        </select>
      </div>
    </div>
  );
}

function CadrePlaces({ b, poser }: PropsCadre<"places">) {
  const saisonComplete = estJourMois(b.saisonDu) && estJourMois(b.saisonAu);
  return (
    <>
      <Ligne libelle="Places"
        aide={<>
          {/^\d+$/.test(b.salle.trim()) && /^\d+$/.test(b.pergolas.trim()) ? `${Number(b.salle) + Number(b.pergolas)} places à l'abri, salle et pergolas ensemble. ` : "Pour compter les pergolas à part, indiquez leurs places et retirez-les de la salle. "}
          Les places à l&apos;abri et celles du jardin sont les mêmes que dans Objectifs : les changer ici change aussi le taux de remplissage des analyses.
        </>}>
        <Rangee gap={16}>
          <label style={PETIT_CHAMP}>{b.pergolas.trim() ? "Salle" : "Salle, pergolas comprises"}
            <input inputMode="numeric" value={b.salle} onChange={(e) => poser({ ...b, salle: e.target.value })} style={COURT} />
          </label>
          <label style={PETIT_CHAMP}>Pergolas
            <input inputMode="numeric" value={b.pergolas} onChange={(e) => poser({ ...b, pergolas: e.target.value })} placeholder="Avec la salle" style={COURT} />
          </label>
          <label style={PETIT_CHAMP}>Jardin
            <input inputMode="numeric" value={b.jardin} onChange={(e) => poser({ ...b, jardin: e.target.value })} style={COURT} />
          </label>
        </Rangee>
      </Ligne>
      <Ligne libelle="Le jardin"
        aide={<>
          {b.position === "ouvert" && "Le jardin sert toute l'année : ses places comptent et ses tables sont proposées."}
          {b.position === "ferme" && "Le jardin ne sert pas : ses places ne comptent plus et ses tables ne sont proposées ni par le cahier ni sur le site."}
          {b.position === "saison" && (saisonComplete
            ? `Chaque année, le jardin sert du ${jourMoisEnClair(b.saisonDu)} au ${jourMoisEnClair(b.saisonAu)}${b.saisonDu > b.saisonAu ? " de l'année suivante" : ""}. En dehors, ses places ne comptent plus et ses tables ne sont pas proposées.`
            : "Choisissez le premier et le dernier jour de la saison : le jardin ouvrira et fermera tout seul à ces dates, chaque année.")}
          {" "}Une réservation déjà placée au jardin un jour où il est fermé n&apos;est ni déplacée ni annulée : le cahier la signale.
        </>}>
        <Rangee gap={6}>
          {POSITIONS_JARDIN.map((p) => (
            <button key={p} type="button" aria-pressed={b.position === p} style={filtre(b.position === p)} onClick={() => poser({ ...b, position: p })}>{LIBELLE_POSITION_JARDIN[p]}</button>
          ))}
        </Rangee>
        {b.position === "saison" && (
          <Rangee gap={16}>
            <JourMois libelle="Ouvert à partir du" valeur={b.saisonDu} changer={(v) => poser({ ...b, saisonDu: v })} />
            <JourMois libelle="Jusqu'au (compris)" valeur={b.saisonAu} changer={(v) => poser({ ...b, saisonAu: v })} />
          </Rangee>
        )}
      </Ligne>
      {b.position !== "ferme" && (
        <Ligne libelle="Jardin et pluie"
          aide={<>
            {b.pluieActive
              ? "Au départ les quatre sont cochés : la prévision enregistrée dit quel temps il fera (bruine, pluie, orage, neige), pas si la pluie sera faible ou forte. Décochez ce qui ne vous gêne pas. "
              : "Éteint : la météo ne ferme jamais le jardin. "}
            La prévision est prise une fois par jour, le matin, pour les cinq jours à venir, midi et soir séparément. Sans prévision (plus loin dans le temps, si elle manque, ou si elle a plus d&apos;un jour et demi), le jardin suit le réglage ci-dessus, et le haut du cahier écrit « Météo non lue ». Un jour de pluie annoncée, le haut du cahier le dit et propose « Ouvrir quand même ».
          </>}>
          <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, cursor: "pointer" }}>
            <input type="checkbox" checked={b.pluieActive} onChange={(e) => poser({ ...b, pluieActive: e.target.checked })} />
            Fermer le jardin quand la pluie est annoncée
          </label>
          {b.pluieActive && (
            <>
              <div style={{ fontSize: 13 }}>Le jardin ferme quand la prévision du service annonce :</div>
              <Rangee gap={6}>
                {TYPES_PLUIE.map((t) => {
                  const coche = b.typesPluie.includes(t);
                  return <button key={t} type="button" aria-pressed={coche} style={filtre(coche)} onClick={() => poser({ ...b, typesPluie: coche ? b.typesPluie.filter((x) => x !== t) : TYPES_PLUIE.filter((x) => x === t || b.typesPluie.includes(x)) })}>{LIBELLE_TYPE_PLUIE[t]}</button>;
                })}
              </Rangee>
            </>
          )}
        </Ligne>
      )}
    </>
  );
}

function CadreZones({ b, poser }: PropsCadre<"zones">) {
  return (
    <>
      {SERVICES.map((sv) => (
        <Ligne key={sv} libelle={LIBELLE[sv]}>
          {ZONES.map((z) => (
            <Rangee key={z}>
              <span style={{ fontSize: 13, width: 70 }}>{LIBELLE_ZONE[z]}</span>
              {ETATS_ZONE.map((e) => (
                <button key={e} type="button" aria-pressed={b.zones[sv][z] === e} aria-label={`${LIBELLE_ZONE[z]}, ${LIBELLE[sv].toLowerCase()} : ${LIBELLE_ETAT_ZONE[e]}`} style={filtre(b.zones[sv][z] === e)} onClick={() => poser({ zones: { ...b.zones, [sv]: { ...b.zones[sv], [z]: e } } })}>{LIBELLE_ETAT_ZONE[e]}</button>
              ))}
            </Rangee>
          ))}
        </Ligne>
      ))}
    </>
  );
}

function CadrePrise({ b, poser }: PropsCadre<"prise">) {
  return (
    <>
      <Ligne libelle="Champs obligatoires" aide="Ce qui est coché doit être rempli pour enregistrer une réservation. Le nom l'est toujours ; un client de passage n'a rien à fournir.">
        <Rangee gap={6}>
          <button type="button" style={{ ...filtre(true), opacity: 0.6, cursor: "default" }} disabled>Nom</button>
          {(Object.keys(LIBELLE_OBLIGATOIRE) as (keyof Obligatoires)[]).map((c) => (
            <button key={c} type="button" aria-pressed={b.obligatoires[c]} style={filtre(b.obligatoires[c])} onClick={() => poser({ ...b, obligatoires: { ...b.obligatoires, [c]: !b.obligatoires[c] } })}>{LIBELLE_OBLIGATOIRE[c]}</button>
          ))}
        </Rangee>
      </Ligne>
      <Ligne libelle="Couverts au plus par réservation" aide="Vide : pas de limite. C'est aussi le plus grand nombre de personnes que propose la page de réservation du site. Un créneau peut avoir sa propre limite (cadre « Créneaux »).">
        <input inputMode="numeric" value={b.maxParReservation} onChange={(e) => poser({ ...b, maxParReservation: e.target.value })} placeholder="Sans limite" style={MOYEN} aria-label="Couverts au plus par réservation" />
      </Ligne>
      <Ligne libelle="Groupe à partir de plus de" aide="Au-delà du seuil de groupe, la réservation est signalée à valider par un responsable.">
        <input inputMode="numeric" value={b.groupeMax} onChange={(e) => poser({ ...b, groupeMax: e.target.value })} placeholder="Sans seuil" style={MOYEN} aria-label="Groupe à partir de plus de (couverts)" />
      </Ligne>
      <Ligne libelle="Client en retard après (minutes)" aide="Passé le délai de retard, une réservation encore attendue clignote dans la liste du jour.">
        <input inputMode="numeric" value={b.retard} onChange={(e) => poser({ ...b, retard: e.target.value })} placeholder="Jamais" style={MOYEN} aria-label="Client en retard après (minutes)" />
      </Ligne>
    </>
  );
}

function CadreExceptions({ b, poser }: PropsCadre<"exceptions">) {
  const changerException = (i: number, maj: Partial<SaisieException>) => poser({ ...b, exceptions: b.exceptions.map((e, k) => (k === i ? { ...e, ...maj, ...(maj.du && (!e.au || e.au < maj.du) ? { au: maj.du } : {}) } : e)) });
  const changerFermeture = (i: number, champ: keyof Fermeture, v: string) => poser({ ...b, fermetures: b.fermetures.map((x, k) => (k === i ? { ...x, [champ]: v, ...(champ === "du" && (!x.au || x.au < v) ? { au: v } : {}) } : x)) });
  const date: CSSProperties = { ...CHAMP, width: 150 };
  return (
    <>
      <Ligne large libelle="Exceptions sur un service" aide="Pour un jour ou une période : un service fermé, ou ouvert avec d'autres horaires ou une autre limite par créneau. Ce qui est laissé vide garde le réglage habituel. Une exception « ouvert » ouvre aussi un jour habituellement fermé. Si un créneau a sa propre limite de couverts, la plus stricte des deux s'applique.">
        {b.exceptions.length === 0 && <span style={{ fontSize: 13, color: MUTED }}>Aucune exception prévue.</span>}
        {b.exceptions.map((e, i) => (
          <div key={i} style={{ display: "grid", gap: 8, background: "#f7f3ec", borderRadius: 10, padding: "10px 12px", minWidth: 0 }}>
            <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
              <input type="date" value={e.du} onChange={(x) => changerException(i, { du: x.target.value })} style={date} aria-label="Premier jour de l'exception" />
              <span style={{ color: MUTED, fontSize: 13 }}>au</span>
              <input type="date" value={e.au} min={e.du || undefined} onChange={(x) => changerException(i, { au: x.target.value })} style={date} aria-label="Dernier jour de l'exception" />
              <span style={{ flex: 1 }} />
              <button type="button" style={RETIRER} onClick={() => poser({ ...b, exceptions: b.exceptions.filter((_, k) => k !== i) })}>Retirer</button>
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {SERVICES.map((s) => <button key={s} type="button" aria-pressed={e.service === s} style={filtre(e.service === s)} onClick={() => { if (e.service !== s) changerException(i, { service: s, debut: "", fin: "" }); }}>{LIBELLE[s]}</button>)}
              <span style={{ width: 8 }} />
              <button type="button" aria-pressed={e.ferme} style={filtre(e.ferme)} onClick={() => changerException(i, { ferme: true })}>Fermé</button>
              <button type="button" aria-pressed={!e.ferme} style={filtre(!e.ferme)} onClick={() => changerException(i, { ferme: false })}>Ouvert autrement</button>
            </div>
            {!e.ferme && (
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", fontSize: 13 }}>
                <span style={{ color: MUTED }}>Créneaux de</span>
                <input type="time" value={e.debut} onChange={(x) => changerException(i, { debut: x.target.value })} style={COURT} aria-label="Premier créneau ce jour-là" />
                <span style={{ color: MUTED }}>à</span>
                <input type="time" value={e.fin} onChange={(x) => changerException(i, { fin: x.target.value })} style={COURT} aria-label="Dernier créneau ce jour-là" />
                <input inputMode="numeric" value={e.max} onChange={(x) => changerException(i, { max: x.target.value })} placeholder="Habituel" style={{ ...CHAMP, width: 96 }} aria-label="Couverts par créneau ce jour-là" />
                <span style={{ color: MUTED }}>couverts par créneau</span>
              </div>
            )}
            <input value={e.motif} onChange={(x) => changerException(i, { motif: x.target.value })} placeholder="Motif (réveillon, privatisation, jour férié…)" style={{ ...CHAMP, width: "100%" }} aria-label="Motif de l'exception" />
          </div>
        ))}
        <div><button type="button" style={BTN} onClick={() => poser({ ...b, exceptions: [...b.exceptions, { ...EXCEPTION_VIDE }] })}>Ajouter une exception</button></div>
      </Ligne>
      <Ligne large libelle="Fermetures exceptionnelles" aide="Le restaurant entier est fermé ces jours-là, midi et soir (congés, privatisation…).">
        {b.fermetures.length === 0 && <span style={{ fontSize: 13, color: MUTED }}>Aucune fermeture prévue.</span>}
        {b.fermetures.map((f, i) => (
          <div key={i} style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", minWidth: 0 }}>
            <input type="date" value={f.du} onChange={(e) => changerFermeture(i, "du", e.target.value)} style={date} aria-label="Premier jour de fermeture" />
            <span style={{ color: MUTED, fontSize: 13 }}>au</span>
            <input type="date" value={f.au} min={f.du || undefined} onChange={(e) => changerFermeture(i, "au", e.target.value)} style={date} aria-label="Dernier jour de fermeture" />
            <input value={f.motif} onChange={(e) => changerFermeture(i, "motif", e.target.value)} placeholder="Motif (congés, privatisation…)" style={{ ...CHAMP, flex: "1 1 140px", minWidth: 0 }} aria-label="Motif de la fermeture" />
            <button type="button" style={RETIRER} onClick={() => poser({ ...b, fermetures: b.fermetures.filter((_, k) => k !== i) })}>Retirer</button>
          </div>
        ))}
        <div><button type="button" style={BTN} onClick={() => poser({ ...b, fermetures: [...b.fermetures, { du: "", au: "", motif: "" }] })}>Ajouter une fermeture</button></div>
      </Ligne>
    </>
  );
}

/** Deux pilules : oui ou non */
function OuiNon({ valeur, changer, oui = "Oui", non = "Non", ouiInactif, libelle }: { valeur: boolean; changer: (v: boolean) => void; oui?: string; non?: string; ouiInactif?: boolean; libelle: string }) {
  return (
    <Rangee gap={6}>
      <button type="button" aria-label={`${libelle} : ${oui}`} aria-pressed={valeur} disabled={ouiInactif} style={{ ...filtre(valeur), ...(ouiInactif ? { opacity: 0.5, cursor: "default" } : {}) }} onClick={() => changer(true)}>{oui}</button>
      <button type="button" aria-label={`${libelle} : ${non}`} aria-pressed={!valeur} style={filtre(!valeur)} onClick={() => changer(false)}>{non}</button>
    </Rangee>
  );
}

function CadreEnLigne({ b, poser, lienSuivi, slug }: PropsCadre<"en-ligne"> & {
  /** Faux : l'adresse publique de l'application n'est pas réglée, les e-mails partent sans lien et le rappel ne peut pas partir */
  lienSuivi: boolean;
  slug: string;
}) {
  const [copie, setCopie] = useState<"adresse" | "code" | null>(null);
  // La page publique de cet établissement, à l'adresse où l'application est ouverte
  const adressePage = slug && typeof window !== "undefined" ? `${window.location.origin}/reserver?etab=${encodeURIComponent(slug)}` : "";
  const codeIframe = adressePage ? codeIntegration(adressePage, slug) : "";
  const copier = (quoi: "adresse" | "code", texte: string) => { void navigator.clipboard?.writeText(texte).then(() => setCopie(quoi)).catch(() => setCopie(null)); };
  return (
    <>
      <Ligne libelle="Réservation en ligne ouverte au public"
        aide={<>Ouverte : n&apos;importe qui peut réserver depuis la page du site, sans compte, selon les règles ci-dessous. La demande arrive dans le cahier, d&apos;origine « En ligne ».
          Fermée : la page dit seulement que la réservation en ligne n&apos;est pas encore ouverte. Le choix compte une fois ce cadre enregistré.</>}>
        <OuiNon libelle="Réservation en ligne" valeur={b.ouvert} changer={(v) => poser({ ...b, ouvert: v })} oui="Ouverte" non="Fermée" />
      </Ligne>
      <Ligne libelle="Envoyer un e-mail de confirmation au client"
        aide={<>Vaut pour le site et pour le cahier. Oui : un e-mail part à chaque réservation prise avec une adresse e-mail, sur le site comme dans le cahier,
          et quand vous confirmez une demande en attente. Rien ne part pour un client de passage, une date passée, une annulation faite par l&apos;équipe ou un changement de table ou d&apos;heure.
          Si le client annule depuis son lien, un e-mail le lui confirme.
          Dans la fiche, « E-mail de confirmation : Non » l&apos;évite pour une réservation. Le choix compte une fois ce cadre enregistré.
          {lienSuivi && " L'e-mail porte un lien : le client annule sa réservation d'un appui, sans téléphoner."}</>}>
        <OuiNon libelle="E-mail de confirmation" valeur={b.emails} changer={(v) => poser({ ...b, emails: v })} />
      </Ligne>
      <Ligne libelle="Rappel la veille avec demande de reconfirmation"
        aide={<>Oui : la veille en fin de matinée, un e-mail part aux réservations confirmées du lendemain qui ont une adresse e-mail. La réservation passe
          « En attente de reconfirmation ». Le client confirme sa venue ou annule d&apos;un appui : elle passe alors « Reconfirmé » ou « Annulé », et la fiche le note.
          Un seul rappel part par réservation. Rien ne part pour un client de passage, ni pour une réservation prise après l&apos;envoi ou dans les douze heures qui le précèdent.
          Le rappel part même si l&apos;e-mail de confirmation est sur Non. Le choix compte une fois ce cadre enregistré.
          {!lienSuivi && <span style={{ display: "block", color: ATTENTION, marginTop: 6 }}>L&apos;adresse publique de l&apos;application n&apos;est pas réglée : les e-mails partent sans lien d&apos;annulation et le rappel ne peut pas être activé.</span>}</>}>
        <OuiNon libelle="Rappel la veille" valeur={b.rappel} changer={(v) => poser({ ...b, rappel: v })} ouiInactif={!lienSuivi && !b.rappel} />
      </Ligne>
      <Ligne libelle="Confirmée d'office jusqu'à (couverts)" aide="Au-delà du nombre de couverts indiqué, une demande en ligne attend votre réponse dans le cahier. Vide : toujours confirmée.">
        <input inputMode="numeric" value={b.confirmationAuto} onChange={(e) => poser({ ...b, confirmationAuto: e.target.value })} placeholder="Toujours" style={COURT} aria-label="Confirmée d'office jusqu'à (couverts)" />
      </Ligne>
      <Ligne libelle="Au plus tôt (jours avant)" aide="On ne réserve pas sur le site plus de tant de jours à l'avance.">
        <input inputMode="numeric" value={b.avanceMax} onChange={(e) => poser({ ...b, avanceMax: e.target.value })} style={COURT} aria-label="Au plus tôt (jours avant)" />
      </Ligne>
      <Ligne libelle="Au plus tard (minutes avant le service)" aide="La réservation sur le site s'arrête tant de minutes avant le début du service. Ces règles sont celles de la page de réservation du site.">
        <input inputMode="numeric" value={b.delai} onChange={(e) => poser({ ...b, delai: e.target.value })} style={COURT} aria-label="Au plus tard (minutes avant le service)" />
      </Ligne>
      {adressePage && (
        <>
          <Ligne large libelle="Adresse de la page" aide="La page publique de réservation de ce restaurant.">
            <div style={{ display: "flex", gap: 6, alignItems: "center", minWidth: 0 }}>
              <input readOnly value={adressePage} onFocus={(e) => e.target.select()} style={{ ...CHAMP, flex: 1 }} aria-label="Adresse de la page de réservation" />
              <button type="button" style={BTN} onClick={() => copier("adresse", adressePage)}>{copie === "adresse" ? "Copié" : "Copier"}</button>
            </div>
          </Ligne>
          <Ligne large libelle="Code à coller dans le site" aide="Il affiche la page de réservation dans une page du site.">
            <div style={{ display: "flex", gap: 6, alignItems: "flex-start", minWidth: 0 }}>
              <textarea readOnly value={codeIframe} onFocus={(e) => e.target.select()} style={{ ...CHAMP, flex: 1, height: 132, fontSize: 12.5, fontFamily: "ui-monospace, Menlo, monospace", resize: "vertical" }} aria-label="Code à coller dans le site" />
              <button type="button" style={BTN} onClick={() => copier("code", codeIframe)}>{copie === "code" ? "Copié" : "Copier"}</button>
            </div>
          </Ligne>
        </>
      )}
    </>
  );
}

function CadreTelephone({ b, poser }: PropsCadre<"telephone">) {
  return (
    <Ligne libelle="Téléphone du restaurant"
      aide="Le numéro que vos clients appellent. Une fois saisi, la page de réservation du site, la page de suivi et les e-mails écrivent « appelez-nous au » suivi de ce numéro. Laissé vide, ils écrivent seulement « appelez-nous » ou l'adresse e-mail de contact. Le numéro compte une fois ce cadre enregistré.">
      <input type="tel" inputMode="tel" autoComplete="off" value={b.tel} onChange={(e) => poser({ tel: e.target.value })} placeholder="Numéro du restaurant" maxLength={40} style={{ ...CHAMP, width: 200, maxWidth: "100%" }} aria-label="Téléphone du restaurant" />
    </Ligne>
  );
}
