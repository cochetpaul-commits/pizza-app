"use client";

import { openApiFile } from "@/lib/fetchApi";
import { useSignature } from "@/components/v2/RecipeHero";
import { useVoirMontants } from "@/lib/useVoirMontants";
import { DetailSousFiche, ProduireFiche, useSousFiches } from "@/components/fiche/ProduireFiche";
import { defaultFiche, type FicheState } from "@/components/fiche/ficheTypes";
import React, { useEffect, useMemo, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from "react";
import { triParLibelle } from "@/lib/tri";
import { useRouter } from "next/navigation";
import { VoletDroit } from "@/components/produits/BaseProduits";
import { OSWALD } from "@/components/TuileProduit";
import { Tuile } from "@/components/ui/Tuile";
import { EtatVide } from "@/components/ui/EtatVide";
import { CelluleProduit, TableauMobile } from "@/components/ui/TableauMobile";
import { couleurTexteSur, styleBarreCategorie } from "@/lib/styleCategories";
import type { DonneesCarte, EditionFiche } from "./Carte";
import { calculKilo } from "@/lib/fiche/modeVente";
import { useEtablissement } from "@/lib/EtablissementContext";
import { RecalculCouts } from "./RecalculCouts";
import { APeser, type LigneAPeser } from "./APeser";
import { mentionPoids } from "@/lib/fiche/pesee";
import { ouvrirVoletProduit, quandProduitEnregistre } from "@/lib/voletProduit";
import type { FicheCarte, ReponseCarte } from "@/app/api/carte/route";
import { couleurFamillePrep, nomLisible, paletteDepuis } from "@/lib/ficheTechnique";
import { supabase } from "@/lib/supabaseClient";

/**
 * Vue « Fiches techniques » de la Carte (10/10/2026), sur le gabarit commun :
 * tuiles, filtres, barres de catégories et tableau (bureau) ou cartes (téléphone), volet de lecture à droite.
 * Une seule liste (09/12/2026, demande de Paul) : ce qui se vend (pizze, cuisine, cocktails), puis les
 * préparations (sauces, bases, empâtements) dans une barre à part, rangées par famille. Les vins sont dans la Cave.
 */

const BORD = "#ddd6c8";
const MUTED = "#6f6a61";
const FAIBLE = "#a39d92";
const BON = "#4a6741";
const ATTENTION = "#b7791f";
const MAUVAIS = "#b4443a";
const ACCENT = "#D4775A";
const CATEGORIES_PREP = new Set(["preparation", "sauce"]);
const COULEUR_ANCIEN = "#939597";
const COULEUR_PREP = "#5e7a5e";
/** Familles de préparations : la sous-catégorie de la fiche, dans cet ordre dans le sous-menu */
const FAMILLES_PREP = ["Sauces et crèmes", "Pestos et condiments", "Entrées", "Plats et garnitures", "Desserts", "Pizza"];
const A_CLASSER = "À classer";
const rangFamille = (f: string) => { const i = FAMILLES_PREP.indexOf(f); return i >= 0 ? i : f === A_CLASSER ? 98 : 50; };

const euros = (n: number) => `${n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
const poidsTexte = (g: number) => (g >= 1000 ? `${(g / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 2 })} kg` : `${Math.round(g)} g`);
const pct = (n: number) => `${n.toLocaleString("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`;
const qte = (q: number | null, u: string | null) => (q == null ? "—" : `${q.toLocaleString("fr-FR", { maximumFractionDigits: 2 })} ${u ?? ""}`.trim());
const STATUTS: Record<string, { libelle: string; couleur: string }> = {
  publiee: { libelle: "Publiée", couleur: BON }, validee: { libelle: "Validée", couleur: "#2563EB" }, brouillon: { libelle: "Brouillon", couleur: ATTENTION },
};

const TH: CSSProperties = { background: "#faf7f1", textAlign: "left", fontSize: 10.5, letterSpacing: ".08em", textTransform: "uppercase", color: FAIBLE, padding: "8px 14px", borderBottom: `1px solid ${BORD}`, fontWeight: 600, whiteSpace: "nowrap" };
const TD: CSSProperties = { padding: "10px 14px", borderBottom: "1px solid #f0ebe2", verticalAlign: "middle", fontSize: 13 };
const SELECT: CSSProperties = { height: 36, padding: "0 10px", borderRadius: 10, border: `1px solid ${BORD}`, background: "#fff", fontSize: 12.5, fontFamily: "inherit", color: "#1a1a1a", cursor: "pointer" };
const BTN: CSSProperties = { height: 36, padding: "0 14px", borderRadius: 10, border: `1px solid ${BORD}`, background: "#fff", fontSize: 13, fontWeight: 600, cursor: "pointer", fontFamily: "inherit", color: "#1a1a1a", whiteSpace: "nowrap" };

function verdict(fc: number | null): { couleur: string; libelle: string } | null {
  if (fc == null) return null;
  if (fc > 60 || fc < 5) return { couleur: MAUVAIS, libelle: "À vérifier" };
  if (fc < 20) return { couleur: BON, libelle: "Excellent" };
  if (fc < 28) return { couleur: BON, libelle: "Bon" };
  if (fc < 35) return { couleur: ATTENTION, libelle: "Correct" };
  return { couleur: MAUVAIS, libelle: "Élevé" };
}
function Point({ couleur }: { couleur: string }) {
  return <span style={{ display: "inline-block", width: 7, height: 7, borderRadius: "50%", background: couleur, marginRight: 7, verticalAlign: 1 }} />;
}
function Statut({ s }: { s: string | null }) {
  const v = s ? STATUTS[s] : undefined;
  if (!v) return <span style={{ color: FAIBLE }}>—</span>;
  return <span style={{ fontSize: 12, fontWeight: 600, color: v.couleur, whiteSpace: "nowrap" }}><Point couleur={v.couleur} />{v.libelle}</span>;
}

// Affichage A → Z ou par catégorie, mémorisé sur l'appareil ; par catégorie par défaut pour les fiches
const CLE = "carte:fiches:affichage";
const abonnes = new Set<() => void>();
const lire = (): "az" | "cat" => { try { return localStorage.getItem(CLE) === "az" ? "az" : "cat"; } catch { return "cat"; } };
const ecrire = (v: "az" | "cat") => { try { localStorage.setItem(CLE, v); } catch { /* navigation privée */ } abonnes.forEach((f) => f()); };
const abonner = (f: () => void) => { abonnes.add(f); return () => { abonnes.delete(f); }; };

/** Une ligne du tableau, quelle que soit sa nature (fiche, vin, empâtement, ancienne préparation) */
type Ligne = {
  id: string;
  groupe: string;
  nom: string;
  sous: string | null;
  statut: string | null;
  nbIngredients: number | null;
  cout: number | null;
  coutLibelle: string | null;
  /** Famille de la préparation (sous-menu de la barre Préparations) */
  famille?: string;
  /** Préparations (26/11/2026) : colonnes séparées poids, coût au kilo, coût de la recette */
  prep?: { poids: number | null; kg: number | null; recette: number | null };
  /** Le poids de référence est-il pesé après cuisson (23/12/2026) */
  pese?: boolean;
  /** Coût au kilo de la fiche (colonne des fiches de Piccola Mia, 29/11/2026) */
  coutKg?: number | null;
  prix: number | null;
  prixLibelle: string | null;
  foodCost: number | null;
  fiche: FicheCarte | null;
  href: string | null;
};
type Groupe = { cle: string; libelle: string; couleur: string; ordre: number };

/** Objectif de food cost de la cuisine (table familles) : sert au prix au kilo conseillé */
const OBJECTIF_FC = 30;
function prixAuKilo(f: FicheCarte): { prix: number | null; prixLibelle: string | null; foodCost: number | null } {
  const k = calculKilo(f.cout_kg, f.prix_kg_ttc, f.tva_kg, OBJECTIF_FC);
  if (f.prix_kg_ttc != null) return { prix: f.prix_kg_ttc, prixLibelle: `le kilo${k.coefficient ? ` · coeff. ×${k.coefficient.toLocaleString("fr-FR", { maximumFractionDigits: 1 })}` : ""}`, foodCost: k.foodCost != null ? Math.round(k.foodCost * 10) / 10 : null };
  if (f.cout_kg != null && k.conseille > 0) return { prix: k.conseille, prixLibelle: `le kilo · conseillé ×${(k.conseille / f.cout_kg).toLocaleString("fr-FR", { maximumFractionDigits: 1 })}`, foodCost: null };
  return { prix: null, prixLibelle: null, foodCost: null };
}

/** Recherche sans accents ni majuscules : « fruits a coque » trouve « Fruits à coque » */
const sansAccent = (t: string) => t.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
/** Texte cherché d'une fiche : son nom, ses ingrédients (sous-recettes comprises), ses allergènes déclarés ou à vérifier */
const texteFiche = (f: FicheCarte) => sansAccent([f.nom, f.description ?? "", ...f.allergenes, ...f.allergenes_a_verifier, ...f.composition.flatMap((c) => [c.nom, ...(c.contenu ?? [])])].join(" | "));
/** Pourquoi la fiche sort dans la recherche quand ce n'est pas par son nom : l'allergène ou l'ingrédient trouvé */
function indiceRecherche(f: FicheCarte, texte: string): string | null {
  if (!texte || sansAccent(f.nom).includes(texte)) return null;
  const a = f.allergenes.find((x) => sansAccent(x).includes(texte));
  if (a) return `allergène : ${a}`;
  for (const c of f.composition) {
    const dans = (c.contenu ?? []).find((x) => sansAccent(x).includes(texte));
    if (dans) return `contient : ${nomLisible(dans)} (dans ${nomLisible(c.nom)})`;
    if (sansAccent(c.nom).includes(texte)) return `contient : ${nomLisible(c.nom)}`;
  }
  const v = f.allergenes_a_verifier.find((x) => sansAccent(x).includes(texte));
  return v ? `à vérifier : ${v}` : null;
}
const NOUVEAU_JOURS = 45;
const estNouveau = (f: FicheCarte | null) => !!f?.cree_le && Date.now() - new Date(f.cree_le).getTime() < NOUVEAU_JOURS * 86400000;

/**
 * salle : la Carte du service (13/12/2026). Seulement ce qui se vend et qui est publié, sans préparations ;
 * l'atelier (Cuisine › Fiches techniques) garde tout.
 */
function construire(d: ReponseCarte, piccola = false, salle = false): { lignes: Ligne[]; groupes: Groupe[] } {
  const catParSlug = new Map(d.categories.map((c) => [c.slug, c]));
  const groupes = new Map<string, Groupe>();
  const lignes: Ligne[] = [];
  const groupeDeFiche = (slug: string): Groupe => {
    const c = catParSlug.get(slug);
    const g = groupes.get(slug) ?? { cle: slug, libelle: c?.nom ?? slug.replace(/_/g, " ").replace(/^./, (x) => x.toUpperCase()), couleur: c?.couleur ?? COULEUR_ANCIEN, ordre: c?.ordre ?? 90 };
    groupes.set(slug, g);
    return g;
  };
  // Toutes les préparations (fiches préparation et sauce, empâtements, ancien module) dans une seule barre
  const groupePrep = (): Groupe => {
    const g = groupes.get("preparations") ?? { cle: "preparations", libelle: "Préparations", couleur: catParSlug.get("preparation")?.couleur ?? COULEUR_PREP, ordre: 0 };
    groupes.set("preparations", g);
    return g;
  };
  for (const f of d.fiches) {
    const prep = CATEGORIES_PREP.has(f.categorie);
    if (salle && (prep || f.statut !== "publiee")) continue;
    const g = prep ? groupePrep() : groupeDeFiche(f.categorie);
    // Poids réel seulement quand la fiche a été pesée (coût au kilo enregistré) : sinon c'est le « 1 kg » par défaut
    const poidsReel = f.cout_kg != null && f.poids_g ? f.poids_g : null;
    lignes.push({
      id: f.id, groupe: g.cle, nom: f.nom,
      sous: prep ? (f.sous_categorie ?? null) : (f.sous_categorie ?? f.description ?? null),
      famille: prep ? (f.sous_categorie?.trim() || (f.categorie === "sauce" ? FAMILLES_PREP[0] : A_CLASSER)) : undefined,
      prep: prep ? { poids: poidsReel, kg: f.cout_kg, recette: f.total_cost } : undefined,
      coutKg: f.cout_kg,
      pese: f.poids_pese,
      statut: f.statut, nbIngredients: f.lignes.length,
      // Préparations : le prix au kilo en avant, la recette en petit (25/11/2026, avec Paul)
      cout: prep ? (f.cout_kg ?? f.total_cost) : f.cout,
      coutLibelle: prep ? (f.cout_kg != null ? `le kilo${f.total_cost != null ? ` · ${euros(f.total_cost)} la recette` : ""}` : f.total_cost != null ? "la recette" : null) : (f.cout != null ? (f.categorie === "pizza" ? "la pizza" : f.nb_parts > 1 ? "la part" : "la portion") : null),
      // Piccola Mia vend au kilo (29/11/2026) : prix TTC au kilo de la fiche, sinon le prix conseillé
      // (coût au kilo ramené à l'objectif de food cost, TVA 5,5 %), et food cost sur ce prix au kilo
      ...(piccola && !prep ? prixAuKilo(f) : { prix: f.prix_ttc, prixLibelle: f.prix_source === "popina" ? "caisse" : f.prix_source === "fiche" ? "fiche" : null, foodCost: f.food_cost }),
      fiche: f, href: null,
    });
  }
  if (!salle) {
    if (d.empatements.length) {
      groupePrep();
      for (const e of d.empatements) {
        lignes.push({ id: `emp-${e.id}`, groupe: "preparations", famille: "Pizza", nom: e.nom, sous: e.patons && e.poids ? `${e.patons} pâton${e.patons > 1 ? "s" : ""} × ${e.poids} g` : null, statut: null, nbIngredients: null, cout: null, coutLibelle: null, prix: null, prixLibelle: null, foodCost: null, fiche: null, href: `/recettes/empatement/${e.id}` });
      }
    }
  }
  // Ordre alphabétique, puis les préparations, et les cocktails en dernier (09/12/2026, demande de Paul)
  const rang = (g: Groupe) => (g.cle === "cocktail" ? 2 : g.cle === "preparations" ? 1 : 0);
  return { lignes, groupes: [...groupes.values()].sort((a, b) => rang(a) - rang(b) || a.libelle.localeCompare(b.libelle, "fr")) };
}

/* ── Volet de lecture d'une fiche ─────────────────────────────────────────── */

const Titre = ({ children }: { children: ReactNode }) => <div style={{ fontSize: 10.5, fontWeight: 700, letterSpacing: ".12em", textTransform: "uppercase", color: MUTED, marginTop: 8, paddingTop: 14, borderTop: `1px solid ${BORD}` }}>{children}</div>;
const Kpi = ({ l, val, s, couleur }: { l: string; val: string; s: string; couleur?: string }) => (
  <div style={{ background: "#f7f3ec", borderRadius: 12, padding: "10px 12px" }}>
    <div style={{ fontSize: 11, color: MUTED, fontWeight: 600 }}>{l}</div>
    <div style={{ fontFamily: OSWALD, fontWeight: 700, fontSize: 22, lineHeight: 1.1, color: couleur ?? "#1a1a1a", fontVariantNumeric: "tabular-nums" }}>{val}</div>
    <div style={{ fontSize: 11.5, color: MUTED }}>{s}</div>
  </div>
);

/** Une fiche de la Carte prête pour le mode production (bouton « Produire » du volet et liste « Produire ») */
export function ficheVersProduction(fiche: FicheCarte) {
  const estPizza = fiche.categorie === "pizza";
  const ficheProduction: FicheState = {
    ...defaultFiche("bellomio"), id: fiche.id, nom: fiche.nom, portions: Math.max(1, fiche.nb_parts), pivot_ingredient_id: fiche.pivot_ingredient_id, etapes: fiche.etapes,
    paton_poids: fiche.paton_g ?? 0,
    lignes: fiche.lignes.map((l, i) => ({ key: `l${i}`, ingredient_id: l.ingredient_id, ingredient: { id: l.ingredient_id ?? "", nom_court: l.nom, nom_produit: l.nom, prix_base: 0, unite_base: "g" as const, allergenes: [] }, quantite: l.qty ?? 0, unite: l.unit ?? "g", zone: "apres_four" as const })),
  };
  const famProduction = { id: estPizza ? "pizza" as const : "cuisine" as const, label: estPizza ? "Pizza" : "Cuisine", objectif_fc: 30, tva_defaut: 10, portions_label: estPizza ? "pizza" : "portion", portions_label_pluriel: estPizza ? "pizze" : "portions" };
  const poidsCru = fiche.lignes.reduce((t, l) => { const u = (l.unit ?? "").toLowerCase(); const q = l.qty ?? 0; return t + (u === "g" ? q : u === "kg" ? q * 1000 : u === "cl" ? q * 10 : u === "ml" ? q : u === "l" ? q * 1000 : 0); }, 0) + (estPizza ? fiche.paton_g ?? 0 : 0);
  return { ficheProduction, famProduction, poidsCru, estPizza };
}

function VoletLecture({ fiche: ficheRecue, groupe, peutEcrire, onFermer, onEditer, onChange }: { fiche: FicheCarte; groupe: Groupe; peutEcrire: boolean; onFermer: () => void; onEditer: (e: EditionFiche) => void; onChange: () => void }) {
  // Ingrédient phare choisi d'ici (13/12/2026, demande de Paul) : l'étoile se coche dans le volet, sans ouvrir la modification
  const [pivot, setPivot] = useState<string | null>(ficheRecue.pivot_ingredient_id);
  const [erreurPivot, setErreurPivot] = useState<string | null>(null);
  const fiche = useMemo(() => ({ ...ficheRecue, pivot_ingredient_id: pivot }), [ficheRecue, pivot]);
  const choisirPivot = async (id: string) => {
    const avant = pivot; const suivant = avant === id ? null : id;
    setPivot(suivant); setErreurPivot(null);
    const { error } = await supabase.from("kitchen_recipes").update({ pivot_ingredient_id: suivant }).eq("id", ficheRecue.id);
    if (error) { setPivot(avant); setErreurPivot("L'ingrédient phare n'a pas pu être enregistré."); return; }
    onChange();
  };
  const v = verdict(fiche.food_cost);
  const prep = CATEGORIES_PREP.has(fiche.categorie);
  const router = useRouter();
  // Un clic sur un ingrédient ouvre sa fiche produit (09/12/2026, demande de Paul) ; l'enregistrement ramène sur cette fiche
  // En volet par-dessus la fiche (10/12/2026) ; à défaut, la Base produits puis retour sur la fiche
  const ouvrirProduit = (id: string) => { if (!ouvrirVoletProduit(id)) router.push(`/ingredients?edit=${id}&back=${encodeURIComponent(`/fiches-techniques?fiche=${fiche.id}`)}`); };
  // Montants réservés aux administrateurs et managers (05/11/2026)
  const voir = useVoirMontants();
  // Qui a créé et modifié la fiche (05/11/2026)
  const signature = useSignature({ table: "kitchen_recipes", id: fiche.id });
  // Produire depuis la Carte (05/11/2026, demande de Paul) : la fiche mise à l'échelle sans passer par la modification
  const [produire, setProduire] = useState(false);
  const { ficheProduction, famProduction, poidsCru, estPizza } = ficheVersProduction(fiche);
  // Recette des préparations maison de la fiche (09/12/2026) : sans elle l'équipe ne voit qu'un nom
  const sousFiches = useSousFiches(fiche.lignes.map((l) => l.ingredient_id));
  const sousTitre = [groupe.libelle, fiche.sous_categorie, fiche.statut ? STATUTS[fiche.statut]?.libelle : null, `${fiche.lignes.length} ingrédient${fiche.lignes.length > 1 ? "s" : ""}`].filter(Boolean).join(" · ");
  const pied = (
    <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
      <button type="button" onClick={onFermer} style={BTN}>Fermer</button>
      {/* La fiche technique en PDF (24/11/2026) : le bouton n'existait que sur les touches de caisse et dans l'éditeur */}
      <button type="button" onClick={() => openApiFile(`/api/recettes/pdf?id=${fiche.id}`)} style={BTN}>Imprimer</button>
      {fiche.lignes.length > 0 && <button type="button" onClick={() => setProduire(true)} style={{ ...BTN, background: "#D4775A", color: "#fff", border: "none", fontWeight: 700 }}>Produire</button>}
      {peutEcrire && <button type="button" onClick={() => onEditer({ recipeId: fiche.id })} style={{ ...BTN, background: "#1a1a1a", color: "#f2ede4", border: "none", fontWeight: 700 }}>Modifier la fiche</button>}
    </div>
  );
  if (produire) return <ProduireFiche fiche={ficheProduction} fam={famProduction} poidsCru={poidsCru} totalCost={fiche.total_cost ?? 0} voirMontants={voir} estPizza={estPizza} onFermer={() => setProduire(false)} />;
  return (
    <VoletDroit titre={fiche.nom} sousTitre={sousTitre} onFermer={onFermer} pied={pied}>
      <div style={{ display: "grid", gap: 10, alignContent: "start" }}>
        {fiche.photo_url && <div style={{ height: 160, borderRadius: 12, background: `url(${fiche.photo_url}) center/cover` }} />}
        {signature && <div style={{ fontSize: 12, color: MUTED }}>{signature}</div>}
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          {!voir ? (
            <Kpi l="Ingrédients" val={String(fiche.lignes.length)} s={fiche.allergenes.length ? `${fiche.allergenes.length} allergène${fiche.allergenes.length > 1 ? "s" : ""}` : "aucun allergène"} />
          ) : prep ? (
            <>
              <Kpi l="Coût de la recette" val={fiche.total_cost != null ? euros(fiche.total_cost) : "—"} s={fiche.poids_g ? `${fiche.poids_g} g · ${mentionPoids(fiche.poids_pese)}` : fiche.nb_parts > 1 ? `${fiche.nb_parts} parts` : "au prix d'achat du moment"} />
              <Kpi l="Ingrédients" val={String(fiche.lignes.length)} s={fiche.allergenes.length ? `${fiche.allergenes.length} allergène${fiche.allergenes.length > 1 ? "s" : ""}` : "aucun allergène"} />
            </>
          ) : (
            <>
              <Kpi l="Prix de vente TTC" val={fiche.prix_ttc != null ? euros(fiche.prix_ttc) : "—"} s={fiche.prix_source === "popina" ? `touche « ${fiche.popina_nom} »` : fiche.prix_source === "fiche" ? "prix de la fiche" : "pas de prix"} />
              <Kpi l="Coût matière" val={fiche.cout != null ? euros(fiche.cout) : "—"} s={fiche.cout != null ? (fiche.categorie === "pizza" ? "la pizza" : fiche.nb_parts > 1 ? `la part (${fiche.nb_parts} parts)` : "la portion") : "fiche sans coût"} />
              <Kpi l="Food cost (HT)" val={fiche.food_cost != null ? pct(fiche.food_cost) : "—"} s={v ? v.libelle : "coût ou prix manquant"} couleur={v?.couleur} />
              <Kpi l="Ingrédients" val={String(fiche.lignes.length)} s={fiche.allergenes.length ? `${fiche.allergenes.length} allergène${fiche.allergenes.length > 1 ? "s" : ""}` : "aucun allergène"} />
            </>
          )}
        </div>
        {fiche.description && (<><Titre>Description (carte du restaurant)</Titre><div style={{ fontSize: 13.5 }}>{fiche.description}</div></>)}
        {fiche.resume_salle && (<><Titre>Résumé pour la salle</Titre><div style={{ fontSize: 13.5 }}>{fiche.resume_salle}</div></>)}
        {fiche.allergenes.length > 0 && (
          <>
            <Titre>Allergènes (depuis les ingrédients)</Titre>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>{fiche.allergenes.map((a) => <span key={a} style={{ fontSize: 11, fontWeight: 700, padding: "3px 8px", borderRadius: 8, background: "rgba(180,68,58,0.1)", color: MAUVAIS }}>{a}</span>)}</div>
          </>
        )}
        <Titre>Recette</Titre>
        <div style={{ fontSize: 12, color: MUTED }}>{fiche.categorie === "pizza" ? "Quantités pour une pizza." : fiche.nb_parts > 1 ? `Quantités pour ${fiche.nb_parts} parts.` : "Quantités pour une portion."}</div>
        {peutEcrire && !pivot && fiche.lignes.some((l) => l.ingredient_id) && <div style={{ fontSize: 12, color: ATTENTION }}>Pas encore d&apos;ingrédient phare : touchez l&apos;étoile de celui qui sert de repère pour produire.</div>}
        {erreurPivot && <div style={{ fontSize: 12, color: MAUVAIS }}>{erreurPivot}</div>}
        {fiche.lignes.length === 0 && <div style={{ fontSize: 13, color: FAIBLE }}>Aucune ligne dans la fiche.</div>}
        {fiche.lignes.map((l, i) => (
          <div key={i}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8, padding: "6px 0", borderBottom: i < fiche.lignes.length - 1 ? "1px solid #ece6db" : "none", fontSize: 13 }}>
              <span style={{ fontWeight: 600, minWidth: 0 }}>
                {peutEcrire && l.ingredient_id
                  ? <button type="button" onClick={() => choisirPivot(l.ingredient_id as string)} aria-pressed={pivot === l.ingredient_id} aria-label={pivot === l.ingredient_id ? "Retirer l'ingrédient phare" : "Choisir comme ingrédient phare"} title={pivot === l.ingredient_id ? "Ingrédient phare (toucher pour retirer)" : "Choisir comme ingrédient phare"}
                      className="etoile-phare" style={{ border: "none", background: "none", padding: "4px 8px 4px 0", margin: "-4px 0", font: "inherit", fontSize: 16, lineHeight: 1, cursor: "pointer", color: pivot === l.ingredient_id ? ATTENTION : "#c9c2b5", verticalAlign: "middle" }}>{pivot === l.ingredient_id ? "★" : "☆"}</button>
                  : pivot && l.ingredient_id === pivot ? <span style={{ color: ATTENTION, marginRight: 6 }}>★</span> : null}
                {peutEcrire && l.ingredient_id && !l.preparation
                  ? <button type="button" onClick={() => ouvrirProduit(l.ingredient_id as string)} title="Ouvrir la fiche produit" style={{ border: "none", background: "none", padding: 0, font: "inherit", fontWeight: 600, color: "#1a1a1a", cursor: "pointer", textAlign: "left", textDecoration: "underline", textDecorationColor: BORD, textUnderlineOffset: 3 }}>{l.nom}</button>
                  : l.nom}
                {l.preparation && <span style={{ fontSize: 11, color: MUTED, fontWeight: 500 }}> · préparation</span>}
                {voir && l.sans_prix && <span style={{ marginLeft: 8, fontSize: 11, fontWeight: 700, padding: "2px 7px", borderRadius: 8, background: "rgba(180,68,58,0.12)", color: MAUVAIS, whiteSpace: "nowrap" }}>sans prix</span>}
              </span>
              <span style={{ color: MUTED, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{qte(l.qty, l.unit)}</span>
            </div>
            {l.ingredient_id && sousFiches[l.ingredient_id] && <DetailSousFiche sf={sousFiches[l.ingredient_id]} besoin={l.qty && l.unit ? { qty: l.qty, unit: l.unit } : null} toutes={sousFiches} />}
          </div>
        ))}
        {voir && <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 700, paddingTop: 8 }}>
          <span>Coût matière de la recette</span><span>{fiche.total_cost != null ? euros(fiche.total_cost) : "—"}</span>
        </div>}
      </div>
    </VoletDroit>
  );
}

