"use client";

import { ActiverNotifications } from "@/components/ActiverNotifications";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { fetchApi } from "@/lib/fetchApi";
import { useBureau } from "@/hooks/useBureau";
import { useReglageDemande } from "@/hooks/useReglageDemande";
import { Tuile } from "@/components/ui/Tuile";
import { EtatVide } from "@/components/ui/EtatVide";
import { MesIndisponibilites } from "@/components/planning/MesIndisponibilites";
import { MesEchanges, ProposerEchange, useMesEchanges } from "@/components/planning/Echanges";
import { CartePointage, type PointageTablette } from "@/components/tablette/AccueilTablette";
import { ACCENT, BORD, BTN, CADRE, FAIBLE, MAUVAIS, MUTED, OSWALD, SOMBRE, BON, filtre, h1, pastille } from "@/components/ui/charte";
import { fonce, teinte } from "@/lib/planning/affichage";
import { libelleAbsence } from "@/lib/planning/absences";
import { ajouterJours, formatDuree, jourSemaine, joursSemaine, lundiDe, numeroSemaine, seChevauchent } from "@/lib/planning/semaine";

/**
 * Mon planning (18/12/2026) : la semaine du salarié connecté, telle qu'elle a été publiée.
 * Ses shifts, ses absences, et qui travaille en même temps que lui. Les brouillons n'y figurent jamais.
 */

type Shift = { id: string; date: string; debut: string; fin: string; pause: number; heures: number; note: string | null; etablissement: string; etiquette: { nom: string; couleur: string } | null };
type Collegue = { date: string; etablissement: string; prenom: string; debut: string; fin: string; etiquette: string | null };
type Absence = { id: string; type: string; date_debut: string; date_fin: string; statut: string };
type Donnees = { prenom: string; fiche?: { id: string; etablissement_id: string | null }; lundi: string; contratHeures: number | null; plusieursEtablissements: boolean; shifts: Shift[]; collegues: Collegue[]; absences: Absence[]; notes?: { date: string; texte: string }[] };

const JOURS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const COULEUR_DEFAUT = "#6667AB";
const sansEmoji = (s: string) => s.replace(/[\p{Extended_Pictographic}\uFE0F]/gu, "").trim();
const jourMois = (d: string) => `${Number(d.slice(8, 10))} ${MOIS[Number(d.slice(5, 7)) - 1]}`;
function aujourdhui(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
function lundiInitial(): string {
  try {
    const v = typeof window === "undefined" ? null : new URLSearchParams(window.location.search).get("semaine");
    if (v && /^\d{4}-\d{2}-\d{2}$/.test(v)) return lundiDe(v);
  } catch { /* adresse illisible : semaine en cours */ }
  return lundiDe(aujourdhui());
}

/** Position du téléphone, ou la raison pour laquelle on ne l'a pas (18/12/2026) */
function maPosition(): Promise<{ lat: number; lng: number; precision: number } | { erreur: string }> {
  return new Promise((ok) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) return ok({ erreur: "Ce téléphone ne donne pas sa position : pointe sur la tablette du restaurant." });
    navigator.geolocation.getCurrentPosition(
      (p) => ok({ lat: p.coords.latitude, lng: p.coords.longitude, precision: p.coords.accuracy }),
      (e) => ok({ erreur: e.code === 1 ? "Autorise la position pour ce site dans les réglages du téléphone, puis réessaie." : "Ta position n'a pas pu être lue. Réessaie dehors ou près d'une fenêtre." }),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 },
    );
  });
}

type EtatPointageApi = { disponible?: boolean; action?: "arrivee" | "depart" | null; message?: string; shift?: PointageTablette["shift"]; error?: string; pointe?: string; heure?: string; commentaireRequis?: boolean };

