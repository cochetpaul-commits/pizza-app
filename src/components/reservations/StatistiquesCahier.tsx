"use client";

import React, { useEffect, useId, useState, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import { ACCENT, ATTENTION, BORD, BORD_LIGNE, BTN, CADRE, CHAMP, FAIBLE, INTERTITRE, MAUVAIS, MUTED, OSWALD, SOMBRE, TD, TH, filtre as pilule, h1 } from "@/components/ui/charte";
import { EtatVide } from "@/components/ui/EtatVide";
import { COULEUR_MIDI, COULEUR_SOIR, nombre, pct } from "@/components/analyse/gabarit";
import { ETIQUETTE, message } from "@/components/reservations/commun";
import { useBureau, useLargeurMin } from "@/hooks/useBureau";
import { useEtablissement } from "@/lib/EtablissementContext";
import { getParisDate } from "@/lib/dateHelpers";
import { fetchApi } from "@/lib/fetchApi";
import { LIBELLE_ORIGINE, decalerJour } from "@/lib/reservations";
import { moisAvant } from "@/lib/reservationsFrequence";
import { graduations, grouper, nombreJours, part, pasPour, tauxAnnulation, tauxNoShow, type Groupe, type Pas, type StatClients, type StatService, type Statistiques } from "@/lib/reservationsStatistiques";

/**
 * Les statistiques du cahier (25/12/2026), pour les managers et la direction : couverts, remplissage, no-shows, annulations,
 * origine des réservations, nouveaux clients. Tout est compté par /api/reservations/statistiques, qui ne rend aucun nom.
 * La journée en cours n'est jamais comptée. Chaque graphique a ses chiffres écrits, ou en tableau.
 */
type Lue = { cle: string; du: string; au: string; debutCahier: string | null; stats: Statistiques; clients: StatClients; precedent: { du: string; au: string; stats: StatService } | null };
const PERIODES = [["7j", "7 jours"], ["30j", "30 jours"], ["3m", "3 mois"], ["12m", "12 mois"]] as const;
type Periode = (typeof PERIODES)[number][0];
const JOURS = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];
const bornes = (p: Periode, hier: string) => ({ du: p === "7j" ? decalerJour(hier, -6) : p === "30j" ? decalerJour(hier, -29) : decalerJour(moisAvant(hier, p === "3m" ? 3 : 12), 1), au: hier });
const dater = (j: string, o: Intl.DateTimeFormatOptions) => new Date(`${j}T12:00:00Z`).toLocaleDateString("fr-FR", { timeZone: "UTC", ...o });
const long = (j: string) => dater(j, { day: "numeric", month: "long", year: "numeric" });
const pourcent = (n: number | null) => (n == null ? "–" : pct(n, n > 0 && n < 10 ? 1 : 0));
const pluriel = (n: number, mot: string) => `${nombre(n)} ${mot}${n > 1 ? "s" : ""}`;
const nomGroupe = (g: Groupe, pas: Pas) => (pas === "jour" ? dater(g.du, { weekday: "long", day: "numeric", month: "long" }) : pas === "mois" ? dater(g.du, { month: "long", year: "numeric" }) : `du ${dater(g.du, { day: "numeric", month: "short" })} au ${dater(g.au, { day: "numeric", month: "short" })}`);
const nomCourt = (g: Groupe, pas: Pas) => (pas === "mois" ? dater(g.du, { month: "short" }) : dater(g.du, { day: "numeric", month: "numeric" }));
const remplissage = (s: StatService) => (s.placesAbri == null ? null : part(s.abri, s.placesAbri));