/* ── Volet de la salle : ce qu'il y a dans le plat, sans grammages ni coûts ── */

function VoletSalle({ fiche, groupe, peutEcrire, onFermer }: { fiche: FicheCarte; groupe: Groupe; peutEcrire: boolean; onFermer: () => void }) {
  const router = useRouter();
  const nb = new Set(fiche.composition.flatMap((c) => c.contenu ?? [c.nom])).size;
  const pied = (
    <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
      <button type="button" onClick={onFermer} style={BTN}>Fermer</button>
      {peutEcrire && <button type="button" onClick={() => router.push(`/fiches-techniques?fiche=${fiche.id}`)} style={{ ...BTN, background: "#1a1a1a", color: "#f2ede4", border: "none", fontWeight: 700 }}>Ouvrir la fiche technique</button>}
    </div>
  );
  const pastilleAllergene = (a: string, couleur: string) => <span key={a} style={{ fontSize: 11, fontWeight: 700, padding: "3px 8px", borderRadius: 8, background: `${couleur}1f`, color: couleur }}>{a}</span>;
  return (
    <VoletDroit titre={fiche.nom} sousTitre={[groupe.libelle, `${nb} ingrédient${nb > 1 ? "s" : ""}`].filter(Boolean).join(" · ")} onFermer={onFermer} pied={pied}>
      <div style={{ display: "grid", gap: 10, alignContent: "start" }}>
        {fiche.photo_url && <div style={{ height: 160, borderRadius: 12, background: `url(${fiche.photo_url}) center/cover` }} />}
        {fiche.description && <div style={{ fontSize: 14 }}>{fiche.description}</div>}
        {fiche.resume_salle && (<><Titre>À dire au client</Titre><div style={{ fontSize: 13.5 }}>{fiche.resume_salle}</div></>)}
        <Titre>Allergènes</Titre>
        {fiche.allergenes.length > 0
          ? <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>{fiche.allergenes.map((a) => pastilleAllergene(a, MAUVAIS))}</div>
          : <div style={{ fontSize: 13, color: MUTED }}>Aucun allergène déclaré sur les ingrédients.</div>}
        {fiche.allergenes_a_verifier.length > 0 && (
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
            <span style={{ fontSize: 12, color: MUTED }}>À vérifier en cuisine :</span>
            {fiche.allergenes_a_verifier.map((a) => pastilleAllergene(a, ATTENTION))}
          </div>
        )}
        <Titre>Ce qu&apos;il y a dedans</Titre>
        {fiche.categorie === "pizza" && <div style={{ fontSize: 13.5, fontWeight: 600, padding: "6px 0", borderBottom: "1px solid #ece6db" }}>Pâte à pizza <span style={{ fontSize: 11.5, color: MUTED, fontWeight: 500 }}>· farine de blé</span></div>}
        {fiche.composition.length === 0 && <div style={{ fontSize: 13, color: FAIBLE }}>La recette n&apos;est pas encore détaillée.</div>}
        {fiche.composition.map((c, i) => (
          <div key={i} style={{ padding: "6px 0", borderBottom: i < fiche.composition.length - 1 ? "1px solid #ece6db" : "none" }}>
            <div style={{ fontSize: 13.5, fontWeight: 600 }}>{nomLisible(c.nom)}{c.contenu && <span style={{ fontSize: 11.5, color: MUTED, fontWeight: 500 }}> · fait maison</span>}</div>
            {c.contenu && (
              <div style={{ margin: "4px 0 2px 10px", padding: "6px 10px", borderLeft: "3px solid #b9b2a5", background: "#faf7f1", borderRadius: "0 10px 10px 0", fontSize: 13, color: "#1a1a1a", lineHeight: 1.5 }}>
                {c.contenu.length ? c.contenu.map(nomLisible).join(", ") : <span style={{ color: MUTED }}>Sa recette n&apos;est pas encore détaillée.</span>}
              </div>
            )}
          </div>
        ))}
      </div>
    </VoletDroit>
  );
}

