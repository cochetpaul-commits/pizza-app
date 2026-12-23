"use client";

import React, { useEffect, useRef, useState, type CSSProperties } from "react";
import { ATTENTION, BORD, BORD_LIGNE, BTN, CADRE, CHAMP, FAIBLE, INTERTITRE, MAUVAIS, MUTED, OSWALD, SOMBRE, filtre, h1 } from "@/components/ui/charte";
import { fetchApi } from "@/lib/fetchApi";
import { useBureau } from "@/hooks/useBureau";
import { LIBELLE_ZONE, ZONES, type ZoneResa } from "@/lib/reservations";
import { BORNES, PLAN_BELLO_MIO, bornerGroupe, cleGroupe, cleNom, cleTable, dansSalle, lirePlan, nomPropre, planAvec, reperesDe, reperesVivants, reprendreReleve, tailleHabituelle, type DecorPlan, type FormeTable, type GroupePlan, type PlanSalle as Plan, type Reperes, type SallePlan, type TablePlan } from "@/lib/reservationsPlan";
import { DECOR, FOND_SALLE, boite, useLargeur } from "@/components/reservations/PlanSalle";

/**
 * Atelier des plans de salle (23/12/2026), ouvert depuis les réglages du cahier : créer des salles, choisir leur
 * taille en mètres, y poser des tables rondes, carrées ou rectangles à leur taille réelle, un mur ou un bar, et tout
 * placer en faisant glisser. Deux autres vues : les groupes de tables (les tables que l'on réunit, choisies en les
 * touchant sur le plan) et l'ordre d'attribution (qui passe en premier quand plusieurs tables conviennent autant).
 * Rien n'est enregistré avant « Enregistrer ».
 * Pendant le travail, groupes et ordre désignent les tables par leur identifiant (`Reperes`) : un renommage ne les
 * touche pas, et ils sont traduits en noms à l'enregistrement.
 */
type Vue = "tables" | "groupes" | "ordre";
const LIBELLE_VUE: Record<Vue, string> = { tables: "Tables et décor", groupes: "Groupes de tables", ordre: "Ordre d'attribution" };
const VUES: Vue[] = ["tables", "groupes", "ordre"];
/** Un bouton carré de 40 px, pour le doigt */
const CARRE: CSSProperties = { ...BTN, width: 40, height: 40, padding: 0, display: "grid", placeItems: "center", fontSize: 16 };
const PLEIN: CSSProperties = { ...BTN, background: "#D4775A", borderColor: "#D4775A", color: "#fff" };
const LIBELLE_FORME: Record<FormeTable, string> = { rond: "Ronde", carre: "Carrée", rectangle: "Rectangle" };
const FORMES: FormeTable[] = ["rond", "carre", "rectangle"];
const fr = (n: number) => String(n).replace(".", ",");
const nombre = (v: string) => Number(v.replace(",", ".").replace(/[^\d.]/g, "")) || 0;
type Choix = { genre: "table" | "decor"; id: string } | null;
type Geste = { genre: "table" | "decor"; id: string; mode: "glisser" | "taille"; pointeur: number; dx: number; dy: number; x0: number; y0: number; cx: number; cy: number; parti: boolean };

