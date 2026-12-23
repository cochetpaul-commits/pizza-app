"use client";

import React, { useState, type CSSProperties } from "react";
import { ACCENT, BORD, BTN, CHAMP, INTERTITRE, MAUVAIS, MUTED, TD, TH, filtre } from "@/components/ui/charte";
import { VoletDroit } from "@/components/produits/BaseProduits";
import { fetchApi } from "@/lib/fetchApi";
import { PAS_POSSIBLES, PLAFOND, creneaux, lireHeure, type Capacites, type ExceptionResa, type Fermeture, type ReglagesResa, type ServiceResa } from "@/lib/reservations";

/**
 * Réglages du cahier de réservations (23/12/2026), managers et direction : horaires de chaque service, jours
 * d'ouverture, écart entre les créneaux, places par zone, limites qui déclenchent une alerte, exceptions par date
 * sur un service, fermetures exceptionnelles.
 * Le cahier prévient quand une réservation sort de ces règles, il ne la refuse pas.
 */
const SERVICES: ServiceResa[] = ["midi", "soir"];
const LIBELLE: Record<ServiceResa, string> = { midi: "Midi", soir: "Soir" };
// Du lundi au dimanche à l'écran ; l'indice est celui du calendrier (0 = dimanche)
const JOURS: { indice: number; nom: string }[] = [
  { indice: 1, nom: "Lundi" }, { indice: 2, nom: "Mardi" }, { indice: 3, nom: "Mercredi" }, { indice: 4, nom: "Jeudi" },
  { indice: 5, nom: "Vendredi" }, { indice: 6, nom: "Samedi" }, { indice: 0, nom: "Dimanche" },
];
const ETIQUETTE: CSSProperties = { ...INTERTITRE, display: "block", marginBottom: 6 };
const AIDE: CSSProperties = { fontSize: 12.5, color: MUTED, lineHeight: 1.45, marginTop: 6 };
const nombre = (v: number | null) => (v == null ? "" : String(v));
/** Une exception en cours de saisie : les champs chiffrés restent du texte tant qu'on tape */
type Saisie = { du: string; au: string; service: ServiceResa; ferme: boolean; debut: string; fin: string; max: string; motif: string };
const enSaisie = (e: ExceptionResa): Saisie => ({ du: e.du, au: e.au, service: e.service, ferme: e.ferme, debut: e.debut ?? "", fin: e.fin ?? "", max: nombre(e.maxParCreneau), motif: e.motif });

