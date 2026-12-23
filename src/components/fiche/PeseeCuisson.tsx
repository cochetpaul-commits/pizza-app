"use client";

import { useState, type CSSProperties } from "react";
import { ATTENTION, BON, BORD, MAUVAIS, MUTED } from "@/components/ui/charte";
import { avantApres, calculerPesee } from "@/lib/fiche/pesee";

const OSWALD = "var(--font-oswald), Oswald, sans-serif";
const CHAMP_G: CSSProperties = { height: 36, width: 130, border: `1px solid ${BORD}`, borderRadius: 10, background: "#fff", padding: "0 10px", fontSize: 14, color: "#1a1a1a", fontFamily: "inherit", outline: "none", boxSizing: "border-box" };
const PILULE: CSSProperties = { border: `1px solid ${BORD}`, borderRadius: 20, background: "#fff", padding: "6px 14px", fontSize: 13, fontWeight: 600, cursor: "pointer", color: "#1a1a1a", fontFamily: "inherit" };
const kg = (g: number) => `${(g / 1000).toFixed(2).replace(".", ",")} kg`;
const eur = (n: number) => n.toLocaleString("fr-FR", { style: "currency", currency: "EUR" });

type Props = {
  /** Somme des ingrédients de la fiche (g) */
  poidsCru: number;
  /** Poids de la fiche aujourd'hui, celui du coût au kilo */
  poidsFiche: number;
  coutRecette: number;
  /** Pesée déjà retenue sur la fiche, s'il y en a une */
  cuitRetenu: number | null;
  /** Nombre de fiches qui utilisent cette préparation */
  nbUtilisations: number;
  onRetenir: (p: { cuit_g: number; depart_g: number; obtenu_g: number }) => void;
  onRetirer: () => void;
};

/**
 * Pesée après cuisson, facultative. Rien ne change tant que la personne n'a pas cliqué sur « Retenir cette pesée »,
 * puis enregistré la fiche : avant cela, on ne fait que montrer le poids et le coût au kilo avant et après.
 */
