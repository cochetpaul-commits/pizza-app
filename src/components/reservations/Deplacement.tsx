"use client";

import React, { useCallback, useRef, useState } from "react";
import { ATTENTION, BON, BTN, INTERTITRE, MAUVAIS, MUTED, pastille, surligne } from "@/components/ui/charte";
import { MenuFlottant, ancreDe, type LigneMenu } from "@/components/ui/MenuFlottant";
import { Fenetre, lireErreur } from "@/components/reservations/commun";
import { fetchApi } from "@/lib/fetchApi";
import type { AncreMenu } from "@/lib/menuFlottant";
import { nomComplet, ouEnBref, type ReglagesResa, type Reservation } from "@/lib/reservations";
import type { Maintenant, PlanSalle } from "@/lib/reservationsPlan";
import { aTables, autreTable, dejaLa, demandeDeplacer, demandeInterchanger, demandeRemettre, destinations, echangeEntre, nomTables, type Cible, type DemandeTables, type Destination } from "@/lib/reservationsDeplacement";

/**
 * Changer une réservation de table (24/12/2026) : ce qui suit un lâcher sur le plan, et la fenêtre « Changer de table » du
 * pop-up, qui mène au même résultat sans souris ni doigt. Libre : placée, avec « Annuler » en bas de l'écran. Sinon un
 * petit menu près de la table dit ce qui gêne et laisse choisir. Aucun e-mail ne part au client.
 */
type Question = { id: string; destination: Destination; ancre: AncreMenu };