const DROITE: CSSProperties = { ...TD, textAlign: "right", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" };
const TH_D: CSSProperties = { ...TH, textAlign: "right" };
const AIDE: CSSProperties = { fontSize: 13, color: MUTED, lineHeight: 1.45 };

function Cadre({ titre, sous, children }: { titre: string; sous?: ReactNode; children: ReactNode }) {
  return (
    <section style={{ ...CADRE, padding: 16, minWidth: 0 }}>
      <h2 style={{ fontFamily: OSWALD, fontSize: 16, fontWeight: 600, textTransform: "uppercase", letterSpacing: ".02em", margin: 0 }}>{titre}</h2>
      {sous && <div style={{ ...AIDE, marginTop: 4 }}>{sous}</div>}
      <div style={{ marginTop: 12 }}>{children}</div>
    </section>
  );
}
function Chiffre({ libelle, valeur, sous, couleur = SOMBRE }: { libelle: string; valeur: string; sous: ReactNode; couleur?: string }) {
  return (
    <div style={{ ...CADRE, padding: "12px 14px", minWidth: 0 }}>
      <div style={INTERTITRE}>{libelle}</div>
      <div style={{ fontFamily: OSWALD, fontWeight: 600, fontSize: 30, lineHeight: 1.2, color: couleur, marginTop: 4 }}>{valeur}</div>
      <div style={{ ...AIDE, fontSize: 12.5 }}>{sous}</div>
    </div>
  );
}
const Repere = ({ couleur, nom }: { couleur: string; nom: string }) => <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}><span aria-hidden="true" style={{ width: 12, height: 12, borderRadius: 3, background: couleur }} />{nom}</span>;

