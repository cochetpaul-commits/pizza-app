"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { fetchApi } from "@/lib/fetchApi";
import { useBureau } from "@/hooks/useBureau";
import { ATTENTION, BORD, BTN, CADRE, INTERTITRE, MAUVAIS, MUTED, TD, TH, h1 } from "@/components/ui/charte";
import { REGLE_PIZZE, conseilsDuPlat, vinsAuVerre, type Conseil, type VinAccords } from "@/lib/cave/accords";
import type { VinCave } from "@/app/api/cave/route";

/**
 * Fiche salle (21/12/2026) : les vins au verre en tête, puis l'accord de chaque plat de la carte, au verre et à la
 * bouteille, avec la raison. Une page A4 à imprimer pour le service. Aucun prix d'achat.
 */
type Plat = { id: string; nom: string; categorie: string };
const CATEGORIES: [string, string][] = [["ANTIPASTI", "Antipasti"], ["CUCINA", "Primi et secondi"], ["PIZZE", "Pizze"], ["DOLCI", "Dolci"]];
const COULEURS: Record<string, string> = { blanc: "Blanc", rouge: "Rouge", rose: "Rosé", bulles: "Bulles", doux: "Doux", champagne: "Champagne" };
const joli = (s: string) => (s === s.toUpperCase() ? s.charAt(0) + s.slice(1).toLowerCase() : s);

function Vin({ c }: { c: Conseil | undefined }) {
  if (!c) return <span style={{ color: MUTED }}>–</span>;
  return (
    <>
      <span style={{ fontWeight: 600 }}>{c.vin.nom}</span>
      {c.remplace && <span style={{ display: "block", fontSize: 11, color: ATTENTION }}>remplace {c.remplace}, en rupture</span>}
      {c.rupture && <span style={{ display: "block", fontSize: 11, color: MAUVAIS }}>en rupture</span>}
    </>
  );
}

