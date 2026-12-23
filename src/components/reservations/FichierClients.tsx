"use client";

import React, { useCallback, useEffect, useId, useRef, useState, type CSSProperties } from "react";
import Link from "next/link";
import { ATTENTION, BON, BTN, CADRE, CHAMP, MAUVAIS, MUTED, SOMBRE, TD, TH, filtre as pilule, h1, liseret, pastille } from "@/components/ui/charte";
import { CelluleProduit, TableauMobile } from "@/components/ui/TableauMobile";
import { EtatVide } from "@/components/ui/EtatVide";
import { useBureau, useLargeurMin } from "@/hooks/useBureau";
import { useEtablissement } from "@/lib/EtablissementContext";
import { fetchApi } from "@/lib/fetchApi";
import { CIVILITES, LIBELLE_CIVILITE, afficherTelephone, normaliserTelephone, type CiviliteResa } from "@/lib/reservations";
import { BORNES, venuesEnClair } from "@/lib/reservationsImport";
import { cleEtiquette } from "@/lib/reservationsEchanges";
import { ERREUR_TELEPHONE, FILTRES_FICHIER, LANGUES_FICHE, LIBELLE_FILTRE, RECHERCHE_MAX, SEUIL_HABITUE, nombrePages, type FiltreFichier, type LigneFichier } from "@/lib/reservationsFichier";
import { FicheClientCahier } from "@/components/reservations/FicheClientCahier";
import { ETIQUETTE, Fenetre, PRINCIPAL, jourCourt, lireErreur, message } from "@/components/reservations/commun";

/**
 * Le fichier clients du cahier (23/12/2026), pour les managers et la direction : le nombre de fiches, une recherche
 * (nom, prénom, numéro, e-mail), quatre filtres, la liste par pages de 50 et la création d'une fiche hors réservation.
 * Le fichier n'est jamais chargé en entier : chaque page est demandée à /api/reservations/clients/liste, et ce qui est
 * cherché part dans le corps de la demande, pas dans l'adresse. Une ligne ouvre la fiche modifiable (FicheClientCahier).
 * Ni export, ni sélection en masse, ni suppression.
 */
type Lue = { cle: string; clients: LigneFichier[]; total: number; page: number; aide: string | null; habituesIncomplets: boolean; venuesIncompletes: boolean };
type Ouverte = { id: string; telephone: string; nom: string };
/** Pause de frappe avant de chercher */
const PAUSE_MS = 350;
const nombre = (n: number) => n.toLocaleString("fr-FR");
const nomDe = (c: { nom: string; prenom: string | null }) => [c.nom, c.prenom].filter(Boolean).join(" ") || "Sans nom";
/** Un bouton qui a l'air du texte de la ligne : c'est lui que le clavier atteint */
const NOM_BOUTON: CSSProperties = { border: "none", background: "transparent", padding: 0, margin: 0, font: "inherit", fontWeight: 600, color: SOMBRE, cursor: "pointer", textAlign: "left", maxWidth: "100%", overflowWrap: "anywhere" };
const ETIQUETTES_MONTREES = 3;
/** En dessous, la barre latérale et les marges ne laissent pas la place des sept colonnes : la liste passe en cartes (iPad couché compris) */
const LARGEUR_TABLEAU = 1300;

