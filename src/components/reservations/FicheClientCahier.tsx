"use client";

import React, { useCallback, useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ACCENT, ATTENTION, BON, BORD, BORD_LIGNE, BTN, CADRE, CHAMP, MAUVAIS, MUTED, OSWALD, SOMBRE, filtre, pastille, surligne, teinte } from "@/components/ui/charte";
import { fetchApi } from "@/lib/fetchApi";
import { CIVILITES, LIBELLE_CIVILITE, LIBELLE_STATUT, afficherTelephone, ouEnBref, type CiviliteResa, type StatutResa, type ZoneResa } from "@/lib/reservations";
import { BORNES, accordEnClair, langueEnClair, memeAdresse } from "@/lib/reservationsImport";
import { LANGUES_FICHE } from "@/lib/reservationsFichier";
import type { CatalogueEtiquettes } from "@/lib/reservationsEtiquettes";
import { lireNiveaux, type NiveauHabitue } from "@/lib/reservationsNiveaux";
import type { PlatHabituelLu } from "@/lib/reservationsPreferences";
import { COULEUR_STATUT, ETIQUETTE, ETIQUETTES_MASQUEES, Fenetre, PRINCIPAL, jourCourt, lireErreur, message, plein, type ClientConnu } from "@/components/reservations/commun";
import { ListeEtiquettes } from "@/components/reservations/PiluleEtiquette";
import { TagAbsence, TagFrequence, TagStatut } from "@/components/reservations/TagsClient";
import { SelecteurEtiquettes } from "@/components/reservations/SelecteurEtiquettes";
import { ChoixPlats, ChoixTables, ListePlats, type SalleChoix } from "@/components/reservations/PreferencesClient";

/**
 * La fiche d'un client (refaite le 26/12/2026 à la demande de Paul), ouverte depuis le menu d'une réservation du cahier
 * ou depuis le fichier clients. Tout l'écran sur téléphone, grande fenêtre ailleurs. En tête : nom, numéro, « Appeler »,
 * et trois compteurs. Deux onglets : « Détails », en cadres, et « Réservations » (celles du cahier, 50 au plus).
 * Un seul geste pour changer quoi que ce soit : chaque cadre se lit, son bouton « Modifier » ouvre la saisie, et rien
 * n'est enregistré avant « Enregistrer » dans ce cadre. Fermer avec une saisie en attente pose la question.
 * Bloquer et débloquer (question posée) : managers et direction (`reserve`, donné par le serveur, qui le revérifie).
 * Étiquettes : tout le monde, dans le catalogue que le serveur lui rend ; une étiquette libre, managers et direction.
 * Tout passe par /api/reservations/clients ; le numéro ne se change pas, c'est lui qui désigne la fiche.
 */
type Lecture = { client: ClientConnu | null; etiquettes: string[]; catalogue: CatalogueEtiquettes; salles: SalleChoix[] | null; reserve: boolean; /** Direction : effacer la fiche à la demande du client */ effacer: boolean; niveaux: NiveauHabitue[] };
type Cle = "etiquettes" | "tables" | "plats" | "note" | "coordonnees" | "accords" | "bloque" | "effacer";
type Ecrire = (cle: Cle, corps: Record<string, unknown>) => Promise<boolean>;
type Onglet = "details" | "reservations";
const LIBELLE_ONGLET: Record<Onglet, string> = { details: "Détails", reservations: "Réservations" };
const ONGLETS: Onglet[] = ["details", "reservations"];

