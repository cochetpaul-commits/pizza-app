import React, { type CSSProperties, type ReactNode } from "react";
import { ACCENT, BORD_LIGNE, CADRE, MUTED, OSWALD } from "@/components/ui/charte";
import { nombre, pct } from "@/components/analyse/gabarit";

/** Les pièces communes aux statistiques du cahier et à celles du fichier clients */
export const dater = (j: string, o: Intl.DateTimeFormatOptions) => new Date(`${j}T12:00:00Z`).toLocaleDateString("fr-FR", { timeZone: "UTC", ...o });
export const long = (j: string) => dater(j, { day: "numeric", month: "long", year: "numeric" });
export const pourcent = (n: number | null) => (n == null ? "–" : pct(n, n > 0 && n < 10 ? 1 : 0));
export const pluriel = (n: number, mot: string) => `${nombre(n)} ${mot}${n > 1 ? "s" : ""}`;
export const AIDE: CSSProperties = { fontSize: 13, color: MUTED, lineHeight: 1.45 };

export function Cadre({ titre, sous, children }: { titre: string; sous?: ReactNode; children: ReactNode }) {
  return (
    <section style={{ ...CADRE, padding: 16, minWidth: 0 }}>
      <h2 style={{ fontFamily: OSWALD, fontSize: 16, fontWeight: 600, textTransform: "uppercase", letterSpacing: ".02em", margin: 0 }}>{titre}</h2>
      {sous && <div style={{ ...AIDE, marginTop: 4 }}>{sous}</div>}
      <div style={{ marginTop: 12 }}>{children}</div>
    </section>
  );
}

/** Une ligne avec sa barre : le chiffre est toujours écrit */
export function LigneBarre({ nom, valeur, detail, taux }: { nom: ReactNode; valeur: string; detail?: string; taux: number }) {
  return (
    <div style={{ display: "grid", gap: 4 }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, fontSize: 13.5 }}><span style={{ fontWeight: 600 }}>{nom}</span><span style={{ textAlign: "right" }}><b>{valeur}</b>{detail && <span style={{ color: MUTED }}> · {detail}</span>}</span></div>
      <div aria-hidden="true" style={{ height: 8, borderRadius: 4, background: BORD_LIGNE, overflow: "hidden" }}><div style={{ height: "100%", width: `${Math.min(100, taux)}%`, background: ACCENT, borderRadius: 4 }} /></div>
    </div>
  );
}
