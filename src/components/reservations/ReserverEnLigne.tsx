"use client";

import React, { useEffect, useRef, useState, type CSSProperties, type FormEvent } from "react";
import { useSearchParams } from "next/navigation";
import { ACCENT, BORD, CHAMP, FAIBLE, INTERTITRE, MAUVAIS, MUTED, OSWALD, SOMBRE } from "@/components/ui/charte";
import type { CiviliteResa, ServiceResa } from "@/lib/reservations";
import { INFORMATION_COURTE, lireInformation, type InformationPublique } from "@/lib/reservationsDonnees";
import { InformationDonnees } from "@/components/reservations/InformationDonnees";
import { ADRESSE_CONTACT, NOM_MAX, avecTelephone, heureEnClair, jourEnClair, telephonePublic } from "@/lib/reservationsPublic";

/**
 * Réservation en ligne (24/12/2026) : la page publique /reserver, faite pour être posée en iframe dans le site.
 * Sans menu ni connexion : elle ne parle qu'à /api/public/reservations, qui ne rend que des horaires libres.
 * Fermée tant que le restaurant ne l'a pas ouverte dans les réglages du cahier : elle le dit et ne montre rien d'autre.
 * Parcours : personnes, date, horaire, coordonnées, récapitulatif, confirmation.
 */
/** Le slug de Bello Mio dans la table etablissements : le seul établissement qui tient un cahier */
export const ETAB_DEFAUT = "bello_mio";
const API = "/api/public/reservations";
const PANNE = "La réservation en ligne ne répond pas pour le moment. Réessayez dans un instant.";
/** Au-delà de dix personnes, la page ne propose plus de bouton */
const BOUTONS_MAX = 10;

type Creneau = { service: ServiceResa; heure: string; statut: "confirmee" | "en_attente" };
type Ouverte = { etablissement: { nom: string; /** Le téléphone du restaurant, s'il est réglé dans le cahier */ telephone?: string | null }; couvertsMax: number; jours: string[]; creneaux: Creneau[]; jardinPropose: boolean; jardinParService: Record<ServiceResa, boolean> | null; /** Qui garde les données, combien de temps, où écrire ; null tant que ce n'est pas réglé */ information: InformationPublique | null };
type Lecture = { etat: "ferme" } | { etat: "panne"; message: string } | ({ etat: "ouvert" } & Ouverte);
type Etape = "choix" | "coordonnees" | "recap" | "fait";

async function lire(etab: string, jour?: string | null, couverts?: number | null): Promise<Lecture> {
  const q = new URLSearchParams({ etab });
  if (jour && couverts) { q.set("jour", jour); q.set("couverts", String(couverts)); }
  const res = await fetch(`${API}?${q}`, { cache: "no-store" }).catch(() => null);
  const j = res ? ((await res.json().catch(() => null)) as (Partial<Ouverte> & { ouvert?: boolean; error?: string }) | null) : null;
  if (!res || !res.ok || !j) return { etat: "panne", message: j?.error ?? PANNE };
  if (j.ouvert !== true) return { etat: "ferme" };
  return {
    etat: "ouvert", etablissement: { nom: String(j.etablissement?.nom ?? ""), telephone: typeof j.etablissement?.telephone === "string" ? j.etablissement.telephone : null }, couvertsMax: Number(j.couvertsMax) || 1,
    jours: Array.isArray(j.jours) ? j.jours : [], creneaux: Array.isArray(j.creneaux) ? j.creneaux : [], jardinPropose: j.jardinPropose === true, jardinParService: j.jardinParService && typeof j.jardinParService === "object" ? { midi: j.jardinParService.midi === true, soir: j.jardinParService.soir === true } : null,
    information: lireInformation(j.information),
  };
}

