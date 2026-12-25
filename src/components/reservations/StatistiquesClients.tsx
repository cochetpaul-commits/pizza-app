"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { BORD_LIGNE, BTN, MAUVAIS, MUTED, OSWALD, TD } from "@/components/ui/charte";
import { nombre } from "@/components/analyse/gabarit";
import { message } from "@/components/reservations/commun";
import { FicheClientCahier } from "@/components/reservations/FicheClientCahier";
import { ListeEtiquettes, PiluleEtiquette } from "@/components/reservations/PiluleEtiquette";
import { TagFrequence, TagStatut } from "@/components/reservations/TagsClient";
import { AIDE, Cadre, LigneBarre, long, pluriel, pourcent } from "@/components/reservations/statistiquesCommun";
import { fetchApi } from "@/lib/fetchApi";
import { couleurEtiquette, type CatalogueEtiquettes } from "@/lib/reservationsEtiquettes";
import { REGLE_FREQUENCE } from "@/lib/reservationsFrequence";
import { CLIENT_NORMAL, niveauxActuels, type NiveauHabitue } from "@/lib/reservationsNiveaux";
import { part } from "@/lib/reservationsStatistiques";
import type { MeilleurStat, StatsFichier } from "@/lib/reservationsStatsClients";

/**
 * Le fichier clients en chiffres (25/12/2026), sous les statistiques du cahier : les meilleurs clients, les statuts, les
 * fréquences et les étiquettes de l'équipe. Tout le fichier, quelle que soit la période choisie plus haut : les visites
 * reprises de l'ancien outil n'ont pas de date. Une ligne du classement ouvre la fiche du client.
 */
type Meilleur = MeilleurStat & { nom: string; prenom: string | null; telephone: string; etiquettes: string[] };
type Lue = { etabId: string; stats: Omit<StatsFichier, "meilleurs"> & { meilleurs: Meilleur[] }; niveaux: NiveauHabitue[]; catalogue: CatalogueEtiquettes };
const PREMIERS = 10;
const nomDe = (m: Meilleur) => [m.prenom, m.nom].filter(Boolean).join(" ") || "Sans nom";
/** « 3 à 8 visites », « 9 visites et plus » : la tranche que compte une ligne du cadre des statuts */
const tranche = (des: number, avant: number | null) => (avant === null ? `${des} visites et plus` : avant - 1 <= des ? pluriel(des, "visite") : `${des} à ${avant - 1} visites`);

