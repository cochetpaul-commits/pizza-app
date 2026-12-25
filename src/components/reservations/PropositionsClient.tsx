"use client";

import React, { useCallback, useEffect, useId, useRef, useState, type CSSProperties } from "react";
import { BORD_LIGNE, CADRE, MAUVAIS, MUTED, SOMBRE, pastille, surligne, ACCENT } from "@/components/ui/charte";
import { fetchApi } from "@/lib/fetchApi";
import { afficherTelephone, nomComplet } from "@/lib/reservations";
import { COULEUR_TEINTE } from "@/lib/reservationsEtiquettes";
import { filtresProposition, type ChampPropose, type ClientPropose } from "@/lib/reservationsFichier";
import type { NiveauHabitue } from "@/lib/reservationsNiveaux";
import { venuesEnClair } from "@/lib/reservationsImport";
import { PiluleEtiquette } from "@/components/reservations/PiluleEtiquette";
import { TagAbsence, TagFrequence, TagStatut } from "@/components/reservations/TagsClient";

/**
 * Les clients proposés sous le numéro, le nom ou le prénom de la fiche de réservation (24/12/2026). Une aide seulement :
 * rien n'est rempli tant qu'une proposition n'est pas choisie, et si la recherche ne répond pas, rien ne s'affiche et la
 * saisie continue. Le texte tapé part dans le corps de la demande (/api/reservations/clients/propositions).
 * Clavier : flèches, Entrée, Échap (qui ferme la liste, pas la fiche). Au doigt : toucher une proposition ne retire pas
 * le clavier de l'écran, et fermer le clavier laisse la liste en vue ; elle est dans la page, pas par-dessus.
 */
/** Pause de frappe avant de chercher */
const PAUSE_MS = 250;
/** Le champ et son nom, au-dessus de la liste : gardés en vue quand la page défile pour montrer la liste */
const PLACE_DU_CHAMP = 90;
const HORS_ECRAN: CSSProperties = { position: "absolute", width: 1, height: 1, overflow: "hidden", clip: "rect(0 0 0 0)", whiteSpace: "nowrap" };

export type Propositions = {
  /** À étaler sur le champ de saisie `champ` */
  proprietes: (champ: string) => React.InputHTMLAttributes<HTMLInputElement>;
  /** La liste, à poser sous le champ `champ` */
  liste: (champ: string) => React.ReactNode;
  /** À poser sur la sortie (onBlur) des champs : passer ailleurs ferme la liste, fermer le clavier de l'écran la laisse en vue */
  quitterChamp: (e: React.FocusEvent) => void;
};

/**
 * `actif` : le champ en cours de frappe (null : aucun, rien n'est cherché) ; `texte` : ce qu'on y cherche.
 * `sauf` : le client déjà reconnu, qu'il est inutile de proposer.
 */
