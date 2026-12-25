"use client";

import React, { useCallback, useEffect, useState } from "react";
import { ACCENT, ATTENTION, BON, BTN, CHAMP, MAUVAIS, MUTED, messageEtat, pastille } from "@/components/ui/charte";
import { fetchApi } from "@/lib/fetchApi";
import { relireAppels } from "@/lib/appelsEcran";
import { CadreReglage, Ligne } from "@/components/reservations/CadreReglage";

/**
 * « Qui appelle » (25/12/2026) : relier Ubefone au cahier. L'adresse porte un code secret : elle ne s'affiche qu'une fois, à
 * la direction, et la refaire coupe l'ancienne. L'essai montre un faux appel sur les écrans de l'équipe.
 */
type Etat = { pret: boolean; branche: boolean; creeLe: string | null; dernierAppel: string | null; direction: boolean };
const dater = (v: string) => new Date(v).toLocaleString("fr-FR", { timeZone: "Europe/Paris", day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });

export function ReglagesAppels({ etabId }: { etabId: string }) {
  const [etat, setEtat] = useState<Etat | null>(null), [adresse, setAdresse] = useState<string | null>(null), [numero, setNumero] = useState("");
  const [envoi, setEnvoi] = useState(false), [dit, setDit] = useState<{ texte: string; couleur: string } | null>(null);
  const lire = useCallback(async () => {
    const res = await fetchApi("/api/reservations/telephonie", { headers: { "x-etablissement-id": etabId } }).catch(() => null);
    const j = res?.ok ? ((await res.json().catch(() => null)) as Etat | null) : null;
    if (j) setEtat(j); else setDit({ texte: "Le branchement n'a pas pu être lu.", couleur: MAUVAIS });
  }, [etabId]);
  useEffect(() => { const t = window.setTimeout(() => { void lire(); }, 0); return () => window.clearTimeout(t); }, [lire]);

  // L'adresse vaut un mot de passe : elle ne reste pas à l'écran si on l'oublie
  useEffect(() => { if (!adresse) return; const t = window.setTimeout(() => setAdresse(null), 10 * 60_000); return () => window.clearTimeout(t); }, [adresse]);

  const envoyer = async (method: "POST" | "DELETE", corps?: unknown): Promise<{ adresse?: string } | null> => {
    setEnvoi(true); setDit(null);
    const res = await fetchApi("/api/reservations/telephonie", { method, headers: { "Content-Type": "application/json", "x-etablissement-id": etabId }, body: corps ? JSON.stringify(corps) : undefined }).catch(() => null);
    const j = (await res?.json().catch(() => null)) as { adresse?: string; error?: string } | null;
    setEnvoi(false);
    if (res?.ok) return j ?? {};
    setDit({ texte: j?.error ?? "Connexion perdue. Réessayez.", couleur: MAUVAIS });
    return null;
  };
  const creer = async () => {
    if (etat?.branche && !window.confirm("Refaire l'adresse ? L'ancienne ne répondra plus : il faudra coller la nouvelle dans Ubefone.")) return;
    const j = await envoyer("POST", { action: "adresse" });
    if (j?.adresse) { setAdresse(j.adresse); await lire(); relireAppels(); }
  };
  const couper = async () => {
    if (!window.confirm("Débrancher le téléphone ? Les appels ne s'afficheront plus, et la liste des derniers appels sera effacée.")) return;
    if (await envoyer("DELETE")) { setAdresse(null); setDit({ texte: "Téléphone débranché. Videz aussi le champ dans Ubefone.", couleur: BON }); await lire(); relireAppels(); }
  };
  const essayer = async () => { if (await envoyer("POST", { action: "essai", telephone: numero })) { setDit({ texte: "Essai parti : le bandeau s'affiche en haut des écrans ouverts sur ce restaurant.", couleur: BON }); relireAppels(); } };
  const copier = async () => { try { await navigator.clipboard.writeText(adresse ?? ""); setDit({ texte: "Adresse copiée.", couleur: BON }); } catch { setDit({ texte: "La copie n'a pas marché : sélectionnez l'adresse à la main.", couleur: ATTENTION }); } };

  const bouton = { ...BTN, minHeight: 40 }, principal = { ...bouton, background: ACCENT, border: `1px solid ${ACCENT}`, color: "#fff" };
  return (
    <CadreReglage id="appels" titre="Qui appelle" sous="Quand le téléphone sonne, un bandeau montre le client en haut des écrans de l'équipe : son nom, ses étiquettes, sa prochaine réservation. Les appels sont gardés quatorze jours."
      action={etat?.pret ? <span style={pastille(etat.branche ? BON : MUTED)}>{etat.branche ? "Adresse créée" : "Pas branché"}</span> : undefined}>
      {dit && <div role={dit.couleur === MAUVAIS ? "alert" : "status"} style={{ ...messageEtat(dit.couleur), margin: "0 16px 12px" }}>{dit.texte}</div>}
      {etat && !etat.pret && <div style={{ ...messageEtat(ATTENTION), margin: "0 16px 14px" }}>La base n&apos;est pas encore prête pour les appels : ce réglage s&apos;ouvrira après sa mise à jour.</div>}
      {etat?.pret && <>
        <Ligne libelle="Adresse pour Ubefone" aide={etat.branche ? `Créée le ${dater(etat.creeLe!)}. ${etat.dernierAppel ? `Dernier appel reçu le ${dater(etat.dernierAppel)}.` : "Aucun appel reçu pour l'instant."}` : "Dans Ubefone : Administration, Entreprise, bloc « Webhooks », champ « Notification des journaux d'appel »."}>
          {adresse && (
            <div style={{ display: "grid", gap: 8, marginBottom: 10 }}>
              <input readOnly value={adresse} aria-label="Adresse à coller dans Ubefone" onFocus={(e) => e.target.select()} style={{ ...CHAMP, width: "100%", boxSizing: "border-box" }} />
              <div style={{ fontSize: 12.5, color: MUTED, lineHeight: 1.45 }}>Copiez-la et collez-la dans Ubefone avant de quitter cette page : elle ne s&apos;affichera plus. Perdue, il faudra la refaire. Gardez-la pour vous, elle permet d&apos;afficher des appels.</div>
              <div><button type="button" style={principal} onClick={() => void copier()}>Copier l&apos;adresse</button></div>
            </div>
          )}
          {etat.direction ? <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            <button type="button" disabled={envoi} style={etat.branche ? bouton : principal} onClick={() => void creer()}>{etat.branche ? "Refaire l'adresse" : "Créer l'adresse"}</button>
            {etat.branche && <button type="button" disabled={envoi} style={bouton} onClick={() => void couper()}>Débrancher</button>}
          </div> : <span style={{ fontSize: 13, color: MUTED }}>Seule la direction peut brancher le téléphone.</span>}
        </Ligne>
        {etat.branche && etat.direction && (
          <Ligne libelle="Faire un essai" aide="Un faux appel s'affiche sur les écrans de l'équipe, comme si ce numéro appelait. Rien ne part chez Ubefone, personne n'est appelé.">
            <form style={{ display: "flex", flexWrap: "wrap", gap: 8 }} onSubmit={(e) => { e.preventDefault(); void essayer(); }}>
              <input type="tel" inputMode="tel" autoComplete="off" value={numero} onChange={(e) => setNumero(e.target.value)} placeholder="Votre numéro" aria-label="Numéro de l'essai" maxLength={40} style={{ ...CHAMP, width: 180, maxWidth: "100%" }} />
              <button type="submit" disabled={envoi || !numero.trim()} style={bouton}>Essayer</button>
            </form>
          </Ligne>
        )}
      </>}
    </CadreReglage>
  );
}