export function StatistiquesClients({ etabId, large }: { etabId: string; large: boolean }) {
  const [lue, setLue] = useState<Lue | null>(null), [panne, setPanne] = useState<string | null>(null), [tour, setTour] = useState(0);
  const [tous, setTous] = useState(false), [ouverte, setOuverte] = useState<Meilleur | null>(null);
  useEffect(() => {
    let annule = false;
    (async () => {
      const res = await fetchApi("/api/reservations/statistiques/clients", { headers: { "x-etablissement-id": etabId } }).catch(() => null);
      const j = res ? ((await res.json().catch(() => null)) as (Omit<Lue, "etabId"> & { error?: string }) | null) : null;
      if (annule) return;
      if (!res?.ok || !j?.stats) { setPanne(j?.error ?? "Connexion perdue : le fichier clients n'a pas pu être lu."); return; }
      setPanne(null); setLue({ ...j, etabId });
    })();
    return () => { annule = true; };
  }, [etabId, tour]);
  // En fermant la fiche, le clavier revient sur la ligne du client
  const retour = useRef<HTMLButtonElement | null>(null);
  const fermer = useCallback(() => { setOuverte(null); retour.current?.focus(); }, []), relire = useCallback(() => setTour((n) => n + 1), []);

  const l = lue?.etabId === etabId ? lue : null;
  const corps = () => {
    const alerte = panne && <div role="alert" style={{ ...message(MAUVAIS), display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center" }}><span style={{ flex: "1 1 220px" }}>{l ? "Ces chiffres n'ont pas pu être mis à jour : ils datent de la lecture d'avant." : panne}</span><button type="button" style={{ ...BTN, minHeight: 40 }} onClick={() => { setPanne(null); relire(); }}>Réessayer</button></div>;
    if (!l) return alerte || <div role="status" style={{ ...AIDE, padding: 24, textAlign: "center" }}>Lecture du fichier clients…</div>;
    const { stats: s, catalogue } = l, niveaux = niveauxActuels(l.niveaux), venus = s.frequences.filter((f) => f.cle !== "nouveau" && f.clients > 0), connues = venus.reduce((n, f) => n + f.clients, 0);
    if (s.total === 0) return <div style={AIDE}>Le fichier clients est vide.</div>;
    const montres = tous ? s.meilleurs : s.meilleurs.slice(0, PREMIERS);
    return (<>{alerte && <div style={{ marginBottom: 14 }}>{alerte}</div>}
      <div style={{ display: "grid", gridTemplateColumns: large ? "repeat(2, minmax(0, 1fr))" : "minmax(0, 1fr)", gap: 14, alignItems: "start" }}>
        <Cadre titre="Meilleurs clients" sous="Par nombre de visites, ancien outil compris. Touchez un client pour ouvrir sa fiche. Les clients bloqués n'y sont pas.">
          {s.meilleurs.length === 0 ? <div style={AIDE}>Aucune visite notée pour l&apos;instant.</div> : <ol style={{ listStyle: "none", margin: 0, padding: 0, border: `1px solid ${BORD_LIGNE}`, borderRadius: 10, overflow: "hidden" }}>
            {montres.map((m, i) => {
              return (
                <li key={m.id} style={{ borderTop: i > 0 ? `1px solid ${BORD_LIGNE}` : "none" }}>
                  <button type="button" onClick={(e) => { retour.current = e.currentTarget; setOuverte(m); }} style={{ ...TD, border: "none", width: "100%", minHeight: 52, display: "flex", alignItems: "center", gap: 10, background: "transparent", textAlign: "left", cursor: "pointer", fontFamily: "inherit", color: "inherit" }}>
                    <span style={{ fontFamily: OSWALD, fontSize: 15, color: MUTED, width: 22, flex: "none", textAlign: "right" }}>{i + 1}</span>
                    <span style={{ flex: 1, minWidth: 0, display: "grid", gap: 4 }}>
                      <span style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}><b style={{ overflowWrap: "anywhere" }}>{nomDe(m)}</b><TagStatut niveaux={l.niveaux} venues={m.visites} court /><TagFrequence frequence={m.frequence} court /></span>
                      {m.etiquettes.length > 0 && <span style={{ display: "flex", flexWrap: "wrap", gap: 6 }}><ListeEtiquettes catalogue={catalogue} noms={m.etiquettes} max={3} /></span>}
                      {m.derniere && <span style={{ ...AIDE, fontSize: 12.5 }}>Dernière visite notée le {long(m.derniere)}</span>}
                    </span>
                    <span style={{ flex: "none", textAlign: "right" }}><b style={{ fontFamily: OSWALD, fontSize: 18 }}>{nombre(m.visites)}</b><span style={{ ...AIDE, fontSize: 12, display: "block" }}>visite{m.visites > 1 ? "s" : ""}</span></span>
                  </button>
                </li>
              );
            })}
          </ol>}
          {s.meilleurs.length > PREMIERS && <button type="button" aria-expanded={tous} style={{ ...BTN, minHeight: 40, marginTop: 10 }} onClick={() => setTous((v) => !v)}>{tous ? `Voir les ${PREMIERS} premiers` : `Voir les ${s.meilleurs.length} premiers`}</button>}
        </Cadre>
        <div style={{ display: "grid", gap: 14, gridTemplateColumns: "minmax(0, 1fr)" }}>
          <Cadre titre="Statut des clients" sous={`Selon le nombre de visites, sur ${pluriel(s.total, "client")}${s.bloques > 0 ? `, dont ${pluriel(s.bloques, "bloqué")}` : ""}.`}>
            {niveaux.length === 0 ? <div style={AIDE}>Aucun statut réglé.</div> : <div style={{ display: "grid", gap: 14 }}>
              {[...niveaux.map((n, i) => ({ nom: n.nom, venues: n.des, de: tranche(n.des, niveaux[i + 1]?.des ?? null), clients: s.statuts[i]?.clients ?? 0 })).reverse(), { nom: CLIENT_NORMAL, venues: 0, de: niveaux[0].des === 1 ? "pas encore venu" : `moins de ${niveaux[0].des} visites`, clients: s.aucun }].map((x) => { const p = part(x.clients, s.total) ?? 0; return <LigneBarre key={x.nom} nom={<span style={{ display: "inline-flex", flexWrap: "wrap", alignItems: "center", gap: "2px 8px" }}><TagStatut niveaux={l.niveaux} venues={x.venues} titre={`${x.nom} : ${x.de}`} /><span style={{ ...AIDE, fontWeight: 400 }}>{x.de}</span></span>} valeur={nombre(x.clients)} detail={pourcent(p)} taux={p} />; })}
            </div>}
          </Cadre>
          <Cadre titre="Fréquence" sous="Selon les dates de visite notées dans le cahier, pour les clients dont elle est connue.">
            <div style={{ display: "grid", gap: 14 }}>
              {connues === 0 && <div style={AIDE}>Aucune fréquence connue pour l&apos;instant.</div>}
              {venus.map((f) => { const p = part(f.clients, connues) ?? 0; return <div key={f.cle} title={REGLE_FREQUENCE[f.cle]}><LigneBarre nom={<TagFrequence frequence={f.cle} />} valeur={nombre(f.clients)} detail={pourcent(p)} taux={p} /></div>; })}
              {s.frequenceInconnue > 0 && <div style={AIDE}>{pluriel(s.frequenceInconnue, "client")} sans fréquence pour l&apos;instant : leurs visites reprises de l&apos;ancien outil n&apos;ont pas de date. Elle viendra avec leurs prochaines visites.</div>}
            </div>
          </Cadre>
          <Cadre titre="Étiquettes de l'équipe" sous={s.avecEtiquette > 0 ? `${pluriel(s.avecEtiquette, "client")} avec au moins une étiquette.` : undefined}>
            {s.etiquettes.length === 0 ? <div style={AIDE}>Aucune étiquette posée pour l&apos;instant.</div> : <div style={{ display: "grid", gap: 14 }}>
              {s.etiquettes.map((c) => (
                <div key={c.categorie}>
                  <div style={{ fontSize: 13.5, fontWeight: 600, marginBottom: 6 }}>{c.nom}</div>
                  <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "flex", flexWrap: "wrap", gap: 6 }}>{c.liste.map((e) => <li key={e.nom} style={{ maxWidth: "100%" }}><PiluleEtiquette nom={`${e.nom} · ${nombre(e.clients)}`} couleur={couleurEtiquette(catalogue, e.nom)} /></li>)}</ul>
                </div>
              ))}
            </div>}
          </Cadre>
        </div>
      </div>
    </>);
  };
  return (
    <section style={{ marginTop: 28 }} aria-labelledby="stats-clients">
      <h2 id="stats-clients" style={{ fontFamily: OSWALD, fontSize: 22, fontWeight: 600, textTransform: "uppercase", margin: 0 }}>Vos clients</h2>
      <div style={{ ...AIDE, margin: "4px 0 14px" }}>Tout le fichier clients, quelle que soit la période choisie plus haut.</div>
      {corps()}
      {ouverte && <FicheClientCahier key={ouverte.id} id={ouverte.id} nom={nomDe(ouverte)} telephone={ouverte.telephone} fermer={fermer} surEnregistrement={relire} />}
    </section>
  );
}
