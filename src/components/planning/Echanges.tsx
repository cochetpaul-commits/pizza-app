"use client";

import { useCallback, useEffect, useState } from "react";
import { fetchApi } from "@/lib/fetchApi";
import { ACCENT, ATTENTION, BON, BORD, BTN, CADRE, CHAMP, FAIBLE, INTERTITRE, MAUVAIS, MUTED, OSWALD, SOMBRE, filtre, pastille } from "@/components/ui/charte";
import { LIBELLE_STATUT, phraseService, type StatutEchange } from "@/lib/planning/echanges";

/**
 * Échange de services (22/12/2026). Côté salarié : proposer un de ses services à un collègue (le céder, ou
 * l'échanger contre un des siens), répondre aux demandes reçues, suivre celles envoyées. Côté responsable :
 * valider ou refuser. Les services ne changent de personne qu'à la validation du responsable.
 */
type Service = { id: string; date: string; debut: string; fin: string; etiquette?: string | null };
export type EchangeVu = {
  id: string; statut: StatutEchange; message: string | null; refuse_par: string | null; motif: string | null; decide_par: string | null;
  demandeur: { id: string; nom: string }; cible: { id: string; nom: string }; service: Service | null; retour: Service | null; avec_retour: boolean;
  soucis?: string[]; gerable?: boolean;
};
type Collegue = { id: string; nom: string; equipe: string | null; meme_equipe: boolean; empechement: string | null; services: Service[] };

const dire = (s: Service | null) => (s ? phraseService({ date: s.date, heure_debut: s.debut, heure_fin: s.fin }) : "service supprimé");
const COULEUR: Record<StatutEchange, string> = { propose: ATTENTION, accepte: ATTENTION, valide: BON, refuse: MAUVAIS, annule: FAIBLE };
const BTN_PLEIN = (couleur: string) => ({ ...BTN, background: couleur, borderColor: couleur, color: "#fff", fontWeight: 600 });
async function envoyer(corps: Record<string, unknown>): Promise<string | null> {
  try {
    const r = await fetchApi("/api/planning/echanges", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps) });
    if (r.ok) return null;
    const d = (await r.json().catch(() => ({}))) as { error?: string };
    return d.error ?? "La demande n'a pas pu être enregistrée.";
  } catch { return "Pas de connexion : rien n'a été enregistré."; }
}

/** Les demandes du salarié connecté */
export function useMesEchanges() {
  const [recus, setRecus] = useState<EchangeVu[]>([]);
  const [envoyes, setEnvoyes] = useState<EchangeVu[]>([]);
  const charger = useCallback(async () => {
    const d = (await fetchApi("/api/planning/echanges").then((r) => (r.ok ? r.json() : null)).catch(() => null)) as { recus?: EchangeVu[]; envoyes?: EchangeVu[] } | null;
    setRecus(d?.recus ?? []); setEnvoyes(d?.envoyes ?? []);
  }, []);
  useEffect(() => { (async () => { await charger(); })(); }, [charger]);
  return { recus, envoyes, charger };
}

