"use client";

import React, { useMemo, useRef, useState, type CSSProperties } from "react";
import { ATTENTION, BON, BORD, BTN, CADRE, CHAMP, FAIBLE, INFO, INTERTITRE, MAUVAIS, MUTED, filtre } from "@/components/ui/charte";
import { fetchApi } from "@/lib/fetchApi";
import { LIBELLE_STATUT, LIBELLE_ZONE, ZONES, nomComplet, type Reservation, type ServiceResa, type StatutResa, type ZoneResa } from "@/lib/reservations";
import { aMontrer, lirePlan, occupationTables, sansTable, tablesDe, type PlanSalle as Plan, type TablePlan } from "@/lib/reservationsPlan";

/**
 * Plan de salle du cahier de réservations (23/12/2026) : les tables d'une zone, colorées par l'état de la
 * réservation qui les occupe sur le service choisi. Survoler une table allume sa réservation dans la liste,
 * et l'inverse. Les managers disposent les tables en les faisant glisser (« Modifier le plan »).
 */
const SERVICES: ServiceResa[] = ["midi", "soir"];
const LIBELLE_SERVICE: Record<ServiceResa, string> = { midi: "Midi", soir: "Soir" };
const OSWALD = "var(--font-oswald), 'Oswald', sans-serif";
const COULEUR: Record<StatutResa, string> = {
  en_attente: ATTENTION, liste_attente: ATTENTION, a_reconfirmer: ATTENTION, confirmee: INFO, reconfirmee: INFO,
  arrivee: BON, assise: BON, addition: BON, terminee: MUTED, annulee: FAIBLE, no_show: MAUVAIS,
};
const taille = (t: TablePlan) => (t.max >= 5 ? 84 : t.max >= 3 ? 70 : 56);
const places = (t: TablePlan) => (t.min === t.max ? `${t.max} p` : `${t.min}-${t.max} p`);
const PLEIN: CSSProperties = { ...BTN, background: "#D4775A", borderColor: "#D4775A", color: "#fff" };

