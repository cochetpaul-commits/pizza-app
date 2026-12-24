"use client";

import React, { useState, type CSSProperties } from "react";
import { BORD_LIGNE, BTN, CHAMP, FAIBLE, MAUVAIS, MUTED, OCRE_FONCE, SOMBRE, filtre } from "@/components/ui/charte";
import { AIDE, Bloc, Rangee } from "@/components/reservations/CadreReglage";
import { LIBELLE_ZONE, ZONES, type ReglagesResa, type ServiceResa, type ZoneResa } from "@/lib/reservations";
import { BORNES_HEURES, phraseRegle, plagesHorsService, regleVide, validerHeuresTables, type PlageArrivee, type RegleHeures } from "@/lib/reservationsHeures";
import { toutesTables, type PlanSalle } from "@/lib/reservationsPlan";

/**
 * Le cadre « Heures d'ouverture des tables » des réglages du cahier (24/12/2026, demande de Paul). Une règle se lit en une
 * phrase et s'ouvre pour se modifier ; celle qu'il reste à remplir reste ouverte. Les heures sont vides au départ : c'est
 * au restaurateur de les dire.
 */
const SERVICES: { cle: ServiceResa; nom: string }[] = [{ cle: "midi", nom: "Le midi" }, { cle: "soir", nom: "Le soir" }];
const JOURS = [{ indice: 1, nom: "Lun" }, { indice: 2, nom: "Mar" }, { indice: 3, nom: "Mer" }, { indice: 4, nom: "Jeu" }, { indice: 5, nom: "Ven" }, { indice: 6, nom: "Sam" }, { indice: 0, nom: "Dim" }];
const TITRE: CSSProperties = { fontSize: 13, fontWeight: 600, color: SOMBRE };
const CHOIX = (actif: boolean): CSSProperties => ({ ...filtre(actif), minHeight: 40, minWidth: 44 });
const DISCRET: CSSProperties = { ...BTN, border: "none", background: "transparent", color: MAUVAIS, padding: "6px 4px", minHeight: 40 };

