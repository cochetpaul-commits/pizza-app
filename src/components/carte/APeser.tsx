"use client";

import { useState } from "react";
import { VoletDroit } from "@/components/produits/BaseProduits";
import { PeseeDirecte } from "@/components/fiche/PeseeCuisson";
import { EtatVide } from "@/components/ui/EtatVide";
import { ATTENTION, BORD, FAIBLE, MUTED, pastille } from "@/components/ui/charte";

/**
 * Liste « À peser » (23/12/2026) : les préparations dont le coût au kilo repose encore sur le poids cru,
 * les plus vendues d'abord (portions vendues sur 30 jours des plats qui les utilisent, sous-recettes suivies).
 * Aucun prix : la liste est faite pour la cuisine.
 */
export type LigneAPeser = { id: string; nom: string; poidsCru: number; poidsActuel: number | null; ventes: number; plats: number; famille: string | null };

const grammes = (g: number) => (g >= 1000 ? `${(g / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 2 })} kg` : `${Math.round(g).toLocaleString("fr-FR")} g`);

export function APeser({ lignes, onFermer, onPesee }: { lignes: LigneAPeser[]; onFermer: () => void; onPesee: () => void }) {
  const [ouverte, setOuverte] = useState<string | null>(null);
  const [faites, setFaites] = useState<Set<string>>(() => new Set());
  const restantes = lignes.filter((l) => !faites.has(l.id));
  return (
    <VoletDroit titre="À peser" sousTitre={`${restantes.length} préparation${restantes.length > 1 ? "s" : ""} sans poids pesé · les plus vendues d'abord`} onFermer={onFermer} largeur={560}>
      <div style={{ display: "grid", gap: 10 }}>
        <div style={{ fontSize: 12.5, color: MUTED }}>Pèse ce que tu as mis en œuvre et ce que tu obtiens après cuisson. Si la préparation n&apos;est pas cuite, pèse-la quand même une fois : le poids fini remplace la somme des ingrédients.</div>
        {restantes.length === 0 && <EtatVide icone="liste" titre="Tout est pesé" texte="Toutes les préparations ont un poids pesé." />}
        {restantes.map((l) => {
          const on = ouverte === l.id;
          return (
            <div key={l.id} style={{ background: "#fff", border: `1px solid ${BORD}`, borderRadius: 14, boxShadow: `inset 6px 0 0 ${l.ventes > 0 ? ATTENTION : BORD}`, overflow: "hidden" }}>
              <button type="button" onClick={() => setOuverte(on ? null : l.id)} style={{ display: "flex", width: "100%", gap: 10, alignItems: "center", padding: "10px 12px 10px 18px", background: "transparent", border: 0, textAlign: "left", cursor: "pointer", fontFamily: "inherit" }}>
                <span style={{ flex: 1, minWidth: 0 }}>
                  <span style={{ display: "block", fontSize: 14, fontWeight: 700, color: "#1a1a1a", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{l.nom}</span>
                  <span style={{ display: "block", fontSize: 12, color: MUTED, marginTop: 1 }}>
                    {l.ventes > 0 ? `${Math.round(l.ventes).toLocaleString("fr-FR")} vente${l.ventes > 1 ? "s" : ""} sur 30 jours · ${l.plats} plat${l.plats > 1 ? "s" : ""}` : "aucune vente reliée sur 30 jours"}
                    {l.poidsCru > 0 ? ` · ${grammes(l.poidsCru)} crus` : l.poidsActuel ? ` · ${grammes(l.poidsActuel)} saisis, sans ingrédient pesable` : ""}
                  </span>
                </span>
                <span style={{ ...pastille(ATTENTION), whiteSpace: "nowrap" }}>non pesé</span>
                <span style={{ color: FAIBLE, fontSize: 12 }}>{on ? "▲" : "▼"}</span>
              </button>
              {on && <div style={{ padding: "4px 14px 14px 18px", borderTop: `1px solid ${BORD}` }}>
                <div style={{ height: 8 }} />
                <PeseeDirecte ficheId={l.id} poidsCru={l.poidsCru} onFait={() => { setFaites((s) => new Set(s).add(l.id)); setOuverte(null); onPesee(); }} />
              </div>}
            </div>
          );
        })}
      </div>
    </VoletDroit>
  );
}
