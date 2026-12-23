"use client";

import { getCategoryColor } from "@/lib/categoryColors";
import { BlocAllergenes } from "./BlocAllergenes";
import { triParLibelle } from "@/lib/tri";

import React, { useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useProfile } from "@/lib/ProfileContext";
import { useTablette } from "@/lib/tablette/store";
import { fetchApi, openApiFile } from "@/lib/fetchApi";
import { useBureau } from "@/hooks/useBureau";
import { VoletDroit } from "@/components/produits/BaseProduits";
import { OSWALD } from "@/components/TuileProduit";
import { Tuile } from "@/components/ui/Tuile";
import { EtatVide } from "@/components/ui/EtatVide";
import { CelluleProduit, TableauMobile } from "@/components/ui/TableauMobile";
import { couleurTexteSur, styleBarreCategorie } from "@/lib/styleCategories";
import { VueFiches } from "./VueFiches";
import { VoletProduitHote } from "@/components/produits/VoletProduitHote";
import { useDonneesCarte } from "./useDonneesCarte";
import FicheWizard from "@/components/fiche/FicheWizard";
import { useEtablissement } from "@/lib/EtablissementContext";
import { prechargerReferentielFiche } from "@/lib/referentielFiche";
import type { ArticleCarte, ReponseCarte } from "@/app/api/carte/route";

/**
 * Carte (maquette validée le 09/10/2026) : une seule page qui réunit les touches de caisse Popina
 * (vue Articles), les fiches techniques et les préparations. Les lignes
 * de la vue Articles sont les touches Popina : prix de vente de la caisse, coût matière de la fiche
 * (ou prix d'achat du produit relié), food cost et marge. Tableau plat de A à Z par défaut, ou
 * accordéons par catégorie de caisse ; un clic ouvre le volet de lecture, « Modifier la fiche »
 * ouvre la fiche complète. Les équipiers sans accès aux valeurs monétaires n'ont pas la vue Articles.
 */

export type VueCarte = "articles" | "fiches";

/** Fiche ouverte dans le volet de droite : existante (recipeId) ou à créer depuis une touche de caisse */
export type EditionFiche = { recipeId?: string; nom?: string; popina?: string; prix?: number; cat?: string };

export function VoletFiche({ edition, onFermer, onEnregistre }: { edition: EditionFiche; onFermer: () => void; onEnregistre: (id: string) => void }) {
  return (
    <VoletDroit titre={edition.recipeId ? "Modifier la fiche" : "Nouvelle fiche"} sousTitre={edition.recipeId ? "La fiche complète, enregistrée en bas." : edition.nom ? `Depuis la touche « ${edition.nom} »` : "Pizza, plat, cocktail ou préparation"} largeur={900} onFermer={onFermer}>
      <FicheWizard key={edition.recipeId ?? `new-${edition.popina ?? edition.cat ?? ""}`} enVolet recipeId={edition.recipeId} initialNom={edition.nom} initialPrixTtc={edition.prix ?? null} initialPopinaId={edition.popina ?? null} initialCategorie={edition.cat} onFermer={onFermer} onEnregistre={onEnregistre} />
    </VoletDroit>
  );
}

const BORD = "#ddd6c8";
const MUTED = "#6f6a61";
const FAIBLE = "#a39d92";
const BON = "#4a6741";
import { REGLE_PIZZE } from "@/lib/cave/accords";
const ATTENTION = "#b7791f";
const MAUVAIS = "#b4443a";
const ACCENT = "#D4775A";

// Couleurs : src/lib/categoryColors.ts (une seule palette pour toute l'app, 29/10/2026)
const CATEGORIES: { cle: string; libelle: string; couleur: string; cuisine: boolean }[] = [
  { cle: "PIZZE", libelle: "Pizze", couleur: getCategoryColor("PIZZE"), cuisine: true },
  { cle: "ANTIPASTI", libelle: "Antipasti", couleur: getCategoryColor("ANTIPASTI"), cuisine: true },
  { cle: "CUCINA", libelle: "Cucina", couleur: getCategoryColor("CUCINA"), cuisine: true },
  { cle: "DOLCI", libelle: "Dolci", couleur: getCategoryColor("DOLCI"), cuisine: true },
  { cle: "VINI", libelle: "Vini", couleur: getCategoryColor("VINI"), cuisine: false },
  { cle: "DIGESTIVI", libelle: "Digestivi", couleur: getCategoryColor("DIGESTIVI"), cuisine: false },
  { cle: "ALCOOL", libelle: "Alcool", couleur: getCategoryColor("ALCOOL"), cuisine: false },
  { cle: "BEVANDE", libelle: "Bevande", couleur: getCategoryColor("BEVANDE"), cuisine: false },
  { cle: "BEVANDE CALDE", libelle: "Bevande calde", couleur: getCategoryColor("BEVANDE CALDE"), cuisine: false },
  { cle: "MESSAGES", libelle: "Messages", couleur: getCategoryColor("MESSAGES"), cuisine: false },
];
const CAT_PAR_CLE = new Map(CATEGORIES.map((c) => [c.cle, c]));
const infoCategorie = (cle: string) => CAT_PAR_CLE.get(cle) ?? { cle, libelle: cle.charAt(0) + cle.slice(1).toLowerCase(), couleur: "#939597", cuisine: false };
/** Catégorie de caisse → catégorie de fiche pré-remplie quand on crée la fiche depuis la touche */
const CAT_FICHE: Record<string, string> = { PIZZE: "pizza", ANTIPASTI: "antipasti", CUCINA: "plat_cuisine", DOLCI: "dessert" };

type Verdict = { libelle: string; couleur: string; fond: string; niveau: "bon" | "attention" | "mauvais" };
/** Verdict food cost (règles de la maquette) : Excellent < 20 %, Bon < 28 %, Correct < 35 %, Élevé au-delà ; « À vérifier » quand la fiche est manifestement fausse. */
function verdictFoodCost(fc: number | null): Verdict | null {
  if (fc == null) return null;
  if (fc > 60 || fc < 5) return { libelle: "À vérifier", couleur: MAUVAIS, fond: "rgba(180,68,58,0.12)", niveau: "mauvais" };
  if (fc < 20) return { libelle: "Excellent", couleur: BON, fond: "rgba(74,103,65,0.12)", niveau: "bon" };
  if (fc < 28) return { libelle: "Bon", couleur: BON, fond: "rgba(74,103,65,0.12)", niveau: "bon" };
  if (fc < 35) return { libelle: "Correct", couleur: ATTENTION, fond: "rgba(183,121,31,0.12)", niveau: "attention" };
  return { libelle: "Élevé", couleur: MAUVAIS, fond: "rgba(180,68,58,0.12)", niveau: "mauvais" };
}