export default function PeseeCuisson({ poidsCru, poidsFiche, coutRecette, cuitRetenu, nbUtilisations, onRetenir, onRetirer }: Props) {
  const [ouvert, setOuvert] = useState(false);
  const [depart, setDepart] = useState<string>("");
  const [obtenu, setObtenu] = useState<string>("");
  const d = Number(depart.replace(",", ".")), o = Number(obtenu.replace(",", "."));
  const pesee = calculerPesee(poidsCru, d, o);
  const saisieComplete = d > 0 && o > 0;
  const aa = pesee ? avantApres(coutRecette, poidsFiche, pesee.cuit_g) : null;

  return (
    <div style={{ display: "grid", gap: 8 }}>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: "6px 12px" }}>
        <span style={{ fontSize: 12, color: MUTED }}>Pesée après cuisson <span style={{ color: "#a39d92" }}>· facultatif</span></span>
        {cuitRetenu ? <span style={{ fontSize: 13, fontWeight: 600 }}>{kg(cuitRetenu)} retenus{poidsCru > 0 ? ` (rendement ${Math.round((cuitRetenu / poidsCru) * 100)} %)` : ""}</span> : null}
        {!ouvert && <button type="button" style={PILULE} onClick={() => { setDepart(poidsCru > 0 ? String(Math.round(poidsCru)) : ""); setObtenu(""); setOuvert(true); }}>{cuitRetenu ? "Refaire une pesée" : "Saisir une pesée"}</button>}
        {!ouvert && cuitRetenu ? <button type="button" style={{ ...PILULE, border: "none", background: "none", color: MAUVAIS, padding: "6px 4px" }} onClick={onRetirer}>Retirer la pesée</button> : null}
      </div>

      {ouvert && (
        <div style={{ background: "#fff", border: `1px solid ${BORD}`, borderRadius: 14, padding: 12, display: "grid", gap: 10 }}>
          <div style={{ display: "flex", flexWrap: "wrap", gap: "8px 16px" }}>
            <label style={{ display: "grid", gap: 2 }}>
              <span style={{ fontSize: 12, color: MUTED }}>Poids cru mis en œuvre (g)</span>
              <input inputMode="decimal" value={depart} onChange={(e) => setDepart(e.target.value)} placeholder="en grammes" style={CHAMP_G} />
            </label>
            <label style={{ display: "grid", gap: 2 }}>
              <span style={{ fontSize: 12, color: MUTED }}>Poids obtenu après cuisson (g)</span>
              <input inputMode="decimal" value={obtenu} onChange={(e) => setObtenu(e.target.value)} placeholder="en grammes" style={CHAMP_G} />
            </label>
          </div>
          <div style={{ fontSize: 12, color: MUTED }}>Pas besoin d&apos;avoir fait la quantité exacte de la fiche : le rendement est appliqué à la recette entière.</div>

          {saisieComplete && !pesee && <div style={{ fontSize: 13, color: MAUVAIS }}>Ces deux poids ne vont pas ensemble (rendement hors de 5 % à 300 %). Vérifie la saisie.</div>}

          {pesee && aa && (
            <>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <div style={{ background: "#faf7f1", borderRadius: 10, padding: "8px 12px" }}>
                  <div style={{ fontSize: 12, color: MUTED }}>Poids de la fiche</div>
                  <div style={{ fontSize: 13, color: MUTED }}>avant : {aa.poids_avant > 0 ? kg(aa.poids_avant) : "aucun"}</div>
                  <div style={{ fontFamily: OSWALD, fontSize: 18, fontWeight: 700 }}>après : {kg(aa.poids_apres)}</div>
                  <div style={{ fontSize: 12, color: MUTED }}>rendement {Math.round(pesee.rendement * 100)} %</div>
                </div>
                <div style={{ background: "#faf7f1", borderRadius: 10, padding: "8px 12px" }}>
                  <div style={{ fontSize: 12, color: MUTED }}>Coût au kilo</div>
                  <div style={{ fontSize: 13, color: MUTED }}>avant : {aa.kg_avant != null ? `${eur(aa.kg_avant)} / kg` : "—"}</div>
                  <div style={{ fontFamily: OSWALD, fontSize: 18, fontWeight: 700 }}>après : {aa.kg_apres != null ? `${eur(aa.kg_apres)} / kg` : "—"}</div>
                  <div style={{ fontSize: 12, color: MUTED }}>{aa.ecart_pct != null ? `${aa.ecart_pct > 0 ? "+" : ""}${aa.ecart_pct.toLocaleString("fr-FR")} %` : " "}</div>
                </div>
              </div>
              <div style={{ background: "#fff", border: `1px solid ${BORD}`, borderRadius: 10, boxShadow: `inset 6px 0 0 ${ATTENTION}`, padding: "8px 12px 8px 18px", fontSize: 13 }}>
                La perte à la cuisson est peut-être déjà comptée dans les quantités des plats{nbUtilisations > 0 ? ` (${nbUtilisations} fiche${nbUtilisations > 1 ? "s utilisent" : " utilise"} cette préparation)` : ""}. Dans ce cas, retenir cette pesée la compterait deux fois.
              </div>
            </>
          )}

          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
            <button type="button" disabled={!pesee} style={{ ...PILULE, background: pesee ? BON : "#e9e4da", borderColor: pesee ? BON : "#e9e4da", color: "#fff", cursor: pesee ? "pointer" : "default" }}
              onClick={() => { if (!pesee) return; onRetenir({ cuit_g: pesee.cuit_g, depart_g: d, obtenu_g: o }); setOuvert(false); }}>Retenir cette pesée</button>
            <button type="button" style={PILULE} onClick={() => setOuvert(false)}>Annuler</button>
            <span style={{ fontSize: 12, color: MUTED }}>Rien n&apos;est enregistré avant « Enregistrer » en bas de la fiche.</span>
          </div>
        </div>
      )}
    </div>
  );
}