const LARGE: CSSProperties = { ...CHAMP, width: "100%", height: 40 };
const RANGEE: CSSProperties = { display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" };
const AIDE: CSSProperties = { color: MUTED, fontSize: 12.5, lineHeight: 1.45 };
const CHOIX = (actif: boolean): CSSProperties => ({ ...filtre(actif), minHeight: 40, minWidth: 56 });
const pareil = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const nomLangue = (code: string | null | undefined) => (code ? LANGUES_FICHE.find((l) => l.code === code)?.nom ?? langueEnClair(code) ?? code : null);

export function FicheClientCahier({ nom, telephone, id, fermer, surEnregistrement, nouvelleReservation }: {
  nom: string; telephone: string;
  /** L'identifiant de la fiche quand on le connaît (fichier clients) : la lecture ne pose alors pas le numéro dans l'adresse */
  id?: string;
  fermer: () => void;
  /** Appelé après chaque enregistrement réussi (la liste du fichier clients se relit) */
  surEnregistrement?: () => void;
  /** « Nouvelle réservation » pour ce client : l'écran appelant ferme la fiche et ouvre la prise de réservation préremplie */
  nouvelleReservation?: (client: ClientConnu) => void;
}) {
  const [lue, setLue] = useState<Lecture | "panne" | undefined>(undefined);
  const [onglet, setOnglet] = useState<Onglet>("details");
  const [ouverts, setOuverts] = useState<Partial<Record<Cle, boolean>>>({});
  // Les cadres qui portent une saisie pas encore enregistrée
  const [modifies, setModifies] = useState<Partial<Record<Cle, boolean>>>({});
  const [envoi, setEnvoi] = useState<Cle | null>(null);
  const [etat, setEtat] = useState<{ cle: Cle; erreur?: string } | null>(null);
  const boutonEtiquettes = useRef<HTMLButtonElement>(null);
  const idOnglets = useId();

  useEffect(() => {
    let annule = false;
    (async () => {
      const res = await fetchApi(`/api/reservations/clients?${id ? `id=${encodeURIComponent(id)}` : `telephone=${encodeURIComponent(telephone)}`}`).catch(() => null);
      const j = res && res.ok ? ((await res.json().catch(() => null)) as { client: ClientConnu | null; etiquettes?: string[]; catalogueEtiquettes?: CatalogueEtiquettes; salles?: SalleChoix[] | null; niveaux?: unknown; droits?: { reserve?: boolean; effacer?: boolean } } | null) : null;
      if (annule) return;
      if (!j) { setLue("panne"); return; }
      setLue({ client: j.client ?? null, etiquettes: Array.isArray(j.etiquettes) ? j.etiquettes : [], catalogue: j.catalogueEtiquettes ?? { categories: [] }, salles: Array.isArray(j.salles) ? j.salles : null, reserve: j.droits?.reserve === true, effacer: j.droits?.effacer === true, niveaux: lireNiveaux(j.niveaux) });
    })();
    return () => { annule = true; };
  }, [telephone, id]);

  const lecture = lue && lue !== "panne" ? lue : null, client = lecture?.client ?? null;
  const enAttente = Object.values(modifies).some(Boolean);
  const peutQuitter = useCallback(() => !enAttente || window.confirm("Fermer la fiche sans enregistrer ce que vous avez changé ?"), [enAttente]);
  const quitter = useCallback(() => { if (peutQuitter()) fermer(); }, [peutQuitter, fermer]);
  useEffect(() => {
    if (!enAttente) return;
    const fermeture = (e: BeforeUnloadEvent) => { e.preventDefault(); };
    window.addEventListener("beforeunload", fermeture);
    return () => window.removeEventListener("beforeunload", fermeture);
  }, [enAttente]);

  const ouvrir = (cle: Cle) => { setEtat(null); setOuverts((o) => ({ ...o, [cle]: true })); };
  const refermer = (cle: Cle) => { setEtat((e) => (e?.cle === cle && e.erreur ? null : e)); setOuverts((o) => ({ ...o, [cle]: false })); setModifies((m) => ({ ...m, [cle]: false })); };
  const signaler = useCallback((cle: Cle, modifie: boolean) => setModifies((m) => (!!m[cle] === modifie ? m : { ...m, [cle]: modifie })), []);

  /** Écrit ces champs, et eux seuls ; le cadre se referme sur la fiche relue par le serveur. Faux : rien n'est enregistré, l'erreur est dans le cadre */
  /** Le client demande l'effacement de ses données : la fiche se ferme, le cahier se relit */
  const effacer = async () => {
    if (!client || envoi) return;
    setEnvoi("effacer"); setEtat(null);
    const res = await fetchApi(`/api/reservations/clients?id=${encodeURIComponent(client.id)}`, { method: "DELETE" }).catch(() => null);
    const erreur = !res ? "Connexion perdue : l'effacement n'est pas confirmé. Rouvrez la fiche pour vérifier." : !res.ok ? await lireErreur(res) : null;
    setEnvoi(null);
    if (erreur) { setEtat({ cle: "effacer", erreur }); return; }
    surEnregistrement?.();
    fermer();
  };
  const ecrire: Ecrire = async (cle, corps) => {
    if (!client || envoi) return false;
    setEnvoi(cle); setEtat(null);
    const res = await fetchApi("/api/reservations/clients", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: client.id, ...corps }) }).catch(() => null);
    const j = res && res.ok ? ((await res.json().catch(() => null)) as { client?: ClientConnu } | null) : null;
    const erreur = !res ? "Connexion perdue : ce changement n'est pas enregistré." : !res.ok ? await lireErreur(res) : !j?.client ? "Le changement est enregistré, mais la fiche n'a pas pu être relue. Fermez-la et rouvrez-la." : null;
    setEnvoi(null);
    const relu = j?.client;
    if (erreur || !relu) { setEtat({ cle, erreur: erreur ?? undefined }); return false; }
    setLue((l) => (l && l !== "panne" ? { ...l, client: relu, etiquettes: [...new Set([...l.etiquettes, ...(relu.etiquettes ?? [])])] } : l));
    refermer(cle);
    setEtat({ cle });
    surEnregistrement?.();
    return true;
  };

  // Base sans les colonnes de la fiche : le serveur refuse toute écriture, l'écran ne propose donc rien à modifier
  const fige = client?.complete === false;
  const titre = client ? [client.prenom, client.nom].filter(Boolean).join(" ") || nom : nom;
  const cadre = (cle: Cle) => ({
    cle, ouvert: !!ouverts[cle], envoi: envoi === cle, occupe: envoi !== null, erreur: etat?.cle === cle ? etat.erreur : undefined, fait: etat?.cle === cle && !etat.erreur,
    modifier: fige ? undefined : () => ouvrir(cle),
  });
  const saisie = (cle: Cle) => ({ cle, envoi: envoi === cle, occupe: envoi !== null, ecrire, annuler: () => refermer(cle), signaler });
  const nombre = client?.reservations_total ?? client?.reservations?.length ?? 0;
  const horsPlan = client?.tables_hors_plan ?? [];

  return (
    <>
      <Fenetre nom={`Fiche client : ${nom}`} titre={titre} largeur={880} grande fermer={quitter} sousTitre={afficherTelephone(telephone)}
        actions={
          <span style={{ display: "flex", gap: 6, flex: "none" }}>
            <a href={`tel:${telephone}`} aria-label={`Appeler ${titre}`} style={{ ...BTN, borderRadius: 10, textDecoration: "none", minHeight: 44, boxSizing: "border-box", display: "inline-flex", alignItems: "center" }}>Appeler</a>
            <button type="button" aria-label="Fermer la fiche" style={{ ...BTN, minHeight: 44, minWidth: 44, fontSize: 20, lineHeight: 1, padding: 0 }} onClick={quitter}>×</button>
          </span>
        }
        pied={
          <>
            {enAttente && <span role="status" style={{ flex: "1 1 200px", color: ATTENTION, fontSize: 13, fontWeight: 600 }}>Un changement n&apos;est pas encore enregistré.</span>}
            {client && nouvelleReservation
              ? <button type="button" style={{ ...PRINCIPAL, minHeight: 48, flex: "1 1 220px", maxWidth: 420, fontSize: 15 }} onClick={() => { if (peutQuitter()) nouvelleReservation(client); }}>Nouvelle réservation</button>
              : <button type="button" style={{ ...BTN, minHeight: 44 }} onClick={quitter}>Fermer</button>}
          </>
        }>
        {lue === undefined && <div role="status" style={{ color: MUTED, fontSize: 13, textAlign: "center", padding: 24 }}>Chargement…</div>}
        {lue === "panne" && <div role="alert" style={message(MAUVAIS)}>La fiche du client n&apos;a pas pu être lue. Fermez et réessayez.</div>}
        {lecture && !client && <div style={message(MUTED)}>Aucune fiche client pour ce numéro : c&apos;est sa première réservation notée avec ce numéro, ou la fiche n&apos;existe pas encore.</div>}
        {lecture && client && (
          <div>
            <div style={{ display: "grid", gap: 10 }}>
              {(client.bloque || client.absence || client.absence_importee || client.frequence || lecture.niveaux.length > 0) && (
                <div style={RANGEE}>
                  <TagStatut niveaux={lecture.niveaux} venues={client.visites} />
                  <TagFrequence frequence={client.frequence} />
                  <TagAbsence absence={client.absence} />
                  {client.bloque && <span style={{ ...pastille(MAUVAIS), fontSize: 12.5 }}>Client bloqué</span>}
                  {client.absence_importee && <span style={{ ...pastille(ATTENTION), fontSize: 12.5 }}>Déjà pas venu (ancien outil)</span>}
                </div>
              )}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 8 }}>
                <Compteur libelle="Venues" valeur={client.visites} sous={(client.visites_importees ?? 0) > 0 ? `dont ${client.visites_importees} avant le cahier` : ""} couleur={client.visites > 0 ? BON : SOMBRE} />
                <Compteur libelle="Annulations" valeur={client.annulations ?? 0} sous="dans le cahier" couleur={SOMBRE} />
                <Compteur libelle="Pas venu" valeur={client.absences} sous="dans le cahier" couleur={client.absences > 0 ? MAUVAIS : SOMBRE} />
              </div>
              {client.derniere && <span style={{ ...AIDE, fontSize: 13 }}>Dernière visite le {jourCourt(client.derniere)}</span>}
            </div>

            {/* Les onglets restent en haut quand la fiche défile */}
            <div role="tablist" aria-label="Fiche du client" style={{ position: "sticky", top: -18, zIndex: 2, display: "flex", background: "#f7f3ec", borderBottom: `1px solid ${BORD}`, margin: "8px 0 14px", paddingTop: 6 }}>
              {ONGLETS.map((o) => (
                <button key={o} type="button" role="tab" className="barre-sous-categorie" id={`${idOnglets}-${o}`} aria-controls={`${idOnglets}-${o}-page`} aria-selected={onglet === o} tabIndex={onglet === o ? 0 : -1} onClick={() => setOnglet(o)}
                  onKeyDown={(e) => {
                    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
                    const autre = o === "details" ? "reservations" : "details";
                    setOnglet(autre); document.getElementById(`${idOnglets}-${autre}`)?.focus();
                  }}
                  style={{ flex: 1, minHeight: 46, border: "none", borderBottom: `3px solid ${onglet === o ? ACCENT : "transparent"}`, background: "transparent", fontFamily: "inherit", fontSize: 14.5, fontWeight: onglet === o ? 700 : 500, color: onglet === o ? SOMBRE : MUTED, cursor: "pointer" }}>
                  {LIBELLE_ONGLET[o]}{o === "reservations" && nombre > 0 ? ` (${nombre})` : ""}
                </button>
              ))}
            </div>

            {/* L'onglet caché reste en place : une saisie en cours n'est pas perdue en allant voir les réservations */}
            <div role="tabpanel" id={`${idOnglets}-details-page`} aria-labelledby={`${idOnglets}-details`} style={{ display: onglet === "details" ? "grid" : "none", gap: 12 }}>
              {fige && <div style={message(ATTENTION)}>La fiche ne peut pas encore être modifiée ici : une mise à jour de la base de données n&apos;est pas appliquée.</div>}
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 340px), 1fr))", gap: 12, alignItems: "start" }}>
                <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 12 }}>
                  <CadreFiche {...cadre("etiquettes")} ouvert={false} titre="Étiquettes" refBouton={boutonEtiquettes}>
                    {(client.etiquettes ?? []).length > 0 ? <div style={RANGEE}><ListeEtiquettes catalogue={lecture.catalogue} noms={client.etiquettes ?? []} /></div> : !client.etiquettes_masquees && <Vide>Aucune étiquette.</Vide>}
                    {client.etiquettes_masquees && <div style={{ color: SOMBRE, fontSize: 13.5, fontWeight: 600, marginTop: (client.etiquettes ?? []).length > 0 ? 8 : 0 }}>{ETIQUETTES_MASQUEES}</div>}
                  </CadreFiche>

                  {client.preferences === false ? (
                    <>
                      <CadreFiche titre="Tables préférées"><Vide>Bientôt disponible.</Vide></CadreFiche>
                      <CadreFiche titre="Plats habituels"><Vide>Bientôt disponible.</Vide></CadreFiche>
                    </>
                  ) : (
                    <>
                      <CadreFiche {...cadre("tables")} titre="Tables préférées" saisie={<SaisieTables {...saisie("tables")} client={client} salles={lecture.salles} />}>
                        {(client.tables_preferees ?? []).length === 0 ? <Vide>Aucune table préférée.</Vide> : (
                          <ol style={{ listStyle: "none", margin: 0, padding: 0, ...RANGEE, gap: 8 }}>
                            {(client.tables_preferees ?? []).map((t, i) => {
                              const hors = horsPlan.includes(t);
                              return <li key={t} style={{ border: `1px solid ${BORD}`, borderRadius: 10, padding: "6px 12px", fontSize: 14, color: hors ? MUTED : SOMBRE }}><span style={{ color: MUTED }}>{i + 1}.</span> <b>{t}</b>{hors ? " (plus dans le plan)" : ""}</li>;
                            })}
                          </ol>
                        )}
                      </CadreFiche>
                      <CadreFiche {...cadre("plats")} titre="Plats habituels" saisie={<SaisiePlats {...saisie("plats")} client={client} />}>
                        {(client.plats_habituels ?? []).length === 0 ? <Vide>Aucun plat habituel.</Vide> : <ListePlats plats={client.plats_habituels ?? []} carteLue={client.carte_lue} />}
                      </CadreFiche>
                    </>
                  )}

                  <CadreFiche {...cadre("note")} titre="Note" saisie={<SaisieNote {...saisie("note")} client={client} />}>
                    {client.notes ? <div style={{ fontSize: 14, lineHeight: 1.45, whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{client.notes}</div> : <Vide>Aucune note.</Vide>}
                  </CadreFiche>
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 12 }}>
                  <CadreFiche {...cadre("coordonnees")} titre="Coordonnées" saisie={<SaisieCoordonnees {...saisie("coordonnees")} client={client} />}>
                    <Info libelle="Civilité" valeur={client.civilite ? LIBELLE_CIVILITE[client.civilite as CiviliteResa] ?? client.civilite : null} />
                    <Info libelle="Prénom" valeur={client.prenom} />
                    <Info libelle="Nom" valeur={client.nom} />
                    <Info libelle="Téléphone" valeur={afficherTelephone(client.telephone)} />
                    <Info libelle="E-mail" valeur={client.email} />
                    <Info libelle="Langue" valeur={nomLangue(client.langue)} dernier />
                  </CadreFiche>

                  <CadreFiche {...cadre("accords")} titre="Accords" saisie={<SaisieAccords {...saisie("accords")} client={client} />}>
                    <Info libelle="E-mails d'information" valeur={accordEnClair(client.optin_email, client.optin_email_le)} />
                    <Info libelle="SMS d'information" valeur={accordEnClair(client.optin_sms, client.optin_sms_le)} dernier />
                  </CadreFiche>

                  {lecture.reserve && (
                    <CadreFiche {...cadre("bloque")} titre="Client bloqué" libelleBouton={client.bloque ? "Débloquer" : "Bloquer"}
                      saisie={
                        <div role="group" aria-label={client.bloque ? "Débloquer ce client" : "Bloquer ce client"} style={{ display: "grid", gap: 10 }}>
                          <span style={{ fontSize: 14, lineHeight: 1.45 }}>{client.bloque ? "Débloquer ce client ? Le cahier ne préviendra plus quand ce numéro réserve." : "Bloquer ce client ? Le cahier préviendra à chaque réservation prise avec son numéro. La réservation reste possible."}</span>
                          <span style={{ ...RANGEE, justifyContent: "flex-end" }}>
                            <button type="button" style={{ ...BTN, minHeight: 44 }} disabled={envoi !== null} onClick={() => refermer("bloque")}>Non, ne rien changer</button>
                            <button type="button" style={{ ...plein(client.bloque ? SOMBRE : MAUVAIS), minHeight: 44 }} disabled={envoi !== null} onClick={() => void ecrire("bloque", { bloque: !client.bloque })}>{client.bloque ? "Oui, débloquer" : "Oui, bloquer"}</button>
                          </span>
                        </div>
                      }>
                      <span style={{ fontSize: 14, fontWeight: 600, color: client.bloque ? MAUVAIS : SOMBRE }}>{client.bloque ? "Oui" : "Non"}</span>
                    </CadreFiche>
                  )}

                  {lecture.effacer && (
                    <CadreFiche {...cadre("effacer")} titre="Effacer ce client" libelleBouton="Effacer"
                      saisie={
                        <div role="group" aria-label="Effacer ce client" style={{ display: "grid", gap: 10 }}>
                          <span style={{ fontSize: 14, lineHeight: 1.45 }}>Effacer {titre} ? Sa fiche disparaît, et ses réservations passées restent au cahier sans nom, sans numéro, sans adresse et sans note. Cela ne se défait pas.</span>
                          <span style={{ ...RANGEE, justifyContent: "flex-end" }}>
                            <button type="button" style={{ ...BTN, minHeight: 44 }} disabled={envoi !== null} onClick={() => refermer("effacer")}>Non, ne rien effacer</button>
                            <button type="button" style={{ ...plein(MAUVAIS), minHeight: 44 }} disabled={envoi !== null} onClick={() => void effacer()}>{envoi === "effacer" ? "Effacement…" : "Oui, effacer"}</button>
                          </span>
                        </div>
                      }>
                      <span style={{ fontSize: 13, color: MUTED, lineHeight: 1.45 }}>À la demande du client seulement. Refusé s&apos;il a une réservation à venir.</span>
                    </CadreFiche>
                  )}
                </div>
              </div>
            </div>

            <div role="tabpanel" id={`${idOnglets}-reservations-page`} aria-labelledby={`${idOnglets}-reservations`} style={{ display: onglet === "reservations" ? "block" : "none" }}>
              <Reservations client={client} total={nombre} />
            </div>
          </div>
        )}
      </Fenetre>
      {lecture && client && ouverts.etiquettes && (
        <SelecteurEtiquettes qui={titre} catalogue={lecture.catalogue} utilisees={lecture.etiquettes} depart={client.etiquettes ?? []} libre={lecture.reserve} bouton="Enregistrer"
          envoi={envoi === "etiquettes"} erreur={etat?.cle === "etiquettes" ? etat.erreur : null}
          valider={(etiquettes) => { void ecrire("etiquettes", { etiquettes, etiquettes_depart: client.etiquettes ?? [] }).then((ok) => { if (ok) boutonEtiquettes.current?.focus(); }); }}
          fermer={() => { refermer("etiquettes"); boutonEtiquettes.current?.focus(); }} />
      )}
    </>
  );
}

