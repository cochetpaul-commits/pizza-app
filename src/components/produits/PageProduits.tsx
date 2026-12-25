"use client";

import { dansUsage } from "@/types/ingredients";
import { useEffect, useMemo, useState, useCallback, useRef } from "react";
import dynamic from "next/dynamic";
import { triParLibelle } from "@/lib/tri";
import { RecoverProductsModal } from "@/components/RecoverProductsModal";
const ImportExportModal = dynamic(() => import("@/components/ImportExportModal").then((m) => m.ImportExportModal), { ssr: false });
import type { CSSProperties } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSearchParams } from "next/navigation";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabaseClient";
import { fetchApi } from "@/lib/fetchApi";
import { useDebounce } from "@/lib/useDebounce";
import { useIngredientsData } from "@/lib/useIngredientsData";
import { useEtablissement } from "@/lib/EtablissementContext";
import { cleEtab } from "@/lib/zonesEtablissement";

import {
  CATEGORIES,
  CAT_LABELS,
  type Category,
  type Ingredient,
  type IngredientStatus,
  type IngredientUpsert,
  type LatestOffer,
  type PriceKind,
  type Supplier,
  type Tab,
} from "@/types/ingredients";

import {
  fmtOfferPriceLine,
  legacyHasPrice,
  normalizeSupplierId,
  offerHasPrice,
  parseNum,
} from "@/lib/offers";
import { extractVolumeFromName, extractWeightGFromName, detectUnitFromName } from "@/lib/invoices/utils";
import { detectCategoryFromName } from "@/lib/invoices/categoryDetector";
import { PriceAlertsPanel } from "@/components/PriceAlertsPanel";
import { parseAllergens } from "@/lib/allergens";
import { lireAllergenesProduit } from "@/lib/fiche/allergenesFiche";
import { IngredientRow, type EditState, type IngredientRowProps, type StorageZoneOption } from "@/components/IngredientRow";
import { BaseProduits, VoletDroit } from "@/components/produits/BaseProduits";
import { BlocStock } from "@/components/produits/BlocStock";
import type { StockItem } from "@/lib/stockTypes";
import { useBureau } from "@/hooks/useBureau";
import { useReglageDemande } from "@/hooks/useReglageDemande";
import { useProfile } from "@/lib/ProfileContext";
import { useVoirMontants } from "@/lib/useVoirMontants";
import { cachedSupplierColor, loadSupplierColors } from "@/lib/supplierColors";
import { updateDerivedIngredients, computeDerivedPrice, computeRendement } from "@/lib/rendement";
import DuplicatePanel from "@/components/DuplicatePanel";
import { similarity } from "@/lib/duplicateDetection";
import { clePaire, useDoublonsEcartes } from "@/lib/doublonsEcartes";
import { pointsAControler } from "@/lib/produits/aControler";
import { useDoublons } from "@/lib/useDoublons";
import { normaliserSousCategorie } from "@/lib/styleCategories";
import { BottomSheet } from "@/components/layout/BottomSheet";
import { dateFermeture, fermerOffresActives } from "@/lib/offerClosing";
import { appliquerEtablissements, desactiverProduits, reactiverProduits, retirerPartagesDuCote } from "@/lib/produitsActifs";

type OfferPayload = Record<string, unknown>;

/**
 * Écrit l'offre active d'un ingrédient : désactive les précédentes puis
 * insère la nouvelle. Si une offre active subsiste malgré tout (deux
 * enregistrements concurrents), on la met à jour en place au lieu
 * d'échouer sur l'index unique (ingredient_id, supplier_id) WHERE is_active.
 * Retourne un message d'erreur, ou null si tout s'est bien passé.
 */
async function writeActiveOffer(payload: OfferPayload): Promise<string | null> {
  const ingredientId = payload.ingredient_id as string;
  const supplierId = payload.supplier_id as string;
  const off = await supabase.from("supplier_offers")
    .update({ is_active: false, valid_to: dateFermeture() })
    .eq("ingredient_id", ingredientId).eq("is_active", true);
  if (off.error) return off.error.message;

  const ins = await supabase.from("supplier_offers").insert(payload);
  if (!ins.error) return null;
  if ((ins.error as { code?: string }).code !== "23505") return ins.error.message;

  const { data: restante } = await supabase.from("supplier_offers")
    .select("id")
    .eq("ingredient_id", ingredientId).eq("supplier_id", supplierId)
    .eq("is_active", true).limit(1).maybeSingle();
  if (!restante) return ins.error.message;
  const upd = await supabase.from("supplier_offers").update(payload).eq("id", restante.id);
  return upd.error ? upd.error.message : null;
}

type IngredientPatch = Partial<
  Pick<Ingredient, "status" | "status_note" | "validated_at" | "validated_by">
>;

// ─── shared input style helpers ────────────────────────────────────────────
const iCls = "w-full h-[44px] rounded-[10px] border border-black/[.12] px-3 text-base bg-white/65 outline-none";
const sCls = "w-full h-[44px] rounded-[10px] border border-black/[.12] pl-3 pr-[34px] text-base bg-white/65";
const lCls = "text-[12px] opacity-75 mb-1.5";

/** Ouverture d'une seule fiche produit en volet, par-dessus une autre page (fiche technique de la Carte) */
export type VoletProduit = { id: string; onFermer: () => void; onEnregistre: (id: string) => void };

