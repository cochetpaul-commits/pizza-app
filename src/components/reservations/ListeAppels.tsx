"use client";

import React, { useCallback, useEffect, useRef, useState, type CSSProperties } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, Check, Phone, PhoneIncoming, PhoneMissed, UserPlus } from "lucide-react";
import { BON, BORD_LIGNE, BTN, CADRE, INFO, INTERTITRE, MAUVAIS, MUTED, SOMBRE, alpha, filtre, h1, messageEtat, pastille } from "@/components/ui/charte";
import { EtatVide } from "@/components/ui/EtatVide";
import { useBureau } from "@/hooks/useBureau";
import { useEtablissement } from "@/lib/EtablissementContext";
import { useProfile } from "@/lib/ProfileContext";
import { fetchApi } from "@/lib/fetchApi";
import { relireAppels, useAppels } from "@/lib/appelsEcran";
import { maintenantParis } from "@/lib/reservationsPublic";
import type { AppelVu, ReponseAppels, Situation } from "@/lib/reservationsAppels";
import { QuiAppelle, libelleAppel, nomAppel } from "@/components/reservations/QuiAppelle";
import { reglageCahier } from "@/lib/parametres";
import { AlerteAppareil } from "@/components/reservations/AlerteAppareil";

/** Les appels reçus depuis quatorze jours, et ceux qu'il reste à rappeler (25/12/2026) */
const COULEUR: Record<Situation, string> = { sonne: BON, en_ligne: BON, repondu: MUTED, manque: MAUVAIS };
const GESTE: CSSProperties = { ...BTN, minHeight: 44, boxSizing: "border-box", padding: "0 14px", display: "inline-flex", alignItems: "center", gap: 7, textDecoration: "none" };
const jourTitre = (jour: string) => new Date(`${jour}T12:00:00`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });

export function ListeAppels() {
  const { current: etab, isGroupView } = useEtablissement(), { role } = useProfile(), bureau = useBureau(), router = useRouter(), etabId = isGroupView ? null : etab?.id ?? null;
  const [lu, setLu] = useState<{ etabId: string; r: ReponseAppels | null } | null>(null);
  const [seuls, setSeuls] = useState(false), [erreur, setErreur] = useState<string | null>(null), [occupe, setOccupe] = useState<string | null>(null);
  // Un nouvel appel vu par le bandeau, ou un appel réglé sur un autre poste, fait relire la liste
  const { reponse } = useAppels(), signe = `${reponse?.aRappeler ?? ""}/${(reponse?.appels ?? []).map((a) => `${a.id}${a.situation}`).join()}`;

  const demande = useRef(0);
  const lire = useCallback(async () => {
    if (!etabId) return;
    const n = ++demande.current;
    const res = await fetchApi("/api/reservations/appels?recents=1", { headers: { "x-etablissement-id": etabId } }).catch(() => null);
    const r = res && res.ok ? ((await res.json().catch(() => null)) as ReponseAppels | null) : null;
    if (n !== demande.current) return;
    setLu((avant) => ({ etabId, r: r ?? (avant?.etabId === etabId ? avant.r : null) }));
    setErreur(r ? null : "Les appels n'ont pas pu être lus. Vérifiez la connexion.");
  }, [etabId]);
  useEffect(() => { const t = window.setTimeout(() => { void lire(); }, 0); return () => window.clearTimeout(t); }, [lire, signe]);

  const regler = async (a: AppelVu, regle: boolean) => {
    if (!etabId) return;
    setOccupe(a.id);
    const res = await fetchApi("/api/reservations/appels", { method: "POST", headers: { "Content-Type": "application/json", "x-etablissement-id": etabId }, body: JSON.stringify({ ids: a.ids, regle }) }).catch(() => null);
    if (res?.ok) { await lire(); relireAppels(); } else setErreur(((await res?.json().catch(() => null)) as { error?: string } | null)?.error ?? "Connexion perdue : l'appel n'est pas noté.");
    setOccupe(null);
  };

  const r = lu && lu.etabId === etabId ? lu.r : null, tous = r?.appels ?? [], reste = tous.filter((a) => a.aRappeler).length, vus = seuls ? tous.filter((a) => a.aRappeler) : tous;
  const parJour = new Map<string, { a: AppelVu; heure: string }[]>();
  for (const a of vus) { const p = maintenantParis(new Date(a.sonneLe)); parJour.set(p.jour, [...(parJour.get(p.jour) ?? []), { a, heure: p.heure }]); }
  return (
    <div style={{ maxWidth: 900, margin: "0 auto", padding: bureau ? "20px 20px 60px" : "12px 10px 60px", display: "grid", gap: 14, gridTemplateColumns: "minmax(0, 1fr)" }}>
      <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 12 }}>
        <Link href="/reservations" aria-label="Revenir au cahier" title="Revenir au cahier" style={{ ...GESTE, width: 44, padding: 0, justifyContent: "center" }}><ArrowLeft size={20} aria-hidden="true" /></Link>
        <h1 style={h1(bureau)}>Appels</h1>
      </div>
      {erreur && <div role="alert" style={messageEtat(MAUVAIS)}>{erreur}</div>}
      {!etabId ? <EtatVide titre="Choisissez un établissement" texte="Les appels se lisent restaurant par restaurant." />
        : !r ? !erreur && <p role="status" style={{ color: MUTED, fontSize: 14 }}>Lecture des appels…</p>
        : !r.configure ? <EtatVide titre="Téléphone pas encore branché" texte="Une fois Ubefone relié au cahier, les appels reçus s'affichent ici." action={role && role !== "equipier" ? <Link href={reglageCahier("telephone")} style={GESTE}>Ouvrir les réglages</Link> : undefined} />
        : <>
          {role && role !== "equipier" && <AlerteAppareil etabId={etabId} />}
          <div role="group" aria-label="Filtrer les appels" style={{ display: "flex", gap: 6 }}>
            <button type="button" aria-pressed={!seuls} style={{ ...filtre(!seuls), minHeight: 44, padding: "0 16px" }} onClick={() => setSeuls(false)}>Tous</button>
            <button type="button" aria-pressed={seuls} style={{ ...filtre(seuls), minHeight: 44, padding: "0 16px" }} onClick={() => setSeuls(true)}>À rappeler{reste > 0 && ` (${reste})`}</button>
          </div>
          {vus.length === 0 && <EtatVide titre={seuls ? "Personne à rappeler" : "Aucun appel depuis quatorze jours"} />}
          {[...parJour].map(([jour, l]) => (
            <section key={jour} aria-label={jourTitre(jour)}>
              <h2 style={{ ...INTERTITRE, margin: "0 0 6px 4px", fontFamily: "inherit" }}>{jourTitre(jour)}</h2>
              <ul style={{ ...CADRE, listStyle: "none", margin: 0, padding: 0 }}>
                {l.map(({ a, heure }, i) => {
                  const c = a.essai && a.finiLe ? MUTED : COULEUR[a.situation], P = a.situation === "manque" && !a.essai ? PhoneMissed : a.situation === "sonne" ? PhoneIncoming : Phone, qui = nomAppel(a) ?? "ce numéro";
                  return (
                    <li key={a.id} style={{ display: "flex", flexWrap: "wrap", gap: "8px 12px", alignItems: "center", padding: "10px 12px", borderTop: i ? `1px solid ${BORD_LIGNE}` : undefined, background: a.aRappeler ? alpha(MAUVAIS, 0.05) : undefined }}>
                      <span aria-hidden="true" style={{ width: 36, height: 36, borderRadius: 12, flex: "none", display: "grid", placeItems: "center", background: alpha(c, 0.13), color: c }}><P size={18} /></span>
                      <div style={{ flex: "1 1 220px", minWidth: 0, display: "grid", gap: 4 }}>
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", fontSize: 13, color: MUTED }}><b style={{ color: SOMBRE, fontVariantNumeric: "tabular-nums" }}>{heure}</b><span style={{ color: c, fontWeight: 600 }}>{libelleAppel(a)}</span>{a.regle && <span style={pastille(INFO)}>Rappelé</span>}</div>
                        <QuiAppelle appel={a} niveaux={r.niveaux} />
                      </div>
                      {a.telephone && (
                        <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                          <a href={`tel:${a.telephone}`} aria-label={`Appeler ${qui}`} title="Appeler" style={GESTE}><Phone size={17} aria-hidden="true" />{a.aRappeler && "Rappeler"}</a>
                          <button type="button" aria-label={`Nouvelle réservation pour ${qui}`} title="Nouvelle réservation" onClick={() => router.push(`/reservations?appel=${a.id}`)} style={GESTE}><UserPlus size={17} aria-hidden="true" /></button>
                          {a.situation === "manque" && (a.aRappeler || a.regle) && <button type="button" disabled={occupe === a.id} aria-pressed={a.regle} onClick={() => void regler(a, !a.regle)} style={{ ...GESTE, ...(a.regle ? { background: alpha(INFO, 0.1) } : {}) }}><Check size={17} aria-hidden="true" />{a.regle ? "Rappelé" : "C'est fait"}</button>}
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}
        </>}
    </div>
  );
}