const Vide = ({ children }: { children: ReactNode }) => <span style={{ color: MUTED, fontSize: 13.5 }}>{children}</span>;

function Compteur({ libelle, valeur, sous, couleur }: { libelle: string; valeur: number; sous: string; couleur: string }) {
  return (
    <section aria-label={`${libelle} : ${valeur}${sous ? `, ${sous}` : ""}`} style={{ ...CADRE, padding: "10px 12px", minWidth: 0 }}>
      <div style={{ fontSize: 12.5, fontWeight: 600, color: MUTED }}>{libelle}</div>
      <div style={{ fontFamily: OSWALD, fontWeight: 700, fontSize: 26, lineHeight: 1.15, color: couleur, fontVariantNumeric: "tabular-nums" }}>{valeur.toLocaleString("fr-FR")}</div>
      <div style={{ fontSize: 11.5, color: MUTED, lineHeight: 1.3, minHeight: 15 }}>{sous}</div>
    </section>
  );
}

/** Une information : son libellé à gauche, sa valeur à droite */
function Info({ libelle, valeur, dernier = false }: { libelle: string; valeur: string | null | undefined; dernier?: boolean }) {
  return (
    <div style={{ display: "flex", justifyContent: "space-between", gap: 14, padding: "9px 0", fontSize: 14, borderBottom: dernier ? "none" : `1px solid ${BORD_LIGNE}` }}>
      <span style={{ color: MUTED, flex: "none", maxWidth: "50%" }}>{libelle}</span>
      <span style={{ textAlign: "right", minWidth: 0, overflowWrap: "anywhere", fontWeight: valeur ? 600 : 400, color: valeur ? SOMBRE : MUTED }}>{valeur || "Non précisé"}</span>
    </div>
  );
}

