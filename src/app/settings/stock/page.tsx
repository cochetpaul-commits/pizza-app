"use client";

import { useState, type CSSProperties } from "react";
import { RequireRole } from "@/components/RequireRole";
import { useEtablissement } from "@/lib/EtablissementContext";
import { fetchApi } from "@/lib/fetchApi";
import { OSWALD } from "@/components/TuileProduit";
import { BON, MAUVAIS, messageEtat } from "@/components/ui/charte";

/**
 * Réglages › Stock et doses (déplacés depuis la page Stock le 10/10/2026) :
 * recalcul des sorties de stock depuis les ventes Popina, et doses automatiques
 * (touche de caisse → quantité du produit). Bello Mio seulement : Piccola Mia n'a pas Popina.
 */

type Suggestion = { popina_product_id: string; popina_name: string; popina_category: string; ingredient_id: string; ingredient_name: string; suggested_dose: number; suggested_unit: string; rule: string };

const BORD = "#ddd6c8";
const MUTED = "#6f6a61";
const CARD: CSSProperties = { background: "#fff", border: `1px solid ${BORD}`, borderRadius: 14, padding: "16px 18px" };
const BTN: CSSProperties = { height: 36, padding: "0 14px", borderRadius: 10, border: `1px solid ${BORD}`, background: "#fff", fontSize: 13, fontWeight: 600, cursor: "pointer", fontFamily: "inherit", color: "#1a1a1a", whiteSpace: "nowrap" };
const H2: CSSProperties = { fontFamily: OSWALD, fontWeight: 700, fontSize: 17, textTransform: "uppercase", letterSpacing: ".03em", margin: "0 0 4px", color: "#1a1a1a" };

export default function Page() {
  return (
    <RequireRole allowedRoles={["group_admin", "manager"]}>
      <Contenu />
    </RequireRole>
  );
}

