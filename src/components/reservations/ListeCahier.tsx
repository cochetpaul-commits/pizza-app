"use client";

import React, { useEffect, useRef, type CSSProperties } from "react";
import { Search, X } from "lucide-react";
import { ACCENT, ATTENTION, BON, BORD, BORD_LIGNE, BTN, CADRE, CHAMP, FAIBLE, INFO, MAUVAIS, MUTED, OCRE_FONCE, OSWALD, SOMBRE, filtre, ligneSurlignee, pastille } from "@/components/ui/charte";
import { useLargeur } from "@/components/reservations/PlanSalle";
import { COULEUR_STATUT, plein } from "@/components/reservations/commun";
import { EtiquettesResa, PastilleOption, PictoOrigine, fondCouleur, type InstantParis } from "@/components/reservations/Reperes";
import { ETAPE_SUIVANTE, LIBELLE_STATUT, LIBELLE_ZONE, annuleeParClient, compte, nomComplet, type Reservation, type StatutResa } from "@/lib/reservations";
import { tempsATable } from "@/lib/reservationsAssises";
import { PICTO_ONGLET } from "@/components/reservations/Pictos";
import { ONGLETS, statutCourt, type GroupeCreneau, type Onglet } from "@/lib/reservationsCahier";
import type { CatalogueEtiquettes } from "@/lib/reservationsEtiquettes";
import { deplacable } from "@/lib/reservationsDeplacement";
import { etatOption, type CompteursService } from "@/lib/reservationsPrise";

/**
 * La liste du cahier (24/12/2026, demande de Paul, d'après la page de Zenchef) : les compteurs en onglets qui filtrent, la
 * recherche, l'en-tête de chaque créneau et les lignes serrées. La même sur ordinateur, tablette et téléphone ; seule la
 * largeur du volet décide si une ligne tient sur un, deux ou trois rangs.
 */

/**
 * Le volet de la liste : une tête qui reste en place (onglets ou recherche), et les lignes. `defile` : il a sa propre hauteur
 * et défile seul (deux volets côte à côte) ; sinon il prend sa hauteur et c'est la page qui défile, jamais les deux.
 */