/** Un cadre de la fiche : son titre, son bouton « Modifier », et la lecture ou la saisie */
function CadreFiche({ titre, ouvert = false, saisie, modifier, libelleBouton = "Modifier", fait = false, erreur, refBouton, children }: {
  titre: string; ouvert?: boolean; saisie?: ReactNode; modifier?: () => void; libelleBouton?: string; fait?: boolean; erreur?: string; refBouton?: React.Ref<HTMLButtonElement>; children: ReactNode;
  cle?: Cle; envoi?: boolean; occupe?: boolean;
}) {
  const cadre = useRef<HTMLElement>(null), avant = useRef(ouvert);
  const idTitre = useId();
  // Le bouton actionné disparaît en passant de la lecture à la saisie : le clavier reste dans le cadre
  useEffect(() => {
    if (avant.current === ouvert) return;
    avant.current = ouvert;
    cadre.current?.focus({ preventScroll: true });
    // Refermé depuis le bas d'une longue saisie, le cadre serait au-dessus de l'écran, avec sa mention « Enregistré »
    if (!ouvert) cadre.current?.scrollIntoView({ block: "nearest" });
  }, [ouvert]);
  return (
    <section ref={cadre} tabIndex={-1} aria-labelledby={idTitre} style={{ ...CADRE, overflow: ouvert ? "visible" : "hidden", outline: "none", minWidth: 0, scrollMarginTop: 60, ...(ouvert ? surligne(ACCENT) : {}) }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 10px 8px 16px", minHeight: 44, borderBottom: `1px solid ${BORD_LIGNE}` }}>
        <h3 id={idTitre} style={{ flex: 1, minWidth: 0, fontFamily: OSWALD, fontWeight: 700, fontSize: 15, textTransform: "uppercase", letterSpacing: ".04em", color: SOMBRE, margin: 0 }}>{titre}</h3>
        {fait && !ouvert && <span role="status" style={pastille(BON)}>Enregistré</span>}
        {!ouvert && modifier && <button ref={refBouton} type="button" aria-label={`${libelleBouton} : ${titre}`} style={{ ...BTN, minHeight: 40 }} onClick={modifier}>{libelleBouton}</button>}
      </div>
      {/* En colonne (et non en grille) pendant la saisie : les boutons du bas peuvent alors rester en vue */}
      <div style={{ padding: "12px 16px 14px", display: ouvert ? "flex" : "block", flexDirection: "column", gap: 12, minWidth: 0 }}>
        {ouvert ? saisie : children}
        {ouvert && erreur && <div role="alert" style={message(MAUVAIS)}>{erreur}</div>}
      </div>
    </section>
  );
}

/* ── Les saisies, une par cadre ────────────────────────── */
// La fiche est relue dès qu'un autre cadre s'enregistre. Chaque saisie se compare donc à la fiche telle qu'elle était à
// SON ouverture (`depart`), et non à la fiche relue : un champ que personne n'a touché ne repart jamais au serveur.

type PropsSaisie = { cle: Cle; envoi: boolean; occupe: boolean; ecrire: Ecrire; annuler: () => void; signaler: (cle: Cle, modifie: boolean) => void; client: ClientConnu };

/** Les deux boutons d'une saisie ; dit aussi à la fiche si quelque chose attend d'être enregistré */
function Boutons({ cle, envoi, occupe, annuler, signaler, modifie, pret = modifie, enregistrer }: Omit<PropsSaisie, "ecrire" | "client"> & { modifie: boolean; /** Il y a de quoi enregistrer (vrai aussi pour un ménage que la personne n'a pas saisi) */ pret?: boolean; enregistrer: () => void }) {
  useEffect(() => { signaler(cle, modifie); }, [cle, modifie, signaler]);
  const actif = pret && !occupe;
  return (
    // Toujours en vue au bas de la fenêtre, même au milieu d'un long choix de tables
    <div style={{ position: "sticky", bottom: -18, zIndex: 1, background: teinte(ACCENT), borderTop: `1px solid ${BORD_LIGNE}`, padding: "10px 0 12px", marginBottom: -12, display: "flex", gap: 8, justifyContent: "flex-end", flexWrap: "wrap" }}>
      <button type="button" style={{ ...BTN, minHeight: 44 }} disabled={envoi} onClick={annuler}>Annuler</button>
      <button type="button" style={{ ...PRINCIPAL, minHeight: 44, opacity: actif ? 1 : 0.5 }} disabled={!actif} onClick={enregistrer}>{envoi ? "Enregistrement…" : "Enregistrer"}</button>
    </div>
  );
}

function SaisieNote({ client, ...p }: PropsSaisie) {
  const [depart] = useState(client.notes ?? "");
  const [note, setNote] = useState(depart);
  return (
    <>
      <textarea value={note} maxLength={BORNES.note} onChange={(e) => setNote(e.target.value)} rows={4} aria-label="Note sur le client" placeholder="Ce qu'il est bon de savoir pour ses prochaines venues" style={{ ...LARGE, height: "auto", resize: "vertical" }} />
      <Boutons {...p} modifie={note.trim() !== depart.trim()} enregistrer={() => void p.ecrire(p.cle, { notes: note })} />
    </>
  );
}

function SaisieCoordonnees({ client, ...p }: PropsSaisie) {
  const [depart] = useState(() => ({ civilite: (CIVILITES as string[]).includes(client.civilite ?? "") ? (client.civilite as CiviliteResa) : null, prenom: client.prenom ?? "", nom: client.nom ?? "", email: client.email ?? "", langue: client.langue ?? "" }));
  const [s, setS] = useState(depart);
  // Seuls les champs changés partent au serveur
  const corps: Record<string, unknown> = {};
  if (s.civilite !== depart.civilite) corps.civilite = s.civilite;
  if (s.prenom.trim() !== depart.prenom.trim()) corps.prenom = s.prenom;
  if (s.nom.trim() !== depart.nom.trim()) corps.nom = s.nom;
  const adresse = !memeAdresse(s.email, depart.email);
  if (adresse) corps.email = s.email;
  if (s.langue !== depart.langue) corps.langue = s.langue || null;
  const sansNom = !s.nom.trim(), change = Object.keys(corps).length > 0;
  return (
    <>
      <div role="group" aria-label="Civilité">
        <span style={ETIQUETTE}>Civilité</span>
        <div style={RANGEE}>{CIVILITES.map((c) => <button key={c} type="button" aria-pressed={s.civilite === c} style={CHOIX(s.civilite === c)} onClick={() => setS({ ...s, civilite: s.civilite === c ? null : c })}>{LIBELLE_CIVILITE[c]}</button>)}</div>
      </div>
      <label><span style={ETIQUETTE}>Prénom</span><input type="text" value={s.prenom} maxLength={BORNES.prenom} onChange={(e) => setS({ ...s, prenom: e.target.value })} autoComplete="off" style={LARGE} /></label>
      <label><span style={ETIQUETTE}>Nom (obligatoire)</span><input type="text" value={s.nom} maxLength={BORNES.nom} aria-required="true" aria-invalid={sansNom} onChange={(e) => setS({ ...s, nom: e.target.value })} autoComplete="off" style={LARGE} /></label>
      {sansNom && <span style={{ ...AIDE, color: MAUVAIS }}>Le nom est obligatoire.</span>}
      <label><span style={ETIQUETTE}>E-mail</span><input type="email" inputMode="email" value={s.email} maxLength={BORNES.email} onChange={(e) => setS({ ...s, email: e.target.value })} autoComplete="off" style={LARGE} /></label>
      {adresse && client.optin_email && <span style={{ ...AIDE, color: ATTENTION }}>L&apos;adresse change : l&apos;accord pour les e-mails valait pour l&apos;ancienne, il tombera. Si le client le redonne, notez-le ensuite dans « Accords ».</span>}
      <label><span style={ETIQUETTE}>Langue</span>
        <select value={s.langue} onChange={(e) => setS({ ...s, langue: e.target.value })} style={LARGE}>
          <option value="">Non précisée</option>
          {depart.langue && !LANGUES_FICHE.some((l) => l.code === depart.langue) && <option value={depart.langue}>{nomLangue(depart.langue)}</option>}
          {LANGUES_FICHE.map((l) => <option key={l.code} value={l.code}>{l.nom}</option>)}
        </select>
      </label>
      <span style={AIDE}>Le numéro de téléphone ne se change pas ici : c&apos;est lui qui désigne la fiche.</span>
      <Boutons {...p} modifie={change} pret={change && !sansNom} enregistrer={() => void p.ecrire(p.cle, corps)} />
    </>
  );
}

function SaisieAccords({ client, ...p }: PropsSaisie) {
  const avant = { email: client.optin_email === true, sms: client.optin_sms === true };
  // Seulement ce que la personne a touché ; le reste suit la fiche. L'accord valait pour une adresse : si elle change
  // (cadre « Coordonnées »), l'accord e-mail n'est plus touché, et se redonne s'il le faut.
  const [touche, setTouche] = useState<{ email?: boolean; sms?: boolean }>({});
  const [adresse, setAdresse] = useState(client.email);
  if (adresse !== client.email) { setAdresse(client.email); if (!memeAdresse(adresse, client.email)) setTouche((t) => ({ ...t, email: undefined })); }
  const s = { email: touche.email ?? avant.email, sms: touche.sms ?? avant.sms };
  const sansAdresse = !client.email;
  const corps: Record<string, unknown> = {};
  if (s.email !== avant.email) corps.optin_email = s.email;
  if (s.sms !== avant.sms) corps.optin_sms = s.sms;
  const ligne = (nom: string, valeur: boolean, choisir: (v: boolean) => void, aide: string, bloque = false) => (
    <div role="group" aria-label={nom}>
      <span style={ETIQUETTE}>{nom}</span>
      <div style={RANGEE}>
        <button type="button" aria-pressed={valeur} disabled={bloque} style={{ ...CHOIX(valeur), opacity: bloque ? 0.5 : 1 }} onClick={() => choisir(true)}>Oui</button>
        <button type="button" aria-pressed={!valeur} style={CHOIX(!valeur)} onClick={() => choisir(false)}>Non</button>
      </div>
      <div style={{ ...AIDE, marginTop: 4 }}>{aide}</div>
    </div>
  );
  return (
    <>
      {ligne("E-mails d'information", s.email, (email) => setTouche((t) => ({ ...t, email })),
        sansAdresse ? "Il faut d'abord une adresse e-mail dans les coordonnées." : s.email ? (avant.email ? accordEnClair(true, client.optin_email_le) : "L'accord sera noté à la date d'aujourd'hui.") : "Sans accord, aucun e-mail d'information pour ce client.", sansAdresse)}
      {ligne("SMS d'information", s.sms, (sms) => setTouche((t) => ({ ...t, sms })),
        s.sms ? (avant.sms ? accordEnClair(true, client.optin_sms_le) : "L'accord sera noté à la date d'aujourd'hui.") : "Sans accord, aucun SMS d'information pour ce client.")}
      <Boutons {...p} modifie={Object.keys(corps).length > 0} enregistrer={() => void p.ecrire(p.cle, corps)} />
    </>
  );
}

function SaisieTables({ client, salles, ...p }: PropsSaisie & { salles: SalleChoix[] | null }) {
  const [horsPlan] = useState(client.tables_hors_plan ?? []);
  const [depart] = useState(() => (client.tables_preferees ?? []).filter((t) => !horsPlan.includes(t)));
  const [tables, setTables] = useState<string[]>(depart);
  const modifie = !pareil(tables, depart);
  return (
    <>
      <ChoixTables salles={salles} choisies={tables} changer={setTables} horsPlan={horsPlan} />
      <Boutons {...p} modifie={modifie} pret={modifie || horsPlan.length > 0} enregistrer={() => void p.ecrire(p.cle, { tables_preferees: tables })} />
    </>
  );
}

function SaisiePlats({ client, ...p }: PropsSaisie) {
  const [depart] = useState<PlatHabituelLu[]>(client.plats_habituels ?? []);
  const [plats, setPlats] = useState(depart);
  const envoyes = (liste: readonly PlatHabituelLu[]) => liste.map((x) => { const note = (x.note ?? "").replace(/\s+/g, " ").trim(); return { id: x.id, ...(note ? { note } : {}) }; });
  return (
    <>
      <ChoixPlats choisis={plats} changer={setPlats} />
      <Boutons {...p} modifie={!pareil(envoyes(plats), envoyes(depart))} enregistrer={() => void p.ecrire(p.cle, { plats_habituels: envoyes(plats) })} />
    </>
  );
}

/* ── L'onglet « Réservations » ─────────────────────────── */

const JOUR_PRISE = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "long", year: "numeric" });
type Passee = NonNullable<ClientConnu["reservations"]>[number];
/** « Prise le 22 décembre 2026 par Léa », « … en ligne » ; null quand la base ne dit ni quand ni par qui */
function prise(r: Passee): string | null {
  const d = r.created_at ? new Date(r.created_at) : null, le = d && !Number.isNaN(d.getTime()) ? ` le ${JOUR_PRISE.format(d)}` : "";
  const par = r.origine === "en_ligne" ? " en ligne" : r.pris_par ? ` par ${r.pris_par}` : "";
  return le || par ? `Prise${le}${par}` : null;
}

