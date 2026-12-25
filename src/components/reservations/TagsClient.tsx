"use client";

import React, { type CSSProperties } from "react";
import { Clock, Heart, House, Moon, Repeat, Sparkles, Undo2, UserX, type LucideIcon } from "lucide-react";
import { MAUVAIS, alpha, foncee } from "@/components/ui/charte";
import { absenceEnClair, jourCourt, type Absence } from "@/lib/reservationsAbsence";
import { getParisDate } from "@/lib/dateHelpers";
import { LIBELLE_FREQUENCE, REGLE_FREQUENCE, estFrequence, type CleFrequence } from "@/lib/reservationsFrequence";
import { CLIENT_NORMAL, COULEUR_NIVEAU, FOND_NIVEAU, niveauClient, niveauxActuels, visageDuNiveau, type NiveauHabitue, type TeinteNiveau, type Visage } from "@/lib/reservationsNiveaux";

/**
 * Les deux tags automatiques d'un client (25/12/2026, choix de Paul) : son statut selon le nombre de visites, un visage
 * dans un rond teinté (gris, jaune, orange, rouge) ; sa fréquence selon les trimestres où il est venu, un symbole et son
 * nom. `court` : le dessin seul, pour la liste du jour ; le nom reste lu au survol et par un lecteur d'écran.
 * Les visages sont dessinés et non des emoji : un emoji ne prend pas la couleur demandée et change d'un appareil à l'autre.
 */
const etoile = (x: number, y: number, r = 3.6): string => {
  const p = Array.from({ length: 10 }, (_, i) => { const a = (i * Math.PI) / 5 - Math.PI / 2, d = i % 2 ? r * 0.45 : r; return `${(x + d * Math.cos(a)).toFixed(2)} ${(y + d * Math.sin(a)).toFixed(2)}`; });
  return `M${p.join("L")}Z`;
};
const TRAITS: Record<Visage, React.ReactNode> = {
  neutre: <><circle cx="8.6" cy="10" r="1.35" fill="currentColor" stroke="none" /><circle cx="15.4" cy="10" r="1.35" fill="currentColor" stroke="none" /><path d="M8.4 15.4h7.2" /></>,
  sourire: <><circle cx="8.6" cy="9.8" r="1.35" fill="currentColor" stroke="none" /><circle cx="15.4" cy="9.8" r="1.35" fill="currentColor" stroke="none" /><path d="M7.8 14.2q4.2 4.4 8.4 0" /></>,
  heureux: <><path d="M6.9 10.6q1.7-2.7 3.4 0M13.7 10.6q1.7-2.7 3.4 0" /><path d="M7.4 13.8q4.6 5.4 9.2 0" /></>,
  etoiles: <><path d={etoile(8, 9.6)} fill="currentColor" stroke="none" /><path d={etoile(16, 9.6)} fill="currentColor" stroke="none" /><path d="M7.6 14.4h8.8a4.4 4.4 0 0 1-8.8 0Z" fill="currentColor" strokeWidth="1.2" /></>,
};
/** Le visage seul, dans son rond teinté */
export function VisageClient({ visage, couleur, taille = 22 }: { visage: Visage; couleur: TeinteNiveau; taille?: number }) {
  const trait = COULEUR_NIVEAU[couleur];
  return (
    <svg aria-hidden="true" width={taille} height={taille} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" style={{ color: trait, flex: "none", display: "block" }}>
      <circle cx="12" cy="12" r="12" fill={FOND_NIVEAU[couleur] ?? alpha(trait, 0.22)} stroke="none" />{TRAITS[visage]}
    </svg>
  );
}

const TAG: CSSProperties = { display: "inline-flex", alignItems: "center", gap: 5, maxWidth: "100%", fontSize: 12.5, fontWeight: 700, lineHeight: 1.3 };
const DESSIN_SEUL: CSSProperties = { display: "inline-flex", flex: "none" };