/** Pointage depuis le téléphone du salarié, avec contrôle de position. Absent tant que le responsable n'a pas enregistré la position du restaurant. */
function PointageTelephone() {
  const [etat, setEtat] = useState<EtatPointageApi | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<string | null>(null);
  const charger = useCallback(async () => {
    const d = await fetchApi("/api/pointage").then((r) => (r.ok ? r.json() : null)).catch(() => null);
    setEtat(d as EtatPointageApi | null);
  }, []);
  useEffect(() => { (async () => { await charger(); })(); }, [charger]);
  const pointer = async (commentaire?: string) => {
    if (!etat?.action) return;
    setOccupe(true); setErreur(null); setConfirmation(null);
    const pos = await maPosition();
    if ("erreur" in pos) { setErreur(pos.erreur); setOccupe(false); return; }
    try {
      const r = await fetchApi("/api/pointage", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: etat.action, commentaire, ...pos }) });
      const d = (await r.json().catch(() => ({}))) as EtatPointageApi;
      if (!r.ok) setErreur(d.error ?? "Le pointage n'a pas été enregistré. Réessaie.");
      else setConfirmation(d.pointe === "depart" ? `Départ enregistré à ${d.heure}. Bonne fin de journée.` : `Arrivée enregistrée à ${d.heure}. Bon service.`);
      if (d.disponible != null) setEtat(d); else await charger();
    } catch { setErreur("Pas de connexion : le pointage n'a pas été enregistré."); }
    setOccupe(false);
  };
  if (!etat?.disponible) return null;
  return <CartePointage p={{ action: etat.action ?? null, message: etat.message ?? "", shift: etat.shift ?? null, occupe, erreur, confirmation, onPointer: pointer, commentaireRequis: etat.commentaireRequis }} />;
}

