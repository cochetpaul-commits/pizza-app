"use client";

import React, { useCallback, useEffect, useState, type CSSProperties } from "react";
import { ATTENTION, BON, BORD_LIGNE, BTN, CHAMP, FAIBLE, MAUVAIS, MUTED, SOMBRE, filtre, pastille } from "@/components/ui/charte";
import { fetchApi } from "@/lib/fetchApi";
import { CIVILITES, LIBELLE_CIVILITE, LIBELLE_STATUT, afficherTelephone, type CiviliteResa, type StatutResa } from "@/lib/reservations";
import { BORNES, accordEnClair, memeAdresse } from "@/lib/reservationsImport";
import { cleEtiquette } from "@/lib/reservationsEchanges";
import { ETIQUETTE, Fenetre, PRINCIPAL, ResumeClient, jourCourt, lireErreur, message, plein, type ClientConnu } from "@/components/reservations/commun";

/**
 * La fiche d'un client, ouverte depuis le menu de la pastille d'état (« Voir la fiche client ») sans ouvrir la
 * réservation, et modifiable ici (25/12/2026) : nom, prénom, civilité, e-mail, note, étiquettes, « Client bloqué »,
 * accords pour les e-mails et les SMS d'information. Le numéro ne se change pas : c'est lui qui désigne la fiche.
 * Bloquer, débloquer et changer les étiquettes sont réservés aux managers et à la direction (`reserve`, donné par le
 * serveur, qui le revérifie). En lecture seule : venues, dernière visite, « déjà pas venu », dernières réservations.
 * Tout passe par /api/reservations/clients.
 */
type Lecture = { client: ClientConnu | null; etiquettes: string[]; reserve: boolean };
type Saisie = { nom: string; prenom: string; civilite: CiviliteResa | null; email: string; notes: string; etiquettes: string[]; /** null : l'équipe n'y a pas touché */ accord: boolean | null; /** Accord pour les SMS ; null : pas touché */ sms: boolean | null };
const saisieDe = (c: ClientConnu): Saisie => ({
  nom: c.nom ?? "", prenom: c.prenom ?? "", civilite: (CIVILITES as string[]).includes(c.civilite ?? "") ? (c.civilite as CiviliteResa) : null,
  email: c.email ?? "", notes: c.notes ?? "", etiquettes: c.etiquettes ?? [], accord: null, sms: null,
});
const COULEUR_ETAT: Partial<Record<StatutResa, string>> = { annulee: FAIBLE, no_show: MAUVAIS, terminee: MUTED, arrivee: BON, assise: BON, addition: BON, en_attente: ATTENTION, a_reconfirmer: ATTENTION, liste_attente: ATTENTION };
const SUGGESTIONS_MAX = 12;

