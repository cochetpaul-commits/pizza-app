"use client";

import React, { useCallback, useEffect, useRef, type CSSProperties } from "react";
import { usePathname, useRouter } from "next/navigation";
import { CalendarCog, IdCard, PhoneIncoming, PhoneMissed, Phone, UserPlus, X } from "lucide-react";
import { ACCENT, BON, BORD, BTN, INTERTITRE, MAUVAIS, MUTED, alpha } from "@/components/ui/charte";
import { useEtablissement } from "@/lib/EtablissementContext";
import { useProfile } from "@/lib/ProfileContext";
import { fetchApi } from "@/lib/fetchApi";
import { supabase } from "@/lib/supabaseClient";
import { fermerAppel, poserAppels, surRelecture, useAppels } from "@/lib/appelsEcran";
import type { AppelVu, ReponseAppels } from "@/lib/reservationsAppels";
import { LIBELLE_SITUATION, QuiAppelle } from "@/components/reservations/QuiAppelle";

/**
 * Qui appelle le restaurant (25/12/2026, demande de Paul) : un bandeau en haut de toutes les pages, pour qui a le cahier.
 * Un signal vide réveille l'écran dès que ça sonne (Supabase Realtime) ; sans ce signal, l'écran relit de lui-même toutes les
 * quatre secondes, quinze quand la liaison est établie. Téléphonie pas branchée : une lecture toutes les dix minutes, pour
 * qu'un écran resté ouvert la voie arriver.
 */
const RELIE_MS = 15_000, SANS_LIEN_MS = 4_000, PAS_BRANCHE_MS = 10 * 60_000, MAX = 2;
/** Deux lectures dues au signal sont espacées d'une seconde au moins */
const ECART_SIGNAL_MS = 1_000;

export function BandeauAppel() {
  const { current: etab, isGroupView } = useEtablissement(), { can } = useProfile();
  const autorise = can("salle.reservations"), etabId = !isGroupView && autorise ? etab?.id ?? null : null;
  const { reponse, fermes, etabId: lu } = useAppels();
  const relie = useRef(false), demande = useRef(0), applique = useRef(0), router = useRouter(), page = usePathname(), surCahier = page === "/reservations", surListe = page === "/reservations/appels";

  const lire = useCallback(async () => {
    if (!etabId || document.visibilityState !== "visible") return;
    const n = ++demande.current;
    const res = await fetchApi("/api/reservations/appels", { headers: { "x-etablissement-id": etabId }, signal: AbortSignal.timeout(15_000) }).catch(() => null);
    const j = res && res.ok ? ((await res.json().catch(() => null)) as ReponseAppels | null) : null;
    // Plus ancienne que celle à l'écran, ou ratée : ce qui est montré reste. Une réponse lente compte, même si la suivante est partie.
    if (n > applique.current && j && Array.isArray(j.appels)) { applique.current = n; poserAppels(etabId, j); }
  }, [etabId]);

  useEffect(() => {
    poserAppels(null, null);
    void lire();
    const compteur = demande, faites = applique, visible = () => { void lire(); }, fin = surRelecture(visible);
    document.addEventListener("visibilitychange", visible);
    return () => { faites.current = compteur.current; fin(); document.removeEventListener("visibilitychange", visible); };
  }, [lire]);

  const canal = lu === etabId ? reponse?.canal ?? null : null, pasBranche = lu === etabId && reponse?.configure === false;
  // Pas de canal : la première lecture a échoué, ou la téléphonie n'est pas encore branchée
  useEffect(() => {
    if (!etabId || canal) return;
    const minuteur = window.setInterval(() => { void lire(); }, pasBranche ? PAS_BRANCHE_MS : RELIE_MS);
    return () => window.clearInterval(minuteur);
  }, [etabId, canal, pasBranche, lire]);
  useEffect(() => {
    if (!canal) return;
    // Fermer le canal rappelle son abonnement une dernière fois : sans `fini`, la relecture repartirait pour toujours
    let fini = false, minuteur: number, signal: number | undefined, derniere = 0;
    const attendre = () => { if (fini) return; window.clearTimeout(minuteur); minuteur = window.setTimeout(() => { void lire(); attendre(); }, relie.current ? RELIE_MS : SANS_LIEN_MS); };
    attendre();
    const c = supabase.channel(canal).on("broadcast", { event: "appel" }, () => {
        if (fini || signal !== undefined) return;
        signal = window.setTimeout(() => { signal = undefined; derniere = Date.now(); void lire(); attendre(); }, Math.max(0, derniere + ECART_SIGNAL_MS - Date.now()));
      })
      .subscribe((etat) => { if (fini) return; relie.current = etat === "SUBSCRIBED"; attendre(); });
    return () => { fini = true; window.clearTimeout(minuteur); window.clearTimeout(signal); relie.current = false; void supabase.removeChannel(c); };
  }, [canal, lire]);

  // Sur la page des appels, ceux qui sont finis se lisent déjà dans la liste
  const appels = lu === etabId ? (reponse?.appels ?? []).filter((a) => !a.ids.some((id) => fermes.has(id)) && !(surListe && a.finiLe)) : [];
  // Toujours là, même vide : un lecteur d'écran n'annonce que ce qui change dans une zone déjà présente
  return (
    <div data-print-hide role="region" aria-label="Appels en cours" aria-live="polite" style={CADRE_HAUT}>
      {appels.slice(0, MAX).map((a) => <Carte key={a.id} appel={a} reponse={reponse!} aller={(suite) => router.push(`/reservations?${suite}`, { scroll: !surCahier })} />)}
      {appels.length > MAX && <button type="button" onClick={() => router.push("/reservations/appels")} style={{ ...BTN, minHeight: 44, pointerEvents: "auto" }}>Voir tous les appels</button>}
    </div>
  );
}