export function VoletListe({ defile, haut, tete, children }: { defile: boolean; /** Quand cette clé change (autre jour, autre service), la liste repart du haut */ haut: string; tete: React.ReactNode; children: (forme: FormeLigne) => React.ReactNode }) {
  const [cadre, largeur] = useLargeur<HTMLDivElement>();
  const vu = useRef(haut);
  useEffect(() => {
    if (vu.current === haut) return;
    vu.current = haut;
    if (defile) cadre.current?.scrollTo({ top: 0 }); else window.scrollTo({ top: 0 });
  }, [haut, defile, cadre]);
  return (
    <section aria-label="Liste des réservations" style={{ ...CADRE, display: "flex", flexDirection: "column", minHeight: 0, minWidth: 0 }}>
      <div style={{ flex: "none", borderBottom: `1px solid ${BORD}` }}>{tete}</div>
      <div ref={cadre} className="resa-liste" style={defile ? { flex: 1, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain" } : {}}>{children(formeLigne(largeur))}</div>
    </section>
  );
}

/** Réservations et couverts par moment du service ; l'onglet choisi filtre la liste */
export function OngletsListe({ compteurs, onglet, choisir, chercher }: { compteurs: CompteursService; onglet: Onglet; choisir: (o: Onglet) => void; /** Ouvre la recherche */ chercher: () => void }) {
  return (
    <div style={{ display: "flex", gap: 4, padding: "8px 8px", alignItems: "stretch" }}>
      <button type="button" aria-label="Chercher un nom ou un numéro" title="Chercher" onClick={chercher} style={{ ...BTN, boxSizing: "border-box", width: 40, minHeight: 48, padding: 0, flex: "none", display: "inline-flex", alignItems: "center", justifyContent: "center" }}><Search size={19} aria-hidden="true" /></button>
      <div role="group" aria-label="Filtrer la liste" style={{ flex: 1, minWidth: 0, overflowX: "auto", scrollbarWidth: "none", display: "grid", gridTemplateColumns: `repeat(${ONGLETS.length}, minmax(54px, 1fr))`, gap: 3 }}>
        {ONGLETS.map(({ cle, libelle }) => {
          const { reservations: n, couverts: c } = compteurs[cle], Picto = PICTO_ONGLET[cle];
          return (
            <button key={cle} type="button" aria-pressed={onglet === cle} aria-label={`${libelle} : ${n} réservation${n > 1 ? "s" : ""}, ${c} couvert${c > 1 ? "s" : ""}`} title={`${n} réservation${n > 1 ? "s" : ""}, ${c} couvert${c > 1 ? "s" : ""}`} onClick={() => choisir(cle)}
              style={{ ...filtre(onglet === cle), minHeight: 64, padding: "5px 0", minWidth: 0, overflow: "hidden", display: "grid", alignContent: "center", justifyItems: "center", gap: 1, color: SOMBRE }}>
              <Picto size={18} aria-hidden="true" color={onglet === cle ? ACCENT : MUTED} />
              <span style={{ fontSize: 11, lineHeight: 1.2, fontWeight: onglet === cle ? 700 : 500, letterSpacing: "-.02em" }}>{libelle}</span>
              <span style={{ fontVariantNumeric: "tabular-nums", lineHeight: 1.2, color: n > 0 ? SOMBRE : FAIBLE }}><b style={{ fontFamily: OSWALD, fontSize: 16 }}>{n}</b><span style={{ fontSize: 11.5, fontWeight: 500, color: n > 0 ? MUTED : FAIBLE }}> · {c} p</span></span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

/** La recherche remplace les onglets : elle porte sur toute la journée, midi et soir, quel que soit l'onglet */
export function RechercheListe({ texte, changer, fermer }: { texte: string; changer: (t: string) => void; fermer: () => void }) {
  const champ = useRef<HTMLInputElement>(null);
  useEffect(() => { champ.current?.focus({ preventScroll: true }); }, []);
  return (
    <div role="search" style={{ display: "flex", gap: 6, padding: "8px 8px", minHeight: 80, boxSizing: "border-box", alignItems: "center" }}>
      <input ref={champ} type="search" value={texte} onChange={(e) => changer(e.target.value)} onKeyDown={(e) => { if (e.key === "Escape") { e.preventDefault(); fermer(); } }} placeholder="Nom ou numéro, midi et soir" aria-label="Chercher un nom ou un numéro dans la journée" autoComplete="off"
        style={{ ...CHAMP, flex: 1, height: 48, fontSize: 16, padding: "0 14px" }} />
      <button type="button" aria-label="Fermer la recherche" title="Fermer la recherche" onClick={fermer} style={{ ...BTN, boxSizing: "border-box", width: 48, height: 48, padding: 0, flex: "none", display: "inline-flex", alignItems: "center", justifyContent: "center" }}><X size={20} aria-hidden="true" /></button>
    </div>
  );
}

/** L'heure, puis les chiffres du créneau entier : réservations, nouveaux clients, couverts qui arrivent face à la limite, couverts à table face aux places */
export function EnteteCreneau({ g, forme }: { g: GroupeCreneau; forme: FormeLigne }) {
  const ton = (pris: number, max: number | null) => (max != null && pris > max ? MAUVAIS : max != null && pris === max && max > 0 ? OCRE_FONCE : SOMBRE);
  const chiffre = (nom: string, pris: number, max: number | null, titre: string) => (
    <span title={titre} style={{ whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>{nom} <b style={{ color: ton(pris, max) }}>{max != null ? `${pris} / ${max}` : pris}</b></span>
  );
  return (
    <div style={{ background: "#faf7f1", borderBottom: `1px solid ${BORD_LIGNE}`, padding: "5px 12px", display: "flex", alignItems: "baseline", gap: "0 10px", flexWrap: "wrap", fontSize: 12, color: MUTED }}>
      <h3 style={{ margin: 0, fontFamily: OSWALD, fontWeight: 700, fontSize: 15, letterSpacing: 0, color: SOMBRE }}>{g.heure}</h3>
      <span title={`${g.reservations} réservation${g.reservations > 1 ? "s" : ""} à ${g.heure}`}>{g.reservations} rés.</span>
      {!!g.nouveaux && <span style={{ color: INFO, fontWeight: 600, whiteSpace: "nowrap" }}>{g.nouveaux} nouveau{g.nouveaux > 1 ? "x" : ""}{forme !== "serree" && ` client${g.nouveaux > 1 ? "s" : ""}`}</span>}
      <span style={{ marginLeft: "auto", display: "flex", gap: 10 }}>
        {chiffre("arrivent", g.arrivent, g.limite, g.limite != null ? "Couverts qui arrivent à cette heure, face à la limite du créneau" : "Couverts qui arrivent à cette heure")}
        {chiffre("à table", g.presents, g.places, g.places != null ? "Couverts à table à cette heure, arrivées comprises, face aux places" : "Couverts à table à cette heure, arrivées comprises")}
      </span>
    </div>
  );
}

/** Le geste le plus fréquent en service, sans ouvrir la fiche */
function ActionRapide({ r, changerStatut, annuler }: { r: Reservation; changerStatut: (r: Reservation, s: StatutResa) => void; annuler?: () => void }) {
  const etape = ETAPE_SUIVANTE[r.statut], base: CSSProperties = { padding: "0 12px", minHeight: 36, minWidth: 84 };
  // Juste après un geste : de quoi le reprendre s'il est parti trop vite
  if (annuler) return <button type="button" style={{ ...BTN, ...base, fontWeight: 500 }} onClick={(e) => { e.stopPropagation(); annuler(); }}>Annuler</button>;
  if (!etape) return null;
  // L'arrivée est le geste du service : bouton plein ; les étapes suivantes sont plus discrètes
  return <button type="button" style={etape.vers === "arrivee" ? { ...plein(BON), ...base } : { ...BTN, ...base, fontWeight: 500 }} onClick={(e) => { e.stopPropagation(); changerStatut(r, etape.vers); }}>{etape.libelle}</button>;
}

/** « prise le 22/12 par Léa » : la date à laquelle la réservation a été notée, à l'heure de Paris */
function priseLe(r: Reservation): string | null {
  if (!r.created_at) return null;
  const d = new Date(r.created_at);
  if (Number.isNaN(d.getTime())) return null;
  const date = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", day: "2-digit", month: "2-digit" }).format(d);
  return `prise le ${date}${r.pris_par ? ` par ${r.pris_par}` : ""}`;
}

/**
 * La pastille d'état d'une ligne, devenue un bouton : elle ouvre le menu de la réservation sans ouvrir son pop-up.
 * Sa zone sensible fait 44 px de haut pour le doigt, sans épaissir la ligne (marges négatives).
 */
function PastilleEtat({ r, retard, ouvrirMenu, menuOuvert }: { r: Reservation; retard: boolean; ouvrirMenu: (r: Reservation, el: HTMLElement) => void; menuOuvert: boolean }) {
  return (
    <button type="button" className="resa-etat" aria-haspopup="menu" aria-expanded={menuOuvert} title={LIBELLE_STATUT[r.statut]} aria-label={`${nomComplet(r)} : ${retard ? "en retard, " : ""}${LIBELLE_STATUT[r.statut]}. Changer l'état ou ouvrir les actions`}
      style={{ display: "inline-flex", alignItems: "center", gap: 3, minHeight: 44, margin: "-9px 0", padding: 0, border: "none", background: "transparent", font: "inherit", cursor: "pointer" }}
      onClick={(e) => { e.stopPropagation(); ouvrirMenu(r, e.currentTarget); }}>
      {retard ? <span className="resa-retard" style={pastille(ATTENTION)}>En retard</span> : <span style={pastille(COULEUR_STATUT[r.statut])}>{statutCourt(r.statut)}</span>}
      <span aria-hidden="true" style={{ color: MUTED, fontSize: 10, lineHeight: 1 }}>▾</span>
    </button>
  );
}

export type GestesLigne = Required<Pick<React.HTMLAttributes<HTMLElement>, "onClick" | "onPointerEnter" | "onPointerMove" | "onPointerLeave">>;
/** Selon la largeur du volet : tout sur un rang ; le geste rapide sous l'état ; l'état sous le nom (téléphone, iPad couché) */
export type FormeLigne = "large" | "moyenne" | "serree";
export const formeLigne = (largeur: number): FormeLigne => (largeur >= 620 ? "large" : largeur >= 440 ? "moyenne" : "serree");
const GRILLES: Record<FormeLigne, CSSProperties> = {
  large: { gridTemplateColumns: "42px minmax(0, 1fr) 40px 136px 58px 92px", gridTemplateAreas: '"heure nom couverts etat table geste" ". detail detail detail detail detail"' },
  moyenne: { gridTemplateColumns: "42px minmax(0, 1fr) 40px 136px 56px", gridTemplateAreas: '"heure nom couverts etat table" ". detail detail geste geste"' },
  serree: { gridTemplateColumns: "42px minmax(0, 1fr) auto auto", gridTemplateAreas: '"heure nom couverts table" ". etat geste geste" ". detail detail detail"' },
};

export function LigneResa({ r, forme, retard, niveau, instant, catalogue, leverOption, gestes, ouvrirMenu, menuOuvert, changerStatut, annuler, allumee, echange }: {
  r: Reservation; forme: FormeLigne; retard: boolean;
  /** Sa pastille VIP et son niveau d'habitué, s'il en a */
  niveau: React.ReactNode; instant: InstantParis; catalogue: CatalogueEtiquettes | null; leverOption: (r: Reservation) => void;
  gestes: GestesLigne; ouvrirMenu: (r: Reservation, el: HTMLElement) => void; menuOuvert: boolean; changerStatut: (r: Reservation, s: StatutResa) => void; annuler?: () => void; allumee: boolean;
  /** Un nouvel horaire qui attend la réponse du client, ou une table à replacer après son accord */
  echange: string | null;
}) {
  const efface = !compte(r) ? 0.55 : 1, option = etatOption(r, instant), temps = tempsATable(r, instant), etiquettes = (r.etiquettes ?? []).length > 0, geste = !!annuler || !!ETAPE_SUIVANTE[r.statut];
  const petit = [r.jardin_souhaite && r.zone !== "jardin" ? "Jardin si beau" : null, r.zone ? LIBELLE_ZONE[r.zone] : null, priseLe(r)].filter(Boolean).join(" · ");
  // Volet étroit : la zone et la date de prise se mettent à la suite de l'état, un rang de moins par ligne
  const serree = forme === "serree", detail = !!((petit && !serree) || r.notes || option || etiquettes || echange || annuleeParClient(r));
  return (
    <li data-resa={r.id} {...gestes} style={{ cursor: "pointer", listStyle: "none", borderBottom: `1px solid ${BORD_LIGNE}`, padding: "7px 12px", display: "grid", columnGap: 8, rowGap: 3, alignItems: "center", ...GRILLES[forme], ...ligneSurlignee(COULEUR_STATUT[r.statut]), ...fondCouleur(r.couleur), ...(allumee ? { background: "#f5e9e2" } : {}) }}>
      <span style={{ gridArea: "heure", fontFamily: OSWALD, fontWeight: 700, fontSize: 14, color: SOMBRE, opacity: efface, fontVariantNumeric: "tabular-nums" }}>{r.heure}</span>
      <span style={{ gridArea: "nom", minWidth: 0, display: "flex", flexWrap: "wrap", alignItems: "center", gap: "2px 6px" }}>
        {/* Le nom du client, bouton de la ligne au clavier : Entrée remonte à la ligne et ouvre le pop-up de la réservation */}
        <button type="button" className="resa-nom" aria-haspopup="dialog" style={{ fontWeight: 700, fontSize: 14.5, lineHeight: 1.25, opacity: efface, textDecoration: r.statut === "annulee" ? "line-through" : "none" }}>{nomComplet(r)}</button>{niveau}
        {temps && <span style={{ fontSize: 12.5, color: MUTED, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>À table : {temps}</span>}
      </span>
      <span style={{ gridArea: "couverts", position: "relative", textAlign: "right", whiteSpace: "nowrap", fontFamily: OSWALD, fontWeight: 700, fontSize: 15, opacity: efface }}><span aria-hidden="true">{r.couverts} p</span><span className="resa-lu">{r.couverts} couvert{r.couverts > 1 ? "s" : ""}</span></span>
      <span style={{ gridArea: "etat", display: "flex", alignItems: "center", justifyContent: serree ? "flex-start" : "flex-end", flexWrap: serree ? "wrap" : "nowrap", gap: "2px 8px", minWidth: 0 }}><PastilleEtat r={r} retard={retard} ouvrirMenu={ouvrirMenu} menuOuvert={menuOuvert} /><PictoOrigine origine={r.origine} />{serree && petit && <span style={{ color: MUTED, fontSize: 12.5, lineHeight: 1.35 }}>{petit}</span>}</span>
      <span style={{ gridArea: "table", position: "relative", justifySelf: "end", maxWidth: "100%" }}>
        {(r.table_label || deplacable(r)) && <span className="resa-lu">{r.table_label ? "Table" : "Sans table"}</span>}
        {r.table_label
          ? <span style={{ display: "inline-block", boxSizing: "border-box", minWidth: 34, maxWidth: serree ? 110 : "100%", background: "#fff", border: `1px solid ${BORD}`, borderRadius: 8, padding: "2px 6px", textAlign: "center", fontFamily: OSWALD, fontWeight: 700, fontSize: 13.5, lineHeight: 1.25, opacity: efface }}>{r.table_label}</span>
          : deplacable(r) && <span title="Sans table" aria-hidden="true" style={{ display: "inline-block", boxSizing: "border-box", minWidth: 34, border: `1px dashed ${FAIBLE}`, borderRadius: 8, padding: "2px 6px", textAlign: "center", color: MUTED, fontSize: 13.5, lineHeight: 1.25 }}>?</span>}
      </span>
      {geste && <span style={{ gridArea: "geste", justifySelf: "end" }}><ActionRapide r={r} changerStatut={changerStatut} annuler={annuler} /></span>}
      {detail && (
        <div style={{ gridArea: "detail", minWidth: 0, alignSelf: "start", display: "grid", gap: 3, justifyItems: "start", color: MUTED, fontSize: 12.5, lineHeight: 1.35 }}>
          {r.notes && <span style={{ color: SOMBRE, overflowWrap: "anywhere" }}>{r.notes}</span>}
          {!serree && petit && <span>{petit}</span>}
          {annuleeParClient(r) && <span>Annulée par le client</span>}
          {echange && <span style={{ color: OCRE_FONCE, fontWeight: 600 }}>{echange}</span>}
          {(option || etiquettes) && (
            <span style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
              {option && <><PastilleOption r={r} instant={instant} /><button type="button" style={{ ...BTN, padding: "4px 12px", minHeight: 36, fontSize: 12.5, color: OCRE_FONCE }} onClick={(e) => { e.stopPropagation(); leverOption(r); }}>Lever l&apos;option</button></>}
              <EtiquettesResa r={r} catalogue={catalogue} />
            </span>
          )}
        </div>
      )}
    </li>
  );
}