export function FicheSalle() {
  const bureau = useBureau();
  const [donnees, setDonnees] = useState<{ vins: VinCave[]; plats: Plat[] } | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  useEffect(() => {
    (async () => {
      try {
        const r = await fetchApi("/api/cave");
        const j = await r.json().catch(() => null);
        if (!r.ok) { setErreur(j?.error ?? "La cave n'a pas pu être lue."); return; }
        setDonnees({ vins: (j?.vins ?? []) as VinCave[], plats: (j?.plats ?? []) as Plat[] });
      } catch { setErreur("La cave n'a pas pu être lue."); }
    })();
  }, []);

  const vins = useMemo(() => (donnees?.vins ?? []) as unknown as VinAccords[], [donnees]);
  const verres = useMemo(() => vinsAuVerre(vins), [vins]);
  // Un plat par ligne : les touches de la caisse qui ont un accord, sous le nom de l'accord
  const lignes = useMemo(() => {
    const out = new Map<string, { categorie: string; nom: string; raison: string | null; verre?: Conseil; bouteille?: Conseil }>();
    for (const p of donnees?.plats ?? []) {
      const conseils = conseilsDuPlat(vins, { id: p.id, nom: p.nom });
      if (!conseils.length) continue;
      const nom = vins.flatMap((v) => v.accords).find((a) => a.ordre < 10 && a.plat_popina_id === p.id)?.plat_nom ?? joli(p.nom);
      if (out.has(nom)) continue;
      out.set(nom, { categorie: p.categorie, nom, raison: conseils[0].raison, verre: conseils.find((c) => c.type === "verre"), bouteille: conseils.find((c) => c.type === "bouteille") });
    }
    return [...out.values()];
  }, [donnees, vins]);

  const th = { ...TH, textAlign: "left" as const };
  const td = { ...TD, verticalAlign: "top" as const, fontSize: 12.5, lineHeight: 1.35 };
  return (
    <div style={{ maxWidth: 900, margin: "0 auto", padding: bureau ? "18px 28px 60px" : "12px 14px 60px", display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 14 }}>
      <style>{`@media print { @page { size: A4; margin: 10mm; } nav, aside, header, [data-print-hide] { display: none !important; } body { background: #fff !important; } .fiche-salle-bloc { break-inside: avoid; } }`}</style>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-end", justifyContent: "space-between", gap: 10 }}>
        <div>
          <h1 style={h1(bureau)}>Fiche salle</h1>
          <div style={{ color: MUTED, fontSize: 13 }}>Accords mets et vins de la carte Inverno 27 : le verre, puis la bouteille pour monter en gamme.</div>
        </div>
        <div data-print-hide style={{ display: "flex", gap: 6 }}>
          <Link href="/cave" style={{ ...BTN, textDecoration: "none" }}>← La cave</Link>
          <button type="button" onClick={() => window.print()} style={{ ...BTN, background: "#D4775A", borderColor: "#D4775A", color: "#fff", fontWeight: 700 }}>Imprimer</button>
        </div>
      </div>
      {erreur && <p style={{ color: MAUVAIS }}>{erreur}</p>}
      {!donnees && !erreur && <p style={{ color: MUTED, textAlign: "center", padding: 40 }}>Chargement…</p>}

      {donnees && (
        <>
          <div className="fiche-salle-bloc" style={{ ...CADRE, overflowX: "auto" }}>
            <div style={{ ...INTERTITRE, padding: "12px 14px 6px" }}>Vins au verre (12,5 cl et pichet 50 cl)</div>
            <table style={{ borderCollapse: "collapse", width: "100%", minWidth: 480 }}>
              <thead><tr><th style={th}>Vin</th><th style={th}>Couleur</th><th style={{ ...th, textAlign: "right" }}>Verre</th><th style={{ ...th, textAlign: "right" }}>Pichet</th><th style={th}>Statut</th></tr></thead>
              <tbody>
                {verres.map(({ vin, statut }) => (
                  <tr key={vin.id}>
                    <td style={{ ...td, fontWeight: 600 }}>{vin.nom}</td>
                    <td style={td}>{COULEURS[vin.couleur] ?? vin.couleur}</td>
                    <td style={{ ...td, textAlign: "right", whiteSpace: "nowrap" }}>{vin.prix?.v != null ? `${vin.prix.v} €` : "–"}</td>
                    <td style={{ ...td, textAlign: "right", whiteSpace: "nowrap" }}>{vin.prix?.d != null ? `${vin.prix.d} €` : "–"}</td>
                    <td style={{ ...td, color: vin.en_rupture ? MAUVAIS : statut ? ATTENTION : MUTED }}>{statut || "Au verre"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {CATEGORIES.map(([cat, titre]) => {
            const liste = lignes.filter((l) => l.categorie === cat);
            if (!liste.length) return null;
            return (
              <div key={cat} className="fiche-salle-bloc" style={{ ...CADRE, overflowX: "auto" }}>
                <div style={{ ...INTERTITRE, padding: "12px 14px 6px" }}>{titre}</div>
                {cat === "PIZZE" && <div style={{ padding: "0 14px 8px", fontSize: 12.5, fontWeight: 600 }}>{REGLE_PIZZE}</div>}
                <table style={{ borderCollapse: "collapse", width: "100%", minWidth: 560, tableLayout: "fixed" }}>
                  <colgroup><col style={{ width: "22%" }} /><col style={{ width: "24%" }} /><col style={{ width: "24%" }} /><col /></colgroup>
                  <thead><tr><th style={th}>Plat</th><th style={th}>Au verre</th><th style={th}>À la bouteille</th><th style={th}>Pourquoi</th></tr></thead>
                  <tbody>
                    {liste.map((l) => (
                      <tr key={l.nom} style={{ borderTop: `1px solid ${BORD}` }}>
                        <td style={{ ...td, fontWeight: 700 }}>{l.nom}</td>
                        <td style={td}><Vin c={l.verre} /></td>
                        <td style={td}><Vin c={l.bouteille} /></td>
                        <td style={{ ...td, color: MUTED }}>{l.raison ?? ""}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          })}
          {lignes.length === 0 && <div style={{ ...CADRE, padding: 28, textAlign: "center", color: MUTED }}>Aucun accord enregistré pour la carte.</div>}
          <div style={{ fontSize: 12, color: MUTED }}>Pas d&apos;accord pour les accompagnements, la caffetteria et les thés. Usage interne.</div>
        </>
      )}
    </div>
  );
}
