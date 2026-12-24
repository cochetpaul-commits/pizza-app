"use client";

import React, { useCallback, useState } from "react";
import { BTN, CHAMP, INTERTITRE, MAUVAIS, MUTED, SOMBRE } from "@/components/ui/charte";
import { BORNES } from "@/lib/reservationsImport";
import { CATEGORIE_AUTRES, COULEUR_TEINTE, categorieDe, cleEtiquette, type CatalogueEtiquettes } from "@/lib/reservationsEtiquettes";
import { Fenetre, PRINCIPAL, message } from "@/components/reservations/commun";
import { PiluleEtiquette } from "@/components/reservations/PiluleEtiquette";

/**
 * Le choix des étiquettes d'un client (26/12/2026) : plein écran sur téléphone, fenêtre ailleurs. Une recherche, puis
 * les étiquettes en pilules rangées par catégorie ; un appui pose l'étiquette (pilule pleine) ou la retire. Rien n'est
 * enregistré avant le bouton du bas. Le catalogue reçu est déjà filtré par le serveur : un équipier n'y trouve aucune
 * catégorie réservée. Le même choix sert aux étiquettes d'une réservation (`pourResa`). Une étiquette libre (hors catalogue) ne se crée que par un manager ou la direction (`libre`).
 */
const uneLigne = (s: string) => s.replace(/\s+/g, " ").trim();
const memeListe = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x) => b.some((y) => cleEtiquette(x) === cleEtiquette(y)));