export function FichierClients() {
  const bureau = useBureau(), large = useLargeurMin(LARGEUR_TABLEAU);
  const { current: etab, isGroupView } = useEtablissement();
  const etabId = etab?.id ?? null, piccola = (etab?.slug ?? "").includes("piccola");
  const [saisie, setSaisie] = useState("");
  const [recherche, setRecherche] = useState("");
  const [filtre, setFiltre] = useState<FiltreFichier>("tous");
  const [page, setPage] = useState(1);
  const [tour, setTour] = useState(0);
  const [lue, setLue] = useState<Lue | null>(null);
  const [panne, setPanne] = useState<{ cle: string; message: string } | null>(null);
  const [ouverte, setOuverte] = useState<Ouverte | null>(null);
  const [creation, setCreation] = useState(false);
  const [fait, setFait] = useState<string | null>(null);
  const retour = useRef<HTMLElement | null>(null);
  const idRecherche = useId();

  // La recherche part après une courte pause de frappe, et revient à la première page
  useEffect(() => {
    const t = window.setTimeout(() => { setRecherche(saisie.trim()); setPage(1); }, PAUSE_MS);
    return () => window.clearTimeout(t);
  }, [saisie]);

  const cle = `${etabId ?? ""}|${filtre}|${page}|${tour}|${recherche}`;
  useEffect(() => {
    if (!etabId || piccola || isGroupView) return;
    let annule = false;
    (async () => {
      const res = await fetchApi("/api/reservations/clients/liste", { method: "POST", headers: { "Content-Type": "application/json", "x-etablissement-id": etabId }, body: JSON.stringify({ recherche, filtre, page }) }).catch(() => null);
      const j = res ? ((await res.json().catch(() => null)) as { clients?: LigneFichier[]; total?: number; page?: number; aide?: string; habituesIncomplets?: boolean; venuesIncompletes?: boolean; error?: string } | null) : null;
      if (annule) return;
      if (!res || !res.ok || !j || !Array.isArray(j.clients)) { setPanne({ cle, message: j?.error ?? "Connexion perdue : le fichier clients n'a pas pu être lu." }); return; }
      setPanne(null);
      setLue({ cle, clients: j.clients, total: Number(j.total) || 0, page: Number(j.page) || 1, aide: j.aide ?? null, habituesIncomplets: j.habituesIncomplets === true, venuesIncompletes: j.venuesIncompletes === true });
    })();
    return () => { annule = true; };
  }, [cle, etabId, piccola, isGroupView, recherche, filtre, page]);

  const fermerFiche = useCallback(() => { setOuverte(null); retour.current?.focus(); }, []);
  const relire = useCallback(() => setTour((t) => t + 1), []);
  const ouvrir = (c: Ouverte, el?: HTMLElement | null) => { retour.current = el ?? null; setFait(null); setOuverte(c); };
  const choisirFiltre = (f: FiltreFichier) => { setFiltre(f); setPage(1); };

  const marge = bureau ? "18px 28px 80px" : "12px 14px 80px";
  const cadrePage: CSSProperties = { maxWidth: 1100, margin: "0 auto", padding: marge };
  const tete = (
    <div style={{ marginBottom: 16 }}>
      <Link href="/reservations" style={{ fontSize: 13, color: MUTED, textDecoration: "none" }}>‹ Cahier de réservations</Link>
      <h1 style={{ ...h1(bureau), marginTop: 8 }}>Fichier clients</h1>
    </div>
  );
  if (isGroupView || !etab || !etabId) return <div style={cadrePage}>{tete}<EtatVide titre="Choisissez un établissement" texte="Le fichier clients se tient par restaurant." /></div>;
  if (piccola) return <div style={cadrePage}>{tete}<EtatVide titre="Cahier ouvert à Bello Mio" texte="Les réservations de Piccola Mia ne sont pas encore tenues ici." /></div>;

  // La liste montrée reste celle de la dernière lecture de cet établissement pendant qu'une autre arrive
  const montree = lue && lue.cle.startsWith(`${etabId}|`) ? lue : null;
  const enPanne = panne && panne.cle === cle ? panne.message : null;
  const chargement = !enPanne && (!montree || montree.cle !== cle);
  const cherche = recherche !== "" || filtre !== "tous";
  const pages = montree ? nombrePages(montree.total) : 1;
  const compte = !montree ? "" : montree.aide ? "" : `${nombre(montree.total)} client${montree.total > 1 ? "s" : ""}${cherche ? ` trouvé${montree.total > 1 ? "s" : ""}` : ""}`;

  const pastilles = (c: LigneFichier) => (
    <>
      {c.bloque && <span style={pastille(MAUVAIS)}>Bloqué</span>}
      {c.deja_absent && <span style={pastille(ATTENTION)}>Déjà pas venu</span>}
      {c.etiquettes.slice(0, ETIQUETTES_MONTREES).map((e) => <span key={e} style={{ ...pastille(SOMBRE), whiteSpace: "normal" }}>{e}</span>)}
      {c.etiquettes.length > ETIQUETTES_MONTREES && <span style={{ color: MUTED, fontSize: 12 }} title={c.etiquettes.slice(ETIQUETTES_MONTREES).join(", ")}>+{c.etiquettes.length - ETIQUETTES_MONTREES}</span>}
    </>
  );
  const couleur = (c: LigneFichier) => (c.bloque ? MAUVAIS : c.deja_absent ? ATTENTION : "transparent");
  const boutonNom = (c: LigneFichier) => (
    <button type="button" style={NOM_BOUTON} aria-label={`Ouvrir la fiche de ${nomDe(c)}`}
      onClick={(e) => { e.stopPropagation(); ouvrir({ id: c.id, telephone: c.telephone, nom: nomDe(c) }, e.currentTarget); }}>{nomDe(c)}</button>
  );
  /** Un clic n'importe où sur la ligne ouvre la fiche ; le clavier passe par le bouton du nom, à qui le clavier revient ensuite */
  const surLigne = (c: LigneFichier) => (e: React.MouseEvent<HTMLTableRowElement>) => ouvrir({ id: c.id, telephone: c.telephone, nom: nomDe(c) }, e.currentTarget.querySelector<HTMLElement>("button"));
  const rangee: CSSProperties = { display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" };

  return (
    <div style={cadrePage}>
      <div style={{ display: "flex", gap: 12, alignItems: "flex-end", justifyContent: "space-between", flexWrap: "wrap", marginBottom: 14 }}>
        <div>
          <Link href="/reservations" style={{ fontSize: 13, color: MUTED, textDecoration: "none" }}>‹ Cahier de réservations</Link>
          <h1 style={{ ...h1(bureau), marginTop: 8 }}>Fichier clients</h1>
          <div role="status" aria-live="polite" style={{ fontSize: 13, color: MUTED, marginTop: 4, minHeight: 19 }}>{compte || (chargement ? "Chargement…" : "")}</div>
        </div>
        <button type="button" style={{ ...PRINCIPAL, minHeight: 40 }} onClick={(e) => { retour.current = e.currentTarget; setFait(null); setCreation(true); }}>Nouveau client</button>
      </div>

      <div style={{ display: "grid", gap: 10, marginBottom: 14 }}>
        <div>
          <label htmlFor={idRecherche} style={ETIQUETTE}>Chercher un client</label>
          <div style={{ display: "flex", gap: 6 }}>
            <input id={idRecherche} type="search" value={saisie} maxLength={RECHERCHE_MAX} onChange={(e) => setSaisie(e.target.value)} autoComplete="off" spellCheck={false} enterKeyHint="search"
              placeholder="Nom, prénom, numéro ou e-mail" style={{ ...CHAMP, flex: 1, maxWidth: 420 }} />
            {saisie && <button type="button" style={BTN} onClick={() => setSaisie("")}>Effacer</button>}
          </div>
        </div>
        <div role="group" aria-label="Filtrer la liste" style={rangee}>
          {FILTRES_FICHIER.map((f) => (
            <button key={f} type="button" aria-pressed={filtre === f} style={pilule(filtre === f)} title={f === "habitues" ? `${SEUIL_HABITUE} venues et plus` : undefined} onClick={() => choisirFiltre(f)}>{LIBELLE_FILTRE[f]}</button>
          ))}
        </div>
      </div>

      {fait && <div role="status" style={{ ...message(BON), marginBottom: 12 }}>{fait}</div>}
      {enPanne && (
        <div role="alert" style={{ ...message(MAUVAIS), display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 12 }}>
          <span style={{ flex: 1, minWidth: 200 }}>{enPanne}</span>
          <button type="button" style={BTN} onClick={relire}>Réessayer</button>
        </div>
      )}
      {montree?.aide && <div style={{ ...message(MUTED), marginBottom: 12 }}>{montree.aide}</div>}
      {montree?.habituesIncomplets && filtre === "habitues" && <div style={{ ...message(ATTENTION), marginBottom: 12 }}>Le cahier porte beaucoup de venues : des habitués récents peuvent manquer dans cette liste.</div>}

      {montree?.venuesIncompletes && <div style={{ ...message(ATTENTION), marginBottom: 12 }}>Les clients de cette page ont beaucoup de réservations : leurs venues les plus anciennes ne sont pas toutes comptées ici. La fiche de chaque client donne le compte exact.</div>}

      {!montree && !enPanne && <div style={{ textAlign: "center", color: MUTED, fontSize: 13, padding: 40 }}>Chargement…</div>}
      {montree && !montree.aide && montree.clients.length === 0 && (
        <div style={CADRE}>
          <EtatVide icone="recherche" titre={cherche ? "Aucun client trouvé" : "Le fichier clients est vide"}
            texte={cherche ? "Vérifiez l'orthographe ou essayez le numéro de téléphone. Si le client n'a pas encore de fiche, créez-la." : "Une fiche se crée à la première réservation prise avec un numéro, ou ici avec « Nouveau client »."} />
        </div>
      )}
      {montree && montree.clients.length > 0 && (
        <div style={{ opacity: chargement ? 0.55 : 1 }} aria-busy={chargement}>
          {large ? (
            <div style={CADRE}>
              <table style={{ borderCollapse: "collapse", width: "100%", tableLayout: "fixed" }}>
                <colgroup><col style={{ width: 6 }} /><col style={{ width: "24%" }} /><col style={{ width: 132 }} /><col /><col style={{ width: 150 }} /><col style={{ width: 138 }} /><col style={{ width: "18%" }} /></colgroup>
                <thead>
                  <tr>
                    <th style={{ ...TH, padding: 0 }} />
                    <th scope="col" style={TH}>Nom et prénom</th><th scope="col" style={TH}>Téléphone</th><th scope="col" style={TH}>E-mail</th>
                    <th scope="col" style={TH}>Venues</th><th scope="col" style={TH}>Dernière visite</th><th scope="col" style={TH}>Étiquettes</th>
                  </tr>
                </thead>
                <tbody>
                  {montree.clients.map((c) => (
                    <tr key={c.id} onClick={surLigne(c)} style={{ cursor: "pointer" }}>
                      <td style={liseret(couleur(c))} />
                      <td style={TD}>{boutonNom(c)}</td>
                      <td style={{ ...TD, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>{afficherTelephone(c.telephone)}</td>
                      <td style={{ ...TD, color: MUTED, overflowWrap: "anywhere" }}>{c.email ?? ""}</td>
                      <td style={{ ...TD, color: c.visites > 0 ? SOMBRE : MUTED }}>{venuesEnClair(c.visites, c.visites_importees)}</td>
                      <td style={{ ...TD, color: MUTED }}>{c.derniere ? jourCourt(c.derniere) : ""}</td>
                      <td style={TD}><span style={rangee}>{pastilles(c)}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <TableauMobile entete={false} colonnes={[{}, { largeur: 96, align: "right" }]}>
              {montree.clients.map((c) => {
                const cellule: CSSProperties = { padding: "9px 10px", borderBottom: "1px solid #ece6db", verticalAlign: "top" };
                return (
                  <tr key={c.id} onClick={surLigne(c)} style={{ cursor: "pointer" }}>
                    <td style={{ padding: 0, background: couleur(c), borderBottom: "1px solid #ece6db" }} />
                    <CelluleProduit style={cellule} titre={boutonNom(c)} droite={<span style={{ color: MUTED, fontSize: 12.5 }}>{c.visites > 0 ? `${c.visites} venue${c.visites > 1 ? "s" : ""}` : "Pas encore venu"}</span>}>
                      <div style={{ color: MUTED, fontSize: 12.5, lineHeight: 1.4, overflowWrap: "anywhere" }}>
                        {[afficherTelephone(c.telephone), c.email, c.derniere ? `venu le ${jourCourt(c.derniere)}` : null].filter(Boolean).join(" · ")}
                      </div>
                      {(c.bloque || c.deja_absent || c.etiquettes.length > 0) && <div style={{ ...rangee, marginTop: 4 }}>{pastilles(c)}</div>}
                    </CelluleProduit>
                  </tr>
                );
              })}
            </TableauMobile>
          )}
          {pages > 1 && (
            <nav aria-label="Pages du fichier clients" style={{ display: "flex", gap: 10, alignItems: "center", justifyContent: "center", flexWrap: "wrap", marginTop: 14 }}>
              <button type="button" style={{ ...BTN, minHeight: 40, opacity: montree.page <= 1 ? 0.5 : 1 }} disabled={montree.page <= 1 || chargement} onClick={() => setPage(montree.page - 1)}>Page précédente</button>
              <span style={{ fontSize: 13, color: MUTED }}>Page {nombre(montree.page)} sur {nombre(pages)}</span>
              <button type="button" style={{ ...BTN, minHeight: 40, opacity: montree.page >= pages ? 0.5 : 1 }} disabled={montree.page >= pages || chargement} onClick={() => setPage(montree.page + 1)}>Page suivante</button>
            </nav>
          )}
        </div>
      )}

      {ouverte && <FicheClientCahier key={ouverte.id} id={ouverte.id} nom={ouverte.nom} telephone={ouverte.telephone} fermer={fermerFiche} surEnregistrement={relire} />}
      {creation && (
        <NouveauClient etabId={etabId}
          fermer={() => { setCreation(false); retour.current?.focus(); }}
          creee={(nom) => {
            // La fiche créée est la plus récemment mise à jour : elle est en tête de la liste sans recherche ni filtre
            setCreation(false); setSaisie(""); setRecherche(""); setFiltre("tous"); setPage(1); relire();
            setFait(`Fiche créée : ${nom}. Elle est en tête de la liste.`);
            retour.current?.focus();
          }}
          ouvrirExistante={(c) => { setCreation(false); setOuverte(c); }} />
      )}
    </div>
  );
}

type SaisieCreation = { civilite: CiviliteResa | null; prenom: string; nom: string; telephone: string; email: string; accordEmail: boolean; accordSms: boolean; langue: string; etiquettes: string[]; notes: string };
const VIDE: SaisieCreation = { civilite: null, prenom: "", nom: "", telephone: "", email: "", accordEmail: false, accordSms: false, langue: "", etiquettes: [], notes: "" };

/** La fenêtre « Nouveau client » : une fiche créée hors réservation. Le serveur recontrôle tout et refuse un numéro déjà connu. */
function NouveauClient({ etabId, fermer, creee, ouvrirExistante }: { etabId: string; fermer: () => void; creee: (nom: string) => void; ouvrirExistante: (c: Ouverte) => void }) {
  const [s, setS] = useState<SaisieCreation>(VIDE);
  const [nouvelle, setNouvelle] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [existant, setExistant] = useState<Ouverte | null>(null);
  const idForm = useId();
  const change = (maj: Partial<SaisieCreation>) => { setS((avant) => ({ ...avant, ...maj })); setErreur(null); if (maj.telephone !== undefined) setExistant(null); };
  const entame = JSON.stringify(s) !== JSON.stringify(VIDE) || nouvelle.trim() !== "";
  const quitter = useCallback(() => {
    if (entame && !window.confirm("Fermer sans créer la fiche ?")) return;
    fermer();
  }, [entame, fermer]);

  const ajouter = (brut: string) => {
    const e = brut.replace(/\s+/g, " ").trim();
    if (!e) return;
    if (e.length > BORNES.etiquette) { setErreur(`Une étiquette fait ${BORNES.etiquette} caractères au plus.`); return; }
    if (s.etiquettes.some((x) => cleEtiquette(x) === cleEtiquette(e))) { setNouvelle(""); return; }
    if (s.etiquettes.length >= BORNES.etiquettes) { setErreur(`Une fiche porte ${BORNES.etiquettes} étiquettes au plus.`); return; }
    change({ etiquettes: [...s.etiquettes, e] }); setNouvelle("");
  };

  const creer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (envoi) return;
    if (!s.nom.trim()) { setErreur("Le nom est obligatoire."); return; }
    if (!s.telephone.trim()) { setErreur("Le numéro de téléphone est obligatoire : c'est lui qui désigne la fiche du client."); return; }
    if (!normaliserTelephone(s.telephone)) { setErreur(ERREUR_TELEPHONE); return; }
    // Une étiquette tapée mais pas encore ajoutée part avec la fiche
    const reste = nouvelle.replace(/\s+/g, " ").trim();
    const etiquettes = reste && !s.etiquettes.some((x) => cleEtiquette(x) === cleEtiquette(reste)) ? [...s.etiquettes, reste] : s.etiquettes;
    setEnvoi(true); setErreur(null); setExistant(null);
    const corps = {
      nom: s.nom, telephone: s.telephone, prenom: s.prenom, civilite: s.civilite, email: s.email, notes: s.notes, etiquettes,
      langue: s.langue || null, optin_email: s.accordEmail && !!s.email.trim(), optin_sms: s.accordSms,
    };
    const res = await fetchApi("/api/reservations/clients", { method: "POST", headers: { "Content-Type": "application/json", "x-etablissement-id": etabId }, body: JSON.stringify(corps) }).catch(() => null);
    setEnvoi(false);
    if (!res) { setErreur("Connexion perdue : la fiche n'est pas créée."); return; }
    if (res.status === 409) {
      const j = (await res.json().catch(() => null)) as { error?: string; existant?: { id?: string; telephone?: string; nom?: string; prenom?: string | null } } | null;
      if (j?.existant?.id && j.existant.telephone) { setExistant({ id: j.existant.id, telephone: j.existant.telephone, nom: nomDe({ nom: j.existant.nom ?? "", prenom: j.existant.prenom ?? null }) }); return; }
      setErreur(j?.error ?? "La fiche n'a pas pu être créée. Réessayez.");
      return;
    }
    if (!res.ok) { setErreur(await lireErreur(res)); return; }
    creee(nomDe({ nom: s.nom.trim(), prenom: s.prenom.trim() || null }));
  };

  const largeChamp: CSSProperties = { ...CHAMP, width: "100%" };
  const deux: CSSProperties = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", gap: 12 };
  const rangee: CSSProperties = { display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" };
  const aide: CSSProperties = { color: MUTED, fontSize: 12.5, marginTop: 4 };
  const accordEmail = s.accordEmail && !!s.email.trim();

  return (
    <Fenetre nom="Nouveau client" titre="Nouveau client" sousTitre="Une fiche par numéro de téléphone." largeur={520} fermer={quitter}
      pied={
        <>
          {erreur && <div role="alert" style={{ ...message(MAUVAIS), flexBasis: "100%" }}>{erreur}</div>}
          {existant && (
            <div role="alert" style={{ ...message(ATTENTION), flexBasis: "100%", display: "grid", gap: 8 }}>
              <span>Ce numéro a déjà une fiche : <b>{existant.nom}</b>. Rien n&apos;est créé, pour ne pas faire de doublon.</span>
              <span><button type="button" style={BTN} onClick={() => ouvrirExistante(existant)}>Ouvrir la fiche existante</button></span>
            </div>
          )}
          <span style={{ flex: 1 }} />
          <button type="button" style={{ ...BTN, minHeight: 44 }} onClick={quitter}>Annuler</button>
          <button type="submit" form={idForm} style={{ ...PRINCIPAL, minHeight: 44, opacity: envoi ? 0.5 : 1 }} disabled={envoi}>{envoi ? "Création…" : "Créer la fiche"}</button>
        </>
      }>
      <form id={idForm} onSubmit={(e) => void creer(e)} noValidate style={{ display: "grid", gap: 14 }}>
        <div role="group" aria-label="Civilité">
          <span style={ETIQUETTE}>Civilité</span>
          <div style={rangee}>{CIVILITES.map((c) => <button key={c} type="button" aria-pressed={s.civilite === c} style={pilule(s.civilite === c)} onClick={() => change({ civilite: s.civilite === c ? null : c })}>{LIBELLE_CIVILITE[c]}</button>)}</div>
        </div>
        <div style={deux}>
          <label><span style={ETIQUETTE}>Prénom</span><input autoFocus value={s.prenom} maxLength={BORNES.prenom} onChange={(e) => change({ prenom: e.target.value })} autoComplete="off" style={largeChamp} /></label>
          <label><span style={ETIQUETTE}>Nom (obligatoire)</span><input value={s.nom} maxLength={BORNES.nom} required aria-required="true" onChange={(e) => change({ nom: e.target.value })} autoComplete="off" style={largeChamp} /></label>
        </div>
        <div style={deux}>
          <label><span style={ETIQUETTE}>Téléphone (obligatoire)</span><input type="tel" inputMode="tel" value={s.telephone} maxLength={30} required aria-required="true" onChange={(e) => change({ telephone: e.target.value })} autoComplete="off" placeholder="06 12 34 56 78" style={largeChamp} /></label>
          <label><span style={ETIQUETTE}>E-mail</span><input type="email" inputMode="email" value={s.email} maxLength={BORNES.email} onChange={(e) => change({ email: e.target.value })} autoComplete="off" style={largeChamp} /></label>
        </div>
        <div style={deux}>
          <div role="group" aria-label="Accord pour les e-mails d'information">
            <span style={ETIQUETTE}>Accord pour les e-mails d&apos;information</span>
            <div style={rangee}>
              <button type="button" aria-pressed={accordEmail} style={{ ...pilule(accordEmail), opacity: s.email.trim() ? 1 : 0.5 }} disabled={!s.email.trim()} onClick={() => change({ accordEmail: true })}>Oui</button>
              <button type="button" aria-pressed={!accordEmail} style={pilule(!accordEmail)} onClick={() => change({ accordEmail: false })}>Non</button>
            </div>
            <div style={aide}>{!s.email.trim() ? "Il faut une adresse e-mail pour noter cet accord." : accordEmail ? "L'accord sera noté à la date d'aujourd'hui." : "Sans accord, aucun e-mail d'information pour ce client."}</div>
          </div>
          <div role="group" aria-label="Accord pour les SMS d'information">
            <span style={ETIQUETTE}>Accord pour les SMS d&apos;information</span>
            <div style={rangee}>
              <button type="button" aria-pressed={s.accordSms} style={pilule(s.accordSms)} onClick={() => change({ accordSms: true })}>Oui</button>
              <button type="button" aria-pressed={!s.accordSms} style={pilule(!s.accordSms)} onClick={() => change({ accordSms: false })}>Non</button>
            </div>
            <div style={aide}>{s.accordSms ? "L'accord sera noté à la date d'aujourd'hui." : "Sans accord, aucun SMS d'information pour ce client."}</div>
          </div>
        </div>
        <label><span style={ETIQUETTE}>Langue</span>
          <select value={s.langue} onChange={(e) => change({ langue: e.target.value })} style={{ ...largeChamp, maxWidth: 240 }}>
            <option value="">Non précisée</option>
            {LANGUES_FICHE.map((l) => <option key={l.code} value={l.code}>{l.nom}</option>)}
          </select>
        </label>
        <div>
          <span style={ETIQUETTE}>Étiquettes</span>
          {s.etiquettes.length > 0 && (
            <div style={{ ...rangee, marginBottom: 8 }}>
              {s.etiquettes.map((e) => (
                <span key={e} style={{ ...pastille(SOMBRE), whiteSpace: "normal", display: "inline-flex", alignItems: "center", gap: 4 }}>
                  {e}
                  <button type="button" aria-label={`Retirer l'étiquette ${e}`} style={{ border: "none", background: "transparent", cursor: "pointer", font: "inherit", fontSize: 14, lineHeight: 1, color: MUTED, padding: "0 2px" }} onClick={() => change({ etiquettes: s.etiquettes.filter((x) => x !== e) })}>×</button>
                </span>
              ))}
            </div>
          )}
          <div style={{ display: "flex", gap: 6 }}>
            <input value={nouvelle} maxLength={BORNES.etiquette} placeholder="Nouvelle étiquette" aria-label="Nouvelle étiquette" autoComplete="off" style={{ ...CHAMP, flex: 1, minWidth: 0 }}
              onChange={(e) => setNouvelle(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); ajouter(nouvelle); } }} />
            <button type="button" style={BTN} disabled={!nouvelle.trim()} onClick={() => ajouter(nouvelle)}>Ajouter</button>
          </div>
          <div style={aide}>{BORNES.etiquettes} étiquettes au plus, de {BORNES.etiquette} caractères au plus.</div>
        </div>
        <label><span style={ETIQUETTE}>Note sur le client</span>
          <textarea value={s.notes} maxLength={BORNES.note} onChange={(e) => change({ notes: e.target.value })} rows={3} placeholder="Habitudes, table préférée : gardée pour ses prochaines venues" style={{ ...largeChamp, height: "auto", resize: "vertical" }} />
        </label>
      </form>
    </Fenetre>
  );
}
