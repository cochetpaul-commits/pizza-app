"use client";

import React, { useEffect, useRef, type CSSProperties } from "react";
import { Clock, Search, X } from "lucide-react";
import { ACCENT, BORD, BORD_LIGNE, BTN, CADRE, CHAMP, FAIBLE, INFO, MAUVAIS, MUTED, OCRE_FONCE, OSWALD, SOMBRE, alpha, filtre, foncee, ligneSurlignee } from "@/components/ui/charte";
import { useLargeur } from "@/components/reservations/PlanSalle";
import { useRaccourcis, type CoteOuvert, type Raccourci } from "@/components/reservations/RaccourcisLigne";
import { COULEUR_STATUT } from "@/components/reservations/commun";
import { EtiquettesResa, InfosResa, PastilleOption, PictoOrigine, fondCouleur, type InstantParis } from "@/components/reservations/Reperes";
import { LIBELLE_STATUT, annuleeParClient, compte, nomComplet, type Reservation } from "@/lib/reservations";
import { tempsATable } from "@/lib/reservationsAssises";
import { STYLE_TUILES } from "@/components/ui/MenuFlottant";
import { PICTO_ONGLET, PICTO_STATUT } from "@/components/reservations/Pictos";
import { ONGLETS, type GroupeCreneau, type Onglet } from "@/lib/reservationsCahier";
import type { CatalogueEtiquettes } from "@/lib/reservationsEtiquettes";
import { COULEUR_RETARD } from "@/lib/reservationsSurTable";
import { tablesDe } from "@/lib/reservationsPlan";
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
      <div ref={cadre} className="resa-liste" style={defile ? { flex: 1, minHeight: 0, overflowY: "auto", overscrollBehavior: "contain" } : {}}><style>{STYLE_TUILES}</style>{children(formeLigne(largeur))}</div>
    </section>
  );
}