export function PlanSalle({ plan, dispose, modifiable, liste, jour, service, changerService, survol, surSurvol, ouvrirResa, nouvelleSur, enregistre }: {
  plan: Plan;
  /** Faux tant que les tables sont en grille, jamais disposées */
  dispose: boolean;
  modifiable: boolean;
  liste: Reservation[];
  jour: string;
  service: ServiceResa;
  changerService: (s: ServiceResa) => void;
  /** La réservation survolée dans la liste, ou sur le plan */
  survol: string | null;
  surSurvol: (id: string | null) => void;
  ouvrirResa: (r: Reservation) => void;
  /** Appui sur une table libre : nouvelle réservation à cette table */
  nouvelleSur: (t: TablePlan) => void;
  enregistre: (p: Plan) => void;
}) {
  const [zone, setZone] = useState<ZoneResa>("salle");
  const [brouillon, setBrouillon] = useState<TablePlan[] | null>(null);
  const [choisie, setChoisie] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const cadre = useRef<HTMLDivElement>(null);
  const glisse = useRef<string | null>(null);

  const edition = brouillon !== null;
  const tables = (brouillon ?? plan.tables).filter((t) => t.zone === zone);
  const occupees = useMemo(() => occupationTables(liste, jour, service), [liste, jour, service]);
  const aPlacer = useMemo(() => sansTable(liste, jour, service, plan), [liste, jour, service, plan]);
  const allumees = useMemo(() => {
    const r = survol ? liste.find((x) => x.id === survol) : null;
    return new Set(r ? tablesDe(r.table_label).map((n) => n.toLowerCase()) : []);
  }, [survol, liste]);

  const modifier = (nom: string, p: Partial<TablePlan>) => setBrouillon((b) => (b ?? []).map((t) => (t.nom === nom ? { ...t, ...p } : t)));
  const deplacer = (e: React.PointerEvent) => {
    if (!glisse.current || !cadre.current) return;
    const r = cadre.current.getBoundingClientRect();
    const x = Math.min(97, Math.max(3, Math.round(((e.clientX - r.left) / r.width) * 100)));
    const y = Math.min(96, Math.max(4, Math.round(((e.clientY - r.top) / r.height) * 100)));
    modifier(glisse.current, { x, y });
  };
  const ajouter = () => {
    const noms = new Set((brouillon ?? []).map((t) => t.nom.toLowerCase()));
    let n = 1;
    while (noms.has(`n${n}`)) n++;
    const t: TablePlan = { nom: `N${n}`, zone, min: 1, max: 2, forme: "carre", x: 50, y: 50, enLigne: zone !== "jardin" };
    setBrouillon((b) => [...(b ?? []), t]);
    setChoisie(t.nom);
  };
  const renommer = (ancien: string, saisie: string) => {
    const nom = saisie.replace(/[+,;/]/g, "").slice(0, 12);
    if ((brouillon ?? []).some((t) => t.nom !== ancien && t.nom.toLowerCase() === nom.trim().toLowerCase())) { setErreur(`Une table s'appelle déjà ${nom.trim()}.`); return; }
    setErreur(null);
    modifier(ancien, { nom });
    setChoisie(nom);
  };
  const enregistrer = async () => {
    const propre = (brouillon ?? []).map((t) => ({ ...t, nom: t.nom.trim() }));
    if (propre.some((t) => !t.nom)) { setErreur("Chaque table doit avoir un nom."); return; }
    setEnvoi(true); setErreur(null);
    const res = await fetchApi("/api/reservations/plan", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ plan: { tables: propre } }) }).catch(() => null);
    setEnvoi(false);
    if (!res || !res.ok) { setErreur(res ? ((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? "Le plan n'a pas pu être enregistré." : "Connexion perdue : le plan n'est pas enregistré."); return; }
    enregistre(lirePlan(((await res.json()) as { plan: unknown }).plan));
    setBrouillon(null); setChoisie(null);
  };

  const fiche = edition ? (brouillon ?? []).find((t) => t.nom === choisie) ?? null : null;
  const petit: CSSProperties = { ...CHAMP, width: 76 };

  return (
    <div style={{ display: "grid", gap: 10 }}>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
        {ZONES.map((z) => <button key={z} type="button" style={filtre(zone === z)} onClick={() => { setZone(z); setChoisie(null); }}>{LIBELLE_ZONE[z]}</button>)}
        <span style={{ flex: 1 }} />
        {!edition && SERVICES.map((s) => <button key={s} type="button" style={filtre(service === s)} onClick={() => changerService(s)}>{LIBELLE_SERVICE[s]}</button>)}
        {modifiable && !edition && <button type="button" style={BTN} onClick={() => { setBrouillon(plan.tables.map((t) => ({ ...t }))); setErreur(null); }}>Modifier le plan</button>}
        {edition && <button type="button" style={BTN} onClick={ajouter}>Ajouter une table</button>}
        {edition && <button type="button" style={BTN} onClick={() => { setBrouillon(null); setChoisie(null); setErreur(null); }}>Annuler</button>}
        {edition && <button type="button" style={{ ...PLEIN, opacity: envoi ? 0.6 : 1 }} disabled={envoi} onClick={() => void enregistrer()}>Enregistrer le plan</button>}
      </div>

      {!dispose && !edition && (
        <div style={{ fontSize: 13, color: MUTED }}>
          Les tables sont rangées en grille : leur place dans la salle n&apos;a pas encore été indiquée.
          {modifiable ? " « Modifier le plan » permet de les faire glisser à leur place." : " Un manager peut les disposer."}
        </div>
      )}
      {edition && <div style={{ fontSize: 13, color: MUTED }}>Faites glisser une table pour la placer ; un appui l&apos;ouvre pour changer son nom, ses places ou sa forme.</div>}
      {erreur && <div style={{ fontSize: 13, color: MAUVAIS }}>{erreur}</div>}

      <div ref={cadre} onPointerMove={edition ? deplacer : undefined} onPointerUp={() => { glisse.current = null; }} onPointerLeave={() => { glisse.current = null; }}
        style={{ ...CADRE, position: "relative", aspectRatio: "4 / 3", background: "#faf7f1", overflow: "hidden", touchAction: edition ? "none" : "auto" }}>
        {tables.length === 0 && <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center", color: MUTED, fontSize: 13 }}>Aucune table dans cette zone.</div>}
        {tables.map((t) => {
          const resas = edition ? [] : occupees.get(t.nom.toLowerCase()) ?? [];
          const r = aMontrer(resas);
          const c = r ? COULEUR[r.statut] : null;
          const allumee = !edition && ((r && survol === r.id) || allumees.has(t.nom.toLowerCase()));
          const d = taille(t);
          const style: CSSProperties = {
            position: "absolute", left: `${t.x}%`, top: `${t.y}%`, width: d, height: d, transform: "translate(-50%, -50%)", padding: 2,
            borderRadius: t.forme === "rond" ? "50%" : 12, border: `1px solid ${c ?? BORD}`, background: c ? `color-mix(in srgb, ${c} 14%, #fff)` : "#fff",
            color: "#1a1a1a", display: "grid", placeContent: "center", justifyItems: "center", gap: 1, cursor: edition ? "grab" : "pointer", fontFamily: "inherit",
            boxShadow: allumee || (edition && choisie === t.nom) ? "0 0 0 3px #1a1a1a" : "none", zIndex: allumee ? 2 : 1, lineHeight: 1.15, overflow: "hidden",
          };
          return (
            <button key={t.nom} type="button" style={style} title={r ? `${nomComplet(r)} · ${r.couverts} couverts · ${r.heure} · ${LIBELLE_STATUT[r.statut]}` : `Table ${t.nom} · ${places(t)}`}
              onPointerDown={edition ? (e) => { e.preventDefault(); glisse.current = t.nom; setChoisie(t.nom); } : undefined}
              onMouseEnter={() => { if (r) surSurvol(r.id); }} onMouseLeave={() => { if (r) surSurvol(null); }}
              onClick={edition ? undefined : () => (r ? ouvrirResa(r) : nouvelleSur(t))}>
              <span style={{ fontFamily: OSWALD, fontWeight: 700, fontSize: 15 }}>{t.nom}</span>
              {r ? (
                <>
                  <span style={{ fontSize: 10.5, maxWidth: d - 8, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{r.nom}</span>
                  <span style={{ fontSize: 10.5, fontWeight: 700, color: c ?? MUTED }}>{r.heure} · {r.couverts} p{resas.length > 1 ? ` · +${resas.length - 1}` : ""}</span>
                </>
              ) : <span style={{ fontSize: 10.5, color: MUTED }}>{places(t)}</span>}
            </button>
          );
        })}
      </div>

      {fiche && (
        <div style={{ ...CADRE, padding: 12, display: "flex", gap: 12, flexWrap: "wrap", alignItems: "end" }}>
          <label style={{ display: "grid", gap: 4, fontSize: 13 }}>Nom<input value={fiche.nom} onChange={(e) => renommer(fiche.nom, e.target.value)} style={petit} /></label>
          <label style={{ display: "grid", gap: 4, fontSize: 13 }}>Places, au moins
            <input inputMode="numeric" value={fiche.min} onChange={(e) => { const n = Math.min(50, Math.max(1, Number(e.target.value.replace(/\D/g, "")) || 1)); modifier(fiche.nom, { min: n, max: Math.max(n, fiche.max) }); }} style={petit} />
          </label>
          <label style={{ display: "grid", gap: 4, fontSize: 13 }}>Au plus
            <input inputMode="numeric" value={fiche.max} onChange={(e) => { const n = Math.min(50, Math.max(1, Number(e.target.value.replace(/\D/g, "")) || 1)); modifier(fiche.nom, { max: n, min: Math.min(n, fiche.min) }); }} style={petit} />
          </label>
          <div style={{ display: "grid", gap: 4, fontSize: 13 }}>Forme
            <div style={{ display: "flex", gap: 6 }}>
              <button type="button" style={filtre(fiche.forme === "carre")} onClick={() => modifier(fiche.nom, { forme: "carre" })}>Carrée</button>
              <button type="button" style={filtre(fiche.forme === "rond")} onClick={() => modifier(fiche.nom, { forme: "rond" })}>Ronde</button>
            </div>
          </div>
          <div style={{ display: "grid", gap: 4, fontSize: 13 }}>Zone
            <div style={{ display: "flex", gap: 6 }}>{ZONES.map((z) => <button key={z} type="button" style={filtre(fiche.zone === z)} onClick={() => { modifier(fiche.nom, { zone: z }); setZone(z); }}>{LIBELLE_ZONE[z]}</button>)}</div>
          </div>
          <div style={{ display: "grid", gap: 4, fontSize: 13 }}>En ligne
            <div style={{ display: "flex", gap: 6 }}>
              <button type="button" style={filtre(fiche.enLigne)} onClick={() => modifier(fiche.nom, { enLigne: true })}>Oui</button>
              <button type="button" style={filtre(!fiche.enLigne)} onClick={() => modifier(fiche.nom, { enLigne: false })}>Non</button>
            </div>
          </div>
          <button type="button" style={{ ...BTN, color: MAUVAIS, border: "none", background: "none" }} onClick={() => { setBrouillon((b) => (b ?? []).filter((t) => t.nom !== fiche.nom)); setChoisie(null); }}>Retirer la table</button>
        </div>
      )}

      {!edition && aPlacer.length > 0 && (
        <div style={{ display: "grid", gap: 6 }}>
          <span style={INTERTITRE}>Sans table · {LIBELLE_SERVICE[service].toLowerCase()}</span>
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
            {aPlacer.map((r) => (
              <button key={r.id} type="button" style={{ ...BTN, fontWeight: 500, boxShadow: survol === r.id ? "0 0 0 2px #1a1a1a" : "none" }} onClick={() => ouvrirResa(r)}
                onMouseEnter={() => surSurvol(r.id)} onMouseLeave={() => surSurvol(null)}>{r.heure} · {r.nom} · {r.couverts} p</button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