function Contenu() {
  const { current: etab } = useEtablissement();
  const popina = !etab?.slug?.includes("piccola");
  const [synchro, setSynchro] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [echec, setEchec] = useState(false);
  const [avancement, setAvancement] = useState(0);
  const [suggestions, setSuggestions] = useState<Suggestion[] | null>(null);
  const [chargement, setChargement] = useState(false);
  const [application, setApplication] = useState(false);

  // Par tranches de 3 jours : un seul appel pour 30 jours dépassait la minute accordée par l'hébergeur et s'arrêtait
  // en route (25/12/2026). Chaque jour est remplacé en entier, donc reprendre depuis le début est sans risque.
  async function synchroniser() {
    setSynchro(true); setMessage(null); setEchec(false); setAvancement(0);
    const jour = (t: number) => new Date(t).toISOString().slice(0, 10);
    const fin = Date.now();
    const total = 31, pas = 3;
    let sorties = 0, inconnues = 0;
    for (let fait = 0; fait < total; fait += pas) {
      const du = jour(fin - (total - 1 - fait) * 86400000);
      const au = jour(fin - Math.max(0, total - fait - pas) * 86400000);
      let res: Response | null = null;
      try {
        res = await fetchApi("/api/stock/sync-ventes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ date_from: du, date_to: au }) });
      } catch { res = null; }
      if (!res?.ok) {
        const raison = res?.status === 401 || res?.status === 403 ? "accès refusé" : res ? `erreur ${res.status}` : "connexion coupée";
        setEchec(true);
        setMessage(`Le recalcul s'est arrêté au ${du.slice(8, 10)}/${du.slice(5, 7)} (${raison}). Les jours d'avant sont à jour ; relancez pour finir.`);
        setSynchro(false);
        return;
      }
      const d = (await res.json()) as { ingredients_impacted?: number; unmatched_products?: number };
      sorties += d.ingredients_impacted ?? 0;
      inconnues = Math.max(inconnues, d.unmatched_products ?? 0);
      setAvancement(Math.min(total, fait + pas));
    }
    setMessage(`Les 30 derniers jours sont recalculés : ${sorties} sorties de stock écrites${inconnues ? `, jusqu'à ${inconnues} touches de caisse sans correspondance par tranche` : ""}.`);
    setSynchro(false);
  }

  async function proposerDoses() {
    setChargement(true);
    const res = await fetchApi("/api/stock/auto-doses");
    setSuggestions(res.ok ? ((await res.json()) as Suggestion[]) : []);
    setChargement(false);
  }

  async function appliquerDoses() {
    if (!suggestions?.length) return;
    setApplication(true);
    const entries = suggestions.map((s) => ({ popina_product_id: s.popina_product_id, ingredient_id: s.ingredient_id, dose: s.suggested_dose, dose_unit: s.suggested_unit }));
    await fetchApi("/api/stock/auto-doses", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ entries }) });
    setApplication(false);
    setEchec(false);
    setMessage(`${entries.length} doses appliquées.`);
    setSuggestions(null);
  }

  return (
    <div style={{ maxWidth: 900, margin: "0 auto", padding: "20px 16px 60px", display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 14 }}>
      <div>
        <h1 style={{ fontFamily: OSWALD, fontWeight: 700, fontSize: 26, textTransform: "uppercase", letterSpacing: ".02em", margin: 0, color: "#1a1a1a" }}>Stock et doses</h1>
        <div style={{ color: MUTED, fontSize: 13, marginTop: 4 }}>Le stock théorique vit dans la Base produits : dernier inventaire clôturé + réceptions − ventes. Ici, les réglages qui le font tourner.</div>
      </div>

      {message && <div role="status" style={{ ...messageEtat(echec ? MAUVAIS : BON), color: echec ? MAUVAIS : BON, fontWeight: 600 }}>{message}</div>}

      {!popina ? (
        <div style={CARD}><div style={{ fontSize: 13, color: MUTED }}>Piccola Mia n&apos;utilise pas Popina : les sorties de stock ne sont pas calculées à partir des ventes pour cet établissement.</div></div>
      ) : (
        <>
          <div style={CARD}>
            <h2 style={H2}>Sorties de stock depuis les ventes</h2>
            <div style={{ fontSize: 13, color: MUTED, marginBottom: 12 }}>Chaque nuit, les ventes Popina de la veille sont décomposées (fiches techniques, doses) en sorties de stock. Ce bouton recalcule les 30 derniers jours, par exemple après avoir corrigé des fiches ou des doses.</div>
            <button type="button" onClick={() => void synchroniser()} disabled={synchro} style={{ ...BTN, background: "#1a1a1a", color: "#f2ede4", border: "none", fontWeight: 700, opacity: synchro ? 0.6 : 1 }}>{synchro ? `Recalcul… ${Math.min(30, avancement)} jours sur 30` : "Recalculer les 30 derniers jours"}</button>
          </div>

          <div style={CARD}>
            <h2 style={H2}>Doses automatiques</h2>
            <div style={{ fontSize: 13, color: MUTED, marginBottom: 12 }}>Pour les touches de caisse reliées à un produit sans dose (verre de vin, spiritueux, soft), une dose est proposée d&apos;après le nom et la contenance. Vous vérifiez la liste avant d&apos;appliquer.</div>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button type="button" onClick={() => void proposerDoses()} disabled={chargement} style={{ ...BTN, opacity: chargement ? 0.6 : 1 }}>{chargement ? "Analyse…" : "Proposer des doses"}</button>
              {suggestions && suggestions.length > 0 && <button type="button" onClick={() => void appliquerDoses()} disabled={application} style={{ ...BTN, background: "#1a1a1a", color: "#f2ede4", border: "none", fontWeight: 700, opacity: application ? 0.6 : 1 }}>{application ? "Application…" : `Appliquer ${suggestions.length} dose${suggestions.length > 1 ? "s" : ""}`}</button>}
            </div>
            {suggestions && (
              suggestions.length === 0 ? <div style={{ fontSize: 13, color: MUTED, marginTop: 12 }}>Toutes les doses sont déjà renseignées.</div> : (
                <div style={{ marginTop: 12, border: `1px solid ${BORD}`, borderRadius: 12, overflow: "hidden" }}>
                  <table style={{ borderCollapse: "collapse", width: "100%", fontSize: 13 }}>
                    <thead><tr>
                      <th style={{ textAlign: "left", padding: "8px 12px" }}>Touche de caisse</th><th style={{ textAlign: "left", padding: "8px 12px" }}>Produit</th><th style={{ textAlign: "right", padding: "8px 12px" }}>Dose proposée</th><th style={{ textAlign: "left", padding: "8px 12px" }}>Règle</th>
                    </tr></thead>
                    <tbody>
                      {suggestions.map((s) => (
                        <tr key={s.popina_product_id}>
                          <td style={{ padding: "8px 12px", fontWeight: 600 }}>{s.popina_name}</td>
                          <td style={{ padding: "8px 12px", color: MUTED }}>{s.ingredient_name}</td>
                          <td style={{ padding: "8px 12px", textAlign: "right", fontWeight: 700, whiteSpace: "nowrap" }}>{s.suggested_dose} {s.suggested_unit}</td>
                          <td style={{ padding: "8px 12px", color: MUTED, fontSize: 12 }}>{s.rule}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )
            )}
          </div>
        </>
      )}
    </div>
  );
}
