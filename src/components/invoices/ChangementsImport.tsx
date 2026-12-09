"use client";

import { useState } from "react";
import Link from "next/link";
import { fetchApi } from "@/lib/fetchApi";
import { BON, ATTENTION, INFO, MAUVAIS, MUTED, BORD, BTN, INTERTITRE, TD, pastille } from "@/components/ui/charte";

/**
 * Ce que l'import d'une facture a changé, produit par produit (04/11/2026, demande de Paul) :
 * nouveaux produits, prix modifiés (ancien → nouveau), premiers prix, baisses à valider, fiches remises en service.
 * Un clic sur un produit ouvre sa fiche dans la Base produits.
 */
export type Changement = { type: "nouveau" | "prix" | "premier_prix" | "a_valider" | "reactive"; nom: string; ingredient_id?: string | null; ancien?: number | null; nouveau?: number | null; unite?: string | null; a_valider_id?: string | null };

const GROUPES: { type: Changement["type"]; titre: string; couleur: string; aide: string }[] = [
  { type: "nouveau", titre: "Nouveaux produits", couleur: INFO, aide: "Fiches créées par l'import, « à vérifier » dans la Base produits : catégorie, zone, conditionnement." },
  { type: "prix", titre: "Prix modifiés", couleur: ATTENTION, aide: "Le nouveau prix remplace l'ancien chez ce fournisseur ; l'ancien reste dans l'historique." },
  { type: "a_valider", titre: "Baisses à valider", couleur: MAUVAIS, aide: "Baisse de plus de 20 % : pas appliquée tant qu'elle n'est pas acceptée (une promo ou une erreur de lecture ne remplace pas le prix habituel). Refuser garde l'ancien prix. Les demandes laissées en attente se retrouvent dans Achats › prix à valider." },
  { type: "premier_prix", titre: "Premier prix chez ce fournisseur", couleur: BON, aide: "Le produit n'avait pas encore de prix actif chez ce fournisseur." },
  { type: "reactive", titre: "Remis en service", couleur: BON, aide: "Fiches désactivées que la facture a réactivées." },
];

const prix = (n: number | null | undefined, u?: string | null) =>
  n == null ? "—" : `${n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: n < 1 ? 4 : 2 })} €${u ? ` / ${u}` : ""}`;

