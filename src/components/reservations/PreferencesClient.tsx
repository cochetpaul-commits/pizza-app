"use client";

import React, { useEffect, useState, type CSSProperties } from "react";
import { ATTENTION, BORD_LIGNE, BTN, CHAMP, FAIBLE, INTERTITRE, MAUVAIS, MUTED, SOMBRE, filtre } from "@/components/ui/charte";
import { fetchApi } from "@/lib/fetchApi";
import { cleNom } from "@/lib/reservationsPlan";
import { NOTE_PLAT_MAX, PLATS_HABITUELS_MAX, TABLES_PREFEREES_MAX, type PlatCarte, type PlatHabituelLu } from "@/lib/reservationsPreferences";
import { lireErreur, message } from "@/components/reservations/commun";

/**
 * Les préférences d'un client à l'écran (26/12/2026) : ses tables préférées, dans l'ordre, et ses plats habituels.
 * La lecture (`ListePlats`) sert à la fiche client et à la fiche d'une réservation ; le choix, à la fiche client seule.
 * Rien ici n'enregistre : la fiche client envoie, avec le bouton du cadre.
 */
/** Les tables du plan rangées par salle, telles que /api/reservations/clients les rend */
export type SalleChoix = { nom: string; tables: { nom: string; places: number }[] };
const DISCRET: CSSProperties = { ...BTN, minHeight: 40, padding: "6px 12px", fontSize: 13 };
const inactif = (oui: boolean): CSSProperties => (oui ? { opacity: 0.4, cursor: "default" } : {});
const LIGNE: CSSProperties = { display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", padding: "8px 0", borderBottom: `1px solid ${BORD_LIGNE}` };

/** Les plats habituels, en lecture : un plat retiré de la carte reste écrit, grisé */
export function ListePlats({ plats, carteLue }: { plats: readonly PlatHabituelLu[]; carteLue?: boolean }) {
  return (
    <div style={{ display: "grid", gap: 6 }}>
      <ul style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 6, fontSize: 14 }}>
        {plats.map((p) => (
          <li key={p.id} style={{ overflowWrap: "anywhere", lineHeight: 1.35 }}>
            <span style={{ fontWeight: 600, color: p.plusALaCarte ? FAIBLE : SOMBRE }}>{p.nom}</span>
            {p.note && <span style={{ color: p.plusALaCarte ? FAIBLE : SOMBRE }}> · {p.note}</span>}
            {p.plusALaCarte && <span style={{ color: MUTED, fontSize: 12.5 }}> (plus à la carte)</span>}
          </li>
        ))}
      </ul>
      {carteLue === false && <span style={{ color: MUTED, fontSize: 12.5 }}>La carte n&apos;a pas pu être lue : un de ces plats n&apos;y est peut-être plus.</span>}
    </div>
  );
}