export function SelecteurEtiquettes({ qui, catalogue, utilisees = [], depart, libre, max = BORNES.etiquettes, pourResa = false, bouton, envoi = false, erreur = null, valider, fermer }: {
  /** Le client, sous le titre */
  qui?: string;
  catalogue: CatalogueEtiquettes;
  /** Les étiquettes déjà portées par d'autres fiches : celles qui sont hors catalogue se retrouvent dans « Autres » (managers et direction : un équipier ne pourrait pas les poser) */
  utilisees?: readonly string[];
  depart: readonly string[];
  libre: boolean;
  /** Étiquettes au plus (une fiche client par défaut) */
  max?: number;
  /** Pour une réservation, pas pour une fiche client : seuls les mots changent */
  pourResa?: boolean;
  bouton: string;
  envoi?: boolean; erreur?: string | null;
  valider: (etiquettes: string[]) => void;
  fermer: () => void;
}) {
  const [choisies, setChoisies] = useState<string[]>([...depart]);
  const [recherche, setRecherche] = useState("");
  const [refus, setRefus] = useState<string | null>(null);
  const change = !memeListe(choisies, depart);
  const quitter = useCallback(() => {
    if (change && !window.confirm("Fermer sans garder les étiquettes que vous venez de choisir ?")) return;
    fermer();
  }, [change, fermer]);

  const estChoisie = (e: string) => choisies.some((x) => cleEtiquette(x) === cleEtiquette(e));
  const basculer = (e: string) => {
    setRefus(null);
    if (estChoisie(e)) { setChoisies(choisies.filter((x) => cleEtiquette(x) !== cleEtiquette(e))); return; }
    if (choisies.length >= max) { setRefus(`Une ${pourResa ? "réservation" : "fiche"} porte ${max} étiquettes au plus : retirez-en une pour en ajouter une autre.`); return; }
    setChoisies([...choisies, e]);
  };

  // « Autres » : ce que la fiche porte, ce qui vient d'être créé et ce que d'autres fiches portent, hors du catalogue
  const autres = new Map<string, string>();
  for (const e of [...depart, ...choisies, ...(libre ? utilisees : [])]) if (cleEtiquette(e) && !categorieDe(catalogue, e) && !autres.has(cleEtiquette(e))) autres.set(cleEtiquette(e), e);
  const texte = uneLigne(recherche), cherche = cleEtiquette(texte);
  const groupes = [
    ...catalogue.categories.map((c) => ({ id: c.id, nom: c.nom, couleur: COULEUR_TEINTE[c.couleur], etiquettes: c.etiquettes })),
    { id: CATEGORIE_AUTRES.id, nom: CATEGORIE_AUTRES.nom, couleur: COULEUR_TEINTE[CATEGORIE_AUTRES.couleur], etiquettes: [...autres.values()].sort((a, b) => a.localeCompare(b, "fr")) },
  ].map((g) => ({ ...g, etiquettes: cherche ? g.etiquettes.filter((e) => cleEtiquette(e).includes(cherche)) : g.etiquettes })).filter((g) => g.etiquettes.length > 0);
  const trouvees = groupes.flatMap((g) => g.etiquettes);
  const exacte = trouvees.find((e) => cleEtiquette(e) === cherche);
  const creable = libre && !!cherche && !exacte;
  const creer = () => { if (!creable) return; basculer(texte); setRecherche(""); };
  /** Entrée : pose l'étiquette trouvée quand il n'y a pas de doute (sans jamais retirer celle qui l'est déjà), jamais une création par mégarde quand d'autres répondent */
  const entree = () => {
    const seule = exacte ?? (trouvees.length === 1 ? trouvees[0] : undefined);
    if (cherche && seule) { if (!estChoisie(seule)) basculer(seule); setRecherche(""); } else if (trouvees.length === 0) creer();
  };

  const probleme = refus ?? erreur;
  return (
    <Fenetre nom={qui ? `Étiquettes de ${qui}` : pourResa ? "Étiquettes de la réservation" : "Étiquettes du client"} titre={pourResa ? "Étiquettes de la réservation" : "Étiquettes"} sousTitre={qui} largeur={720} grande fermer={quitter}
      pied={
        <>
          {probleme && <div role="alert" style={{ ...message(MAUVAIS), flexBasis: "100%" }}>{probleme}</div>}
          <span role="status" style={{ flex: 1, color: MUTED, fontSize: 13, minWidth: 0 }}>{choisies.length === 0 ? "Aucune choisie" : `${choisies.length} choisie${choisies.length > 1 ? "s" : ""}`}</span>
          <button type="button" style={{ ...BTN, minHeight: 44 }} onClick={quitter}>Annuler</button>
          <button type="button" style={{ ...PRINCIPAL, minHeight: 44, opacity: envoi || !change ? 0.5 : 1 }} disabled={envoi || !change} onClick={() => valider(choisies)}>{envoi ? "Enregistrement…" : bouton}</button>
        </>
      }>
      <div style={{ display: "flex", gap: 6 }}>
        <input type="search" value={recherche} maxLength={BORNES.etiquette} onChange={(e) => { setRecherche(e.target.value); setRefus(null); }} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); entree(); } }}
          autoComplete="off" spellCheck={false} aria-label={libre ? "Chercher ou créer une étiquette" : "Chercher une étiquette"} placeholder={libre ? "Chercher ou créer une étiquette" : "Chercher une étiquette"} style={{ ...CHAMP, flex: 1, height: 44, fontSize: 16 }} />
        {recherche && <button type="button" style={{ ...BTN, minHeight: 44 }} onClick={() => setRecherche("")}>Effacer</button>}
      </div>
      {groupes.map((g) => (
        <div key={g.id} role="group" aria-label={g.nom} style={{ display: "grid", gap: 8 }}>
          <div style={{ ...INTERTITRE, color: SOMBRE, display: "flex", alignItems: "center", gap: 8 }}>
            <span aria-hidden="true" style={{ width: 10, height: 10, borderRadius: 5, background: g.couleur, flex: "none" }} />{g.nom}
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {g.etiquettes.map((e) => <PiluleEtiquette key={e} nom={e} couleur={g.couleur} choisie={estChoisie(e)} onClick={() => basculer(e)} />)}
          </div>
        </div>
      ))}
      {groupes.length === 0 && <div style={{ color: MUTED, fontSize: 13 }}>{cherche ? "Aucune étiquette ne correspond." : "Aucune étiquette à proposer pour le moment."}</div>}
      {creable && (
        <div style={{ display: "grid", gap: 6, justifyItems: "start" }}>
          <button type="button" style={{ ...BTN, minHeight: 44, whiteSpace: "normal", textAlign: "left" }} onClick={creer}>Créer l&apos;étiquette « {texte} »</button>
          <span style={{ color: MUTED, fontSize: 12.5 }}>Elle ira dans « Autres », vue des managers et de la direction seulement. Pour lui donner une catégorie et une couleur, ajoutez-la dans Réglages, Étiquettes.</span>
        </div>
      )}
    </Fenetre>
  );
}