export function Reglages({ reglages, capacites, fermer, enregistres }: {
  reglages: ReglagesResa;
  capacites: Capacites;
  fermer: () => void;
  enregistres: (r: ReglagesResa, c: Capacites) => void;
}) {
  const [horaires, setHoraires] = useState(reglages.horaires);
  const [ouverture, setOuverture] = useState(reglages.ouverture);
  const [pas, setPas] = useState(reglages.pas);
  const [maxParCreneau, setMaxParCreneau] = useState(nombre(reglages.maxParCreneau));
  const [groupeMax, setGroupeMax] = useState(nombre(reglages.groupeMax));
  const [salle, setSalle] = useState(nombre(capacites.salle));
  const [pergolas, setPergolas] = useState(nombre(capacites.pergolas));
  const [jardin, setJardin] = useState(nombre(capacites.jardin));
  const [exceptions, setExceptions] = useState<Saisie[]>(() => reglages.exceptions.map(enSaisie));
  const [fermetures, setFermetures] = useState<Fermeture[]>(reglages.fermetures);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  const changerHeure = (s: ServiceResa, borne: "debut" | "fin", v: string) => setHoraires((h) => ({ ...h, [s]: { ...h[s], [borne]: v } }));
  const basculer = (indice: number, s: ServiceResa) => setOuverture((o) => o.map((j, i) => (i === indice ? { ...j, [s]: !j[s] } : j)));
  const changerFermeture = (i: number, champ: keyof Fermeture, v: string) => setFermetures((f) => f.map((x, k) => (k === i ? { ...x, [champ]: v, ...(champ === "du" && (!x.au || x.au < v) ? { au: v } : {}) } : x)));

  const changerException = (i: number, maj: Partial<Saisie>) => setExceptions((x) => x.map((e, k) => (k === i ? { ...e, ...maj, ...(maj.du && (!e.au || e.au < maj.du) ? { au: maj.du } : {}) } : e)));

  /** Ce qui ne tient pas debout est dit ici, avant l'envoi : le serveur, lui, remettrait la valeur de départ sans prévenir */
  const controler = (): string | null => {
    for (const s of SERVICES) {
      const debut = lireHeure(horaires[s].debut), fin = lireHeure(horaires[s].fin);
      if (!debut || !fin) return `Les horaires du ${LIBELLE[s].toLowerCase()} ne sont pas complets.`;
      if (debut > fin) return `Le ${LIBELLE[s].toLowerCase()} finit avant de commencer.`;
      if (s === "midi" && fin >= "16:00") return "Le dernier créneau du midi doit être avant 16 h.";
      if (s === "soir" && debut < "16:00") return "Le premier créneau du soir doit être à partir de 16 h.";
    }
    const chiffres: [string, string, number, number][] = [
      ["Couverts par créneau", maxParCreneau, 1, PLAFOND.maxParCreneau], ["Seuil de groupe", groupeMax, 2, PLAFOND.groupeMax],
      ["Places en salle", salle, 1, PLAFOND.places], ["Places sous les pergolas", pergolas, 1, PLAFOND.places], ["Places au jardin", jardin, 1, PLAFOND.places],
    ];
    for (const [libelle, v, min, max] of chiffres) {
      if (v.trim() && (!/^\d+$/.test(v.trim()) || Number(v) < min || Number(v) > max)) return `${libelle} : un nombre entier entre ${min} et ${max}.`;
    }
    // Les places servent aussi au taux de remplissage des analyses : elles se changent, elles ne s'effacent pas d'ici
    if (capacites.salle != null && !salle.trim()) return "Indiquez le nombre de places en salle.";
    if (capacites.jardin != null && !jardin.trim()) return "Indiquez le nombre de places au jardin.";
    if (pergolas.trim() && !salle.trim()) return "Indiquez aussi les places en salle, sans celles des pergolas.";
    for (const e of exceptions) {
      const nom = `L'exception du ${LIBELLE[e.service].toLowerCase()}${e.du ? ` du ${e.du.slice(8)}/${e.du.slice(5, 7)}` : ""}`;
      if (!e.du || !e.au) return "Une exception n'a pas ses deux dates.";
      if (e.au < e.du) return `${nom} finit avant de commencer.`;
      if (e.ferme) continue;
      if (!!e.debut !== !!e.fin) return `${nom} : indiquez le premier et le dernier créneau, ou aucun des deux.`;
      if (e.debut && e.fin) {
        if (e.debut > e.fin) return `${nom} : le dernier créneau est avant le premier.`;
        if (e.service === "midi" ? e.fin >= "16:00" : e.debut < "16:00") return `${nom} : le midi s'arrête avant 16 h, le soir commence à partir de 16 h.`;
      }
      if (e.max.trim() && (!/^\d+$/.test(e.max.trim()) || Number(e.max) < 1 || Number(e.max) > PLAFOND.maxParCreneau)) return `${nom} : couverts par créneau entre 1 et ${PLAFOND.maxParCreneau}.`;
    }
    for (const f of fermetures) {
      if (!f.du || !f.au) return "Une fermeture exceptionnelle n'a pas ses deux dates.";
      if (f.au < f.du) return "Une fermeture exceptionnelle finit avant de commencer.";
    }
    return null;
  };

  const enregistrer = async () => {
    const probleme = controler();
    if (probleme) { setErreur(probleme); return; }
    setEnvoi(true); setErreur(null);
    const corps = {
      reglages: { horaires, ouverture, pas, maxParCreneau: maxParCreneau.trim() ? Number(maxParCreneau) : null, groupeMax: groupeMax.trim() ? Number(groupeMax) : null, fermetures,
        exceptions: exceptions.map((e) => ({ du: e.du, au: e.au, service: e.service, ferme: e.ferme, debut: e.ferme ? null : e.debut || null, fin: e.ferme ? null : e.fin || null, maxParCreneau: !e.ferme && e.max.trim() ? Number(e.max) : null, motif: e.motif })) },
      capacites: { salle: salle.trim() ? Number(salle) : null, pergolas: pergolas.trim() ? Number(pergolas) : null, jardin: jardin.trim() ? Number(jardin) : null },
    };
    const res = await fetchApi("/api/reservations/reglages", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) }).catch(() => null);
    setEnvoi(false);
    if (!res || !res.ok) {
      const j = res ? ((await res.json().catch(() => null)) as { error?: string } | null) : null;
      setErreur(j?.error ?? "Connexion perdue : les réglages ne sont pas enregistrés.");
      return;
    }
    const j = (await res.json()) as { reglages: ReglagesResa; capacites: Capacites };
    enregistres(j.reglages, j.capacites);
  };

  const court: CSSProperties = { ...CHAMP, width: 110 };
  const apercu = (s: ServiceResa) => {
    const debut = lireHeure(horaires[s].debut), fin = lireHeure(horaires[s].fin);
    if (!debut || !fin || debut > fin) return "";
    const liste = creneaux(s, { ...reglages, horaires: { ...reglages.horaires, [s]: { debut, fin } }, pas });
    return `${liste.length} créneau${liste.length > 1 ? "x" : ""}, de ${liste[0]} à ${liste[liste.length - 1]}`;
  };

  return (
    <VoletDroit titre="Réglages du cahier" sousTitre="Le cahier prévient quand une réservation sort de ces règles, il ne la refuse pas" onFermer={fermer} largeur={560}
      pied={(
        <>
          <span style={{ flex: 1 }} />
          <button type="button" style={BTN} onClick={fermer}>Fermer</button>
          <button type="button" style={{ ...BTN, background: ACCENT, border: `1px solid ${ACCENT}`, color: "#fff", opacity: envoi ? 0.6 : 1 }} disabled={envoi} onClick={enregistrer}>{envoi ? "Enregistrement…" : "Enregistrer"}</button>
        </>
      )}>
      <div style={{ display: "grid", gap: 22 }}>
        <section>
          <span style={ETIQUETTE}>Horaires de réservation</span>
          <div style={{ display: "grid", gap: 10 }}>
            {SERVICES.map((s) => (
              <div key={s} style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <b style={{ width: 44, fontSize: 14 }}>{LIBELLE[s]}</b>
                <input type="time" value={horaires[s].debut} onChange={(e) => changerHeure(s, "debut", e.target.value)} style={court} aria-label={`Premier créneau du ${LIBELLE[s].toLowerCase()}`} />
                <span style={{ color: MUTED, fontSize: 13 }}>à</span>
                <input type="time" value={horaires[s].fin} onChange={(e) => changerHeure(s, "fin", e.target.value)} style={court} aria-label={`Dernier créneau du ${LIBELLE[s].toLowerCase()}`} />
                <span style={{ color: MUTED, fontSize: 12.5 }}>{apercu(s)}</span>
              </div>
            ))}
          </div>
          <div style={AIDE}>Premier et dernier créneau proposés à la réservation, pas les heures d&apos;ouverture de la porte.</div>
        </section>

        <section>
          <span style={ETIQUETTE}>Un créneau toutes les</span>
          <div style={{ display: "flex", gap: 6 }}>
            {PAS_POSSIBLES.map((p) => <button key={p} type="button" style={filtre(pas === p)} onClick={() => setPas(p)}>{p} minutes</button>)}
          </div>
        </section>

        <section>
          <span style={ETIQUETTE}>Jours d&apos;ouverture</span>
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
                      const ouvert = ouverture[indice][s];
                      return (
                        <td key={s} style={{ ...TD, textAlign: "center" }}>
                          <button type="button" aria-pressed={ouvert} style={{ ...filtre(ouvert), minWidth: 78, color: ouvert ? "#1a1a1a" : MUTED }} onClick={() => basculer(indice, s)}>{ouvert ? "Ouvert" : "Fermé"}</button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section>
          <span style={ETIQUETTE}>Places</span>
          <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
            <label style={{ display: "grid", gap: 4, fontSize: 13 }}>{pergolas.trim() ? "Salle" : "Salle, pergolas comprises"}
              <input inputMode="numeric" value={salle} onChange={(e) => setSalle(e.target.value)} style={court} />
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 13 }}>Pergolas
              <input inputMode="numeric" value={pergolas} onChange={(e) => setPergolas(e.target.value)} placeholder="Avec la salle" style={court} />
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 13 }}>Jardin
              <input inputMode="numeric" value={jardin} onChange={(e) => setJardin(e.target.value)} style={court} />
            </label>
          </div>
          <div style={AIDE}>
            {/^\d+$/.test(salle.trim()) && /^\d+$/.test(pergolas.trim()) ? `${Number(salle) + Number(pergolas)} places à l'abri, salle et pergolas ensemble. ` : "Pour compter les pergolas à part, indiquez leurs places et retirez-les de la salle. "}
            Les places à l&apos;abri et celles du jardin sont les mêmes que dans Objectifs : les changer ici change aussi le taux de remplissage des analyses.
          </div>
        </section>

        <section>
          <span style={ETIQUETTE}>Alertes</span>
          <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
            <label style={{ display: "grid", gap: 4, fontSize: 13 }}>Couverts au plus par créneau
              <input inputMode="numeric" value={maxParCreneau} onChange={(e) => setMaxParCreneau(e.target.value)} placeholder="Sans limite" style={{ ...court, width: 130 }} />
            </label>
            <label style={{ display: "grid", gap: 4, fontSize: 13 }}>Groupe à partir de plus de
              <input inputMode="numeric" value={groupeMax} onChange={(e) => setGroupeMax(e.target.value)} placeholder="Sans seuil" style={{ ...court, width: 130 }} />
            </label>
          </div>
          <div style={AIDE}>La limite par créneau étale les arrivées pour la cuisine. Au-delà du seuil de groupe, la réservation est signalée à valider par un responsable.</div>
        </section>

        <section>
          <span style={ETIQUETTE}>Exceptions sur un service</span>
          <div style={{ display: "grid", gap: 10 }}>
            {exceptions.length === 0 && <span style={{ fontSize: 13, color: MUTED }}>Aucune exception prévue.</span>}
            {exceptions.map((e, i) => (
              <div key={i} style={{ display: "grid", gap: 8, background: "#f7f3ec", borderRadius: 10, padding: "10px 12px" }}>
                <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                  <input type="date" value={e.du} onChange={(x) => changerException(i, { du: x.target.value })} style={{ ...CHAMP, width: 150 }} aria-label="Premier jour de l'exception" />
                  <span style={{ color: MUTED, fontSize: 13 }}>au</span>
                  <input type="date" value={e.au} min={e.du || undefined} onChange={(x) => changerException(i, { au: x.target.value })} style={{ ...CHAMP, width: 150 }} aria-label="Dernier jour de l'exception" />
                  <span style={{ flex: 1 }} />
                  <button type="button" style={{ ...BTN, border: "none", background: "transparent", color: MAUVAIS, padding: "6px 4px" }} onClick={() => setExceptions((x) => x.filter((_, k) => k !== i))}>Retirer</button>
                </div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {SERVICES.map((s) => <button key={s} type="button" style={filtre(e.service === s)} onClick={() => { if (e.service !== s) changerException(i, { service: s, debut: "", fin: "" }); }}>{LIBELLE[s]}</button>)}
                  <span style={{ width: 8 }} />
                  <button type="button" style={filtre(e.ferme)} onClick={() => changerException(i, { ferme: true })}>Fermé</button>
                  <button type="button" style={filtre(!e.ferme)} onClick={() => changerException(i, { ferme: false })}>Ouvert autrement</button>
                </div>
                {!e.ferme && (
                  <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", fontSize: 13 }}>
                    <span style={{ color: MUTED }}>Créneaux de</span>
                    <input type="time" value={e.debut} onChange={(x) => changerException(i, { debut: x.target.value })} style={court} aria-label="Premier créneau ce jour-là" />
                    <span style={{ color: MUTED }}>à</span>
                    <input type="time" value={e.fin} onChange={(x) => changerException(i, { fin: x.target.value })} style={court} aria-label="Dernier créneau ce jour-là" />
                    <input inputMode="numeric" value={e.max} onChange={(x) => changerException(i, { max: x.target.value })} placeholder="Habituel" style={{ ...CHAMP, width: 96 }} aria-label="Couverts par créneau ce jour-là" />
                    <span style={{ color: MUTED }}>couverts par créneau</span>
                  </div>
                )}
                <input value={e.motif} onChange={(x) => changerException(i, { motif: x.target.value })} placeholder="Motif (réveillon, privatisation, jour férié…)" style={{ ...CHAMP, width: "100%" }} />
              </div>
            ))}
            <div><button type="button" style={BTN} onClick={() => setExceptions((x) => [...x, { du: "", au: "", service: "soir", ferme: false, debut: "", fin: "", max: "", motif: "" }])}>Ajouter une exception</button></div>
          </div>
          <div style={AIDE}>Pour un jour ou une période : un service fermé, ou ouvert avec d&apos;autres horaires ou une autre limite par créneau. Ce qui est laissé vide garde le réglage habituel. Une exception « ouvert » ouvre aussi un jour habituellement fermé.</div>
        </section>

        <section>
          <span style={ETIQUETTE}>Fermetures exceptionnelles</span>
          <div style={{ display: "grid", gap: 8 }}>
            {fermetures.length === 0 && <span style={{ fontSize: 13, color: MUTED }}>Aucune fermeture prévue.</span>}
            {fermetures.map((f, i) => (
              <div key={i} style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                <input type="date" value={f.du} onChange={(e) => changerFermeture(i, "du", e.target.value)} style={{ ...CHAMP, width: 150 }} aria-label="Premier jour de fermeture" />
                <span style={{ color: MUTED, fontSize: 13 }}>au</span>
                <input type="date" value={f.au} min={f.du || undefined} onChange={(e) => changerFermeture(i, "au", e.target.value)} style={{ ...CHAMP, width: 150 }} aria-label="Dernier jour de fermeture" />
                <input value={f.motif} onChange={(e) => changerFermeture(i, "motif", e.target.value)} placeholder="Motif (congés, privatisation…)" style={{ ...CHAMP, flex: "1 1 140px", minWidth: 0 }} />
                <button type="button" style={{ ...BTN, border: "none", background: "transparent", color: MAUVAIS, padding: "6px 4px" }} onClick={() => setFermetures((x) => x.filter((_, k) => k !== i))}>Retirer</button>
              </div>
            ))}
            <div><button type="button" style={BTN} onClick={() => setFermetures((x) => [...x, { du: "", au: "", motif: "" }])}>Ajouter une fermeture</button></div>
          </div>
        </section>

        {erreur && <div style={{ borderRadius: 10, background: "#f7f3ec", boxShadow: `inset 6px 0 0 ${MAUVAIS}`, padding: "10px 14px 10px 18px", fontSize: 13 }}>{erreur}</div>}
      </div>
    </VoletDroit>
  );
}