export function useDeplacement({ plan, liste, reglages, instant, appliquer, relire, dire }: {
  plan: PlanSalle; liste: Reservation[]; reglages: ReglagesResa; instant: Maintenant;
  /** Une réservation à jour, rendue par le serveur */
  appliquer: (r: Reservation) => void;
  relire: () => void;
  /** Le message en bas de l'écran, avec son bouton « Annuler » s'il y en a un */
  dire: (texte: string, couleur?: string, annuler?: () => void) => void;
}) {
  const [question, setQuestion] = useState<Question | null>(null);
  const [choix, setChoix] = useState<{ id: string } | null>(null);
  const retour = useRef<HTMLElement | null>(null), envoi = useRef(false);

  const envoyer = useCallback(async (demande: DemandeTables): Promise<Reservation[] | null> => {
    // Un changement est déjà parti : le second geste attend sa réponse
    if (envoi.current) { dire("Un changement de table est en cours d'enregistrement. Recommencez dans un instant.", ATTENTION); return null; }
    envoi.current = true;
    try {
      const res = await fetchApi("/api/reservations/tables", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(demande) }).catch(() => null);
      if (!res || !res.ok) {
        dire(res ? await lireErreur(res) : "Connexion perdue : vérifiez la table dans le cahier avant de recommencer.", res?.status === 409 ? ATTENTION : MAUVAIS);
        relire();
        return null;
      }
      const j = (await res.json().catch(() => null)) as { reservations?: Reservation[] } | null, lues = j?.reservations ?? [];
      for (const r of lues) appliquer(r);
      if (lues.length < demande.mouvements.length) relire();
      return lues;
    } finally { envoi.current = false; }
  }, [appliquer, relire, dire]);

  /** Écrit le changement, le dit, et propose de revenir en arrière pendant huit secondes */
  const faire = useCallback(async (demande: DemandeTables, avant: Reservation[], texte: string) => {
    // Qui partageait déjà leurs tables : « Annuler » les y retrouve sans être refusé
    const avec = Object.fromEntries(avant.map((r) => [r.id, dejaLa(liste, r, reglages, instant)]));
    const apres = await envoyer(demande);
    if (!apres) return;
    const annuler = async () => { if (await envoyer(demandeRemettre(avant, apres, avec))) dire(avant.length > 1 ? "Les deux réservations ont retrouvé leur table." : `${nomComplet(avant[0])} : ${avant[0].table_label ? "revenue à sa table" : "de nouveau sans table"}.`, BON); };
    dire(texte, BON, apres.length === avant.length ? () => void annuler() : undefined);
    // Au clavier, depuis le plan : le bouton de la réservation a changé de table, le focus est tombé avec l'ancien. Rien d'autre ne l'a pris : il la suit.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (document.activeElement === document.body && retour.current && !retour.current.isConnected) document.querySelector<HTMLElement>(`[data-table] [data-resa="${avant[0].id}"]`)?.focus({ preventScroll: true });
    }));
  }, [envoyer, dire, liste, reglages, instant]);
  const placer = useCallback((r: Reservation, vers: Cible, forcer = false) => faire(demandeDeplacer(r, vers, forcer), [r], `${nomComplet(r)} (${r.couverts}) est maintenant ${aTables(vers.tables)}.`), [faire]);

  /** Depuis l'historique : la réservation retrouve la table et la zone d'avant, si la place est encore libre */
  const remettre = useCallback(async (r: Reservation, vers: Pick<Reservation, "table_label" | "zone">) => {
    const lues = await envoyer(demandeRemettre([{ ...r, ...vers }], [r]));
    if (lues) dire(`${nomComplet(r)} : ${vers.table_label ? "revenue à sa table d'avant" : "de nouveau sans table"}.`, BON);
  }, [envoyer, dire]);

  /** `depuisListe` : choisie dans « Changer de table » ; le clavier reviendra d'où la fenêtre a été ouverte */
  const deposer = useCallback((r: Reservation, table: string, el: HTMLElement, depuisListe = false) => {
    const d = destinations(plan, liste, r, reglages, instant)(table);
    if (d.etat === "meme") return;
    if (!depuisListe) retour.current = null;
    if (d.etat === "libre") { void placer(r, d.cible); return; }
    if (d.etat === "refus") { dire(d.raison, ATTENTION); return; }
    if (!depuisListe) retour.current = el.querySelector("button") ?? el;
    setQuestion({ id: r.id, destination: d, ancre: ancreDe(el) });
  }, [plan, liste, reglages, instant, placer, dire]);

  const fermer = useCallback((rendreFocus: boolean) => { if (rendreFocus) retour.current?.focus({ preventScroll: true }); setQuestion(null); }, []);
  const fermerChoix = useCallback(() => { setChoix(null); retour.current?.focus({ preventScroll: true }); }, []);
  const ouvrirChoix = useCallback((r: Reservation, bouton: HTMLElement | null) => { retour.current = bouton; setChoix({ id: r.id }); }, []);

  // La réservation est relue dans le cahier : partie ailleurs entre-temps, la question ne se pose plus
  const r = question ? liste.find((x) => x.id === question.id) : undefined, aChoisir = choix ? liste.find((x) => x.id === choix.id) : undefined;
  // Une question oubliée ne ressurgit pas quand la réservation revient à l'écran (autre jour, puis retour)
  if (question && !r) setQuestion(null);
  if (choix && !aChoisir) setChoix(null);
  const lignes = (): { message: string; lignes: LigneMenu[] } | null => {
    if (!question || !r || !("cible" in question.destination)) return null;
    const d = question.destination, rien: LigneMenu = { cle: "annuler", libelle: "Annuler", separe: true };
    if (d.etat === "libre") return null;
    if (d.etat !== "prise") return { message: d.raison, lignes: [{ cle: "forcer", libelle: "Placer quand même", action: () => void placer(r, d.cible, true) }, rien] };
    const e = echangeEntre(plan, liste, r, d.occupants, reglages, instant), autre = autreTable(plan, liste, r, d.cible.tables, reglages, instant);
    return {
      message: [d.raison, e.possible ? e.reserve : null].filter(Boolean).join(" "),
      lignes: [
        { cle: "echange", libelle: "Interchanger les tables", ...(e.possible ? { action: () => void faire(demandeInterchanger(r, e), [r, e.autre], `${nomComplet(r)} est ${aTables(e.versR.tables)}, ${nomComplet(e.autre)} ${aTables(e.versAutre.tables)}.`) } : { inactif: e.raison }) },
        { cle: "auto", libelle: "Attribution automatique", ...(autre ? { detail: `${autre.tables.length > 1 ? "tables" : "table"} ${autre.tables.join(" + ")}`, action: () => void placer(r, autre) } : { inactif: `Aucune autre table libre pour ${r.couverts} à ${r.heure}` }) },
        rien,
      ],
    };
  };
  const menu = lignes();
  const fenetres = (
    <>
      {question && r && menu && <MenuFlottant nom={`Déplacer ${nomComplet(r)}`} titre={`${nomComplet(r)} · ${r.heure} · ${r.couverts} p`} message={menu.message} lignes={menu.lignes} ancre={question.ancre} fermer={fermer} />}
      {aChoisir && <ChoixTable r={aChoisir} plan={plan} ou={destinations(plan, liste, aChoisir, reglages, instant)} fermer={fermerChoix} choisir={(table, el) => { deposer(aChoisir, table, el, true); fermerChoix(); }} />}
    </>
  );
  return { deposer, ouvrirChoix, remettre, fenetres };
}

