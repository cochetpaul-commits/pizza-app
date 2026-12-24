"use client";

import React, { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { ATTENTION, BON, BORD, BORD_LIGNE, BTN, CADRE, CHAMP, FAIBLE, INFO, INTERTITRE, MAUVAIS, MUTED, filtre } from "@/components/ui/charte";
import { LIBELLE_STATUT, compte, creneaux, nomComplet, ouEnBref, type ReglagesResa, type Reservation, type ServiceResa, type StatutResa } from "@/lib/reservations";
import { EtiquettesResa, PastilleOption, type InstantParis } from "@/components/reservations/Reperes";
import { COULEUR_TEINTE, type CatalogueEtiquettes } from "@/lib/reservationsEtiquettes";
import { TOUS_LES_JOURS, phraseRegle, plagesEnClair, plagesOuvertes, reglesDuService, tableOuverte } from "@/lib/reservationsHeures";
import type { PointSouris } from "@/lib/menuFlottant";
import { etatOption } from "@/lib/reservationsPrise";
import { aMontrer, cleNom, occupationTables, sansTable, tablesDe, toutesTables, type PlanSalle as Plan, type SallePlan, type TablePlan, type TableSituee } from "@/lib/reservationsPlan";

/**
 * Plan de salle du cahier de réservations (23/12/2026) : les tables d'une salle, à l'échelle, colorées par l'état
 * de la réservation qui les occupe sur le service choisi. Survoler une table allume sa réservation dans la liste,
 * et l'inverse. Quand des tables ont des heures d'ouverture ce jour-là, « Arrivée à » grise celles qui sont fermées à
 * l'heure choisie ; sans heure, les règles se lisent sous le plan. Les salles et leurs tables se dessinent dans l'atelier (Réglages, « Plans de salle »).
 */
const SERVICES: ServiceResa[] = ["midi", "soir"];
const LIBELLE_SERVICE: Record<ServiceResa, string> = { midi: "Midi", soir: "Soir" };
const OSWALD = "var(--font-oswald), 'Oswald', sans-serif";
export const COULEUR_TABLE: Record<StatutResa, string> = {
  en_attente: ATTENTION, liste_attente: ATTENTION, a_reconfirmer: ATTENTION, confirmee: INFO, reconfirmee: INFO,
  arrivee: BON, assise: BON, addition: BON, terminee: MUTED, annulee: FAIBLE, no_show: MAUVAIS,
};
const places = (t: TablePlan) => (t.min === t.max ? `${t.max} p` : `${t.min}-${t.max} p`);

/** La largeur d'un cadre en pixels, suivie quand la fenêtre change : sert à dessiner la salle à l'échelle */
export function useLargeur<T extends HTMLElement>(): [React.RefObject<T | null>, number] {
  const ref = useRef<T | null>(null);
  const [largeur, setLargeur] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const o = new ResizeObserver(([e]) => setLargeur(e.contentRect.width));
    o.observe(el);
    return () => o.disconnect();
  }, []);
  return [ref, largeur];
}

/** Le rectangle d'un élément dans sa salle, en pourcentage : la salle se dessine à l'échelle quelle que soit sa largeur à l'écran */
export function boite(e: { x: number; y: number; l: number; p: number }, salle: SallePlan): CSSProperties {
  return {
    position: "absolute", left: `${((e.x - e.l / 200) / salle.largeur) * 100}%`, top: `${((e.y - e.p / 200) / salle.profondeur) * 100}%`,
    width: `${(e.l / 100 / salle.largeur) * 100}%`, height: `${(e.p / 100 / salle.profondeur) * 100}%`,
  };
}
export const FOND_SALLE: CSSProperties = { ...CADRE, position: "relative", background: "#faf7f1", overflow: "hidden" };
export const DECOR: CSSProperties = { background: "#e6dfd2", borderRadius: 4, display: "grid", placeItems: "center", color: MUTED, fontSize: 10, overflow: "hidden", whiteSpace: "nowrap" };