/** Formulaire ouvert sous un service : à qui le proposer, et contre quoi */
export function ProposerEchange({ shiftId, onFerme, onEnvoye }: { shiftId: string; onFerme: () => void; onEnvoye: () => void | Promise<void> }) {
  const [collegues, setCollegues] = useState<Collegue[] | null>(null);
  const [cible, setCible] = useState("");
  const [mode, setMode] = useState<"ceder" | "echanger">("ceder");
  const [retour, setRetour] = useState("");
  const [message, setMessage] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  useEffect(() => {
    let vivant = true;
    (async () => {
      try {
        const r = await fetchApi(`/api/planning/echanges?pour=${shiftId}`);
        const d = (await r.json().catch(() => ({}))) as { collegues?: Collegue[]; error?: string };
        if (!vivant) return;
        if (!r.ok) { setErreur(d.error ?? "Les collègues n'ont pas pu être chargés."); setCollegues([]); } else setCollegues(d.collegues ?? []);
      } catch { if (vivant) { setErreur("Pas de connexion."); setCollegues([]); } }
    })();
    return () => { vivant = false; };
  }, [shiftId]);
  const choisi = collegues?.find((c) => c.id === cible);
  const pret = !!choisi && (mode === "ceder" ? !choisi.empechement : !!retour);
  const valider = async () => {
    if (!pret) return;
    setOccupe(true); setErreur(null);
    const non = await envoyer({ action: "proposer", shift_id: shiftId, cible_id: cible, shift_retour_id: mode === "echanger" ? retour : null, message });
    setOccupe(false);
    if (non) setErreur(non); else await onEnvoye();
  };
  const champ = { ...CHAMP, width: "100%", boxSizing: "border-box" as const };
  return (
    <div style={{ background: "#fff", border: `1px solid ${BORD}`, borderRadius: 14, padding: 14, display: "grid", gap: 10 }}>
      <div style={INTERTITRE}>Proposer ce service à un collègue</div>
      {collegues === null ? <p style={{ margin: 0, color: MUTED, fontSize: 13.5 }}>Chargement des collègues…</p> : collegues.length === 0 && !erreur ? <p style={{ margin: 0, color: MUTED, fontSize: 13.5 }}>Aucun collègue avec un compte dans cet établissement.</p> : collegues.length > 0 && (
        <>
          <select aria-label="Collègue" value={cible} onChange={(e) => { setCible(e.target.value); setRetour(""); }} style={champ}>
            <option value="">Choisir un collègue…</option>
            {collegues.map((c) => <option key={c.id} value={c.id}>{c.nom}{c.equipe && !c.meme_equipe ? ` (${c.equipe})` : ""}</option>)}
          </select>
          {choisi && (
            <>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button type="button" style={filtre(mode === "ceder")} onClick={() => setMode("ceder")}>Je lui cède mon service</button>
                <button type="button" style={filtre(mode === "echanger")} onClick={() => setMode("echanger")}>J&apos;échange contre un des siens</button>
              </div>
              {mode === "ceder" && choisi.empechement && <p style={{ margin: 0, fontSize: 13, color: MAUVAIS }}>{choisi.nom} ne peut pas le prendre : {choisi.empechement}. Propose-lui plutôt un échange.</p>}
              {mode === "echanger" && (choisi.services.length === 0
                ? <p style={{ margin: 0, fontSize: 13, color: MUTED }}>{choisi.nom} n&apos;a aucun service publié dans les quinze jours.</p>
                : (
                  <select aria-label="Service demandé en échange" value={retour} onChange={(e) => setRetour(e.target.value)} style={champ}>
                    <option value="">Choisir son service…</option>
                    {choisi.services.map((s) => <option key={s.id} value={s.id}>{dire(s)}{s.etiquette ? ` · ${s.etiquette}` : ""}</option>)}
                  </select>
                ))}
              <input aria-label="Message" value={message} onChange={(e) => setMessage(e.target.value.slice(0, 200))} placeholder="Un mot pour ton collègue (facultatif)" style={champ} />
            </>
          )}
        </>
      )}
      {erreur && <p role="alert" style={{ margin: 0, fontSize: 13, color: MAUVAIS }}>{erreur}</p>}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <button type="button" style={{ ...BTN_PLEIN(ACCENT), opacity: pret && !occupe ? 1 : 0.45 }} disabled={!pret || occupe} onClick={valider}>{occupe ? "Envoi…" : "Envoyer la demande"}</button>
        <button type="button" style={BTN} onClick={onFerme}>Annuler</button>
      </div>
      <p style={{ margin: 0, fontSize: 12, color: MUTED, lineHeight: 1.5 }}>Ton collègue doit accepter, puis un responsable valide. Tant que ce n&apos;est pas validé, le service reste le tien.</p>
    </div>
  );
}