export function FicheClientCahier({ nom, telephone, id, fermer, surEnregistrement }: {
  nom: string; telephone: string;
  /** L'identifiant de la fiche quand on le connaît (fichier clients) : la lecture ne pose alors pas le numéro dans l'adresse */
  id?: string;
  fermer: () => void;
  /** Appelé après chaque enregistrement réussi (la liste du fichier clients se relit) */
  surEnregistrement?: () => void;
}) {
  const [lue, setLue] = useState<Lecture | "panne" | undefined>(undefined);
  const [s, setS] = useState<Saisie | null>(null);
  const [nouvelle, setNouvelle] = useState("");
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [fait, setFait] = useState<string | null>(null);
  // La question posée avant de bloquer ou de débloquer : l'état demandé
  const [question, setQuestion] = useState<boolean | null>(null);

  useEffect(() => {
    let annule = false;
    (async () => {
      const res = await fetchApi(`/api/reservations/clients?${id ? `id=${encodeURIComponent(id)}` : `telephone=${encodeURIComponent(telephone)}`}`).catch(() => null);
      const j = res && res.ok ? ((await res.json().catch(() => null)) as { client: ClientConnu | null; etiquettes?: string[]; droits?: { reserve?: boolean } } | null) : null;
      if (annule) return;
      if (!j) { setLue("panne"); return; }
      setLue({ client: j.client ?? null, etiquettes: Array.isArray(j.etiquettes) ? j.etiquettes : [], reserve: j.droits?.reserve === true });
      setS(j.client ? saisieDe(j.client) : null);
    })();
    return () => { annule = true; };
  }, [telephone, id]);

  const client = lue && lue !== "panne" ? lue.client : null;
  const reserve = !!lue && lue !== "panne" && lue.reserve;
  // Ce qui a changé par rapport à la fiche lue : seuls ces champs partent au serveur
  const changements = (): Record<string, unknown> => {
    if (!client || !s) return {};
    const c: Record<string, unknown> = {};
    if (s.nom.trim() !== (client.nom ?? "")) c.nom = s.nom;
    if (s.prenom.trim() !== (client.prenom ?? "")) c.prenom = s.prenom;
    if (s.civilite !== (client.civilite ?? null)) c.civilite = s.civilite;
    if (!memeAdresse(s.email, client.email)) c.email = s.email;
    if (s.notes.trim() !== (client.notes ?? "")) c.notes = s.notes;
    if (reserve && JSON.stringify(s.etiquettes) !== JSON.stringify(client.etiquettes ?? [])) c.etiquettes = s.etiquettes;
    if (s.accord !== null && s.accord !== accordAffiche(client, { ...s, accord: null })) c.optin_email = s.accord;
    if (s.sms !== null && s.sms !== (client.optin_sms === true)) c.optin_sms = s.sms;
    return c;
  };
  const aEnregistrer = Object.keys(changements()).length > 0;
  const quitter = useCallback(() => {
    if (aEnregistrer && !window.confirm("Fermer la fiche sans enregistrer ce que vous avez changé ?")) return;
    fermer();
  }, [aEnregistrer, fermer]);

  /** Écrit ces champs ; rend la fiche relue par le serveur, ou null si rien n'est enregistré (l'erreur est affichée) */
  const ecrire = async (corps: Record<string, unknown>): Promise<ClientConnu | null> => {
    if (!client || envoi || !lue || lue === "panne") return null;
    setEnvoi(true); setErreur(null); setFait(null);
    const res = await fetchApi("/api/reservations/clients", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: client.id, ...corps }) }).catch(() => null);
    setEnvoi(false);
    if (!res || !res.ok) { setErreur(res ? await lireErreur(res) : "Connexion perdue : la fiche n'est pas enregistrée."); return null; }
    const relu = ((await res.json().catch(() => null)) as { client?: ClientConnu } | null)?.client;
    if (!relu) { setErreur("La fiche est enregistrée, mais n'a pas pu être relue. Fermez et rouvrez-la."); return null; }
    setLue({ ...lue, client: relu, etiquettes: [...new Set([...lue.etiquettes, ...(relu.etiquettes ?? [])])].sort((x, y) => x.localeCompare(y, "fr")) });
    surEnregistrement?.();
    return relu;
  };
  const enregistrer = async () => {
    if (!s || !client) return;
    if (!s.nom.trim()) { setErreur("Le nom est obligatoire."); return; }
    const relu = await ecrire(changements());
    // La saisie reprend ce que le serveur a gardé (adresse en minuscules, étiquettes sans doublon)
    if (relu) { setS(saisieDe(relu)); setFait("Fiche enregistrée."); }
  };
  /** Bloquer ou débloquer s'enregistre seul, tout de suite : ce qui est en cours de saisie dans les autres champs ne bouge pas */
  const bloquer = async (bloque: boolean) => {
    setQuestion(null);
    if (await ecrire({ bloque })) setFait(bloque ? "Client bloqué." : "Client débloqué.");
  };

  const ajouter = (brut: string) => {
    const e = brut.replace(/\s+/g, " ").trim();
    if (!e || !s) return;
    if (e.length > BORNES.etiquette) { setErreur(`Une étiquette fait ${BORNES.etiquette} caractères au plus.`); return; }
    if (s.etiquettes.some((x) => cleEtiquette(x) === cleEtiquette(e))) { setNouvelle(""); return; }
    if (s.etiquettes.length >= BORNES.etiquettes) { setErreur(`Une fiche porte ${BORNES.etiquettes} étiquettes au plus.`); return; }
    setErreur(null); setS({ ...s, etiquettes: [...s.etiquettes, e] }); setNouvelle("");
  };

  const large: CSSProperties = { ...CHAMP, width: "100%" };
  const deux: CSSProperties = { display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 12 };
  const rangee: CSSProperties = { display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" };
  const aide: CSSProperties = { color: MUTED, fontSize: 12.5, marginTop: 4 };
  const proposees = lue && lue !== "panne" && s
    ? lue.etiquettes.filter((e) => !s.etiquettes.some((x) => cleEtiquette(x) === cleEtiquette(e)) && (!nouvelle.trim() || cleEtiquette(e).includes(cleEtiquette(nouvelle)))).slice(0, SUGGESTIONS_MAX)
    : [];
  const accord = client && s ? accordAffiche(client, s) : false;
  const sms = s?.sms ?? client?.optin_sms === true;
  // Base sans les colonnes de la fiche : le serveur refuse toute écriture, l'écran ne laisse donc rien saisir
  const fige = client?.complete === false;
  const adresseChangee = !!client && !!s && !memeAdresse(s.email, client.email);

  return (
    <Fenetre nom={`Fiche client : ${nom}`} titre={client ? [client.prenom, client.nom].filter(Boolean).join(" ") || nom : nom} largeur={520} fermer={quitter}
      sousTitre={<>{afficherTelephone(telephone)}{client ? " · le numéro ne se change pas ici, c'est lui qui désigne la fiche" : ""}</>}
      pied={
        <>
          {/* Au-dessus des boutons, hors de la zone qui défile : toujours en vue, d'où que parte le geste */}
          {fait && !erreur && <div role="status" style={{ ...message(BON), flexBasis: "100%" }}>{fait}</div>}
          {erreur && <div role="alert" style={{ ...message(MAUVAIS), flexBasis: "100%" }}>{erreur}</div>}
          <a href={`tel:${telephone}`} style={{ ...BTN, textDecoration: "none", minHeight: 44, boxSizing: "border-box", display: "inline-flex", alignItems: "center" }}>Appeler</a>
          <span style={{ flex: 1 }} />
          <button type="button" style={{ ...BTN, minHeight: 44 }} onClick={quitter}>Fermer</button>
          {client && s && <button type="button" style={{ ...PRINCIPAL, minHeight: 44, opacity: envoi || !aEnregistrer || fige ? 0.5 : 1 }} disabled={envoi || !aEnregistrer || fige} onClick={() => void enregistrer()}>{envoi ? "Enregistrement…" : "Enregistrer"}</button>}
        </>
      }>
      {lue === undefined && <div style={{ color: MUTED, fontSize: 13, textAlign: "center", padding: 12 }}>Chargement…</div>}
      {lue === "panne" && <div role="alert" style={message(MAUVAIS)}>La fiche du client n&apos;a pas pu être lue. Fermez et réessayez.</div>}
      {lue && lue !== "panne" && !client && <div style={message(MUTED)}>Aucune fiche client pour ce numéro : c&apos;est sa première réservation notée avec ce numéro, ou la fiche n&apos;existe pas encore.</div>}
      {client && s && (
        <>
          <ResumeClient client={client} sansEtiquettes />
          {fige && <div style={message(ATTENTION)}>La fiche ne peut pas encore être modifiée ici : une mise à jour de la base de données n&apos;est pas appliquée.</div>}

          <fieldset disabled={fige} style={{ border: 0, padding: 0, margin: 0, minWidth: 0, display: "grid", gap: 14, opacity: fige ? 0.6 : 1 }}>
          <div>
            <span style={ETIQUETTE}>Client bloqué</span>
            {question === null ? (
              <div style={rangee}>
                {reserve ? (
                  <>
                    <button type="button" aria-pressed={client.bloque === true} style={client.bloque ? { ...filtre(true), borderColor: MAUVAIS, color: MAUVAIS } : filtre(false)} disabled={envoi} onClick={() => { if (!client.bloque) setQuestion(true); }}>Oui</button>
                    <button type="button" aria-pressed={client.bloque !== true} style={filtre(!client.bloque)} disabled={envoi} onClick={() => { if (client.bloque) setQuestion(false); }}>Non</button>
                  </>
                ) : <b style={{ fontSize: 13.5, color: client.bloque ? MAUVAIS : SOMBRE }}>{client.bloque ? "Oui" : "Non"}</b>}
              </div>
            ) : (
              <div role="alertdialog" aria-label={question ? "Bloquer ce client" : "Débloquer ce client"} style={{ ...message(question ? MAUVAIS : ATTENTION), display: "grid", gap: 8 }}>
                <b>{question ? "Bloquer ce client ?" : "Débloquer ce client ?"}</b>
                <span>{question ? "Le cahier préviendra à chaque réservation prise avec son numéro. La réservation reste possible." : "Le cahier ne préviendra plus quand ce numéro réserve."}</span>
                <span style={rangee}>
                  <button type="button" autoFocus style={BTN} disabled={envoi} onClick={() => setQuestion(null)}>Non, ne rien changer</button>
                  <button type="button" style={plein(question ? MAUVAIS : SOMBRE)} disabled={envoi} onClick={() => void bloquer(question)}>{question ? "Oui, bloquer" : "Oui, débloquer"}</button>
                </span>
              </div>
            )}
            <div style={aide}>{reserve ? "Le changement s'enregistre tout de suite, après la question." : "Seul un manager ou la direction bloque ou débloque un client."}</div>
          </div>

          <div style={deux}>
            <label><span style={ETIQUETTE}>Nom *</span><input value={s.nom} maxLength={BORNES.nom} onChange={(e) => setS({ ...s, nom: e.target.value })} autoComplete="off" style={large} /></label>
            <label><span style={ETIQUETTE}>Prénom</span><input value={s.prenom} maxLength={BORNES.prenom} onChange={(e) => setS({ ...s, prenom: e.target.value })} autoComplete="off" style={large} /></label>
          </div>
          <div style={deux}>
            <div>
              <span style={ETIQUETTE}>Civilité</span>
              <div style={rangee}>{CIVILITES.map((c) => <button key={c} type="button" aria-pressed={s.civilite === c} style={filtre(s.civilite === c)} onClick={() => setS({ ...s, civilite: s.civilite === c ? null : c })}>{LIBELLE_CIVILITE[c]}</button>)}</div>
            </div>
            <label><span style={ETIQUETTE}>E-mail</span><input type="email" value={s.email} maxLength={BORNES.email} onChange={(e) => setS({ ...s, email: e.target.value, accord: null })} autoComplete="off" style={large} /></label>
          </div>

          <div>
            <span style={ETIQUETTE}>Accord pour les e-mails d&apos;information</span>
            <div style={rangee}>
              <button type="button" aria-pressed={accord} style={{ ...filtre(accord), opacity: s.email.trim() ? 1 : 0.5 }} disabled={!s.email.trim()} onClick={() => setS({ ...s, accord: true })}>Oui</button>
              <button type="button" aria-pressed={!accord} style={filtre(!accord)} onClick={() => setS({ ...s, accord: false })}>Non</button>
            </div>
            <div style={aide}>
              {!s.email.trim() ? "Il faut une adresse e-mail sur la fiche pour noter l'accord du client."
                : adresseChangee && client.optin_email && s.accord === null ? "L'adresse change : l'accord valait pour l'ancienne, il tombe. Choisissez Oui si le client le redonne pour la nouvelle."
                : accord && s.accord === true ? "L'accord sera noté à la date d'aujourd'hui."
                : accord ? accordEnClair(client.optin_email, client.optin_email_le)
                : "Le client n'a pas donné son accord : aucun e-mail d'information pour lui."}
            </div>
          </div>

          <div role="group" aria-label="Accord pour les SMS d'information">
            <span style={ETIQUETTE}>Accord pour les SMS d&apos;information</span>
            <div style={rangee}>
              <button type="button" aria-pressed={sms} style={filtre(sms)} onClick={() => setS({ ...s, sms: true })}>Oui</button>
              <button type="button" aria-pressed={!sms} style={filtre(!sms)} onClick={() => setS({ ...s, sms: false })}>Non</button>
            </div>
            <div style={aide}>
              {sms && client.optin_sms !== true ? "L'accord sera noté à la date d'aujourd'hui."
                : sms ? accordEnClair(true, client.optin_sms_le)
                : "Le client n'a pas donné son accord : aucun SMS d'information pour lui."}
            </div>
          </div>

          <label><span style={ETIQUETTE}>Note sur le client</span>
            <textarea value={s.notes} maxLength={BORNES.note} onChange={(e) => setS({ ...s, notes: e.target.value })} rows={3} placeholder="Allergies, habitudes, table préférée : gardée pour ses prochaines venues" style={{ ...large, height: "auto", resize: "vertical" }} />
          </label>

          <div>
            <span style={ETIQUETTE}>Étiquettes</span>
            <div style={rangee}>
              {s.etiquettes.length === 0 && <span style={{ color: MUTED, fontSize: 13 }}>Aucune étiquette.</span>}
              {s.etiquettes.map((e) => (
                <span key={e} style={{ ...pastille(SOMBRE), whiteSpace: "normal", display: "inline-flex", alignItems: "center", gap: 4 }}>
                  {e}
                  {reserve && <button type="button" aria-label={`Retirer l'étiquette ${e}`} style={{ border: "none", background: "transparent", cursor: "pointer", font: "inherit", fontSize: 14, lineHeight: 1, color: MUTED, padding: "0 2px" }} onClick={() => setS({ ...s, etiquettes: s.etiquettes.filter((x) => x !== e) })}>×</button>}
                </span>
              ))}
            </div>
            {reserve ? (
              <>
                <div style={{ display: "flex", gap: 6, marginTop: 8 }}>
                  <input value={nouvelle} maxLength={BORNES.etiquette} placeholder="Nouvelle étiquette" aria-label="Nouvelle étiquette" autoComplete="off" style={{ ...CHAMP, flex: 1, minWidth: 0 }}
                    onChange={(e) => setNouvelle(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); ajouter(nouvelle); } }} />
                  <button type="button" style={BTN} disabled={!nouvelle.trim()} onClick={() => ajouter(nouvelle)}>Ajouter</button>
                </div>
                {proposees.length > 0 && (
                  <div style={{ ...rangee, marginTop: 8 }}>
                    <span style={{ color: MUTED, fontSize: 12.5 }}>Déjà utilisées :</span>
                    {proposees.map((e) => <button key={e} type="button" style={{ ...filtre(false), padding: "3px 10px", fontSize: 12.5 }} onClick={() => ajouter(e)}>{e}</button>)}
                  </div>
                )}
                <div style={aide}>{BORNES.etiquettes} étiquettes au plus, de {BORNES.etiquette} caractères au plus. Elles s&apos;enregistrent avec la fiche.</div>
              </>
            ) : <div style={aide}>Seul un manager ou la direction change les étiquettes.</div>}
          </div>
          </fieldset>

          <div>
            <span style={ETIQUETTE}>Dernières réservations</span>
            {(client.reservations ?? []).length === 0 ? <span style={{ color: MUTED, fontSize: 13 }}>Aucune réservation notée dans le cahier.</span> : (
              <div style={{ display: "grid", fontSize: 13 }}>
                {(client.reservations ?? []).map((r, i) => (
                  <div key={`${r.jour}-${r.heure}-${i}`} style={{ display: "flex", gap: 10, alignItems: "baseline", padding: "5px 0", borderBottom: `1px solid ${BORD_LIGNE}` }}>
                    <span style={{ flex: 1, minWidth: 0 }}>{jourCourt(r.jour)}</span>
                    <span style={{ fontVariantNumeric: "tabular-nums" }}>{r.heure}</span>
                    <span style={{ color: MUTED, minWidth: 70, textAlign: "right" }}>{r.couverts} couvert{r.couverts > 1 ? "s" : ""}</span>
                    <span style={{ minWidth: 96, textAlign: "right" }}><span style={pastille(COULEUR_ETAT[r.statut as StatutResa] ?? SOMBRE)}>{LIBELLE_STATUT[r.statut as StatutResa] ?? r.statut}</span></span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </>
      )}
    </Fenetre>
  );
}

/** L'accord tel que la fiche le montre : le choix de l'équipe s'il y en a un ; sinon celui de la fiche, qui tombe quand l'adresse est changée ou vidée */
function accordAffiche(client: ClientConnu, s: Saisie): boolean {
  if (s.accord !== null) return s.accord && !!s.email.trim();
  return client.optin_email === true && !!s.email.trim() && memeAdresse(s.email, client.email);
}