export function PlanSalle({ plan, dispose, modifiable, liste, jour, reglages, instant, catalogue, service, changerService, survol, surSurvol, survoler, bouger, quitter, ouvrirResa, nouvelleSur, ouvrirAtelier }: {
  plan: Plan;
  /** Faux tant que les plans n'ont jamais été dessinés dans l'atelier */
  dispose: boolean;
  modifiable: boolean;
  liste: Reservation[];
  jour: string;
  /** Pour les heures d'ouverture des tables */
  reglages: ReglagesResa;
  /** L'heure et le jour qu'il est à Paris (options dépassées) */
  instant: InstantParis;
  /** Les étiquettes « pour les réservations », pour leurs couleurs */
  catalogue: CatalogueEtiquettes | null;
  service: ServiceResa;
  changerService: (s: ServiceResa) => void;
  /** La réservation survolée dans la liste, ou sur le plan */
  survol: string | null;
  surSurvol: (id: string | null) => void;
  /** La souris se pose sur une réservation du plan, puis la quitte : son pop-up s'ouvre et se ferme */
  survoler: (r: Reservation, el: HTMLElement, p: PointSouris) => void;
  bouger: (r: Reservation, el: HTMLElement, p: PointSouris) => void;
  quitter: () => void;
  /** Un clic, un toucher ou Entrée : son pop-up s'ouvre pour de bon */
  ouvrirResa: (r: Reservation, el: HTMLElement) => void;
  /** Appui sur une table libre : nouvelle réservation à cette table */
  nouvelleSur: (t: TableSituee) => void;
  ouvrirAtelier: () => void;
}) {
  const [salleId, setSalleId] = useState<string | null>(null);
  const [detail, setDetail] = useState<string | null>(null);
  const [cadre, largeurPx] = useLargeur<HTMLDivElement>();
  // L'heure d'arrivée regardée ne vaut que pour le jour et le service où elle a été choisie
  const [arrivee, setArrivee] = useState<{ cle: string; heure: string } | null>(null);
  const cleArrivee = `${jour}|${service}`, heureVue = arrivee?.cle === cleArrivee ? arrivee.heure : "";
  const salle = plan.salles.find((s) => s.id === salleId) ?? plan.salles[0] ?? null;

  const occupees = useMemo(() => occupationTables(liste, jour, service), [liste, jour, service]);
  const aPlacer = useMemo(() => sansTable(liste, jour, service, plan), [liste, jour, service, plan]);
  // Les étiquettes et les options ne tiennent pas sur une table dessinée à l'échelle : elles se lisent dessous
  const reperees = useMemo(() => liste.filter((r) => r.jour === jour && r.service === service && compte(r) && r.statut !== "terminee" && ((r.etiquettes ?? []).length > 0 || etatOption(r, instant))), [liste, jour, service, instant]);
  const allumees = useMemo(() => {
    // Seulement si la réservation survolée est du service affiché : sinon la table s'allumerait pour un autre service
    const r = survol ? liste.find((x) => x.id === survol && x.jour === jour && x.service === service) : null;
    return new Set(r ? tablesDe(r.table_label).map(cleNom) : []);
  }, [survol, liste, jour, service]);
  // Seule la souris survole : au doigt, un appui laisserait la ligne allumée
  const survole = (r: Reservation | null) => ({
    onPointerEnter: (e: React.PointerEvent<HTMLElement>) => { if (e.pointerType === "mouse" && r) { surSurvol(r.id); survoler(r, e.currentTarget, { x: e.clientX, y: e.clientY }); } },
    onPointerMove: (e: React.PointerEvent<HTMLElement>) => { if (e.pointerType === "mouse" && r) bouger(r, e.currentTarget, { x: e.clientX, y: e.clientY }); },
    onPointerLeave: (e: React.PointerEvent<HTMLElement>) => { surSurvol(null); if (e.pointerType === "mouse" && r) quitter(); },
  });

  if (!salle) return null;
  const pxParMetre = largeurPx / salle.largeur;
  const tableDetail = detail ? salle.tables.find((t) => t.id === detail) ?? null : null;
  const resasDetail = tableDetail ? occupees.get(cleNom(tableDetail.nom)) ?? [] : [];

  // Les règles d'heures de ce jour et de ce service, sans celles dont les tables ne sont plus au plan
  const noms = new Map(toutesTables(plan).map((t) => [t.id, t.nom]));
  const regles = reglesDuService(jour, service, reglages).filter((x) => x.zone ? plan.salles.some((s) => s.zone === x.zone) : x.tables.some((id) => noms.has(id)));

  return (
    <div style={{ display: "grid", gap: 10 }}>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
        {plan.salles.map((s) => <button key={s.id} type="button" style={filtre(salle.id === s.id)} onClick={() => { setSalleId(s.id); setDetail(null); }}>{s.nom}</button>)}
        <span style={{ flex: 1 }} />
        {SERVICES.map((s) => <button key={s} type="button" style={filtre(service === s)} onClick={() => changerService(s)}>{LIBELLE_SERVICE[s]}</button>)}
        {modifiable && <button type="button" style={BTN} onClick={ouvrirAtelier}>Modifier les plans</button>}
      </div>

      {!dispose && (
        <div style={{ fontSize: 13, color: MUTED }}>
          Les tables sont rangées en lignes : la salle n&apos;a pas encore été dessinée.
          {modifiable ? " « Modifier les plans » ouvre l'atelier : taille de la salle, tables rondes, carrées ou rectangles, à placer." : " Un manager peut la dessiner dans les réglages."}
        </div>
      )}

      {regles.length > 0 && (
        <label style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, fontSize: 13 }}>
          Arrivée à
          <select value={heureVue} onChange={(e) => setArrivee({ cle: cleArrivee, heure: e.target.value })} style={{ ...CHAMP, width: 120, height: 40 }}>
            <option value="">Aucune</option>
            {creneaux(service, reglages, jour).map((h) => <option key={h} value={h}>{h}</option>)}
          </select>
          <span style={{ color: MUTED, flex: "1 1 160px", minWidth: 0 }}>{heureVue ? "Les tables grisées sont fermées à cette heure." : "Choisissez une heure pour voir les tables fermées."}</span>
        </label>
      )}

      <div ref={cadre} style={{ ...FOND_SALLE, aspectRatio: `${salle.largeur} / ${salle.profondeur}` }}>
        {salle.tables.length === 0 && <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", color: MUTED, fontSize: 13 }}>Aucune table dans cette salle.</div>}
        {salle.decors.map((d) => <div key={d.id} style={{ ...boite(d, salle), ...DECOR }}>{d.nom}</div>)}
        {salle.tables.map((t) => {
          const resas = occupees.get(cleNom(t.nom)) ?? [];
          const r = aMontrer(resas);
          const c = r ? COULEUR_TABLE[r.statut] : null;
          const allumee = (r && survol === r.id) || allumees.has(cleNom(t.nom));
          // Fermée à l'heure regardée : grisée. Occupée, elle garde la couleur de sa réservation
          const ferme = heureVue !== "" && !tableOuverte({ id: t.id, zone: salle.zone }, { jour, service, heure: heureVue }, reglages), eteinte = t.bloquee || ferme;
          const heures = plagesOuvertes({ id: t.id, zone: salle.zone }, jour, service, reglages);
          const cote = (Math.min(t.l, t.p) / 100) * pxParMetre;
          const style: CSSProperties = {
            // Bloquée : bord en pointillé, et le nom s'efface tant que personne n'y est placé
            ...boite(t, salle), padding: 0, borderRadius: t.forme === "rond" ? "50%" : Math.max(3, cote * 0.12), border: `1px ${t.bloquee ? "dashed" : "solid"} ${c ?? (eteinte ? FAIBLE : BORD)}`,
            background: c ? `color-mix(in srgb, ${c} 16%, #fff)` : ferme ? BORD_LIGNE : "#fff", color: r ? "#1a1a1a" : ferme ? MUTED : t.bloquee ? FAIBLE : "#1a1a1a", display: "grid", placeContent: "center", justifyItems: "center",
            cursor: "pointer", fontFamily: "inherit", lineHeight: 1.1, overflow: "hidden",
            boxShadow: allumee || detail === t.id ? "0 0 0 3px #1a1a1a" : "none", zIndex: allumee ? 2 : 1,
          };
          // La couleur de la réservation : un point en haut de la table, cerné de blanc. Le fond et le bord restent à l'état.
          const point = r?.couleur ? COULEUR_TEINTE[r.couleur] : null, dit = r ? [etatOption(r, instant)?.texte, ...(r.etiquettes ?? [])].filter(Boolean).join(" · ") : "";
          const liberee = resas.length > 0 && !r;
          return (
            <button key={t.id} type="button" style={style}
              // Une table occupée dit tout dans son pop-up ; la petite bulle du navigateur viendrait par-dessus
              title={r ? undefined : `Table ${t.nom} · ${places(t)}${liberee ? " · libérée" : ""}${t.bloquee ? " · bloquée" : ""}${heures ? ` · ${heures.length > 0 ? `arrivées ${plagesEnClair(heures)}` : "fermée sur ce service"}` : ""}`}
              aria-label={r ? `Table ${t.nom} · ${nomComplet(r)} · ${r.couverts} couverts · ${r.heure} · ${LIBELLE_STATUT[r.statut]}${dit ? ` · ${dit}` : ""}` : undefined} aria-haspopup={r && resas.length === 1 ? "dialog" : undefined}
              {...survole(r)}
              onClick={(e) => { if (resas.length > 1) setDetail(detail === t.id ? null : t.id); else if (r) ouvrirResa(r, e.currentTarget); else nouvelleSur({ ...t, salle: salle.nom, zone: salle.zone }); }}>
              {point && <span aria-hidden="true" style={{ position: "absolute", top: 3, left: "50%", marginLeft: -5, width: 8, height: 8, borderRadius: 5, background: point, border: "1px solid #fff" }} />}
              <span style={{ fontFamily: OSWALD, fontWeight: 700, fontSize: Math.max(9, Math.min(16, cote * 0.3)) }}>{t.nom}</span>
              {cote >= 34 && (r
                ? <span style={{ fontSize: Math.max(8, Math.min(11, cote * 0.19)), fontWeight: 700, color: c ?? MUTED }}>{r.heure}{cote >= 44 ? ` · ${r.couverts} p` : ""}{resas.length > 1 ? " +" : ""}</span>
                : <span style={{ fontSize: Math.max(8, Math.min(11, cote * 0.19)), color: t.bloquee && !ferme ? FAIBLE : MUTED }}>{t.bloquee ? "bloquée" : ferme ? "fermée" : liberee ? "libérée" : places(t)}</span>)}
            </button>
          );
        })}
      </div>
      <div style={{ fontSize: 12, color: FAIBLE }}>{salle.nom} · {String(salle.largeur).replace(".", ",")} m sur {String(salle.profondeur).replace(".", ",")} m · {salle.tables.length} tables · {salle.tables.reduce((n, t) => n + t.max, 0)} places{salle.tables.some((t) => t.bloquee) ? " · en pointillé : table bloquée, jamais proposée d'office" : ""}</div>
      {regles.length > 0 && !heureVue && (
        <div style={{ fontSize: 12.5, color: MUTED, lineHeight: 1.45 }}>
          Heures d&apos;ouverture des tables : {regles.map((x) => phraseRegle({ ...x, jours: TOUS_LES_JOURS }, noms)).join(" ; ")}.
        </div>
      )}

      {reperees.length > 0 && (
        <div style={{ display: "grid", gap: 6 }}>
          <span style={INTERTITRE}>À savoir · {LIBELLE_SERVICE[service].toLowerCase()}</span>
          {reperees.map((r) => (
            <button key={r.id} type="button" aria-haspopup="dialog" onClick={(e) => ouvrirResa(r, e.currentTarget)} {...survole(r)}
              style={{ ...BTN, borderRadius: 10, minHeight: 40, fontWeight: 500, whiteSpace: "normal", textAlign: "left", display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
              <span>{r.heure} · {nomComplet(r)}{r.table_label ? ` · ${ouEnBref(r.zone, r.table_label)}` : ""}</span><PastilleOption r={r} instant={instant} /><EtiquettesResa r={r} catalogue={catalogue} />
            </button>
          ))}
        </div>
      )}

      {tableDetail && (
        <div style={{ ...CADRE, padding: 12, display: "grid", gap: 8 }}>
          <span style={INTERTITRE}>Table {tableDetail.nom} · {LIBELLE_SERVICE[service].toLowerCase()}</span>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {resasDetail.map((r) => <button key={r.id} type="button" style={{ ...BTN, fontWeight: 500, borderColor: COULEUR_TABLE[r.statut] }} aria-haspopup="dialog" onClick={(e) => ouvrirResa(r, e.currentTarget)} {...survole(r)}>{r.heure} · {nomComplet(r)} · {r.couverts} p · {LIBELLE_STATUT[r.statut]}</button>)}
            <button type="button" style={BTN} onClick={() => { nouvelleSur({ ...tableDetail, salle: salle.nom, zone: salle.zone }); setDetail(null); }}>Nouvelle réservation à cette table</button>
          </div>
        </div>
      )}

      {aPlacer.length > 0 && (
        <div style={{ display: "grid", gap: 6 }}>
          <span style={INTERTITRE}>Sans table · {LIBELLE_SERVICE[service].toLowerCase()}</span>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {aPlacer.map((r) => (
              <button key={r.id} type="button" style={{ ...BTN, fontWeight: 500, boxShadow: survol === r.id ? "0 0 0 2px #1a1a1a" : "none" }} aria-haspopup="dialog" onClick={(e) => ouvrirResa(r, e.currentTarget)}
                {...survole(r)}>{r.heure} · {nomComplet(r)} · {r.couverts} p{r.table_label ? ` · ${r.table_label} ?` : ""}</button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