const MOIS = new Intl.DateTimeFormat("fr-FR", { timeZone: "UTC", month: "long", year: "numeric" });
const INITIALES = ["L", "M", "M", "J", "V", "S", "D"];
/** Les mois à montrer, du premier au dernier jour proposé : pour chacun, ses jours rangés par semaine (lundi d'abord) */
function moisProposes(jours: string[]): { cle: string; titre: string; cases: (string | null)[] }[] {
  if (jours.length === 0) return [];
  const mois: { cle: string; titre: string; cases: (string | null)[] }[] = [];
  let [an, m] = jours[0].split("-").map(Number);
  const fin = jours[jours.length - 1].slice(0, 7);
  for (let garde = 0; garde < 14; garde++) {
    const cle = `${an}-${String(m).padStart(2, "0")}`;
    const premier = new Date(Date.UTC(an, m - 1, 1));
    const cases: (string | null)[] = Array.from({ length: (premier.getUTCDay() + 6) % 7 }, () => null);
    const nb = new Date(Date.UTC(an, m, 0)).getUTCDate();
    for (let d = 1; d <= nb; d++) cases.push(`${cle}-${String(d).padStart(2, "0")}`);
    mois.push({ cle, titre: MOIS.format(premier), cases });
    if (cle >= fin) break;
    if (m === 12) { an += 1; m = 1; } else m += 1;
  }
  return mois;
}

const TITRE: CSSProperties = { ...INTERTITRE, display: "block", margin: "0 0 10px" };
const GROS: CSSProperties = { font: "inherit", fontSize: 16, fontWeight: 600, minHeight: 48, borderRadius: 12, border: `1px solid ${BORD}`, background: "#fff", color: SOMBRE, cursor: "pointer", padding: "8px 10px" };
const choisi = (actif: boolean): CSSProperties => ({ ...GROS, borderColor: actif ? ACCENT : BORD, background: actif ? "#f5e9e2" : "#fff", fontWeight: actif ? 700 : 600 });
const PRINCIPAL: CSSProperties = { ...GROS, background: ACCENT, borderColor: ACCENT, color: "#fff", fontWeight: 700, width: "100%", minHeight: 52 };
const SAISIE: CSSProperties = { ...CHAMP, height: 48, fontSize: 16, width: "100%" };
const LIBELLE: CSSProperties = { display: "grid", gap: 5, fontSize: 13.5, fontWeight: 600, color: SOMBRE };
const CARTE: CSSProperties = { background: "#fff", border: `1px solid ${BORD}`, borderRadius: 14, padding: 16 };
const ERREUR: CSSProperties = { color: MAUVAIS, fontSize: 14, fontWeight: 600, lineHeight: 1.4, margin: 0 };

