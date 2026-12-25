"use client";

import { MUTED, SOMBRE } from "@/components/ui/charte";
import { texteInformation, type InformationPublique } from "@/lib/reservationsDonnees";

/**
 * Ce que le restaurant dit au client sur ses données (pages publiques de réservation et de suivi) : replié sous une
 * ligne, déplié sur place, sans quitter la page (elle vit dans un cadre du site). Rien tant que l'information manque.
 */
export function InformationDonnees({ etabNom, information }: { etabNom: string; information: InformationPublique | null }) {
  if (!information) return null;
  return (
    <details style={{ fontSize: 12.5, color: MUTED, lineHeight: 1.5 }}>
      <summary style={{ cursor: "pointer", textDecoration: "underline", minHeight: 32, display: "flex", alignItems: "center" }}>Vos données : qui les garde, combien de temps, vos droits</summary>
      <div style={{ display: "grid", gap: 10, marginTop: 8 }}>
        {texteInformation(etabNom, information).map((p) => (
          <p key={p.titre} style={{ margin: 0 }}><strong style={{ color: SOMBRE, fontWeight: 600 }}>{p.titre}.</strong> {p.texte}</p>
        ))}
      </div>
    </details>
  );
}