/** Un champ de nombre qui laisse taper librement et ne retient la valeur qu'en quittant le champ */
function Nombre({ valeur, min, max, pas, suffixe, surChange, surSaisie, large, nom }: { valeur: number; min: number; max: number; pas?: number; suffixe?: string; surChange: (n: number) => void; surSaisie?: () => void; large?: number; nom?: string }) {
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
      <input inputMode="decimal" aria-label={nom} value={saisie ?? fr(valeur)} onChange={(e) => { setSaisie(e.target.value); surSaisie?.(); }} onBlur={valider}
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
  const [reperes, setReperes] = useState<Reperes>(() => reperesDe(plan));
  const [vue, setVue] = useState<Vue>("tables");
  /** Le groupe choisi dans la vue des groupes, et les tables touchées pour un groupe en cours de création */
  const [groupeId, setGroupeId] = useState<string | null>(null);
  const [brouillon, setBrouillon] = useState<string[] | null>(null);
  const [modifie, setModifie] = useState(false);
  const [envoi, setEnvoi] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  /** Ce qu'un geste a fait sans qu'on le voie (un groupe du relevé laissé de côté) */
  const [note, setNote] = useState<string | null>(null);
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
    // Ses groupes partent avec elle, et leur rang dans l'ordre d'attribution : la question le dit
    const sesGroupes = reperes.groupes.filter((g) => g.salle === salle.id).map((g) => g.nom || "sans nom");
    const avecGroupes = sesGroupes.length === 0 ? "" : sesGroupes.length === 1 ? ` et son groupe ${sesGroupes[0]}` : ` et ses ${sesGroupes.length} groupes (${sesGroupes.join(", ")})`;
    if (salle.tables.length > 0 && !window.confirm(`Retirer « ${salle.nom} », ses ${salle.tables.length} table${salle.tables.length > 1 ? "s" : ""}${avecGroupes} ?`)) return;
    const reste = salles.filter((s) => s.id !== salle.id);
    setModifie(true); setSalles(reste); setReperes((r) => reperesVivants(reste, r)); setSalleId(reste[0].id); setChoix(null); setGroupeId(null); setBrouillon(null);
  };
  const retirer = () => {
    if (!choix) return;
    // Une table retirée quitte ses groupes et l'ordre ; un groupe qui n'a plus deux tables disparaît avec elle
    const reste = salles.map((s) => (s.id !== salleId ? s : choix.genre === "table" ? { ...s, tables: s.tables.filter((t) => t.id !== choix.id) } : { ...s, decors: s.decors.filter((d) => d.id !== choix.id) }));
    if (choix.genre === "table") {
      const perdus = reperes.groupes.filter((g) => g.tables.includes(choix.id) && g.tables.length <= 2).map((g) => g.nom);
      if (perdus.length > 0 && !window.confirm(`Sans cette table, ${perdus.length > 1 ? `les groupes ${perdus.join(", ")} n'ont` : `le groupe ${perdus[0]} n'a`} plus deux tables et ${perdus.length > 1 ? "seront retirés" : "sera retiré"}. Continuer ?`)) return;
    }
    setModifie(true);
    setSalles(reste);
    setReperes((r) => reperesVivants(reste, r));
    setChoix(null);
  };

  // Groupes de tables : ceux de la salle affichée, le groupe choisi, les tables allumées sur le plan
  const groupesSalle = reperes.groupes.filter((g) => g.salle === salle?.id);
  const groupe = brouillon ? null : groupesSalle.find((g) => g.id === groupeId) ?? null;
  const allumees = new Set(brouillon ?? groupe?.tables ?? []);
  const tableDe = (id: string) => salle?.tables.find((t) => t.id === id);
  const nomsDe = (ids: string[]) => ids.map((id) => tableDe(id)?.nom || "?").join(" + ");
  const placesDe = (ids: string[]) => ids.reduce((n, id) => n + (tableDe(id)?.max ?? 0), 0);
  const changerGroupe = (id: string, p: Partial<GroupePlan>) => { setModifie(true); setReperes((r) => ({ ...r, groupes: r.groupes.map((g) => (g.id === id ? { ...g, ...p } : g)) })); };
  const toucherTable = (id: string) => {
    setErreur(null);
    if (brouillon) { setBrouillon(brouillon.includes(id) ? brouillon.filter((x) => x !== id) : brouillon.length < BORNES.groupeTables ? [...brouillon, id] : brouillon); return; }
    // Aucun groupe choisi : la table touchée commence un nouveau groupe
    if (!groupe) { setBrouillon([id]); return; }
    const dedans = groupe.tables.includes(id);
    if (dedans && groupe.tables.length <= 2) { setErreur("Un groupe réunit au moins deux tables. Pour le défaire, retirez-le."); return; }
    if (!dedans && groupe.tables.length >= BORNES.groupeTables) return;
    // Une table enlevée : le maxi ne reste pas au-dessus des places qui restent
    if (dedans) { const tables = groupe.tables.filter((x) => x !== id); changerGroupe(groupe.id, { tables, ...bornerGroupe({ min: groupe.min, max: groupe.max }, placesDe(tables)) }); }
    else changerGroupe(groupe.id, { tables: [...groupe.tables, id] });
  };
  // Un groupe commencé (deux tables touchées ou plus) et pas encore créé : on ne le perd pas sans le dire
  const garderBrouillon = () => !!brouillon && brouillon.length >= 2 && !window.confirm(`Le groupe ${nomsDe(brouillon)} n'est pas encore créé. L'abandonner ?`);
  // Plan enregistré avant les groupes : ceux du relevé de l'ancien outil et son ordre, proposés en un geste (rien n'est repris d'office)
  const releve = reperes.groupes.length === 0 && reperes.ordre.length === 0 ? reprendreReleve(salles, PLAN_BELLO_MIO) : null;
  const aReprendre = releve && (releve.reperes.groupes.length > 0 || releve.reperes.ordre.length > 0) ? releve : null;
  const reprendre = () => {
    if (!aReprendre) return;
    setModifie(true); setReperes(aReprendre.reperes); setErreur(null);
    setNote(aReprendre.ecartes.length > 0 ? `${aReprendre.ecartes.length > 1 ? `Les groupes ${aReprendre.ecartes.join(", ")} n'ont pas été repris` : `Le groupe ${aReprendre.ecartes[0]} n'a pas été repris`} : une de ses tables n'est plus dans le plan, ou elles ne sont plus dans la même salle.` : null);
  };
  const premiereSalle = aReprendre ? salles.find((s) => s.tables.some((t) => cleTable(t.id) === aReprendre.reperes.ordre[0]))?.nom ?? "" : "";
  const boutonReleve = aReprendre && (
    <div style={{ display: "grid", gap: 8, fontSize: 13, lineHeight: 1.45 }}>
      <span style={{ color: MUTED }}>
        Ce plan n&apos;a encore ni groupe ni ordre d&apos;attribution. Le relevé de l&apos;ancien outil donne {aReprendre.reperes.groupes.length > 0 ? `${aReprendre.reperes.groupes.length > 1 ? "les groupes" : "le groupe"} ${aReprendre.reperes.groupes.map((g) => g.nom).join(" et ")}` : "aucun groupe applicable"}
        {aReprendre.reperes.ordre.length > 0 ? ` et le début de l'ordre (${aReprendre.reperes.ordre.length} rangs${premiereSalle ? `, en commençant par ${premiereSalle}` : ""})` : ""}. Tout reste modifiable ensuite, et rien n&apos;est enregistré avant « Enregistrer ».
      </span>
      <div><button type="button" style={{ ...BTN, minHeight: 40 }} onClick={reprendre}>Reprendre les groupes et l&apos;ordre du relevé</button></div>
    </div>
  );
  const creerGroupe = () => {
    if (!salle || !brouillon || brouillon.length < 2) return;
    if (reperes.groupes.length >= BORNES.groupes) { setErreur(`Pas plus de ${BORNES.groupes} groupes de tables.`); return; }
    const tables = brouillon.flatMap((id) => tableDe(id) ?? []), places = tables.reduce((n, t) => n + t.max, 0);
    // Proposé : au plus la somme des places ; au moins une personne de plus que la plus grande table, qui suffirait seule en dessous
    const g: GroupePlan = { id: nouvelId("g"), nom: tables.map((t) => t.nom).join("-").slice(0, BORNES.nomGroupe), salle: salle.id, tables: tables.map((t) => t.id),
      min: Math.min(60, places, Math.max(...tables.map((t) => t.max)) + 1), max: Math.min(60, places), enLigne: tables.every((t) => t.enLigne && !t.bloquee) };
    setModifie(true);
    setReperes((r) => ({ ...r, groupes: [...r.groupes, g] }));
    setBrouillon(null); setGroupeId(g.id);
  };
  const retirerGroupe = (id: string) => { setModifie(true); setReperes((r) => ({ groupes: r.groupes.filter((g) => g.id !== id), ordre: r.ordre.filter((k) => k !== cleGroupe(id)) })); setGroupeId(null); };

  // Ordre d'attribution : ce qui a été rangé, puis le reste dans l'ordre du plan (les tables salle par salle, puis les groupes)
  const toutesCles = [...salles.flatMap((s) => s.tables.map((t) => cleTable(t.id))), ...reperes.groupes.map((g) => cleGroupe(g.id))];
  const rangees = [...reperes.ordre.filter((k) => toutesCles.includes(k)), ...toutesCles.filter((k) => !reperes.ordre.includes(k))];
  const deplacer = (cle: string, vers: number) => {
    const de = rangees.indexOf(cle);
    if (de < 0 || vers < 0 || vers >= rangees.length || vers === de) return;
    const l = rangees.filter((k) => k !== cle);
    l.splice(vers, 0, cle);
    setModifie(true);
    setReperes((r) => ({ ...r, ordre: l }));
  };
  const changerVue = (v: Vue) => { if (v === vue || garderBrouillon()) return; setVue(v); setChoix(null); setBrouillon(null); setErreur(null); };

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

  const sallesRef = useRef(salles), reperesRef = useRef(reperes);
  useEffect(() => { sallesRef.current = salles; reperesRef.current = reperes; });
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
    // Un groupe en cours de création n'est pas dans le plan : l'enregistrement fermerait l'atelier en le perdant
    if (brouillon && brouillon.length >= 2) { setErreur("Un groupe est en cours : créez-le ou annulez-le avant d'enregistrer."); setVue("groupes"); return; }
    const aEnvoyer = planAvec(propre, { ...reperesRef.current, groupes: reperesRef.current.groupes.map((g) => ({ ...g, nom: g.nom.trim() })) });
    const groupesVus = new Set<string>();
    for (const g of aEnvoyer.groupes) {
      const montrer = () => { setVue("groupes"); setSalleId(g.salle); setChoix(null); setBrouillon(null); setGroupeId(g.id); };
      if (!g.nom) { setErreur(`Le groupe des tables ${g.tables.join(" + ")} n'a pas de nom.`); montrer(); return; }
      if (groupesVus.has(cleNom(g.nom))) { setErreur(`Deux groupes de tables s'appellent ${g.nom}.`); montrer(); return; }
      groupesVus.add(cleNom(g.nom));
    }
    setEnvoi(true); setErreur(null);
    const res = await fetchApi("/api/reservations/plan", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ plan: aEnvoyer, version }) }).catch(() => null);
    setEnvoi(false);
    if (!res || !res.ok) { setErreur(res ? ((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? "Les plans n'ont pas pu être enregistrés." : "Connexion perdue : les plans ne sont pas enregistrés."); return; }
    const j = (await res.json()) as { plan: unknown; version?: string | null };
    enregistre(lirePlan(j.plan), j.version ?? null);
  };
  const quitter = () => {
    if (brouillon && brouillon.length > 0 && !window.confirm(`Le groupe en cours (${nomsDe(brouillon)}) n'est pas créé. Quitter quand même ?`)) return;
    if (!modifie || window.confirm("Quitter sans enregistrer les plans ?")) fermer();
  };

  const table = choix?.genre === "table" ? salle?.tables.find((t) => t.id === choix.id) ?? null : null;
  const decor = choix?.genre === "decor" ? salle?.decors.find((d) => d.id === choix.id) ?? null : null;
  // La poignée : un point noir dans une zone de 36 px, assez large pour un doigt
  const poignee: CSSProperties = { position: "absolute", right: -18, bottom: -18, width: 36, height: 36, display: "grid", placeItems: "center", cursor: "nwse-resize", touchAction: "none", zIndex: 5 };
  const point: CSSProperties = { width: 16, height: 16, borderRadius: 8, background: "#1a1a1a", border: "2px solid #fff" };
  const bloc: CSSProperties = { ...CADRE, padding: 14, display: "grid", gap: 12, alignContent: "start" };
  const etatTable = (t: TablePlan) => (t.bloquee ? "bloquee" : t.enLigne ? "en_ligne" : "telephone");

  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 1000, background: "#f2ede4", overflow: "auto" }}>
      <div style={{ maxWidth: 1500, margin: "0 auto", padding: bureau ? "18px 28px" : "12px 14px", display: "grid", gap: 14 }}>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
          <div style={{ flex: 1, minWidth: 200 }}>
            <h1 style={h1(bureau)}>Plans de salle</h1>
            <div style={{ color: MUTED, fontSize: 13 }}>{vue === "tables" ? "Dessinez chaque salle à sa taille, posez les tables et faites-les glisser à leur place" : vue === "groupes" ? "Les tables que l'on réunit pour un groupe, et pour combien de couverts" : "Qui passe en premier quand plusieurs tables conviennent autant"}</div>
          </div>
          <button type="button" style={BTN} onClick={quitter}>Fermer</button>
          <button type="button" style={{ ...PLEIN, opacity: envoi || !modifie ? 0.6 : 1 }} disabled={envoi || !modifie} onClick={() => void enregistrer()}>{envoi ? "Enregistrement…" : "Enregistrer"}</button>
        </div>
        {erreur && <div style={{ ...CADRE, padding: "10px 14px", boxShadow: `inset 6px 0 0 ${MAUVAIS}`, color: MAUVAIS, fontSize: 13.5 }}>{erreur}</div>}
        {note && <div style={{ ...CADRE, padding: "10px 14px", boxShadow: `inset 6px 0 0 ${ATTENTION}`, fontSize: 13.5, display: "flex", gap: 10, alignItems: "center" }}><span style={{ flex: 1 }}>{note}</span><button type="button" style={BTN} onClick={() => setNote(null)}>Fermer</button></div>}

        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
          {VUES.map((v) => <button key={v} type="button" style={{ ...filtre(vue === v), minHeight: 40 }} onClick={() => changerVue(v)}>{LIBELLE_VUE[v]}{v === "groupes" && reperes.groupes.length > 0 ? ` · ${reperes.groupes.length}` : ""}</button>)}
        </div>

        {vue !== "ordre" && (
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
            {salles.map((s) => <button key={s.id} type="button" style={filtre(s.id === salle?.id)} onClick={() => { if (s.id === salle?.id || garderBrouillon()) return; setSalleId(s.id); setChoix(null); setGroupeId(null); setBrouillon(null); }}>{s.nom || "Sans nom"} · {s.tables.length}</button>)}
            {vue === "tables" && <button type="button" style={BTN} onClick={ajouterSalle}>Ajouter une salle</button>}
          </div>
        )}

        {vue === "ordre" && (
          <div style={{ display: "grid", gap: 10, maxWidth: 720 }}>
            <div style={{ fontSize: 13.5, color: MUTED, lineHeight: 1.5 }}>
              Pour chaque réservation, le cahier et le site proposent la table, ou le groupe de tables, qui laisse le moins de places vides.
              Quand plusieurs conviennent autant, c&apos;est le premier de cette liste qui est proposé. Une table bloquée n&apos;est jamais proposée, où qu&apos;elle soit dans la liste.
            </div>
            {boutonReleve}
            {reperes.ordre.length > 0 && <div><button type="button" style={BTN} onClick={() => { if (window.confirm("Revenir à l'ordre du plan : les tables salle par salle, puis les groupes ?")) { setModifie(true); setReperes((r) => ({ ...r, ordre: [] })); } }}>Revenir à l&apos;ordre du plan</button></div>}
            <div style={CADRE}>
              {rangees.map((cle, i) => {
                const g = reperes.groupes.find((x) => cleGroupe(x.id) === cle);
                const s = g ? salles.find((x) => x.id === g.salle) : salles.find((x) => x.tables.some((t) => cleTable(t.id) === cle));
                const t = g ? null : s?.tables.find((x) => cleTable(x.id) === cle);
                const nomsGroupe = g ? g.tables.map((id) => s?.tables.find((x) => x.id === id)?.nom || "?").join(" + ") : "";
                return (
                  <div key={cle} style={{ display: "flex", flexWrap: "wrap", gap: bureau ? 10 : 6, alignItems: "center", padding: "6px 10px 6px 14px", borderBottom: i < rangees.length - 1 ? `1px solid ${BORD_LIGNE}` : "none" }}>
                    {/* Le rang se tape : une table du bas de la liste remonte en une fois */}
                    <Nombre nom={`Rang ${g ? `du groupe ${g.nom}` : `de la table ${t?.nom || "?"}`}`} valeur={i + 1} min={1} max={rangees.length} large={52} surChange={(n) => deplacer(cle, n - 1)} />
                    <div style={{ flex: 1, minWidth: 0, display: "grid", gap: 2 }}>
                      <span style={{ fontSize: 14, fontWeight: 700 }}>{g ? `Groupe ${g.nom}` : `Table ${t?.nom || "?"}`}</span>
                      <span style={{ fontSize: 12, color: MUTED }}>
                        {s?.nom || "Sans nom"} · {g ? `${nomsGroupe} · ${g.min === g.max ? g.max : `${g.min} à ${g.max}`} couverts` : `${t?.max ?? 0} p`}
                        {t?.bloquee ? " · bloquée" : (g ? !g.enLigne : t && !t.enLigne) ? " · téléphone seulement" : ""}
                      </span>
                    </div>
                    {/* Téléphone : les boutons passent sur une seconde ligne, le nom garde toute la largeur */}
                    <div style={{ display: "flex", gap: bureau ? 10 : 6, justifyContent: "flex-end", ...(bureau ? {} : { flexBasis: "100%" }) }}>
                      <button type="button" aria-label="Mettre en premier" title="Mettre en premier" style={{ ...CARRE, width: "auto", padding: "0 12px", fontSize: 13, opacity: i === 0 ? 0.35 : 1 }} disabled={i === 0} onClick={() => deplacer(cle, 0)}>En premier</button>
                      <button type="button" aria-label="Monter" title="Monter" style={{ ...CARRE, opacity: i === 0 ? 0.35 : 1 }} disabled={i === 0} onClick={() => deplacer(cle, i - 1)}>↑</button>
                      <button type="button" aria-label="Descendre" title="Descendre" style={{ ...CARRE, opacity: i === rangees.length - 1 ? 0.35 : 1 }} disabled={i === rangees.length - 1} onClick={() => deplacer(cle, i + 1)}>↓</button>
                    </div>
                  </div>
                );
              })}
              {rangees.length === 0 && <div style={{ padding: 14, color: MUTED, fontSize: 13 }}>Aucune table dans les plans.</div>}
            </div>
          </div>
        )}

        {vue !== "ordre" && salle && (
          <div style={{ display: "grid", gap: 14, gridTemplateColumns: bureau ? "minmax(0, 1fr) 300px" : "minmax(0, 1fr)", alignItems: "start" }}>
            <div style={{ display: "grid", gap: 10 }}>
              {vue === "tables" ? (
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                  <span style={INTERTITRE}>Ajouter</span>
                  {FORMES.map((f) => <button key={f} type="button" style={BTN} onClick={() => ajouterTable(f)}>Table {LIBELLE_FORME[f].toLowerCase()}</button>)}
                  <button type="button" style={BTN} onClick={ajouterDecor}>Mur, bar ou comptoir</button>
                </div>
              ) : (
                <div style={{ fontSize: 13, color: MUTED }}>
                  {brouillon ? "Touchez les tables à réunir, puis « Créer le groupe »." : groupe ? `Groupe ${groupe.nom || "sans nom"} : touchez une table pour l'ajouter ou l'enlever.` : "Touchez une table pour commencer un groupe, ou choisissez un groupe dans la liste."}
                </div>
              )}
              <div ref={cadre} onPointerMove={bouger} onPointerUp={lacher} onPointerCancel={lacher} onPointerDown={() => { if (!geste.current) setChoix(null); }}
                style={{ ...FOND_SALLE, overflow: "visible", aspectRatio: `${salle.largeur} / ${salle.profondeur}`, touchAction: "none", userSelect: "none",
                  backgroundImage: `linear-gradient(to right, #ebe4d6 1px, transparent 1px), linear-gradient(to bottom, #ebe4d6 1px, transparent 1px)`, backgroundSize: `${100 / salle.largeur}% ${100 / salle.profondeur}%` }}>
                {salle.decors.map((d) => (
                  <div key={d.id} onPointerDown={vue === "tables" ? (e) => prendre("decor", d.id, "glisser", e, d) : undefined}
                    style={{ ...boite(d, salle), ...DECOR, overflow: "visible", cursor: vue === "tables" ? "grab" : "default", boxShadow: decor?.id === d.id ? "0 0 0 2px #1a1a1a" : "none", zIndex: decor?.id === d.id ? 3 : 0 }}>
                    <span style={{ overflow: "hidden", maxWidth: "100%" }}>{d.nom}</span>
                    {decor?.id === d.id && <span style={poignee} onPointerDown={(e) => prendre("decor", d.id, "taille", e, d)}><span style={point} /></span>}
                  </div>
                ))}
                {salle.tables.map((t) => {
                  // Dans la vue des groupes, une table ne se déplace pas : la toucher l'ajoute au groupe ou l'en enlève
                  const cote = (Math.min(t.l, t.p) / 100) * pxParMetre, choisie = vue === "tables" ? table?.id === t.id : allumees.has(t.id);
                  return (
                    <div key={t.id} role={vue === "groupes" ? "button" : undefined} aria-pressed={vue === "groupes" ? choisie : undefined}
                      onPointerDown={vue === "tables" ? (e) => prendre("table", t.id, "glisser", e, t) : (e) => e.stopPropagation()} onClick={vue === "groupes" ? () => toucherTable(t.id) : undefined}
                      style={{ ...boite(t, salle), borderRadius: t.forme === "rond" ? "50%" : Math.max(3, cote * 0.12), border: `1px ${t.bloquee ? "dashed" : "solid"} ${choisie ? SOMBRE : t.bloquee ? FAIBLE : BORD}`, background: "#fff", color: t.bloquee ? FAIBLE : SOMBRE,
                        display: "grid", placeContent: "center", justifyItems: "center", cursor: vue === "tables" ? "grab" : "pointer", lineHeight: 1.1, boxShadow: choisie ? `0 0 0 ${vue === "groupes" ? 3 : 2}px ${SOMBRE}` : "none", zIndex: choisie ? 4 : 1 }}>
                      <span style={{ fontFamily: OSWALD, fontWeight: 700, fontSize: Math.max(9, Math.min(16, cote * 0.3)) }}>{t.nom || "?"}</span>
                      {cote >= 34 && <span style={{ fontSize: Math.max(8, Math.min(11, cote * 0.19)), color: t.bloquee ? FAIBLE : MUTED }}>{t.bloquee ? "bloquée" : `${t.max} p`}</span>}
                      {choisie && vue === "tables" && <span style={poignee} onPointerDown={(e) => prendre("table", t.id, "taille", e, t)}><span style={point} /></span>}
                    </div>
                  );
                })}
              </div>
              <div style={{ fontSize: 12, color: FAIBLE }}>Un carreau = 1 mètre · {salle.tables.length} tables · {salle.tables.reduce((n, t) => n + t.max, 0)} places{vue === "tables" ? " · la poignée noire d'un élément choisi change sa taille" : " · cerclées de noir : les tables du groupe"}{salle.tables.some((t) => t.bloquee) ? " · en pointillé : table bloquée" : ""}</div>
            </div>

            {vue === "groupes" && (
              <div style={{ display: "grid", gap: 14 }}>
                <div style={bloc}>
                  <span style={INTERTITRE}>Groupes de tables · {salle.nom || "Sans nom"}</span>
                  <div style={{ fontSize: 13, color: MUTED, lineHeight: 1.45 }}>
                    Un groupe réunit des tables de cette salle pour un nombre de couverts donné. Pour ce nombre de couverts, le cahier et le site ne réunissent alors plus d&apos;autres tables d&apos;eux-mêmes : seuls les groupes servent. Pour les tailles qu&apos;aucun groupe ne couvre, ils réunissent encore des tables voisines. À la main, vous réunissez ce que vous voulez.
                  </div>
                  {boutonReleve}
                  {groupesSalle.length === 0 && !brouillon && <div style={{ fontSize: 13, color: FAIBLE }}>Aucun groupe dans cette salle.</div>}
                  <div style={{ display: "grid", gap: 6 }}>
                    {groupesSalle.map((g) => (
                      <button key={g.id} type="button" style={{ ...filtre(groupe?.id === g.id), borderRadius: 12, minHeight: 44, textAlign: "left", whiteSpace: "normal", display: "grid", gap: 2 }} onClick={() => { setBrouillon(null); setErreur(null); setGroupeId(groupe?.id === g.id ? null : g.id); }}>
                        <span>{g.nom || "Sans nom"}</span>
                        <span style={{ fontWeight: 400, fontSize: 12, color: MUTED }}>{nomsDe(g.tables)} · {g.min === g.max ? g.max : `${g.min} à ${g.max}`} couverts · {g.enLigne ? "en ligne et téléphone" : "téléphone seulement"}</span>
                        {g.max > placesDe(g.tables) && <span style={{ fontWeight: 600, fontSize: 12, color: ATTENTION }}>Proposé jusqu&apos;à {g.max} couverts pour {placesDe(g.tables)} places</span>}
                      </button>
                    ))}
                  </div>
                  {!brouillon && <div><button type="button" style={{ ...BTN, minHeight: 40 }} onClick={() => { setErreur(null); setGroupeId(null); setBrouillon([]); }}>Nouveau groupe</button></div>}
                </div>

                {brouillon && (
                  <div style={bloc}>
                    <span style={INTERTITRE}>Nouveau groupe</span>
                    <div style={{ fontSize: 13 }}>{brouillon.length === 0 ? "Touchez sur le plan les tables à réunir." : <><b>{nomsDe(brouillon)}</b> <span style={{ color: MUTED }}>· {placesDe(brouillon)} places</span></>}</div>
                    {brouillon.length === 1 && <div style={{ fontSize: 12.5, color: MUTED }}>Encore une table au moins.</div>}
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      <button type="button" style={{ ...PLEIN, minHeight: 40, opacity: brouillon.length < 2 ? 0.6 : 1 }} disabled={brouillon.length < 2} onClick={creerGroupe}>Créer le groupe</button>
                      <button type="button" style={{ ...BTN, minHeight: 40 }} onClick={() => setBrouillon(null)}>Annuler</button>
                    </div>
                  </div>
                )}

                {groupe && (() => {
                  const tables = groupe.tables.flatMap((id) => tableDe(id) ?? []), places = placesDe(groupe.tables);
                  const bloquees = tables.filter((t) => t.bloquee).map((t) => t.nom), auTelephone = tables.filter((t) => !t.enLigne && !t.bloquee).map((t) => t.nom);
                  return (
                    <div key={groupe.id} style={bloc}>
                      <span style={INTERTITRE}>Le groupe</span>
                      <Ligne titre="Nom"><input value={groupe.nom} maxLength={BORNES.nomGroupe} onChange={(e) => changerGroupe(groupe.id, { nom: e.target.value })} style={CHAMP} /></Ligne>
                      <div style={{ fontSize: 13 }}><span style={{ color: MUTED, fontSize: 12, display: "block", marginBottom: 4 }}>Tables réunies</span><b>{nomsDe(groupe.tables)}</b> <span style={{ color: MUTED }}>· {places} places</span></div>
                      <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                        <Ligne titre="Couverts, au moins"><Nombre surSaisie={marquer} valeur={groupe.min} min={1} max={60} surChange={(n) => changerGroupe(groupe.id, { min: n, max: Math.max(n, groupe.max) })} /></Ligne>
                        <Ligne titre="Au plus"><Nombre surSaisie={marquer} valeur={groupe.max} min={1} max={60} surChange={(n) => changerGroupe(groupe.id, { max: n, min: Math.min(n, groupe.min) })} /></Ligne>
                      </div>
                      {groupe.max !== places && <div><button type="button" style={BTN} onClick={() => changerGroupe(groupe.id, { max: Math.min(60, places), min: Math.min(groupe.min, places) })}>Au plus {Math.min(60, places)}, la somme des places</button></div>}
                      <div style={{ display: "grid", gap: 4, fontSize: 13 }}><span style={{ color: MUTED, fontSize: 12 }}>Réservation</span>
                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                          <button type="button" style={filtre(groupe.enLigne)} onClick={() => changerGroupe(groupe.id, { enLigne: true })}>En ligne et téléphone</button>
                          <button type="button" style={filtre(!groupe.enLigne)} onClick={() => changerGroupe(groupe.id, { enLigne: false })}>Téléphone seulement</button>
                        </div>
                      </div>
                      {bloquees.length > 0 && <div style={{ fontSize: 12.5, color: ATTENTION }}>{bloquees.length > 1 ? `Les tables ${bloquees.join(", ")} sont bloquées` : `La table ${bloquees[0]} est bloquée`} : ce groupe ne sera pas proposé tant qu&apos;elle{bloquees.length > 1 ? "s le sont" : " l'est"}.</div>}
                      {groupe.enLigne && auTelephone.length > 0 && <div style={{ fontSize: 12.5, color: ATTENTION }}>{auTelephone.length > 1 ? `Les tables ${auTelephone.join(", ")} se réservent` : `La table ${auTelephone[0]} se réserve`} au téléphone seulement : ce groupe ne sera pas proposé en ligne.</div>}
                      <div><button type="button" style={{ ...BTN, color: MAUVAIS, border: "none", background: "none", padding: "4px 0" }} onClick={() => retirerGroupe(groupe.id)}>Retirer ce groupe</button></div>
                    </div>
                  );
                })()}
              </div>
            )}

            {vue === "tables" && <div style={{ display: "grid", gap: 14 }}>
              <div style={bloc}>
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
                <div key={table.id} style={bloc}>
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
                  <div style={{ display: "grid", gap: 4, fontSize: 13 }}><span style={{ color: MUTED, fontSize: 12 }}>Réservation</span>
                    <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                      <button type="button" style={filtre(etatTable(table) === "en_ligne")} onClick={() => changerTable(table.id, { enLigne: true, bloquee: false })}>En ligne et téléphone</button>
                      <button type="button" style={filtre(etatTable(table) === "telephone")} onClick={() => changerTable(table.id, { enLigne: false, bloquee: false })}>Téléphone seulement</button>
                      <button type="button" style={filtre(etatTable(table) === "bloquee")} onClick={() => changerTable(table.id, { bloquee: true })}>Bloquée</button>
                    </div>
                    <span style={{ color: MUTED, fontSize: 12 }}>
                      {etatTable(table) === "en_ligne" ? "Proposée par le cahier et par le site." : etatTable(table) === "telephone" ? "Proposée par le cahier, jamais par le site." : "Jamais proposée, ni par le cahier ni par le site. À la main, elle reste choisissable."}
                    </span>
                    {reperes.groupes.some((g) => g.tables.includes(table.id)) && <span style={{ color: MUTED, fontSize: 12 }}>Sert dans : {reperes.groupes.filter((g) => g.tables.includes(table.id)).map((g) => g.nom || "sans nom").join(", ")}.</span>}
                  </div>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {table.forme === "rectangle" && <button type="button" style={BTN} onClick={() => changerTable(table.id, { l: table.p, p: table.l })}>Tourner</button>}
                    <button type="button" style={BTN} onClick={() => ajouterTable(table.forme, table)}>Dupliquer</button>
                    <button type="button" style={{ ...BTN, color: MAUVAIS, border: "none", background: "none" }} onClick={retirer}>Retirer</button>
                  </div>
                </div>
              )}
              {decor && (
                <div key={decor.id} style={bloc}>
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
              {!table && !decor && <div style={{ ...bloc, color: MUTED, fontSize: 13 }}>Touchez une table pour changer son nom, sa forme, sa taille ou ses places.</div>}
            </div>}
          </div>
        )}
      </div>
    </div>
  );
}