/* ── Vue ─────────────────────────────────────────────────────────────────── */

export function VueFiches({ bureau, peutEcrire, onEditer, editionOuverte, source, ficheInitiale, salle = false }: {
  /** La Carte du service : ce qui se vend et qui est publié, ingrédients et allergènes, ni grammages ni coûts */
  salle?: boolean;
  /** Fiche à rouvrir à l'arrivée (retour depuis une fiche produit) */
  ficheInitiale?: string | null;
  bureau: boolean; peutEcrire: boolean; onEditer: (e: EditionFiche) => void; editionOuverte: boolean; source: DonneesCarte;
}) {
  const router = useRouter();
  const { donnees, erreur } = source;
  const voirMontants = useVoirMontants();
  const voir = voirMontants && !salle;
  // Piccola Mia vend au kilo et à la portion : les deux coûts côte à côte (29/11/2026)
  const { current: etabCourant } = useEtablissement();
  const piccola = !!etabCourant?.slug?.includes("piccola");
  const affichage = useSyncExternalStore(abonner, lire, () => "cat" as const);
  const [q, setQ] = useState("");
  const [groupeFiltre, setGroupeFiltre] = useState("tous");
  const [statut, setStatut] = useState("tous");
  const [ouvertId, setOuvertId] = useState<string | null>(ficheInitiale ?? null);
  const [sectionsOuvertes, setSectionsOuvertes] = useState<Set<string>>(() => new Set());
  const [recalcul, setRecalcul] = useState(false);
  const [peser, setPeser] = useState(false);
  const [famille, setFamille] = useState("toutes");
  // Un produit corrigé dans le volet : la pastille « sans prix » se relit
  const { recharger } = source;
  useEffect(() => quandProduitEnregistre(() => recharger()), [recharger]);

  const { lignes, groupes } = useMemo(() => (donnees ? construire(donnees, piccola, salle) : { lignes: [], groupes: [] }), [donnees, piccola, salle]);
  const groupeParCle = useMemo(() => new Map(groupes.map((g) => [g.cle, g])), [groupes]);
  const paletteFamilles = useMemo(() => paletteDepuis(donnees?.categories), [donnees]);
  // À peser (23/12/2026) : préparations sans poids pesé, les plus vendues d'abord
  const aPeser = useMemo<LigneAPeser[]>(() => (donnees?.fiches ?? [])
    .filter((f) => CATEGORIES_PREP.has(f.categorie) && !f.poids_pese)
    .map((f) => ({ id: f.id, nom: nomLisible(f.nom), poidsCru: f.poids_cru_g, poidsActuel: f.poids_g, ventes: f.ventes_30j, plats: f.plats_vendus, famille: f.sous_categorie }))
    .sort((a, b) => b.ventes - a.ventes || b.plats - a.plats || a.nom.localeCompare(b.nom, "fr")), [donnees]);
  // Les tuiles comptent ce qui se vend : les préparations n'ont pas de prix de vente
  const fiches = useMemo(() => lignes.filter((l) => l.fiche && l.groupe !== "preparations"), [lignes]);
  const compteurs = useMemo(() => {
    const publiees = fiches.filter((l) => l.statut === "publiee").length;
    const sansCout = fiches.filter((l) => l.cout == null).length;
    const avecFc = fiches.filter((l) => l.foodCost != null && verdict(l.foodCost)?.libelle !== "À vérifier");
    const fcMoyen = avecFc.length ? avecFc.reduce((s, l) => s + (l.foodCost ?? 0), 0) / avecFc.length : null;
    const sansPrix = fiches.filter((l) => l.prix == null).length;
    return { total: fiches.length, publiees, sansCout, fcMoyen, sansPrix, autres: lignes.length - fiches.length };
  }, [fiches, lignes]);

  const filtrees = useMemo(() => {
    const texte = sansAccent(q.trim());
    return lignes.filter((l) => {
      if (groupeFiltre !== "tous" && l.groupe !== groupeFiltre) return false;
      if (statut === "sans_cout" ? l.cout != null || !l.fiche : statut === "sans_prix" ? l.prix != null || !l.fiche || l.groupe === "preparations" : statut !== "tous" && l.statut !== statut) return false;
      if (texte && !(l.fiche ? texteFiche(l.fiche) : "").includes(texte) && !sansAccent(`${l.nom} ${l.sous ?? ""}`).includes(texte)) return false;
      return true;
    }).sort((a, b) => a.nom.localeCompare(b.nom, "fr"));
  }, [lignes, q, groupeFiltre, statut]);
  const parGroupe = useMemo(() => {
    const m = new Map<string, Ligne[]>();
    for (const l of filtrees) { const arr = m.get(l.groupe) ?? []; arr.push(l); m.set(l.groupe, arr); }
    return groupes.filter((g) => m.has(g.cle)).map((g) => [g, m.get(g.cle) as Ligne[]] as const);
  }, [filtrees, groupes]);
  const enRecherche = q.trim().length > 0;
  const texteCherche = sansAccent(q.trim());
  const indice = (l: Ligne) => (l.fiche && texteCherche ? indiceRecherche(l.fiche, texteCherche) : null);
  const allergenesTexte = (l: Ligne) => (l.fiche?.allergenes.length ? l.fiche.allergenes.join(", ") : "aucun déclaré");
  const nouveau = (l: Ligne) => salle && estNouveau(l.fiche) && <span style={{ marginLeft: 8, fontSize: 11, fontWeight: 700, padding: "2px 7px", borderRadius: 8, background: "rgba(74,103,65,0.12)", color: BON, whiteSpace: "nowrap" }}>Nouveau</span>;
  const ouverte = ouvertId ? lignes.find((l) => l.id === ouvertId) ?? null : null;

  const ouvrir = (l: Ligne) => { if (l.href) router.push(l.href); else setOuvertId(l.id); };
  const basculer = (cle: string) => setSectionsOuvertes((s) => { const n = new Set(s); if (n.has(cle)) n.delete(cle); else n.add(cle); return n; });

  const entete = (enSection: boolean, prep = false) => (
    <tr>
      {enSection && <th style={{ ...TH, padding: 0, width: 4 }} />}
      <th style={TH}>{prep ? "Préparation" : salle ? "Plat" : "Fiche"}</th>
      {!enSection && <th style={TH}>Catégorie</th>}
      {salle ? <th style={TH}>Allergènes</th> : <><th style={TH}>Statut</th>
      <th style={{ ...TH, textAlign: "right" }}>Ingrédients</th></>}
      {voir && !prep && piccola && <th style={{ ...TH, textAlign: "right" }}>Coût au kilo</th>}
      {voir && !prep && <th style={{ ...TH, textAlign: "right" }}>{piccola ? "Coût portion" : "Coût matière"}</th>}
      {prep && <th style={{ ...TH, textAlign: "right" }}>Poids</th>}
      {voir && prep && <th style={{ ...TH, textAlign: "right" }}>Coût au kilo</th>}
      {voir && prep && <th style={{ ...TH, textAlign: "right" }}>Coût recette</th>}
      {voir && !prep && <th style={{ ...TH, textAlign: "right" }}>{piccola ? "Prix TTC au kilo" : "Prix TTC"}</th>}
      {voir && !prep && <th style={{ ...TH, textAlign: "right" }}>Food cost</th>}
      <th style={TH} />
    </tr>
  );
  const ligne = (l: Ligne, enSection: boolean, prep = false) => {
    const g = groupeParCle.get(l.groupe);
    const v = verdict(l.foodCost);
    return (
      <tr key={l.id} className={`cf-ligne${ouverte?.id === l.id ? " on" : ""}`} onClick={() => ouvrir(l)} style={{ cursor: "pointer" }}>
        {enSection && <td style={{ ...TD, padding: 0, width: 4, background: g?.couleur }} />}
        <td style={{ ...TD, minWidth: 240 }}>
          <div style={{ fontWeight: 600 }}>{l.nom}{nouveau(l)}</div>
          {indice(l) && <div style={{ fontSize: 12, color: ACCENT, fontWeight: 600, marginTop: 1 }}>{indice(l)}</div>}
          {l.sous && !(prep && l.sous === l.famille) && <div style={{ fontSize: 12, color: MUTED, marginTop: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 420 }}>{l.sous}</div>}
        </td>
        {!enSection && <td style={TD}><span style={{ fontSize: 12, fontWeight: 600, color: "#1a1a1a" }}><Point couleur={g?.couleur ?? FAIBLE} />{g?.libelle}</span></td>}
        {salle ? <td style={{ ...TD, fontSize: 12.5, color: l.fiche?.allergenes.length ? "#1a1a1a" : FAIBLE }}>{allergenesTexte(l)}</td> : <><td style={TD}><Statut s={l.statut} /></td>
        <td style={{ ...TD, textAlign: "right", fontVariantNumeric: "tabular-nums", color: l.nbIngredients == null ? FAIBLE : "#1a1a1a" }}>{l.nbIngredients ?? "—"}</td></>}
        {voir && !prep && piccola && <td style={{ ...TD, textAlign: "right", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums", fontWeight: 700, color: l.coutKg == null ? FAIBLE : "#1a1a1a" }}>
          {l.coutKg != null ? `${euros(l.coutKg)} / kg` : "—"}{l.coutKg != null && <div style={{ fontSize: 11, fontWeight: 400, color: l.pese ? BON : ATTENTION }}>{mentionPoids(!!l.pese)}</div>}
        </td>}
        {voir && !prep && <td style={{ ...TD, textAlign: "right", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums", color: l.cout == null ? FAIBLE : "#1a1a1a" }}>
          {l.cout != null ? euros(l.cout) : "—"}{l.coutLibelle && <div style={{ fontSize: 11, color: FAIBLE }}>{l.coutLibelle}</div>}
        </td>}
        {prep && <td style={{ ...TD, textAlign: "right", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums", color: l.prep?.poids ? "#1a1a1a" : FAIBLE }}>
          {l.prep?.poids ? poidsTexte(l.prep.poids) : l.prep ? <span title="Fiche pas encore recalculée : poids inconnu">—</span> : "—"}
        </td>}
        {voir && prep && <td style={{ ...TD, textAlign: "right", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums", fontWeight: 700, color: l.prep?.kg != null ? "#1a1a1a" : FAIBLE }}>
          {l.prep?.kg != null ? `${euros(l.prep.kg)} / kg` : "—"}{l.prep?.kg != null && <div style={{ fontSize: 11, fontWeight: 400, color: l.pese ? BON : ATTENTION }}>{mentionPoids(!!l.pese)}</div>}
        </td>}
        {voir && prep && <td style={{ ...TD, textAlign: "right", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums", color: l.prep?.recette != null ? MUTED : FAIBLE }}>
          {l.prep?.recette != null ? euros(l.prep.recette) : "—"}
        </td>}
        {voir && !prep && <td style={{ ...TD, textAlign: "right", whiteSpace: "nowrap", fontVariantNumeric: "tabular-nums", color: l.prix == null ? FAIBLE : "#1a1a1a" }}>
          {l.prix != null ? euros(l.prix) : "—"}{l.prixLibelle && <div style={{ fontSize: 11, color: FAIBLE }}>{l.prixLibelle}</div>}
        </td>}
        {voir && !prep && <td style={{ ...TD, textAlign: "right", whiteSpace: "nowrap" }}>
          {v && l.foodCost != null ? <span style={{ fontWeight: 600, color: v.couleur, fontVariantNumeric: "tabular-nums" }}><Point couleur={v.couleur} />{pct(l.foodCost)}</span> : <span style={{ color: FAIBLE }}>—</span>}
        </td>}
        <td style={{ ...TD, textAlign: "right", width: 40, color: FAIBLE, fontWeight: 700 }}>→</td>
      </tr>
    );
  };
  // Téléphone : même tableau que sur bureau, réduit à l'essentiel (nom et détail, valeur à droite)
  const ligneMobile = (l: Ligne, enSection: boolean) => {
    const g = groupeParCle.get(l.groupe);
    const v = verdict(l.foodCost);
    const valeur = salle ? "" : !voir ? (l.nbIngredients != null ? `${l.nbIngredients} ingr.` : "") : !l.prep ? (l.prix != null ? euros(l.prix) : l.cout != null ? euros(l.cout) : "—") : (l.prep.kg != null ? `${euros(l.prep.kg)} / kg` : "—");
    const detail = !voir ? null : l.prep ? <span style={{ color: FAIBLE }}>{[l.prep.poids ? poidsTexte(l.prep.poids) : null, l.prep.kg != null ? mentionPoids(!!l.pese) : null, l.prep.recette != null ? `recette ${euros(l.prep.recette)}` : null].filter(Boolean).join(" · ")}</span> : v && l.foodCost != null ? <span style={{ color: v.couleur, fontWeight: 600 }}>{pct(l.foodCost)}</span> : piccola && l.coutKg != null ? <span style={{ color: FAIBLE }}>{euros(l.coutKg)} / kg{l.cout != null && l.prix != null ? ` · portion ${euros(l.cout)}` : l.coutLibelle ? ` · ${l.coutLibelle}` : ""}</span> : l.cout != null && l.prix != null ? <span style={{ color: FAIBLE }}>coût {euros(l.cout)}</span> : l.coutLibelle ? <span style={{ color: FAIBLE }}>{l.coutLibelle}</span> : null;
    return (
      <tr key={l.id} className="cf-ligne" onClick={() => ouvrir(l)} style={{ cursor: "pointer" }}>
        <td style={{ ...TD, padding: 0, width: 4, background: g?.couleur }} />
        <CelluleProduit style={{ ...TD, padding: "10px 6px 10px 10px" }} titre={l.nom}
          droite={<><span style={{ fontWeight: 700 }}>{valeur}</span>{detail && <span style={{ fontSize: 12, marginLeft: 8 }}>{detail}</span>}</>}>
          {indice(l) && <div style={{ fontSize: 12, color: ACCENT, fontWeight: 600 }}>{indice(l)}</div>}
          <div style={{ fontSize: 11.5, color: MUTED, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{salle ? [enSection ? null : g?.libelle, estNouveau(l.fiche) ? "Nouveau" : null, `Allergènes : ${allergenesTexte(l)}`].filter(Boolean).join(" · ") : [enSection ? null : g?.libelle, enSection && l.sous === l.famille ? null : l.sous, l.statut ? STATUTS[l.statut]?.libelle : null].filter(Boolean).join(" · ")}</div>
        </CelluleProduit>
        <td style={{ ...TD, padding: "10px 12px 10px 0", textAlign: "right", width: 24, color: FAIBLE, fontWeight: 700 }}>→</td>
      </tr>
    );
  };
  /** Couleur de famille, la même que dans Produire et sur la fiche imprimée */
  const couleurFamille = (f: string) => couleurFamillePrep(f, paletteFamilles);
  // Préparations : rangées par famille, un intertitre par famille quand elles sont toutes affichées
  const parFamille = (liste: Ligne[]) => {
    const m = new Map<string, Ligne[]>();
    for (const l of liste) { const f = l.famille ?? A_CLASSER; const arr = m.get(f) ?? []; arr.push(l); m.set(f, arr); }
    return [...m.entries()].sort((a, b) => rangFamille(a[0]) - rangFamille(b[0]) || a[0].localeCompare(b[0], "fr"));
  };
  const intertitre = (f: string, n: number, colonnes: number) => (
    <tr key={`fam-${f}`}><td colSpan={colonnes} style={{ padding: "12px 14px 6px", background: "#faf7f1", borderBottom: `1px solid ${BORD}`, fontSize: 11, textTransform: "uppercase", letterSpacing: ".1em", color: MUTED, fontWeight: 700, boxShadow: `inset 6px 0 0 ${couleurFamille(f)}` }}>{f} <span style={{ color: FAIBLE, fontWeight: 600 }}>{n}</span></td></tr>
  );
  const lignesPrep = (liste: Ligne[], rendu: (l: Ligne) => ReactNode, colonnes: number) => {
    const familles = parFamille(liste);
    const choisie = familles.some(([f]) => f === famille) ? famille : "toutes";
    return familles.filter(([f]) => choisie === "toutes" || f === choisie).flatMap(([f, ls]) => [...(choisie === "toutes" && familles.length > 1 ? [intertitre(f, ls.length, colonnes)] : []), ...ls.map(rendu)]);
  };
  /** Sous-menu de la barre Préparations : une pilule par famille */
  const sousMenuPrep = (liste: Ligne[]) => {
    const familles = parFamille(liste);
    const choisie = familles.some(([f]) => f === famille) ? famille : "toutes";
    const pilule = (cle: string, libelle: string, n: number) => (
      <button key={cle} type="button" onClick={() => setFamille(cle)} style={{ height: 30, padding: "0 12px", borderRadius: 20, border: `1px solid ${choisie === cle ? ACCENT : BORD}`, background: choisie === cle ? "#f5e9e2" : "#fff", fontSize: 12.5, fontWeight: choisie === cle ? 700 : 500, cursor: "pointer", fontFamily: "inherit", color: "#1a1a1a", whiteSpace: "nowrap", flexShrink: 0 }}>
        {cle !== "toutes" && <span aria-hidden style={{ display: "inline-block", width: 9, height: 9, borderRadius: 5, background: couleurFamille(cle), marginRight: 6 }} />}{libelle} <span style={{ color: FAIBLE, fontWeight: 600 }}>{n}</span>
      </button>
    );
    return (
      <div style={{ display: "flex", gap: 6, padding: "10px 12px", overflowX: "auto", background: "#fff", borderLeft: `1px solid ${BORD}`, borderRight: `1px solid ${BORD}`, borderBottom: `1px solid ${BORD}` }}>
        {pilule("toutes", "Toutes", liste.length)}
        {familles.map(([f, ls]) => pilule(f, f, ls.length))}
        {peutEcrire && <button type="button" onClick={() => onEditer({ cat: "preparation" })} style={{ height: 30, padding: "0 12px", borderRadius: 20, border: "none", background: "transparent", fontSize: 12.5, fontWeight: 700, cursor: "pointer", fontFamily: "inherit", color: ACCENT, whiteSpace: "nowrap", flexShrink: 0, marginLeft: "auto" }}>+ Préparation</button>}
      </div>
    );
  };
  const tableauMobile = (liste: Ligne[], enSection: boolean, prep = false) => (
    <TableauMobile enSection={enSection} colonnes={[{ libelle: prep ? "Préparation" : salle ? "Plat" : "Fiche" }, { libelle: salle ? "" : !voir ? "Ingrédients" : prep ? "Coût" : "Prix · food cost", align: "right", largeur: 136 }, { largeur: 24 }]}>
      {prep ? lignesPrep(liste, (l) => ligneMobile(l, enSection), 4) : liste.map((l) => ligneMobile(l, enSection))}
    </TableauMobile>
  );

  const creation: EditionFiche = {};

  return (
    <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 14, alignContent: "start" }}>
      <style>{`.cf-ligne:hover td{background:#f7f3ec}.cf-ligne.on td{background:rgba(212,119,90,0.12)}.cf-ligne:last-child td{border-bottom:0}`}</style>

      {!salle && <div style={{ display: "grid", gridTemplateColumns: bureau ? "repeat(4, minmax(0, 1fr))" : "repeat(2, minmax(0, 1fr))", gap: 10 }}>
        <Tuile couleur="#1a1a1a" icone="fiche" libelle="Fiches techniques" valeur={String(compteurs.total)} sous={compteurs.autres ? `+ ${compteurs.autres} préparation${compteurs.autres > 1 ? "s" : ""}` : "pizze, cuisine, cocktails"} />
        <Tuile icone="recu" couleur={BON} libelle="Publiées" valeur={String(compteurs.publiees)} sous="visibles par l'équipe dans la Carte" active={statut === "publiee"} onClick={() => setStatut(statut === "publiee" ? "tous" : "publiee")} />
        {voir && <Tuile icone="sans" couleur={compteurs.sansCout ? MAUVAIS : BON} libelle="Sans coût" valeur={String(compteurs.sansCout)} sous="ingrédients sans prix d'achat" active={statut === "sans_cout"} onClick={() => setStatut(statut === "sans_cout" ? "tous" : "sans_cout")} />}
        {voir
          ? <Tuile icone="foodcost" couleur={compteurs.fcMoyen != null ? (verdict(compteurs.fcMoyen)?.couleur ?? undefined) : undefined} libelle="Food cost moyen" valeur={compteurs.fcMoyen != null ? pct(compteurs.fcMoyen) : "—"} sous={compteurs.sansPrix ? `${compteurs.sansPrix} fiche${compteurs.sansPrix > 1 ? "s" : ""} sans prix de vente` : "sur les fiches avec prix et coût"} active={statut === "sans_prix"} onClick={() => setStatut(statut === "sans_prix" ? "tous" : "sans_prix")} />
          : <Tuile icone="alerte" couleur={ATTENTION} libelle="Brouillons" valeur={String(fiches.filter((l) => l.statut === "brouillon").length)} sous="à valider ou à publier" active={statut === "brouillon"} onClick={() => setStatut(statut === "brouillon" ? "tous" : "brouillon")} />}
      </div>}

      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={salle ? "Un plat, un ingrédient, un allergène (pignon, fruits à coque…)" : "Une fiche, un ingrédient, un allergène…"}
          style={{ flex: "1 1 220px", height: 36, padding: "0 12px", borderRadius: 10, border: `1px solid ${BORD}`, fontSize: 13, fontFamily: "inherit", outline: "none", background: "#fff", minWidth: 0 }} />
        <select value={groupeFiltre} onChange={(e) => setGroupeFiltre(e.target.value)} style={SELECT}>
          <option value="tous">Catégorie : toutes</option>
          {triParLibelle(groupes, (g) => g.libelle).map((g) => <option key={g.cle} value={g.cle}>{g.libelle}</option>)}
        </select>
        {!salle && <select value={statut} onChange={(e) => setStatut(e.target.value)} style={SELECT}>
          <option value="tous">Statut : tous</option><option value="publiee">Publiées</option><option value="validee">Validées</option><option value="brouillon">Brouillons</option>{voir && <option value="sans_cout">Sans coût</option>}{voir && <option value="sans_prix">Sans prix de vente</option>}
        </select>}
        {voir && peutEcrire && <button type="button" onClick={() => setRecalcul(true)} style={BTN}>Recalculer les coûts</button>}
        {!salle && aPeser.length > 0 && <button type="button" onClick={() => setPeser(true)} style={BTN}>À peser ({aPeser.length})</button>}
        {recalcul && <RecalculCouts onFermer={() => setRecalcul(false)} onApplique={source.recharger} />}
        {peser && <APeser lignes={aPeser} onFermer={() => setPeser(false)} onPesee={source.recharger} />}
        {bureau && <span style={{ marginLeft: "auto", color: MUTED, fontSize: 12.5 }}>{filtrees.length} {salle ? "plat" : "fiche"}{filtrees.length > 1 ? "s" : ""}</span>}
        <span style={{ display: "inline-flex", background: "#ece4d4", borderRadius: 10, padding: 3, gap: 3, marginLeft: bureau ? 0 : "auto" }}>
          {(["az", "cat"] as const).map((v) => (
            <button key={v} type="button" onClick={() => ecrire(v)} style={{ padding: "5px 10px", borderRadius: 8, border: "none", fontSize: 12, fontWeight: 700, cursor: "pointer", fontFamily: "inherit", background: affichage === v ? "#fff" : "transparent", color: affichage === v ? "#1a1a1a" : MUTED, boxShadow: affichage === v ? "0 1px 2px rgba(0,0,0,0.08)" : "none" }}>{v === "az" ? "A → Z" : "Par catégorie"}</button>
          ))}
        </span>
      </div>

      {erreur && <div style={{ padding: 14, borderRadius: 12, background: "rgba(180,68,58,0.08)", color: MAUVAIS, fontSize: 13 }}>{erreur}</div>}
      {!donnees && !erreur && <div style={{ padding: 30, textAlign: "center", color: MUTED }}>Chargement des fiches…</div>}
      {donnees && filtrees.length === 0 && (
        <EtatVide icone={enRecherche || statut !== "tous" || groupeFiltre !== "tous" ? "recherche" : "liste"} titre={enRecherche || statut !== "tous" || groupeFiltre !== "tous" ? (salle ? "Aucun plat ne correspond" : "Aucune fiche ne correspond") : salle ? "Aucun plat publié" : "Aucune fiche technique"}
          texte={enRecherche || statut !== "tous" || groupeFiltre !== "tous" ? (salle ? "Aucun plat de la carte ne contient ce mot. Essayez un autre ingrédient." : "Modifiez la recherche ou les filtres.") : salle ? "Les plats apparaissent ici dès que leur fiche technique est publiée." : "Créez la première avec « + Nouvelle fiche »."}
          action={!salle && peutEcrire && !enRecherche && statut === "tous" && groupeFiltre === "tous" ? <button type="button" onClick={() => onEditer(creation)} style={{ ...BTN, background: ACCENT, color: "#fff", border: "none", fontWeight: 700 }}>+ Nouvelle fiche</button> : undefined} />
      )}

      {donnees && filtrees.length > 0 && !bureau && (
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 10 }}>
          {affichage === "az"
            ? tableauMobile(filtrees, false)
            : parGroupe.map(([g, liste]) => {
              const ouv = enRecherche || sectionsOuvertes.has(g.cle);
              return (
                <div key={g.cle}>
                  <button type="button" aria-expanded={ouv} onClick={() => basculer(g.cle)} className={`barre-categorie${ouv ? " ouverte" : ""}`} style={{ ...styleBarreCategorie(g.couleur), minHeight: 44, gap: 10, padding: "0 14px", boxShadow: "none", borderRadius: ouv ? "14px 14px 0 0" : 14 }}>
                    <span style={{ fontFamily: OSWALD, fontWeight: 700, fontSize: 15, textTransform: "uppercase", letterSpacing: ".04em", color: couleurTexteSur(g.couleur) }}>{g.libelle}</span>
                    <span style={{ fontFamily: OSWALD, fontWeight: 700, fontSize: 15, color: couleurTexteSur(g.couleur), opacity: 0.7, marginLeft: -4, flex: 1, textAlign: "left" }}>{liste.length}</span>
                    <span style={{ color: couleurTexteSur(g.couleur), fontSize: 12, opacity: 0.85, transform: ouv ? "rotate(180deg)" : "none" }}>▼</span>
                  </button>
                  {ouv && g.cle === "preparations" && sousMenuPrep(liste)}
                  {ouv && tableauMobile(liste, true, g.cle === "preparations")}
                </div>
              );
            })}
        </div>
      )}

      {donnees && filtrees.length > 0 && bureau && affichage === "az" && (
        <div style={{ background: "#fff", border: `1px solid ${BORD}`, borderRadius: 14, overflowX: "auto" }}>
          <table style={{ borderCollapse: "collapse", width: "100%", minWidth: salle ? 0 : 820, fontSize: 13 }}>
            <thead>{entete(false)}</thead>
            <tbody>{filtrees.map((l) => ligne(l, false))}</tbody>
          </table>
        </div>
      )}

      {donnees && filtrees.length > 0 && bureau && affichage === "cat" && (
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 10 }}>
          {parGroupe.map(([g, liste]) => {
            const ouv = enRecherche || sectionsOuvertes.has(g.cle);
            const texte = couleurTexteSur(g.couleur);
            const prepG = g.cle === "preparations";
            const avecFc = liste.filter((l) => l.foodCost != null && verdict(l.foodCost)?.libelle !== "À vérifier");
            const sansCout = liste.filter((l) => l.fiche && l.cout == null).length;
            const brouillons = liste.filter((l) => l.statut === "brouillon").length;
            const etat = [
              voir && avecFc.length ? `food cost ${pct(avecFc.reduce((s, l) => s + (l.foodCost ?? 0), 0) / avecFc.length)}` : null,
              voir && sansCout ? `${sansCout} sans coût` : null,
              brouillons ? `${brouillons} brouillon${brouillons > 1 ? "s" : ""}` : null,
            ].filter(Boolean).join(" · ");
            return (
              <div key={g.cle}>
                <button type="button" aria-expanded={ouv} className={`barre-categorie${ouv ? " ouverte" : ""}`} onClick={() => basculer(g.cle)}
                  style={{ ...styleBarreCategorie(g.couleur), minHeight: 46, gap: 12, padding: "0 16px", boxShadow: "none", borderRadius: ouv ? "14px 14px 0 0" : 14 }}>
                  <span style={{ fontFamily: OSWALD, fontWeight: 700, fontSize: 15, textTransform: "uppercase", letterSpacing: ".04em", color: texte }}>{g.libelle}</span>
                  <span style={{ fontFamily: OSWALD, fontWeight: 700, fontSize: 15, color: texte, opacity: 0.7, marginLeft: -4 }}>{liste.length}</span>
                  <span style={{ flex: 1, textAlign: "right", fontSize: 12, fontWeight: 500, color: texte, opacity: 0.9 }}>{etat}</span>
                  <span style={{ color: texte, fontSize: 12, opacity: 0.85, transform: ouv ? "rotate(180deg)" : "none", transition: "transform .15s" }}>▼</span>
                </button>
                {ouv && prepG && sousMenuPrep(liste)}
                {ouv && (
                  <div style={{ background: "#fff", border: `1px solid ${BORD}`, borderTop: 0, borderRadius: "0 0 14px 14px", overflowX: "auto" }}>
                    <table style={{ borderCollapse: "collapse", width: "100%", minWidth: salle ? 0 : 780, fontSize: 13 }}>
                      <thead>{entete(true, prepG)}</thead>
                      <tbody>{prepG ? lignesPrep(liste, (l) => ligne(l, true, true), 12) : liste.map((l) => ligne(l, true))}</tbody>
                    </table>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {ouverte?.fiche && !editionOuverte && salle && (
        <VoletSalle fiche={ouverte.fiche} groupe={groupeParCle.get(ouverte.groupe) ?? { cle: "", libelle: "", couleur: FAIBLE, ordre: 0 }} peutEcrire={peutEcrire} onFermer={() => setOuvertId(null)} />
      )}
      {ouverte?.fiche && !editionOuverte && !salle && (
        <VoletLecture key={ouverte.fiche.id} onChange={source.recharger} fiche={ouverte.fiche} groupe={groupeParCle.get(ouverte.groupe) ?? { cle: "", libelle: "", couleur: FAIBLE, ordre: 0 }} peutEcrire={peutEcrire} onFermer={() => setOuvertId(null)} onEditer={(e) => { setOuvertId(null); onEditer(e); }} />
      )}
    </div>
  );
}

