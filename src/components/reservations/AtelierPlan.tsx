"use client";

import React, { useEffect, useRef, useState, type CSSProperties } from "react";
import { BORD, BTN, CADRE, CHAMP, FAIBLE, INTERTITRE, MAUVAIS, MUTED, filtre, h1 } from "@/components/ui/charte";
import { fetchApi } from "@/lib/fetchApi";
import { useBureau } from "@/hooks/useBureau";
import { LIBELLE_ZONE, ZONES, type ZoneResa } from "@/lib/reservations";
import { BORNES, cleNom, dansSalle, lirePlan, nomPropre, tailleHabituelle, type DecorPlan, type FormeTable, type PlanSalle as Plan, type SallePlan, type TablePlan } from "@/lib/reservationsPlan";
import { DECOR, FOND_SALLE, boite, useLargeur } from "@/components/reservations/PlanSalle";

/**
 * Atelier des plans de salle (23/12/2026), ouvert depuis les réglages du cahier : créer des salles, choisir leur
 * taille en mètres, y poser des tables rondes, carrées ou rectangles à leur taille réelle, un mur ou un bar, et tout
 * placer en faisant glisser. Rien n'est enregistré avant « Enregistrer ».
 */
const OSWALD = "var(--font-oswald), 'Oswald', sans-serif";
const PLEIN: CSSProperties = { ...BTN, background: "#D4775A", borderColor: "#D4775A", color: "#fff" };
const LIBELLE_FORME: Record<FormeTable, string> = { rond: "Ronde", carre: "Carrée", rectangle: "Rectangle" };
const FORMES: FormeTable[] = ["rond", "carre", "rectangle"];
const fr = (n: number) => String(n).replace(".", ",");
const nombre = (v: string) => Number(v.replace(",", ".").replace(/[^\d.]/g, "")) || 0;
type Choix = { genre: "table" | "decor"; id: string } | null;
type Geste = { genre: "table" | "decor"; id: string; mode: "glisser" | "taille"; pointeur: number; dx: number; dy: number; x0: number; y0: number; cx: number; cy: number; parti: boolean };

/** Un champ de nombre qui laisse taper librement et ne retient la valeur qu'en quittant le champ */
function Nombre({ valeur, min, max, pas, suffixe, surChange, surSaisie, large }: { valeur: number; min: number; max: number; pas?: number; suffixe?: string; surChange: (n: number) => void; surSaisie?: () => void; large?: number }) {
  const [saisie, setSaisie] = useState<string | null>(null);
  // La saisie en attente et de quoi la retenir, gardés à jour pour le démontage du champ
  const attente = useRef<{ saisie: string | null; retenir: (s: string) => void }>({ saisie: null, retenir: () => {} });
  const retenir = (s: string) => {
    const n = nombre(s), p = pas ?? 1;
    if (s.trim() !== "" && n > 0) surChange(Math.min(max, Math.max(min, Math.round(n / p) * p)));
  };
  useEffect(() => { attente.current = { saisie, retenir }; });
  // Champ retiré de l'écran avec une valeur tapée (autre table touchée, fond du plan) : elle est retenue pour son élément, pas perdue
  useEffect(() => () => { const a = attente.current; if (a.saisie !== null) a.retenir(a.saisie); }, []);
  const valider = () => {
    if (saisie === null) return;
    retenir(saisie);
    setSaisie(null);
  };
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
      <input inputMode="decimal" value={saisie ?? fr(valeur)} onChange={(e) => { setSaisie(e.target.value); surSaisie?.(); }} onBlur={valider}
        onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }} style={{ ...CHAMP, width: large ?? 70 }} />
      {suffixe && <span style={{ color: MUTED, fontSize: 12.5 }}>{suffixe}</span>}
    </span>
  );
}
const Ligne = ({ titre, children }: { titre: string; children: React.ReactNode }) => (
  <label style={{ display: "grid", gap: 4, fontSize: 13 }}><span style={{ color: MUTED, fontSize: 12 }}>{titre}</span>{children}</label>
);

