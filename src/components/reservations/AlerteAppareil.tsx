"use client";

import React, { useCallback, useEffect, useState } from "react";
import { BON, BTN, CADRE, MAUVAIS, MUTED, messageEtat, pastille } from "@/components/ui/charte";
import { fetchApi } from "@/lib/fetchApi";
import { enregistrerAbonnement, getCurrentSubscription, getPushPermission, isPwaInstalled, registerServiceWorker, subscribeToPush } from "@/lib/pushSubscription";

/**
 * « Prévenir cet appareil quand l'application est fermée » (25/12/2026, demande de Paul). Le choix vaut pour cet
 * appareil et ce compte seulement, et se défait ici. Réservé aux responsables. La notification montre le nom, le numéro, le
 * statut et la fréquence, écran verrouillé compris : le cadre le dit avant qu'on l'active.
 */
type Etat = "lecture" | "cache" | "installer" | "impossible" | "bloque" | "non" | "oui";

export function AlerteAppareil({ etabId }: { etabId: string }) {
  const [etat, setEtat] = useState<Etat>("lecture"), [occupe, setOccupe] = useState(false), [erreur, setErreur] = useState<string | null>(null);

  const demander = useCallback(async (action: "etat" | "activer" | "arreter", adresse: string | null): Promise<{ actif?: boolean; peut?: boolean; error?: string } | null> => {
    const res = await fetchApi("/api/reservations/appels/appareil", { method: "POST", headers: { "Content-Type": "application/json", "x-etablissement-id": etabId }, body: JSON.stringify({ action, adresse }) }).catch(() => null);
    return res ? ((await res.json().catch(() => null)) as { actif?: boolean; peut?: boolean; error?: string } | null) : null;
  }, [etabId]);

  useEffect(() => {
    let vivant = true;
    void (async () => {
      const ios = /iP(hone|ad)|Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1;
      const possible = "PushManager" in window && "serviceWorker" in navigator, permission = getPushPermission();
      let suite: Etat = ios && !isPwaInstalled() ? "installer" : !possible || permission === "unsupported" ? "impossible" : permission === "denied" ? "bloque" : "non";
      let actif = false;
      if (suite === "non" && permission === "granted") {
        try {
          const reg = await registerServiceWorker(), sub = reg ? await getCurrentSubscription(reg) : null;
          actif = !!sub && (await demander("etat", sub.endpoint))?.actif === true;
        } catch { /* illisible : proposé comme éteint */ }
      }
      if (actif) suite = "oui";
      // Activer est réservé aux responsables (leur compte, ou leur code sur la tablette) : les autres ne voient le cadre que pour arrêter
      else if ((await demander("etat", null))?.peut !== true) suite = "cache";
      if (vivant) setEtat(suite);
    })();
    return () => { vivant = false; };
  }, [demander]);

  const activer = async () => {
    setOccupe(true); setErreur(null);
    try {
      const reg = await registerServiceWorker(), sub = reg ? await subscribeToPush(reg) : null;
      if (!sub) { if (getPushPermission() === "denied") setEtat("bloque"); else setErreur("Les notifications n'ont pas pu être activées sur cet appareil."); }
      else if (!(await enregistrerAbonnement(sub, fetchApi))) setErreur("Connexion perdue : rien n'est activé. Réessayez.");
      else {
        const r = await demander("activer", sub.endpoint);
        if (r?.actif) setEtat("oui"); else setErreur(r?.error ?? "Connexion perdue : rien n'est activé. Réessayez.");
      }
    } catch { if (getPushPermission() === "denied") setEtat("bloque"); else setErreur("Les notifications n'ont pas pu être activées sur cet appareil."); }
    setOccupe(false);
  };
  const arreter = async () => {
    setOccupe(true); setErreur(null);
    try {
      const reg = await registerServiceWorker(), sub = reg ? await getCurrentSubscription(reg) : null;
      const r = sub ? await demander("arreter", sub.endpoint) : { actif: false };
      if (r && r.actif === false) setEtat("non"); else setErreur(r?.error ?? "Connexion perdue : l'appareil est toujours prévenu. Réessayez.");
    } catch { setErreur("Connexion perdue : l'appareil est toujours prévenu. Réessayez."); }
    setOccupe(false);
  };

  if (etat === "lecture" || etat === "cache") return null;
  return (
    <section aria-label="Prévenir cet appareil" style={{ ...CADRE, padding: "12px 14px", display: "flex", flexWrap: "wrap", gap: "10px 14px", alignItems: "center" }}>
      <div style={{ flex: "1 1 260px", minWidth: 0, display: "grid", gap: 4 }}>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", fontSize: 14, fontWeight: 600 }}>
          Prévenir cet appareil quand l&apos;application est fermée
          {etat === "oui" && <span style={pastille(BON)}>Activé</span>}
        </div>
        <div style={{ fontSize: 12.5, color: MUTED, lineHeight: 1.45 }}>
          {etat === "installer" ? "Sur iPad et iPhone, ajoutez d'abord l'application à l'écran d'accueil (bouton Partager de Safari, puis « Sur l'écran d'accueil »), et ouvrez-la depuis son icône."
            : etat === "impossible" ? "Ce navigateur ne sait pas recevoir de notifications."
            : etat === "bloque" ? "Les notifications sont bloquées pour cette application. Autorisez-les dans les réglages de l'appareil, puis revenez ici."
            : "Une notification montre le nom, le numéro, le statut et la fréquence de qui appelle, même écran verrouillé. À activer sur la tablette du restaurant, pas sur un téléphone personnel."}
        </div>
        {erreur && <div role="alert" style={{ ...messageEtat(MAUVAIS), marginTop: 4 }}>{erreur}</div>}
      </div>
      {etat === "non" && <button type="button" disabled={occupe} onClick={() => void activer()} style={{ ...BTN, minHeight: 44, padding: "0 16px", opacity: occupe ? 0.5 : 1 }}>{occupe ? "Activation…" : "Activer"}</button>}
      {etat === "oui" && <button type="button" disabled={occupe} onClick={() => void arreter()} style={{ ...BTN, minHeight: 44, padding: "0 16px", opacity: occupe ? 0.5 : 1 }}>{occupe ? "Arrêt…" : "Arrêter"}</button>}
    </section>
  );
}