export function HeuresTables({ regles, poser, plan, horaires }: { regles: RegleHeures[]; poser: (r: RegleHeures[]) => void; plan: PlanSalle; horaires: ReglagesResa["horaires"] }) {
  const [ouverte, setOuverte] = useState<number | null>(null);
  const tables = toutesTables(plan), noms = new Map(tables.map((t) => [t.id, t.nom]));
  const changer = (i: number, maj: Partial<RegleHeures>) => poser(regles.map((r, k) => (k === i ? { ...r, ...maj } : r)));
  const changerPlage = (i: number, k: number, maj: Partial<PlageArrivee>) => changer(i, { plages: regles[i].plages.map((p, n) => (n === k ? { ...p, ...maj } : p)) });
  const zonesDuPlan = ZONES.filter((z) => plan.salles.some((s) => s.zone === z));
  return (
    <Bloc>
      {regles.length === 0 && <div style={{ fontSize: 13, color: MUTED, lineHeight: 1.45 }}>Aucune règle : toutes les tables sont ouvertes à toute heure.</div>}
      {regles.map((r, i) => {
        const lue = validerHeuresTables([r]), complete = !("erreur" in lue), depliee = !complete || ouverte === i;
        const disparues = r.tables.filter((id) => !noms.has(id)).length, vide = !r.zone && r.tables.length > 0 && disparues === r.tables.length;
        // Remplie mais refusée : dire pourquoi. Une règle encore vide n'affiche aucun reproche
        const remplie = (!!r.zone || r.tables.length > 0) && r.plages.every((p) => p.debut && p.fin);
        const raison = "erreur" in lue && remplie ? lue.erreur.replace(/^Règle 1 : (.)/, (_, l: string) => l.toUpperCase()) : null;
        const hors = raison ? null : plagesHorsService(r, horaires);
        const basculerTable = (id: string) => changer(i, { tables: r.tables.includes(id) ? r.tables.filter((x) => x !== id) : [...r.tables, id] });
        const basculerJour = (j: number) => changer(i, { jours: r.jours.includes(j) ? r.jours.filter((x) => x !== j) : [...r.jours, j].sort((a, b) => a - b) });
        return (
          <div key={i} role="group" aria-label={`Règle ${i + 1}`} style={{ border: `1px solid ${BORD_LIGNE}`, borderRadius: 10, padding: "8px 12px", display: "grid", gap: 12, minWidth: 0 }}>
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
              <span style={{ flex: "1 1 200px", minWidth: 0, fontSize: 14, fontWeight: 600, lineHeight: 1.4, color: complete ? SOMBRE : MUTED }}>{!complete ? `Règle ${i + 1} à compléter` : vide ? "Cette règle n'a plus de table : elle ne ferme rien." : phraseRegle(lue.regles[0], noms)}</span>
              {complete && <button type="button" style={{ ...BTN, minHeight: 40 }} aria-expanded={depliee} onClick={() => setOuverte(depliee ? null : i)}>{depliee ? "Replier" : "Modifier"}</button>}
              <button type="button" style={DISCRET} aria-label={`Retirer la règle ${i + 1}`} onClick={() => { poser(regles.filter((_, k) => k !== i)); setOuverte(null); }}>Retirer</button>
            </div>
            {raison && <div style={{ ...AIDE, color: OCRE_FONCE, fontWeight: 600 }}>{raison}</div>}
            {hors && <div style={{ ...AIDE, color: OCRE_FONCE, fontWeight: 600 }}>{hors}</div>}
            {disparues > 0 && !vide && <div style={{ ...AIDE, display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}><span style={{ flex: "1 1 200px", minWidth: 0 }}>{disparues > 1 ? `${disparues} tables de cette règle ne sont` : "Une table de cette règle n'est"} plus dans les plans : elle{disparues > 1 ? "s ne comptent" : " ne compte"} plus.</span><button type="button" style={{ ...BTN, minHeight: 40 }} onClick={() => changer(i, { tables: r.tables.filter((id) => noms.has(id)) })}>{disparues > 1 ? "Les enlever" : "L'enlever"} de la règle</button></div>}
            {depliee && (
              <>
                <div style={{ display: "grid", gap: 6 }}>
                  <span style={TITRE}>Quoi</span>
                  <Rangee gap={6} debut>
                    <button type="button" aria-pressed={!r.zone} style={CHOIX(!r.zone)} onClick={() => { setOuverte(i); changer(i, { zone: null }); }}>Des tables</button>
                    {zonesDuPlan.map((z: ZoneResa) => <button key={z} type="button" aria-pressed={r.zone === z} style={CHOIX(r.zone === z)} onClick={() => { setOuverte(i); changer(i, { zone: z, tables: [] }); }}>Toute la zone {LIBELLE_ZONE[z]}</button>)}
                  </Rangee>
                  {!r.zone && plan.salles.filter((s) => s.tables.length > 0).map((s) => (
                    <div key={s.id} role="group" aria-label={`Tables de ${s.nom}`} style={{ display: "grid", gap: 6 }}>
                      <span style={{ fontSize: 12.5, color: MUTED }}>{s.nom}</span>
                      <Rangee gap={6} debut>
                        {[...s.tables].sort((a, b) => a.nom.localeCompare(b.nom, "fr", { numeric: true })).map((t) => <button key={t.id} type="button" aria-label={`Table ${t.nom}`} aria-pressed={r.tables.includes(t.id)} style={CHOIX(r.tables.includes(t.id))} onClick={() => { setOuverte(i); basculerTable(t.id); }}>{t.nom}</button>)}
                      </Rangee>
                    </div>
                  ))}
                </div>
                <div style={{ display: "grid", gap: 6 }}>
                  <span style={TITRE}>Service</span>
                  <Rangee gap={6} debut>{SERVICES.map((s) => <button key={s.cle} type="button" aria-pressed={r.service === s.cle} style={CHOIX(r.service === s.cle)} onClick={() => { setOuverte(i); changer(i, { service: s.cle }); }}>{s.nom}</button>)}</Rangee>
                </div>
                <div style={{ display: "grid", gap: 6 }}>
                  <span style={TITRE}>Arrivées acceptées</span>
                  {r.plages.map((p, k) => (
                    <Rangee key={k} debut>
                      <span style={{ fontSize: 13, color: MUTED }}>de</span>
                      <input type="time" value={p.debut} onChange={(e) => { setOuverte(i); changerPlage(i, k, { debut: e.target.value }); }} style={{ ...CHAMP, width: 110, height: 40 }} aria-label={`Première arrivée, plage ${k + 1}`} />
                      <span style={{ fontSize: 13, color: MUTED }}>à</span>
                      <input type="time" value={p.fin} onChange={(e) => { setOuverte(i); changerPlage(i, k, { fin: e.target.value }); }} style={{ ...CHAMP, width: 110, height: 40 }} aria-label={`Dernière arrivée, plage ${k + 1}`} />
                      {r.plages.length > 1 && <button type="button" style={DISCRET} aria-label={`Retirer la plage ${k + 1}`} onClick={() => { setOuverte(i); changer(i, { plages: r.plages.filter((_, n) => n !== k) }); }}>Retirer</button>}
                    </Rangee>
                  ))}
                  {r.plages.length < BORNES_HEURES.plages && <div><button type="button" style={{ ...BTN, minHeight: 40 }} onClick={() => { setOuverte(i); changer(i, { plages: [...r.plages, { debut: "", fin: "" }] }); }}>Ajouter une plage</button></div>}
                </div>
                <div style={{ display: "grid", gap: 6 }}>
                  <span style={TITRE}>Jours</span>
                  <Rangee gap={6} debut>{JOURS.map((j) => <button key={j.indice} type="button" aria-pressed={r.jours.includes(j.indice)} style={CHOIX(r.jours.includes(j.indice))} onClick={() => { setOuverte(i); basculerJour(j.indice); }}>{j.nom}</button>)}</Rangee>
                </div>
              </>
            )}
          </div>
        );
      })}
      <Rangee debut>
        <button type="button" style={{ ...BTN, minHeight: 40, color: regles.length >= BORNES_HEURES.regles ? FAIBLE : SOMBRE }} disabled={regles.length >= BORNES_HEURES.regles} onClick={() => { setOuverte(regles.length); poser([...regles, regleVide()]); }}>Ajouter une règle</button>
      </Rangee>
    </Bloc>
  );
}
