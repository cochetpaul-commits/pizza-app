"use client";

import { useCallback, useState } from "react";
import { filtre } from "@/components/ui/charte";
import { trierAPlat, type TriCommande } from "@/lib/commandeTri";

export { trierAPlat, type TriCommande };

/**
 * Tri du bon de commande (17/12/2026) : par rayon (rangement de base), les plus commandés d'abord, ou alphabétique.
 * Ce n'est qu'une façon de regarder la liste : rien n'est enregistré dans la base, le choix est retenu sur l'appareil.
 */

const CLE = "commandes.tri";
const CHOIX: { cle: TriCommande; libelle: string }[] = [
  { cle: "rayon", libelle: "Par rayon" },
  { cle: "frequence", libelle: "Les plus commandés" },
  { cle: "alpha", libelle: "A → Z" },
];

export function useTriCommande(): [TriCommande, (t: TriCommande) => void] {
  const [tri, setTri] = useState<TriCommande>(() => {
    try {
      const v = typeof window !== "undefined" ? window.localStorage.getItem(CLE) : null;
      return v === "frequence" || v === "alpha" ? v : "rayon";
    } catch { return "rayon"; }
  });
  const changer = useCallback((t: TriCommande) => {
    setTri(t);
    try { window.localStorage.setItem(CLE, t); } catch { /* navigation privée */ }
  }, []);
  return [tri, changer];
}

export function SelecteurTri({ tri, onChange }: { tri: TriCommande; onChange: (t: TriCommande) => void }) {
  return (
    <div role="group" aria-label="Trier les produits" style={{ display: "flex", gap: 6, marginBottom: 12, overflowX: "auto", WebkitOverflowScrolling: "touch", minWidth: 0 }}>
      {CHOIX.map((c) => (
        <button key={c.cle} type="button" onClick={() => onChange(c.cle)} aria-pressed={tri === c.cle}
          style={{ ...filtre(tri === c.cle), minHeight: 40, padding: "6px 14px", fontSize: 14, whiteSpace: "nowrap", flexShrink: 0, cursor: "pointer", fontFamily: "inherit" }}>
          {c.libelle}
        </button>
      ))}
    </div>
  );
}