const euros = (n: number) => `${n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
const pct = (n: number) => `${n.toLocaleString("fr-FR", { minimumFractionDigits: n >= 100 ? 0 : 1, maximumFractionDigits: n >= 100 ? 0 : 1 })} %`;
const qte = (q: number | null, u: string | null) => (q == null ? "—" : `${q.toLocaleString("fr-FR", { maximumFractionDigits: 2 })} ${u ?? ""}`.trim());

const TH_PLAT: CSSProperties = { background: "#faf7f1", textAlign: "left", fontSize: 10.5, letterSpacing: ".08em", textTransform: "uppercase", color: FAIBLE, padding: "8px 16px", borderBottom: `1px solid ${BORD}`, fontWeight: 600, whiteSpace: "nowrap" };
const TD_PLAT: CSSProperties = { padding: "11px 16px", borderBottom: "1px solid #f0ebe2", verticalAlign: "middle", fontSize: 13 };
/** Tableaux dans les accordéons (maquette) : en-tête en petites capitales discrètes, lignes plus serrées, séparateurs plus légers */
const TH_SEC: CSSProperties = { background: "#faf7f1", textAlign: "left", fontSize: 10.5, letterSpacing: ".08em", textTransform: "uppercase", color: FAIBLE, padding: "8px 14px", borderBottom: `1px solid ${BORD}`, fontWeight: 600, whiteSpace: "nowrap" };
const TD_SEC: CSSProperties = { padding: "10px 14px", borderBottom: "1px solid #f0ebe2", verticalAlign: "middle", fontSize: 13 };
const BTN: CSSProperties = { height: 36, padding: "0 14px", borderRadius: 10, border: `1px solid ${BORD}`, background: "#fff", fontSize: 13, fontWeight: 600, cursor: "pointer", fontFamily: "inherit", color: "#1a1a1a", whiteSpace: "nowrap" };
const SELECT: CSSProperties = { height: 36, padding: "0 10px", borderRadius: 10, border: `1px solid ${BORD}`, background: "#fff", fontSize: 12.5, fontFamily: "inherit", color: "#1a1a1a", maxWidth: "100%" };
const PETIT: CSSProperties = { fontSize: 12, fontWeight: 700, padding: "4px 10px", borderRadius: 8, border: `1px solid ${ACCENT}`, background: "#fff", cursor: "pointer", fontFamily: "inherit", color: ACCENT, whiteSpace: "nowrap" };

// Affichage plat ou par catégorie, mémorisé sur l'appareil (même mécanique que la Base produits)
const CLE = "carte:affichage";
const abonnes = new Set<() => void>();
const lire = (): "az" | "cat" => { try { return localStorage.getItem(CLE) === "cat" ? "cat" : "az"; } catch { return "az"; } };
const ecrire = (v: "az" | "cat") => { try { localStorage.setItem(CLE, v); } catch { /* navigation privée */ } abonnes.forEach((f) => f()); };
const abonner = (f: () => void) => { abonnes.add(f); return () => { abonnes.delete(f); }; };

function Chip({ fond, couleur, bord, children }: { fond: string; couleur: string; bord?: string; children: ReactNode }) {
  return <span style={{ display: "inline-block", fontSize: 12, fontWeight: 600, padding: "3px 10px", borderRadius: 999, whiteSpace: "nowrap", background: fond, color: couleur, border: bord ? `1px solid ${bord}` : "none" }}>{children}</span>;
}
function ChipCategorie({ cle }: { cle: string }) {
  const c = infoCategorie(cle);
  return <Chip fond={`${c.couleur}1a`} couleur={couleurTexteSur(c.couleur) === "#fff" ? c.couleur : "#7a4a2a"} bord={`${c.couleur}66`}>{c.libelle}</Chip>;
}
function ChipFoodCost({ a }: { a: ArticleCarte }) {
  const v = verdictFoodCost(a.food_cost);
  if (!v || a.food_cost == null) return <span style={{ color: FAIBLE }}>—</span>;
  return <Chip fond={v.fond} couleur={v.couleur} bord={`${v.couleur}55`}>{pct(a.food_cost)}</Chip>;
}
function FoodCostTexte({ a }: { a: ArticleCarte }) {
  const v = verdictFoodCost(a.food_cost);
  if (!v || a.food_cost == null) return <span style={{ color: FAIBLE }}>—</span>;
  return <span style={{ fontWeight: 600, color: v.couleur, fontVariantNumeric: "tabular-nums" }}><Point couleur={v.couleur} />{pct(a.food_cost)}</span>;
}
function Point({ couleur }: { couleur: string }) {
  return <span style={{ display: "inline-block", width: 7, height: 7, borderRadius: "50%", background: couleur, marginRight: 7, verticalAlign: 1 }} />;
}
const STATUTS: Record<string, string> = { publiee: "publiée", validee: "validée", brouillon: "brouillon" };
function libelleLien(a: ArticleCarte): string {
  if (a.lien === "fiche" && a.fiche) return a.fiche.categorie === "pizza" ? "Fiche pizza" : a.fiche.categorie === "cocktail" ? "Fiche cocktail" : a.fiche.categorie === "preparation" ? "Préparation" : "Fiche cuisine";
  if (a.lien === "produit" && a.produit) return `Produit · ${a.produit.nom}`;
  if (a.lien_orphelin) return "Lien à refaire";
  return "Non relié";
}

/* ── Relier une touche à une fiche ou un produit ─────────────────────────── */

type Candidat = { id: string; name: string; supplier?: string | null };

function PanneauRelier({ article, onFait, onAnnuler }: { article: ArticleCarte; onFait: () => void; onAnnuler: () => void }) {
  const [type, setType] = useState<"kitchen" | "ingredient">(infoCategorie(article.categorie).cuisine ? "kitchen" : "ingredient");
  const [q, setQ] = useState(article.nom);
  const [resultats, setResultats] = useState<Candidat[]>([]);
  const [recherche, setRecherche] = useState(false);
  const [enregistrement, setEnregistrement] = useState<string | null>(null);
  const minuterie = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (minuterie.current) clearTimeout(minuterie.current);
    if (!q.trim()) return;
    minuterie.current = setTimeout(async () => {
      setRecherche(true);
      try {
        const res = await fetchApi("/api/popina-catalogue", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type, q }) });
        const data = await res.json();
        setResultats(Array.isArray(data) ? data : []);
      } catch { setResultats([]); }
      setRecherche(false);
    }, 250);
    return () => { if (minuterie.current) clearTimeout(minuterie.current); };
  }, [q, type]);

  async function relier(c: Candidat) {
    setEnregistrement(c.id);
    const res = await fetchApi("/api/popina-catalogue", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ popina_product_id: article.id, linked_type: type, linked_id: c.id }) });
    setEnregistrement(null);
    if (!res.ok) { alert("Le lien n'a pas pu être enregistré."); return; }
    onFait();
  }

  const onglet = (v: "kitchen" | "ingredient", libelle: string) => (
    <button type="button" onClick={() => setType(v)} style={{ padding: "6px 12px", borderRadius: 8, border: "none", fontSize: 12.5, fontWeight: 700, cursor: "pointer", fontFamily: "inherit", background: type === v ? "#fff" : "transparent", color: type === v ? "#1a1a1a" : MUTED, boxShadow: type === v ? "0 1px 4px rgba(0,0,0,0.08)" : "none" }}>{libelle}</button>
  );

  return (
    <div style={{ border: `1px solid ${ACCENT}`, borderRadius: 12, padding: 14, display: "grid", gap: 10, background: "#fffaf7" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
        <b style={{ fontSize: 13 }}>Relier la touche « {article.nom} »</b>
        <span style={{ display: "inline-flex", background: "#ece4d4", borderRadius: 10, padding: 3, gap: 3, marginLeft: "auto" }}>{onglet("kitchen", "Fiche technique")}{onglet("ingredient", "Produit")}</span>
      </div>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={type === "kitchen" ? "Nom de la fiche…" : "Nom du produit…"} autoFocus
        style={{ height: 36, padding: "0 12px", borderRadius: 10, border: `1px solid ${BORD}`, fontSize: 13, fontFamily: "inherit", outline: "none" }} />
      <div style={{ maxHeight: 220, overflowY: "auto", display: "grid", gap: 2 }}>
        {recherche && <div style={{ fontSize: 12.5, color: MUTED, padding: "6px 2px" }}>Recherche…</div>}
        {!recherche && q.trim() && resultats.length === 0 && <div style={{ fontSize: 12.5, color: MUTED, padding: "6px 2px" }}>Rien trouvé. Essaie un autre mot, ou crée la fiche.</div>}
        {q.trim() && resultats.map((c) => (
          <button key={c.id} type="button" disabled={enregistrement != null} onClick={() => relier(c)}
            style={{ display: "flex", justifyContent: "space-between", gap: 8, textAlign: "left", padding: "8px 10px", borderRadius: 8, border: `1px solid ${BORD}`, background: "#fff", cursor: "pointer", fontFamily: "inherit", fontSize: 13, opacity: enregistrement && enregistrement !== c.id ? 0.5 : 1 }}>
            <span style={{ fontWeight: 600 }}>{c.name}</span>
            <span style={{ color: MUTED, fontSize: 12 }}>{enregistrement === c.id ? "Enregistrement…" : c.supplier ?? ""}</span>
          </button>
        ))}
      </div>
      <div style={{ display: "flex", justifyContent: "flex-end" }}>
        <button type="button" onClick={onAnnuler} style={{ ...BTN, height: 32 }}>Annuler</button>
      </div>
    </div>
  );
}

/* ── Dose (touche reliée à un produit : une bouteille vendue au verre) ───── */

function PanneauDose({ article, onFait }: { article: ArticleCarte; onFait: () => void }) {
  const initiale = article.produit?.dose?.match(/^([\d.,]+)\s*(cl|pcs|g|ml)?/i);
  const [dose, setDose] = useState(initiale ? initiale[1].replace(",", ".") : "");
  const [unite, setUnite] = useState<"cl" | "pcs">(initiale && initiale[2]?.toLowerCase() === "pcs" ? "pcs" : "cl");
  const [occupe, setOccupe] = useState(false);

  async function enregistrer() {
    if (!article.produit) return;
    const n = Number(dose);
    if (!(n > 0)) { alert("Indique une dose supérieure à zéro."); return; }
    setOccupe(true);
    const res = await fetchApi("/api/popina-catalogue/doses", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ popina_product_id: article.id, ingredient_id: article.produit.id, dose: n, dose_unit: unite }) });
    setOccupe(false);
    if (!res.ok) { alert("La dose n'a pas pu être enregistrée."); return; }
    onFait();
  }
  async function retirer() {
    setOccupe(true);
    const res = await fetchApi("/api/popina-catalogue/doses");
    const liste = (await res.json()) as { id: string; popina_product_id: string }[];
    const d = Array.isArray(liste) ? liste.find((x) => x.popina_product_id === article.id) : undefined;
    if (d) await fetchApi("/api/popina-catalogue/doses", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id: d.id }) });
    setOccupe(false);
    onFait();
  }

  return (
    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
      <span style={{ fontSize: 12.5, color: MUTED }}>Dose vendue :</span>
      <input value={dose} onChange={(e) => setDose(e.target.value)} inputMode="decimal" placeholder="ex. 4" style={{ width: 70, height: 32, padding: "0 10px", borderRadius: 8, border: `1px solid ${BORD}`, fontSize: 13, fontFamily: "inherit" }} />
      <select value={unite} onChange={(e) => setUnite(e.target.value as "cl" | "pcs")} style={{ ...SELECT, height: 32 }}>
        <option value="cl">cl (sur le volume de la bouteille)</option>
        <option value="pcs">pièces</option>
      </select>
      <button type="button" disabled={occupe} onClick={enregistrer} style={{ ...BTN, height: 32 }}>Enregistrer</button>
      {article.produit?.dose && <button type="button" disabled={occupe} onClick={retirer} style={{ border: "none", background: "transparent", color: MAUVAIS, fontSize: 12.5, fontWeight: 600, cursor: "pointer", fontFamily: "inherit" }}>Retirer la dose</button>}
    </div>
  );
}

/* ── Vins conseillés (cave) ──────────────────────────────────────────────── */
type ConseilPlat = { type: "verre" | "bouteille" | null; vin: { id: string; nom: string; couleur: string; pitch: string | null }; raison: string | null; remplace: string | null; rupture: boolean; prix_texte: string };
const COULEUR_VIN: Record<string, string> = { rouge: "#8a2f3a", blanc: "#c9a84c", rose: "#e09a9a", bulles: "#8aa8b8", doux: "#b7791f", champagne: "#8aa8b8" };
/** « À boire avec » (21/12/2026) : le vin au verre, puis la bouteille pour monter en gamme, avec la raison de l'accord */
function VinsPourPlat({ nom, categorie }: { nom: string; categorie: string }) {
  const router = useRouter();
  const [conseils, setConseils] = useState<ConseilPlat[] | null>(null);
  const concerne = ["ANTIPASTI", "PIZZE", "CUCINA", "DOLCI"].includes(categorie);
  useEffect(() => {
    let annule = false;
    if (!concerne) return;
    (async () => {
      try {
        const r = await fetchApi(`/api/cave?plat=${encodeURIComponent(nom.trim())}`);
        const j = await r.json().catch(() => null);
        if (!annule) setConseils(r.ok ? ((j?.conseils ?? []) as ConseilPlat[]) : []);
      } catch { if (!annule) setConseils([]); }
    })();
    return () => { annule = true; };
  }, [nom, concerne]);
  if (!concerne || !conseils || conseils.length === 0) return null;
  return (
    <>
      <Titre>À boire avec</Titre>
      <div style={{ display: "grid", gap: 6 }}>
        {conseils.slice(0, 4).map((c) => (
          <button key={`${c.type}-${c.vin.id}`} type="button" onClick={() => router.push("/cave?vue=cave")} style={{ textAlign: "left", border: `1px solid ${BORD}`, borderRadius: 12, background: "#fff", padding: "8px 12px", cursor: "pointer", font: "inherit", color: "#1a1a1a" }}>
            <div style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: ".1em", textTransform: "uppercase", color: MUTED }}>{c.type === "verre" ? "Au verre" : c.type === "bouteille" ? "À la bouteille" : "Conseil"}</div>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap", marginTop: 2 }}>
              <span style={{ fontWeight: 700, minWidth: 0 }}><span style={{ display: "inline-block", width: 9, height: 9, borderRadius: "50%", background: COULEUR_VIN[c.vin.couleur] ?? MUTED, marginRight: 6 }} />{c.vin.nom}</span>
              <span style={{ fontSize: 12, color: MUTED, whiteSpace: "nowrap" }}>{c.prix_texte}</span>
            </div>
            {c.raison && <div style={{ fontSize: 12.5, color: MUTED, marginTop: 2 }}>{c.raison}</div>}
            {c.remplace && <div style={{ fontSize: 12, color: ATTENTION, marginTop: 2, fontWeight: 600 }}>Remplace {c.remplace}, en rupture</div>}
            {c.rupture && <div style={{ fontSize: 12, color: MAUVAIS, marginTop: 2, fontWeight: 600 }}>En rupture pour le moment</div>}
          </button>
        ))}
      </div>
      {categorie === "PIZZE" && <div style={{ fontSize: 12, color: MUTED, marginTop: 6 }}>{REGLE_PIZZE}</div>}
    </>
  );
}

/* ── Volet de lecture ─────────────────────────────────────────────────────── */

const Titre = ({ children }: { children: ReactNode }) => <div style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: ".12em", textTransform: "uppercase", color: MUTED, marginTop: 8, paddingTop: 14, borderTop: `1px solid ${BORD}` }}>{children}</div>;
const Kpi = ({ l, val, s, couleur }: { l: string; val: string; s: string; couleur?: string }) => (
  <div style={{ background: "#f7f3ec", borderRadius: 10, padding: "10px 12px", minWidth: 0 }}>
    <div style={{ fontSize: 11.5, color: MUTED }}>{l}</div>
    <div style={{ fontFamily: OSWALD, fontSize: 20, fontWeight: 700, color: couleur ?? "#1a1a1a" }}>{val}</div>
    <div style={{ fontSize: 11.5, color: MUTED, overflow: "hidden", textOverflow: "ellipsis" }}>{s}</div>
  </div>
);

function VoletArticle({ article, peutEcrire, periode, onFermer, onRecharger, relierOuvert, setRelierOuvert, bureau, onEditer }: {
  article: ArticleCarte; peutEcrire: boolean; periode: { from: string; to: string } | null; onFermer: () => void; onRecharger: () => void;
  relierOuvert: boolean; setRelierOuvert: (v: boolean) => void; bureau: boolean; onEditer: (e: EditionFiche) => void;
}) {
  const router = useRouter();
  const c = infoCategorie(article.categorie);
  const v = verdictFoodCost(article.food_cost);
  const coeff = article.cout != null && article.cout > 0 ? article.prix_ht / article.cout : null;
  const creation: EditionFiche = { nom: article.nom, popina: article.id, prix: article.prix_ttc, cat: CAT_FICHE[article.categorie] };
  const sousTitre = [c.libelle, article.fiche ? `${libelleLien(article).toLowerCase()}${article.fiche.statut ? ` ${STATUTS[article.fiche.statut] ?? article.fiche.statut}` : ""}` : article.produit ? `produit « ${article.produit.nom} »` : "touche non reliée"].join(" · ");
  const allergenes = article.fiche?.allergenes ?? article.produit?.allergenes ?? [];
  const allergenesComplets = article.fiche ? article.fiche.allergenes_complets : article.produit ? article.produit.allergenes_complets : true;

  const pied = (
    <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", width: "100%" }}>
      {article.fiche && <button type="button" onClick={() => openApiFile(`/api/recettes/pdf?id=${article.fiche!.id}`)} style={BTN}>Imprimer la fiche</button>}
      {bureau && <button type="button" onClick={() => router.push("/analyse/plats")} style={BTN}>Rentabilité des plats</button>}
      <span style={{ flex: 1 }} />
      {article.produit && <button type="button" onClick={() => router.push(`/ingredients?edit=${article.produit!.id}&back=${encodeURIComponent("/carte")}`)} style={BTN}>Ouvrir le produit</button>}
      {article.fiche
        ? <button type="button" onClick={() => onEditer({ recipeId: article.fiche!.id })} style={{ ...BTN, background: "#1a1a1a", color: "#f2ede4", border: "none", fontWeight: 700 }}>{peutEcrire ? "Modifier la fiche" : "Voir la fiche"}</button>
        : peutEcrire && <button type="button" onClick={() => onEditer(creation)} style={{ ...BTN, background: ACCENT, color: "#fff", border: "none", fontWeight: 700 }}>Créer la fiche</button>}
    </div>
  );

  return (
    <VoletDroit titre={article.nom} sousTitre={sousTitre} onFermer={onFermer} pied={pied}>
      <div style={{ display: "grid", gap: 10, alignContent: "start" }}>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <Kpi l="Prix de vente TTC (Popina)" val={euros(article.prix_ttc)} s={`${euros(article.prix_ht)} HT · TVA ${Math.round(article.tva * 100)} %`} />
          <Kpi l="Coût matière" val={article.cout != null ? euros(article.cout) : "—"} s={article.cout_detail ?? "aucune fiche ni produit relié"} />
          <Kpi l="Marge produit HT" val={article.marge_ht != null ? euros(article.marge_ht) : "—"} s={coeff != null ? `coefficient ${coeff.toLocaleString("fr-FR", { maximumFractionDigits: 1 })}` : "coût inconnu"} />
          <Kpi l="Food cost (HT)" val={article.food_cost != null ? pct(article.food_cost) : "—"} s={v ? `${v.libelle}${v.libelle === "À vérifier" ? " · la fiche semble fausse" : " · coût / prix HT"}` : "coût / prix HT"} couleur={v?.couleur} />
        </div>
        <VinsPourPlat nom={article.nom} categorie={article.categorie} />

        {peutEcrire && (
          <>
            <Titre>Lien Popina</Titre>
            {relierOuvert ? (
              <PanneauRelier article={article} onFait={() => { setRelierOuvert(false); onRecharger(); }} onAnnuler={() => setRelierOuvert(false)} />
            ) : (
              <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", fontSize: 13 }}>
                <span><Point couleur={article.lien ? BON : ATTENTION} />{libelleLien(article)}</span>
                <button type="button" onClick={() => setRelierOuvert(true)} style={PETIT}>{article.lien ? "Changer le lien" : "Relier ▾"}</button>
                {article.lien && (
                  <button type="button" onClick={async () => {
                    if (!confirm(`Retirer le lien de « ${article.nom} » ?`)) return;
                    await fetchApi("/api/popina-catalogue", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ popina_product_id: article.id, linked_type: null, linked_id: null }) });
                    onRecharger();
                  }} style={{ border: "none", background: "transparent", color: MAUVAIS, fontSize: 12.5, fontWeight: 600, cursor: "pointer", fontFamily: "inherit" }}>Retirer</button>
                )}
              </div>
            )}
            {article.produit && !relierOuvert && <PanneauDose article={article} onFait={onRecharger} />}
          </>
        )}

        {article.fiche?.description && (<><Titre>Description (carte du restaurant)</Titre><div style={{ fontSize: 13.5 }}>{article.fiche.description}</div></>)}
        {article.fiche?.resume_salle && (<><Titre>Résumé pour la salle</Titre><div style={{ fontSize: 13.5 }}>{article.fiche.resume_salle}</div></>)}
        {(article.fiche || article.produit) && (
          <>
            <Titre>Allergènes (depuis les ingrédients)</Titre>
            <BlocAllergenes allergenes={allergenes} aVerifier={article.fiche?.allergenes_a_verifier ?? []} complets={allergenesComplets} />
          </>
        )}

        {article.fiche && (
          <>
            <Titre>Recette</Titre>
            <div style={{ fontSize: 12, color: MUTED }}>{article.fiche.categorie === "pizza" ? "Quantités pour une pizza." : article.fiche.nb_parts > 1 ? `Quantités pour ${article.fiche.nb_parts} parts.` : "Quantités pour une portion."}</div>
            {article.fiche.lignes.length === 0 && <div style={{ fontSize: 13, color: FAIBLE }}>Aucune ligne dans la fiche.</div>}
            {article.fiche.lignes.map((l, i) => (
              <div key={i} style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "6px 0", borderBottom: i < article.fiche!.lignes.length - 1 ? "1px solid #ece6db" : "none", fontSize: 13 }}>
                <span style={{ fontWeight: 600 }}>{l.nom}{l.preparation && <span style={{ fontSize: 11, color: MUTED, fontWeight: 500 }}> · préparation</span>}</span>
                <span style={{ color: MUTED, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{qte(l.qty, l.unit)}</span>
              </div>
            ))}
            <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 700, paddingTop: 8 }}>
              <span>Coût matière de la recette</span><span>{article.fiche.total_cost != null ? euros(article.fiche.total_cost) : "—"}</span>
            </div>
            <div style={{ fontSize: 12, color: MUTED }}>Coût enregistré avec la fiche, au prix d&apos;achat du moment. Le food cost se calcule sur le prix HT de la caisse.</div>
          </>
        )}

        <Titre>Caisse</Titre>
        <div style={{ fontSize: 12.5, color: MUTED }}>
          Touche Popina « {article.nom} » · catégorie {c.libelle}{article.sous_categorie ? ` / ${article.sous_categorie}` : ""} · active
          {article.ventes_30j
            ? ` · ${article.ventes_30j.qty.toLocaleString("fr-FR")} vendue${article.ventes_30j.qty > 1 ? "s" : ""} sur 30 jours, ${euros(article.ventes_30j.ca_ttc)} TTC`
            : periode ? " · aucune vente sur 30 jours" : ""}.
        </div>
      </div>
    </VoletDroit>
  );
}

/* ── Vue Articles ─────────────────────────────────────────────────────────── */

type FiltreLien = "tous" | "fiche" | "produit" | "aucun";
type FiltreFc = "tous" | "bon" | "attention" | "mauvais" | "sans";

export type DonneesCarte = { donnees: ReponseCarte | null; erreur: string | null; recharger: () => void };

export function VueArticles({ bureau, peutEcrire, estAdmin, onEditer, editionOuverte, source }: { bureau: boolean; peutEcrire: boolean; estAdmin: boolean; onEditer: (e: EditionFiche) => void; editionOuverte: boolean; source: DonneesCarte }) {
  const { donnees, erreur, recharger } = source;
  const affichage = useSyncExternalStore(abonner, lire, () => "az" as const);
  const [q, setQ] = useState("");
  const [categorie, setCategorie] = useState<string>("toutes");
  const [lien, setLien] = useState<FiltreLien>("tous");
  const [fc, setFc] = useState<FiltreFc>("tous");
  const [ouvertId, setOuvertId] = useState<string | null>(null);
  const [relierOuvert, setRelierOuvert] = useState(false);
  // Accordéons fermés par défaut (29/10/2026) ; une recherche les ouvre
  const [sectionsOuvertes, setSectionsOuvertes] = useState<Set<string>>(() => new Set());
  const [synchro, setSynchro] = useState(false);


  const articles = useMemo(() => donnees?.articles ?? [], [donnees]);
  const ouvert = ouvertId ? articles.find((a) => a.id === ouvertId) ?? null : null;

  // Compteurs (hors touches « Messages » de la caisse)
  const compteurs = useMemo(() => {
    const utiles = articles.filter((a) => a.categorie !== "MESSAGES");
    const relies = utiles.filter((a) => a.lien);
    const fiches = relies.filter((a) => a.lien === "fiche").length;
    const cuisine = utiles.filter((a) => infoCategorie(a.categorie).cuisine && a.food_cost != null && verdictFoodCost(a.food_cost)?.libelle !== "À vérifier");
    const fcMoyen = cuisine.length ? cuisine.reduce((s, a) => s + (a.food_cost ?? 0), 0) / cuisine.length : null;
    const parCat = CATEGORIES.filter((c) => c.cuisine).map((c) => {
      const l = cuisine.filter((a) => a.categorie === c.cle);
      return l.length ? `${c.libelle.toLowerCase()} ${pct(l.reduce((s, a) => s + (a.food_cost ?? 0), 0) / l.length)}` : null;
    }).filter(Boolean).join(" · ");
    const aVerifier = utiles.filter((a) => verdictFoodCost(a.food_cost)?.libelle === "À vérifier");
    return { total: utiles.length, relies: relies.length, fiches, produits: relies.length - fiches, nonRelies: utiles.length - relies.length, messages: articles.length - utiles.length, fcMoyen, parCat, aVerifier };
  }, [articles]);

  const filtres = useMemo(() => {
    const texte = q.trim().toLowerCase();
    return articles.filter((a) => {
      if (categorie === "toutes" ? a.categorie === "MESSAGES" : a.categorie !== categorie) return false;
      if (lien === "fiche" && a.lien !== "fiche") return false;
      if (lien === "produit" && a.lien !== "produit") return false;
      if (lien === "aucun" && a.lien) return false;
      if (fc !== "tous") {
        const v = verdictFoodCost(a.food_cost);
        if (fc === "sans" ? v != null : fc === "mauvais" ? v?.niveau !== "mauvais" : v?.niveau !== fc) return false;
      }
      if (texte && !`${a.nom} ${a.fiche?.nom ?? ""} ${a.produit?.nom ?? ""} ${a.fiche?.description ?? ""}`.toLowerCase().includes(texte)) return false;
      return true;
    });
  }, [articles, q, categorie, lien, fc]);
  const tries = useMemo(() => [...filtres].sort((a, b) => a.nom.localeCompare(b.nom, "fr")), [filtres]);
  const parCategorie = useMemo(() => {
    const m = new Map<string, ArticleCarte[]>();
    for (const a of tries) { const l = m.get(a.categorie) ?? []; l.push(a); m.set(a.categorie, l); }
    // Catégories de A à Z (29/10/2026), comme partout
    return [...m.entries()].sort((x, y) => infoCategorie(x[0]).libelle.localeCompare(infoCategorie(y[0]).libelle, "fr"));
  }, [tries]);
  const enRecherche = q.trim().length > 0;

  async function synchroniser() {
    setSynchro(true);
    try {
      const envoyer = (confirme: boolean) => fetchApi("/api/popina-catalogue/sync", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ confirme }) });
      let res = await envoyer(false);
      let corps = (await res.json().catch(() => ({}))) as { error?: string; code?: string; touches?: string[]; nouvelles?: number; inserted?: number; updated?: number; deactivated?: number };
      // Changement de carte : des touches reliées ont disparu de la caisse. On montre lesquelles avant de continuer.
      if (res.status === 409 && corps.code === "confirmation") {
        const liste = (corps.touches ?? []).join(", ");
        const ok = window.confirm(`${corps.error}\n\n${liste}\n\nElles seront désactivées dans la Carte (leurs liens sont gardés et reviennent si la touche réapparaît). ${corps.nouvelles ?? 0} nouvelle(s) touche(s) seront ajoutées.\n\nContinuer ?`);
        if (!ok) return;
        res = await envoyer(true);
        corps = (await res.json().catch(() => ({}))) as typeof corps;
      }
      if (!res.ok) alert(`La synchronisation Popina a échoué.\n\n${corps.error ?? `Erreur ${res.status}`}`);
      else alert(`Synchronisation terminée : ${corps.inserted ?? 0} touche(s) ajoutée(s), ${corps.updated ?? 0} mise(s) à jour, ${corps.deactivated ?? 0} désactivée(s).`);
      recharger();
    } finally { setSynchro(false); }
  }

  const sousArticle = (a: ArticleCarte) => a.fiche?.description ?? (a.fiche && a.fiche.nom.toLowerCase() !== a.nom.toLowerCase() ? `Fiche « ${a.fiche.nom} »` : null) ?? (a.produit ? `Produit « ${a.produit.nom} »${a.produit.dose ? ` · dose ${a.produit.dose}` : ""}` : null) ?? (a.cout_detail && a.cout_detail !== "la pizza" && a.cout_detail !== "la portion" ? a.cout_detail : null);

  const celluleLien = (a: ArticleCarte) => (
    a.lien
      ? <span style={{ fontSize: 12.5, color: MUTED, whiteSpace: "nowrap" }}><Point couleur={BON} />{libelleLien(a)}</span>
      : peutEcrire
        ? <button type="button" onClick={(e) => { e.stopPropagation(); setOuvertId(a.id); setRelierOuvert(true); }} style={PETIT}>Relier ▾</button>
        : <span style={{ fontSize: 12.5, color: MUTED }}><Point couleur={ATTENTION} />Non relié</span>
  );
  const celluleFiche = (a: ArticleCarte) => (
    a.fiche
      ? <button type="button" onClick={(e) => { e.stopPropagation(); onEditer({ recipeId: a.fiche!.id }); }} style={{ border: "none", background: "transparent", padding: 0, fontFamily: "inherit", cursor: "pointer", fontSize: 12.5, fontWeight: 600, color: "#1a1a1a", textDecoration: "underline", textDecorationColor: BORD, textUnderlineOffset: 3, whiteSpace: "nowrap" }}>Voir la fiche</button>
      : peutEcrire && a.categorie !== "MESSAGES"
        ? <button type="button" onClick={(e) => { e.stopPropagation(); onEditer({ nom: a.nom, popina: a.id, prix: a.prix_ttc, cat: CAT_FICHE[a.categorie] }); }} style={{ border: "none", background: "transparent", padding: 0, fontFamily: "inherit", cursor: "pointer", fontSize: 12.5, fontWeight: 600, color: ACCENT, whiteSpace: "nowrap" }}>Créer la fiche</button>
        : <span style={{ color: FAIBLE }}>—</span>
  );

  const ligne = (a: ArticleCarte, enSection: boolean) => { const TD = enSection ? TD_SEC : TD_PLAT; return (
    <tr key={a.id} className={`ca-ligne${ouvert?.id === a.id ? " on" : ""}`} onClick={() => { setOuvertId(a.id); setRelierOuvert(false); }} style={{ cursor: "pointer" }}>
      {enSection && <td style={{ ...TD, padding: 0, width: 4, background: infoCategorie(a.categorie).couleur }} />}
      <td style={{ ...TD, minWidth: 240 }}>
        <div style={{ fontWeight: 600 }}>{a.nom}</div>
        {sousArticle(a) && <div style={{ fontSize: 12, color: MUTED, marginTop: 1 }}>{sousArticle(a)}</div>}
      </td>
      {!enSection && <td style={TD}><ChipCategorie cle={a.categorie} /></td>}
      <td style={{ ...TD, textAlign: "right", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums" }}>
        {euros(a.prix_ttc)}{enSection && <div style={{ fontSize: 11, color: FAIBLE }}>{euros(a.prix_ht)} HT</div>}
      </td>
      <td style={{ ...TD, textAlign: "right", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums", color: a.cout == null ? FAIBLE : "#1a1a1a" }}>
        {a.cout != null ? euros(a.cout) : "—"}{enSection && a.cout_source === "produit" && <div style={{ fontSize: 11, color: FAIBLE }}>prix d&apos;achat</div>}
      </td>
      <td style={{ ...TD, textAlign: enSection ? "right" : "left", whiteSpace: "nowrap" }}>{enSection ? <FoodCostTexte a={a} /> : <ChipFoodCost a={a} />}</td>
      {enSection && <td style={{ ...TD, textAlign: "right", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums", color: a.marge_ht == null ? FAIBLE : a.marge_ht < 0 ? MAUVAIS : "#1a1a1a" }}>{a.marge_ht != null ? euros(a.marge_ht) : "—"}</td>}
      <td style={TD}>{enSection && a.lien ? <span style={{ fontSize: 12, color: MUTED, whiteSpace: "nowrap" }}>{libelleLien(a)}</span> : celluleLien(a)}</td>
      <td style={TD}>{celluleFiche(a)}</td>
      <td style={{ ...TD, textAlign: "right", width: 40, color: FAIBLE, fontWeight: 700 }}>→</td>
    </tr>
  ); };
  const entete = (enSection: boolean) => { const TH = enSection ? TH_SEC : TH_PLAT; return (
    <tr>
      {enSection && <th style={{ ...TH, padding: 0, width: 4 }} />}
      <th style={TH}>Article</th>
      {!enSection && <th style={TH}>Catégorie</th>}
      <th style={{ ...TH, textAlign: "right" }}>{enSection ? "Prix TTC" : "Prix"}</th>
      <th style={{ ...TH, textAlign: "right" }}>{enSection ? "Coût matière" : "Coût"}</th>
      <th style={{ ...TH, textAlign: enSection ? "right" : "left" }}>{enSection ? "Food cost" : "% Food cost (HT)"}</th>
      {enSection && <th style={{ ...TH, textAlign: "right" }}>Marge HT</th>}
      <th style={TH}>Lien Popina</th>
      <th style={TH}>Fiche</th>
      <th style={TH} />
    </tr>
  ); };

  // Téléphone : même tableau que sur bureau, réduit à l'essentiel
  const ligneMobile = (a: ArticleCarte, enSection: boolean) => (
    <tr key={a.id} className={`ca-ligne${ouvert?.id === a.id ? " on" : ""}`} onClick={() => { setOuvertId(a.id); setRelierOuvert(false); }} style={{ cursor: "pointer" }}>
      <td style={{ ...TD_SEC, padding: 0, width: 4, background: infoCategorie(a.categorie).couleur }} />
      <CelluleProduit style={{ ...TD_SEC, padding: "10px 6px 10px 10px" }} titre={a.nom}
        droite={<><span style={{ fontWeight: 700 }}>{euros(a.prix_ttc)}</span><span style={{ fontSize: 12, marginLeft: 8 }}><FoodCostTexte a={a} /></span></>}>
        <div style={{ fontSize: 11.5, color: MUTED, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{[enSection ? null : infoCategorie(a.categorie).libelle, a.lien ? libelleLien(a) : "non relié"].filter(Boolean).join(" · ")}</div>
      </CelluleProduit>
      <td style={{ ...TD_SEC, padding: "10px 12px 10px 0", textAlign: "right", width: 24, color: FAIBLE, fontWeight: 700 }}>→</td>
    </tr>
  );
  const tableauMobile = (liste: ArticleCarte[], enSection: boolean) => (
    <TableauMobile enSection={enSection} colonnes={[{ libelle: "Article" }, { libelle: "Prix · food cost", align: "right", largeur: 136 }, { largeur: 24 }]}>
      {liste.map((a) => ligneMobile(a, enSection))}
    </TableauMobile>
  );

  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 14, alignContent: "start" }}>
      <style>{`.ca-ligne:hover td{background:#f7f3ec}.ca-ligne.on td{background:rgba(212,119,90,0.12)}.ca-ligne:last-child td{border-bottom:0}`}</style>

      <div style={{ display: "grid", gridTemplateColumns: bureau ? "repeat(4, minmax(0, 1fr))" : "repeat(2, minmax(0, 1fr))", gap: 10 }}>
        <Tuile couleur="#1a1a1a" icone="lien" libelle="Articles reliés" valeur={<>{compteurs.relies} <span style={{ fontSize: 14, color: MUTED }}>/ {compteurs.total}</span></>} sous={`${compteurs.fiches} à une fiche, ${compteurs.produits} à un produit`} active={lien === "tous" && fc === "tous"} onClick={() => { setLien("tous"); setFc("tous"); }} />
        <Tuile icone="sans" libelle="Non reliés" valeur={String(compteurs.nonRelies)} sous={compteurs.messages ? `hors ${compteurs.messages} touche${compteurs.messages > 1 ? "s" : ""} « Messages » de la caisse` : "touches de caisse sans fiche ni produit"} couleur={compteurs.nonRelies ? ATTENTION : undefined} active={lien === "aucun"} onClick={() => { setLien(lien === "aucun" ? "tous" : "aucun"); setFc("tous"); }} />
        <Tuile icone="foodcost" libelle="Food cost cuisine" valeur={compteurs.fcMoyen != null ? pct(compteurs.fcMoyen) : "—"} sous={compteurs.parCat || "pizze, antipasti, cucina, dolci"} couleur={compteurs.fcMoyen != null ? (verdictFoodCost(compteurs.fcMoyen)?.couleur ?? undefined) : undefined} />
        <Tuile icone="fiche" libelle="Fiches à vérifier" valeur={String(compteurs.aVerifier.length)} sous={compteurs.aVerifier.length ? compteurs.aVerifier.slice(0, 2).map((a) => `${a.nom} ${a.food_cost != null ? pct(a.food_cost) : ""}`).join(", ") : "food cost cohérent partout"} couleur={compteurs.aVerifier.length ? MAUVAIS : BON} active={fc === "mauvais"} onClick={() => { setFc(fc === "mauvais" ? "tous" : "mauvais"); setLien("tous"); }} />
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher un article, une fiche…"
          style={{ flex: "1 1 220px", height: 36, padding: "0 12px", borderRadius: 10, border: `1px solid ${BORD}`, fontSize: 13, fontFamily: "inherit", outline: "none", background: "#fff", minWidth: 0 }} />
        {/* Choisir une catégorie ouvre directement son tableau (29/10/2026) */}
        <select value={categorie} onChange={(e) => { const v = e.target.value; setCategorie(v); if (v !== "toutes") setSectionsOuvertes((s) => new Set(s).add(v)); }} style={SELECT}>
          <option value="toutes">Catégorie caisse : toutes</option>
          {triParLibelle(CATEGORIES, (c) => c.libelle).map((c) => <option key={c.cle} value={c.cle}>{c.libelle}</option>)}
        </select>
        <select value={lien} onChange={(e) => setLien(e.target.value as FiltreLien)} style={SELECT}>
          <option value="tous">Lien : tous</option><option value="fiche">Reliés à une fiche</option><option value="produit">Reliés à un produit</option><option value="aucun">Non reliés</option>
        </select>
        <select value={fc} onChange={(e) => setFc(e.target.value as FiltreFc)} style={SELECT}>
          <option value="tous">Food cost : tous</option><option value="bon">Excellent ou bon</option><option value="attention">Correct</option><option value="mauvais">Élevé ou à vérifier</option><option value="sans">Sans coût</option>
        </select>
        {bureau && <span style={{ marginLeft: "auto", color: MUTED, fontSize: 12.5 }}>{tries.length} article{tries.length > 1 ? "s" : ""}</span>}
        <span style={{ display: "inline-flex", background: "#ece4d4", borderRadius: 10, padding: 3, gap: 3, marginLeft: bureau ? 0 : "auto" }}>
          {(["az", "cat"] as const).map((v) => (
            <button key={v} type="button" onClick={() => ecrire(v)} style={{ padding: "5px 10px", borderRadius: 8, border: "none", fontSize: 12, fontWeight: 700, cursor: "pointer", fontFamily: "inherit", background: affichage === v ? "#fff" : "transparent", color: affichage === v ? "#1a1a1a" : MUTED, boxShadow: affichage === v ? "0 1px 4px rgba(0,0,0,0.08)" : "none" }}>{v === "az" ? "A → Z" : "Par catégorie"}</button>
          ))}
        </span>
        {estAdmin && <button type="button" disabled={synchro} onClick={synchroniser} style={{ ...BTN, opacity: synchro ? 0.6 : 1 }}>{synchro ? "Synchronisation…" : "Synchroniser Popina"}</button>}
      </div>

      {erreur && <div style={{ padding: 14, borderRadius: 12, background: "rgba(180,68,58,0.08)", color: MAUVAIS, fontSize: 13 }}>{erreur}</div>}
      {!donnees && !erreur && <div style={{ padding: 30, textAlign: "center", color: MUTED }}>Chargement de la carte…</div>}
      {donnees && tries.length === 0 && <EtatVide icone="recherche" titre="Aucun article ne correspond" texte="Modifiez la recherche ou les filtres de la carte." />}

      {donnees && tries.length > 0 && !bureau && (
        <div style={{ display: "grid", gap: 10 }}>
          {affichage === "az"
            ? tableauMobile(tries, false)
            : parCategorie.map(([cle, liste]) => {
              const c = infoCategorie(cle); const ouverte = enRecherche || sectionsOuvertes.has(cle);
              return (
                <div key={cle}>
                  <button type="button" aria-expanded={ouverte} onClick={() => setSectionsOuvertes((s) => { const n = new Set(s); if (n.has(cle)) n.delete(cle); else n.add(cle); return n; })}
                    className={`barre-categorie${ouverte ? " ouverte" : ""}`} style={{ ...styleBarreCategorie(c.couleur), minHeight: 44, gap: 10, padding: "0 14px", boxShadow: "none", borderRadius: ouverte ? "14px 14px 0 0" : 14 }}>
                    <span style={{ fontFamily: OSWALD, fontWeight: 700, fontSize: 15, textTransform: "uppercase", letterSpacing: ".04em", color: couleurTexteSur(c.couleur) }}>{c.libelle}</span>
                    <span style={{ fontFamily: OSWALD, fontWeight: 700, fontSize: 15, color: couleurTexteSur(c.couleur), opacity: 0.7, marginLeft: -4, flex: 1, textAlign: "left" }}>{liste.length}</span>
                    <span style={{ color: couleurTexteSur(c.couleur), fontSize: 12, opacity: 0.85, transform: ouverte ? "rotate(180deg)" : "none" }}>▼</span>
                  </button>
                  {ouverte && tableauMobile(liste, true)}
                </div>
              );
            })}
        </div>
      )}

      {donnees && tries.length > 0 && bureau && affichage === "az" && (
        <div style={{ background: "#fff", border: `1px solid ${BORD}`, borderRadius: 14, overflowX: "auto" }}>
          <table style={{ borderCollapse: "collapse", width: "100%", minWidth: 900, fontSize: 13 }}>
            <thead>{entete(false)}</thead>
            <tbody>{tries.map((a) => ligne(a, false))}</tbody>
          </table>
          <div style={{ padding: "10px 16px", color: MUTED, fontSize: 12.5 }}>{tries.length} article{tries.length > 1 ? "s" : ""} de A à Z{categorie === "toutes" && compteurs.messages ? ` · les ${compteurs.messages} touches « Messages » de la caisse sont dans leur catégorie` : ""}</div>
        </div>
      )}

      {donnees && tries.length > 0 && bureau && affichage === "cat" && (
        <div style={{ display: "grid", gap: 10 }}>
          {parCategorie.map(([cle, liste]) => {
            const c = infoCategorie(cle);
            const ouverte = enRecherche || sectionsOuvertes.has(cle);
            const avecFc = liste.filter((a) => a.food_cost != null && verdictFoodCost(a.food_cost)?.libelle !== "À vérifier");
            const nonRelies = liste.filter((a) => !a.lien).length;
            const aVerifier = liste.filter((a) => verdictFoodCost(a.food_cost)?.libelle === "À vérifier").length;
            const etat = cle === "MESSAGES" ? "touches de la caisse, ignorées" : [
              c.cuisine && avecFc.length ? `food cost ${pct(avecFc.reduce((s, a) => s + (a.food_cost ?? 0), 0) / avecFc.length)}` : null,
              aVerifier ? `${aVerifier} à vérifier` : null,
              nonRelies ? `${nonRelies} non relié${nonRelies > 1 ? "s" : ""}` : null,
            ].filter(Boolean).join(" · ");
            const texte = couleurTexteSur(c.couleur);
            return (
              <div key={cle}>
                <button type="button" aria-expanded={ouverte} className={`barre-categorie${ouverte ? " ouverte" : ""}`} onClick={() => setSectionsOuvertes((s) => { const n = new Set(s); if (n.has(cle)) n.delete(cle); else n.add(cle); return n; })}
                  style={{ ...styleBarreCategorie(c.couleur), minHeight: 46, gap: 12, padding: "0 16px", boxShadow: "none", borderRadius: ouverte ? "14px 14px 0 0" : 14 }}>
                  <span style={{ fontFamily: OSWALD, fontWeight: 700, fontSize: 15, textTransform: "uppercase", letterSpacing: ".04em", color: texte }}>{c.libelle}</span>
                  <span style={{ fontFamily: OSWALD, fontWeight: 700, fontSize: 15, color: texte, opacity: 0.7, marginLeft: -4 }}>{liste.length}</span>
                  <span style={{ flex: 1, textAlign: "right", fontSize: 12, fontWeight: 500, color: texte, opacity: 0.9 }}>{etat}</span>
                  <span style={{ color: texte, fontSize: 12, opacity: 0.85, transform: ouverte ? "rotate(180deg)" : "none", transition: "transform .15s" }}>▼</span>
                </button>
                {ouverte && (
                  <div style={{ background: "#fff", border: `1px solid ${BORD}`, borderTop: 0, borderRadius: "0 0 14px 14px", overflowX: "auto" }}>
                    <table style={{ borderCollapse: "collapse", width: "100%", minWidth: 860, fontSize: 13 }}>
                      <thead>{entete(true)}</thead>
                      <tbody>{liste.map((a) => ligne(a, true))}</tbody>
                    </table>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {ouvert && !editionOuverte && (
        <VoletArticle article={ouvert} peutEcrire={peutEcrire} periode={donnees?.periode_ventes ?? null} bureau={bureau}
          onFermer={() => { setOuvertId(null); setRelierOuvert(false); }} onRecharger={recharger} onEditer={onEditer}
          relierOuvert={relierOuvert} setRelierOuvert={setRelierOuvert} />
      )}
    </div>
  );
}

/* ── Page ─────────────────────────────────────────────────────────────────── */

const svg = { width: 15, height: 15, viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
const ICONES: Record<VueCarte, ReactNode> = {
  articles: <svg {...svg}><path d="M7 3v7M4 3v4a3 3 0 0 0 6 0V3M7 10v11" /><path d="M17 3c-2 2-2.5 6-2.5 8a2.5 2.5 0 0 0 2.5 2.5V21M17 3v10.5" /></svg>,
  fiches: <svg {...svg}><path d="M5 4h14v16H5z" /><path d="M9 8h6M9 12h6M9 16h3" /></svg>,
};

/**
 * mode « carte » (Service) : les articles de caisse pour la direction, et les plats publiés pour la salle
 * (ingrédients et allergènes). mode « atelier » (Cuisine › Fiches techniques, 13/12/2026) : toutes les fiches,
 * préparations et brouillons compris, avec la création. Piccola Mia n'a pas de carte de caisse : toujours l'atelier.
 */
export function Carte({ vueInitiale, ficheInitiale, mode = "carte" }: { vueInitiale?: VueCarte | null; ficheInitiale?: string | null; mode?: "carte" | "atelier" }) {
  const bureau = useBureau();
  const { can, isGroupAdmin, loading } = useProfile();
  // Mode tablette (30/10/2026) : pas d'articles (prix, food cost, marge) sur l'écran partagé, quel que soit le compte
  const tablette = useTablette();
  const { current: etabActuel } = useEtablissement();
  // Piccola Mia : la caisse (Kezia) n'est pas reliée, les articles n'existent pas ; seulement les fiches techniques
  const estPiccola = !!etabActuel?.slug?.includes("piccola");
  const atelier = mode === "atelier" || estPiccola;
  const voitArticles = !atelier && can("performances.show_money") && !tablette.actif;
  const peutEcrire = can("operations.edit_recettes");
  const vues: { cle: VueCarte; libelle: string; icone: ReactNode }[] = [
    ...(voitArticles ? [{ cle: "articles" as const, libelle: "Articles", icone: ICONES.articles }] : []),
    { cle: "fiches", libelle: atelier ? "Fiches techniques" : "Plats", icone: ICONES.fiches },
  ];
  const [vueChoisie, setVueChoisie] = useState<VueCarte | null>(vueInitiale ?? null);
  const [edition, setEdition] = useState<EditionFiche | null>(null);
  const [rechargeTick, setRechargeTick] = useState(0);
  const source = useDonneesCarte(rechargeTick);
  // Le référentiel des fiches (produits, offres, catégories…) est préchargé dès l'arrivée sur la Carte :
  // la première fiche ouverte n'attend plus ces ~3 000 lignes.
  const { current: etabCourant, etablissements } = useEtablissement();
  const etabFiche = etabCourant ?? etablissements?.[0];
  const slugFiche = etabFiche?.slug?.includes("piccola") ? "piccola" : "bello_mio";
  useEffect(() => { if (etabFiche) prechargerReferentielFiche(slugFiche); }, [etabFiche, slugFiche]);
  const compteurs = useMemo(() => {
    const d = source.donnees;
    if (!d) return null;
    // Fiches techniques : ce qui se vend et les préparations, sans les vins (09/12/2026)
    const plats = d.fiches.filter((f) => f.statut === "publiee" && f.categorie !== "preparation" && f.categorie !== "sauce").length;
    return { articles: d.articles.filter((a) => a.categorie !== "MESSAGES").length, fiches: atelier ? d.fiches.length + d.empatements.length : plats };
  }, [source.donnees, atelier]);
  const vue: VueCarte = vueChoisie && vues.some((v) => v.cle === vueChoisie) ? vueChoisie : voitArticles ? "articles" : "fiches";

  if (loading) return <div style={{ padding: 40, textAlign: "center", color: MUTED }}>Chargement…</div>;

  return (
    <div style={{ background: "#f2ede4", minHeight: "100vh" }}>
      <div style={{ padding: bureau ? "18px 28px 60px" : "12px 14px 60px", boxSizing: "border-box", display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 14, alignContent: "start" }}>
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-end", justifyContent: "space-between", gap: 10 }}>
          <div>
            <h1 style={{ fontFamily: OSWALD, fontWeight: 700, fontSize: bureau ? 28 : 22, textTransform: "uppercase", letterSpacing: ".02em", margin: 0, lineHeight: 1.05, color: "#1a1a1a" }}>{atelier ? "Fiches techniques" : "Carte"}</h1>
            <div style={{ color: MUTED, fontSize: 13 }}>
              {vue === "articles" ? "Ce qui se vend en caisse, relié à sa fiche technique : prix, coût matière, food cost, marge."
                : atelier ? "Toutes les fiches de la cuisine : ce qui se vend et les préparations qui entrent dedans."
                : "Ce qu'il y a dans chaque plat de la carte : ingrédients, sous-recettes comprises, et allergènes."}
            </div>
          </div>
          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", minWidth: 0, maxWidth: "100%" }}>
            {vues.length > 1 && <span style={{ display: "flex", background: "#ece4d4", borderRadius: 10, padding: 3, gap: 3, overflowX: "auto", maxWidth: "100%", minWidth: 0 }}>
              {vues.map((v) => (
                <button key={v.cle} type="button" onClick={() => setVueChoisie(v.cle)} title={v.libelle}
                  style={{ padding: "6px 12px", borderRadius: 8, border: "none", fontSize: 12.5, fontWeight: 700, cursor: "pointer", fontFamily: "inherit", whiteSpace: "nowrap", background: vue === v.cle ? "#fff" : "transparent", color: vue === v.cle ? "#1a1a1a" : MUTED, boxShadow: vue === v.cle ? "0 1px 4px rgba(0,0,0,0.08)" : "none", display: "inline-flex", alignItems: "center", gap: 6 }}>
                  {v.icone}{v.libelle}
                  {compteurs && <span style={{ fontWeight: 500, color: vue === v.cle ? MUTED : FAIBLE }}>({v.cle === "articles" ? compteurs.articles : compteurs.fiches})</span>}
                </button>
              ))}
            </span>}
            {atelier && peutEcrire && (
              <button type="button" onClick={() => setEdition({})} style={{ ...BTN, background: ACCENT, color: "#fff", border: "none", fontWeight: 700 }}>+ Nouvelle fiche</button>
            )}
          </div>
        </div>

        {vue === "articles" && voitArticles && <VueArticles bureau={bureau} peutEcrire={peutEcrire} estAdmin={isGroupAdmin} onEditer={setEdition} editionOuverte={edition != null} source={source} />}
        {vue === "fiches" && <VueFiches salle={!atelier} ficheInitiale={ficheInitiale} bureau={bureau} peutEcrire={peutEcrire} onEditer={setEdition} editionOuverte={edition != null} source={source} />}
      </div>
      {/* La fiche produit s'ouvre en volet par-dessus la fiche technique (10/12/2026) */}
      {edition && <VoletFiche edition={edition} onFermer={() => setEdition(null)} onEnregistre={() => { setEdition(null); setRechargeTick((t) => t + 1); }} />}
      <VoletProduitHote />
    </div>
  );
}
