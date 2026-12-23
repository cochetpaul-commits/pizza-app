"use client";

import { useState, type CSSProperties } from "react";
import { fetchApi } from "@/lib/fetchApi";
import { calculerPesee, RENDEMENT_MAX, RENDEMENT_MIN } from "@/lib/fiche/pesee";
import { ACCENT, ATTENTION, BON, BORD, BTN, CHAMP, FAIBLE, MAUVAIS, MUTED } from "@/components/ui/charte";

/**
 * Pesée après cuisson (23/12/2026) : deux poids, celui du cru réellement mis en œuvre et celui obtenu.
 * Aucun prix affiché : le champ sert en cuisine. `PeseeFiche` travaille dans la fiche ouverte (enregistrée
 * avec elle) ; `PeseeDirecte` enregistre tout de suite, depuis la liste « À peser ».
 */
const grammes = (g: number) => (g >= 1000 ? `${(g / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 2 })} kg` : `${Math.round(g).toLocaleString("fr-FR")} g`);
const LIB: CSSProperties = { fontSize: 12, color: "#6f6a61" };
const nombre = (s: string) => Number(s.replace(",", "."));

function useSaisie(poidsCru: number) {
  const [depart, setDepart] = useState(poidsCru > 0 ? String(Math.round(poidsCru)) : "");
  const [obtenu, setObtenu] = useState("");
  const d = nombre(depart), o = nombre(obtenu);
  const pesee = depart && obtenu ? calculerPesee(poidsCru, d, o) : null;
  const horsLimites = !!depart && !!obtenu && d > 0 && o > 0 && !pesee;
  return { depart, setDepart, obtenu, setObtenu, d, o, pesee, horsLimites };
}

function Champs({ s, poidsCru }: { s: ReturnType<typeof useSaisie>; poidsCru: number }) {
  return (
    <>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
        <label style={{ display: "grid", gap: 3, minWidth: 0 }}>
          <span style={LIB}>Poids cru mis en œuvre (g)</span>
          <input inputMode="decimal" value={s.depart} onChange={(e) => s.setDepart(e.target.value)} placeholder="en grammes" style={{ ...CHAMP, width: "100%", minWidth: 0, boxSizing: "border-box" }} />
        </label>
        <label style={{ display: "grid", gap: 3, minWidth: 0 }}>
          <span style={LIB}>Poids obtenu après cuisson (g)</span>
          <input inputMode="decimal" value={s.obtenu} onChange={(e) => s.setObtenu(e.target.value)} placeholder="en grammes" style={{ ...CHAMP, width: "100%", minWidth: 0, boxSizing: "border-box" }} />
        </label>
      </div>
      <div style={{ fontSize: 12, color: s.horsLimites ? MAUVAIS : MUTED, minHeight: 16 }}>
        {s.horsLimites
          ? `Rendement hors limites (entre ${RENDEMENT_MIN * 100} % et ${RENDEMENT_MAX * 100} %) : vérifie les deux poids.`
          : s.pesee
            ? `Rendement ${Math.round(s.pesee.rendement * 100)} %${poidsCru > 0 ? ` · soit ${grammes(s.pesee.cuit_g)} pour la recette de la fiche (${grammes(poidsCru)} crus)` : ""}`
            : poidsCru > 0 ? `La fiche prévoit ${grammes(poidsCru)} crus. Si tu as fait une autre quantité, corrige le poids de départ.` : "Fiche sans poids cru connu : pèse la recette entière."}
      </div>
    </>
  );
}

/** Dans la fiche ouverte : la valeur part avec l'enregistrement de la fiche. */
export function PeseeFiche({ poidsCru, cuit, onChange }: { poidsCru: number; cuit: number | null; onChange: (cuit: number | null) => void }) {
  const s = useSaisie(poidsCru);
  return (
    <div style={{ display: "grid", gap: 8 }}>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "6px 18px", alignItems: "baseline", fontSize: 13 }}>
        <span>Poids cru de la fiche : <b>{poidsCru > 0 ? grammes(poidsCru) : "—"}</b></span>
        <span>Poids après cuisson : <b style={{ color: cuit ? BON : ATTENTION }}>{cuit ? `${grammes(cuit)} (pesé${poidsCru > 0 ? `, rendement ${Math.round((cuit / poidsCru) * 100)} %` : ""})` : "non pesé"}</b></span>
        {cuit ? <button type="button" onClick={() => onChange(null)} style={{ ...BTN, height: 28, fontSize: 12, color: MAUVAIS }}>Retirer la pesée</button> : null}
      </div>
      <Champs s={s} poidsCru={poidsCru} />
      <div>
        <button type="button" disabled={!s.pesee} onClick={() => { if (s.pesee) { onChange(s.pesee.cuit_g); s.setObtenu(""); } }}
          style={{ ...BTN, background: s.pesee ? ACCENT : "#fff", color: s.pesee ? "#fff" : FAIBLE, borderColor: s.pesee ? ACCENT : BORD, cursor: s.pesee ? "pointer" : "default" }}>Retenir ce poids</button>
        <span style={{ fontSize: 12, color: MUTED, marginLeft: 10 }}>Pris en compte à l&apos;enregistrement de la fiche.</span>
      </div>
    </div>
  );
}

/** Hors de la fiche (liste « À peser ») : enregistre tout de suite, sans montrer de prix. */
export function PeseeDirecte({ ficheId, poidsCru, onFait }: { ficheId: string; poidsCru: number; onFait: () => void }) {
  const s = useSaisie(poidsCru);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const enregistrer = async () => {
    if (!s.pesee || envoi) return;
    setEnvoi(true); setErreur(null);
    try {
      const r = await fetchApi("/api/fiches/pesee", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: ficheId, depart_g: s.d, obtenu_g: s.o }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setErreur(j.error ?? "Enregistrement impossible"); return; }
      onFait();
    } catch { setErreur("Enregistrement impossible, vérifie la connexion."); }
    finally { setEnvoi(false); }
  };
  return (
    <div style={{ display: "grid", gap: 8 }}>
      <Champs s={s} poidsCru={poidsCru} />
      {erreur && <div style={{ fontSize: 12.5, color: MAUVAIS }}>{erreur}</div>}
      <div>
        <button type="button" disabled={!s.pesee || envoi} onClick={enregistrer}
          style={{ ...BTN, background: s.pesee ? BON : "#fff", color: s.pesee ? "#fff" : FAIBLE, borderColor: s.pesee ? BON : BORD, cursor: s.pesee && !envoi ? "pointer" : "default" }}>{envoi ? "Enregistrement…" : "Enregistrer la pesée"}</button>
      </div>
    </div>
  );
}