const CADRE_HAUT: CSSProperties = { position: "fixed", top: "calc(env(safe-area-inset-top, 0px) + 8px)", left: 8, right: 8, zIndex: 1400, display: "flex", flexDirection: "column", alignItems: "center", gap: 8, pointerEvents: "none" };
const GESTE: CSSProperties = { ...BTN, minHeight: 44, padding: "0 14px", display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 7, flex: "1 1 auto" };
const PICTO = { sonne: PhoneIncoming, en_ligne: Phone, repondu: Phone, manque: PhoneMissed } as const;

function Carte({ appel: a, reponse, aller }: { appel: AppelVu; reponse: ReponseAppels; aller: (suite: string) => void }) {
  const Picto = PICTO[a.situation], couleur = a.situation === "manque" ? MAUVAIS : a.situation === "repondu" ? MUTED : BON, p = a.prochaine;
  return (
    <section aria-label={LIBELLE_SITUATION[a.situation]} style={{ width: "100%", maxWidth: 520, boxSizing: "border-box", background: "#fff", border: `1px solid ${BORD}`, borderRadius: 18, boxShadow: "0 8px 28px rgba(26,26,26,.16)", padding: 12, display: "grid", gap: 10, pointerEvents: "auto" }}>
      <div style={{ display: "flex", gap: 12, alignItems: "flex-start" }}>
        <span aria-hidden="true" style={{ width: 44, height: 44, borderRadius: 14, flex: "none", display: "grid", placeItems: "center", background: alpha(couleur, 0.15), color: couleur }}><Picto size={22} /></span>
        <div style={{ flex: 1, minWidth: 0 }}>
          <div style={{ ...INTERTITRE, color: couleur, marginBottom: 2 }}>{LIBELLE_SITUATION[a.situation]}</div>
          <QuiAppelle appel={a} niveaux={reponse.niveaux} grand />
        </div>
        <button type="button" aria-label="Fermer" title="Fermer" onClick={() => fermerAppel(a.ids)} style={{ ...BTN, width: 44, height: 44, padding: 0, flex: "none", display: "grid", placeItems: "center" }}><X size={20} aria-hidden="true" /></button>
      </div>
      {/* L'identifiant de l'appel voyage dans l'adresse, jamais le nom ni le numéro */}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
        <button type="button" onClick={() => aller(`appel=${a.id}`)} style={{ ...GESTE, background: ACCENT, border: `1px solid ${ACCENT}`, color: "#fff" }}><UserPlus size={18} aria-hidden="true" />Nouvelle réservation</button>
        {p && <button type="button" onClick={() => aller(`appel=${a.id}&voir=reservation`)} style={GESTE}><CalendarCog size={18} aria-hidden="true" />Sa réservation</button>}
        {a.client && <button type="button" onClick={() => aller(`appel=${a.id}&voir=client`)} style={GESTE}><IdCard size={18} aria-hidden="true" />Voir la fiche</button>}
      </div>
    </section>
  );
}