export function ReserverEnLigne() {
  const etab = useSearchParams().get("etab") || ETAB_DEFAUT;
  const [lecture, setLecture] = useState<Lecture | null>(null);
  const [etape, setEtape] = useState<Etape>("choix");
  const [couverts, setCouverts] = useState<number | null>(null);
  const [jour, setJour] = useState<string | null>(null);
  /** null : horaires en cours de lecture */
  const [creneaux, setCreneaux] = useState<Creneau[] | null>([]);
  const [creneau, setCreneau] = useState<Creneau | null>(null);
  const [civilite, setCivilite] = useState<CiviliteResa | null>(null);
  const [prenom, setPrenom] = useState("");
  const [nom, setNom] = useState("");
  const [telephone, setTelephone] = useState("");
  const [email, setEmail] = useState("");
  const [jardin, setJardin] = useState(false);
  const [message, setMessage] = useState("");
  const [site, setSite] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [statutFinal, setStatutFinal] = useState<"confirmee" | "en_attente">("confirmee");
  // Seule la dernière lecture d'horaires demandée compte : on peut changer de jour avant la réponse
  const tour = useRef(0);
  /** Augmente à chaque « Réessayer » après une panne : relance la première lecture */
  const [essai, setEssai] = useState(0);
  const cadre = useRef<HTMLDivElement | null>(null);
  const titre = useRef<HTMLHeadingElement | null>(null);
  const alerte = useRef<HTMLParagraphElement | null>(null);
  const etapeVue = useRef<Etape>("choix");

  useEffect(() => {
    let annule = false;
    void lire(etab).then((l) => { if (!annule) setLecture(l); });
    return () => { annule = true; };
  }, [etab, essai]);

  // Dans le site, la page vit dans un cadre : elle annonce sa hauteur au site, qui règle celle du cadre (voir le code
  // d'intégration des réglages). Sans cela, la page défile dans le cadre en plus de la page du site.
  useEffect(() => {
    const el = cadre.current;
    if (!el || window.parent === window || typeof ResizeObserver === "undefined") return;
    const dire = () => window.parent.postMessage({ reserverHauteur: Math.ceil(el.getBoundingClientRect().height) }, "*");
    const veille = new ResizeObserver(dire);
    veille.observe(el);
    dire();
    return () => veille.disconnect();
  }, [lecture?.etat]);

  // À chaque changement d'étape, retour en haut : la nouvelle étape remplace l'ancienne au même endroit, et sans cela
  // on arrive au milieu du formulaire. Le titre prend le focus pour que l'étape soit annoncée.
  useEffect(() => {
    if (etapeVue.current === etape) return;
    etapeVue.current = etape;
    titre.current?.scrollIntoView({ block: "start" });
    titre.current?.focus({ preventScroll: true });
  }, [etape]);
  // Un message d'erreur s'amène à l'écran : il peut s'afficher loin de ce que le visiteur regarde
  useEffect(() => { if (erreur) alerte.current?.scrollIntoView({ block: "center" }); }, [erreur]);

  const chargerCreneaux = (j: string, n: number) => {
    const moi = ++tour.current;
    setCreneaux(null); setCreneau(null);
    void lire(etab, j, n).then((l) => {
      if (moi !== tour.current) return;
      if (l.etat === "ouvert") { setLecture(l); setCreneaux(l.creneaux); }
      else if (l.etat === "ferme") setLecture(l);
      else { setCreneaux([]); setErreur(l.message); }
    });
  };
  const choisirCouverts = (n: number) => { setCouverts(n); setErreur(null); if (jour) chargerCreneaux(jour, n); };
  const choisirJour = (j: string) => { setJour(j); setErreur(null); if (couverts) chargerCreneaux(j, couverts); };
  const choisirCreneau = (c: Creneau) => { setCreneau(c); setErreur(null); setEtape("coordonnees"); };

  const versRecap = (e: FormEvent) => {
    e.preventDefault();
    const vide = ([["prenom", prenom], ["nom", nom], ["telephone", telephone], ["email", email]] as const).find(([, v]) => !v.trim());
    if (vide) {
      setErreur("Indiquez votre prénom, votre nom, votre téléphone et votre e-mail.");
      // Le premier champ laissé vide reçoit le curseur
      const champ = (e.currentTarget as HTMLFormElement).elements.namedItem(vide[0]);
      if (champ instanceof HTMLElement) champ.focus();
      return;
    }
    setErreur(null); setEtape("recap");
  };

  const envoyer = async () => {
    if (!jour || !couverts || !creneau || envoi) return;
    setEnvoi(true); setErreur(null);
    const res = await fetch(API, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ etab, jour, heure: creneau.heure, couverts, nom, prenom, telephone, email, civilite, jardin_souhaite: jardin, message, site }),
    }).catch(() => null);
    const j = res ? ((await res.json().catch(() => null)) as { ok?: boolean; statut?: string; error?: string } | null) : null;
    setEnvoi(false);
    if (res?.ok && j?.ok) { setStatutFinal(j.statut === "en_attente" ? "en_attente" : "confirmee"); setEtape("fait"); return; }
    setErreur(j?.error ?? PANNE);
    // Fermée entre-temps : la page le dit. Horaire pris entre-temps : retour au choix, avec les horaires relus.
    if (res?.status === 403) setLecture({ etat: "ferme" });
    // chargerCreneaux vide tout de suite la liste et l'horaire choisi : aucun ancien horaire ne reste à toucher
    else if (res?.status === 409) { setEtape("choix"); chargerCreneaux(jour, couverts); }
    // Le champ piège est vidé : si un remplissage automatique l'avait rempli, le second essai du visiteur passe
    else if (res?.status === 400) { setSite(""); setEtape("coordonnees"); }
  };

  const page: CSSProperties = { maxWidth: 560, margin: "0 auto", padding: "18px 14px 28px", boxSizing: "border-box", color: SOMBRE, fontSize: 15, lineHeight: 1.45 };
  if (!lecture) return <div ref={cadre} style={{ ...page, textAlign: "center", color: MUTED }}>Chargement…</div>;
  if (lecture.etat === "ferme") return <div ref={cadre} style={{ ...page, textAlign: "center" }}><p style={{ margin: "24px 0" }}>La réservation en ligne n&apos;est pas encore ouverte.</p></div>;
  if (lecture.etat === "panne") {
    return (
      <div ref={cadre} style={{ ...page, textAlign: "center" }}>
        <p role="alert" style={{ ...ERREUR, margin: "24px 0 14px" }}>{lecture.message}</p>
        <button type="button" style={GROS} onClick={() => { setLecture(null); setEssai((n) => n + 1); }}>Réessayer</button>
      </div>
    );
  }

  const proposes = new Set(lecture.jours);
  // Le téléphone du restaurant, quand il est réglé : « appelez-nous » devient « appelez-nous au … », avec un lien d'appel
  const tel = telephonePublic(lecture.etablissement.telephone);
  const appel = tel ? <> au <a href={tel.lien} style={{ color: SOMBRE, fontWeight: 600, whiteSpace: "nowrap" }}>{tel.lisible}</a></> : null;
  const dire = (m: string) => avecTelephone(m, lecture.etablissement.telephone);
  // La question du jardin ne se pose que si le jardin sert sur le service de l'horaire choisi (réglage, saison, pluie annoncée)
  const jardinPropose = lecture.jardinPropose && (!creneau || !lecture.jardinParService || lecture.jardinParService[creneau.service]);
  const nbBoutons = Math.min(lecture.couvertsMax, BOUTONS_MAX);
  const attente = creneau?.statut === "en_attente";
  const lignes: [string, string][] = jour && couverts && creneau ? [["Date", jourEnClair(jour)], ["Heure", heureEnClair(creneau.heure)], ["Personnes", String(couverts)]] : [];
  const resume = (
    <div style={{ ...CARTE, display: "grid", gap: 4 }}>
      {lignes.map(([cle, valeur]) => <div key={cle}><span style={{ color: MUTED }}>{cle} : </span><b>{valeur}</b></div>)}
    </div>
  );

  return (
    <div ref={cadre} style={page}>
      <h1 ref={titre} tabIndex={-1} style={{ outline: "none", fontFamily: OSWALD, fontWeight: 700, fontSize: 24, textTransform: "uppercase", letterSpacing: ".02em", margin: "0 0 4px", lineHeight: 1.1 }}>Réserver une table</h1>
      <p style={{ margin: "0 0 20px", color: MUTED, fontSize: 14 }}>{lecture.etablissement.nom}</p>

      {etape === "choix" && (
        <div style={{ display: "grid", gap: 22 }}>
          {/* En haut de l'étape : après un horaire pris entre-temps, c'est là que le visiteur revient */}
          {erreur && <p ref={alerte} role="alert" style={ERREUR}>{dire(erreur)}</p>}
          <section>
            <span style={TITRE}>Combien serez-vous ?</span>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(5, 1fr)", gap: 8 }}>
              {Array.from({ length: nbBoutons }, (_, i) => i + 1).map((n) => (
                <button key={n} type="button" aria-pressed={couverts === n} style={choisi(couverts === n)} onClick={() => choisirCouverts(n)}>{n}</button>
              ))}
            </div>
            <p style={{ margin: "8px 0 0", color: MUTED, fontSize: 13 }}>Plus de {nbBoutons} personnes : appelez-nous{appel}.</p>
          </section>

          {couverts != null && (
            <section>
              <span style={TITRE}>Quel jour ?</span>
              {lecture.jours.length === 0 && <p style={{ margin: 0, color: MUTED }}>Aucune date n&apos;est proposée en ligne pour le moment.</p>}
              <div style={{ display: "grid", gap: 16 }}>
                {moisProposes(lecture.jours).map((m) => (
                  <div key={m.cle}>
                    <div style={{ fontWeight: 700, fontSize: 14, textTransform: "capitalize", marginBottom: 6 }}>{m.titre}</div>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 5 }}>
                      {INITIALES.map((l, i) => <div key={i} style={{ textAlign: "center", fontSize: 11, fontWeight: 700, color: FAIBLE }}>{l}</div>)}
                      {m.cases.map((j, i) => {
                        if (!j) return <span key={`vide-${i}`} />;
                        const ouvert = proposes.has(j);
                        return (
                          <button key={j} type="button" disabled={!ouvert} aria-pressed={jour === j} aria-label={jourEnClair(j)} onClick={() => choisirJour(j)}
                            style={{ ...choisi(jour === j), padding: 0, minHeight: 44, ...(ouvert ? {} : { background: "transparent", borderColor: "transparent", color: FAIBLE, opacity: 0.55, cursor: "default", fontWeight: 400 }) }}>
                            {Number(j.slice(8))}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}

          {couverts != null && jour && (
            <section>
              <span style={TITRE}>À quelle heure ?</span>
              <p style={{ margin: "0 0 10px", fontWeight: 600 }}>{jourEnClair(jour).replace(/^./, (c) => c.toUpperCase())}</p>
              {creneaux === null && <p style={{ margin: 0, color: MUTED }}>Chargement…</p>}
              {creneaux !== null && creneaux.length === 0 && !erreur && <p style={{ margin: 0 }}>Plus de table en ligne ce jour-là.</p>}
              {creneaux !== null && (["midi", "soir"] as ServiceResa[]).map((s) => {
                const liste = creneaux.filter((c) => c.service === s);
                if (liste.length === 0) return null;
                return (
                  <div key={s} style={{ marginBottom: 12 }}>
                    <div style={{ fontSize: 13.5, fontWeight: 700, marginBottom: 6 }}>{s === "midi" ? "Midi" : "Soir"}</div>
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(92px, 1fr))", gap: 8 }}>
                      {liste.map((c) => (
                        <button key={c.heure} type="button" style={{ ...choisi(creneau?.heure === c.heure), display: "grid", gap: 1, justifyItems: "center" }} onClick={() => choisirCreneau(c)}>
                          <span>{heureEnClair(c.heure)}</span>
                          {c.statut === "en_attente" && <span style={{ fontSize: 11, fontWeight: 600, color: MUTED }}>à confirmer</span>}
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
              {creneaux !== null && creneaux.some((c) => c.statut === "en_attente") && (
                <p style={{ margin: 0, color: MUTED, fontSize: 13 }}>À confirmer : votre demande reste en attente de confirmation par le restaurant.</p>
              )}
            </section>
          )}
        </div>
      )}

      {etape === "coordonnees" && (
        <form onSubmit={versRecap} style={{ display: "grid", gap: 14 }} noValidate>
          {resume}
          <button type="button" style={{ ...GROS, minHeight: 40, fontSize: 14, justifySelf: "start" }} onClick={() => { setErreur(null); setEtape("choix"); }}>Modifier</button>
          <span style={{ ...TITRE, margin: "6px 0 0" }}>Vos coordonnées</span>
          <div style={{ display: "flex", gap: 8 }}>
            {([["mme", "Madame"], ["m", "Monsieur"]] as [CiviliteResa, string][]).map(([c, nomCivilite]) => (
              <button key={c} type="button" aria-pressed={civilite === c} style={{ ...choisi(civilite === c), flex: 1 }} onClick={() => setCivilite(civilite === c ? null : c)}>{nomCivilite}</button>
            ))}
          </div>
          <label style={LIBELLE}>Prénom
            <input name="prenom" style={SAISIE} value={prenom} onChange={(e) => { setPrenom(e.target.value); setErreur(null); }} autoComplete="given-name" maxLength={NOM_MAX} required />
          </label>
          <label style={LIBELLE}>Nom
            <input name="nom" style={SAISIE} value={nom} onChange={(e) => { setNom(e.target.value); setErreur(null); }} autoComplete="family-name" maxLength={NOM_MAX} required />
          </label>
          <label style={LIBELLE}>Téléphone
            <input name="telephone" style={SAISIE} type="tel" inputMode="tel" value={telephone} onChange={(e) => { setTelephone(e.target.value); setErreur(null); }} autoComplete="tel" maxLength={40} required />
          </label>
          <label style={LIBELLE}>E-mail
            <input name="email" style={SAISIE} type="email" inputMode="email" value={email} onChange={(e) => { setEmail(e.target.value); setErreur(null); }} autoComplete="email" maxLength={160} required />
          </label>
          {jardinPropose && (
            <div style={LIBELLE}>Installation au jardin si la météo le permet ?
              <div style={{ display: "flex", gap: 8 }}>
                <button type="button" aria-pressed={jardin} style={{ ...choisi(jardin), flex: 1 }} onClick={() => setJardin(true)}>Oui</button>
                <button type="button" aria-pressed={!jardin} style={{ ...choisi(!jardin), flex: 1 }} onClick={() => setJardin(false)}>Non</button>
              </div>
              {jardin && <span style={{ fontWeight: 400, color: MUTED, fontSize: 13 }}>Au jardin, il n&apos;y a pas de repli en salle en cas de mauvais temps.</span>}
            </div>
          )}
          <label style={LIBELLE}>Message (facultatif)
            <textarea style={{ ...SAISIE, height: 96, padding: 10, resize: "vertical" }} value={message} onChange={(e) => setMessage(e.target.value)} maxLength={500} />
          </label>
          {/* Champ piège (envoyé sous le nom « site ») : hors de l'écran et de la tabulation, seul un robot le remplit.
              Ni son nom ni son libellé ne ressemblent à un champ de fiche de contact, pour qu'aucun remplissage automatique n'y écrive. */}
          <div aria-hidden="true" style={{ position: "absolute", left: -9999, top: "auto", width: 1, height: 1, overflow: "hidden" }}>
            <label>Ne rien écrire ici
              <input name="confirmation_2" tabIndex={-1} autoComplete="off" value={site} onChange={(e) => setSite(e.target.value)} />
            </label>
          </div>
          {erreur && <p ref={alerte} role="alert" style={ERREUR}>{dire(erreur)}</p>}
          <button type="submit" style={PRINCIPAL}>Continuer</button>
          <p style={{ margin: 0, color: MUTED, fontSize: 12.5 }}>{INFORMATION_COURTE}</p>
          <InformationDonnees etabNom={lecture.etablissement.nom} information={lecture.information} />
        </form>
      )}

      {etape === "recap" && (
        <div style={{ display: "grid", gap: 14 }}>
          <span style={{ ...TITRE, margin: 0 }}>Votre demande</span>
          <div style={{ ...CARTE, display: "grid", gap: 4 }}>
            {[...lignes, ["Nom", `${civilite === "mme" ? "Madame " : civilite === "m" ? "Monsieur " : ""}${prenom.trim()} ${nom.trim()}`], ["Téléphone", telephone.trim()], ["E-mail", email.trim()],
              ...(jardinPropose ? [["Jardin", jardin ? "Oui, si la météo le permet" : "Non"]] : []), ...(message.trim() ? [["Message", message.trim()]] : [])].map(([cle, valeur]) => (
              <div key={cle} style={{ overflowWrap: "anywhere", whiteSpace: "pre-wrap" }}><span style={{ color: MUTED }}>{cle} : </span><b>{valeur}</b></div>
            ))}
          </div>
          {attente && <p style={{ margin: 0, color: MUTED, fontSize: 13.5 }}>Cet horaire est à confirmer : votre demande attend la réponse du restaurant.</p>}
          {erreur && <p ref={alerte} role="alert" style={ERREUR}>{dire(erreur)}</p>}
          <button type="button" style={{ ...PRINCIPAL, opacity: envoi ? 0.6 : 1 }} disabled={envoi} onClick={envoyer}>{envoi ? "Envoi…" : attente ? "Envoyer la demande" : "Confirmer la réservation"}</button>
          <button type="button" style={{ ...GROS, width: "100%" }} disabled={envoi} onClick={() => { setErreur(null); setEtape("coordonnees"); }}>Modifier</button>
        </div>
      )}

      {etape === "fait" && (
        <div style={{ display: "grid", gap: 14 }} role="status">
          <p style={{ margin: 0, fontSize: 17, fontWeight: 700 }}>
            {statutFinal === "en_attente" ? "Votre demande est bien reçue. Elle attend la réponse du restaurant." : "Votre réservation est confirmée."}
          </p>
          {resume}
          <p style={{ margin: 0 }}>Pour modifier ou annuler, écrivez à <a href={`mailto:${ADRESSE_CONTACT}`} style={{ color: SOMBRE, fontWeight: 600 }}>{ADRESSE_CONTACT}</a>{appel && <> ou appelez-nous{appel}</>}.</p>
          <p style={{ margin: 0 }}>A presto,<br />la squadra di {lecture.etablissement.nom}</p>
        </div>
      )}
    </div>
  );
}