export function PageProduits({ volet }: { volet?: VoletProduit }) {
  const router = useRouter();
  const { can } = useProfile();
  const userCanWrite = can("achats.edit");
  // Montants réservés aux administrateurs et managers, jamais la tablette (05/11/2026) : prix d'achat, variations, franco
  const voirMontants = useVoirMontants();
  const { current: etab } = useEtablissement();

  const [q, setQ] = useState("");
  const debouncedQ = useDebounce(q, 300);
  // Fiches désactivées (is_active = false) : hors liste et hors compteurs, sauf case « Afficher les désactivées »
  const [showInactive, setShowInactive] = useState(false);
  const { items, suppliers, supplierAliases, offers, allOffers, alertMap, loading, loadingMore, hasMore, totalCount, validatedCount, sansPrixCount, loadMore, error: dataError, mutate, mutateOne, removeItem } = useIngredientsData(debouncedQ, etab?.id, etab?.slug, showInactive);
  // Filtre aussi côté client : une fiche passée inactive à l'édition (rechargée seule) disparaît aussitôt
  const visibleItems = useMemo(() => showInactive ? items : items.filter((x) => x.is_active !== false), [items, showInactive]);

  const [session, setSession] = useState<Session | null>(null);

  useEffect(() => {
    let unsub: { unsubscribe: () => void } | null = null;
    (async () => {
      const { data } = await supabase.auth.getSession();
      setSession(data.session ?? null);
      const { data: sub } = supabase.auth.onAuthStateChange((_event, nextSession) => {
        setSession(nextSession ?? null);
      });
      unsub = sub?.subscription ?? null;
    })();
    return () => { if (unsub) unsub.unsubscribe(); };
  }, []);

  const userId = session?.user?.id ?? null;

  const searchParams = useSearchParams();
  const backUrl = volet ? null : searchParams.get("back") ?? null;
  const editParam = volet?.id ?? searchParams.get("edit");
  const supplierParam = searchParams.get("supplier");

  // ?tab=a_commander (depuis la proposition de commande) ouvre directement les produits sous le minimum
  const [tab, setTab] = useState<Tab>(() => (searchParams.get("tab") === "a_commander" ? "a_commander" : "all"));
  const [filterCategory, setFilterCategory] = useState<"all" | Category>("all");
  const [filterSupplier, setFilterSupplier] = useState<"all" | string>(supplierParam ?? "all");
  // Zone de stockage (vue bureau) : sur les zones de l'établissement courant (storage_zone / storage_zone_2)
  const [filterZone, setFilterZone] = useState<"all" | string>("all");
  /** Cuisine ou épicerie (07/12/2026) : ce qu'on travaille, ce qu'on vend tel quel */
  const [filterUsage, setFilterUsage] = useState<"all" | "cuisine" | "epicerie">("all");
  // Ordinateur / tablette (tableau + volet à droite) ou téléphone (cartes + feuille du bas)
  const bureau = useBureau();
  const [storageZones, setStorageZones] = useState<StorageZoneOption[]>([]);
  // Stock théorique (dernier inventaire clôturé + réceptions − ventes), une lecture par établissement
  const [stock, setStock] = useState<{ items: StockItem[]; inventoryDate: string | null } | null>(null);
  useEffect(() => {
    if (!etab?.id) return;
    let annule = false;
    (async () => {
      try {
        const res = await fetchApi("/api/stock");
        const json = res.ok ? await res.json() : null;
        if (!annule) setStock(json ? { items: (json.items ?? []) as StockItem[], inventoryDate: json.inventory_date ?? null } : { items: [], inventoryDate: null });
      } catch { if (!annule) setStock({ items: [], inventoryDate: null }); }
    })();
    return () => { annule = true; };
  }, [etab?.id]);
  const stockMap = useMemo(() => new Map((stock?.items ?? []).map((i) => [i.ingredient_id, i])), [stock]);

  useEffect(() => {
    (async () => {
      await loadSupplierColors(supabase);
      let zq = supabase.from("storage_zones").select("id, name").order("display_order").order("name");
      if (etab?.id) zq = zq.eq("etablissement_id", etab.id);
      const { data: zData } = await zq;
      setStorageZones((zData ?? []) as StorageZoneOption[]);
    })();
  }, [etab?.id]);

  const suppliersMap = useMemo(() => {
    const m = new Map<string, Supplier>();
    for (const s of suppliers) {
      m.set(s.id, s);
      // Also index alias IDs (same supplier name in different establishments)
      const aliasSet = supplierAliases.get(s.id);
      if (aliasSet) {
        for (const aliasId of aliasSet) m.set(aliasId, s);
      }
    }
    return m;
  }, [suppliers, supplierAliases]);

  const allOffersByIngredientId = useMemo(() => {
    const m = new Map<string, LatestOffer[]>();
    for (const o of allOffers) {
      const list = m.get(o.ingredient_id) ?? [];
      list.push(o);
      m.set(o.ingredient_id, list);
    }
    return m;
  }, [allOffers]);

  const offersByIngredientId = useMemo(() => {
    const m = new Map<string, LatestOffer>();
    for (const o of offers) m.set(o.ingredient_id, o);
    return m;
  }, [offers]);

  const counts = useMemo(() => {
    const c = { to_check: 0, validated: 0, sansPrix: 0, all: visibleItems.length };
    for (const x of visibleItems) {
      const s = (x.status ?? "to_check") as IngredientStatus;
      if (s === "validated") c.validated += 1;
      else c.to_check += 1;
      if (!(offerHasPrice(offersByIngredientId.get(x.id), { piece_volume_ml: x.piece_volume_ml }) || legacyHasPrice(x))) c.sansPrix += 1;
    }
    return c;
  }, [visibleItems, offersByIngredientId]);

  const filtered = useMemo(() => {
    // Deduplicate by id (pagination can produce duplicates)
    const seen = new Set<string>();
    let base = visibleItems.filter((x) => { if (seen.has(x.id)) return false; seen.add(x.id); return true; });
    if (tab === "sans_prix") base = base.filter((x) => !(offerHasPrice(offersByIngredientId.get(x.id), { piece_volume_ml: x.piece_volume_ml }) || legacyHasPrice(x)));
    else if (tab === "a_commander") base = base.filter((x) => stockMap.get(x.id)?.alerte);
    else if (tab === "personnel") base = base.filter((x) => !!x.pour_personnel);
    else if (tab === "nouveaux") base = base.filter((x) => estNouveau(x.created_at));
    else if (tab !== "all") base = base.filter((x) => ((x.status ?? "to_check") as IngredientStatus) === tab);
    if (filterCategory !== "all") base = base.filter((x) => x.category === filterCategory);
    if (filterSupplier !== "all") {
      const aliasIds = supplierAliases.get(filterSupplier) ?? new Set([filterSupplier]);
      base = base.filter((x) => {
        const off = offersByIngredientId.get(x.id);
        const supplierForFilter = (off?.supplier_id ?? x.supplier_id ?? null) as string | null;
        return supplierForFilter != null && aliasIds.has(supplierForFilter);
      });
    }
    if (filterZone !== "all") base = base.filter((x) => x.storage_zone === filterZone || x.storage_zone_2 === filterZone);
    if (filterUsage !== "all") base = base.filter((x) => dansUsage(x.usage, filterUsage));
    return base;
  }, [visibleItems, tab, filterCategory, filterSupplier, filterZone, filterUsage, supplierAliases, offersByIngredientId, stockMap]);

  // Categories sorted alphabetically by label (French locale)
  const CATEGORIES_ALPHA = useMemo(
    () => [...CATEGORIES].sort((a, b) => CAT_LABELS[a].localeCompare(CAT_LABELS[b], "fr")),
    [],
  );

  // Sous-catégories déjà utilisées, par catégorie : lues en base pour l'établissement (toute la base,
  // pas seulement les produits affichés : après une recherche, le menu ne proposait plus que la
  // sous-catégorie du produit trouvé, vécu 08/10/2026), complétées par celles des produits chargés.
  const [sousCategoriesBase, setSousCategoriesBase] = useState<Record<string, string[]>>({});
  useEffect(() => {
    let actif = true;
    (async () => {
      const { data } = await supabase.rpc("sous_categories_produits", { p_etab: cleEtab(etab?.slug) });
      if (!actif || !data) return;
      const m: Record<string, string[]> = {};
      for (const r of data as { category: string; sub_category: string }[]) (m[r.category] ??= []).push(r.sub_category);
      setSousCategoriesBase(m);
    })();
    return () => { actif = false; };
  }, [etab?.slug]);
  const sousCategoriesParCategorie = useMemo(() => {
    const m: Record<string, Set<string>> = {};
    for (const [c, liste] of Object.entries(sousCategoriesBase)) m[c] = new Set(liste);
    for (const x of items) {
      if (!x.sub_category) continue;
      (m[x.category] ??= new Set()).add(x.sub_category);
    }
    return Object.fromEntries(Object.entries(m).map(([c, s]) => [c, [...s].sort((a, b) => a.localeCompare(b, "fr"))])) as Record<string, string[]>;
  }, [items, sousCategoriesBase]);

  // Multi-select
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const toggleSelect = useCallback((id: string) => setSelectedIds(prev => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  }), []);
  const clearSelection = () => setSelectedIds(new Set());

  // Bulk actions
  const [bulkCatTarget, setBulkCatTarget] = useState("");
  const [bulkSubCatTarget, setBulkSubCatTarget] = useState("");
  const [bulkActing, setBulkActing] = useState(false);

  const bulkChangeCategory = async () => {
    if (!bulkCatTarget || selectedIds.size === 0) return;
    setBulkActing(true);
    const ids = [...selectedIds];
    const update: Record<string, unknown> = { category: bulkCatTarget };
    if (bulkSubCatTarget) update.sub_category = bulkSubCatTarget;
    const { error } = await supabase.from("ingredients").update(update).in("id", ids);
    if (error) { alert(error.message); setBulkActing(false); return; }
    mutate();
    clearSelection();
    setBulkCatTarget("");
    setBulkSubCatTarget("");
    setBulkActing(false);
  };

  const bulkDelete = async () => {
    if (selectedIds.size === 0) return;
    if (!confirm(`Supprimer ${selectedIds.size} produit(s) ? Les produits utilises dans des recettes seront ignores.`)) return;
    setBulkActing(true);
    // Fiches partagées : retirées de ce restaurant seulement, jamais effacées pour l'autre (25/11/2026)
    const tri = await retirerPartagesDuCote([...selectedIds], etab);
    if (tri.erreur) { alert(tri.erreur); setBulkActing(false); return; }
    let deleted = tri.partages;
    for (const id of tri.propres) {
      // Check usage in recipes
      const checks = await Promise.all([
        supabase.from("kitchen_recipe_lines").select("id", { count: "exact", head: true }).eq("ingredient_id", id),
        supabase.from("prep_recipe_lines").select("id", { count: "exact", head: true }).eq("ingredient_id", id),
        supabase.from("recipe_ingredients").select("id", { count: "exact", head: true }).eq("ingredient_id", id),
      ]);
      if (checks.some(c => (c.count ?? 0) > 0)) continue; // skip used ingredients
      await Promise.all([
        supabase.from("commande_lignes").delete().eq("ingredient_id", id),
        supabase.from("supplier_invoice_lines").delete().eq("ingredient_id", id),
        supabase.from("supplier_offers").delete().eq("ingredient_id", id),
      ]);
      await supabase.from("ingredients").delete().eq("id", id);
      deleted++;
    }
    if (deleted > 0) mutate();
    clearSelection();
    setBulkActing(false);
  };

  // Désactivation groupée : même effet que « Actif = non » dans l'import Excel
  // (fiche inactive, offres actives fermées à la date du jour, historique conservé).
  const bulkDeactivate = async () => {
    if (selectedIds.size === 0) return;
    if (!confirm(`Désactiver ${selectedIds.size} produit(s) ? Ils disparaissent des listes et des commandes, leur historique de prix est conservé. Case « Afficher les désactivées » pour les revoir.`)) return;
    setBulkActing(true);
    // Fiches partagées : retirées de ce restaurant seulement (25/11/2026)
    const err = await desactiverProduits([...selectedIds], etab);
    if (err) { alert(err); setBulkActing(false); return; }
    mutate();
    clearSelection();
    setBulkActing(false);
  };

  const bulkReactivate = async () => {
    if (selectedIds.size === 0) return;
    setBulkActing(true);
    const err = await reactiverProduits([...selectedIds]);
    if (err) alert(err);
    mutate();
    clearSelection();
    setBulkActing(false);
  };
  /** Interrupteur de la ligne : actif ↔ inactif, sans confirmation (réversible en un clic) */
  const toggleActif = async (x: Ingredient) => {
    const err = x.is_active === false ? await reactiverProduits([x.id]) : await desactiverProduits([x.id], etab);
    if (err) { alert(err); return; }
    mutate();
  };
  const selectionInactifs = [...selectedIds].some((id) => items.find((x) => x.id === id)?.is_active === false);

  const selectAllFiltered = () => setSelectedIds(new Set(filtered.map((x) => x.id)));
  // À contrôler (24/11/2026) : les fiches sans point à corriger, cochées d'un coup puis validées d'un coup
  const aUnPrixFiche = useCallback((x: Ingredient) => offerHasPrice(offersByIngredientId.get(x.id), { piece_volume_ml: x.piece_volume_ml }) || legacyHasPrice(x), [offersByIngredientId]);
  const pretsAValider = useMemo(() => filtered.filter((x) => x.is_active !== false && ((x.status ?? "to_check") as IngredientStatus) !== "validated"
    && pointsAControler(x, offersByIngredientId.get(x.id), aUnPrixFiche(x)).length === 0), [filtered, offersByIngredientId, aUnPrixFiche]);
  const bulkValider = async () => {
    const choisis = items.filter((x) => selectedIds.has(x.id) && ((x.status ?? "to_check") as IngredientStatus) !== "validated");
    if (!choisis.length) { alert("Rien à valider dans la sélection : ces fiches sont déjà validées."); return; }
    if (!userId) { alert("Utilisateur non connecté."); return; }
    const avecPrix = choisis.filter(aUnPrixFiche), sansPrix = choisis.length - avecPrix.length;
    const reste = avecPrix.filter((x) => pointsAControler(x, offersByIngredientId.get(x.id), true).length > 0).length;
    if (!avecPrix.length) { alert("Aucune fiche de la sélection n'a de prix : ajoute un prix avant de valider."); return; }
    if (!confirm(`Valider ${avecPrix.length} fiche${avecPrix.length > 1 ? "s" : ""} ?${reste ? `\n\nAttention : ${reste} ont encore un point signalé (catégorie, prix ou nom). Elles seront validées quand même.` : ""}${sansPrix ? `\n\n${sansPrix} sans prix ne seront pas validées.` : ""}`)) return;
    setBulkActing(true);
    const ids = avecPrix.map((x) => x.id);
    for (let i = 0; i < ids.length; i += 100) {
      const { error } = await supabase.from("ingredients").update({ status: "validated", validated_at: new Date().toISOString(), validated_by: userId, status_note: null }).in("id", ids.slice(i, i + 100));
      if (error) { alert(error.message); setBulkActing(false); return; }
    }
    mutate();
    clearSelection();
    setBulkActing(false);
  };

  const [showCreateForm, setShowCreateForm] = useState(false);
  const [showRecover, setShowRecover] = useState(false);
  const [showImportExport, setShowImportExport] = useState(false);
  // Paramètres : /ingredients?reglage=excel ouvre la fenêtre Import / Export, une fois le droit d'écriture connu (jamais dans le volet seul)
  const demandeExcel = useReglageDemande("excel");
  if (demandeExcel.aOuvrir && !volet && userCanWrite) { demandeExcel.vu(); setShowImportExport(true); }
  const [showDuplicates, setShowDuplicates] = useState(false);

  // Supplier modal
  const [modalSupplierId, setModalSupplierId] = useState<string | null>(null);
  const [supplierForm, setSupplierForm] = useState({ contact_name: "", phone: "", email: "", franco_minimum: "", notes: "" });
  const [supplierSaving, setSupplierSaving] = useState(false);
  const [supplierSaved, setSupplierSaved] = useState(false);
  const [showRendementCalc, setShowRendementCalc] = useState(false);
  const [rcIngredientId, setRcIngredientId] = useState<string>("");
  const [rcPoidsBrut, setRcPoidsBrut] = useState<number | "">(1000);
  const [rcPoidsNet, setRcPoidsNet] = useState<number | "">(625);
  const [rcDeriveName, setRcDeriveName] = useState("");
  const [rcSaving, setRcSaving] = useState(false);
  // Paires « pas un doublon » partagées entre appareils (24/11/2026)
  const { ignores: ignoreKeys, ecarter: ecarterDoublons } = useDoublonsEcartes();

  // Même source que la page Doublons (29/10) : toutes les fiches actives, pas seulement celles chargées ici
  const { paires: duplicatePairs } = useDoublons(ignoreKeys);

  // ─── Stable callbacks ────────────────────────────────────────────────────
  const setIngredientStatus = useCallback(async (id: string, next: IngredientStatus) => {
    const ing = items.find((x) => x.id === id);
    const off = offersByIngredientId.get(id);
    if (next === "validated") {
      const hasPrice = offerHasPrice(off, { piece_volume_ml: ing?.piece_volume_ml }) || (ing ? legacyHasPrice(ing) : false);
      if (!hasPrice) { alert("Impossible de valider : ajoute un prix (offre fournisseur ou legacy) avant."); return; }
    }
    const patch: IngredientPatch = { status: next };
    if (next === "validated") {
      if (!userId) { alert("Utilisateur non connecté."); return; }
      patch.validated_at = new Date().toISOString();
      patch.validated_by = userId;
      patch.status_note = null;
    }
    if (next === "to_check") { patch.status_note = null; patch.validated_at = null; patch.validated_by = null; }
    const r = await supabase.from("ingredients").update(patch).eq("id", id);
    if (r.error) { alert(r.error.message); return; }
    const sy = window.scrollY;
    await mutateOne(id);
    requestAnimationFrame(() => window.scrollTo(0, sy));
  }, [items, offersByIngredientId, userId, mutateOne]);

  const openDeriveModal = useCallback((x: Ingredient) => {
    setRcIngredientId(x.id);
    setRcDeriveName("");
    setRcPoidsBrut(1000);
    setRcPoidsNet(625);
    setShowRendementCalc(true);
  }, []);

  const [newName, setNewName] = useState("");
  const [newCategory, setNewCategory] = useState<Category>("preparation");
  const [newSupplierId, setNewSupplierId] = useState<string>("");
  const [priceKind, setPriceKind] = useState<PriceKind>("unit");
  const [newUnit, setNewUnit] = useState<"kg" | "l" | "pc">("kg");
  const [newUnitPrice, setNewUnitPrice] = useState("");
  const [newDensity, setNewDensity] = useState("1.0");
  const [newPieceWeightG, setNewPieceWeightG] = useState("");
  const [newPieceVolumeMl, setNewPieceVolumeMl] = useState("");
  const [packTotalQty, setPackTotalQty] = useState("");
  const [packPrice, setPackPrice] = useState("");
  const [packCount, setPackCount] = useState("");
  const [packEachQty, setPackEachQty] = useState("");
  const [packEachUnit, setPackEachUnit] = useState<"kg" | "l" | "pc">("l");
  const [packPieceWeightG, setPackPieceWeightG] = useState("");

  const [editingId, setEditingId] = useState<string | null>(null);
  // Anti double-enregistrement : sur mobile un double tap lançait deux
  // sauvegardes en parallèle, la seconde violait l'unicité des offres actives.
  const savingRef = useRef(false);
  const [edit, setEdit] = useState<EditState | null>(null);

  function handleNewNameChange(value: string) {
    setNewName(value);
    if (!value.trim()) return;
    const detectedCat = detectCategoryFromName(value);
    if (detectedCat !== "autre") setNewCategory(detectedCat);
    const detectedUnit = detectUnitFromName(value);
    setNewUnit(detectedUnit);
    const vol = extractVolumeFromName(value);
    if (vol != null) setNewPieceVolumeMl(String(vol));
    const weightG = extractWeightGFromName(value);
    if (weightG != null) setNewPieceWeightG(String(weightG));
  }

  function resetCreatePriceBlocks() {
    setNewUnit("kg"); setNewUnitPrice(""); setNewDensity("1.0");
    setNewPieceWeightG(""); setNewPieceVolumeMl("");
    setPackTotalQty(""); setPackPrice(""); setPackCount("");
    setPackEachQty(""); setPackEachUnit("l"); setPackPieceWeightG("");
  }

  const _previewCreatePack = useMemo(() => {
    let d: LatestOffer | null = null;
    if (priceKind === "unit") {
      const p = parseNum(newUnitPrice);
      if (p != null && p > 0) {
        if (newUnit === "pc") {
          const pw = parseNum(newPieceWeightG);
          d = { ingredient_id: "", supplier_id: "", price_kind: "unit", unit: "pc", unit_price: p, pack_price: null, pack_total_qty: null, pack_unit: null, pack_count: null, pack_each_qty: null, pack_each_unit: null, density_kg_per_l: null, piece_weight_g: pw ?? null };
        } else if (newUnit === "l") {
          const dens = parseNum(newDensity);
          if (dens != null && dens > 0) d = { ingredient_id: "", supplier_id: "", price_kind: "unit", unit: "l", unit_price: p, pack_price: null, pack_total_qty: null, pack_unit: null, pack_count: null, pack_each_qty: null, pack_each_unit: null, density_kg_per_l: dens, piece_weight_g: null };
        } else {
          d = { ingredient_id: "", supplier_id: "", price_kind: "unit", unit: "kg", unit_price: p, pack_price: null, pack_total_qty: null, pack_unit: null, pack_count: null, pack_each_qty: null, pack_each_unit: null, density_kg_per_l: null, piece_weight_g: null };
        }
      }
    } else if (priceKind === "pack_simple") {
      const pp = parseNum(packPrice); const qty = parseNum(packTotalQty);
      if (pp != null && pp > 0 && qty != null && qty > 0) {
        if (newUnit === "l") {
          const dens = parseNum(newDensity);
          if (dens != null && dens > 0) d = { ingredient_id: "", supplier_id: "", price_kind: "pack_simple", unit: null, unit_price: null, pack_price: pp, pack_total_qty: qty, pack_unit: "l", pack_count: null, pack_each_qty: null, pack_each_unit: null, density_kg_per_l: dens, piece_weight_g: null };
        } else {
          d = { ingredient_id: "", supplier_id: "", price_kind: "pack_simple", unit: null, unit_price: null, pack_price: pp, pack_total_qty: qty, pack_unit: "kg", pack_count: null, pack_each_qty: null, pack_each_unit: null, density_kg_per_l: null, piece_weight_g: null };
        }
      }
    } else if (priceKind === "pack_composed") {
      const pp = parseNum(packPrice); const c = parseNum(packCount);
      if (pp != null && pp > 0 && c != null && c > 0) {
        if (packEachUnit === "pc") {
          const pw = parseNum(packPieceWeightG);
          if (pw != null && pw > 0) d = { ingredient_id: "", supplier_id: "", price_kind: "pack_composed", unit: null, unit_price: null, pack_price: pp, pack_total_qty: null, pack_unit: null, pack_count: c, pack_each_qty: null, pack_each_unit: "pc", density_kg_per_l: null, piece_weight_g: pw };
        } else {
          const each = parseNum(packEachQty);
          if (each != null && each > 0) {
            if (packEachUnit === "l") {
              const dens = parseNum(newDensity);
              if (dens != null && dens > 0) d = { ingredient_id: "", supplier_id: "", price_kind: "pack_composed", unit: null, unit_price: null, pack_price: pp, pack_total_qty: null, pack_unit: null, pack_count: c, pack_each_qty: each, pack_each_unit: "l", density_kg_per_l: dens, piece_weight_g: null };
            } else {
              d = { ingredient_id: "", supplier_id: "", price_kind: "pack_composed", unit: null, unit_price: null, pack_price: pp, pack_total_qty: null, pack_unit: null, pack_count: c, pack_each_qty: each, pack_each_unit: "kg", density_kg_per_l: null, piece_weight_g: null };
            }
          }
        }
      }
    }
    if (!d) return "";
    const line = fmtOfferPriceLine(d, { piece_volume_ml: parseNum(newPieceVolumeMl) });
    return `${line.main} • ${line.sub}`;
  }, [priceKind, newUnit, newUnitPrice, newDensity, newPieceWeightG, newPieceVolumeMl, packPrice, packTotalQty, packCount, packEachQty, packEachUnit, packPieceWeightG]);

  type SupplierOfferPayload = {
    user_id: string; ingredient_id: string; supplier_id: string; price_kind: PriceKind;
    is_active: boolean; price: number; unit?: "kg" | "l" | "pc" | null; unit_price?: number | null;
    pack_price?: number | null; pack_total_qty?: number | null; pack_unit?: "kg" | "l" | null;
    pack_count?: number | null; pack_each_qty?: number | null; pack_each_unit?: "kg" | "l" | "pc" | null;
    density_kg_per_l?: number | null; piece_weight_g?: number | null;
  };

  function buildOfferFromCreate(ingredient_id: string, uid: string, ingEtabId?: string | null): SupplierOfferPayload | null {
    // Sans fournisseur choisi : « Interne (sans facture) » (ingrédients sans achat, ex. eau du robinet)
    const interne = suppliers.find((s) => /^\s*interne\b/i.test(s.name ?? ""));
    const supplier_id = normalizeSupplierId(newSupplierId) ?? interne?.id ?? null;
    if (!supplier_id) { alert("Fournisseur obligatoire pour enregistrer une offre (ou créez le fournisseur « Interne (sans facture) »)."); return null; }
    if (!uid) { alert("Utilisateur non connecté. Impossible d'enregistrer l'offre."); return null; }
    const resolvedEtabId = etab?.id ?? ingEtabId;
    const etabExtra = resolvedEtabId ? { etablissement_id: resolvedEtabId } : {};
    if (priceKind === "unit") {
      const p = parseNum(newUnitPrice);
      if (p == null || p <= 0) { alert("Prix unitaire invalide."); return null; }
      if (newUnit === "pc") { const pw = parseNum(newPieceWeightG) ?? null; return { user_id: uid, ingredient_id, supplier_id, price_kind: "unit", unit: "pc", unit_price: p, price: p, piece_weight_g: pw, density_kg_per_l: null, is_active: true, ...etabExtra }; }
      if (newUnit === "l") { const d = parseNum(newDensity); if (d == null || d <= 0) { alert("Densité obligatoire (kg/L)."); return null; } return { user_id: uid, ingredient_id, supplier_id, price_kind: "unit", unit: "l", unit_price: p, price: p, density_kg_per_l: d, piece_weight_g: null, is_active: true, ...etabExtra }; }
      return { user_id: uid, ingredient_id, supplier_id, price_kind: "unit", unit: "kg", unit_price: p, price: p, density_kg_per_l: null, piece_weight_g: null, is_active: true, ...etabExtra };
    }
    if (priceKind === "pack_simple") {
      const pp = parseNum(packPrice); const qty = parseNum(packTotalQty);
      if (pp == null || pp <= 0) { alert("Prix du pack invalide."); return null; }
      if (qty == null || qty <= 0) { alert("Quantité totale du pack invalide."); return null; }
      if (newUnit === "l") { const d = parseNum(newDensity); if (d == null || d <= 0) { alert("Densité obligatoire (kg/L)."); return null; } return { user_id: uid, ingredient_id, supplier_id, price_kind: "pack_simple", pack_price: pp, price: pp, pack_total_qty: qty, pack_unit: "l", density_kg_per_l: d, piece_weight_g: null, is_active: true, ...etabExtra }; }
      return { user_id: uid, ingredient_id, supplier_id, price_kind: "pack_simple", pack_price: pp, price: pp, pack_total_qty: qty, pack_unit: "kg", density_kg_per_l: null, piece_weight_g: null, is_active: true, ...etabExtra };
    }
    if (priceKind === "pack_composed") {
      const pp = parseNum(packPrice); const c = parseNum(packCount);
      if (pp == null || pp <= 0) { alert("Prix du pack invalide."); return null; }
      if (c == null || c <= 0) { alert("Nombre d'unités invalide."); return null; }
      if (packEachUnit === "pc") { const pw = parseNum(packPieceWeightG); if (pw == null || pw <= 0) { alert("Poids pièce obligatoire (g)."); return null; } return { user_id: uid, ingredient_id, supplier_id, price_kind: "pack_composed", pack_price: pp, price: pp, pack_count: c, pack_each_unit: "pc", piece_weight_g: pw, density_kg_per_l: null, is_active: true, ...etabExtra }; }
      const each = parseNum(packEachQty);
      if (each == null || each <= 0) { alert("Quantité par élément invalide."); return null; }
      if (packEachUnit === "l") { const d = parseNum(newDensity); if (d == null || d <= 0) { alert("Densité obligatoire (kg/L)."); return null; } return { user_id: uid, ingredient_id, supplier_id, price_kind: "pack_composed", pack_price: pp, price: pp, pack_count: c, pack_each_qty: each, pack_each_unit: "l", density_kg_per_l: d, piece_weight_g: null, is_active: true, ...etabExtra }; }
      return { user_id: uid, ingredient_id, supplier_id, price_kind: "pack_composed", pack_price: pp, price: pp, pack_count: c, pack_each_qty: each, pack_each_unit: "kg", density_kg_per_l: null, piece_weight_g: null, is_active: true, ...etabExtra };
    }
    return null;
  }

  async function addIngredient(e: React.FormEvent): Promise<boolean> {
    e.preventDefault();
    const name = newName.trim();
    if (!name) { alert("Nom obligatoire."); return false; }
    const supplier_id = newCategory === "preparation" ? null : (normalizeSupplierId(newSupplierId) || null);
    const baseIngredient: IngredientUpsert = {
      name, category: newCategory,
      // Allergènes : jamais devinés à l'enregistrement (seul Paul les enregistre). Les fiches techniques proposent déjà les devinés « à vérifier ».
      allergens: null,
      is_active: true, default_unit: "g", purchase_price: null, purchase_unit: null,
      purchase_unit_label: null, purchase_unit_name: newUnit, density_g_per_ml: 1.0,
      piece_weight_g: null,
      piece_volume_ml: (() => {
        const fromForm = parseNum(newPieceVolumeMl);
        if (fromForm != null && fromForm > 0) return fromForm;
        const fromName = extractVolumeFromName(name);
        if (fromName != null) return fromName;
        if (newCategory === "vins" || newCategory === "spiritueux" || newCategory === "biere" || newCategory === "liqueurs" || newCategory === "soft") return 750;
        return null;
      })(),
      supplier_id,
      import_name: name,
      ...(etab ? { etablissement_id: etab.id } : {}),
    };
    const ins = await supabase.from("ingredients").insert(baseIngredient).select("id").single();
    if (ins.error) {
      if (ins.error.message.includes("ingredients_etab_name")) {
        alert(`Un ingredient "${name}" existe déjà. Choisissez un autre nom.`);
      } else if (ins.error.message.includes("unique_supplier_sku_per_user")) {
        alert(`Un ingrédient avec le même code article (SKU) existe déjà pour ce fournisseur.`);
      } else {
        alert(ins.error.message);
      }
      return false;
    }
    const ingredient_id = ins.data.id as string;
    if (supplier_id && newCategory !== "preparation") {
      if (!userId) { alert("Utilisateur non connecté. Impossible d'enregistrer l'offre."); return false; }
      const offerPayload = buildOfferFromCreate(ingredient_id, userId);
      if (!offerPayload) return false;
      const erreur = await writeActiveOffer(offerPayload);
      if (erreur) { alert(erreur); return false; }
    }
    setNewName(""); setNewCategory("preparation"); setNewSupplierId(""); setPriceKind("unit"); resetCreatePriceBlocks();
    await mutate();
    return true;
  }

  /**
   * Unité de commande devinée depuis l'offre quand la fiche n'en a pas : toujours une unité de la liste
   * (`UNITES_COMMANDE`), jamais un libellé libre. Avant : « colis 8 × 50L », que le libellé de colisage ne
   * connaît pas → l'ouverture de la fiche plantait toute l'application (KIT CAPS Hyg'Up, 07/10/2026).
   */
  const guessOrderUnit = useCallback((off: LatestOffer | undefined): string => {
    if (!off) return "";
    const kind = off.price_kind;
    if (kind === "pack_composed" || kind === "pack_simple") return "colis";
    if (kind === "unit") {
      if (off.unit === "kg") return "kg";
      if (off.unit === "l") return "litre";
      if (off.unit === "pc") return "piece";
    }
    return "";
  }, []);

  const startEdit = useCallback((x: Ingredient) => {
    const off = offersByIngredientId.get(x.id);
    const isPrep = x.category === "preparation";
    // Resolve supplier ID to canonical (deduplicated) ID so it matches the dropdown
    const rawSupplierId = isPrep ? "" : (off?.supplier_id ?? (x.supplier_id ?? ""));
    const canonicalSupplier = rawSupplierId ? suppliersMap.get(rawSupplierId) : null;
    const supplierId = canonicalSupplier?.id ?? rawSupplierId;

    // ── Map old DB offer to new EditState ──
    let baseUnit: "piece" | "kg" | "litre" = "kg";
    let baseUnitLabel = "";
    let pieceContentQty = "";
    let pieceContentUnit = "cl";
    let hasConditionnement = false;
    let conditionnementLabel = "carton";
    let qtyPerConditionnement = "";
    let pricePerBaseUnit = "";
    let pricePerConditionnement = "";
    const pricePerKgOrL = "";
    let priceSource: EditState["priceSource"] = null;

    if (off) {
      const pk = off.price_kind;
      if (pk === "unit") {
        if (off.unit === "kg") {
          baseUnit = "kg";
          pricePerBaseUnit = off.unit_price != null ? String(off.unit_price) : "";
          priceSource = pricePerBaseUnit ? "base" : null;
        } else if (off.unit === "l") {
          baseUnit = "litre";
          pricePerBaseUnit = off.unit_price != null ? String(off.unit_price) : "";
          priceSource = pricePerBaseUnit ? "base" : null;
        } else {
          // pc
          baseUnit = "piece";
          baseUnitLabel = x.purchase_unit_label || x.order_unit_label || "piece";
          // Piece-type labels that correspond to base unit piece
          const PIECE_LABELS = new Set(["piece", "pièce", "bac", "barquette", "bidon", "bloc", "boite", "bouteille", "brick", "cagette", "carton", "fut", "meule", "pack", "paquet", "plateau", "poche", "sac", "sachet", "seau"]);
          if (!PIECE_LABELS.has(baseUnitLabel.toLowerCase())) baseUnitLabel = "piece";
          else baseUnitLabel = baseUnitLabel.toLowerCase() === "pièce" ? "piece" : baseUnitLabel.toLowerCase();
          pricePerBaseUnit = off.unit_price != null ? String(off.unit_price) : "";
          priceSource = pricePerBaseUnit ? "base" : null;
          // Derive piece content from piece_volume_ml or piece_weight_g
          if (x.piece_volume_ml != null && x.piece_volume_ml > 0) {
            if (x.piece_volume_ml >= 1000) {
              pieceContentQty = String(x.piece_volume_ml / 1000);
              pieceContentUnit = "L";
            } else if (x.piece_volume_ml % 10 === 0) {
              pieceContentQty = String(x.piece_volume_ml / 10);
              pieceContentUnit = "cl";
            } else {
              pieceContentQty = String(x.piece_volume_ml);
              pieceContentUnit = "ml";
            }
          } else if (off.piece_weight_g != null && off.piece_weight_g > 0) {
            if (off.piece_weight_g >= 1000) {
              pieceContentQty = String(off.piece_weight_g / 1000);
              pieceContentUnit = "kg";
            } else {
              pieceContentQty = String(off.piece_weight_g);
              pieceContentUnit = "g";
            }
          }
        }
      } else if (pk === "pack_simple") {
        // pack_simple: baseUnit = kg or litre, cond = the pack
        baseUnit = off.pack_unit === "l" ? "litre" : "kg";
        hasConditionnement = true;
        conditionnementLabel = x.order_unit_label || "carton";
        // If the order_unit_label is a base unit, default to carton
        const BASE_LABELS = new Set(["kg", "litre", "pièce", ""]);
        if (BASE_LABELS.has(conditionnementLabel)) conditionnementLabel = "carton";
        qtyPerConditionnement = off.pack_total_qty != null ? String(off.pack_total_qty) : "";
        pricePerConditionnement = off.pack_price != null ? String(off.pack_price) : "";
        priceSource = pricePerConditionnement ? "cond" : null;
        // Compute base price from cond
        const pp = off.pack_price ?? 0;
        const qty = off.pack_total_qty ?? 0;
        if (pp > 0 && qty > 0) pricePerBaseUnit = (pp / qty).toFixed(2);
      } else if (pk === "pack_composed") {
        // pack_composed: baseUnit = piece, cond = the pack
        baseUnit = "piece";
        baseUnitLabel = "piece";
        // Try to guess from pack_each_unit
        if (off.pack_each_unit === "pc") {
          baseUnitLabel = x.purchase_unit_label || x.order_unit_label || "bouteille";
          const PIECE_LABELS = new Set(["piece", "pièce", "bac", "barquette", "bidon", "bloc", "boite", "bouteille", "brick", "cagette", "carton", "fut", "meule", "pack", "paquet", "plateau", "poche", "sac", "sachet", "seau"]);
          if (!PIECE_LABELS.has(baseUnitLabel.toLowerCase())) baseUnitLabel = "bouteille";
          else baseUnitLabel = baseUnitLabel.toLowerCase() === "pièce" ? "piece" : baseUnitLabel.toLowerCase();
        }
        hasConditionnement = true;
        conditionnementLabel = x.order_unit_label || "carton";
        qtyPerConditionnement = off.pack_count != null ? String(off.pack_count) : "";
        pricePerConditionnement = off.pack_price != null ? String(off.pack_price) : "";
        priceSource = pricePerConditionnement ? "cond" : null;
        // Compute base price
        const pp = off.pack_price ?? 0;
        const cnt = off.pack_count ?? 0;
        if (pp > 0 && cnt > 0) pricePerBaseUnit = (pp / cnt).toFixed(2);
        // Piece content
        if (x.piece_volume_ml != null && x.piece_volume_ml > 0) {
          if (x.piece_volume_ml >= 1000) {
            pieceContentQty = String(x.piece_volume_ml / 1000);
            pieceContentUnit = "L";
          } else if (x.piece_volume_ml % 10 === 0) {
            pieceContentQty = String(x.piece_volume_ml / 10);
            pieceContentUnit = "cl";
          } else {
            pieceContentQty = String(x.piece_volume_ml);
            pieceContentUnit = "ml";
          }
        } else if (off.piece_weight_g != null && off.piece_weight_g > 0) {
          if (off.piece_weight_g >= 1000) {
            pieceContentQty = String(off.piece_weight_g / 1000);
            pieceContentUnit = "kg";
          } else {
            pieceContentQty = String(off.piece_weight_g);
            pieceContentUnit = "g";
          }
        }
      }
    } else {
      // Sans offre active (produit créé par l'import, ou prix jamais saisi) : l'unité, le contenu et le colisage
      // viennent de la fiche elle-même. Avant, la fiche s'ouvrait « au kilo, sans conditionnement » et le prix
      // tapé au pot était perdu (confiture Agrisicilia, 08/10/2026).
      const PIECE_LABELS = new Set(["piece", "pièce", "bac", "barquette", "bidon", "bloc", "boite", "bouteille", "brick", "cagette", "carton", "fut", "meule", "pack", "paquet", "plateau", "poche", "pot", "sac", "sachet", "seau"]);
      const unite = (x.purchase_unit_name ?? "").toLowerCase();
      const label = (x.purchase_unit_label ?? "").toLowerCase();
      if (unite === "pc" || unite === "piece" || unite === "pièce" || (unite === "" && PIECE_LABELS.has(label))) {
        baseUnit = "piece";
        baseUnitLabel = PIECE_LABELS.has(label) ? (label === "pièce" ? "piece" : label) : "piece";
        if (x.piece_volume_ml != null && x.piece_volume_ml > 0) {
          if (x.piece_volume_ml >= 1000) { pieceContentQty = String(x.piece_volume_ml / 1000); pieceContentUnit = "L"; }
          else if (x.piece_volume_ml % 10 === 0) { pieceContentQty = String(x.piece_volume_ml / 10); pieceContentUnit = "cl"; }
          else { pieceContentQty = String(x.piece_volume_ml); pieceContentUnit = "ml"; }
        } else if (x.piece_weight_g != null && x.piece_weight_g > 0) {
          if (x.piece_weight_g >= 1000) { pieceContentQty = String(x.piece_weight_g / 1000); pieceContentUnit = "kg"; }
          else { pieceContentQty = String(x.piece_weight_g); pieceContentUnit = "g"; }
        }
      } else if (unite === "l" || unite === "litre" || label === "l") {
        baseUnit = "litre";
      } else {
        baseUnit = "kg";
      }
      const colis = (x.order_unit_label ?? "").toLowerCase();
      if (colis && !["kg", "litre", "l", "piece", "pièce"].includes(colis) && (x.order_quantity ?? 0) > 1) {
        hasConditionnement = true;
        conditionnementLabel = colis;
        qtyPerConditionnement = String(x.order_quantity);
      }
    }

    const editState: EditState = {
      name: x.name, category: x.category, subCategory: x.sub_category ?? "", is_active: x.is_active, supplierId,
      importName: x.import_name ?? x.name,
      popinaName: x.popina_name ?? "",
      popinaDoseCl: x.popina_dose_cl != null ? String(x.popina_dose_cl) : "",
      useOffer: !isPrep,
      baseUnit, baseUnitLabel, pieceContentQty, pieceContentUnit,
      hasConditionnement, conditionnementLabel, qtyPerConditionnement,
      pricePerBaseUnit, pricePerConditionnement, pricePerKgOrL,
      priceSource,
      allergens: parseAllergens(x.allergens),
      allergensAucun: lireAllergenesProduit(x.allergens)?.length === 0,
      orderUnitLabel: x.order_unit_label || guessOrderUnit(off),
      orderQuantity: x.order_quantity != null ? String(x.order_quantity) : "",
      orderElement: x.order_element ?? "",
      orderElementPermis: !!x.order_element_permis,
      storageZone: x.storage_zone ?? "",
      stockMin: x.stock_min != null ? String(x.stock_min) : "",
      stockObjectif: x.stock_objectif != null ? String(x.stock_objectif) : "",
      stockMax: x.stock_max != null ? String(x.stock_max) : "",
      establishments: x.establishments ?? ["bellomio", "piccola"],
      pourPersonnel: !!x.pour_personnel,
      supplierSku: x.supplier_sku ?? "",
      tvaAchat: x.tva_achat != null ? String(Number(x.tva_achat)) : "",
      usage: x.usage ?? "cuisine",
      rayonEpicerie: x.rayon_epicerie ?? "",
    };

    // Run auto-calc to fill missing prices (e.g. kgL from base price). Source déduite du champ rempli si inconnue.
    if (!editState.priceSource) {
      const bp0 = parseFloat(editState.pricePerBaseUnit) || 0, cp0 = parseFloat(editState.pricePerConditionnement) || 0;
      editState.priceSource = bp0 > 0 ? "base" : cp0 > 0 ? "cond" : null;
    }
    if (editState.priceSource) {
      const contentQty = parseFloat(editState.pieceContentQty) || 0;
      const isWeightContent = (u: string) => u === "g" || u === "kg";
      const isVolumeContent = (u: string) => u === "cl" || u === "ml" || u === "L";
      const contentToMl = (q: number, u: string) => u === "cl" ? q * 10 : u === "ml" ? q : u === "L" ? q * 1000 : null;
      const contentToG = (q: number, u: string) => u === "g" ? q : u === "kg" ? q * 1000 : null;
      const bp = parseFloat(editState.pricePerBaseUnit) || 0;
      const cq = parseFloat(editState.qtyPerConditionnement) || 0;
      if (editState.hasConditionnement && bp > 0 && cq > 0 && !editState.pricePerConditionnement) editState.pricePerConditionnement = (bp * cq).toFixed(2);
      if (editState.baseUnit === "piece" && contentQty > 0 && bp > 0 && !editState.pricePerKgOrL) {
        const cu = editState.pieceContentUnit;
        if (isWeightContent(cu)) {
          const g = contentToG(contentQty, cu);
          if (g && g > 0) editState.pricePerKgOrL = (bp / g * 1000).toFixed(2);
        } else if (isVolumeContent(cu)) {
          const ml = contentToMl(contentQty, cu);
          if (ml && ml > 0) editState.pricePerKgOrL = (bp / ml * 1000).toFixed(2);
        }
      }
    }

    setEditingId(x.id);
    setEdit(editState);
  }, [offersByIngredientId, guessOrderUnit, suppliersMap]);

  function buildOfferFromEdit(ingredient_id: string, uid: string, ingEtabId?: string | null): OfferPayload | null {
    if (!edit) return null;
    if (!edit.useOffer) return null;
    const supplier_id = edit.category === "preparation" ? null : (normalizeSupplierId(edit.supplierId) || null);
    if (!supplier_id) return null;
    if (!uid) return null;
    const resolvedEtabId = etab?.id ?? ingEtabId;
    const etabExtra = resolvedEtabId ? { etablissement_id: resolvedEtabId } : {};

    const basePrice = parseNum(edit.pricePerBaseUnit);
    const condPrice = parseNum(edit.pricePerConditionnement);
    const condQty = parseNum(edit.qtyPerConditionnement);
    const contentQty = parseNum(edit.pieceContentQty);
    const cu = edit.pieceContentUnit;

    // Compute piece_weight_g from content if weight-based
    let pieceWeightG: number | null = null;
    if (edit.baseUnit === "piece" && contentQty != null && contentQty > 0) {
      if (cu === "g") pieceWeightG = contentQty;
      else if (cu === "kg") pieceWeightG = contentQty * 1000;
    }

    // Compute density from content if volume-based (for pieces: price per volume → density not directly applicable, but we preserve it)
    // We don't compute density automatically; the pricing system handles unit conversion via CpuByUnit

    if (edit.baseUnit === "kg") {
      if (!edit.hasConditionnement) {
        if (basePrice == null || basePrice <= 0) return null;
        return { user_id: uid, ingredient_id, supplier_id, price_kind: "unit", unit: "kg", unit_price: basePrice, price: basePrice, density_kg_per_l: null, piece_weight_g: null, is_active: true, ...etabExtra };
      } else {
        if (condPrice == null || condPrice <= 0) return null;
        if (condQty == null || condQty <= 0) return null;
        return { user_id: uid, ingredient_id, supplier_id, price_kind: "pack_simple", pack_price: condPrice, price: condPrice, pack_total_qty: condQty, pack_unit: "kg", density_kg_per_l: null, piece_weight_g: null, is_active: true, ...etabExtra };
      }
    } else if (edit.baseUnit === "litre") {
      if (!edit.hasConditionnement) {
        if (basePrice == null || basePrice <= 0) return null;
        return { user_id: uid, ingredient_id, supplier_id, price_kind: "unit", unit: "l", unit_price: basePrice, price: basePrice, density_kg_per_l: null, piece_weight_g: null, is_active: true, ...etabExtra };
      } else {
        if (condPrice == null || condPrice <= 0) return null;
        if (condQty == null || condQty <= 0) return null;
        return { user_id: uid, ingredient_id, supplier_id, price_kind: "pack_simple", pack_price: condPrice, price: condPrice, pack_total_qty: condQty, pack_unit: "l", density_kg_per_l: null, piece_weight_g: null, is_active: true, ...etabExtra };
      }
    } else {
      // piece
      if (!edit.hasConditionnement) {
        if (basePrice == null || basePrice <= 0) return null;
        return { user_id: uid, ingredient_id, supplier_id, price_kind: "unit", unit: "pc", unit_price: basePrice, price: basePrice, density_kg_per_l: null, piece_weight_g: pieceWeightG, is_active: true, ...etabExtra };
      } else {
        if (condPrice == null || condPrice <= 0) return null;
        if (condQty == null || condQty <= 0) return null;
        return { user_id: uid, ingredient_id, supplier_id, price_kind: "pack_composed", pack_price: condPrice, price: condPrice, pack_count: condQty, pack_each_unit: "pc", pack_each_qty: null, piece_weight_g: pieceWeightG, density_kg_per_l: null, is_active: true, ...etabExtra };
      }
    }
  }

  const previewEditPack = useMemo(() => {
    if (!edit) return "";
    if (!edit.useOffer) return "";
    // Build a summary from the new pricing fields
    const bp = parseNum(edit.pricePerBaseUnit);
    const baseLabel = edit.baseUnit === "kg" ? "kg" : edit.baseUnit === "litre" ? "L" : (edit.baseUnitLabel || "piece");
    if (bp == null || bp <= 0) return "";
    let summary = `${bp.toFixed(2)}EUR/${baseLabel}`;
    if (edit.hasConditionnement) {
      const cp = parseNum(edit.pricePerConditionnement);
      const cq = parseNum(edit.qtyPerConditionnement);
      const contentInfo = edit.baseUnit === "piece" && edit.pieceContentQty ? ` de ${edit.pieceContentQty}${edit.pieceContentUnit}` : "";
      if (cp != null && cp > 0) summary += ` -- ${cp.toFixed(2)}EUR/${edit.conditionnementLabel || "cond."}${cq ? ` (${cq} ${baseLabel}${contentInfo})` : ""}`;
    }
    if (edit.baseUnit === "piece" && (parseNum(edit.pieceContentQty) ?? 0) > 0) {
      const kp = parseNum(edit.pricePerKgOrL);
      const isWeight = edit.pieceContentUnit === "g" || edit.pieceContentUnit === "kg";
      if (kp != null && kp > 0) summary += ` -- ${kp.toFixed(2)}EUR/${isWeight ? "kg" : "L"}`;
    }
    return summary;
  }, [edit]);

  const runSaveEdit = useCallback(async () => {
    if (!editingId || !edit) return;
    const name = edit.name.trim();
    if (!name) { alert("Nom obligatoire."); return; }
    const supplier_id = normalizeSupplierId(edit.supplierId);
    // Un prix a été saisi : il faut un fournisseur et une offre complète, sinon le prix était perdu en silence
    // (la fiche s'enregistrait, pas l'offre ; vécu 08/10/2026). On prévient et on laisse la fiche ouverte.
    const prixSaisi = (parseNum(edit.pricePerBaseUnit) ?? 0) > 0 || (parseNum(edit.pricePerConditionnement) ?? 0) > 0 || (parseNum(edit.pricePerKgOrL) ?? 0) > 0;
    if (edit.is_active && edit.useOffer && prixSaisi) {
      if (!supplier_id) { alert("Choisis un fournisseur pour enregistrer le prix d'achat (« Interne (sans facture) » s'il n'y a pas de facture)."); return; }
      if (!userId) { alert("Utilisateur non connecté : le prix ne peut pas être enregistré."); return; }
      if (!buildOfferFromEdit(editingId, userId, items.find((i) => i.id === editingId)?.etablissement_id)) {
        alert("Prix incomplet : avec un conditionnement, il faut le prix et la quantité par colis ; sinon le prix à l'unité.");
        return;
      }
    }
    // Quantité par unité de commande : celle du bloc « Conditionnement » quand il est actif (une seule source, pas deux chiffres)
    const orderQuantity = (edit.hasConditionnement ? parseNum(edit.qtyPerConditionnement) : null) ?? parseNum(edit.orderQuantity) ?? null;
    // When conditionnement is active, persist its label in order_unit_label (used to reload it)
    const orderLabel = edit.hasConditionnement
      ? (edit.conditionnementLabel || edit.orderUnitLabel.trim())
      : edit.orderUnitLabel.trim();

    // Compute piece_volume_ml from pieceContentQty + pieceContentUnit
    let pieceVolumeMl: number | null = null;
    if (edit.baseUnit === "piece") {
      const cq = parseNum(edit.pieceContentQty);
      if (cq != null && cq > 0) {
        const cu = edit.pieceContentUnit;
        if (cu === "cl") pieceVolumeMl = cq * 10;
        else if (cu === "ml") pieceVolumeMl = cq;
        else if (cu === "L") pieceVolumeMl = cq * 1000;
        // For weight-based content, don't set piece_volume_ml
      }
    }

    // Persist piece type label (barquette, bouteille, etc.) in purchase_unit_label
    const purchaseUnitLabel = edit.baseUnit === "piece" ? (edit.baseUnitLabel || "piece") : edit.baseUnit === "litre" ? "L" : "kg";

    // Compute piece_weight_g for the ingredient table (weight-based piece content)
    let pieceWeightG: number | null = null;
    if (edit.baseUnit === "piece") {
      const cq = parseNum(edit.pieceContentQty);
      if (cq != null && cq > 0) {
        const cu = edit.pieceContentUnit;
        if (cu === "g") pieceWeightG = cq;
        else if (cu === "kg") pieceWeightG = cq * 1000;
      }
    }

    const avantTva = items.find((i) => i.id === editingId)?.tva_achat ?? null;
    const up: Partial<IngredientUpsert> = {
      name, category: edit.category, sub_category: normaliserSousCategorie(edit.subCategory, sousCategoriesParCategorie[edit.category] ?? []), is_active: edit.is_active, pour_personnel: edit.pourPersonnel, supplier_sku: edit.supplierSku.trim() || null,
      usage: edit.usage === "epicerie" || edit.usage === "les_deux" ? edit.usage : "cuisine",
      rayon_epicerie: edit.usage === "epicerie" || edit.usage === "les_deux" ? edit.rayonEpicerie || null : null,
      // TVA à l'achat : marquée « manuel » seulement si on l'a changée, pour que l'import ne la remplace plus
      ...((edit.tvaAchat ? Number(edit.tvaAchat) : null) !== (avantTva != null ? Number(avantTva) : null) ? { tva_achat: edit.tvaAchat ? Number(edit.tvaAchat) : null, tva_achat_source: edit.tvaAchat ? "manuel" : null } : {}),
      ...(edit.useOffer ? {} : { supplier_id }), // Don't update supplier_id when using offers (managed via supplier_offers table)
      piece_volume_ml: pieceVolumeMl,
      piece_weight_g: pieceWeightG,
      purchase_unit_label: purchaseUnitLabel,
      // Liste vide = « vérifié, aucun allergène » ; null = non renseigné (les fiches affichent « à vérifier »)
      allergens: edit.allergens.length ? edit.allergens : edit.allergensAucun ? [] : null,
      order_unit_label: orderLabel || null,
      order_quantity: orderQuantity,
      order_element: edit.orderElement || null,
      order_element_permis: edit.orderElementPermis,
      stock_min: parseNum(edit.stockMin) ?? null,
      stock_objectif: parseNum(edit.stockObjectif) ?? null,
      stock_max: parseNum(edit.stockMax) ?? null,
    } as Record<string, unknown>;
    // Restaurants : l'autre restaurant coché reçoit sa propre copie, la fiche reste à son restaurant (26/11/2026)
    {
      const avant = items.find((x) => x.id === editingId)?.establishments ?? [];
      const choix = await appliquerEtablissements(editingId, edit.establishments.length ? edit.establishments : avant, avant);
      if (choix.erreur) alert(choix.erreur);
      if (choix.garder.length) (up as Record<string, unknown>).establishments = choix.garder;
    }
    const u1 = await supabase.from("ingredients").update(up).eq("id", editingId);
    // Zone de stockage : propre à l'établissement courant (fiche partagée : l'autre restaurant garde la sienne)
    if (!u1.error) {
      const zoneEtab = etab?.id ?? items.find((x) => x.id === editingId)?.etablissement_id ?? null;
      const avantZone = items.find((x) => x.id === editingId)?.storage_zone ?? null;
      if (zoneEtab && (edit.storageZone || null) !== avantZone) {
        const z = await supabase.rpc("set_zone_stockage", { p_ingredient: editingId, p_etab: zoneEtab, p_rang: 1, p_zone: edit.storageZone || null });
        if (z.error) alert(`Zone de stockage : ${z.error.message}`);
      }
    }
    if (u1.error) {
      if (u1.error.message.includes("ingredients_etab_name")) {
        alert(`Un ingredient "${name}" existe deja. Choisissez un autre nom.`);
      } else if (u1.error.message.includes("supplier_sku") || u1.error.message.includes("supplier_id_supplier_sku")) {
        alert(`Un ingredient avec le meme code article (SKU) existe deja pour ce fournisseur. Verifiez les doublons.`);
      } else {
        alert(u1.error.message);
      }
      return;
    }
    // Fiche inactive : ses offres actives sont fermées, et aucune offre n'est réécrite
    // (sinon l'enregistrement recréait une offre active sur une fiche désactivée)
    if (!edit.is_active) {
      const erreur = await fermerOffresActives(supabase, editingId);
      if (erreur) { alert(erreur); return; }
    }
    if (edit.is_active && edit.useOffer && supplier_id && userId) {
      const editedIng = items.find((i) => i.id === editingId);
      const offerPayload = buildOfferFromEdit(editingId, userId, editedIng?.etablissement_id);
      if (offerPayload) {
        // Désactive TOUTES les offres actives de cet ingrédient (tous fournisseurs)
        const erreur = await writeActiveOffer(offerPayload);
        if (erreur) { alert(erreur); return; }

        // Mettre à jour les ingrédients dérivés si le prix unitaire a changé
        if (edit.pricePerBaseUnit) {
          const newPrice = parseNum(edit.pricePerBaseUnit);
          if (newPrice) {
            await updateDerivedIngredients(supabase, editingId, newPrice);
          }
        }
      }
    }
    // Auto-validate: if we just saved an offer OR the ingredient already has a price
    const ing = items.find((i) => i.id === editingId);
    if (ing && ing.status !== "validated" && userId) {
      const justSavedOffer = edit.is_active && edit.useOffer && supplier_id;
      const off = offersByIngredientId.get(editingId);
      const hasP = justSavedOffer || offerHasPrice(off, { piece_volume_ml: ing.piece_volume_ml }) || legacyHasPrice(ing);
      if (hasP) {
        await supabase.from("ingredients").update({
          status: "validated" as IngredientStatus,
          validated_at: new Date().toISOString(),
          validated_by: userId,
          status_note: null,
        }).eq("id", editingId);
      }
    }
    const savedId = editingId;
    const scrollY = window.scrollY;
    setEditingId(null); setEdit(null);
    // Volet ouvert par-dessus une fiche technique (10/12/2026) : on rend la main à la page qui l'a ouvert
    if (volet) { volet.onEnregistre(savedId); return; }
    if (backUrl) { router.push(backUrl); return; }
    await mutateOne(savedId);
    requestAnimationFrame(() => window.scrollTo(0, scrollY));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editingId, edit, userId, items, offersByIngredientId, backUrl, router, mutate, mutateOne, volet]);

  /** Un seul enregistrement à la fois : deux appels concurrents créaient
   *  deux offres actives pour le même couple ingrédient/fournisseur. */
  const saveEdit = useCallback(async () => {
    if (savingRef.current) return;
    savingRef.current = true;
    try {
      await runSaveEdit();
    } finally { savingRef.current = false; }
  }, [runSaveEdit]);

  /** Fermer la fiche sans enregistrer (volet bureau : croix, Échap, clic à côté) */
  const cancelEdit = useCallback(() => { setEditingId(null); setEdit(null); volet?.onFermer(); }, [volet]);

  const del = useCallback(async (id: string, name: string) => {
    if (!confirm(`Supprimer "${name}" ?`)) return;
    // Check all recipe tables in parallel
    const recipeTables = [
      { table: "kitchen_recipe_lines", label: "recette (pizza/cuisine/cocktail)" },
      { table: "prep_recipe_lines", label: "préparation" },
      { table: "recipe_ingredients", label: "empâtement" },
    ] as const;
    // Fiche partagée : retirée de ce restaurant seulement (25/11/2026)
    const tri = await retirerPartagesDuCote([id], etab);
    if (tri.erreur) { alert(tri.erreur); return; }
    if (tri.partages > 0) { removeItem(id); return; }
    const checks = await Promise.all(
      recipeTables.map(async ({ table, label }) => {
        const { count } = await supabase.from(table).select("id", { count: "exact", head: true }).eq("ingredient_id", id);
        return { count: count ?? 0, label };
      }),
    );
    const used = checks.find(c => c.count > 0);
    if (used) {
      alert(`Impossible de supprimer "${name}" : utilisé dans ${used.count} ${used.label}(s).`);
      return;
    }
    // Cascade delete related rows in parallel
    await Promise.all([
      supabase.from("commande_lignes").delete().eq("ingredient_id", id),
      supabase.from("supplier_invoice_lines").delete().eq("ingredient_id", id),
      supabase.from("supplier_offers").delete().eq("ingredient_id", id),
    ]);
    const d2 = await supabase.from("ingredients").delete().eq("id", id);
    if (d2.error) { alert(d2.error.message); return; }
    removeItem(id);
  }, [removeItem, etab]);

  const toggleEstablishment = useCallback(async (id: string, estab: "bellomio" | "piccola", current: string[]) => {
    const has = current.includes(estab);
    // Ajouter l'autre restaurant = lui créer sa propre copie (26/11/2026), la fiche ne se partage plus
    if (!has) {
      const r = await appliquerEtablissements(id, [...current, estab], current);
      if (r.erreur) { alert(r.erreur); return; }
      alert(`Fiche copiée pour ${estab === "piccola" ? "Piccola Mia" : "Bello Mio"} : chaque restaurant a maintenant la sienne.`);
      await mutateOne(id);
      return;
    }
    const next = has ? current.filter(e => e !== estab) : [...current, estab];
    // Prevent removing all establishments
    if (next.length === 0) return;
    const { error: err } = await supabase.from("ingredients").update({ establishments: next }).eq("id", id);
    if (err) { alert(err.message); return; }
    await mutateOne(id);
  }, [mutateOne]);

  const onEditChange = useCallback((next: EditState) => {
    setEdit(next);
  }, []);

  const onEditImportName = useCallback(async (id: string, current: string) => {
    const next = window.prompt("Nouveau nom d'import :", current);
    if (!next || !next.trim() || next.trim() === current) return;
    const { error } = await supabase.from("ingredients").update({ import_name: next.trim() }).eq("id", id);
    if (error) { window.alert(error.message); return; }
    setEdit(prev => prev ? { ...prev, importName: next.trim() } : prev);
  }, []);

  // ─── Duplicate match for editing ingredient ────────────────────────────
  const editingDuplicateMatch = useMemo(() => {
    if (!editingId) return null;
    const current = items.find(i => i.id === editingId);
    if (!current || current.status === "validated") return null;
    let best: { id: string; name: string; score: number } | null = null;
    for (const other of items) {
      if (other.id === editingId || ignoreKeys.has(clePaire(editingId, other.id))) continue;
      const score = similarity(current.name, other.name);
      if (score >= 0.75 && (!best || score > best.score)) {
        best = { id: other.id, name: other.name, score };
      }
    }
    return best;
  }, [editingId, items, ignoreKeys]);

  const handleMergeDuplicate = useCallback(async (keepId: string, deleteId: string) => {
    const keepName = items.find(i => i.id === keepId)?.name ?? "";
    const deleteName = items.find(i => i.id === deleteId)?.name ?? "";
    if (!confirm(`Fusionner "${deleteName}" dans "${keepName}" ?\nLe produit "${deleteName}" sera supprimé.`)) return;
    try {
      const { data: { session: sess } } = await supabase.auth.getSession();
      const res = await fetchApi("/api/ingredients/merge", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${sess?.access_token ?? ""}` },
        body: JSON.stringify({ keepId, deleteId }),
      });
      const json = await res.json();
      if (!json.ok) { alert(`Erreur fusion : ${json.error ?? "Inconnue"}`); return; }
      setEditingId(null); setEdit(null);
      mutate();
    } catch (e) {
      alert(`Erreur : ${e instanceof Error ? e.message : String(e)}`);
    }
  }, [items, mutate]);

  // ─── Supplier modal ─────────────────────────────────────────────────────
  const openSupplierModal = useCallback(async (supplierId: string) => {
    setModalSupplierId(supplierId);
    setSupplierSaved(false);
    const { data } = await supabase.from("suppliers").select("contact_name,phone,email,franco_minimum,notes").eq("id", supplierId).single();
    if (data) {
      setSupplierForm({
        contact_name: data.contact_name ?? "", phone: data.phone ?? "",
        email: data.email ?? "", franco_minimum: data.franco_minimum != null ? String(data.franco_minimum) : "",
        notes: data.notes ?? "",
      });
    }
  }, []);

  const saveSupplierModal = useCallback(async () => {
    if (!modalSupplierId) return;
    setSupplierSaving(true);
    const francoVal = supplierForm.franco_minimum.trim();
    const { error } = await supabase.from("suppliers").update({
      email: supplierForm.email.trim() || null,
      phone: supplierForm.phone.trim() || null,
      contact_name: supplierForm.contact_name.trim() || null,
      notes: supplierForm.notes.trim() || null,
      franco_minimum: francoVal ? parseFloat(francoVal) : null,
    }).eq("id", modalSupplierId);
    setSupplierSaving(false);
    if (error) { alert(error.message); return; }
    setSupplierSaved(true);
    setTimeout(() => setSupplierSaved(false), 2000);
  }, [modalSupplierId, supplierForm]);

  // ─── Infinite scroll sentinel ────────────────────────────────────────────
  const sentinelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = sentinelRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(
      (entries) => { if (entries[0].isIntersecting) loadMore(); },
      { threshold: 0.1 }
    );
    observer.observe(el);
    return () => observer.disconnect();
  }, [loadMore]);

  // ?edit=<id> scroll to item
  const editFetchedRef = useRef<string | null>(null);
  useEffect(() => {
    if (!editParam || items.length === 0) return;
    const target = items.find((x) => x.id === editParam);
    if (!target) {
      // Le produit n'est pas dans la première page de la liste : on le charge seul
      if (editFetchedRef.current !== editParam) { editFetchedRef.current = editParam; void mutateOne(editParam); }
      return;
    }
    if (target) {
      startEdit(target);
      setTab("all");
      requestAnimationFrame(() => {
        document.getElementById(`ing-${editParam}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
      });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editParam, items]);

  // ─────────────────────────────────────────────────────────────────────────
  // RENDER
  // ─────────────────────────────────────────────────────────────────────────

  const isVariations = tab === ("variations" as Tab);

  // Compteurs en base (toute la base, pas seulement les pages chargées) : Tous = Validés + À contrôler
  const aCommander = useMemo(() => visibleItems.filter((x) => stockMap.get(x.id)?.alerte).length, [visibleItems, stockMap]);
  const nbPersonnel = useMemo(() => visibleItems.filter((x) => !!x.pour_personnel).length, [visibleItems]);
  const nbNouveaux = useMemo(() => visibleItems.filter((x) => estNouveau(x.created_at)).length, [visibleItems]);
  const compteurs = {
    tous: totalCount ?? counts.all,
    aControler: totalCount != null && validatedCount != null ? totalCount - validatedCount : counts.to_check,
    sansPrix: sansPrixCount ?? counts.sansPrix,
  };

  // Register contextual actions in the bottom bar
  const accentColor = etab?.couleur ?? "#D4775A";

  // Pas de FAB contextuel sur cette page : la rangée mobile a déjà
  // recherche + filtres + ajout, le CTA flottant faisait doublon.

  /** Props d'une ligne produit : la liste téléphone et le volet bureau affichent la même fiche */
  const propsLigne = (x: Ingredient): IngredientRowProps => {
    const offer = offersByIngredientId.get(x.id);
    const supplierIdForDisplay = offer?.supplier_id ?? x.supplier_id ?? null;
    const supplierName = supplierIdForDisplay ? suppliersMap.get(supplierIdForDisplay)?.name ?? null : null;
    const enEdition = editingId === x.id;
    return {
      item: x,
      offer,
      altOffers: allOffersByIngredientId.get(x.id) ?? [],
      suppliersMap,
      supplierName,
      supplierIdForDisplay,
      selected: selectedIds.has(x.id),
      onToggleSelect: userCanWrite ? toggleSelect : undefined,
      alert: alertMap.get(x.id),
      isEditing: enEdition,
      compactMode: false,
      edit: enEdition ? edit : null,
      suppliers,
      storageZones,
      previewEditPack: enEdition ? previewEditPack : "",
      onStartEdit: userCanWrite ? startEdit : () => {},
      onSaveEdit: userCanWrite ? saveEdit : () => {},
      onDelete: userCanWrite ? del : () => {},
      onSetStatus: userCanWrite ? setIngredientStatus : () => {},
      onEditChange,
      onEditImportName,
      onCreateDerived: userCanWrite ? openDeriveModal : undefined,
      onOpenSupplier: openSupplierModal,
      onToggleEstablishment: userCanWrite ? toggleEstablishment : undefined,
      duplicateMatch: enEdition ? editingDuplicateMatch : null,
      onMergeDuplicate: userCanWrite ? handleMergeDuplicate : undefined,
      onIgnoreDuplicate: (id1, id2) => { void ecarterDoublons([clePaire(id1, id2)]); },
      subCategorySuggestions: sousCategoriesParCategorie[(enEdition && edit ? edit.category : x.category)] ?? [],
    };
  };
  /** Fiche ouverte dans le volet (à droite sur bureau, feuille du bas sur téléphone) */
  const ficheEnCours = editingId ? items.find((x) => x.id === editingId) ?? null : null;
  const voletFiche = ficheEnCours && (
              <VoletDroit
                titre={ficheEnCours.name}
                sousTitre={`Paramétrage de la fiche · ${CAT_LABELS[ficheEnCours.category] ?? ficheEnCours.category}`}
                onFermer={cancelEdit}
                pied={bureau ? <>
                  <button type="button" onClick={() => { void del(ficheEnCours.id, ficheEnCours.name); }}
                    style={{ border: "none", background: "transparent", color: "#b4443a", fontSize: 13, fontWeight: 600, cursor: "pointer", fontFamily: "inherit", padding: "8px 0" }}>
                    Supprimer
                  </button>
                  <button type="button" onClick={cancelEdit}
                    style={{ marginLeft: "auto", border: "1px solid #ddd6c8", background: "#fff", borderRadius: 10, padding: "8px 14px", fontSize: 13, fontWeight: 600, cursor: "pointer", fontFamily: "inherit", color: "#1a1a1a" }}>
                    Fermer sans enregistrer
                  </button>
                  <button type="button" onClick={() => { void saveEdit(); }}
                    style={{ border: "1px solid #1a1a1a", background: "#1a1a1a", color: "#f2ede4", borderRadius: 10, padding: "8px 16px", fontSize: 13, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>
                    Enregistrer
                  </button>
                </> : (
                  // Téléphone (comme ComandR) : Supprimer au centre, puis Fermer / Enregistrer côte à côte
                  <div style={{ width: "100%", display: "grid", gap: 10 }}>
                    <button type="button" onClick={() => { void del(ficheEnCours.id, ficheEnCours.name); }}
                      style={{ border: "none", background: "transparent", color: "#b4443a", fontSize: 13, fontWeight: 600, cursor: "pointer", fontFamily: "inherit", padding: "4px 0", justifySelf: "center" }}>
                      Supprimer
                    </button>
                    <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                      <button type="button" onClick={cancelEdit}
                        style={{ height: 46, border: "1px solid #ddd6c8", background: "#fff", borderRadius: 12, fontSize: 14, fontWeight: 600, cursor: "pointer", fontFamily: "inherit", color: "#1a1a1a" }}>
                        Fermer
                      </button>
                      <button type="button" onClick={() => { void saveEdit(); }}
                        style={{ height: 46, border: "none", background: "#1a1a1a", color: "#f2ede4", borderRadius: 12, fontSize: 14, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>
                        Enregistrer
                      </button>
                    </div>
                  </div>
                )}
              >
                <IngredientRow {...propsLigne(ficheEnCours)} compactMode={false} presentation="volet" />
                <BlocStock ingredientId={ficheEnCours.id} stock={stockMap.get(ficheEnCours.id) ?? null} inventaireDate={stock?.inventoryDate ?? null} />
              </VoletDroit>
  );
  // Volet seul : la fiche du produit demandé, sans la page autour
  if (volet) {
    return voletFiche || (
      <VoletDroit titre="Fiche produit" onFermer={volet.onFermer}>
        <div style={{ padding: 30, textAlign: "center", color: dataError ? "#b4443a" : "#6f6a61", fontSize: 13 }}>{dataError ? ((dataError as Error).message ?? String(dataError)) : "Chargement de la fiche produit…"}</div>
      </VoletDroit>
    );
  }

  return (
    <div style={{ background: "#f2ede4", minHeight: "100vh" }}>

      {/* ══════════════════════════════════════════════
          TOOLBAR (no header bandeau — global header handles nav)
      ══════════════════════════════════════════════ */}
      {backUrl && (
        <div style={{ display: "flex", alignItems: "center", gap: 10, padding: bureau ? "10px 28px 0" : "10px 14px 0", flexWrap: "wrap" }}>
          <button type="button" onClick={() => router.push(backUrl)}
            style={{ border: "1.5px solid #8a4b2f", background: "#fff", color: "#8a4b2f", borderRadius: 999, padding: "6px 14px", fontSize: 13, fontWeight: 800, cursor: "pointer", fontFamily: "inherit" }}>
            {backUrl.startsWith("/commandes") ? "← Retour à la commande" : "← Retour à la fiche"}
          </button>
          <span style={{ fontSize: 12.5, color: "#7a6a52" }}>{backUrl.startsWith("/commandes")
            ? "La commande en cours est conservée : corrige le produit, enregistre, et tu y reviens."
            : "La fiche en cours est conservée : modifie le produit, enregistre, et tu y reviens."}</span>
        </div>
      )}
      {/* ══════════════════════════════════════════════
          MAIN
      ══════════════════════════════════════════════ */}
      <main style={{ padding: bureau ? "18px 28px 60px" : "12px 14px 90px", boxSizing: "border-box" }}>

        {/* Variations panel */}
        {isVariations && userId && voirMontants && (
          <div style={{ marginTop: 20 }}><PriceAlertsPanel userId={userId} /></div>
        )}

        {!isVariations && (
          <>
            {/* ── Create form (drawer) ── */}
            <>{showRecover && (
              <RecoverProductsModal etabId={etab?.id} onClose={() => setShowRecover(false)} onDone={() => { void mutate(); }} />
            )}</>
            {showImportExport && (
              <ImportExportModal etabSlug={etab?.slug ?? "bello_mio"} onClose={() => { setShowImportExport(false); void mutate(); }} onDone={() => { void mutate(); }} />
            )}
            {bureau && showCreateForm && (
              <VoletDroit titre="Nouveau produit" sousTitre={voirMontants ? "Nom, catégorie, fournisseur et prix : le reste se complète dans la fiche." : "Nom, catégorie et fournisseur : le reste se complète dans la fiche."} onFermer={() => setShowCreateForm(false)} largeur={560}>
                <form onSubmit={(e) => { void addIngredient(e).then((ok) => { if (ok) setShowCreateForm(false); }); }} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  <div><div className={lCls}>Ingrédient</div><input className={iCls} placeholder="Ex: Huile d'olive" value={newName} onChange={(e) => handleNewNameChange(e.target.value)} autoFocus /></div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                    <div><div className={lCls}>Catégorie</div>
                      <select className={sCls} value={newCategory} onChange={(e) => setNewCategory(e.target.value as Category)}>
                        {CATEGORIES_ALPHA.map((c) => <option key={c} value={c}>{CAT_LABELS[c]}</option>)}
                      </select>
                    </div>
                    <div><div className={lCls}>Fournisseur</div>
                      <select className={sCls} value={newSupplierId} onChange={(e) => setNewSupplierId(e.target.value)}>
                        <option value="">—</option>
                        {suppliers.filter((s) => s.is_active).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                      </select>
                    </div>
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                    <div><div className={lCls}>Unité</div>
                      <select className={sCls} value={newUnit} onChange={(e) => setNewUnit(e.target.value as "kg" | "l" | "pc")}>
                        <option value="kg">Kilo (kg)</option><option value="l">Litre (L)</option><option value="pc">Pièce (pc)</option>
                      </select>
                    </div>
                    {voirMontants && <div><div className={lCls}>Prix ({newUnit === "kg" ? "€/kg" : newUnit === "l" ? "€/L" : "€/pc"})</div>
                      <input className={iCls} placeholder={newUnit === "pc" ? "Ex: 1.79" : newUnit === "l" ? "Ex: 2.07" : "Ex: 12.50"} inputMode="decimal" value={newUnitPrice} onChange={(e) => setNewUnitPrice(e.target.value)} />
                    </div>}
                  </div>
                  <button type="submit" style={{ width: "100%", height: 44, borderRadius: 10, border: "none", background: "#1a1a1a", color: "#fff", fontSize: 14, fontWeight: 700, cursor: "pointer", fontFamily: "inherit" }}>
                    Ajouter le produit
                  </button>
                </form>
              </VoletDroit>
            )}
            <BottomSheet open={!bureau && showCreateForm} onClose={() => setShowCreateForm(false)} title="Créer un ingrédient">
              <div style={{ padding: "0 4px 16px" }}>
                <form onSubmit={addIngredient} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  <div><div className={lCls}>Ingrédient</div><input className={iCls} placeholder="Ex: Huile d'olive" value={newName} onChange={(e) => handleNewNameChange(e.target.value)} /></div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                    <div><div className={lCls}>Catégorie</div>
                      <select className={sCls} value={newCategory} onChange={(e) => setNewCategory(e.target.value as Category)}>
                        {CATEGORIES_ALPHA.map((c) => <option key={c} value={c}>{CAT_LABELS[c]}</option>)}
                      </select>
                    </div>
                    <div><div className={lCls}>Fournisseur</div>
                      <select className={sCls} value={newSupplierId} onChange={(e) => setNewSupplierId(e.target.value)}>
                        <option value="">—</option>
                        {suppliers.filter((s) => s.is_active).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                      </select>
                    </div>
                  </div>
                  <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
                    <div><div className={lCls}>Unité</div>
                      <select className={sCls} value={newUnit} onChange={(e) => setNewUnit(e.target.value as "kg" | "l" | "pc")}>
                        <option value="kg">Kilo (kg)</option><option value="l">Litre (L)</option><option value="pc">Pièce (pc)</option>
                      </select>
                    </div>
                    {voirMontants && <div><div className={lCls}>Prix ({newUnit === "kg" ? "€/kg" : newUnit === "l" ? "€/L" : "€/pc"})</div>
                      <input className={iCls} placeholder={newUnit === "pc" ? "Ex: 1.79" : newUnit === "l" ? "Ex: 2.07" : "Ex: 12.50"} inputMode="decimal" value={newUnitPrice} onChange={(e) => setNewUnitPrice(e.target.value)} />
                    </div>}
                  </div>
                  <button type="submit" style={{
                    width: "100%", height: 48, borderRadius: 14, border: "none",
                    background: "#D4775A", color: "#fff",
                    fontSize: 16, fontWeight: 700, cursor: "pointer",
                    fontFamily: "inherit",
                  }}>
                    Ajouter
                  </button>
                </form>
              </div>
            </BottomSheet>

            <BaseProduits
                bureau={bureau}
                accent={accentColor}
                peutEcrire={userCanWrite}
                produits={filtered}
                loading={loading}
                erreur={dataError ? ((dataError as Error).message ?? String(dataError)) : null}
                hasMore={hasMore}
                loadingMore={loadingMore}
                loadMore={loadMore}
                offersByIngredientId={offersByIngredientId}
                suppliersMap={suppliersMap}
                suppliers={suppliers}
                zones={storageZones}
                alertMap={alertMap}
                tab={tab}
                setTab={setTab}
                total={compteurs.tous}
                aControler={compteurs.aControler}
                sansPrix={compteurs.sansPrix}
                nbDoublons={duplicatePairs.length}
                onDoublons={() => router.push("/ingredients/doublons")}
                stockMap={stockMap}
                inventaireDate={stock?.inventoryDate ?? null}
                aCommander={aCommander}
                nbPersonnel={nbPersonnel}
                nbNouveaux={nbNouveaux}
                onToggleActif={toggleActif}
                q={q}
                setQ={setQ}
                categorie={filterCategory}
                setCategorie={setFilterCategory}
                categories={CATEGORIES_ALPHA}
                fournisseur={filterSupplier}
                setFournisseur={setFilterSupplier}
                zone={filterZone}
                setZone={setFilterZone}
                usage={filterUsage}
                setUsage={setFilterUsage}
                avecEpicerie={visibleItems.some((x) => x.usage === "epicerie" || x.usage === "les_deux")}
                showInactive={showInactive}
                setShowInactive={setShowInactive}
                selectedIds={selectedIds}
                onToggleSelect={toggleSelect}
                onToutSelectionner={selectAllFiltered}
                onToutDecocher={clearSelection}
                nbPrets={pretsAValider.length}
                onSelectionnerPrets={() => setSelectedIds(new Set(pretsAValider.map((x) => x.id)))}
                editingId={editingId}
                onOuvrir={startEdit}
                onOpenSupplier={openSupplierModal}
                onAjouter={() => setShowCreateForm(true)}
                onImportExport={() => setShowImportExport(true)}
                onRecuperer={() => setShowRecover(true)}
            />
            {voletFiche}

            {/* Infinite scroll sentinel */}
            {hasMore && <div ref={sentinelRef} style={{ height: 1 }} />}

            <div style={{ marginTop: 10, fontSize: 11, color: "#bbb" }}>
              User: {userId ?? "non connecté"}
            </div>
          </>
        )}
      </main>

      {/* ══════════════════════════════════════════════
          BOTTOM SHEET — Filtres mobile
      ══════════════════════════════════════════════ */}
      {/* ══════════════════════════════════════════════
          DUPLICATE PANEL
      ══════════════════════════════════════════════ */}
      {showDuplicates && (
        <DuplicatePanel
          pairs={duplicatePairs}
          offersByIngredientId={offersByIngredientId}
          suppliers={suppliers}
          onClose={() => setShowDuplicates(false)}
          onMerged={() => { setShowDuplicates(false); mutate(); }}
          onIgnore={(key) => { void ecarterDoublons([key]); }}
        />
      )}

      {/* ══════════════════════════════════════════════
          RENDEMENT CALCULATOR MODAL
      ══════════════════════════════════════════════ */}
      {showRendementCalc && (() => {
        const selectedIng = items.find(x => x.id === rcIngredientId);
        const parentOffer = selectedIng ? offersByIngredientId.get(selectedIng.id) : undefined;
        const parentPrice = parentOffer?.unit_price
          ?? (selectedIng?.purchase_price && selectedIng?.purchase_unit
            ? selectedIng.purchase_price / selectedIng.purchase_unit : null)
          ?? selectedIng?.cost_per_unit
          ?? null;
        const rendement = (Number(rcPoidsBrut) > 0 && Number(rcPoidsNet) > 0)
          ? computeRendement(Number(rcPoidsBrut), Number(rcPoidsNet)) : null;
        const derivedPrice = (parentPrice && rendement) ? computeDerivedPrice(parentPrice, rendement) : null;

        return (
          <>
            <div style={{ position: "fixed", inset: 0, zIndex: 70, background: "rgba(0,0,0,0.45)" }} onClick={() => setShowRendementCalc(false)} />
            <div style={{
              position: "fixed", top: "50%", left: "50%", transform: "translate(-50%,-50%)",
              zIndex: 71, background: "#faf7f2", borderRadius: 16, padding: 24, width: "min(420px, 92vw)",
              boxShadow: "0 12px 40px rgba(0,0,0,0.25)",
            }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16 }}>
                <span style={{ fontSize: 18, fontWeight: 800, color: "#1a1a1a" }}>Créer un dérivé</span>
                <button onClick={() => setShowRendementCalc(false)} style={{ height: 30, padding: "0 10px", borderRadius: 8, border: "1px solid #e5ddd0", background: "white", cursor: "pointer", fontSize: 13 }}>✕</button>
              </div>

              {/* Ingredient parent */}
              <div style={{ marginBottom: 14, padding: "10px 12px", background: "white", borderRadius: 10, border: "1px solid #e5ddd0" }}>
                <div style={{ fontSize: 11, color: "#999", marginBottom: 2 }}>Ingrédient parent</div>
                <div style={{ fontSize: 15, fontWeight: 700, color: "#1a1a1a" }}>{selectedIng?.name ?? "—"}</div>
              </div>

              {/* Weights */}
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 14 }}>
                <div>
                  <div style={{ fontSize: 12, color: "#999", marginBottom: 4 }}>Poids brut (g)</div>
                  <input type="number" value={rcPoidsBrut} onChange={e => setRcPoidsBrut(e.target.value === "" ? "" : Number(e.target.value))}
                    style={{ width: "100%", height: 40, borderRadius: 8, border: "1px solid #e5ddd0", padding: "0 10px", fontSize: 14, background: "white", boxSizing: "border-box" }} />
                </div>
                <div>
                  <div style={{ fontSize: 12, color: "#999", marginBottom: 4 }}>Poids net (g)</div>
                  <input type="number" value={rcPoidsNet} onChange={e => setRcPoidsNet(e.target.value === "" ? "" : Number(e.target.value))}
                    style={{ width: "100%", height: 40, borderRadius: 8, border: "1px solid #e5ddd0", padding: "0 10px", fontSize: 14, background: "white", boxSizing: "border-box" }} />
                </div>
              </div>

              {/* Result */}
              <div style={{ background: "white", borderRadius: 10, padding: 14, border: "1px solid #e5ddd0", marginBottom: 16 }}>
                <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 6 }}>
                  <span style={{ fontSize: 13, color: "#666" }}>Rendement</span>
                  <span style={{ fontSize: 15, fontWeight: 700, color: rendement ? "#7C3AED" : "#ccc" }}>
                    {rendement ? `${(rendement * 100).toFixed(1)} %` : "—"}
                  </span>
                </div>
                {voirMontants && parentPrice != null && (
                  <>
                    <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 4 }}>
                      <span style={{ fontSize: 12, color: "#999" }}>Prix parent</span>
                      <span style={{ fontSize: 13 }}>{parentPrice.toFixed(2)} EUR/unité</span>
                    </div>
                    <div style={{ display: "flex", justifyContent: "space-between" }}>
                      <span style={{ fontSize: 12, color: "#999" }}>Prix dérivé</span>
                      <span style={{ fontSize: 15, fontWeight: 700, color: derivedPrice ? "#16A34A" : "#ccc" }}>
                        {derivedPrice ? `${derivedPrice.toFixed(2)} EUR/unité` : "—"}
                      </span>
                    </div>
                  </>
                )}
                {voirMontants && parentPrice == null && (
                  <div style={{ fontSize: 12, color: "#D97706", marginTop: 4 }}>Aucun prix trouvé pour cet ingrédient.</div>
                )}
              </div>

              {/* Derive name + actions */}
              {userCanWrite && (
                <div style={{ marginBottom: 14 }}>
                  <div style={{ fontSize: 12, color: "#999", marginBottom: 4 }}>Nom du dérivé (pour créer)</div>
                  <input type="text" value={rcDeriveName} onChange={e => setRcDeriveName(e.target.value)}
                    placeholder={selectedIng ? `${selectedIng.name} (paré)` : ""}
                    style={{ width: "100%", height: 40, borderRadius: 8, border: "1px solid #e5ddd0", padding: "0 10px", fontSize: 14, background: "white", boxSizing: "border-box" }} />
                </div>
              )}

              <div style={{ display: "flex", gap: 8 }}>
                <button onClick={() => setShowRendementCalc(false)} style={{
                  flex: 1, height: 42, borderRadius: 10, border: "1px solid #e5ddd0",
                  background: "white", fontSize: 14, fontWeight: 600, cursor: "pointer",
                }}>Fermer</button>
                {userCanWrite && rendement && (
                  <button
                    disabled={rcSaving || !rendement}
                    onClick={async () => {
                      if (!selectedIng || !rendement) return;
                      setRcSaving(true);
                      try {
                        const name = rcDeriveName.trim() || `${selectedIng.name} (paré)`;
                        const { error } = await supabase.from("ingredients").insert({
                          name,
                          category: selectedIng.category,
                          is_active: true,
                          default_unit: selectedIng.default_unit,
                          parent_ingredient_id: selectedIng.id,
                          rendement,
                          is_derived: true,
                          purchase_price: derivedPrice,
                          purchase_unit: 1,
                          purchase_unit_label: "kg",
                          allergens: selectedIng.allergens ?? null,
                          supplier_id: selectedIng.supplier_id ?? null,
                          ...(etab ? { etablissement_id: etab.id } : {}),
                        });
                        if (error) { alert(error.message); return; }
                        setShowRendementCalc(false);
                        mutate();
                      } finally { setRcSaving(false); }
                    }}
                    style={{
                      flex: 1, height: 42, borderRadius: 10, border: "none",
                      background: "#7C3AED", color: "white", fontSize: 14, fontWeight: 700, cursor: "pointer",
                      opacity: rcSaving ? 0.6 : 1,
                    }}
                  >
                    {rcSaving ? "Création..." : "Créer dérivé"}
                  </button>
                )}
              </div>
            </div>
          </>
        );
      })()}


      {/* ═══ MODALE FICHE FOURNISSEUR ═══ */}
      {modalSupplierId && (() => {
        const sup = suppliersMap.get(modalSupplierId);
        const supName = sup?.name ?? "Fournisseur";
        const supColor = cachedSupplierColor(supName);
        const lblSt: CSSProperties = { fontFamily: "DM Sans, sans-serif", fontSize: 12, color: "#999", marginBottom: 4 };
        const inpSt: CSSProperties = { fontFamily: "DM Sans, sans-serif", fontSize: 14, padding: "10px 12px", border: "1.5px solid #e5ddd0", borderRadius: 10, width: "100%", background: "#fff", color: "#1a1a1a", outline: "none" };
        return (
          <div onClick={() => setModalSupplierId(null)} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.35)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000, padding: 16 }}>
            <div onClick={(e) => e.stopPropagation()} style={{ background: "#fff", borderRadius: 16, width: "100%", maxWidth: 520, boxShadow: "0 12px 40px rgba(0,0,0,0.18)", borderLeft: `5px solid ${supColor}`, maxHeight: "90vh", overflowY: "auto" }}>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "18px 20px 12px" }}>
                <span style={{ fontFamily: "var(--font-oswald), Oswald, sans-serif", fontWeight: 700, fontSize: 20, color: supColor, textTransform: "uppercase" }}>{supName}</span>
                <button onClick={() => setModalSupplierId(null)} style={{ width: 30, height: 30, borderRadius: 8, border: "none", background: "rgba(0,0,0,0.06)", color: "#999", fontSize: 16, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center" }}>✕</button>
              </div>
              <div style={{ padding: "0 20px 20px" }}>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 12 }}>
                  <div><div style={lblSt}>Contact</div><input style={inpSt} value={supplierForm.contact_name} onChange={(e) => setSupplierForm(f => ({ ...f, contact_name: e.target.value }))} placeholder="Prenom Nom" /></div>
                  <div><div style={lblSt}>Telephone</div><input style={inpSt} value={supplierForm.phone} onChange={(e) => setSupplierForm(f => ({ ...f, phone: e.target.value }))} placeholder="06 xx xx xx xx" type="tel" /></div>
                </div>
                <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12, marginBottom: 12 }}>
                  <div><div style={lblSt}>Email</div><input style={inpSt} value={supplierForm.email} onChange={(e) => setSupplierForm(f => ({ ...f, email: e.target.value }))} placeholder="contact@fournisseur.fr" type="email" /></div>
                  {voirMontants && <div><div style={lblSt}>Franco minimum (EUR HT)</div><input style={inpSt} value={supplierForm.franco_minimum} onChange={(e) => setSupplierForm(f => ({ ...f, franco_minimum: e.target.value }))} placeholder="ex: 800" /></div>}
                </div>
                <div style={{ marginBottom: 16 }}><div style={lblSt}>Notes</div><textarea style={{ ...inpSt, resize: "vertical" }} value={supplierForm.notes} onChange={(e) => setSupplierForm(f => ({ ...f, notes: e.target.value }))} placeholder="Delai de livraison, conditions..." rows={2} /></div>
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <button onClick={saveSupplierModal} disabled={supplierSaving} style={{ fontFamily: "DM Sans, sans-serif", fontSize: 13, fontWeight: 600, background: supColor, color: "#fff", border: "none", borderRadius: 20, padding: "8px 20px", cursor: "pointer", opacity: supplierSaving ? 0.6 : 1 }}>
                    {supplierSaving ? "..." : supplierSaved ? "Enregistre !" : "Enregistrer"}
                  </button>
                  <Link href={`/ingredients?supplier=${modalSupplierId}`} onClick={() => setModalSupplierId(null)} style={{ fontFamily: "DM Sans, sans-serif", fontSize: 12, color: supColor, textDecoration: "none", fontWeight: 600 }}>Voir les articles →</Link>
                </div>
              </div>
            </div>
          </div>
        );
      })()}




      {/* Bulk action bar */}
      {selectedIds.size > 0 && (
        <div style={{
          position: "fixed", bottom: "calc(14px + env(safe-area-inset-bottom, 0px))",
          left: 12, right: 12, zIndex: 150,
          background: "rgba(26,26,26,0.92)", backdropFilter: "blur(20px)",
          WebkitBackdropFilter: "blur(20px)",
          borderRadius: 16, padding: "12px 16px",
          display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap",
          boxShadow: "0 4px 20px rgba(0,0,0,0.2)",
          color: "#fff",
        }}>
          <span style={{ fontSize: 13, fontWeight: 700, flexShrink: 0 }}>
            {selectedIds.size} selectionne{selectedIds.size > 1 ? "s" : ""}
          </span>

          {/* Change category */}
          <select value={bulkCatTarget} onChange={e => setBulkCatTarget(e.target.value)} style={{
            padding: "6px 10px", borderRadius: 8, border: "1px solid rgba(255,255,255,0.2)",
            background: "rgba(255,255,255,0.1)", color: "#fff", fontSize: 12,
          }}>
            <option value="">Categorie...</option>
            {triParLibelle(CATEGORIES, (c) => CAT_LABELS[c]).map(c => <option key={c} value={c}>{CAT_LABELS[c]}</option>)}
          </select>
          {bulkCatTarget && (
            <input
              value={bulkSubCatTarget}
              onChange={e => setBulkSubCatTarget(e.target.value)}
              placeholder="Sous-cat. (optionnel)"
              style={{
                padding: "6px 10px", borderRadius: 8, border: "1px solid rgba(255,255,255,0.2)",
                background: "rgba(255,255,255,0.1)", color: "#fff", fontSize: 12, width: 130,
              }}
            />
          )}
          {bulkCatTarget && (
            <button onClick={bulkChangeCategory} disabled={bulkActing} style={{
              padding: "6px 14px", borderRadius: 8, border: "none",
              background: "#4a6741", color: "#fff", fontSize: 12, fontWeight: 700, cursor: "pointer",
              opacity: bulkActing ? 0.5 : 1,
            }}>
              Deplacer
            </button>
          )}

          <div style={{ flex: 1 }} />

          {/* Réactiver (quand la sélection contient des fiches désactivées) */}
          {selectionInactifs && <button onClick={bulkReactivate} disabled={bulkActing} title="Remet les fiches dans les listes, les commandes et l'inventaire" style={{
            padding: "6px 14px", borderRadius: 8, border: "1px solid rgba(255,255,255,0.25)",
            background: "rgba(255,255,255,0.12)", color: "#fff", fontSize: 12, fontWeight: 700,
            cursor: "pointer", opacity: bulkActing ? 0.5 : 1,
          }}>
            Réactiver
          </button>}

          {/* Valider (24/11/2026) : fiches à contrôler vérifiées d'un coup */}
          {[...selectedIds].some((id) => ((items.find((x) => x.id === id)?.status ?? "to_check") as IngredientStatus) !== "validated") && (
            <button onClick={() => void bulkValider()} disabled={bulkActing} title="Passe les fiches cochées en « validées » (celles qui ont un prix)" style={{
              padding: "6px 14px", borderRadius: 8, border: "1px solid #4a6741",
              background: "#4a6741", color: "#fff", fontSize: 12, fontWeight: 700,
              cursor: "pointer", opacity: bulkActing ? 0.5 : 1,
            }}>
              Valider
            </button>
          )}

          {/* Désactiver (réversible, historique conservé) */}
          <button onClick={bulkDeactivate} disabled={bulkActing} title="Fiche inactive, offres fermées, historique conservé" style={{
            padding: "6px 14px", borderRadius: 8, border: "1px solid rgba(255,255,255,0.25)",
            background: "rgba(255,255,255,0.12)", color: "#fff", fontSize: 12, fontWeight: 700,
            cursor: "pointer", opacity: bulkActing ? 0.5 : 1,
          }}>
            Désactiver
          </button>

          {/* Delete */}
          <button onClick={bulkDelete} disabled={bulkActing} title="Définitif : efface aussi les offres et lignes de facture du produit" style={{
            padding: "6px 14px", borderRadius: 8, border: "1px solid rgba(220,38,38,0.4)",
            background: "rgba(220,38,38,0.15)", color: "#fca5a5", fontSize: 12, fontWeight: 700,
            cursor: "pointer", opacity: bulkActing ? 0.5 : 1,
          }}>
            Supprimer
          </button>

          {/* Clear */}
          <button onClick={clearSelection} style={{
            padding: "6px 10px", borderRadius: 8, border: "1px solid rgba(255,255,255,0.2)",
            background: "transparent", color: "#999", fontSize: 11, cursor: "pointer",
          }}>
            Annuler
          </button>
        </div>
      )}
    </div>
  );
}

/** Nouveaux produits (04/11/2026) : fiches créées depuis 30 jours, pour les retrouver vite en montant une recette */
const JOURS_NOUVEAU = 30;
const estNouveau = (creeLe: string | null | undefined) => !!creeLe && Date.now() - new Date(creeLe).getTime() < JOURS_NOUVEAU * 86400000;