/** « Changer de table » : toutes les tables, salle par salle, avec ce qui se passerait sur chacune */
function ChoixTable({ r, plan, ou, fermer, choisir }: { r: Reservation; plan: PlanSalle; ou: (table: string) => Destination; fermer: () => void; choisir: (table: string, el: HTMLElement) => void }) {
  const dire = (d: Destination): { texte: string; etat: string; couleur: string } => {
    if (d.etat === "meme") return { texte: "", etat: "Sa table", couleur: MUTED };
    if (d.etat === "libre") return { texte: d.cible.tables.length > 1 ? `Avec ${nomTables(d.cible.tables)}` : "", etat: "Libre", couleur: BON };
    return { texte: d.raison, etat: d.etat === "prise" ? "Prise" : d.etat === "petite" ? "Trop petite" : d.etat === "fermee" ? "Fermée ou bloquée" : "Impossible", couleur: d.etat === "refus" ? MUTED : ATTENTION };
  };
  return (
    <Fenetre nom={`Changer de table : ${nomComplet(r)}`} titre={r.table_label ? "Changer de table" : "Choisir une table"} sousTitre={[nomComplet(r), r.heure, `${r.couverts} couvert${r.couverts > 1 ? "s" : ""}`, ouEnBref(r.zone, r.table_label)].filter(Boolean).join(" · ")} fermer={fermer} largeur={560} grande
      pied={<button type="button" style={{ ...BTN, minHeight: 44 }} onClick={fermer}>Fermer</button>}>
      {plan.salles.filter((s) => s.tables.length > 0).map((s) => (
        <section key={s.id} aria-label={s.nom} style={{ display: "grid", gap: 6 }}>
          <span style={INTERTITRE}>{s.nom}</span>
          {[...s.tables].sort((a, b) => a.nom.localeCompare(b.nom, "fr", { numeric: true })).map((t) => {
            const d = ou(t.nom), x = dire(d), inerte = d.etat === "meme" || d.etat === "refus";
            return (
              <button key={t.id} type="button" aria-disabled={inerte || undefined} onClick={(e) => { if (!inerte) choisir(t.nom, e.currentTarget); }}
                style={{ ...BTN, ...(d.etat === "libre" ? surligne(BON) : {}), borderRadius: 10, minHeight: 44, display: "flex", alignItems: "center", gap: 10, textAlign: "left", whiteSpace: "normal", fontWeight: 500, color: inerte ? MUTED : "#1a1a1a", cursor: inerte ? "default" : "pointer" }}>
                <span style={{ flex: 1, minWidth: 0, display: "grid", gap: 2 }}>
                  <span><b>Table {t.nom}</b> · {t.max} place{t.max > 1 ? "s" : ""}</span>
                  {x.texte && <span style={{ fontSize: 12.5, color: MUTED, overflowWrap: "anywhere" }}>{x.texte}</span>}
                </span>
                <span style={pastille(x.couleur)}>{x.etat}</span>
              </button>
            );
          })}
        </section>
      ))}
    </Fenetre>
  );
}