/** Le statut d'un client selon ses visites ; rien tant qu'aucun statut n'est réglé, ou que ses visites n'ont pas été lues (null) */
export function TagStatut({ niveaux: regles, venues, court = false, titre: dit }: { niveaux: readonly NiveauHabitue[] | null | undefined; venues: number | null | undefined; court?: boolean; /** À la place du nombre de visites, quand le tag désigne un groupe de clients */ titre?: string }) {
  if (venues == null || !regles?.length) return null;
  const niveaux = niveauxActuels(regles);
  const n = niveauClient(niveaux, venues), nom = n?.nom ?? CLIENT_NORMAL, couleur: TeinteNiveau = n?.couleur ?? "gris", titre = dit ?? `${nom} : ${venues} visite${venues > 1 ? "s" : ""}`;
  const visage = <VisageClient visage={visageDuNiveau(niveaux, n)} couleur={couleur} />;
  return court ? <span role="img" aria-label={titre} title={titre} style={DESSIN_SEUL}>{visage}</span> : <span title={titre} style={{ ...TAG, color: COULEUR_NIVEAU[couleur] }}>{visage}{nom}</span>;
}

export const PICTO_FREQUENCE: Record<CleFrequence, LucideIcon> = { nouveau: Sparkles, recent: Clock, regulier: Repeat, tres_regulier: Heart, habitue: House, a_reconquerir: Undo2, perdu: Moon };
const COULEUR_FREQUENCE: Record<CleFrequence, string> = { nouveau: "#625d54", recent: "#7a35c4", regulier: "#3a63ad", tres_regulier: "#23704f", habitue: "#876000", a_reconquerir: "#a92a78", perdu: "#b32a40" };

/** La fréquence d'un client ; rien quand elle n'est pas encore calculable */
export function TagFrequence({ frequence, court = false }: { frequence: CleFrequence | null | undefined; court?: boolean }) {
  if (!estFrequence(frequence)) return null;
  const P = PICTO_FREQUENCE[frequence], c = COULEUR_FREQUENCE[frequence], nom = LIBELLE_FREQUENCE[frequence], titre = `${nom}. ${REGLE_FREQUENCE[frequence]}`;
  const fond: CSSProperties = { background: alpha(c, 0.13), color: c, borderRadius: 8, boxSizing: "border-box", height: 22 };
  return court
    ? <span role="img" aria-label={`Fréquence : ${nom}`} title={titre} style={{ ...DESSIN_SEUL, ...fond, width: 22, alignItems: "center", justifyContent: "center" }}><P size={14} aria-hidden="true" /></span>
    : <span title={titre} style={{ ...TAG, ...fond, padding: "0 8px 0 6px", whiteSpace: "nowrap" }}><P size={14} aria-hidden="true" style={{ flex: "none" }} />{nom}</span>;
}

/** « No-show le 12/12 » (daté, pour ne pas se lire comme l'état de la réservation du jour) : le client n'est pas venu la dernière fois, et n'est pas revenu depuis. `court` : le dessin seul, pour la liste. */
export function TagAbsence({ absence, court = false }: { absence: Absence | null | undefined; court?: boolean }) {
  if (!absence) return null;
  const dit = absenceEnClair(absence, getParisDate()), c = foncee(MAUVAIS);
  const fond: CSSProperties = { background: alpha(MAUVAIS, 0.13), color: c, borderRadius: 8, boxSizing: "border-box", height: 22 };
  return court
    ? <span role="img" aria-label={dit} title={dit} style={{ ...DESSIN_SEUL, ...fond, width: 22, alignItems: "center", justifyContent: "center" }}><UserX size={14} aria-hidden="true" /></span>
    : <span role="img" aria-label={dit} title={dit} style={{ ...TAG, ...fond, padding: "0 8px 0 6px", whiteSpace: "nowrap" }}><UserX size={14} aria-hidden="true" style={{ flex: "none" }} />No-show le {jourCourt(absence)}</span>;
}