export function ChangementsImport({ changements, dejaImportee }: { changements: Changement[]; dejaImportee?: boolean }) {
  // Décisions prises ici sur les baisses à valider (identifiant de la demande → état)
  const [decisions, setDecisions] = useState<Record<string, "envoi" | "acceptee" | "refusee" | string>>({});
  const decider = async (id: string, action: "accepter" | "refuser") => {
    setDecisions((d) => ({ ...d, [id]: "envoi" }));
    try {
      const r = await fetchApi("/api/factures/prix-a-valider", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, action }) });
      const j = await r.json().catch(() => null);
      setDecisions((d) => ({ ...d, [id]: r.ok ? (action === "accepter" ? "acceptee" : "refusee") : `Erreur : ${j?.error ?? r.status}` }));
    } catch { setDecisions((d) => ({ ...d, [id]: "Erreur : envoi impossible" })); }
  };
  if (!changements.length) {
    return (
      <div style={{ fontSize: 13, color: MUTED, marginTop: 12 }}>
        {dejaImportee ? "Facture déjà connue : aucun produit ni prix n'a changé." : "Aucun produit ni prix n'a changé : les prix de la facture étaient déjà à jour."}
      </div>
    );
  }
  return (
    <div style={{ display: "grid", gap: 14, marginTop: 16, textAlign: "left" }}>
      {GROUPES.map((g) => {
        const liste = changements.filter((c) => c.type === g.type).sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
        if (!liste.length) return null;
        return (
          <div key={g.type}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
              <span style={INTERTITRE}>{g.titre}</span>
              <span style={pastille(g.couleur)}>{liste.length}</span>
            </div>
            <div style={{ border: `1px solid ${BORD}`, borderRadius: 12, overflow: "hidden" }}>
              <table style={{ borderCollapse: "collapse", width: "100%", fontSize: 13 }}>
                <tbody>
                  {liste.map((c, i) => {
                    const ecart = c.ancien && c.nouveau ? (c.nouveau / c.ancien - 1) * 100 : null;
                    return (
                      <tr key={`${c.nom}-${i}`}>
                        <td style={{ ...TD, boxShadow: `inset 6px 0 0 ${g.couleur}`, fontWeight: 600 }}>
                          {c.ingredient_id
                            ? <Link href={`/ingredients?edit=${c.ingredient_id}`} style={{ color: "#1a1a1a", textDecoration: "none" }}>{c.nom}</Link>
                            : c.nom}
                        </td>
                        <td style={{ ...TD, textAlign: "right", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>
                          {c.type === "prix" || c.type === "a_valider"
                            ? <><span style={{ color: MUTED }}>{prix(c.ancien, c.unite)}</span> → <b>{prix(c.nouveau, c.unite)}</b></>
                            : c.type === "premier_prix" ? <b>{prix(c.nouveau, c.unite)}</b> : null}
                        </td>
                        <td style={{ ...TD, textAlign: "right", whiteSpace: "nowrap", width: 70 }}>
                          {ecart != null && (
                            <span style={{ fontWeight: 700, color: ecart > 0 ? MAUVAIS : BON }}>{ecart > 0 ? "+" : ""}{Math.round(ecart * 10) / 10} %</span>
                          )}
                        </td>
                        {g.type === "a_valider" && (
                          <td style={{ ...TD, textAlign: "right", whiteSpace: "nowrap" }}>
                            {(() => {
                              const id = c.a_valider_id, etat = id ? decisions[id] : undefined;
                              if (!id) return <Link href="/achats/en-attente" style={{ fontSize: 12, color: MUTED }}>Achats › prix à valider</Link>;
                              if (etat === "acceptee") return <span style={pastille(BON)}>Nouveau prix appliqué</span>;
                              if (etat === "refusee") return <span style={pastille(MUTED)}>Refusé, ancien prix gardé</span>;
                              if (etat === "envoi") return <span style={{ fontSize: 12, color: MUTED }}>Enregistrement…</span>;
                              return (
                                <span style={{ display: "inline-flex", gap: 6, alignItems: "center" }}>
                                  {etat && <span style={{ fontSize: 12, color: MAUVAIS }}>{etat}</span>}
                                  <button type="button" onClick={() => void decider(id, "refuser")} style={{ ...BTN, padding: "4px 12px", fontSize: 12.5, color: MAUVAIS }}>Refuser</button>
                                  <button type="button" onClick={() => void decider(id, "accepter")} style={{ ...BTN, padding: "4px 12px", fontSize: 12.5, background: BON, borderColor: BON, color: "#fff", fontWeight: 700 }}>Accepter</button>
                                </span>
                              );
                            })()}
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div style={{ fontSize: 11.5, color: MUTED, marginTop: 4 }}>{g.aide}</div>
          </div>
        );
      })}
    </div>
  );
}

/** Résumé court pour l'import par lots */
export function resumeChangements(c: Changement[]): string {
  const n = (t: Changement["type"]) => c.filter((x) => x.type === t).length;
  const parts = [
    n("nouveau") && `${n("nouveau")} nouveau${n("nouveau") > 1 ? "x" : ""}`,
    n("prix") && `${n("prix")} prix modifié${n("prix") > 1 ? "s" : ""}`,
    n("a_valider") && `${n("a_valider")} à valider`,
    n("premier_prix") && `${n("premier_prix")} premier${n("premier_prix") > 1 ? "s" : ""} prix`,
  ].filter(Boolean);
  return parts.length ? parts.join(" · ") : "aucun changement de prix";
}