/** Réservations et couverts par moment du service ; l'onglet choisi filtre la liste */
export function OngletsListe({ compteurs, onglet, choisir, chercher }: { compteurs: CompteursService; onglet: Onglet; choisir: (o: Onglet) => void; /** Ouvre la recherche ; absent : son bouton est ailleurs (téléphone) */ chercher?: () => void }) {
  return (
    <div style={{ display: "flex", gap: 4, padding: "8px 8px", alignItems: "stretch" }}>
      {chercher && <button type="button" aria-label="Chercher un nom ou un numéro" title="Chercher" onClick={chercher} style={{ ...BTN, boxSizing: "border-box", width: 40, minHeight: 48, padding: 0, flex: "none", display: "inline-flex", alignItems: "center", justifyContent: "center" }}><Search size={19} aria-hidden="true" /></button>}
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

/**
 * Le bouton d'état d'une ligne (choisi par Paul sur maquette le 24/12/2026) : à gauche, haut et plein, le picto seul en blanc.
 * Il ouvre le tiroir des états et des actions, sans ouvrir le pop-up de la ligne. Le doigt a plus large que le dessin (STYLE de Cahier.tsx).
 */
function BoutonEtat({ r, retard, ouvrirMenu, menuOuvert }: { r: Reservation; retard: boolean; ouvrirMenu: (r: Reservation, el: HTMLElement) => void; menuOuvert: boolean }) {
  const Picto = retard ? Clock : PICTO_STATUT[r.statut], dit = `${retard ? "En retard, " : ""}${LIBELLE_STATUT[r.statut]}`;
  return (
    <button type="button" className={retard ? "resa-etat resa-retard" : "resa-etat"} aria-haspopup="menu" aria-expanded={menuOuvert} title={dit} aria-label={`${nomComplet(r)} : ${dit}. Changer l'état ou ouvrir les actions`}
      style={{ position: "relative", display: "inline-flex", alignItems: "center", justifyContent: "center", boxSizing: "border-box", width: 32, height: 54, padding: 0, flex: "none", border: "none", borderRadius: 9, background: retard ? COULEUR_RETARD : COULEUR_STATUT[r.statut], color: "#fff", cursor: "pointer" }}
      onClick={(e) => { e.stopPropagation(); ouvrirMenu(r, e.currentTarget); }}>
      <Picto size={18} aria-hidden="true" />
    </button>
  );
}

export type GestesLigne = Required<Pick<React.HTMLAttributes<HTMLElement>, "onClick" | "onPointerEnter" | "onPointerMove" | "onPointerLeave">>;
/** Selon la largeur du volet : l'heure et la table en colonnes, ou tout sous le nom avec les tables à droite (téléphone, iPad couché) */
export type FormeLigne = "large" | "serree";
/** Écran bas (téléphone couché, moins de 560 px de haut) : la ligne garde sa forme de téléphone, demande de Paul du 26/12/2026 */
export const ECRAN_BAS = 560;
export const formeLigne = (largeur: number, hauteurEcran = typeof window === "undefined" ? ECRAN_BAS : window.innerHeight): FormeLigne => (largeur >= 440 && hauteurEcran >= ECRAN_BAS ? "large" : "serree");
const GRILLES: Record<FormeLigne, CSSProperties> = {
  large: { gridTemplateColumns: "32px 42px minmax(0, 1fr) 40px 58px", gridTemplateAreas: '"etat heure nom couverts table" "etat . detail detail table"' },
  serree: { gridTemplateColumns: "minmax(0, 1fr) 54px" },
};

export function LigneResa({ raccourcis, actions, tiree, tirer, choisirTable, r, forme, retard, niveau, instant, catalogue, leverOption, gestes, ouvrirMenu, menuOuvert, annuler, allumee, echange }: {
  /** Les boutons rapides de cette ligne, à droite et à gauche, et le côté découvert (une seule ligne à la fois) */
  raccourcis: Raccourci[]; actions: Raccourci[]; tiree: CoteOuvert | null; tirer: (c: CoteOuvert | null) => void;
  /** Toucher le numéro de table : le plan s'ouvre pour en choisir une autre ; absent : elle ne se déplace pas */
  choisirTable?: (r: Reservation) => void;
  r: Reservation; forme: FormeLigne; retard: boolean;
  /** Sa pastille VIP, son statut et sa fréquence, s'il en a */
  niveau: React.ReactNode; instant: InstantParis; catalogue: CatalogueEtiquettes | null; leverOption: (r: Reservation) => void;
  gestes: GestesLigne; ouvrirMenu: (r: Reservation, el: HTMLElement) => void; menuOuvert: boolean; annuler?: () => void; allumee: boolean;
  /** Un nouvel horaire qui attend la réponse du client, ou une table à replacer après son accord */
  echange: string | null;
}) {
  const rapide = useRaccourcis(raccourcis, actions, tiree, tirer);
  const efface = !compte(r) ? 0.55 : 1, option = etatOption(r, instant), temps = tempsATable(r, instant), etiquettes = (r.etiquettes ?? []).length > 0;
  // Juste après un geste : de quoi le reprendre s'il est parti trop vite
  const reprendre = annuler && <button type="button" style={{ ...BTN, padding: "0 12px", minHeight: 40, fontSize: 12.5, fontWeight: 600 }} aria-label={`Annuler le changement d'état de ${nomComplet(r)}`} onClick={(e) => { e.stopPropagation(); annuler(); }}>Annuler</button>;
  const etat = <BoutonEtat r={r} retard={retard} ouvrirMenu={ouvrirMenu} menuOuvert={menuOuvert} />;
  // Le nom du client, bouton de la ligne au clavier : Entrée remonte à la ligne et ouvre le pop-up de la réservation
  const nom = <button type="button" className="resa-nom" aria-haspopup="dialog" style={{ fontWeight: 700, fontSize: 14.5, lineHeight: 1.25, opacity: efface, textDecoration: r.statut === "annulee" ? "line-through" : "none" }}>{nomComplet(r)}</button>;
  const tard = retard && <span style={{ fontSize: 12.5, fontWeight: 700, color: foncee(COULEUR_RETARD), whiteSpace: "nowrap" }}>En retard</span>;
  const depuis = temps && <span style={{ fontSize: 12.5, color: MUTED, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>À table : {temps}</span>;
  const couverts = <><span aria-hidden="true">{r.couverts} p</span><span className="resa-lu">{r.couverts} couvert{r.couverts > 1 ? "s" : ""}</span></>;
  // Plusieurs tables réunies se lisent l'une sous l'autre : la colonne reste étroite
  const tables = tablesDe(r.table_label), sansTable = tables.length === 0 && deplacable(r);
  const colonneTables = <>
    {(tables.length > 0 || sansTable) && <span className="resa-lu">{tables.length > 1 ? "Tables" : sansTable ? "Sans table" : "Table"} </span>}
    {tables.map((t, i) => <span key={i} title={t} style={{ display: "-webkit-box", WebkitBoxOrient: "vertical", WebkitLineClamp: 3, overflow: "hidden", overflowWrap: "anywhere", ...(t.length > 5 ? { fontSize: 11 } : {}) }}>{t}</span>)}
  </>;
  const surTable = choisirTable && (tables.length > 0 || sansTable) ? { onClick: (e: React.MouseEvent) => { e.stopPropagation(); choisirTable(r); }, "aria-label": `${tables.length > 1 ? `Tables ${tables.join(", ")}` : tables.length === 1 ? `Table ${tables[0]}` : "Sans table"}, ${nomComplet(r)}. Choisir sur le plan` } : null;
  const inconnue = <span title="Sans table" aria-hidden="true" style={{ display: "inline-block", boxSizing: "border-box", minWidth: 34, border: `1px dashed ${FAIBLE}`, borderRadius: 8, padding: "2px 6px", textAlign: "center", color: MUTED, fontSize: 13.5, lineHeight: 1.25 }}>?</span>;
  const suite = !!(r.notes || option || etiquettes || echange || annuleeParClient(r)) && (
    <div style={{ minWidth: 0, display: "grid", gap: 3, justifyItems: "start", color: MUTED, fontSize: 12.5, lineHeight: 1.35 }}>
      {r.notes && <span style={{ color: SOMBRE, overflowWrap: "anywhere" }}>{r.notes}</span>}
      {annuleeParClient(r) && <span>Annulée par le client</span>}
      {echange && <span style={{ color: OCRE_FONCE, fontWeight: 600 }}>{echange}</span>}
      {(option || etiquettes) && (
        <span style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
          {option && <><PastilleOption r={r} instant={instant} /><button type="button" style={{ ...BTN, padding: "4px 12px", minHeight: 36, fontSize: 12.5, color: OCRE_FONCE }} onClick={(e) => { e.stopPropagation(); leverOption(r); }}>Lever l&apos;option</button></>}
          <EtiquettesResa r={r} catalogue={catalogue} />
        </span>
      )}
    </div>
  );
  const ligne: CSSProperties = { position: "relative", overflow: "hidden", touchAction: "pan-y", cursor: "pointer", listStyle: "none", borderBottom: `1px solid ${BORD_LIGNE}`, display: "grid", ...GRILLES[forme], ...ligneSurlignee(COULEUR_STATUT[r.statut]), ...fondCouleur(r.couleur), ...(allumee ? { background: "#f5e9e2" } : {}), ...(rapide.ecart || rapide.enGeste ? { "--ecart": `${rapide.ecart}px`, "--ecart-temps": rapide.enGeste ? "0s" : ".16s" } as CSSProperties : {}) };

  // Volet étroit (téléphone, iPad couché) : tout s'aligne à gauche, l'heure et les couverts à droite, les tables dans leur colonne
  if (forme === "serree") return (
    <li data-resa={r.id} {...gestes} {...rapide.gestes} style={ligne}>
      <div style={{ minWidth: 0, padding: "8px 10px", display: "flex", alignItems: "flex-start", gap: 10 }}>
        {etat}
        <div style={{ flex: 1, minWidth: 0, display: "grid", gap: 4 }}>
        <div style={{ display: "flex", alignItems: "flex-start", gap: 8, minWidth: 0 }}>
          <span style={{ flex: 1, minWidth: 0, display: "flex", flexWrap: "wrap", alignItems: "center", gap: "2px 6px" }}>{nom}{niveau}{tard}{depuis}</span>
          <span style={{ position: "relative", flex: "none", textAlign: "right", fontFamily: OSWALD, fontWeight: 700, fontSize: 14.5, lineHeight: 1.3, color: SOMBRE, opacity: efface, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{r.heure}<span aria-hidden="true" style={{ color: FAIBLE, fontWeight: 500 }}> · </span>{couverts}</span>
        </div>
        <InfosResa r={r} reprise={reprendre || undefined} fin={<PictoOrigine origine={r.origine} />} />
        {suite}
        </div>
      </div>
      {React.createElement(surTable ? "button" : "div", { ...(surTable ? { type: "button", ...surTable } : {}), className: "resa-table", style: { position: "relative", minWidth: 0, border: 0, margin: 0, borderRadius: 0, padding: "8px 4px", background: alpha(SOMBRE, 0.045), display: "flex", flexDirection: "column", justifyContent: "center", alignItems: "center", gap: 1, textAlign: "center", fontFamily: OSWALD, fontWeight: 700, fontSize: 15, lineHeight: 1.3, color: SOMBRE, ...(surTable ? { cursor: "pointer" } : {}) } satisfies CSSProperties },
        <div style={{ opacity: efface }}>{colonneTables}{sansTable && inconnue}</div>)}
      {rapide.volet}
    </li>
  );
  return (
    <li data-resa={r.id} {...gestes} {...rapide.gestes} style={{ ...ligne, padding: "7px 12px", columnGap: 8, rowGap: 3, alignItems: "center" }}>
      <span style={{ gridArea: "heure", fontFamily: OSWALD, fontWeight: 700, fontSize: 14, color: SOMBRE, opacity: efface, fontVariantNumeric: "tabular-nums" }}>{r.heure}</span>
      <span style={{ gridArea: "nom", minWidth: 0, display: "flex", flexWrap: "wrap", alignItems: "center", gap: "2px 6px" }}>{nom}<PictoOrigine origine={r.origine} />{niveau}{tard}{depuis}{reprendre}</span>
      <span style={{ gridArea: "couverts", position: "relative", textAlign: "right", whiteSpace: "nowrap", fontFamily: OSWALD, fontWeight: 700, fontSize: 15, opacity: efface }}>{couverts}</span>
      <span style={{ gridArea: "etat", alignSelf: "start", display: "flex" }}>{etat}</span>
      <span style={{ gridArea: "table", position: "relative", justifySelf: "end", maxWidth: "100%" }}>
        {(() => {
          const vue = tables.length > 0 ? <span style={{ display: "inline-block", boxSizing: "border-box", minWidth: 34, maxWidth: "100%", background: "#fff", border: `1px solid ${BORD}`, borderRadius: 8, padding: "2px 6px", textAlign: "center", fontFamily: OSWALD, fontWeight: 700, fontSize: 13.5, lineHeight: 1.25, opacity: efface }}>{colonneTables}</span> : <>{colonneTables}{sansTable && inconnue}</>;
          // Le doigt a plus large que le dessin : la zone sensible déborde (STYLE de Cahier.tsx)
          return surTable ? <button type="button" className="resa-table" style={{ position: "relative", border: 0, margin: 0, padding: 0, background: "none", font: "inherit", color: "inherit", cursor: "pointer", maxWidth: "100%" }} {...surTable}>{vue}</button> : vue;
        })()}
      </span>
      <div style={{ gridArea: "detail", minWidth: 0, alignSelf: "start", display: "grid", gap: 3 }}><InfosResa r={r} />{suite}</div>
      {rapide.volet}
    </li>
  );
}
