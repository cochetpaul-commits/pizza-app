"use client";

import React, { useState, type CSSProperties } from "react";
import { BORD, BORD_LIGNE, BTN, CHAMP, INTERTITRE, MUTED, SOMBRE } from "@/components/ui/charte";
import { LIBELLE_ZONE, ZONES, type ZoneResa } from "@/lib/reservations";
import { cleGroupe, cleTable, ordreParZone, rangerZone, type Reperes, type SallePlan } from "@/lib/reservationsPlan";

/**
 * L'ordre d'attribution en listes à monter et descendre (24/12/2026, demande de Paul) : une liste de tables et de groupes
 * par zone, et la petite liste de l'ordre des zones. Servent dans les réglages du cahier (« Plans de salle ») et dans
 * l'atelier (« Ordre d'attribution »). Des boutons de 40 px, pour le doigt comme pour la souris ; le rang se tape aussi,
 * pour remonter une table du bas de la liste en une fois. Rien ne s'enregistre ici : l'écran qui les montre s'en charge.
 */
export type ElementOrdre = { cle: string; nom: string; detail?: string };
const CARRE: CSSProperties = { ...BTN, width: 40, height: 40, padding: 0, display: "grid", placeItems: "center", fontSize: 16, flex: "none" };

/** Le rang, tapé puis retenu en quittant le champ */
function Rang({ nom, rang, total, placer }: { nom: string; rang: number; total: number; placer: (n: number) => void }) {
  const [saisie, setSaisie] = useState<string | null>(null);
  const valider = () => {
    const n = Number(saisie ?? "");
    setSaisie(null);
    if (saisie?.trim() && Number.isInteger(n) && n > 0) placer(Math.min(total, n));
  };
  return <input inputMode="numeric" autoComplete="off" maxLength={3} aria-label={`Rang : ${nom}`} value={saisie ?? String(rang)} onChange={(e) => setSaisie(e.target.value)} onFocus={(e) => e.target.select()} onBlur={valider}
    onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); }} style={{ ...CHAMP, width: 46, height: 40, padding: "7px 4px", textAlign: "center", flex: "none" }} />;
}

export function ListeOrdre({ nom, elements, changer, vide }: { /** Ce que la liste range, pour les lecteurs d'écran */ nom: string; elements: ElementOrdre[]; changer: (cles: string[]) => void; vide?: string }) {
  const deplacer = (de: number, vers: number) => {
    if (vers < 0 || vers >= elements.length || vers === de) return;
    const l = elements.map((e) => e.cle), [cle] = l.splice(de, 1);
    l.splice(vers, 0, cle);
    changer(l);
  };
  return (
    <div style={{ border: `1px solid ${BORD}`, borderRadius: 10, overflow: "hidden", background: "#fff" }}>
      {elements.length === 0 && <div style={{ padding: 12, fontSize: 13, color: MUTED }}>{vide ?? "Rien à ranger."}</div>}
      <ol aria-label={nom} style={{ listStyle: "none", margin: 0, padding: 0 }}>
        {elements.map((e, i) => (
          <li key={e.cle} style={{ display: "flex", alignItems: "center", gap: 6, padding: "5px 8px", borderTop: i > 0 ? `1px solid ${BORD_LIGNE}` : undefined }}>
            <Rang nom={e.nom} rang={i + 1} total={elements.length} placer={(n) => deplacer(i, n - 1)} />
            <span style={{ flex: 1, minWidth: 0, display: "grid", gap: 1, padding: "0 4px" }}>
              <span style={{ fontSize: 14, fontWeight: 700, color: SOMBRE, overflowWrap: "anywhere" }}>{e.nom}</span>
              {e.detail && <span style={{ fontSize: 12, color: MUTED, overflowWrap: "anywhere" }}>{e.detail}</span>}
            </span>
            <button type="button" aria-label={`Monter : ${e.nom}`} title="Monter" style={{ ...CARRE, opacity: i === 0 ? 0.35 : 1 }} disabled={i === 0} onClick={() => deplacer(i, i - 1)}>↑</button>
            <button type="button" aria-label={`Descendre : ${e.nom}`} title="Descendre" style={{ ...CARRE, opacity: i === elements.length - 1 ? 0.35 : 1 }} disabled={i === elements.length - 1} onClick={() => deplacer(i, i + 1)}>↓</button>
          </li>
        ))}
      </ol>
    </div>
  );
}

/** Les trois listes, une par zone : côte à côte quand la place le permet, l'une sous l'autre sur téléphone */
export function OrdreTables({ salles, reperes, changer }: { salles: SallePlan[]; reperes: Reperes; /** Le nouvel ordre, toutes zones comprises */ changer: (ordre: string[]) => void }) {
  const listes = ordreParZone(salles, reperes);
  const element = (cle: string): ElementOrdre => {
    const g = reperes.groupes.find((x) => cleGroupe(x.id) === cle);
    const s = g ? salles.find((x) => x.id === g.salle) : salles.find((x) => x.tables.some((t) => cleTable(t.id) === cle));
    const t = g ? null : s?.tables.find((x) => cleTable(x.id) === cle);
    // Deux salles dans la même zone : le nom de la salle évite de les confondre
    const salle = salles.filter((x) => x.zone === s?.zone).length > 1 ? `${s?.nom || "Sans nom"} · ` : "";
    const arret = t?.bloquee ? " · bloquée" : (g ? !g.enLigne : t && !t.enLigne) ? " · téléphone seulement" : "";
    if (g) return { cle, nom: `Groupe ${g.nom || "sans nom"}`, detail: `${salle}${g.tables.map((id) => s?.tables.find((x) => x.id === id)?.nom || "?").join(" + ")} · ${g.min === g.max ? g.max : `${g.min} à ${g.max}`} couverts${arret}` };
    return { cle, nom: `Table ${t?.nom || "?"}`, detail: `${salle}${t?.max ?? 0} p${arret}` };
  };
  const range = (z: ZoneResa) => listes[z].some((k) => reperes.ordre.includes(k));
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 280px), 1fr))", gap: 14, alignItems: "start", minWidth: 0 }}>
      {ZONES.map((z) => (
        <section key={z} aria-label={LIBELLE_ZONE[z]} style={{ display: "grid", gap: 8, minWidth: 0 }}>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 6, minHeight: 32 }}>
            <h4 style={{ ...INTERTITRE, margin: 0 }}>{LIBELLE_ZONE[z]}</h4>
            {range(z) && <button type="button" style={{ ...BTN, padding: "5px 10px", fontSize: 12.5 }} onClick={() => changer(rangerZone(salles, reperes, z, null))}>Remettre l&apos;ordre du plan</button>}
          </div>
          <ListeOrdre nom={`Ordre des tables, ${LIBELLE_ZONE[z]}`} elements={listes[z].map(element)} vide="Aucune table dans cette zone." changer={(l) => changer(rangerZone(salles, reperes, z, l))} />
        </section>
      ))}
    </div>
  );
}