const HAUTEUR = 180;
/** Les couverts en barres, midi en bas et soir au-dessus. Survoler, toucher ou atteindre au clavier une barre donne ses chiffres. */
function BarresCouverts({ groupes, pas, debutCahier }: { groupes: Groupe[]; pas: Pas; debutCahier: string | null }) {
  // Rien de compté : fermé, ou avant la première réservation du cahier
  const sansService = (g: Groupe) => (debutCahier && g.au < debutCahier ? "avant le cahier" : "fermé");
  const [vu, setVu] = useState<string | null>(null);
  const reperes = graduations(Math.max(0, ...groupes.map((g) => g.midi + g.soir))), haut = reperes[reperes.length - 1] || 1;
  const px = (n: number) => (n / haut) * HAUTEUR, chaque = Math.max(1, Math.ceil(groupes.length / 8)), montre = groupes.find((g) => g.cle === vu);
  return (
    <div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "6px 16px", alignItems: "center", fontSize: 13, minHeight: 40, marginBottom: 8 }}>
        <Repere couleur={COULEUR_MIDI} nom="Midi" /><Repere couleur={COULEUR_SOIR} nom="Soir" />
        <span role="status" style={{ marginLeft: "auto", color: montre ? SOMBRE : MUTED, textAlign: "right" }}>
          {montre ? <><b>{nomGroupe(montre, pas)}</b> : {montre.ouvert ? `midi ${nombre(montre.midi)}, soir ${nombre(montre.soir)}` : sansService(montre)}</> : "Touchez une barre pour ses chiffres."}
        </span>
      </div>
      <div style={{ display: "flex", gap: 8 }}>
        <div aria-hidden="true" style={{ position: "relative", height: HAUTEUR, width: 34, flex: "none" }}>
          {reperes.map((n) => <span key={n} style={{ position: "absolute", right: 0, bottom: px(n), transform: "translateY(50%)", fontSize: 11, color: MUTED, fontVariantNumeric: "tabular-nums" }}>{nombre(n)}</span>)}
        </div>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ position: "relative", height: HAUTEUR }}>
            {reperes.map((n) => <span key={n} aria-hidden="true" style={{ position: "absolute", left: 0, right: 0, bottom: px(n), borderTop: `1px solid ${n === 0 ? FAIBLE : BORD_LIGNE}` }} />)}
            <div style={{ position: "absolute", inset: 0, display: "flex", gap: 2 }} onPointerLeave={(e) => { if (e.pointerType === "mouse") setVu(null); }}>
              {groupes.map((g) => (
                <button key={g.cle} type="button" aria-label={`${nomGroupe(g, pas)} : ${g.ouvert ? `midi ${g.midi}, soir ${g.soir} couverts` : sansService(g)}`} onPointerEnter={() => setVu(g.cle)} onFocus={() => setVu(g.cle)} onClick={() => setVu(g.cle)}
                  style={{ flex: 1, minWidth: 0, height: "100%", padding: 0, border: "none", borderRadius: 4, background: vu === g.cle ? "rgba(26,26,26,.06)" : "transparent", display: "flex", flexDirection: "column", justifyContent: "flex-end", alignItems: "center", gap: 2, cursor: "pointer" }}>
                  {g.soir > 0 && <span style={{ width: "72%", maxWidth: 28, height: Math.max(2, px(g.soir) - (g.midi > 0 ? 2 : 0)), background: COULEUR_SOIR, borderRadius: "4px 4px 0 0" }} />}
                  {g.midi > 0 && <span style={{ width: "72%", maxWidth: 28, height: Math.max(2, px(g.midi)), background: COULEUR_MIDI, borderRadius: g.soir > 0 ? 0 : "4px 4px 0 0" }} />}
                </button>
              ))}
            </div>
          </div>
          <div aria-hidden="true" style={{ display: "flex", gap: 2, marginTop: 6 }}>
            {groupes.map((g, i) => <span key={g.cle} style={{ flex: 1, minWidth: 0, display: "flex", justifyContent: "center", overflow: "visible", whiteSpace: "nowrap", fontSize: 11, color: MUTED }}>{i % chaque === 0 ? nomCourt(g, pas) : ""}</span>)}
          </div>
        </div>
      </div>
      <details style={{ marginTop: 12 }}>
        <summary style={{ cursor: "pointer", fontSize: 13, fontWeight: 600, minHeight: 32 }}>Voir les chiffres en tableau</summary>
        <div style={{ maxHeight: 320, overflow: "auto", border: `1px solid ${BORD}`, borderRadius: 10 }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead><tr><th style={TH}>{pas === "jour" ? "Jour" : pas === "mois" ? "Mois" : "Semaine"}</th><th style={TH_D}>Midi</th><th style={TH_D}>Soir</th><th style={TH_D}>Total</th></tr></thead>
            <tbody>{groupes.map((g) => <tr key={g.cle}><td style={TD}>{nomGroupe(g, pas)}</td>{g.ouvert ? <><td style={DROITE}>{nombre(g.midi)}</td><td style={DROITE}>{nombre(g.soir)}</td><td style={DROITE}><b>{nombre(g.midi + g.soir)}</b></td></> : <td style={{ ...DROITE, color: MUTED }} colSpan={3}>{sansService(g)}</td>}</tr>)}</tbody>
          </table>
        </div>
      </details>
    </div>
  );
}

/** Une ligne avec sa barre : le chiffre est toujours écrit */
function LigneBarre({ nom, valeur, detail, taux }: { nom: string; valeur: string; detail?: string; taux: number }) {
  return (
    <div style={{ display: "grid", gap: 4 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, fontSize: 13.5 }}><span style={{ fontWeight: 600 }}>{nom}</span><span style={{ textAlign: "right" }}><b>{valeur}</b>{detail && <span style={{ color: MUTED }}> · {detail}</span>}</span></div>
      <div aria-hidden="true" style={{ height: 8, borderRadius: 4, background: BORD_LIGNE, overflow: "hidden" }}><div style={{ height: "100%", width: `${Math.min(100, taux)}%`, background: ACCENT, borderRadius: 4 }} /></div>
    </div>
  );
}