/** Choisir les tables préférées : la liste choisie, dans l'ordre, puis les tables du plan rangées par salle */
export function ChoixTables({ salles, choisies, changer, horsPlan }: { salles: readonly SalleChoix[] | null; choisies: readonly string[]; changer: (tables: string[]) => void; horsPlan: readonly string[] }) {
  const rang = (nom: string) => choisies.findIndex((x) => cleNom(x) === cleNom(nom));
  const pleine = choisies.length >= TABLES_PREFEREES_MAX;
  const basculer = (nom: string) => { if (rang(nom) >= 0) changer(choisies.filter((x) => cleNom(x) !== cleNom(nom))); else if (!pleine) changer([...choisies, nom]); };
  const deplacer = (i: number, pas: -1 | 1) => {
    if (i + pas < 0 || i + pas >= choisies.length) return;
    const suite = [...choisies];
    [suite[i], suite[i + pas]] = [suite[i + pas], suite[i]];
    changer(suite);
  };
  return (
    <div style={{ display: "grid", gap: 14 }}>
      {choisies.length === 0 ? <span style={{ color: MUTED, fontSize: 13 }}>Touchez les tables ci-dessous, en commençant par sa préférée.</span> : (
        <ol aria-label="Tables préférées, dans l'ordre" style={{ listStyle: "none", margin: 0, padding: 0 }}>
          {choisies.map((t, i) => (
            <li key={cleNom(t)} style={LIGNE}>
              <span style={{ color: MUTED, fontSize: 13, minWidth: 18 }}>{i + 1}.</span>
              <b style={{ flex: "1 1 60px", fontSize: 14 }}>Table {t}</b>
              {/* aria-disabled plutôt que disabled : un bouton désactivé sous le doigt perdrait le clavier */}
              <button type="button" aria-disabled={i === 0} aria-label={`Monter la table ${t}`} style={{ ...DISCRET, ...inactif(i === 0) }} onClick={() => deplacer(i, -1)}>Monter</button>
              <button type="button" aria-disabled={i === choisies.length - 1} aria-label={`Descendre la table ${t}`} style={{ ...DISCRET, ...inactif(i === choisies.length - 1) }} onClick={() => deplacer(i, 1)}>Descendre</button>
              <button type="button" aria-label={`Retirer la table ${t}`} style={{ ...DISCRET, color: MAUVAIS }} onClick={() => basculer(t)}>Retirer</button>
            </li>
          ))}
        </ol>
      )}
      {horsPlan.length > 0 && <div style={message(ATTENTION)}>{horsPlan.length > 1 ? `Les tables ${horsPlan.join(", ")} ne sont plus dans le plan de salle : elles seront retirées` : `La table ${horsPlan[0]} n'est plus dans le plan de salle : elle sera retirée`} à l&apos;enregistrement.</div>}
      {pleine && <span role="status" style={{ color: MUTED, fontSize: 12.5 }}>{TABLES_PREFEREES_MAX} tables au plus : retirez-en une pour en choisir une autre.</span>}
      {!salles && <div role="alert" style={message(MAUVAIS)}>Le plan de salle n&apos;a pas pu être lu. Fermez la fiche et rouvrez-la.</div>}
      {(salles ?? []).map((s, k) => (
        <div key={`${s.nom}-${k}`} role="group" aria-label={`Tables : ${s.nom}`} style={{ display: "grid", gap: 8 }}>
          <span style={INTERTITRE}>{s.nom}</span>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
            {s.tables.map((t) => {
              const r = rang(t.nom), choisie = r >= 0, bloque = pleine && !choisie;
              return (
                <button key={t.nom} type="button" aria-pressed={choisie} aria-disabled={bloque} aria-label={`Table ${t.nom}, ${t.places} places${choisie ? `, choix ${r + 1}` : ""}`} style={{ ...filtre(choisie), minHeight: 44, minWidth: 62, ...inactif(bloque) }} onClick={() => basculer(t.nom)}>
                  <b>{t.nom}</b> <span style={{ color: MUTED, fontWeight: 400 }}>{t.places} p{choisie ? ` · ${r + 1}` : ""}</span>
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

const PAUSE_MS = 300;
type Trouves = { q: string; plats: PlatCarte[]; erreur: string | null };

/** Choisir les plats habituels : ceux de la fiche avec leur note, puis une recherche dans la carte actuelle */
export function ChoixPlats({ choisis, changer }: { choisis: readonly PlatHabituelLu[]; changer: (plats: PlatHabituelLu[]) => void }) {
  const [saisie, setSaisie] = useState("");
  const [trouves, setTrouves] = useState<Trouves | null>(null);
  const q = saisie.replace(/\s+/g, " ").trim(), assez = q.replace(/ /g, "").length >= 2;
  useEffect(() => {
    if (!assez) return;
    let annule = false;
    const t = window.setTimeout(async () => {
      const res = await fetchApi(`/api/reservations/carte?q=${encodeURIComponent(q)}`).catch(() => null);
      const j = res && res.ok ? ((await res.json().catch(() => null)) as { plats?: PlatCarte[] } | null) : null;
      const erreur = j && Array.isArray(j.plats) ? null : res && !res.ok ? await lireErreur(res) : "Connexion perdue : la carte n'a pas pu être lue.";
      if (!annule) setTrouves({ q, plats: j?.plats ?? [], erreur });
    }, PAUSE_MS);
    return () => { annule = true; window.clearTimeout(t); };
  }, [q, assez]);
  const plein = choisis.length >= PLATS_HABITUELS_MAX, montres = assez && trouves?.q === q ? trouves : null;
  return (
    <div style={{ display: "grid", gap: 14 }}>
      {choisis.length > 0 && (
        <ul aria-label="Plats habituels" style={{ listStyle: "none", margin: 0, padding: 0 }}>
          {choisis.map((p) => (
            <li key={p.id} style={LIGNE}>
              <span style={{ flex: "1 1 140px", minWidth: 0, fontSize: 14, overflowWrap: "anywhere" }}><b style={{ color: p.plusALaCarte ? FAIBLE : SOMBRE }}>{p.nom}</b>{p.plusALaCarte && <span style={{ color: MUTED, fontSize: 12.5 }}> (plus à la carte)</span>}</span>
              <button type="button" aria-label={`Retirer ${p.nom}`} style={{ ...DISCRET, color: MAUVAIS }} onClick={() => changer(choisis.filter((x) => x.id !== p.id))}>Retirer</button>
              <input value={p.note ?? ""} maxLength={NOTE_PLAT_MAX} autoComplete="off" aria-label={`Note pour ${p.nom}`} placeholder="Note facultative : un verre, sans oignon" style={{ ...CHAMP, flex: "1 1 100%", height: 40 }}
                onChange={(e) => changer(choisis.map((x) => (x.id === p.id ? { ...x, note: e.target.value } : x)))} />
            </li>
          ))}
        </ul>
      )}
      <label style={{ display: "grid", gap: 6 }}>
        <span style={INTERTITRE}>Ajouter depuis la carte actuelle</span>
        <input type="search" value={saisie} maxLength={60} onChange={(e) => setSaisie(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }} autoComplete="off" spellCheck={false} placeholder="Un plat, un antipasti, un vin…" style={{ ...CHAMP, height: 44, fontSize: 16, width: "100%" }} />
      </label>
      <div role="status" style={{ color: MUTED, fontSize: 13 }}>
        {plein ? `${PLATS_HABITUELS_MAX} plats au plus : retirez-en un pour en ajouter un autre.` : !assez ? "Tapez au moins deux lettres." : !montres ? "Recherche…" : montres.erreur ?? (montres.plats.length === 0 ? "Rien à la carte sous ce nom." : "Touchez un plat pour l'ajouter.")}
      </div>
      {montres && montres.plats.length > 0 && (
        <ul aria-label="Plats trouvés" style={{ listStyle: "none", margin: 0, padding: 0, display: "grid", gap: 6 }}>
          {montres.plats.map((p) => {
            const deja = choisis.some((x) => x.id === p.id), arret = deja || plein;
            return (
              <li key={p.id}>
                <button type="button" aria-disabled={arret} style={{ ...BTN, width: "100%", minHeight: 44, display: "flex", alignItems: "center", gap: 10, textAlign: "left", whiteSpace: "normal", ...inactif(arret) }}
                  onClick={() => { if (!arret) changer([...choisis, { ...p, plusALaCarte: false }]); }}>
                  <span style={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}>{p.nom} {p.type && <span style={{ color: MUTED, fontWeight: 400, fontSize: 12.5 }}>{p.type}</span>}</span>
                  <span style={{ color: MUTED, fontSize: 12.5, fontWeight: 600 }}>{deja ? "Déjà ajouté" : "Ajouter"}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
