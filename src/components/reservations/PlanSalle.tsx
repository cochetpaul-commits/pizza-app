"use client";

import { PencilRuler } from "lucide-react";
import React, { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { BORD_LIGNE, BTN, CADRE, CHAMP, FAIBLE, INTERTITRE, MUTED, SOMBRE, filtre } from "@/components/ui/charte";
import { tempsATable } from "@/lib/reservationsAssises";
import { LIBELLE_STATUT, compte, creneaux, nomComplet, ouEnBref, type ReglagesResa, type Reservation, type ServiceResa } from "@/lib/reservations";
import { EtiquettesResa, PastilleOption, type InstantParis } from "@/components/reservations/Reperes";
import { type CatalogueEtiquettes } from "@/lib/reservationsEtiquettes";
import { TOUS_LES_JOURS, phraseRegle, plagesEnClair, plagesOuvertes, reglesDuService, tableOuverte } from "@/lib/reservationsHeures";
import type { PointSouris } from "@/lib/menuFlottant";
import { etatOption } from "@/lib/reservationsPrise";
import { deplacable, destinations, nomTables, type Destination } from "@/lib/reservationsDeplacement";
import { COULEUR_ETAT, partsTable } from "@/lib/reservationsSurTable";
import { TableDuPlan } from "@/components/reservations/TableDuPlan";
import { useBalayage } from "@/components/reservations/useBalayage";
import { useGlisser } from "@/components/reservations/useGlisser";
import { cleNom, occupationTables, sansTable, tablesDe, toutesTables, type PlanSalle as Plan, type SallePlan, type TablePlan, type TableSituee } from "@/lib/reservationsPlan";

/**
 * Plan de salle du cahier de réservations (23/12/2026) : les tables d'une salle, à l'échelle, avec le nom de qui les occupe
 * sur le service choisi, à la couleur de son état (TableDuPlan). Une réservation se glisse d'une table à l'autre
 * (useGlisser) ; où elle va se décide dans lib/reservationsDeplacement, et le cahier l'écrit. Survoler une table allume sa réservation dans la liste,
 * et l'inverse. Quand des tables ont des heures d'ouverture ce jour-là, « Arrivée à » grise celles qui sont fermées à
 * l'heure choisie ; sans heure, les règles se lisent sous le plan. Les salles et leurs tables se dessinent dans l'atelier (Réglages, « Plans de salle »).
 */
const LIBELLE_SERVICE: Record<ServiceResa, string> = { midi: "Midi", soir: "Soir" };
/** En dessous, un nom ne se lit plus sur une table de deux : la salle garde cette taille et défile de côté */
const PX_PAR_METRE_MIN = 72;
/** Un peu plus serrée, elle est montrée en entier : mieux vaut un nom un peu petit que quelques centimètres cachés */
const PX_PAR_METRE_ENTIERE = 54;
/** La salle tient en entier dans le volet, en largeur et en hauteur (26/12/2026, demande de Paul : plus de salle coupée), jusqu'à cette taille ; en dessous (téléphone), les tables ne se toucheraient plus du doigt : elle garde une taille lisible et défile */
const PX_PAR_METRE_TIENT = 38;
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
/** Un bouton qui se glisse : l'appui long n'y sélectionne pas le texte */
const GLISSABLE: CSSProperties = { cursor: "grab", userSelect: "none", WebkitUserSelect: "none", WebkitTouchCallout: "none" };
export const FOND_SALLE: CSSProperties = { ...CADRE, position: "relative", background: "#faf7f1", overflow: "hidden" };
export const DECOR: CSSProperties = { background: "#e6dfd2", borderRadius: 4, display: "grid", placeItems: "center", color: MUTED, fontSize: 10, overflow: "hidden", whiteSpace: "nowrap" };

/** Ce qui se passerait en lâchant ici, dit sur l'étiquette qui suit le doigt */
function phraseVisee(d: Destination | null): string {
  if (!d) return "Glissez sur une table";
  if (d.etat === "meme") return "Sa table actuelle";
  if (d.etat === "libre") return `Vers ${nomTables(d.cible.tables)}`;
  return d.raison;
}

export function PlanSalle({ plan, dispose, modifiable, liste, jour, reglages, instant, catalogue, service, salleId, changerSalle, survol, surSurvol, survoler, bouger, quitter, ouvrirResa, nouvelleSur, ouvrirAtelier, deposer, surGlisse, choix = null }: {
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
  /** Le service choisi en haut du cahier : le même que la liste */
  service: ServiceResa;
  /** La salle à l'écran ; null : la première. Gardée par le cahier, pour qu'un aller-retour à la liste ne la perde pas. */
  salleId: string | null;
  changerSalle: (id: string) => void;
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
  /** Une réservation glissée est lâchée sur une table ; `el` : la table, pour y ouvrir le menu */
  deposer: (r: Reservation, table: string, el: HTMLElement) => void;
  /** Le geste commence : le pop-up se ferme */
  surGlisse: () => void;
  /** Choisir la table d'une réservation (25/12/2026) : sa table est entourée, celles qui conviennent aussi ; toucher une table l'y place */
  choix?: { r: Reservation; choisir: (table: string, el: HTMLElement) => void; annuler: () => void } | null;
}) {
  const [detail, setDetail] = useState<string | null>(null);
  const [cadre, largeurPx] = useLargeur<HTMLDivElement>();
  // La hauteur qui reste à la salle dans le volet, sous ce qui est écrit au-dessus d'elle
  const defile = useRef<HTMLDivElement>(null);
  const [hauteurPx, setHauteurPx] = useState(0);
  useLayoutEffect(() => {
    const d = defile.current, c = cadre.current;
    if (!d || !c) return;
    const mesurer = () => {
      const bas = parseFloat(getComputedStyle(d).paddingBottom) || 0, bords = c.offsetHeight - c.clientHeight;
      const reste = Math.floor(d.clientHeight - (c.getBoundingClientRect().top - d.getBoundingClientRect().top + d.scrollTop) - bas - bords - 26);
      setHauteurPx((h) => (Math.abs(h - reste) > 1 ? reste : h));
    };
    mesurer();
    const o = new ResizeObserver(mesurer);
    o.observe(d);
    return () => o.disconnect();
  });
  // La liste d'une table (« +1 ») s'ouvre sous la salle : on l'amène à l'écran
  const listeTable = useRef<HTMLDivElement>(null);
  useEffect(() => { if (detail) listeTable.current?.scrollIntoView({ block: "nearest" }); }, [detail]);
  // L'heure d'arrivée regardée ne vaut que pour le jour et le service où elle a été choisie
  const [arrivee, setArrivee] = useState<{ cle: string; heure: string } | null>(null);
  const cleArrivee = `${jour}|${service}`, heureVue = arrivee?.cle === cleArrivee ? arrivee.heure : "";
  const salle = plan.salles.find((s) => s.id === salleId) ?? plan.salles[0] ?? null;

  const occupees = useMemo(() => occupationTables(liste, jour, service), [liste, jour, service]);
  const aPlacer = useMemo(() => sansTable(liste, jour, service, plan).filter(deplacable), [liste, jour, service, plan]);
  // Les étiquettes et les options ne tiennent pas sur une table dessinée à l'échelle : elles se lisent dessous
  const reperees = useMemo(() => liste.filter((r) => r.jour === jour && r.service === service && compte(r) && r.statut !== "terminee" && ((r.etiquettes ?? []).length > 0 || etatOption(r, instant))), [liste, jour, service, instant]);
  const montree = choix ? choix.r.id : survol;
  const allumees = useMemo(() => {
    // Seulement si la réservation survolée est du service affiché : sinon la table s'allumerait pour un autre service
    const r = montree ? liste.find((x) => x.id === montree && x.jour === jour && x.service === service) : null;
    return new Set(r ? tablesDe(r.table_label).map(cleNom) : []);
  }, [montree, liste, jour, service]);
  // Glisser une réservation : pendant le geste, chaque table dit si elle peut la recevoir
  const { glisse, saisir, poserFantome } = useGlisser({
    salle: cadre, commencer: () => { surSurvol(null); surGlisse(); },
    ouvrir: (id, el) => { const r = liste.find((x) => x.id === id); if (r) ouvrirResa(r, el); },
    deposer: (id, table, el) => { const r = liste.find((x) => x.id === id); if (r) deposer(r, table, el); },
  });
  const glissee = glisse ? liste.find((r) => r.id === glisse.id) ?? null : null;
  const aPlacerIci = glissee ?? choix?.r ?? null;
  const vers = useMemo(() => {
    const m = new Map<string, Destination>();
    if (!aPlacerIci) return m;
    const ou = destinations(plan, liste, aPlacerIci, reglages, instant);
    for (const t of toutesTables(plan)) m.set(cleNom(t.nom), ou(t.nom));
    return m;
  }, [aPlacerIci, plan, liste, reglages, instant]);
  const arriveeSur = glisse?.table ? vers.get(cleNom(glisse.table)) ?? null : null;
  const visees = new Set(arriveeSur && "cible" in arriveeSur ? arriveeSur.cible.tables.map(cleNom) : []);
  // Seule la souris survole : au doigt, un appui laisserait la ligne allumée
  const survole = (r: Reservation | null) => ({
    onPointerEnter: (e: React.PointerEvent<HTMLElement>) => { if (e.pointerType === "mouse" && r && !glisse && !choix && e.buttons === 0) { surSurvol(r.id); survoler(r, e.currentTarget, { x: e.clientX, y: e.clientY }); } },
    onPointerMove: (e: React.PointerEvent<HTMLElement>) => { if (e.pointerType === "mouse" && r && !glisse && !choix && e.buttons === 0) bouger(r, e.currentTarget, { x: e.clientX, y: e.clientY }); },
    onPointerLeave: (e: React.PointerEvent<HTMLElement>) => { surSurvol(null); if (e.pointerType === "mouse" && r) quitter(); },
  });

  /** Un bouton de réservation, sur une table ou dans une liste sous le plan : il s'ouvre au toucher et se glisse */
  const surResa = (r: Reservation) => ({
    ...survole(r), "data-resa": r.id, "aria-haspopup": "dialog" as const, onClick: (e: React.MouseEvent<HTMLElement>) => ouvrirResa(r, e.currentTarget),
    ...(deplacable(r) && !choix ? { onPointerDown: (e: React.PointerEvent<HTMLElement>) => saisir(r.id, e) } : {}),
  });

  // Balayer le plan de côté : la salle suivante ou la précédente ; au bout, rien
  const balayage = useBalayage((n) => {
    const suivante = plan.salles[plan.salles.findIndex((s) => s.id === salle?.id) + n];
    if (suivante) { changerSalle(suivante.id); setDetail(null); cadre.current?.scrollTo({ left: 0 }); }
  }, () => cadre.current);

  if (!salle) return null;
  // Toute la salle à l'écran, en largeur comme en hauteur, tant que les noms restent lisibles ; sinon la largeur d'abord
  const entiere = largeurPx / salle.largeur, haute = hauteurPx > 0 ? hauteurPx / salle.profondeur : entiere, tient = Math.min(entiere, haute);
  const pxParMetre = tient >= PX_PAR_METRE_TIENT ? tient : entiere >= PX_PAR_METRE_ENTIERE ? entiere : PX_PAR_METRE_MIN;
  const tableDetail = detail && !choix ? salle.tables.find((t) => t.id === detail) ?? null : null;
  const resasDetail = tableDetail ? occupees.get(cleNom(tableDetail.nom)) ?? [] : [];

  // Les règles d'heures de ce jour et de ce service, sans celles dont les tables ne sont plus au plan
  const noms = new Map(toutesTables(plan).map((t) => [t.id, t.nom]));
  const regles = reglesDuService(jour, service, reglages).filter((x) => x.zone ? plan.salles.some((s) => s.zone === x.zone) : x.tables.some((id) => noms.has(id)));

  return (
    <div style={{ display: "flex", flexDirection: "column", height: "100%", minHeight: 0 }}>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", padding: "8px 10px", flex: "none", borderBottom: `1px solid ${BORD_LIGNE}` }}>
        {plan.salles.map((s) => <button key={s.id} type="button" aria-pressed={salle.id === s.id} style={{ ...filtre(salle.id === s.id), minHeight: 44, padding: "0 14px" }} onClick={() => { changerSalle(s.id); setDetail(null); }}>{s.nom}</button>)}
        {regles.length > 0 && (
          // Dans la barre des salles (26/12/2026, demande de Paul) : la salle garde toute la hauteur du volet
          <label title={heureVue ? "Les tables grisées sont fermées à cette heure." : "Choisissez une heure pour voir les tables fermées."} style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 13, marginLeft: 6, whiteSpace: "nowrap" }}>
            Arrivée à
            <select value={heureVue} onChange={(e) => setArrivee({ cle: cleArrivee, heure: e.target.value })} style={{ ...CHAMP, width: 110, height: 44 }}>
              <option value="">Aucune</option>
              {creneaux(service, reglages, jour).map((h) => <option key={h} value={h}>{h}</option>)}
            </select>
          </label>
        )}
        <span style={{ flex: 1 }} />
        {modifiable && !choix && <button type="button" title="Modifier les plans" aria-label="Modifier les plans" style={{ ...BTN, boxSizing: "border-box", width: 44, height: 44, padding: 0, borderRadius: 12, display: "inline-flex", alignItems: "center", justifyContent: "center", flex: "none" }} onClick={ouvrirAtelier}><PencilRuler size={22} aria-hidden="true" /></button>}
      </div>
      {choix && (
        <div role="status" style={{ flex: "none", display: "flex", alignItems: "center", gap: 10, padding: "8px 10px", borderBottom: `1px solid ${BORD_LIGNE}`, background: "#f5e9e2", fontSize: 13.5, lineHeight: 1.35 }}>
          <span style={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}><b>{nomComplet(choix.r)}</b> · {choix.r.heure} · {choix.r.couverts} p<br />{choix.r.table_label ? `Placée sur ${nomTables(tablesDe(choix.r.table_label))}. Touchez une autre table` : "Touchez une table"}. Bord vert : libre et assez grande.</span>
          <button type="button" style={{ ...BTN, minHeight: 44, flex: "none" }} onClick={choix.annuler}>Annuler</button>
        </div>
      )}

      {/* Tout ce qui suit défile dans le volet : la salle, et ce qui se lit dessous. `resa-plan-defile` : la place de la barre de défilement est gardée, la salle ne change pas d'échelle quand elle apparaît. `max-content` : la salle garde toute sa hauteur au lieu d'être coupée quand le volet est bas */}
      {/* L'arrondi que globals.css donne à tous les boutons couperait les coins des deux moitiés d'une table partagée */}
      <style>{"[data-table] button{border-radius:0!important}"}</style>
      <div ref={defile} className="resa-plan-defile" style={{ flex: 1, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain", scrollbarGutter: "stable", padding: "10px 10px calc(14px + env(safe-area-inset-bottom, 0px))", display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gridAutoRows: "max-content", gap: 10, alignContent: "start" }}>
      {aPlacer.length > 0 && !choix && (
        // Au-dessus de la salle, à portée des tables : c'est de là qu'on les glisse
        <div style={{ display: "grid", gap: 6 }}>
          <span style={{ display: "flex", flexWrap: "wrap", gap: "2px 8px", alignItems: "baseline" }}><span style={INTERTITRE}>Sans table · {aPlacer.length}</span><span style={{ fontSize: 12.5, color: MUTED }}>À glisser sur une table (au doigt : appui long), ou à toucher.</span></span>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", maxHeight: 146, overflowY: "auto", overscrollBehavior: "contain", padding: 2, margin: -2 }}>
            {aPlacer.map((r) => (
              <button key={r.id} type="button" style={{ ...BTN, ...GLISSABLE, minHeight: 44, fontWeight: 500, whiteSpace: "normal", opacity: glisse?.id === r.id ? 0.5 : 1, boxShadow: survol === r.id ? "0 0 0 2px #1a1a1a" : "none" }} {...surResa(r)}>{r.heure} · {nomComplet(r)} · {r.couverts} p{r.table_label ? ` · ${r.table_label} ?` : ""}</button>
            ))}
          </div>
        </div>
      )}

      {!dispose && (
        <div style={{ fontSize: 13, color: MUTED }}>
          Les tables sont rangées en lignes : la salle n&apos;a pas encore été dessinée.
          {modifiable ? " Le bouton au crayon et à la règle, en haut à droite, ouvre l'atelier : taille de la salle, tables rondes, carrées ou rectangles, à placer." : " Un manager peut la dessiner dans les réglages."}
        </div>
      )}

      {/* La salle à l'échelle ; sur un écran étroit, elle garde une taille où les noms se lisent et défile de côté */}
      <div ref={cadre} className="resa-salle" {...balayage} style={{ ...CADRE, overflowX: "auto", overflowY: "hidden", overscrollBehaviorX: "contain" }}>
        {/* En choisissant une table, l'appui la désigne : il n'ouvre ni la réservation qui l'occupe ni une nouvelle */}
        <div onClickCapture={choix ? (e) => { const el = (e.target as HTMLElement).closest<HTMLElement>("[data-table]"); e.stopPropagation(); e.preventDefault(); if (el?.dataset.table) choix.choisir(el.dataset.table, el); } : undefined}
          style={{ ...FOND_SALLE, border: "none", borderRadius: 0, margin: "0 auto", width: pxParMetre * salle.largeur, height: pxParMetre * salle.profondeur }}>
          {salle.tables.length === 0 && <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", color: MUTED, fontSize: 13 }}>Aucune table dans cette salle.</div>}
          {salle.decors.map((d) => <div key={d.id} style={{ ...boite(d, salle), ...DECOR }}>{d.nom}</div>)}
          {salle.tables.map((t) => {
            const resas = occupees.get(cleNom(t.nom)) ?? [], situee: TableSituee = { ...t, salle: salle.nom, zone: salle.zone };
            const fermee = heureVue !== "" && !tableOuverte(situee, { jour, service, heure: heureVue }, reglages), heures = plagesOuvertes(situee, jour, service, reglages);
            const liberee = resas.length > 0 && partsTable(resas).parts.length === 0;
            return <TableDuPlan key={t.id} t={t} place={boite(t, salle)} pxParMetre={pxParMetre} resas={resas} fermee={fermee} allumees={montree && allumees.has(cleNom(t.nom)) ? montree : null} choisie={(!choix && detail === t.id) || (!!choix && allumees.has(cleNom(t.nom)))}
              titre={`Table ${t.nom} · ${places(t)}${liberee ? " · libérée" : ""}${t.bloquee ? " · bloquée" : ""}${heures ? ` · ${heures.length > 0 ? `arrivées ${plagesEnClair(heures)}` : "fermée sur ce service"}` : ""}`}
              glissee={glisse?.id ?? null} destination={vers.get(cleNom(t.nom)) ?? null} visee={visees.has(cleNom(t.nom))}
              temps={(r) => tempsATable(r, instant)}
              propsResa={(r) => { const depuis = tempsATable(r, instant), dit = [depuis && `à table depuis ${depuis}`, etatOption(r, instant)?.texte, ...(r.etiquettes ?? [])].filter(Boolean).join(" · "); return { ...surResa(r), "aria-label": `Table ${t.nom} · ${nomComplet(r)} · ${r.couverts} couverts · ${r.heure} · ${LIBELLE_STATUT[r.statut]}${dit ? ` · ${dit}` : ""}` }; }}
              ouvrirListe={() => setDetail(detail === t.id ? null : t.id)} nouvelle={() => nouvelleSur(situee)} />;
          })}
        </div>
      </div>
      {glissee && glisse && (
        // L'étiquette suit le pointeur, au-dessus du doigt ; elle ne reçoit rien, pour que la table dessous soit reconnue
        <div ref={poserFantome} aria-hidden="true" style={{ position: "fixed", left: 0, top: 0, zIndex: 1300, pointerEvents: "none", width: "max-content", maxWidth: 250, boxSizing: "border-box", background: "#fff", border: `2px solid ${SOMBRE}`, borderRadius: 10, padding: "6px 10px", fontSize: 13, lineHeight: 1.3, color: SOMBRE }}>
          <b>{nomComplet(glissee)}</b> · {glissee.heure} · {glissee.couverts} p
          <div style={{ fontSize: 12.5, color: MUTED }}>{phraseVisee(arriveeSur)}</div>
        </div>
      )}
      <div style={{ fontSize: 12, color: FAIBLE }}>{salle.nom} · {String(salle.largeur).replace(".", ",")} m sur {String(salle.profondeur).replace(".", ",")} m · {salle.tables.length} tables · {salle.tables.reduce((n, t) => n + t.max, 0)} places{salle.tables.some((t) => t.bloquee) ? " · en pointillé : table bloquée, jamais proposée d'office" : ""}</div>
      {regles.length > 0 && !heureVue && (
        <div style={{ fontSize: 12.5, color: MUTED, lineHeight: 1.45 }}>
          Heures d&apos;ouverture des tables : {regles.map((x) => phraseRegle({ ...x, jours: TOUS_LES_JOURS }, noms)).join(" ; ")}.
        </div>
      )}

      {reperees.length > 0 && !choix && (
        <div style={{ display: "grid", gap: 6 }}>
          <span style={INTERTITRE}>À savoir · {LIBELLE_SERVICE[service].toLowerCase()}</span>
          {reperees.map((r) => (
            <button key={r.id} type="button" {...surResa(r)}
              style={{ ...BTN, ...GLISSABLE, borderRadius: 10, minHeight: 44, fontWeight: 500, whiteSpace: "normal", textAlign: "left", display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
              <span>{r.heure} · {nomComplet(r)}{r.table_label ? ` · ${ouEnBref(r.zone, r.table_label)}` : ""}</span><PastilleOption r={r} instant={instant} /><EtiquettesResa r={r} catalogue={catalogue} />
            </button>
          ))}
        </div>
      )}

      {tableDetail && (
        <div ref={listeTable} style={{ ...CADRE, padding: 12, display: "grid", gap: 8 }}>
          <span style={INTERTITRE}>Table {tableDetail.nom} · {LIBELLE_SERVICE[service].toLowerCase()}</span>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {resasDetail.map((r) => <button key={r.id} type="button" style={{ ...BTN, ...GLISSABLE, minHeight: 44, fontWeight: 500, whiteSpace: "normal", borderColor: COULEUR_ETAT[r.statut] }} {...surResa(r)}>{r.heure} · {nomComplet(r)} · {r.couverts} p · {LIBELLE_STATUT[r.statut]}</button>)}
            <button type="button" style={{ ...BTN, minHeight: 44 }} onClick={() => { nouvelleSur({ ...tableDetail, salle: salle.nom, zone: salle.zone }); setDetail(null); }}>Nouvelle réservation à cette table</button>
          </div>
        </div>
      )}
      </div>
    </div>
  );
}