export function MonPlanning() {
  const bureau = useBureau();
  const [lundi, setLundi] = useState(lundiInitial);
  const [donnees, setDonnees] = useState<Donnees | null>(null);
  const [charge, setCharge] = useState<string | null>(null);
  const [etat, setEtat] = useState<"ok" | "sans_fiche" | "erreur">("ok");

  const charger = useCallback(async () => {
    try {
      const r = await fetchApi(`/api/planning/moi?lundi=${lundi}`);
      if (r.status === 404) { setEtat("sans_fiche"); setDonnees(null); }
      else if (!r.ok) { setEtat("erreur"); setDonnees(null); }
      else { setDonnees((await r.json()) as Donnees); setEtat("ok"); }
    } catch { setEtat("erreur"); setDonnees(null); }
    setCharge(lundi);
  }, [lundi]);
  useEffect(() => { (async () => { await charger(); })(); }, [charger]);

  // Échanges de services : demandes reçues et envoyées, et le service pour lequel le formulaire est ouvert
  const echanges = useMesEchanges();
  const [proposer, setProposer] = useState<string | null>(null);
  const enEchange = new Set([...echanges.recus, ...echanges.envoyes].filter((e) => e.statut === "propose" || e.statut === "accepte").flatMap((e) => [e.service?.id, e.retour?.id]).filter(Boolean) as string[]);

  const chargement = charge !== lundi;

  // Paramètres : `?reglage=indisponibilites` fait défiler jusqu'aux indisponibilités, dès que la fiche du salarié est connue
  const indisposDemandees = useReglageDemande("indisponibilites").aOuvrir;
  const indisposVisibles = Boolean(donnees?.fiche?.etablissement_id);
  const indisposMontrees = useRef(false);
  useEffect(() => {
    if (!indisposDemandees || !indisposVisibles || indisposMontrees.current) return;
    indisposMontrees.current = true;
    document.getElementById("reglage-indisponibilites")?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [indisposDemandees, indisposVisibles]);
  const jours = useMemo(() => joursSemaine(lundi), [lundi]);
  const ceJour = aujourdhui();
  const cetteSemaine = lundi === lundiDe(ceJour);
  const shifts = donnees?.shifts ?? [];
  const total = shifts.reduce((t, s) => t + s.heures, 0);
  const joursTravailles = new Set(shifts.map((s) => s.date)).size;
  const prochain = shifts.find((s) => s.date > ceJour || (s.date === ceJour && s.fin > new Date().toTimeString().slice(0, 5)));

  const carte = (s: Shift) => {
    const couleur = s.etiquette?.couleur ?? COULEUR_DEFAUT;
    const avec = (donnees?.collegues ?? []).filter((c) => c.date === s.date && c.etablissement === s.etablissement && seChevauchent({ heure_debut: c.debut, heure_fin: c.fin }, { heure_debut: s.debut, heure_fin: s.fin }));
    const prenoms = [...new Set(avec.map((c) => c.prenom))].sort((a, b) => a.localeCompare(b, "fr"));
    return (
      <div key={s.id} style={{ display: "grid", gap: 9, borderRadius: 18, padding: "13px 14px 13px 20px", background: teinte(couleur, 0.22), boxShadow: `inset 6px 0 0 ${couleur}`, minWidth: 0 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <span style={{ background: "#fff", borderRadius: 8, padding: "3px 9px", fontSize: 16, fontWeight: 700, whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>{s.debut} – {s.fin}</span>
          <span style={{ fontSize: 13, color: MUTED, whiteSpace: "nowrap" }}>{formatDuree(s.heures)}{s.pause > 0 ? ` · pause ${s.pause} min` : ""}</span>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          {s.etiquette && <span style={{ background: fonce(couleur), color: "#fff", borderRadius: 14, padding: "4px 12px", fontSize: 13, fontWeight: 600 }}>{sansEmoji(s.etiquette.nom)}</span>}
          {donnees?.plusieursEtablissements && <span style={{ fontSize: 13, fontWeight: 600 }}>{s.etablissement}</span>}
          {s.fin < s.debut && <span style={{ fontSize: 12, color: MUTED }}>se termine le lendemain</span>}
        </div>
        {s.note && <div style={{ fontSize: 13, lineHeight: 1.45 }}>{s.note}</div>}
        {prenoms.length > 0 && <div style={{ fontSize: 12.5, color: MUTED, lineHeight: 1.45 }}>Avec {prenoms.join(", ")}</div>}
        {(s.date > ceJour || (s.date === ceJour && s.debut > new Date().toTimeString().slice(0, 5))) && (enEchange.has(s.id)
          ? <div style={{ fontSize: 12.5, fontWeight: 600, color: MUTED }}>Échange en cours pour ce service</div>
          : proposer === s.id
            ? <ProposerEchange shiftId={s.id} onFerme={() => setProposer(null)} onEnvoye={async () => { setProposer(null); await echanges.charger(); }} />
            : <div><button type="button" style={{ ...BTN, fontSize: 13, padding: "5px 12px" }} onClick={() => setProposer(s.id)}>Proposer un échange</button></div>)}
      </div>
    );
  };

  return (
    <div style={{ maxWidth: 900, margin: "0 auto", padding: bureau ? "18px 28px 40px" : "12px 14px 32px", display: "grid", gap: bureau ? 16 : 12 }}>
      <div>
        <h1 style={h1(bureau)}>Mon planning</h1>
        <p style={{ margin: "2px 0 0", fontSize: 13, color: MUTED }}>Semaine {numeroSemaine(lundi)} · du {jourMois(lundi)} au {jourMois(ajouterJours(lundi, 6))} {ajouterJours(lundi, 6).slice(0, 4)}</p>
      </div>

      <ActiverNotifications />
      <PointageTelephone />

      <MesEchanges recus={echanges.recus} envoyes={echanges.envoyes} onChange={async () => { await Promise.all([echanges.charger(), charger()]); }} />

      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <button type="button" style={BTN} onClick={() => setLundi(ajouterJours(lundi, -7))} aria-label="Semaine précédente">‹</button>
        <button type="button" style={filtre(cetteSemaine)} onClick={() => setLundi(lundiDe(ceJour))}>{cetteSemaine ? "Cette semaine" : "Revenir à cette semaine"}</button>
        <button type="button" style={BTN} onClick={() => setLundi(ajouterJours(lundi, 7))} aria-label="Semaine suivante">›</button>
        <span style={{ flex: 1 }} />
        <Link href="/mes-conges" style={{ ...BTN, textDecoration: "none", color: SOMBRE }}>Mes congés</Link>
      </div>

      {chargement ? <p style={{ textAlign: "center", color: MUTED, padding: 30 }}>Chargement de ta semaine…</p>
        : etat === "sans_fiche" ? <div style={CADRE}><EtatVide titre="Aucune fiche employé liée à ce compte" texte="Ton planning s'affichera ici dès que ton compte sera relié à ta fiche. Demande à un responsable de le faire dans Équipe." /></div>
        : etat === "erreur" || !donnees ? <div style={{ ...CADRE, boxShadow: `inset 6px 0 0 ${MAUVAIS}`, padding: "12px 14px 12px 20px", fontSize: 14 }}>Ton planning n&apos;a pas pu être chargé. <button type="button" onClick={() => { setCharge(null); void charger(); }} style={{ border: "none", background: "none", color: ACCENT, fontWeight: 700, cursor: "pointer", fontFamily: "inherit", fontSize: 14, padding: 0 }}>Réessayer</button></div>
        : (
          <>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: bureau ? 12 : 8 }}>
              <Tuile libelle="Heures de la semaine" valeur={formatDuree(total)} sous={donnees.contratHeures != null ? `pour un contrat de ${formatDuree(donnees.contratHeures)}` : undefined} couleur={SOMBRE} compacte={!bureau} />
              <Tuile libelle="Jours travaillés" valeur={joursTravailles} sous={prochain ? `prochain shift ${prochain.date === ceJour ? "aujourd'hui" : JOURS[jourSemaine(prochain.date)]} à ${prochain.debut}` : shifts.length > 0 ? "semaine terminée" : undefined} couleur={SOMBRE} compacte={!bureau} />
            </div>

            {shifts.length === 0 && donnees.absences.length === 0 && (donnees.notes ?? []).length === 0
              ? <div style={CADRE}><EtatVide titre="Pas de planning publié pour cette semaine" texte="Tu recevras une notification dès que ton responsable l'aura publié." /></div>
              : (
                <div style={{ display: "grid", gap: 10 }}>
                  {jours.map((j) => {
                    const duJour = shifts.filter((s) => s.date === j);
                    const absence = donnees.absences.find((a) => a.date_debut <= j && a.date_fin >= j);
                    const estAujourdhui = j === ceJour;
                    return (
                      <section key={j} aria-label={`${JOURS[jourSemaine(j)]} ${jourMois(j)}`} style={{ display: "grid", gridTemplateColumns: bureau ? "150px minmax(0, 1fr)" : "minmax(0, 1fr)", gap: bureau ? 12 : 6, alignItems: "start" }}>
                        <div style={{ display: "flex", alignItems: "baseline", gap: 8, paddingTop: bureau ? 12 : 4 }}>
                          <span style={{ fontFamily: OSWALD, fontWeight: 700, fontSize: 15, textTransform: "uppercase", letterSpacing: "0.04em", color: duJour.length || absence ? SOMBRE : FAIBLE }}>{JOURS[jourSemaine(j)]} {Number(j.slice(8, 10))}</span>
                          {estAujourdhui && <span style={pastille(BON)}>Aujourd&apos;hui</span>}
                        </div>
                        <div style={{ display: "grid", gap: 8, minWidth: 0 }}>
                          {(donnees.notes ?? []).filter((n) => n.date === j).map((n, k) => (
                            <div key={k} role="note" style={{ borderRadius: 12, padding: "9px 12px", fontSize: 13.5, lineHeight: 1.45, background: "#faf7f1", border: `1px solid ${BORD}`, overflowWrap: "anywhere" }}><span style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase", letterSpacing: "0.06em", color: MUTED, marginRight: 6 }}>Note</span>{n.texte}</div>
                          ))}
                          {absence && (
                            <div style={{ borderRadius: 18, padding: "13px 14px 13px 20px", fontSize: 14.5, fontWeight: 600, color: MUTED, background: absence.statut === "valide" ? "repeating-linear-gradient(135deg, #f7f3ec 0 10px, #ece6db 10px 20px)" : "#faf7f1", border: "1px dashed #cfc7b8" }}>
                              {libelleAbsence(absence.type)}{absence.statut === "en_attente" ? " · demande en attente" : ""}
                            </div>
                          )}
                          {duJour.map(carte)}
                          {duJour.length === 0 && !absence && <div style={{ padding: bureau ? "12px 4px" : "2px 2px 6px", fontSize: 14, color: FAIBLE }}>Repos</div>}
                        </div>
                      </section>
                    );
                  })}
                </div>
              )}
            <p style={{ margin: 0, fontSize: 12, color: MUTED, lineHeight: 1.6 }}>Seuls les shifts publiés par ton responsable apparaissent ici. Un changement te sera signalé par une notification.</p>
          </>
        )}
      {donnees?.fiche?.etablissement_id && <div id="reglage-indisponibilites" style={{ minWidth: 0, scrollMarginTop: 16 }}><MesIndisponibilites employeId={donnees.fiche.id} etablissementId={donnees.fiche.etablissement_id} /></div>}
    </div>
  );
}
