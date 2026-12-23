"use client";

import { useEffect, useState } from "react";
import { ACCENT, BTN, CADRE, MUTED } from "@/components/ui/charte";
import { fetchApi } from "@/lib/fetchApi";
import { enregistrerAbonnement, getPushPermission, isPwaInstalled, registerServiceWorker, subscribeToPush } from "@/lib/pushSubscription";

/**
 * Invitation à activer les notifications sur cet appareil (23/12/2026). Disparaît une fois activées.
 * Sur iPhone, les notifications n'existent que si l'appli est ajoutée à l'écran d'accueil : on l'explique.
 */
export function ActiverNotifications() {
  const [etat, setEtat] = useState<"cache" | "proposer" | "installer" | "bloque">("cache");
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);

  useEffect(() => {
    const ios = /iP(hone|ad)/.test(navigator.userAgent);
    const permission = getPushPermission();
    const possible = "PushManager" in window && "serviceWorker" in navigator;
    // L'état dépend du navigateur : il ne se connaît qu'une fois la page affichée
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setEtat(ios && !isPwaInstalled() ? "installer" : !possible || permission === "unsupported" || permission === "granted" ? "cache" : permission === "denied" ? "bloque" : "proposer");
  }, []);

  const activer = async () => {
    setOccupe(true); setErreur(null);
    try {
      const reg = await registerServiceWorker();
      const sub = reg ? await subscribeToPush(reg) : null;
      if (sub && (await enregistrerAbonnement(sub, fetchApi))) setEtat("cache");
      else if (getPushPermission() === "denied") setEtat("bloque");
      else setErreur("L'activation n'a pas abouti. Réessaie dans un instant.");
    } catch { setErreur(getPushPermission() === "denied" ? null : "L'activation n'a pas abouti. Réessaie dans un instant."); if (getPushPermission() === "denied") setEtat("bloque"); }
    setOccupe(false);
  };

  if (etat === "cache") return null;
  return (
    <div style={{ ...CADRE, padding: "12px 14px", display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", boxShadow: `inset 6px 0 0 ${ACCENT}` }}>
      <div style={{ flex: "1 1 220px", minWidth: 0, paddingLeft: 6 }}>
        <div style={{ fontSize: 14, fontWeight: 600 }}>Notifications sur cet appareil</div>
        <div style={{ fontSize: 12.5, color: MUTED, lineHeight: 1.45 }}>
          {etat === "proposer" && "Planning publié, service modifié, réponse à une demande de congé : sois prévenu sans ouvrir l'appli."}
          {etat === "installer" && "Sur iPhone, ajoute d'abord l'appli à l'écran d'accueil : bouton Partager de Safari, puis « Sur l'écran d'accueil ». Ouvre-la ensuite depuis son icône."}
          {etat === "bloque" && "Les notifications sont bloquées pour cette appli. Autorise-les dans les réglages de l'appareil, puis reviens ici."}
        </div>
        {erreur && <div role="alert" style={{ fontSize: 12.5, color: "#b4443a", marginTop: 4 }}>{erreur}</div>}
      </div>
      {etat === "proposer" && <button type="button" disabled={occupe} onClick={() => void activer()} style={{ ...BTN, background: ACCENT, borderColor: ACCENT, color: "#fff", fontWeight: 700, opacity: occupe ? 0.5 : 1 }}>{occupe ? "Activation…" : "Activer"}</button>}
    </div>
  );
}