function Reservations({ client, total }: { client: ClientConnu; total: number }) {
  const liste = client.reservations ?? [], avant = client.visites_importees ?? 0;
  return (
    <div style={{ display: "grid", gap: 10 }}>
      {liste.length === 0 && <div style={message(MUTED)}>Aucune réservation notée dans le cahier.</div>}
      <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 340px), 1fr))", gap: 10 }}>
        {liste.map((r, i) => {
          const statut = r.statut as StatutResa, couleur = COULEUR_STATUT[statut] ?? SOMBRE, note = prise(r);
          const ou = [ouEnBref(r.zone as ZoneResa | null, r.table_label), r.table_label ? null : "sans table"].filter(Boolean).join(", ");
          return (
            <li key={`${r.jour}-${r.heure}-${i}`} style={{ ...CADRE, ...surligne(couleur), padding: "12px 14px", display: "grid", gap: 4, minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10 }}>
                <b style={{ fontSize: 14.5 }}>{jourCourt(r.jour)}</b>
                <span style={{ ...pastille(couleur), flex: "none" }}>{LIBELLE_STATUT[statut] ?? r.statut}</span>
              </div>
              <div style={{ fontSize: 14 }}>{r.heure} · {r.couverts} couvert{r.couverts > 1 ? "s" : ""} · {ou}</div>
              {note && <div style={AIDE}>{note}</div>}
            </li>
          );
        })}
      </ul>
      {total > liste.length && <div style={AIDE}>Les {liste.length} plus récentes, sur {total}.</div>}
      {avant > 0 && <div style={AIDE}>{avant > 1 ? `Ses ${avant} venues` : "Sa venue"} d&apos;avant le cahier {avant > 1 ? "sont comptées" : "est comptée"}, sans le détail.</div>}
    </div>
  );
}
