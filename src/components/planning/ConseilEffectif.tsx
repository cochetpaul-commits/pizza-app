"use client";

import { useEffect, useState, type CSSProperties } from "react";
import { fetchApi } from "@/lib/fetchApi";
import { ATTENTION, BON, BORD, CADRE, FAIBLE, INTERTITRE, MUTED, SOMBRE, pastille } from "@/components/ui/charte";
import { SERVICES, type JourConseil, type RythmeEquipe, type Service, type ServiceConseil } from "@/lib/planning/conseilEffectif";

type Donnees = { semaines: number; du: string; au: string; caisse: boolean; rythmes: RythmeEquipe[]; jours: JourConseil[] };
const LIBELLE: Record<Service, string> = { midi: "Midi", soir: "Soir" };
const fr = (j: string) => `${j.slice(8, 10)}/${j.slice(5, 7)}`;

/**
 * Conseil d'effectif sous le budget de la grille (24/12/2026) : par jour et par service, les couverts attendus
 * et, pour chaque équipe, les personnes planifiées face au nombre conseillé. Aligné sur les colonnes du planning.
 */
export function ConseilEffectif({ etabId, lundi, jours, version }: { etabId: string; lundi: string; jours: string[]; version: string }) {
  const [d, setD] = useState<Donnees | null>(null);
  const [erreur, setErreur] = useState(false);

  useEffect(() => {
    let vivant = true;
    (async () => {
      try {
        const r = await fetchApi(`/api/planning/conseil?lundi=${lundi}`);
        if (!vivant) return;
        if (!r.ok) { setErreur(true); return; }
        setErreur(false); setD(await r.json() as Donnees);
      } catch { if (vivant) setErreur(true); }
    })();
    return () => { vivant = false; };
  }, [etabId, lundi, version]);

  if (erreur) return <div style={{ ...CADRE, padding: 12, fontSize: 13, color: MUTED }}>Le conseil d&apos;effectif n&apos;a pas pu être chargé.</div>;
  if (!d) return <div style={{ ...CADRE, padding: 12, fontSize: 13, color: MUTED, textAlign: "center" }}>Calcul du conseil d&apos;effectif…</div>;
  if (!d.caisse) return <div style={{ ...CADRE, padding: 12, fontSize: 13, color: MUTED }}>Conseil d&apos;effectif : aucun couvert de caisse par service sur les {d.semaines} dernières semaines pour cet établissement.</div>;

  const parJour = new Map(d.jours.map((j) => [j.date, j]));
  const grille: CSSProperties = { display: "grid", gridTemplateColumns: "184px repeat(7, minmax(0, 1fr))", alignItems: "stretch", borderTop: `1px solid ${BORD}` };
  const vide = <span style={{ color: FAIBLE }}>–</span>;
  const etat = (planifies: number, conseil: number | null) => (conseil === null ? MUTED : planifies < conseil ? ATTENTION : planifies > conseil ? MUTED : BON);
  const bulle = (s: ServiceConseil) => [
    s.observes ? `${s.observes} service${s.observes > 1 ? "s" : ""} passé${s.observes > 1 ? "s" : ""} ce jour-là : de ${s.mini} à ${s.maxi} couverts` : "Pas d'historique ce jour-là",
    s.reserves ? `${s.reserves} couverts déjà réservés` : null,
    ...s.equipes.map((e) => `${e.equipe} : ${e.planifies} planifié${e.planifies > 1 ? "s" : ""}${e.conseil === null ? "" : `, ${e.conseil} conseillé${e.conseil > 1 ? "s" : ""}`}`),
  ].filter(Boolean).join("\n");

  const cellule = (s: ServiceConseil | undefined) => {
    if (!s) return <div style={{ padding: "8px 6px", textAlign: "center", fontSize: 12.5 }}>{vide}</div>;
    return (
      <div title={bulle(s)} style={{ padding: "8px 6px", textAlign: "center", fontSize: 12, minWidth: 0 }}>
        <div style={{ fontFamily: "Oswald, sans-serif", fontWeight: 700, fontSize: 15, color: SOMBRE, lineHeight: 1.2 }}>{s.attendus === null ? "?" : `≈ ${s.attendus}`}</div>
        <div style={{ fontSize: 11, color: MUTED, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>{s.attendus === null ? "historique court" : "couverts"}</div>
        {s.reserves > 0 && <div style={{ fontSize: 11, color: MUTED, whiteSpace: "nowrap" }}>{s.reserves} réservés</div>}
        <div style={{ display: "grid", gap: 3, marginTop: 5, justifyItems: "center" }}>
          {s.equipes.filter((e) => e.planifies > 0 || e.conseil !== null).map((e) => (
            <span key={e.equipe} style={{ ...pastille(etat(e.planifies, e.conseil)), maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {e.equipe} {e.planifies}{e.conseil === null ? "" : ` / ${e.conseil}`}
            </span>
          ))}
        </div>
      </div>
    );
  };

  const manques = d.jours.reduce((t, j) => t + j.services.reduce((u, s) => u + s.equipes.filter((e) => e.conseil !== null && e.planifies < e.conseil).length, 0), 0);
  return (
    <section aria-label="Conseil d'effectif" style={{ ...CADRE, overflow: "hidden" }}>
      <div style={{ padding: "8px 12px", fontSize: 12, color: MUTED, lineHeight: 1.5 }}>
        Conseil d&apos;effectif · couverts attendus d&apos;après la caisse du {fr(d.du)} au {fr(d.au)} et les réservations · planifiés / conseillés par équipe, brouillons compris
        {manques > 0 && <span style={{ ...pastille(ATTENTION), marginLeft: 8 }}>{manques} service{manques > 1 ? "s" : ""} sous le conseil</span>}
      </div>
      {SERVICES.map((service) => (
        <div key={service} style={grille}>
          <div style={{ padding: "8px 12px", minWidth: 0, alignSelf: "center" }}>
            <div style={{ ...INTERTITRE, fontSize: 10 }}>{LIBELLE[service]}</div>
            <div style={{ fontSize: 11, color: MUTED }}>couverts attendus, équipes</div>
          </div>
          {jours.map((date) => <div key={date} style={{ minWidth: 0 }}>{cellule(parJour.get(date)?.services.find((s) => s.service === service))}</div>)}
        </div>
      ))}
      <div style={{ borderTop: `1px solid ${BORD}`, padding: "8px 12px", fontSize: 12, color: MUTED, lineHeight: 1.5 }}>
        {d.rythmes.length
          ? <>Rythme habituel de la maison : {d.rythmes.map((r) => `${r.equipe}, 1 personne pour ${r.couvertsParPersonne.toLocaleString("fr-FR")} couverts (${r.services} services)`).join(" · ")}. C&apos;est un repère tiré de tes services passés, pas une norme.</>
          : <>Pas encore assez de services passés dans le planning de l&apos;appli pour conseiller un nombre de personnes : seuls les couverts attendus sont affichés.</>}
      </div>
    </section>
  );
}