function Carte({ e, titre, detail, actions }: { e: EchangeVu; titre: string; detail?: string | null; actions?: React.ReactNode }) {
  return (
    <div style={{ padding: "11px 14px 11px 20px", boxShadow: `inset 6px 0 0 ${COULEUR[e.statut]}`, display: "grid", gap: 6, borderTop: `1px solid ${BORD}`, minWidth: 0 }}>
      <div style={{ display: "flex", gap: 8, alignItems: "baseline", flexWrap: "wrap", justifyContent: "space-between" }}>
        <span style={{ fontSize: 14, fontWeight: 600, minWidth: 0 }}>{titre}</span>
        <span style={pastille(COULEUR[e.statut])}>{e.statut === "refuse" ? `Refusé par ${e.refuse_par === "responsable" ? "le responsable" : "le collègue"}` : LIBELLE_STATUT[e.statut]}</span>
      </div>
      <div style={{ fontSize: 13.5, lineHeight: 1.5 }}>{dire(e.service)}{e.service?.etiquette ? ` · ${e.service.etiquette}` : ""}{e.avec_retour ? <><br /><span style={{ color: MUTED }}>contre</span> {dire(e.retour)}{e.retour?.etiquette ? ` · ${e.retour.etiquette}` : ""}</> : null}</div>
      {e.message && <div style={{ fontSize: 13, color: MUTED, overflowWrap: "anywhere" }}>« {e.message} »</div>}
      {detail && <div style={{ fontSize: 12.5, color: MUTED }}>{detail}</div>}
      {actions && <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>{actions}</div>}
    </div>
  );
}

/** Bloc de « Mon planning » : demandes reçues et envoyées */
export function MesEchanges({ recus, envoyes, onChange }: { recus: EchangeVu[]; envoyes: EchangeVu[]; onChange: () => void | Promise<void> }) {
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  if (recus.length === 0 && envoyes.length === 0) return null;
  const agir = async (corps: Record<string, unknown>) => {
    setOccupe(true); setErreur(null);
    const non = await envoyer(corps);
    if (non) setErreur(non);
    await onChange();
    setOccupe(false);
  };
  const motif = (e: EchangeVu) => (e.statut === "refuse" && e.motif ? `Motif : ${e.motif}` : e.statut === "valide" ? "Les plannings sont à jour." : null);
  return (
    <section aria-label="Échanges de services" style={CADRE}>
      <div style={{ padding: "11px 14px", fontFamily: OSWALD, fontWeight: 700, fontSize: 15, textTransform: "uppercase", letterSpacing: "0.04em", color: SOMBRE }}>Échanges de services</div>
      {erreur && <p role="alert" style={{ margin: 0, padding: "0 14px 10px", fontSize: 13, color: MAUVAIS }}>{erreur}</p>}
      {recus.map((e) => (
        <Carte key={`r${e.id}`} e={e} titre={e.avec_retour ? `${e.demandeur.nom} te propose un échange` : `${e.demandeur.nom} te propose son service`} detail={motif(e)}
          actions={e.statut === "propose" ? <>
            <button type="button" style={BTN_PLEIN(BON)} disabled={occupe} onClick={() => agir({ action: "repondre", id: e.id, accepte: true })}>Accepter</button>
            <button type="button" style={{ ...BTN, color: MAUVAIS }} disabled={occupe} onClick={() => agir({ action: "repondre", id: e.id, accepte: false })}>Refuser</button>
          </> : e.statut === "accepte" ? <button type="button" style={{ ...BTN, color: MAUVAIS }} disabled={occupe} onClick={() => agir({ action: "repondre", id: e.id, accepte: false })}>Finalement refuser</button> : undefined} />
      ))}
      {envoyes.map((e) => (
        <Carte key={`e${e.id}`} e={e} titre={e.avec_retour ? `Échange proposé à ${e.cible.nom}` : `Service proposé à ${e.cible.nom}`} detail={motif(e)}
          actions={e.statut === "propose" || e.statut === "accepte" ? <button type="button" style={BTN} disabled={occupe} onClick={() => agir({ action: "annuler", id: e.id })}>Annuler ma demande</button> : undefined} />
      ))}
    </section>
  );
}