export function StatistiquesCahier() {
  // Deux cadres côte à côte à partir de l'iPad couché : debout, la barre latérale ouverte couperait les tableaux
  const bureau = useBureau(), large = useLargeurMin(1000), id = useId();
  const { current: etab, isGroupView } = useEtablissement();
  const etabId = etab?.id ?? null, piccola = (etab?.slug ?? "").includes("piccola"), hier = getParisDate(-1);
  const [periode, setPeriode] = useState<Periode | null>("30j");
  const [libre, setLibre] = useState<{ du: string; au: string } | null>(null);
  const { du, au } = libre ?? bornes(periode ?? "30j", hier);
  const [lue, setLue] = useState<Lue | null>(null);
  const [panne, setPanne] = useState<{ cle: string; message: string } | null>(null);
  const [tour, setTour] = useState(0);
  // Une année qu'on est en train de taper (0002, 0020…) ne demande rien
  const lisibles = du >= "2000" && au >= "2000", cle = `${etabId ?? ""}|${du}|${au}`;
  useEffect(() => {
    if (!etabId || piccola || isGroupView || !lisibles) return;
    let annule = false;
    (async () => {
      const res = await fetchApi(`/api/reservations/statistiques?du=${du}&au=${au}`, { headers: { "x-etablissement-id": etabId } }).catch(() => null);
      const j = res ? ((await res.json().catch(() => null)) as (Omit<Lue, "cle"> & { error?: string }) | null) : null;
      if (annule) return;
      if (!res?.ok || !j?.stats) { setPanne({ cle, message: j?.error ?? "Connexion perdue : les statistiques n'ont pas pu être lues." }); return; }
      setPanne(null); setLue({ ...j, cle });
    })();
    return () => { annule = true; };
  }, [cle, etabId, piccola, isGroupView, du, au, lisibles, tour]);

  const cadrePage: CSSProperties = { maxWidth: 1100, margin: "0 auto", padding: bureau ? "18px 28px 80px" : "12px 14px 80px" };
  const tete = <div style={{ marginBottom: 16 }}><Link href="/reservations" style={{ fontSize: 13, color: MUTED, textDecoration: "none" }}>‹ Cahier de réservations</Link><h1 style={{ ...h1(bureau), marginTop: 8 }}>Statistiques</h1></div>;
  if (isGroupView || !etab || !etabId) return <div style={cadrePage}>{tete}<EtatVide titre="Choisissez un établissement" texte="Les statistiques du cahier se lisent par restaurant." /></div>;
  if (piccola) return <div style={cadrePage}>{tete}<EtatVide titre="Cahier ouvert à Bello Mio" texte="Les réservations de Piccola Mia ne sont pas encore tenues ici." /></div>;

  const enPanne = panne?.cle === cle ? panne.message : null, l = !enPanne && lue?.cle.startsWith(`${etabId}|`) ? lue : null, attend = !enPanne && lue?.cle !== cle;
  const changer = (b: { du?: string; au?: string }) => { setPeriode(null); setLibre({ du, au, ...b }); };
  const filtres = (
    <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "flex-end", marginBottom: 14 }}>
      {PERIODES.map(([p, nom]) => <button key={p} type="button" aria-pressed={periode === p} style={{ ...pilule(periode === p), minHeight: 40 }} onClick={() => { setPeriode(p); setLibre(null); }}>{nom}</button>)}
      <div style={{ display: "flex", gap: 8 }}>
        <label htmlFor={`${id}-du`} style={{ ...ETIQUETTE, margin: 0 }}>Du<input id={`${id}-du`} type="date" max={hier} value={du} onChange={(e) => changer({ du: e.target.value })} style={{ ...CHAMP, height: 40, boxSizing: "border-box", display: "block" }} /></label>
        <label htmlFor={`${id}-au`} style={{ ...ETIQUETTE, margin: 0 }}>Au<input id={`${id}-au`} type="date" max={hier} value={au} onChange={(e) => changer({ au: e.target.value })} style={{ ...CHAMP, height: 40, boxSizing: "border-box", display: "block" }} /></label>
      </div>
    </div>
  );
  const corps = () => {
    if (!lisibles) return <div style={message(ATTENTION)}>Choisissez deux dates.</div>;
    if (enPanne) return <div role="alert" style={{ ...message(MAUVAIS), display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center" }}><span style={{ flex: "1 1 220px" }}>{enPanne}</span><button type="button" style={{ ...BTN, minHeight: 40 }} onClick={() => { setPanne(null); setTour((n) => n + 1); }}>Réessayer</button></div>;
    if (!l) return <div role="status" style={{ ...AIDE, padding: 24, textAlign: "center" }}>Chargement…</div>;
    const { stats: s, clients: c } = l, t = s.total, prises = t.reservations + t.noShow + t.annulees;
    if (prises + s.listeAttente === 0) return <EtatVide titre="Aucune réservation sur cette période" texte={l.debutCahier ? `Le cahier est tenu depuis le ${long(l.debutCahier)}.` : "Les chiffres apparaîtront avec les premières réservations du cahier."} />;
    const evolution = l.precedent && l.precedent.stats.couverts > 0 ? ((t.couverts - l.precedent.stats.couverts) / l.precedent.stats.couverts) * 100 : null;
    const pas = pasPour(nombreJours(l.du, l.au)), rempli = remplissage(t), connus = c.nouveaux + c.reviennent;
    const moyenne = (x: { couverts: number; services: number }) => (x.services > 0 ? nombre(x.couverts / x.services, 1) : "–");
    const parService: [string, (x: StatService) => string][] = [
      ["Services ouverts", (x) => nombre(x.services)], ["Réservations", (x) => nombre(x.reservations)], ["Couverts", (x) => nombre(x.couverts)], ["Couverts par service", moyenne],
      ["Couverts par réservation", (x) => (x.reservations > 0 ? nombre(x.couverts / x.reservations, 1) : "–")], ["Remplissage", (x) => pourcent(remplissage(x))], ["No-show", (x) => pourcent(tauxNoShow(x))], ["Annulations", (x) => pourcent(tauxAnnulation(x))],
    ];
    return (
      <div aria-busy={attend} style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 14, opacity: attend ? 0.55 : 1 }}>
        <div style={AIDE}>Du {long(l.du)} au {long(l.au)}. La journée en cours n&apos;est pas comptée.{l.debutCahier && l.debutCahier > l.du ? ` Le cahier est tenu depuis le ${long(l.debutCahier)}.` : ""}</div>
        <div style={{ display: "grid", gridTemplateColumns: bureau ? "repeat(4, minmax(0, 1fr))" : "repeat(2, minmax(0, 1fr))", gap: 10 }}>
          <Chiffre libelle="Couverts" valeur={nombre(t.couverts)} sous={evolution != null ? `${evolution > 0 ? "+" : ""}${pct(evolution)} sur la période d'avant` : pluriel(t.reservations, "réservation")} />
          <Chiffre libelle="Remplissage" valeur={pourcent(rempli)} sous={rempli != null ? "des places à l'abri" : t.placesAbri == null ? "places pas réglées" : "aucun service ouvert"} />
          <Chiffre libelle="No-show" valeur={pourcent(tauxNoShow(t))} couleur={t.noShow > 0 ? MAUVAIS : SOMBRE} sous={`${pluriel(t.noShow, "réservation")}, ${pluriel(t.couvertsNoShow, "couvert")}`} />
          <Chiffre libelle="Annulations" valeur={pourcent(tauxAnnulation(t))} sous={pluriel(t.annulees, "réservation")} />
        </div>
        {s.sansSuite > 0 && <div style={message(ATTENTION)}>{s.sansSuite > 1 ? `${nombre(s.sansSuite)} réservations passées sont restées « attendues » : personne n'a noté si le client est venu. Elles sont comptées comme venues.` : "Une réservation passée est restée « attendue » : personne n'a noté si le client est venu. Elle est comptée comme venue."}</div>}
        <Cadre titre={pas === "jour" ? "Couverts par jour" : pas === "semaine" ? "Couverts par semaine" : "Couverts par mois"}><BarresCouverts key={l.cle} groupes={grouper(s.jours, pas)} pas={pas} debutCahier={l.debutCahier} /></Cadre>
        <div style={{ display: "grid", gridTemplateColumns: large ? "repeat(2, minmax(0, 1fr))" : "minmax(0, 1fr)", gap: 14, alignItems: "start" }}>
          <Cadre titre="Midi et soir" sous="Remplissage : couverts en salle et sous les pergolas, face aux places réglées aujourd'hui, sans les zones fermées. Il peut dépasser 100 % quand une table sert deux fois. Le jardin n'y est pas compté.">
            <div style={{ border: `1px solid ${BORD_LIGNE}`, borderRadius: 10, overflowX: "auto" }}><table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead><tr><th style={TH}><span style={{ position: "absolute", clip: "rect(0 0 0 0)" }}>Mesure</span></th>{["Midi", "Soir", "Total"].map((x) => <th key={x} style={TH_D}>{x}</th>)}</tr></thead>
              <tbody>{parService.map(([nom, f]) => <tr key={nom}><td style={{ ...TD, paddingRight: 4 }}>{nom}</td><td style={DROITE}>{f(s.midi)}</td><td style={DROITE}>{f(s.soir)}</td><td style={DROITE}><b>{f(t)}</b></td></tr>)}</tbody>
            </table></div>
            {t.jardin > 0 && <div style={{ ...AIDE, marginTop: 8 }}>Au jardin : {pluriel(t.jardin, "couvert")}.</div>}
          </Cadre>
          <Cadre titre="Selon le jour" sous="Couverts en moyenne par service ouvert.">
            <div style={{ border: `1px solid ${BORD_LIGNE}`, borderRadius: 10, overflowX: "auto" }}><table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead><tr><th style={TH}>Jour</th><th style={TH_D}>Midi</th><th style={TH_D}>Soir</th></tr></thead>
              <tbody>{s.semaine.map((x, i) => <tr key={JOURS[i]}><td style={TD}>{JOURS[i]}</td><td style={DROITE}>{moyenne(x.midi)}</td><td style={DROITE}>{moyenne(x.soir)}</td></tr>)}</tbody>
            </table></div>
          </Cadre>
          <Cadre titre="Origine des réservations">
            <div style={{ display: "grid", gap: 14 }}>{s.origines.filter((o) => o.origine !== "autre" || o.reservations > 0).map((o) => { const p = part(o.reservations, t.reservations) ?? 0; return <LigneBarre key={o.origine} nom={LIBELLE_ORIGINE[o.origine]} valeur={pourcent(p)} detail={`${nombre(o.reservations)} rés., ${nombre(o.couverts)} couv.`} taux={p} />; })}</div>
          </Cadre>
          <Cadre titre="Nouveaux et fidèles" sous="Un client est nouveau s'il n'était jamais venu avant cette période, ancien outil compris.">
            <div style={{ display: "grid", gap: 14 }}>
              <LigneBarre nom="Nouveaux clients" valeur={nombre(c.nouveaux)} detail={pourcent(part(c.nouveaux, connus))} taux={part(c.nouveaux, connus) ?? 0} />
              <LigneBarre nom="Déjà venus" valeur={nombre(c.reviennent)} detail={pourcent(part(c.reviennent, connus))} taux={part(c.reviennent, connus) ?? 0} />
              {c.sansFiche > 0 && <div style={AIDE}>{pluriel(c.sansFiche, "réservation")} sans fiche client, comme un client de passage sans numéro : on ne peut pas savoir.</div>}
            </div>
          </Cadre>
        </div>
        {s.listeAttente > 0 && <div style={AIDE}>{pluriel(s.listeAttente, "réservation")} en liste d&apos;attente, hors de tous les chiffres.</div>}
      </div>
    );
  };
  return <div style={cadrePage}>{tete}{filtres}{corps()}</div>;
}
