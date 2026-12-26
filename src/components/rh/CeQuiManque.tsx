"use client";

import React from "react";
import { ATTENTION, BON, BORD_LIGNE, CADRE, INFO, MAUVAIS, MUTED, OSWALD, SOMBRE, pastille, surligne } from "@/components/ui/charte";
import type { Manque, NiveauManque } from "@/lib/rh/completude";

/** En tête de la fiche : ce qui manque, et ce que ce manque bloque dans les autres modules (26/12/2026) */
const COULEUR: Record<NiveauManque, string> = { bloquant: MAUVAIS, a_completer: ATTENTION, info: INFO };
const ETIQUETTE: Record<NiveauManque, string> = { bloquant: "À corriger", a_completer: "À compléter", info: "À savoir" };
const NOM_CADRE: Record<NonNullable<Manque["cadre"]>, string> = { contrat: "Contrat", travail: "Travail", dossier: "Dossier", compte: "Compte et accès" };

export function CeQuiManque({ manques }: { manques: Manque[] }) {
  const aFaire = manques.filter((m) => m.niveau !== "info");
  if (manques.length === 0) {
    return <div role="status" style={{ ...surligne(BON), borderRadius: 14, padding: "12px 16px", fontSize: 13.5, color: SOMBRE, marginBottom: 14 }}>Fiche complète : rien ne manque pour le planning, la paie, les congés et la tablette.</div>;
  }
  return (
    <section aria-label="Ce qui manque sur cette fiche" style={{ ...CADRE, marginBottom: 14 }}>
      <div style={{ padding: "14px 16px 12px" }}>
        <h2 style={{ fontFamily: OSWALD, fontWeight: 700, fontSize: 15, textTransform: "uppercase", letterSpacing: ".04em", color: SOMBRE, margin: 0 }}>
          {aFaire.length === 0 ? "Rien à compléter" : aFaire.length === 1 ? "Un point à compléter" : `${aFaire.length} points à compléter`}
        </h2>
      </div>
      {manques.map((m) => (
        <div key={m.cle} style={{ borderTop: `1px solid ${BORD_LIGNE}`, padding: "12px 16px", display: "flex", flexWrap: "wrap", gap: "6px 12px", alignItems: "baseline" }}>
          <span style={pastille(COULEUR[m.niveau])}>{ETIQUETTE[m.niveau]}</span>
          <div style={{ flex: "1 1 260px", minWidth: 0 }}>
            <div style={{ fontSize: 14, fontWeight: 600, color: SOMBRE }}>{m.titre}</div>
            <div style={{ fontSize: 12.5, color: MUTED, lineHeight: 1.45, marginTop: 2 }}>{m.bloque}{m.cadre ? ` Se corrige dans le cadre « ${NOM_CADRE[m.cadre]} ».` : ""}</div>
          </div>
        </div>
      ))}
    </section>
  );
}