export function usePropositions({ actif, type, texte, sauf, niveaux, choisir, quitter }: {
  actif: string | null; type: ChampPropose; texte: string; sauf: string | null; niveaux: readonly NiveauHabitue[];
  choisir: (c: ClientPropose) => void; quitter: () => void;
}): Propositions {
  const id = useId();
  const [lue, setLue] = useState<{ champ: string; clients: ClientPropose[] } | null>(null);
  const [survol, setSurvol] = useState(-1);
  const champActif = useRef<HTMLInputElement | null>(null), cadre = useRef<HTMLUListElement>(null);
  // Même règle qu'au serveur : 3 lettres ou 4 chiffres, sinon rien ne part
  const cherchable = actif !== null && filtresProposition(type, texte) !== null;

  useEffect(() => {
    if (!cherchable || !actif) return;
    // Une réponse arrivée après une autre frappe ne compte plus
    let perimee = false;
    const minuteur = window.setTimeout(async () => {
      const res = await fetchApi("/api/reservations/clients/propositions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ champ: type, texte }) }).catch(() => null);
      const j = res && res.ok ? ((await res.json().catch(() => null)) as { clients?: ClientPropose[] } | null) : null;
      if (perimee) return;
      setSurvol(-1);
      setLue({ champ: actif, clients: Array.isArray(j?.clients) ? j.clients : [] });
    }, PAUSE_MS);
    return () => { perimee = true; window.clearTimeout(minuteur); };
  }, [cherchable, actif, type, texte]);

  // En attendant la réponse suivante, la liste du même champ reste en place : la page ne saute pas à chaque lettre
  const clients = cherchable && lue && lue.champ === actif ? lue.clients.filter((c) => c.id !== sauf) : [];
  const ouverte = clients.length > 0;
  const fermer = useCallback(() => { setLue(null); setSurvol(-1); quitter(); }, [quitter]);
  // La liste est au-dessus d'autres boutons : la fermer pendant qu'on appuie sur l'un d'eux le ferait bouger sous la
  // souris, et le clic serait perdu. Elle attend donc que le bouton de la souris soit relâché et le clic parti.
  const appui = useRef(false), aFermer = useRef(false);
  useEffect(() => {
    const appuyer = (e: PointerEvent) => { appui.current = e.pointerType === "mouse"; };
    const relacher = () => {
      appui.current = false;
      if (aFermer.current) { aFermer.current = false; window.setTimeout(fermer, 0); }
    };
    window.addEventListener("pointerdown", appuyer, true);
    window.addEventListener("pointerup", relacher, true);
    window.addEventListener("pointercancel", relacher, true);
    return () => {
      window.removeEventListener("pointerdown", appuyer, true);
      window.removeEventListener("pointerup", relacher, true);
      window.removeEventListener("pointercancel", relacher, true);
    };
  }, [fermer]);
  const quitterChamp = (e: React.FocusEvent) => {
    if (!e.relatedTarget) return;
    if (appui.current) aFermer.current = true; else fermer();
  };
  const prendre = (c: ClientPropose) => { fermer(); choisir(c); };

  // Échap : écouté avant les fenêtres (elles l'écoutent sur la page), pour ne fermer que la liste
  useEffect(() => {
    if (!ouverte) return;
    const touche = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || document.activeElement !== champActif.current) return;
      e.stopPropagation(); e.preventDefault(); fermer();
    };
    window.addEventListener("keydown", touche, true);
    return () => window.removeEventListener("keydown", touche, true);
  }, [ouverte, fermer]);
  // La liste s'ouvre sous le champ : si elle passe sous le bas de la fenêtre ou le clavier de l'écran, la page défile juste
  // assez pour la montrer, sans jamais cacher le champ (scrollMarginTop de la liste)
  useEffect(() => { if (clients.length > 0) cadre.current?.scrollIntoView({ block: "nearest" }); }, [clients.length]);
  useEffect(() => { if (survol >= 0) cadre.current?.children[survol]?.scrollIntoView({ block: "nearest" }); }, [survol]);

  const proprietes = (champ: string): React.InputHTMLAttributes<HTMLInputElement> => {
    const ici = ouverte && champ === actif;
    return {
      role: "combobox", "aria-autocomplete": "list", "aria-expanded": ici, "aria-controls": ici ? `${id}-liste` : undefined,
      "aria-activedescendant": ici && survol >= 0 ? `${id}-${survol}` : undefined,
      onFocus: (e) => { champActif.current = e.currentTarget; },
      onKeyDown: (e) => {
        if (!ici) return;
        if (e.key === "ArrowDown") { e.preventDefault(); setSurvol((survol + 1) % clients.length); }
        else if (e.key === "ArrowUp") { e.preventDefault(); setSurvol(survol <= 0 ? clients.length - 1 : survol - 1); }
        else if (e.key === "Enter" && survol >= 0 && clients[survol]) { e.preventDefault(); prendre(clients[survol]); }
      },
    };
  };

  const liste = (champ: string) => {
    if (champ !== actif) return null;
    return (
      <>
        <span role="status" style={HORS_ECRAN}>{ouverte ? `${clients.length} client${clients.length > 1 ? "s proposés" : " proposé"}` : ""}</span>
        {ouverte && (
          <ul ref={cadre} id={`${id}-liste`} role="listbox" aria-label="Clients proposés" style={{ ...CADRE, listStyle: "none", margin: 0, padding: 4, display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 2, scrollMarginTop: PLACE_DU_CHAMP }}
            // Le champ garde le clavier : sans cela le clavier de l'écran se fermerait et la liste bougerait sous le doigt
            onMouseDown={(e) => e.preventDefault()}>
            {clients.map((c, i) => (
              <li key={c.id} id={`${id}-${i}`} role="option" aria-selected={survol === i} onClick={() => prendre(c)} onPointerEnter={(e) => { if (e.pointerType === "mouse") setSurvol(i); }}
                style={{ display: "grid", gap: 3, minHeight: 48, padding: "8px 10px", borderRadius: 10, cursor: "pointer", fontSize: 14, lineHeight: 1.35, color: SOMBRE, ...(survol === i ? surligne(ACCENT) : { border: `1px solid ${BORD_LIGNE}` }) }}>
                <span style={{ display: "flex", flexWrap: "wrap", gap: 6, alignItems: "center" }}>
                  <b style={{ fontSize: 15, overflowWrap: "anywhere" }}>{nomComplet(c)}</b>
                  {c.bloque && <span style={pastille(MAUVAIS)}>Bloqué</span>}
                  <TagStatut niveaux={niveaux} venues={c.visites} />
                  <TagFrequence frequence={c.frequence} />
                  <TagAbsence absence={c.absence} />
                  {c.etiquettes.map((e) => <PiluleEtiquette key={e.nom} nom={e.nom} couleur={COULEUR_TEINTE[e.couleur]} />)}
                </span>
                <span style={{ color: MUTED, fontSize: 13, overflowWrap: "anywhere" }}>{[afficherTelephone(c.telephone), c.email, venuesEnClair(c.visites, 0)].filter(Boolean).join(" · ")}</span>
              </li>
            ))}
          </ul>
        )}
      </>
    );
  };
  return { proprietes, liste, quitterChamp };
}
