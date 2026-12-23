import type { ReactNode } from "react";
import { MENTION_A_VERIFIER } from "@/lib/fiche/allergenesFiche";

const MAUVAIS = "#b4443a", ATTENTION = "#b7791f", MUTED = "#6f6a61";
const pastille = (a: string, couleur: string) => <span key={a} style={{ fontSize: 11, fontWeight: 700, padding: "3px 8px", borderRadius: 8, background: `${couleur}1f`, color: couleur }}>{a}</span>;

/** Texte court pour une liste : jamais « aucun » tant que la fiche n'est pas complète */
export function texteAllergenes(a: { allergenes: string[]; allergenes_complets: boolean }): string {
  if (a.allergenes_complets) return a.allergenes.length ? a.allergenes.join(", ") : "aucun";
  return a.allergenes.length ? `${a.allergenes.join(", ")} · à vérifier avec la cuisine` : "à vérifier avec la cuisine";
}
export function compteAllergenes(a: { allergenes: string[]; allergenes_complets: boolean }): string {
  const n = a.allergenes.length, t = n ? `${n} allergène${n > 1 ? "s" : ""}` : "";
  if (a.allergenes_complets) return t || "aucun allergène";
  return t ? `${t}, à vérifier` : "allergènes à vérifier";
}

/**
 * Bloc allergènes d'une fiche (24/12/2026). Tant que tous les produits de la fiche n'ont pas leurs allergènes
 * renseignés, on affiche « Allergènes à vérifier avec la cuisine », jamais « aucun ».
 * `manquants` : la liste des produits à compléter, pour ceux qui gèrent les fiches.
 */
export function BlocAllergenes({ allergenes, aVerifier = [], complets, manquants }: { allergenes: string[]; aVerifier?: string[]; complets: boolean; manquants?: string[] }): ReactNode {
  return (
    <div style={{ display: "grid", gap: 8 }}>
      {allergenes.length > 0 && <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>{allergenes.map((a) => pastille(a, MAUVAIS))}</div>}
      {complets
        ? allergenes.length === 0 && <div style={{ fontSize: 13, color: MUTED }}>Aucun allergène : vérifié sur tous les produits de la fiche.</div>
        : (
          <div role="note" style={{ boxShadow: `inset 6px 0 0 ${ATTENTION}`, border: "1px solid #ddd6c8", borderRadius: 10, padding: "8px 10px 8px 16px", display: "grid", gap: 6 }}>
            <div style={{ fontSize: 13.5, fontWeight: 700, color: ATTENTION }}>{MENTION_A_VERIFIER}</div>
            <div style={{ fontSize: 12.5, color: MUTED }}>{allergenes.length > 0 ? "Cette liste n'est peut-être pas complète." : "Aucun allergène n'est encore renseigné : ne pas répondre « aucun » au client."}</div>
            {aVerifier.length > 0 && <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}><span style={{ fontSize: 12, color: MUTED }}>Probables d&apos;après les ingrédients :</span>{aVerifier.map((a) => pastille(a, ATTENTION))}</div>}
            {manquants && manquants.length > 0 && <div style={{ fontSize: 12, color: MUTED }}>Produits à compléter ({manquants.length}) : {manquants.slice(0, 12).join(", ")}{manquants.length > 12 ? "…" : ""}</div>}
          </div>
        )}
    </div>
  );
}