/** Bloc du planning des responsables : échanges acceptés à valider, et ceux qui attendent encore le collègue */
export function EchangesAValider({ etablissementId, onValide }: { etablissementId: string; onValide: () => void | Promise<void> }) {
  const [liste, setListe] = useState<EchangeVu[]>([]);
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [refus, setRefus] = useState<{ id: string; motif: string } | null>(null);
  const charger = useCallback(async () => {
    const d = (await fetchApi(`/api/planning/echanges?etab=${etablissementId}`).then((r) => (r.ok ? r.json() : null)).catch(() => null)) as { echanges?: EchangeVu[] } | null;
    setListe(d?.echanges ?? []);
  }, [etablissementId]);
  useEffect(() => { (async () => { await charger(); })(); }, [charger]);
  if (liste.length === 0) return null;
  const decider = async (id: string, valide: boolean, motif?: string) => {
    setOccupe(true); setErreur(null);
    const non = await envoyer({ action: "decider", id, valide, motif });
    if (non) setErreur(non); else { setRefus(null); if (valide) await onValide(); }
    await charger();
    setOccupe(false);
  };
  const aValider = liste.filter((e) => e.statut === "accepte").length;
  return (
    <section aria-label="Échanges de services" style={CADRE}>
      <div style={{ padding: "11px 14px", display: "flex", gap: 8, alignItems: "baseline", flexWrap: "wrap" }}>
        <span style={{ fontFamily: OSWALD, fontWeight: 700, fontSize: 15, textTransform: "uppercase", letterSpacing: "0.04em", color: SOMBRE }}>Échanges de services</span>
        <span style={{ fontSize: 12.5, color: MUTED }}>{aValider > 0 ? `${aValider} à valider` : "en attente de la réponse du collègue"}</span>
      </div>
      {erreur && <p role="alert" style={{ margin: 0, padding: "0 14px 10px", fontSize: 13, color: MAUVAIS }}>{erreur}</p>}
      {liste.map((e) => (
        <Carte key={e.id} e={e} titre={e.avec_retour ? `${e.demandeur.nom} et ${e.cible.nom} échangent` : `${e.demandeur.nom} cède son service à ${e.cible.nom}`}
          detail={(e.soucis ?? []).length > 0 ? `À vérifier : ${(e.soucis ?? []).join(" ; ")}` : e.gerable === false ? "Équipe que tu ne gères pas : lecture seule." : null}
          actions={e.gerable === false ? undefined : refus?.id === e.id ? <>
            <input aria-label="Motif du refus" value={refus.motif} onChange={(ev) => setRefus({ id: e.id, motif: ev.target.value.slice(0, 200) })} placeholder="Motif (facultatif)" style={{ ...CHAMP, flex: "1 1 180px", minWidth: 0, boxSizing: "border-box" }} />
            <button type="button" style={BTN_PLEIN(MAUVAIS)} disabled={occupe} onClick={() => decider(e.id, false, refus.motif)}>Confirmer le refus</button>
            <button type="button" style={BTN} onClick={() => setRefus(null)}>Retour</button>
          </> : <>
            {e.statut === "accepte" && <button type="button" style={{ ...BTN_PLEIN(BON), opacity: (e.soucis ?? []).length ? 0.45 : 1 }} disabled={occupe || (e.soucis ?? []).length > 0} onClick={() => decider(e.id, true)}>Valider l&apos;échange</button>}
            <button type="button" style={{ ...BTN, color: MAUVAIS }} disabled={occupe} onClick={() => setRefus({ id: e.id, motif: "" })}>Refuser</button>
          </>} />
      ))}
    </section>
  );
}