export function AtelierPlan({ plan, version, fermer, enregistre }: { plan: Plan; version: string | null; fermer: () => void; enregistre: (p: Plan, version: string | null) => void }) {
  const bureau = useBureau();
  const [salles, setSalles] = useState<SallePlan[]>(() => plan.salles.map((s) => ({ ...s, tables: s.tables.map((t) => ({ ...t })), decors: s.decors.map((d) => ({ ...d })) })));
  const [salleId, setSalleId] = useState<string>(plan.salles[0]?.id ?? "");
  const [choix, setChoix] = useState<Choix>(null);
  const [modifie, setModifie] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [cadre, largeurPx] = useLargeur<HTMLDivElement>();
  const geste = useRef<Geste | null>(null);
  const compteur = useRef(0);
  // Identifiants des éléments créés ici : une graine tirée à l'ouverture de l'atelier, puis un compteur
  const [graine] = useState(() => Date.now().toString(36));
  const nouvelId = (prefixe: string) => `${prefixe}-${graine}-${++compteur.current}`;

  const marquer = () => setModifie(true);
  const salle = salles.find((s) => s.id === salleId) ?? salles[0] ?? null;
  const pxParMetre = salle && largeurPx ? largeurPx / salle.largeur : 0;
  const changerSalle = (p: Partial<SallePlan>) => {
    if (!salle) return;
    // Une salle rétrécie ramène ses tables à l'intérieur : on prévient, les places d'origine ne reviennent pas
    const cible = { ...salle, ...p };
    const deplaces = [...salle.tables, ...salle.decors].filter((e) => { const d = dansSalle(e.x, e.y, e.l, e.p, cible); return d.x !== e.x || d.y !== e.y; }).length;
    if (deplaces > 0 && !window.confirm(`${deplaces} élément${deplaces > 1 ? "s ne tiennent" : " ne tient"} plus dans ${fr(cible.largeur)} m sur ${fr(cible.profondeur)} m et ${deplaces > 1 ? "seront ramenés" : "sera ramené"} à l'intérieur. Continuer ?`)) return;
    setModifie(true); setSalles((l) => l.map((s) => {
    if (s.id !== salle.id) return s;
    const n = { ...s, ...p };
    // Une salle rétrécie ramène ses tables à l'intérieur
    return { ...n, tables: n.tables.map((t) => ({ ...t, ...dansSalle(t.x, t.y, t.l, t.p, n) })), decors: n.decors.map((d) => ({ ...d, ...dansSalle(d.x, d.y, d.l, d.p, n) })) };
  })); };
  const changerTable = (id: string, p: Partial<TablePlan>) => { setModifie(true); setSalles((l) => l.map((s) => (s.id !== salleId ? s : { ...s, tables: s.tables.map((t) => {
    if (t.id !== id) return t;
    const n = { ...t, ...p };
    if (n.forme !== "rectangle") n.p = n.l;
    return { ...n, ...dansSalle(n.x, n.y, n.l, n.p, s) };
  }) }))); };
  const changerDecor = (id: string, p: Partial<DecorPlan>) => { setModifie(true); setSalles((l) => l.map((s) => (s.id !== salleId ? s : { ...s, decors: s.decors.map((d) => (d.id !== id ? d : { ...d, ...p, ...dansSalle(p.x ?? d.x, p.y ?? d.y, p.l ?? d.l, p.p ?? d.p, s) })) }))); };

  // Le premier numéro libre ; pour une copie, à partir du numéro de son modèle (la copie de la 301 s'appelle 302, pas 5)
  const nomLibre = (apres?: string) => {
    const pris = new Set(salles.flatMap((s) => s.tables.map((t) => cleNom(t.nom))));
    let n = apres && /^\d+$/.test(apres.trim()) ? Number(apres) + 1 : 1;
    while (pris.has(String(n))) n++;
    return String(n);
  };
  const ajouterTable = (forme: FormeTable, modele?: TablePlan) => {
    if (!salle) return;
    if (salles.reduce((n, s) => n + s.tables.length, 0) >= BORNES.tables) { setErreur(`Pas plus de ${BORNES.tables} tables.`); return; }
    const max = modele?.max ?? (forme === "rectangle" ? 4 : 2), taille = modele ? { l: modele.l, p: modele.p } : tailleHabituelle(max, forme);
    // Une copie se pose à côté de son modèle, vers l'intérieur quand le mur est trop près
    const pas = (v: number, demi: number, total: number) => (v + 0.4 + demi <= total ? 0.4 : -0.4);
    const t: TablePlan = { id: nouvelId("t"), nom: nomLibre(modele?.nom), min: modele?.min ?? 1, max, forme: modele?.forme ?? forme, ...taille, enLigne: modele?.enLigne ?? salle.zone !== "jardin",
      ...dansSalle(modele ? modele.x + pas(modele.x, modele.l / 200, salle.largeur) : salle.largeur / 2, modele ? modele.y + pas(modele.y, modele.p / 200, salle.profondeur) : salle.profondeur / 2, taille.l, taille.p, salle) };
    setModifie(true);
    setSalles((l) => l.map((s) => (s.id === salle.id ? { ...s, tables: [...s.tables, t] } : s)));
    setChoix({ genre: "table", id: t.id });
  };
  const ajouterDecor = () => {
    if (!salle || salle.decors.length >= BORNES.decors) return;
    const d: DecorPlan = { id: nouvelId("d"), nom: "Mur", l: 300, p: 20, ...dansSalle(salle.largeur / 2, 0.3, 300, 20, salle) };
    setModifie(true);
    setSalles((l) => l.map((s) => (s.id === salle.id ? { ...s, decors: [...s.decors, d] } : s)));
    setChoix({ genre: "decor", id: d.id });
  };
  const ajouterSalle = () => {
    if (salles.length >= BORNES.salles) return;
    const s: SallePlan = { id: nouvelId("s"), nom: `Salle ${salles.length + 1}`, zone: "salle", largeur: 10, profondeur: 8, tables: [], decors: [] };
    setModifie(true); setSalles((l) => [...l, s]); setSalleId(s.id); setChoix(null);
  };
  const retirerSalle = () => {
    if (!salle || salles.length <= 1) return;
    if (salle.tables.length > 0 && !window.confirm(`Retirer « ${salle.nom} » et ses ${salle.tables.length} tables ?`)) return;
    const reste = salles.filter((s) => s.id !== salle.id);
    setModifie(true); setSalles(reste); setSalleId(reste[0].id); setChoix(null);
  };
  const retirer = () => {
    if (!choix) return;
    setModifie(true);
    setSalles((l) => l.map((s) => (s.id !== salleId ? s : choix.genre === "table" ? { ...s, tables: s.tables.filter((t) => t.id !== choix.id) } : { ...s, decors: s.decors.filter((d) => d.id !== choix.id) })));
    setChoix(null);
  };

  // Glisser : on retient où l'élément a été pris, et rien ne bouge avant 4 pixels, pour qu'un simple appui le choisisse sans le déplacer
  const prendre = (genre: "table" | "decor", id: string, mode: "glisser" | "taille", e: React.PointerEvent, el: { x: number; y: number }) => {
    // Un seul geste à la fois : un second doigt ne reprend pas la main
    if (e.button !== 0 || envoi || !cadre.current || !salle || geste.current) return;
    e.preventDefault(); e.stopPropagation();
    const r = cadre.current.getBoundingClientRect();
    geste.current = { genre, id, mode, pointeur: e.pointerId, cx: el.x, cy: el.y, dx: e.clientX - (r.left + el.x * pxParMetre), dy: e.clientY - (r.top + el.y * pxParMetre), x0: e.clientX, y0: e.clientY, parti: false };
    cadre.current.setPointerCapture(e.pointerId);
    setChoix({ genre, id });
  };
  const bouger = (e: React.PointerEvent) => {
    const g = geste.current;
    if (!g || e.pointerId !== g.pointeur || !cadre.current || !salle || !pxParMetre) return;
    if (!g.parti && Math.hypot(e.clientX - g.x0, e.clientY - g.y0) < 4) return;
    g.parti = true;
    const r = cadre.current.getBoundingClientRect();
    const el = g.genre === "table" ? salle.tables.find((t) => t.id === g.id) : salle.decors.find((d) => d.id === g.id);
    if (!el) return;
    if (g.mode === "glisser") {
      const pos = { x: (e.clientX - g.dx - r.left) / pxParMetre, y: (e.clientY - g.dy - r.top) / pxParMetre };
      if (g.genre === "table") changerTable(g.id, pos); else changerDecor(g.id, pos);
      return;
    }
    // Poignée : la taille suit le pointeur autour du centre, par pas de 5 cm
    const pas = (m: number) => Math.round((Math.abs(m) * 200) / 5) * 5;
    // Autour du centre retenu au début du geste, et sans dépasser la place jusqu'au mur : l'élément ne glisse pas pendant qu'il grandit
    const lMax = Math.floor((200 * Math.min(g.cx, salle.largeur - g.cx)) / 5) * 5, pMax = Math.floor((200 * Math.min(g.cy, salle.profondeur - g.cy)) / 5) * 5;
    const l = Math.min(pas((e.clientX - r.left) / pxParMetre - g.cx), lMax), p = Math.min(pas((e.clientY - r.top) / pxParMetre - g.cy), pMax);
    if (g.genre === "decor") changerDecor(g.id, { l: Math.min(6000, Math.max(10, l)), p: Math.min(6000, Math.max(10, p)) });
    else {
      const borne = (n: number) => Math.min(BORNES.table.max, Math.max(BORNES.table.min, n));
      const t = el as TablePlan;
      changerTable(g.id, t.forme === "rectangle" ? { l: borne(l), p: borne(p) } : { l: borne(Math.min(Math.max(l, p), lMax, pMax)) });
    }
  };
  const lacher = (e: React.PointerEvent) => { if (geste.current?.pointeur === e.pointerId) geste.current = null; };

  const sallesRef = useRef(salles);
  useEffect(() => { sallesRef.current = salles; });
  const enregistrer = async () => {
    // Une valeur encore en cours de frappe est retenue avant l'envoi
    (document.activeElement as HTMLElement | null)?.blur();
    await new Promise((r) => setTimeout(r, 0));
    const propre = sallesRef.current.map((s) => ({ ...s, nom: s.nom.trim(), tables: s.tables.map((t) => ({ ...t, nom: t.nom.trim() })) }));
    const vus = new Map<string, string>();
    for (const s of propre) for (const t of s.tables) {
      if (!t.nom) { setErreur(`Une table de « ${s.nom} » n'a pas de nom.`); setSalleId(s.id); setChoix({ genre: "table", id: t.id }); return; }
      const deja = vus.get(cleNom(t.nom));
      if (deja) { setErreur(`Deux tables s'appellent ${t.nom} (${deja === s.nom ? s.nom : `${deja} et ${s.nom}`}).`); setSalleId(s.id); setChoix({ genre: "table", id: t.id }); return; }
      vus.set(cleNom(t.nom), s.nom);
    }
    setEnvoi(true); setErreur(null);
    const res = await fetchApi("/api/reservations/plan", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ plan: { salles: propre }, version }) }).catch(() => null);
    setEnvoi(false);
    if (!res || !res.ok) { setErreur(res ? ((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? "Les plans n'ont pas pu être enregistrés." : "Connexion perdue : les plans ne sont pas enregistrés."); return; }
    const j = (await res.json()) as { plan: unknown; version?: string | null };
    enregistre(lirePlan(j.plan), j.version ?? null);
  };
  const quitter = () => { if (!modifie || window.confirm("Quitter sans enregistrer les plans ?")) fermer(); };

  const table = choix?.genre === "table" ? salle?.tables.find((t) => t.id === choix.id) ?? null : null;
  const decor = choix?.genre === "decor" ? salle?.decors.find((d) => d.id === choix.id) ?? null : null;
  // La poignée : un point noir dans une zone de 36 px, assez large pour un doigt
  const poignee: CSSProperties = { position: "absolute", right: -18, bottom: -18, width: 36, height: 36, display: "grid", placeItems: "center", cursor: "nwse-resize", touchAction: "none", zIndex: 5 };
  const point: CSSProperties = { width: 16, height: 16, borderRadius: 8, background: "#1a1a1a", border: "2px solid #fff" };
  const groupe: CSSProperties = { ...CADRE, padding: 14, display: "grid", gap: 12, alignContent: "start" };

  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 1000, background: "#f2ede4", overflow: "auto" }}>
      <div style={{ maxWidth: 1500, margin: "0 auto", padding: bureau ? "18px 28px" : "12px 14px", display: "grid", gap: 14 }}>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
          <div style={{ flex: 1, minWidth: 200 }}>
            <h1 style={h1(bureau)}>Plans de salle</h1>
            <div style={{ color: MUTED, fontSize: 13 }}>Dessinez chaque salle à sa taille, posez les tables et faites-les glisser à leur place</div>
          </div>
          <button type="button" style={BTN} onClick={quitter}>Fermer</button>
          <button type="button" style={{ ...PLEIN, opacity: envoi || !modifie ? 0.6 : 1 }} disabled={envoi || !modifie} onClick={() => void enregistrer()}>{envoi ? "Enregistrement…" : "Enregistrer"}</button>
        </div>
        {erreur && <div style={{ ...CADRE, padding: "10px 14px", boxShadow: `inset 6px 0 0 ${MAUVAIS}`, color: MAUVAIS, fontSize: 13.5 }}>{erreur}</div>}

        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
          {salles.map((s) => <button key={s.id} type="button" style={filtre(s.id === salle?.id)} onClick={() => { setSalleId(s.id); setChoix(null); }}>{s.nom || "Sans nom"} · {s.tables.length}</button>)}
          <button type="button" style={BTN} onClick={ajouterSalle}>Ajouter une salle</button>
        </div>

        {salle && (
          <div style={{ display: "grid", gap: 14, gridTemplateColumns: bureau ? "minmax(0, 1fr) 300px" : "minmax(0, 1fr)", alignItems: "start" }}>
            <div style={{ display: "grid", gap: 10 }}>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                <span style={INTERTITRE}>Ajouter</span>
                {FORMES.map((f) => <button key={f} type="button" style={BTN} onClick={() => ajouterTable(f)}>Table {LIBELLE_FORME[f].toLowerCase()}</button>)}
                <button type="button" style={BTN} onClick={ajouterDecor}>Mur, bar ou comptoir</button>
              </div>
              <div ref={cadre} onPointerMove={bouger} onPointerUp={lacher} onPointerCancel={lacher} onPointerDown={() => { if (!geste.current) setChoix(null); }}
                style={{ ...FOND_SALLE, overflow: "visible", aspectRatio: `${salle.largeur} / ${salle.profondeur}`, touchAction: "none", userSelect: "none",
                  backgroundImage: `linear-gradient(to right, #ebe4d6 1px, transparent 1px), linear-gradient(to bottom, #ebe4d6 1px, transparent 1px)`, backgroundSize: `${100 / salle.largeur}% ${100 / salle.profondeur}%` }}>
                {salle.decors.map((d) => (
                  <div key={d.id} onPointerDown={(e) => prendre("decor", d.id, "glisser", e, d)}
                    style={{ ...boite(d, salle), ...DECOR, overflow: "visible", cursor: "grab", boxShadow: decor?.id === d.id ? "0 0 0 2px #1a1a1a" : "none", zIndex: decor?.id === d.id ? 3 : 0 }}>
                    <span style={{ overflow: "hidden", maxWidth: "100%" }}>{d.nom}</span>
                    {decor?.id === d.id && <span style={poignee} onPointerDown={(e) => prendre("decor", d.id, "taille", e, d)}><span style={point} /></span>}
                  </div>
                ))}
                {salle.tables.map((t) => {
                  const cote = (Math.min(t.l, t.p) / 100) * pxParMetre, choisie = table?.id === t.id;
                  return (
                    <div key={t.id} onPointerDown={(e) => prendre("table", t.id, "glisser", e, t)}
                      style={{ ...boite(t, salle), borderRadius: t.forme === "rond" ? "50%" : Math.max(3, cote * 0.12), border: `1px solid ${choisie ? "#1a1a1a" : BORD}`, background: "#fff",
                        display: "grid", placeContent: "center", justifyItems: "center", cursor: "grab", lineHeight: 1.1, boxShadow: choisie ? "0 0 0 2px #1a1a1a" : "none", zIndex: choisie ? 4 : 1 }}>
                      <span style={{ fontFamily: OSWALD, fontWeight: 700, fontSize: Math.max(9, Math.min(16, cote * 0.3)) }}>{t.nom || "?"}</span>
                      {cote >= 34 && <span style={{ fontSize: Math.max(8, Math.min(11, cote * 0.19)), color: MUTED }}>{t.max} p</span>}
                      {choisie && <span style={poignee} onPointerDown={(e) => prendre("table", t.id, "taille", e, t)}><span style={point} /></span>}
                    </div>
                  );
                })}
              </div>
              <div style={{ fontSize: 12, color: FAIBLE }}>Un carreau = 1 mètre · {salle.tables.length} tables · {salle.tables.reduce((n, t) => n + t.max, 0)} places · la poignée noire d&apos;un élément choisi change sa taille</div>
            </div>

            <div style={{ display: "grid", gap: 14 }}>
              <div style={groupe}>
                <span style={INTERTITRE}>La salle</span>
                <Ligne titre="Nom"><input value={salle.nom} maxLength={30} onChange={(e) => changerSalle({ nom: e.target.value })} style={CHAMP} /></Ligne>
                <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                  <Ligne titre="Largeur"><Nombre surSaisie={marquer} valeur={salle.largeur} min={BORNES.salle.min} max={BORNES.salle.max} pas={0.5} suffixe="m" surChange={(n) => changerSalle({ largeur: n })} /></Ligne>
                  <Ligne titre="Profondeur"><Nombre surSaisie={marquer} valeur={salle.profondeur} min={BORNES.salle.min} max={BORNES.salle.max} pas={0.5} suffixe="m" surChange={(n) => changerSalle({ profondeur: n })} /></Ligne>
                </div>
                <div style={{ display: "grid", gap: 4, fontSize: 13 }}><span style={{ color: MUTED, fontSize: 12 }}>Ses places comptent pour</span>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>{ZONES.map((z: ZoneResa) => <button key={z} type="button" style={filtre(salle.zone === z)} onClick={() => changerSalle({ zone: z })}>{LIBELLE_ZONE[z]}</button>)}</div>
                </div>
                {salles.length > 1 && <div><button type="button" style={{ ...BTN, color: MAUVAIS, border: "none", background: "none", padding: "4px 0" }} onClick={retirerSalle}>Retirer cette salle</button></div>}
              </div>

              {table && (
                <div key={table.id} style={groupe}>
                  <span style={INTERTITRE}>La table</span>
                  <Ligne titre="Nom ou numéro"><input value={table.nom} onChange={(e) => changerTable(table.id, { nom: nomPropre(e.target.value) })} style={CHAMP} /></Ligne>
                  <div style={{ display: "grid", gap: 4, fontSize: 13 }}><span style={{ color: MUTED, fontSize: 12 }}>Forme</span>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>{FORMES.map((f) => <button key={f} type="button" style={filtre(table.forme === f)} onClick={() => changerTable(table.id, { forme: f, ...(f === "rectangle" && table.forme !== "rectangle" ? { l: Math.max(table.l, 120), p: Math.min(table.l, 80) } : {}) })}>{LIBELLE_FORME[f]}</button>)}</div>
                  </div>
                  <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                    <Ligne titre={table.forme === "rond" ? "Diamètre" : table.forme === "carre" ? "Côté" : "Largeur"}><Nombre surSaisie={marquer} valeur={table.l} min={BORNES.table.min} max={BORNES.table.max} pas={5} suffixe="cm" surChange={(n) => changerTable(table.id, { l: n })} /></Ligne>
                    {table.forme === "rectangle" && <Ligne titre="Profondeur"><Nombre surSaisie={marquer} valeur={table.p} min={BORNES.table.min} max={BORNES.table.max} pas={5} suffixe="cm" surChange={(n) => changerTable(table.id, { p: n })} /></Ligne>}
                  </div>
                  <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                    <Ligne titre="Places, au moins"><Nombre surSaisie={marquer} valeur={table.min} min={1} max={60} surChange={(n) => changerTable(table.id, { min: n, max: Math.max(n, table.max) })} /></Ligne>
                    <Ligne titre="Au plus"><Nombre surSaisie={marquer} valeur={table.max} min={1} max={60} surChange={(n) => changerTable(table.id, { max: n, min: Math.min(n, table.min) })} /></Ligne>
                  </div>
                  <div style={{ display: "grid", gap: 4, fontSize: 13 }}><span style={{ color: MUTED, fontSize: 12 }}>Proposée à la réservation en ligne</span>
                    <div style={{ display: "flex", gap: 6 }}>
                      <button type="button" style={filtre(table.enLigne)} onClick={() => changerTable(table.id, { enLigne: true })}>Oui</button>
                      <button type="button" style={filtre(!table.enLigne)} onClick={() => changerTable(table.id, { enLigne: false })}>Non</button>
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {table.forme === "rectangle" && <button type="button" style={BTN} onClick={() => changerTable(table.id, { l: table.p, p: table.l })}>Tourner</button>}
                    <button type="button" style={BTN} onClick={() => ajouterTable(table.forme, table)}>Dupliquer</button>
                    <button type="button" style={{ ...BTN, color: MAUVAIS, border: "none", background: "none" }} onClick={retirer}>Retirer</button>
                  </div>
                </div>
              )}
              {decor && (
                <div key={decor.id} style={groupe}>
                  <span style={INTERTITRE}>Mur, bar ou comptoir</span>
                  <Ligne titre="Nom affiché"><input value={decor.nom} maxLength={20} onChange={(e) => changerDecor(decor.id, { nom: e.target.value })} style={CHAMP} /></Ligne>
                  <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                    <Ligne titre="Largeur"><Nombre surSaisie={marquer} valeur={decor.l} min={10} max={6000} pas={5} suffixe="cm" surChange={(n) => changerDecor(decor.id, { l: n })} /></Ligne>
                    <Ligne titre="Profondeur"><Nombre surSaisie={marquer} valeur={decor.p} min={10} max={6000} pas={5} suffixe="cm" surChange={(n) => changerDecor(decor.id, { p: n })} /></Ligne>
                  </div>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    <button type="button" style={BTN} onClick={() => changerDecor(decor.id, { l: decor.p, p: decor.l })}>Tourner</button>
                    <button type="button" style={{ ...BTN, color: MAUVAIS, border: "none", background: "none" }} onClick={retirer}>Retirer</button>
                  </div>
                </div>
              )}
              {!table && !decor && <div style={{ ...groupe, color: MUTED, fontSize: 13 }}>Touchez une table pour changer son nom, sa forme, sa taille ou ses places.</div>}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
