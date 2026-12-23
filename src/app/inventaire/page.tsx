"use client";

import { employeTabletteActif, nomTablette } from "@/lib/tablette/store";
import { useProfile } from "@/lib/ProfileContext";
import { useVoirMontants } from "@/lib/useVoirMontants";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toutesLesPages } from "@/lib/supabaseChunks";
import { triParLibelle } from "@/lib/tri";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/lib/supabaseClient";
import { RequireRole } from "@/components/RequireRole";
import { useEtablissement } from "@/lib/EtablissementContext";
import { CATEGORIES, CAT_LABELS, CAT_COLORS, type Category, type Ingredient } from "@/types/ingredients";
import { fetchApi, openApiFile } from "@/lib/fetchApi";
import { ModalNonComptes } from "@/components/inventaire/ModalNonComptes";
import { LigneInventaire } from "@/components/inventaire/LigneInventaire";
import { useRouter } from "next/navigation";
import { fermerOffresActives } from "@/lib/offerClosing";
import { ZONES_EMBED, appliquerZonesEtab, type ZoneEtabRow } from "@/lib/zonesEtablissement";
import { couleurTexte, couleurTexteSur as couleurTexteSurBarre, styleBarreCategorie, styleChevronBarre, stylePastilleBarre, styleTitreCategorie } from "@/lib/styleCategories";
import { useBureau } from "@/hooks/useBureau";
import { useReglageDemande } from "@/hooks/useReglageDemande";
import { Tuile } from "@/components/ui/Tuile";
import { EtatVide } from "@/components/ui/EtatVide";
import { ACCENT, ATTENTION, BON, BORD, BTN, CADRE, CHAMP, MAUVAIS, MUTED, TD, TH, filtre as styleFiltre, h1, liseret, pastille } from "@/components/ui/charte";

// ── Types ────────────────────────────────────────────────────

type Inventaire = {
  id: string;
  date: string;
  statut: "en_cours" | "en_pause" | "cloture";
  /** « feuille » : saisie dans l'ordre de la feuille papier (écran /inventaire/[id]) ; « zones » : cet écran */
  saisie?: "zones" | "feuille";
  type?: "fin_exercice" | "mensuel";
  total_valeur: number | null;
  created_at: string;
  notes: string | null;
};

type StorageZone = {
  id: string;
  name: string;
  display_order: number;
  couleur?: string | null;
  /** Critères : la zone AFFICHE tous les produits de ces catégories/fournisseurs */
  category_slugs?: string[] | null;
  supplier_ids?: string[] | null;
};

const SANS_ZONE = "__sans_zone__";

/** Clé de zone en base ('' = sans zone) */
const zoneDbKey = (z: string) => (z === SANS_ZONE ? "" : z);
/** Clé de saisie : une quantité par produit ET par zone */
const qk = (id: string, z: string) => `${id}|${zoneDbKey(z)}`;

/**
 * Une zone est une VUE : elle contient les produits affectés manuellement
 * (storage_zone) PLUS tous ceux qui matchent ses critères (catégories /
 * fournisseurs). Un même produit peut donc apparaître dans plusieurs zones
 * (ex : le vin en CAVE A VIN et au BAR) sans être déplacé.
 */
/** Emplacements supplémentaires mémorisés (table ingredient_zones) : id produit → zones */
type ExtraZones = Record<string, string[]>;

function zoneHasIngredient(zone: StorageZone, ing: Ingredient, extra?: ExtraZones): boolean {
  if (ing.storage_zone === zone.name) return true;
  if (extra?.[ing.id]?.includes(zone.name)) return true;
  if ((zone.category_slugs ?? []).includes(ing.category)) return true;
  const sups = zone.supplier_ids ?? [];
  if (sups.length > 0 && ing.supplier_id != null && sups.includes(ing.supplier_id)) return true;
  return false;
}

/** Zone "principale" (affectation manuelle) — pour le badge d'origine */
function resolveZone(ing: Ingredient, zones: StorageZone[]): string {
  if (ing.storage_zone) {
    if (zones.some(z => z.name === ing.storage_zone)) return ing.storage_zone;
  }
  return SANS_ZONE;
}

/** Sans zone = n'apparaît dans AUCUNE zone (ni affectation ni critères) */
function isUnzoned(ing: Ingredient, zones: StorageZone[], extra?: ExtraZones): boolean {
  return !zones.some(z => zoneHasIngredient(z, ing, extra));
}

function fmtDate(iso: string) {
  return new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" });
}

/** Mini stepper −/+ compact pour les doubles champs cartons + unités */
function fmtMoney(n: number) {
  return n.toLocaleString("fr-FR", { style: "currency", currency: "EUR" });
}

// ── Component ────────────────────────────────────────────────

export default function InventairePage() {
  const { current: etab } = useEtablissement();
  const [authSession, setAuthSession] = useState<Session | null>(null);
  const bureau = useBureau();
  // Montants réservés aux administrateurs et managers (05/11/2026) : valeur du stock, écarts en euros
  const voirMontants = useVoirMontants();

  useEffect(() => {
    (async () => {
      const { data } = await supabase.auth.getSession();
      setAuthSession(data.session ?? null);
    })();
  }, []);

  const userId = authSession?.user?.id ?? null;
  // Qui compte (05/11/2026) : sur la tablette, l'employé identifié par son code ; sinon le compte connecté
  const { displayName } = useProfile();
  const auteurRef = useRef<{ nom: string | null; employe: string | null; user: string | null }>({ nom: null, employe: null, user: null });
  { const e = employeTabletteActif(); auteurRef.current = { nom: e ? nomTablette(e) : displayName ?? null, employe: e?.id ?? null, user: userId }; }
  const [erreurSauvegarde, setErreurSauvegarde] = useState<string | null>(null);

  const [session, setSession] = useState<Inventaire | null>(null);
  const [historique, setHistorique] = useState<Inventaire[]>([]);
  const [feuilles, setFeuilles] = useState<Inventaire[]>([]);
  const [viewingId, setViewingId] = useState<string | null>(null);
  const [prevQuantities, setPrevQuantities] = useState<Record<string, number>>({});
  const [theoreticalStock, setTheoreticalStock] = useState<Record<string, number>>({});

  const [ingredients, setIngredients] = useState<Ingredient[]>([]);
  const [quantities, setQuantities] = useState<Record<string, number | "">>({});
  // Après la clôture : produits actifs sans aucune quantité saisie, proposés à la désactivation
  const [nonComptes, setNonComptes] = useState<{ id: string; nom: string }[] | null>(null);

  // Totaux consolidés par produit (somme de toutes les zones)
  const ingTotals = useMemo(() => {
    const totals: Record<string, number> = {};
    const saisi = new Set<string>();
    for (const [key, v] of Object.entries(quantities)) {
      if (v === "" || v === undefined) continue;
      const id = key.split("|")[0];
      saisi.add(id);
      totals[id] = (totals[id] ?? 0) + Number(v || 0);
    }
    return { totals, saisi };
  }, [quantities]);

  const [zones, setZones] = useState<StorageZone[]>([]);
  // Un produit peut être compté dans plusieurs zones (BAR + ANNEXE + CARAVANE…) :
  // ces emplacements sont mémorisés à la clôture et réaffichés au prochain inventaire.
  const [extraZones, setExtraZones] = useState<ExtraZones>({});
  const [activeZone, setActiveZone] = useState<string>(SANS_ZONE);
  const [showAddZone, setShowAddZone] = useState(false);
  const [newZoneName, setNewZoneName] = useState("");
  const [newZoneSupplierIds, setNewZoneSupplierIds] = useState<string[]>([]);
  const [newZoneCategorySlugs, setNewZoneCategorySlugs] = useState<string[]>([]);
  const [addingZone, setAddingZone] = useState(false);
  const [showManageZones, setShowManageZones] = useState(false);
  const [showAddProducts, setShowAddProducts] = useState(false);
  const [addProdSearch, setAddProdSearch] = useState("");
  const [addProdSel, setAddProdSel] = useState<Set<string>>(new Set());
  const [quickCreateCat, setQuickCreateCat] = useState<string>("epicerie_salee");
  const [addingProducts, setAddingProducts] = useState(false);
  const [editCatsZoneId, setEditCatsZoneId] = useState<string | null>(null);
  const [suppliers, setSuppliers] = useState<{ id: string; name: string }[]>([]);
  const [ingSupplier, setIngSupplier] = useState<Record<string, { name: string; color: string | null }>>({});

  const [packInfo, setPackInfo] = useState<Record<string, { pack_count: number; pack_each_qty: number | null; pack_each_unit: string | null }>>({}); // ingredient_id -> pack info

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [reloadTick, setReloadTick] = useState(0);
  const reload = useCallback(() => setReloadTick((t) => t + 1), []);
  const [syncActive, setSyncActive] = useState(false);
  const [lastSyncEvent, setLastSyncEvent] = useState<string | null>(null);

  // Category collapse state — all collapsed by default
  const [collapsedCats, setCollapsedCats] = useState<Set<string>>(new Set(CATEGORIES));
  const toggleCat = (cat: string) => setCollapsedCats(prev => {
    const next = new Set(prev);
    if (next.has(cat)) next.delete(cat); else next.add(cat);
    return next;
  });

  // Filter: show only items not yet counted
  const [filterNonSaisis, setFilterNonSaisis] = useState(false);
  const [searchInv, setSearchInv] = useState("");

  const debounceRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  // ── Load ingredients + zones ─────────────────────────────

  const etabId = etab?.id ?? null;

  async function fetchZones() {
    // Jamais sans établissement (25/11/2026) : sinon les zones des deux restaurants se mélangent
    if (!etabId) return [] as StorageZone[];
    const { data } = await supabase.from("storage_zones").select("*").eq("etablissement_id", etabId).order("display_order").order("name");
    const zList = (data ?? []) as StorageZone[];
    setZones(zList);
    return zList;
  }

  const loadZones = fetchZones;

  useEffect(() => {
    // Établissement pas encore connu (ouverture de l'appli) : on attend. Avant, une première lecture sans filtre
    // ramenait zones et produits des deux restaurants, et pouvait arriver après la bonne et l'écraser (25/11/2026).
    if (!etabId) return;
    let annule = false;
    (async () => {
      // 03/11/2026 : fabriques de requêtes, lues par pages (1 142 produits et 1 414 offres dépassaient 1 000 lignes)
      const qBase = () => supabase
        .from("ingredients")
        .select("*, " + ZONES_EMBED)
        .eq("is_active", true);
      // Visibilité par établissement (establishments), PAS établissement de
      // création : 379 produits créés côté Piccola mais ouverts à Bello Mio
      // (ex. Molecola Carniato) manquaient à l'inventaire de Bello.
      const etabKey = etab?.slug?.includes("piccola") ? "piccola" : etab?.slug?.includes("bello") ? "bellomio" : null;
      const q = toutesLesPages((de, a) => (etabKey ? qBase().or(`establishments.cs.{"${etabKey}"},establishments.is.null`) : qBase()).order("name").order("id").range(de, a));
      let zq = supabase.from("storage_zones").select("*").order("display_order").order("name");
      if (etabId) zq = zq.eq("etablissement_id", etabId);
      const packQ = toutesLesPages((de, a) => supabase
        .from("supplier_offers")
        .select("ingredient_id, supplier_id, pack_count, pack_each_qty, pack_each_unit")
        .eq("is_active", true).order("id").range(de, a));
      let supQ = supabase.from("suppliers").select("id, name").eq("is_active", true).order("name");
      if (etabId) supQ = supQ.eq("etablissement_id", etabId);
      // Tous les fournisseurs (les 2 etablissements) pour la pastille produit
      const supAllQ = supabase.from("suppliers").select("id, name, color").eq("is_active", true);
      // Emplacements supplémentaires (rang null) et zone secondaire (rang 2) ; la zone principale (rang 1) vient avec la fiche
      const xzQ = toutesLesPages((de, a) => {
        const r = supabase.from("ingredient_zones").select("ingredient_id, zone").or("rang.is.null,rang.eq.2");
        return (etabId ? r.eq("etablissement_id", etabId) : r).order("ingredient_id").order("zone").order("etablissement_id").order("rang").range(de, a);
      });
      const [{ data, error }, { data: zData }, { data: packData }, { data: supData }, { data: supAllData }, { data: xzData }] = await Promise.all([q, zq, packQ, supQ, supAllQ, xzQ]);
      if (annule) return; // réponse d'un autre établissement, arrivée après le changement
      const xz: ExtraZones = {};
      for (const r of (xzData ?? []) as { ingredient_id: string; zone: string }[]) (xz[r.ingredient_id] ??= []).push(r.zone);
      setExtraZones(xz);
      if (error) { console.error("ingredients query:", error); }
      // storage_zone = zone principale DANS CET ÉTABLISSEMENT (fiche partagée : chaque restaurant a la sienne)
      setIngredients(appliquerZonesEtab((data ?? []) as unknown as (Ingredient & { ingredient_zones?: ZoneEtabRow[] | null })[], etabId) as Ingredient[]);
      const zList = (zData ?? []) as StorageZone[];
      setZones(zList);
      if (zList.length > 0) setActiveZone(zList[0].name);
      // Build pack info map + fournisseur par produit (pastille de la charte)
      const supById: Record<string, { name: string; color: string | null }> = {};
      for (const sa of supAllData ?? []) supById[sa.id] = { name: sa.name, color: sa.color ?? null };
      const pMap: Record<string, { pack_count: number; pack_each_qty: number | null; pack_each_unit: string | null }> = {};
      const isMap: Record<string, { name: string; color: string | null }> = {};
      for (const p of packData ?? []) {
        if (p.ingredient_id && p.pack_count) {
          pMap[p.ingredient_id] = { pack_count: p.pack_count, pack_each_qty: p.pack_each_qty, pack_each_unit: p.pack_each_unit };
        }
        if (p.ingredient_id && p.supplier_id && supById[p.supplier_id]) {
          isMap[p.ingredient_id] = supById[p.supplier_id];
        }
      }
      setPackInfo(pMap);
      setIngSupplier(isMap);
      setSuppliers((supData ?? []) as { id: string; name: string }[]);
    })();
    return () => { annule = true; };
  }, [etabId, etab?.slug]);

  // ── Load inventaires ──────────────────────────────────────

  const reloadKey = etab?.id ?? "";

  useEffect(() => {
    if (!reloadKey) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      const { data, error: invErr } = await supabase
        .from("inventaires")
        .select("id, date, statut, total_valeur, created_at, notes, saisie, type")
        .eq("etablissement_id", reloadKey)
        .order("created_at", { ascending: false })
        .limit(20);

      if (invErr) { console.error("inventaires query:", invErr); }
      if (cancelled) return;
      const tous = (data ?? []) as Inventaire[];
      // Inventaires « feuille » : leur propre écran ; ici seulement listés
      setFeuilles(tous.filter((i) => i.saisie === "feuille"));
      const list = tous.filter((i) => i.saisie !== "feuille");
      const active = list.find((i) => i.statut === "en_cours" || i.statut === "en_pause") ?? null;
      setSession(active);
      setHistorique(list.filter((i) => i.statut === "cloture"));

      if (active) {
        const { data: lignes, error: ligErr } = await supabase
          .from("inventaire_lignes")
          .select("ingredient_id, quantite, zone")
          .eq("inventaire_id", active.id);
        if (ligErr) { console.error("inventaire_lignes query:", ligErr); }
        if (!cancelled) {
          const qMap: Record<string, number | ""> = {};
          for (const l of (lignes ?? []) as { ingredient_id: string; quantite: number; zone?: string | null }[]) {
            if (l.ingredient_id && l.quantite > 0) qMap[`${l.ingredient_id}|${l.zone ?? ""}`] = l.quantite;
          }
          setQuantities(qMap);
        }
        // Load previous closed inventory for comparison + theoretical stock
        const prevClosed = list.find(i => i.statut === "cloture");
        if (prevClosed && !cancelled) {
          const { data: prevLignes } = await toutesLesPages((de, a) => supabase
            .from("inventaire_lignes")
            .select("ingredient_id, quantite")
            .eq("inventaire_id", prevClosed.id).order("id").range(de, a));
          const pMap: Record<string, number> = {};
          for (const l of prevLignes ?? []) {
            if (l.ingredient_id && l.quantite > 0) pMap[l.ingredient_id] = (pMap[l.ingredient_id] ?? 0) + l.quantite;
          }
          if (!cancelled) setPrevQuantities(pMap);

          // Theoretical stock = prev qty + receptions - ventes since prev inventory date
          const prevDate = prevClosed.date;
          const { data: movements } = await toutesLesPages((de, a) => supabase
            .from("stock_movements")
            .select("ingredient_id, type, quantity")
            .eq("etablissement_id", reloadKey)
            .gte("created_at", prevDate).order("id").range(de, a));
          if (!cancelled && movements) {
            const theo: Record<string, number> = { ...pMap };
            for (const m of movements as { ingredient_id: string; type: string; quantity: number }[]) {
              if (!theo[m.ingredient_id]) theo[m.ingredient_id] = pMap[m.ingredient_id] ?? 0;
              if (m.type === "reception") theo[m.ingredient_id] += Number(m.quantity);
              else if (m.type === "vente") theo[m.ingredient_id] -= Number(m.quantity);
            }
            setTheoreticalStock(theo);
          }
        }
      } else {
        setQuantities({});
        setPrevQuantities({});
      }
      if (!cancelled) setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [reloadKey, reloadTick]);

  // ── Realtime sync for multi-user ──────────────────────────

  const localWriteRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!session) return;
    const channelName = `inventaire-${session.id}`;
    const channel = supabase
      .channel(channelName)
      .on("postgres_changes", {
        event: "*",
        schema: "public",
        table: "inventaire_lignes",
        filter: `inventaire_id=eq.${session.id}`,
      }, (payload) => {
        const row = (payload.new ?? payload.old) as { ingredient_id: string; quantite: number; zone?: string | null } | undefined;
        if (!row?.ingredient_id) return;
        const key = `${row.ingredient_id}|${row.zone ?? ""}`;
        // Skip if this was our own write (avoid echo)
        if (localWriteRef.current.has(key)) {
          localWriteRef.current.delete(key);
          return;
        }
        if (payload.eventType === "DELETE") {
          setQuantities(prev => { const n = { ...prev }; delete n[key]; return n; });
        } else {
          setQuantities(prev => ({ ...prev, [key]: row.quantite }));
        }
        setLastSyncEvent(new Date().toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit", second: "2-digit" }));
      })
      .subscribe((status) => {
        setSyncActive(status === "SUBSCRIBED");
      });

    return () => { supabase.removeChannel(channel); };
  }, [session?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── Create session ────────────────────────────────────────

  async function createSession() {
    if (!etab?.id || !userId) return;
    setSaving(true);
    const { data, error } = await supabase.from("inventaires").insert({
      etablissement_id: etab.id,
      created_by: userId,
      created_by_nom: auteurRef.current.nom,
      date: new Date().toISOString().slice(0, 10),
    }).select().single();

    if (error) { alert(error.message); setSaving(false); return; }
    setSession(data as Inventaire);
    setQuantities({});
    setSaving(false);
  }

  // ── Save line (debounced upsert) ──────────────────────────

  const upsertLigne = useCallback(async (sessionId: string, ingredientId: string, qty: number, ing: Ingredient, zoneDb: string) => {
    localWriteRef.current.add(`${ingredientId}|${zoneDb}`);
    if (qty <= 0) {
      const { error: errSuppr } = await supabase.from("inventaire_lignes")
        .delete()
        .eq("inventaire_id", sessionId)
        .eq("ingredient_id", ingredientId)
        .eq("zone", zoneDb);
      setErreurSauvegarde(errSuppr ? `${ing.name} : effacement non enregistré (${errSuppr.message})` : null);
      return;
    }
    // Plus d'unicité produit × zone en base (feuilles papier : un produit peut y être deux fois) : mise à jour, sinon création
    const a = auteurRef.current;
    const valeurs = { quantite: qty, unite: ing.default_unit ?? null, cout_unitaire: null, updated_at: new Date().toISOString(), saisi_par: a.user, saisi_par_nom: a.nom, saisi_par_employe: a.employe };
    // Une écriture refusée se voit (05/11/2026) : avant, un comptage sur la tablette se perdait sans message
    const { data: maj, error: errMaj } = await supabase.from("inventaire_lignes").update(valeurs)
      .eq("inventaire_id", sessionId).eq("ingredient_id", ingredientId).eq("zone", zoneDb).select("id");
    let erreur = errMaj?.message ?? null;
    if (!erreur && !maj?.length) {
      const { error: errIns } = await supabase.from("inventaire_lignes").insert({ inventaire_id: sessionId, ingredient_id: ingredientId, zone: zoneDb, ...valeurs });
      erreur = errIns?.message ?? null;
    }
    setErreurSauvegarde(erreur ? `${ing.name} : quantité non enregistrée (${erreur}). Recompte-la ou préviens un responsable.` : null);
  }, []);

  // Références à jour pour des rappels stables (30/10/2026) : les lignes mémorisées ne se redessinent pas à chaque frappe
  const activeZoneRef = useRef(activeZone); activeZoneRef.current = activeZone;
  const sessionRef = useRef(session); sessionRef.current = session;
  const ingredientsRef = useRef(ingredients); ingredientsRef.current = ingredients;
  const handleQtyChange = useCallback((id: string, val: string) => {
    const parsed = val === "" ? "" : parseFloat(val);
    if (val !== "" && isNaN(parsed as number)) return;
    const zone = activeZoneRef.current, sess = sessionRef.current;
    const zoneDb = zoneDbKey(zone);
    const key = qk(id, zone);
    setQuantities((prev) => ({ ...prev, [key]: parsed }));

    if (!sess) return;
    clearTimeout(debounceRef.current[key]);
    debounceRef.current[key] = setTimeout(() => {
      const qty = typeof parsed === "number" ? parsed : 0;
      const ing = ingredientsRef.current.find((i) => i.id === id);
      if (ing) upsertLigne(sess.id, id, qty, ing, zoneDb);
    }, 600);
  }, [upsertLigne]);
  // Retirer un produit (25/11/2026) : seulement du côté de cet établissement. Une fiche partagée avec l'autre
  // restaurant y reste active, avec ses offres ; seule une fiche propre à cet établissement est désactivée.
  const etabCleRef = useRef<string | null>(null);
  etabCleRef.current = etab?.slug?.includes("piccola") ? "piccola" : etab?.slug?.includes("bello") ? "bellomio" : null;
  const etabIdRef = useRef<string | null>(null);
  etabIdRef.current = etab?.id ?? null;
  const retirerProduits = useCallback(async (liste: Ingredient[], confirmation: string) => {
    if (liste.length === 0 || !confirm(confirmation)) return;
    const ids = new Set(liste.map((i) => i.id));
    setQuantities((prev) => { const n = { ...prev }; for (const k of Object.keys(n)) if (ids.has(k.split("|")[0])) delete n[k]; return n; });
    const sess = sessionRef.current;
    const cle = etabCleRef.current;
    const echecs: string[] = [];
    for (const ing of liste) {
      if (sess) await supabase.from("inventaire_lignes").delete().eq("inventaire_id", sess.id).eq("ingredient_id", ing.id);
      const autres = (ing.establishments ?? []).filter((e) => e !== cle);
      if (cle && (ing.establishments ?? []).includes(cle) && autres.length > 0) {
        const { error } = await supabase.from("ingredients").update({ establishments: autres }).eq("id", ing.id);
        if (error) { echecs.push(`${ing.name} : ${error.message}`); continue; }
        if (etabIdRef.current) await supabase.from("ingredient_zones").delete().eq("etablissement_id", etabIdRef.current).eq("ingredient_id", ing.id);
      } else {
        const { error } = await supabase.from("ingredients").update({ is_active: false }).eq("id", ing.id);
        if (error) { echecs.push(`${ing.name} : ${error.message}`); continue; }
        await fermerOffresActives(supabase, ing.id);
      }
    }
    setIngredients((prev) => prev.filter((p) => !ids.has(p.id)));
    if (echecs.length) alert(`Pas retirés :\n${echecs.join("\n")}`);
  }, []);
  const retirerProduit = useCallback((ing: Ingredient) => retirerProduits([ing],
    `Retirer "${ing.name}" de cet inventaire ?${(ing.establishments ?? []).length > 1 ? "\nLa fiche reste chez l'autre restaurant." : ""}`), [retirerProduits]);

  // ── Bulk set category to 0 ─────────────────────────────────

  function markCategoryZero(catIngredients: Ingredient[]) {
    if (!session) return;
    const nonSaisis = catIngredients.filter(i => {
      // L'index peut etre absent (undefined), vide ("") ou 0 — tous "non saisis"
      const v = quantities[qk(i.id, activeZone)] as number | "" | undefined;
      return v === undefined || v === "" || Number(v) === 0;
    });
    if (nonSaisis.length === 0) return;
    const ok = confirm(`Marquer ${nonSaisis.length} article(s) non saisis comme "0" ?`);
    if (!ok) return;
    const newQ = { ...quantities };
    for (const ing of nonSaisis) {
      newQ[qk(ing.id, activeZone)] = 0;
      // Actually we don't save 0 — it means "counted, nothing in stock"
      // But we need to persist it. Let's save as a tiny epsilon or just delete.
      // Actually the UX intent is "confirm this category is empty". We mark as 0.
      // For DB: qty 0 means delete the line. Instead, use a very small value or leave as 0.
      // Better: save as 0.001 to indicate "counted" or just skip DB write.
      // Simplest: just set state to 0, meaning "saisi" visually. No DB write needed
      // since the user confirmed they're 0.
    }
    setQuantities(newQ);
  }

  // ── Cloturer ──────────────────────────────────────────────

  async function cloturerSession() {
    if (!session || !userId) return;
    const ok = confirm("Cloturer cet inventaire ? Il ne sera plus modifiable.");
    if (!ok) return;

    setSaving(true);

    // Clôture par le serveur (25/11/2026), comme la saisie par feuille : coûts figés au dernier prix connu, total HT
    // et mouvements de stock. Avant, la clôture se faisait ici avec un prix au gramme : total à 0 et coûts jamais figés.
    // Un compte sans droit de clôture serveur (tablette) garde l'ancienne voie ; le PDF valorise alors à la première ouverture.
    let parServeur = false;
    try {
      const res = await fetchApi(`/api/inventaires/${session.id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "cloturer" }) });
      const j = await res.json().catch(() => ({}));
      if (res.ok) {
        parServeur = true;
        if (j.avertissement) alert(String(j.avertissement));
      } else if (res.status !== 401 && res.status !== 403) {
        alert(j.error ?? "Clôture impossible"); setSaving(false); return;
      }
    } catch { /* réseau : voie locale ci-dessous */ }

    const { error } = await supabase.from("inventaires").update(parServeur
      ? { cloture_par_nom: auteurRef.current.nom }
      : { statut: "cloture", cloture_par: userId, cloture_par_nom: auteurRef.current.nom, cloture_at: new Date().toISOString() }).eq("id", session.id);

    if (error && !parServeur) { alert(error.message); setSaving(false); return; }

    // Mémoriser les emplacements : chaque (produit, zone) compté > 0 est retenu
    // pour le prochain inventaire (Molecola vu au BAR, à l'ANNEXE et en CARAVANE).
    if (etab?.id) {
      const rows: { etablissement_id: string; ingredient_id: string; zone: string; source: string; updated_at: string }[] = [];
      for (const [key, v] of Object.entries(quantities)) {
        if (v === "" || !(Number(v) > 0)) continue;
        const [iid, zone] = key.split("|");
        if (!zone) continue;
        const ing = ingredients.find(i => i.id === iid);
        if (!ing || ing.storage_zone === zone) continue;
        rows.push({ etablissement_id: etab.id, ingredient_id: iid, zone, source: "inventaire", updated_at: new Date().toISOString() });
      }
      if (rows.length > 0) {
        const { error: zErr } = await supabase.from("ingredient_zones").upsert(rows, { onConflict: "etablissement_id,ingredient_id,zone" });
        if (zErr) console.error("[inventaire] mémorisation des emplacements :", zErr.message);
        else setExtraZones(prev => { const n = { ...prev }; for (const r of rows) n[r.ingredient_id] = [...new Set([...(n[r.ingredient_id] ?? []), r.zone])]; return n; });
      }
    }

    // Create stock movements from inventory (adjustment to match real stock)
    const movements = ingredients
      .filter(ing => (ingTotals.totals[ing.id] ?? 0) > 0)
      .map(ing => ({
        etablissement_id: etab?.id,
        ingredient_id: ing.id,
        type: "inventaire",
        quantity: ingTotals.totals[ing.id] ?? 0,
        unit: ing.purchase_unit_label || "pcs",
        reference_type: `inventaire_${session.id}`,
        note: `Inventaire du ${new Date().toLocaleDateString("fr-FR")}`,
      }));

    if (!parServeur && movements.length > 0) {
      // Remplacement atomique (idempotent) : l'ancien effacer-puis-insérer
      // pouvait perdre les mouvements si la seconde requête échouait.
      const { error: mvErr } = await supabase.rpc("inventaire_replace_movements", {
        p_reference: `inventaire_${session.id}`,
        p_movements: movements.map(({ reference_type: _r, ...m }) => m),
      });
      if (mvErr) alert(`Inventaire clôturé, mais mouvements de stock non enregistrés : ${mvErr.message}`);
    }

    // Produits actifs jamais comptés (aucune zone renseignée) : on propose de les mettre inactifs
    const comptes = new Set<string>();
    for (const [key, v] of Object.entries(quantities)) { if (v !== "") comptes.add(key.split("|")[0]); }
    const oublies = ingredients.filter((ing) => ing.is_active !== false && !comptes.has(ing.id)).map((ing) => ({ id: ing.id, nom: ing.name }));

    await reload();
    setSaving(false);
    if (oublies.length > 0) setNonComptes(oublies);
  }

  // ── View closed inventory ─────────────────────────────────

  async function viewInventaire(inv: Inventaire) {
    setViewingId(inv.id);
    const { data: lignes, error: ligErr } = await supabase
      .from("inventaire_lignes")
      .select("ingredient_id, quantite, zone")
      .eq("inventaire_id", inv.id);
    if (ligErr) { console.error("inventaire_lignes view query:", ligErr); }
    const qMap: Record<string, number | ""> = {};
    for (const l of (lignes ?? []) as { ingredient_id: string; quantite: number; zone?: string | null }[]) {
      if (l.ingredient_id && l.quantite > 0) qMap[`${l.ingredient_id}|${l.zone ?? ""}`] = l.quantite;
    }
    setQuantities(qMap);
  }

  function backToList() {
    setViewingId(null);
    if (session) {
      reload();
    } else {
      setQuantities({});
    }
  }

  // ── Add / delete zone ────────────────────────────────────

  async function addZone() {
    const name = newZoneName.trim();
    if (!name) return;
    setAddingZone(true);
    const { error } = await supabase.from("storage_zones").insert({
      name,
      etablissement_id: etab?.id ?? null,
      display_order: zones.length,
      supplier_ids: newZoneSupplierIds.length > 0 ? newZoneSupplierIds : [],
      category_slugs: newZoneCategorySlugs.length > 0 ? newZoneCategorySlugs : [],
    });
    if (error) {
      if (error.message.includes("unique") || error.message.includes("duplicate")) {
        alert("Cette zone existe déjà.");
      } else {
        alert(error.message);
      }
      setAddingZone(false);
      return;
    }
    // Pas d'affectation : la zone AFFICHE automatiquement les produits de
    // ses catégories/fournisseurs, sans les retirer des autres zones.
    await loadZones();
    setNewZoneName("");
    setNewZoneSupplierIds([]);
    setNewZoneCategorySlugs([]);
    setShowAddZone(false);
    setAddingZone(false);
    setActiveZone(name);
  }

  async function deleteZone(zone: StorageZone) {
    const count = ingredients.filter(i => i.storage_zone === zone.name).length;
    const msg = count > 0
      ? `"${zone.name}" est utilisée par ${count} ingrédient(s). Les ingrédients seront déplacés dans "Sans zone". Supprimer ?`
      : `Supprimer la zone "${zone.name}" ?`;
    if (!confirm(msg)) return;

    if (count > 0 && etab?.id) {
      // Affectations de cette zone dans CET établissement (le miroir ingredients.storage_zone suit par trigger)
      await supabase.from("ingredient_zones").delete().eq("etablissement_id", etab.id).eq("zone", zone.name);
    }
    await supabase.from("storage_zones").delete().eq("id", zone.id);
    const zList = await loadZones();
    if (count > 0) {
      const { data } = await toutesLesPages((de, a) => {
        const r = supabase.from("ingredients").select("*").eq("is_active", true);
        return (etab?.id ? r.eq("etablissement_id", etab.id) : r).order("name").order("id").range(de, a);
      });
      setIngredients((data ?? []) as Ingredient[]);
    }
    if (activeZone === zone.name) {
      setActiveZone(zList.length > 0 ? zList[0].name : SANS_ZONE);
    }
  }

  /** Ajoute/retire une catégorie des critères d'une zone (vue mise à jour en direct) */
  async function toggleZoneCategory(zone: StorageZone, cat: string) {
    const cur = zone.category_slugs ?? [];
    const next = cur.includes(cat) ? cur.filter(c => c !== cat) : [...cur, cat];
    const { error } = await supabase.from("storage_zones").update({ category_slugs: next }).eq("id", zone.id);
    if (error) { alert(error.message); return; }
    setZones(prev => prev.map(z => z.id === zone.id ? { ...z, category_slugs: next } : z));
  }

  async function renameZone(zone: StorageZone) {
    const name = prompt(`Nouveau nom pour la zone "${zone.name}" :`, zone.name)?.trim();
    if (!name || name === zone.name) return;
    const { error } = await supabase.from("storage_zones").update({ name }).eq("id", zone.id);
    if (error) { alert(error.message); return; }
    if (etab?.id) await supabase.from("ingredient_zones").update({ zone: name }).eq("etablissement_id", etab.id).eq("zone", zone.name);
    setIngredients(prev => prev.map(i => i.storage_zone === zone.name ? { ...i, storage_zone: name } : i));
    if (activeZone === zone.name) setActiveZone(name);
    await loadZones();
  }

  /** Affecte les produits cochés à la zone active */
  async function assignSelectedToZone() {
    if (addProdSel.size === 0 || activeZone === SANS_ZONE) return;
    setAddingProducts(true);
    const ids = [...addProdSel];
    // Produit sans aucune zone → devient sa zone principale ; sinon on AJOUTE un
    // emplacement (avant, l'affectation écrasait la zone et le produit disparaissait
    // du BAR quand on le rangeait aussi à l'ANNEXE).
    const sansZone = ids.filter(id => { const ing = ingredients.find(i => i.id === id); return ing ? isUnzoned(ing, zones, extraZones) : false; });
    const enPlus = ids.filter(id => !sansZone.includes(id));
    let error: { message: string } | null = null;
    if (sansZone.length > 0 && etab?.id) {
      // Zone principale DANS CET ÉTABLISSEMENT (ces fiches n'en ont pas encore ici)
      const r = await supabase.from("ingredient_zones").upsert(
        sansZone.map(id => ({ etablissement_id: etab.id, ingredient_id: id, zone: activeZone, rang: 1, source: "fiche", updated_at: new Date().toISOString() })),
        { onConflict: "etablissement_id,ingredient_id,zone" },
      );
      error = r.error;
    }
    if (!error && enPlus.length > 0 && etab?.id) {
      const r = await supabase.from("ingredient_zones").upsert(
        enPlus.map(id => ({ etablissement_id: etab.id, ingredient_id: id, zone: activeZone, source: "manuel", updated_at: new Date().toISOString() })),
        { onConflict: "etablissement_id,ingredient_id,zone" },
      );
      error = r.error;
    }
    setAddingProducts(false);
    if (error) { alert(error.message); return; }
    setIngredients(prev => prev.map(i => sansZone.includes(i.id) ? { ...i, storage_zone: activeZone } : i));
    setExtraZones(prev => { const n = { ...prev }; for (const id of enPlus) n[id] = [...new Set([...(n[id] ?? []), activeZone])]; return n; });
    setAddProdSel(new Set());
    setShowAddProducts(false);
  }

  /** Création rapide d'un produit directement dans la zone active */
  async function quickCreateProduct() {
    const name = addProdSearch.trim();
    if (!name || activeZone === SANS_ZONE) return;
    setAddingProducts(true);
    const { data, error } = await supabase.from("ingredients").insert({
      name,
      category: quickCreateCat,
      is_active: true,
      default_unit: "pc",
      storage_zone: activeZone,
      ...(etab?.id ? { etablissement_id: etab.id } : {}),
    }).select("*").single();
    setAddingProducts(false);
    if (error) { alert(error.message); return; }
    if (data) setIngredients(prev => [...prev, data as Ingredient].sort((a, b) => a.name.localeCompare(b.name)));
    setAddProdSearch("");
  }

  // ── Computed ───────────────────────────────────────────────

  const displayZones = useMemo(() => {
    // Deduplique par nom : sans etablissement selectionne, les zones des
    // deux restos peuvent porter le meme nom (ex. CHAMBRE FROIDE)
    const seen = new Set<string>();
    const tabs: { id: string; nom: string }[] = [];
    for (const z of zones) {
      if (seen.has(z.name)) continue;
      seen.add(z.name);
      tabs.push({ id: z.name, nom: z.name });
    }
    const hasUnassigned = ingredients.some(i => isUnzoned(i, zones, extraZones));
    if (hasUnassigned) {
      tabs.push({ id: SANS_ZONE, nom: "Sans zone" });
    }
    return tabs;
  }, [zones, ingredients, extraZones]);

  const zoneIngredients = useMemo(() => {
    if (activeZone === SANS_ZONE) return ingredients.filter((ing) => isUnzoned(ing, zones, extraZones));
    const zone = zones.find(z => z.name === activeZone);
    if (!zone) return [];
    return ingredients.filter((ing) => zoneHasIngredient(zone, ing, extraZones));
  }, [ingredients, activeZone, zones, extraZones]);

  // Group by category
  const categoryGroups = useMemo(() => {
    let items = zoneIngredients;
    if (searchInv.trim()) {
      const q = searchInv.trim().toLowerCase();
      items = ingredients.filter(i => i.name.toLowerCase().includes(q)); // search across all zones
    } else if (filterNonSaisis) {
      items = items.filter(i => {
        const v = quantities[qk(i.id, activeZone)];
        return Number(v ?? 0) === 0 && v !== 0;
      });
    }
    const map = new Map<Category, Ingredient[]>();
    for (const ing of items) {
      const cat = ing.category as Category;
      if (!map.has(cat)) map.set(cat, []);
      map.get(cat)!.push(ing);
    }
    // Sort by CATEGORIES order, filter empty
    return CATEGORIES
      .filter(cat => map.has(cat))
      .map(cat => ({
        cat,
        label: CAT_LABELS[cat],
        color: couleurTexte(CAT_COLORS[cat]),
        items: map.get(cat)!,
      }));
  }, [zoneIngredients, filterNonSaisis, quantities, searchInv, ingredients, activeZone]);

  const isActive = !!session && !viewingId;
  const isPaused = isActive && session?.statut === "en_pause";
  const isViewing = !!viewingId;
  const readOnly = isViewing || isPaused;

  // Paramètres (23/12/2026) : `?reglage=zones` ouvre la gestion des zones (ou l'ajout s'il n'y en a aucune).
  // Les zones ne s'affichent que sur un inventaire ouvert : la demande attend la fin du chargement et cet écran.
  const demandeZones = useReglageDemande("zones");
  if (demandeZones.aOuvrir && !loading && (isActive || isViewing)) {
    demandeZones.vu();
    if (zones.length > 0) setShowManageZones(true);
    else setShowAddZone(true);
  }

  // Summary per zone
  const zoneSummary = useMemo(() => {
    let articles = 0;
    let saisis = 0;
    let value = 0;
    for (const ing of zoneIngredients) {
      articles++;
      const v = quantities[qk(ing.id, activeZone)];
      const qty = Number(v ?? 0);
      if (qty > 0 || v === 0) {
        saisis++;
        if (qty > 0 && ing.cost_per_unit != null) value += qty * ing.cost_per_unit;
      }
    }
    return { articles, saisis, value };
  }, [zoneIngredients, quantities, activeZone]);

  // Global summary
  const totalSummary = useMemo(() => {
    let saisis = 0;
    let value = 0;
    for (const ing of ingredients) {
      const qty = ingTotals.totals[ing.id] ?? 0;
      if (qty > 0) {
        saisis++;
        if (ing.cost_per_unit != null) value += qty * ing.cost_per_unit;
      }
    }
    return { saisis, value };
  }, [ingredients, ingTotals]);

  // Zone counts + progress for badges
  const zoneStats = useMemo(() => {
    const stats: Record<string, { saisis: number; total: number }> = {};
    const bump = (key: string, saisi: boolean) => {
      if (!stats[key]) stats[key] = { saisis: 0, total: 0 };
      stats[key].total++;
      if (saisi) stats[key].saisis++;
    };
    for (const ing of ingredients) {
      let inAny = false;
      for (const z of zones) {
        if (zoneHasIngredient(z, ing, extraZones)) {
          const v = quantities[qk(ing.id, z.name)];
          bump(z.name, v !== undefined && v !== "");
          inAny = true;
        }
      }
      if (!inAny) {
        const v = quantities[qk(ing.id, SANS_ZONE)];
        bump(SANS_ZONE, v !== undefined && v !== "");
      }
    }
    return stats;
  }, [ingredients, quantities, zones, extraZones]);

  // ── Render: loading ───────────────────────────────────────

  if (loading) {
    return (
      <RequireRole permission="achats.inventaire">
        <div style={{ maxWidth: 900, margin: "0 auto", padding: "24px 16px" }}>
          <p style={{ color: "#999", fontSize: 13, textAlign: "center", marginTop: 40 }}>Chargement...</p>
        </div>
      </RequireRole>
    );
  }

  // ── Render: empty state ───────────────────────────────────

  if (!isActive && !isViewing) {
    return (
      <RequireRole permission="achats.inventaire">
        <div style={{ maxWidth: 900, margin: "0 auto", padding: bureau ? "18px 28px 60px" : "12px 14px 60px", display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 14 }}>
          <style>{`.inv-ligne:hover td{background:#f7f3ec}`}</style>
          <div>
            <h1 style={h1(bureau)}>Inventaire</h1>
            <div style={{ color: MUTED, fontSize: 13, marginTop: 2 }}>Comptez vos articles zone par zone, les quantités s&apos;enregistrent au fur et à mesure.</div>
          </div>
          <div style={CADRE}>
            <EtatVide icone="produit" titre="Aucun inventaire en cours" texte="Un inventaire par zone (chambre froide, réserve, bar…), à plusieurs si besoin."
              action={<button type="button" onClick={createSession} disabled={saving || !userId} style={{ ...BTN, background: ACCENT, borderColor: ACCENT, color: "#fff", fontWeight: 700, padding: "8px 18px", opacity: saving ? 0.6 : 1 }}>{saving ? "Création…" : "Nouvel inventaire"}</button>} />
          </div>

          {etab?.id && userId && <BlocFeuilles etabId={etab.id} userId={userId} feuilles={feuilles} />}

          {historique.length > 0 && (
            <div style={CADRE}>
              <table style={{ borderCollapse: "collapse", width: "100%", tableLayout: "fixed" }}>
                <colgroup><col style={{ width: 6 }} /><col />{voirMontants && <col style={{ width: 110 }} />}<col style={{ width: 70 }} /></colgroup>
                <thead>
                  <tr><th style={{ ...TH, padding: 0 }} /><th style={TH}>Inventaires précédents</th>{voirMontants && <th style={{ ...TH, textAlign: "right" }}>Valeur</th>}<th style={TH} /></tr>
                </thead>
                <tbody>
                  {historique.map((inv) => (
                    <tr key={inv.id} className="inv-ligne" onClick={() => viewInventaire(inv)} style={{ cursor: "pointer" }}>
                      <td style={liseret(BON)} />
                      <td style={TD}><span style={{ fontWeight: 600, fontSize: 13.5 }}>{fmtDate(inv.date)}</span> <span style={{ ...pastille(BON), marginLeft: 6 }}>Clôturé</span></td>
                      {voirMontants && <td style={{ ...TD, textAlign: "right", fontWeight: 600, fontVariantNumeric: "tabular-nums" }}>{inv.total_valeur != null ? fmtMoney(inv.total_valeur) : "-"}</td>}
                      <td style={{ ...TD, textAlign: "right" }}>
                        {voirMontants && <button type="button" onClick={(e) => { e.stopPropagation(); openApiFile(`/api/inventaire/pdf?id=${inv.id}`, { telecharger: true }); }} style={{ ...BTN, padding: "3px 10px", fontSize: 11, color: MUTED }}>PDF</button>}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </RequireRole>
    );
  }

  // ── Render: active session or viewing closed ──────────────

  const currentInv = isViewing
    ? historique.find((h) => h.id === viewingId)
    : session;

  const progressPct = zoneSummary.articles > 0 ? Math.round((zoneSummary.saisis / zoneSummary.articles) * 100) : 0;

  return (
    <RequireRole permission="achats.inventaire">
      <div style={{ maxWidth: 900, margin: "0 auto", padding: bureau ? "18px 28px 60px" : "12px 14px 60px" }}>
        <style>{`.inv-ligne:hover td{background:#f7f3ec} .inv-article:hover{background:#f7f3ec}`}</style>
        {erreurSauvegarde && (
          <div role="alert" style={{ position: "sticky", top: 8, zIndex: 20, marginBottom: 10, padding: "10px 14px", borderRadius: 12, background: "#fbeceb", color: "#b4443a", fontWeight: 600, fontSize: 13.5, boxShadow: "inset 6px 0 0 #b4443a" }}>
            {erreurSauvegarde}
          </div>
        )}

        {/* Header */}
        {isViewing && (
          <button
            onClick={backToList}
            type="button"
            style={{
              background: "none", border: "none", cursor: "pointer", padding: 0,
              fontSize: 13, color: MUTED, marginBottom: 12, display: "block", fontFamily: "inherit",
            }}
          >
            &larr; Retour
          </button>
        )}

        <style>{`@media (max-width: 767px) { .inv-entete { flex-direction: column; align-items: stretch !important; } .inv-entete > div:last-child { flex-wrap: wrap; } }`}</style>
        <div className="inv-entete" style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, marginBottom: 16 }}>
          <div>
            <h1 style={h1(bureau)}>
              {isViewing ? `Inventaire du ${fmtDate(currentInv?.date ?? "")}` : "Inventaire en cours"}
            </h1>
            {isActive && (
              <div style={{ fontSize: 13, color: MUTED, marginTop: 2, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <span>{fmtDate(session.date)} &middot; {isPaused ? "En pause" : "Sauvegarde auto"}</span>
                {isPaused && <span style={pastille(ATTENTION)}>Pause</span>}
                {syncActive && (
                  <span style={pastille(BON)}>
                    Multi-utilisateurs{lastSyncEvent && <span style={{ color: MUTED, marginLeft: 4, fontWeight: 500 }}>sync {lastSyncEvent}</span>}
                  </span>
                )}
              </div>
            )}
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            {/* PDF export */}
            {(isActive || isViewing) && currentInv && (
              <button
                onClick={() => openApiFile(`/api/inventaire/pdf?id=${currentInv.id}`, { telecharger: true })}
                style={{ ...BTN, color: MUTED }}
              >
                PDF
              </button>
            )}
            {isActive && (
              <>
                {session.statut === "en_cours" ? (
                  <button
                    onClick={async () => {
                      await supabase.from("inventaires").update({ statut: "en_pause" }).eq("id", session.id);
                      setSession({ ...session, statut: "en_pause" });
                    }}
                    style={{ ...BTN, borderColor: ATTENTION, color: ATTENTION, fontWeight: 700 }}
                  >
                    Pause
                  </button>
                ) : (
                  <button
                    onClick={async () => {
                      await supabase.from("inventaires").update({ statut: "en_cours" }).eq("id", session.id);
                      setSession({ ...session, statut: "en_cours" });
                    }}
                    style={{ ...BTN, background: ACCENT, borderColor: ACCENT, color: "#fff", fontWeight: 700 }}
                  >
                    Reprendre
                  </button>
                )}
                <button
                  onClick={cloturerSession}
                  disabled={saving}
                  style={{ ...BTN, background: BON, borderColor: BON, color: "#fff", fontWeight: 700, padding: "6px 16px", opacity: saving ? 0.6 : 1 }}
                >
                  {saving ? "…" : "Clôturer"}
                </button>
              </>
            )}
          </div>
        </div>

        {/* Synthèse : tuiles de la charte */}
        {(() => {
          let delta = 0; const aPrec = Object.keys(prevQuantities).length > 0;
          for (const ing of ingredients) {
            const cur = ingTotals.totals[ing.id] ?? 0;
            const prev = prevQuantities[ing.id] ?? 0;
            if (cur > 0 && prev > 0 && ing.cost_per_unit) delta += (cur - prev) * ing.cost_per_unit;
          }
          const alertes = ingredients.filter((ing) => { const qty = ingTotals.totals[ing.id] ?? 0; return qty > 0 && ing.stock_min != null && qty < ing.stock_min; }).length;
          const nb = 1 + (voirMontants ? 1 + (aPrec ? 1 : 0) : 0) + (alertes > 0 ? 1 : 0);
          return (
            <div style={{ display: "grid", gridTemplateColumns: bureau ? `repeat(${nb}, 1fr)` : "repeat(2, 1fr)", gap: 8, marginBottom: 14 }}>
              <Tuile compacte icone="produit" libelle="Saisis" valeur={`${totalSummary.saisis} / ${ingredients.length}`} couleur="#1a1a1a" />
              {voirMontants && <Tuile compacte icone="euro" libelle="Valeur comptée" valeur={totalSummary.value > 0 ? fmtMoney(totalSummary.value) : "-"} couleur={ACCENT} />}
              {voirMontants && aPrec && <Tuile compacte libelle="Écart vs précédent" valeur={`${delta >= 0 ? "+" : ""}${fmtMoney(delta)}`} couleur={delta >= 0 ? BON : MAUVAIS} />}
              {alertes > 0 && <Tuile compacte icone="alerte" libelle="Sous le minimum" valeur={alertes} couleur={MAUVAIS} />}
            </div>
          );
        })()}

        {/* Zone tabs */}
        <div style={{ display: "flex", gap: 6, marginBottom: 8, flexWrap: "wrap", alignItems: "center" }}>
          {displayZones.map((z) => {
            const isActiveZone = activeZone === z.id;
            const zs = zoneStats[z.id];
            const pct = zs && zs.total > 0 ? Math.round((zs.saisis / zs.total) * 100) : 0;
            const isDone = pct === 100 && zs && zs.total > 0;
            return (
              <button
                key={z.id}
                type="button"
                onClick={() => setActiveZone(z.id)}
                style={{ ...styleFiltre(isActiveZone), display: "inline-flex", alignItems: "center", gap: 6, ...(isDone && !isActiveZone ? { borderColor: BON, color: BON } : {}) }}
              >
                {z.nom}
                {zs && zs.total > 0 && <span style={pastille(isDone ? BON : MUTED, isDone ? undefined : "rgba(0,0,0,0.06)")}>{pct} %</span>}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setShowAddZone(true)}
            style={{ ...BTN, width: 32, height: 32, padding: 0, borderStyle: "dashed", color: MUTED, display: "flex", alignItems: "center", justifyContent: "center" }}
            title="Ajouter une zone"
          >+</button>
          {zones.length > 0 && (
            <button
              type="button"
              onClick={() => setShowManageZones(!showManageZones)}
              style={{ fontSize: 12, color: MUTED, background: "none", border: "none", cursor: "pointer", textDecoration: "underline", padding: "4px 0", fontFamily: "inherit" }}
            >
              {showManageZones ? "Fermer" : "Gérer les zones"}
            </button>
          )}
        </div>

        {/* Add zone inline */}
        {showAddZone && (
          <div style={{ ...CADRE, marginBottom: 12, padding: "14px 16px", display: "flex", flexDirection: "column", gap: 10 }}>
            <input
              autoFocus
              type="text"
              value={newZoneName}
              onChange={(e) => setNewZoneName(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") addZone(); if (e.key === "Escape") setShowAddZone(false); }}
              placeholder="Nom de la zone (ex: Chambre froide, Reserve)"
              style={{ ...CHAMP, width: "100%" }}
            />
            {/* Auto-assign: fournisseurs */}
            <div>
              <div style={{ fontSize: 11, fontWeight: 700, color: "#999", marginBottom: 4 }}>Assigner les produits de ces fournisseurs :</div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                {suppliers.map(s => {
                  const sel = newZoneSupplierIds.includes(s.id);
                  return (
                    <button key={s.id} type="button" onClick={() => {
                      setNewZoneSupplierIds(prev => sel ? prev.filter(x => x !== s.id) : [...prev, s.id]);
                    }} style={{
                      padding: "4px 10px", borderRadius: 20, fontSize: 11, fontWeight: 600,
                      border: sel ? "1.5px solid #D4775A" : "1px solid #ddd6c8",
                      background: sel ? "#D4775A" : "#fff",
                      color: sel ? "#fff" : "#666", cursor: "pointer",
                    }}>{s.name}</button>
                  );
                })}
              </div>
            </div>
            {/* Auto-assign: categories */}
            <div>
              <div style={{ fontSize: 11, fontWeight: 700, color: "#999", marginBottom: 4 }}>Ou assigner par categorie :</div>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 4 }}>
                {CATEGORIES.map(cat => {
                  const sel = newZoneCategorySlugs.includes(cat);
                  return (
                    <button key={cat} type="button" onClick={() => {
                      setNewZoneCategorySlugs(prev => sel ? prev.filter(x => x !== cat) : [...prev, cat]);
                    }} style={{
                      padding: "4px 10px", borderRadius: 20, fontSize: 11, fontWeight: 600,
                      border: sel ? `1.5px solid ${CAT_COLORS[cat]}` : "1px solid #ddd6c8",
                      background: sel ? CAT_COLORS[cat] : "#fff",
                      color: sel ? "#fff" : "#666", cursor: "pointer",
                    }}>{CAT_LABELS[cat]}</button>
                  );
                })}
              </div>
            </div>
            <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
              <button type="button" onClick={() => { setShowAddZone(false); setNewZoneName(""); setNewZoneSupplierIds([]); setNewZoneCategorySlugs([]); }}
                style={{ padding: "8px 14px", borderRadius: 8, border: "1px solid #ddd6c8", background: "#fff", fontSize: 12, cursor: "pointer", color: "#999" }}>
                Annuler
              </button>
              <button type="button" onClick={addZone} disabled={addingZone || !newZoneName.trim()}
                style={{ padding: "8px 18px", borderRadius: 8, border: "none", background: "#D4775A", color: "#fff", fontSize: 12, fontWeight: 700, cursor: "pointer", opacity: addingZone || !newZoneName.trim() ? 0.5 : 1 }}>
                {addingZone ? "..." : "Creer la zone"}
              </button>
            </div>
          </div>
        )}

        {/* Manage zones panel */}
        {showManageZones && (
          <div style={{ ...CADRE, marginBottom: 12, padding: "12px 14px" }}>
            <div style={{ ...TH, padding: "0 0 8px", border: 0 }}>
              Zones de stockage
            </div>
            {zones.map((z) => {
              const nbVisible = ingredients.filter(i => zoneHasIngredient(z, i, extraZones)).length;
              const nbCats = (z.category_slugs ?? []).length;
              const editing = editCatsZoneId === z.id;
              return (
                <div key={z.id} style={{ borderBottom: "1px solid #f0ebe2" }}>
                  <div style={{
                    display: "flex", alignItems: "center", justifyContent: "space-between",
                    padding: "6px 0",
                  }}>
                    <div>
                      <span style={{ fontSize: 13, fontWeight: 600 }}>{z.name}</span>
                      <span style={{ fontSize: 11, color: "#999", marginLeft: 8 }}>
                        {nbVisible} produit{nbVisible !== 1 ? "s" : ""}
                      </span>
                    </div>
                    <div style={{ display: "flex", gap: 2 }}>
                      <button type="button" onClick={() => setEditCatsZoneId(editing ? null : z.id)}
                        style={{ fontSize: 11, color: editing ? "#fff" : "#8B6914", background: editing ? "#8B6914" : "none", border: "none", borderRadius: 6, cursor: "pointer", padding: "4px 8px", fontWeight: 600 }}>
                        Catégories{nbCats > 0 ? ` (${nbCats})` : ""}
                      </button>
                      <button type="button" onClick={() => renameZone(z)}
                        style={{ fontSize: 11, color: "#2563EB", background: "none", border: "none", cursor: "pointer", padding: "4px 8px" }}>
                        Renommer
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteZone(z)}
                        style={{
                          fontSize: 11, color: "#DC2626", background: "none", border: "none",
                          cursor: "pointer", padding: "4px 8px",
                        }}
                      >
                        Supprimer
                      </button>
                    </div>
                  </div>
                  {editing && (
                    <div style={{ padding: "2px 0 10px" }}>
                      <div style={{ fontSize: 10.5, color: "#999", marginBottom: 6 }}>
                        La zone affiche automatiquement tous les produits des catégories cochées (sans les retirer des autres zones).
                      </div>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 5 }}>
                        {CATEGORIES.map(cat => {
                          const sel = (z.category_slugs ?? []).includes(cat);
                          return (
                            <button key={cat} type="button" onClick={() => toggleZoneCategory(z, cat)}
                              style={{
                                padding: "4px 10px", borderRadius: 999, fontSize: 11, fontWeight: 600, cursor: "pointer",
                                border: sel ? "1.5px solid #D4775A" : "1.5px solid #e0d8ce",
                                background: sel ? "rgba(212,119,90,0.10)" : "#fff",
                                color: sel ? "#D4775A" : "#777",
                              }}>
                              {CAT_LABELS[cat]}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Modal : ajouter des produits à la zone active */}
        {showAddProducts && (() => {
          const q = addProdSearch.trim().toLowerCase();
          const activeZoneObj = zones.find(z => z.name === activeZone);
          const candidates = ingredients
            .filter(i => !activeZoneObj || !zoneHasIngredient(activeZoneObj, i, extraZones))
            .filter(i => !q || i.name.toLowerCase().includes(q))
            .slice(0, 60);
          const exactExists = ingredients.some(i => i.name.trim().toLowerCase() === q);
          return (
            <div onClick={() => setShowAddProducts(false)} style={{
              position: "fixed", inset: 0, zIndex: 300, background: "rgba(0,0,0,0.4)",
              display: "flex", alignItems: "center", justifyContent: "center", padding: 16,
            }}>
              <div onClick={e => e.stopPropagation()} style={{
                background: "#fff", borderRadius: 16, width: "100%", maxWidth: 520,
                maxHeight: "85vh", display: "flex", flexDirection: "column",
                boxShadow: "0 12px 40px rgba(0,0,0,0.2)",
              }}>
                <div style={{ padding: "16px 18px 10px", display: "flex", justifyContent: "space-between", alignItems: "center" }}>
                  <div style={{ fontSize: 15, fontWeight: 800 }}>Ajouter des produits à « {activeZone} »</div>
                  <button type="button" onClick={() => setShowAddProducts(false)} style={{ width: 30, height: 30, borderRadius: 8, border: "none", background: "rgba(0,0,0,0.06)", cursor: "pointer", fontSize: 14 }}>✕</button>
                </div>
                <div style={{ padding: "0 18px 10px" }}>
                  <input
                    autoFocus
                    value={addProdSearch}
                    onChange={e => setAddProdSearch(e.target.value)}
                    placeholder="Rechercher un produit… (ou taper un nom à créer)"
                    style={{ width: "100%", height: 38, borderRadius: 10, border: "1.5px solid #e5ddd0", padding: "0 12px", fontSize: 13, outline: "none", boxSizing: "border-box" }}
                  />
                </div>
                <div style={{ flex: 1, overflowY: "auto", padding: "0 18px" }}>
                  {candidates.map(i => {
                    const sel = addProdSel.has(i.id);
                    const zone = resolveZone(i, zones);
                    return (
                      <label key={i.id} style={{
                        display: "flex", alignItems: "center", gap: 10, padding: "8px 10px",
                        borderRadius: 10, cursor: "pointer", marginBottom: 4,
                        background: sel ? "rgba(212,119,90,0.10)" : "#faf7f2",
                        border: sel ? "1.5px solid rgba(212,119,90,0.45)" : "1.5px solid transparent",
                      }}>
                        <input type="checkbox" checked={sel} onChange={() => {
                          setAddProdSel(prev => { const n = new Set(prev); if (n.has(i.id)) n.delete(i.id); else n.add(i.id); return n; });
                        }} style={{ width: 16, height: 16, accentColor: "#D4775A" }} />
                        <span style={{ flex: 1, fontSize: 13, fontWeight: 600 }}>{i.name}</span>
                        <span style={{ fontSize: 10, color: "#999" }}>{CAT_LABELS[i.category as Category] ?? i.category}</span>
                        <span style={{ fontSize: 10, fontWeight: 700, padding: "2px 8px", borderRadius: 6, background: zone === SANS_ZONE ? "rgba(0,0,0,0.05)" : "rgba(37,99,235,0.08)", color: zone === SANS_ZONE ? "#999" : "#2563EB" }}>
                          {zone === SANS_ZONE ? "Sans zone" : zone}
                        </span>
                      </label>
                    );
                  })}
                  {candidates.length === 0 && !q && (
                    <div style={{ fontSize: 12, color: "#999", padding: 16, textAlign: "center" }}>Tous les produits sont déjà dans cette zone.</div>
                  )}
                  {q.length >= 2 && !exactExists && (
                    <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 10px", borderRadius: 10, background: "rgba(45,106,79,0.06)", border: "1.5px dashed rgba(45,106,79,0.35)", marginTop: 6 }}>
                      <span style={{ flex: 1, fontSize: 12.5 }}>Créer « <b>{addProdSearch.trim()}</b> » dans</span>
                      <select value={quickCreateCat} onChange={e => setQuickCreateCat(e.target.value)}
                        style={{ fontSize: 12, padding: "6px 8px", borderRadius: 8, border: "1px solid #ddd6c8", background: "#fff" }}>
                        {triParLibelle(CATEGORIES, (c) => CAT_LABELS[c]).map(c => <option key={c} value={c}>{CAT_LABELS[c]}</option>)}
                      </select>
                      <button type="button" disabled={addingProducts} onClick={quickCreateProduct}
                        style={{ padding: "7px 12px", borderRadius: 8, border: "none", background: "#2D6A4F", color: "#fff", fontSize: 12, fontWeight: 700, cursor: "pointer" }}>
                        Créer
                      </button>
                    </div>
                  )}
                </div>
                <div style={{ padding: "12px 18px 16px", borderTop: "1px solid #f0ebe2", display: "flex", justifyContent: "flex-end", gap: 8 }}>
                  <button type="button" onClick={() => setShowAddProducts(false)}
                    style={{ padding: "9px 16px", borderRadius: 10, border: "1.5px solid #ddd6c8", background: "#fff", fontSize: 13, fontWeight: 600, cursor: "pointer" }}>
                    Fermer
                  </button>
                  <button type="button" disabled={addProdSel.size === 0 || addingProducts} onClick={assignSelectedToZone}
                    style={{
                      padding: "9px 18px", borderRadius: 10, border: "none",
                      background: addProdSel.size > 0 ? "#D4775A" : "#e5ddd0",
                      color: addProdSel.size > 0 ? "#fff" : "#999",
                      fontSize: 13, fontWeight: 700, cursor: addProdSel.size > 0 ? "pointer" : "not-allowed",
                    }}>
                    {addingProducts ? "Ajout…" : `Ajouter ${addProdSel.size || ""} produit${addProdSel.size > 1 ? "s" : ""}`}
                  </button>
                </div>
              </div>
            </div>
          );
        })()}

        {/* Search bar + ajout de produits à la zone */}
        <div style={{ marginBottom: 10, display: "flex", gap: 8 }}>
        <div style={{ flex: 1, position: "relative" }}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#999" strokeWidth="2" strokeLinecap="round" style={{ position: "absolute", left: 12, top: "50%", transform: "translateY(-50%)", pointerEvents: "none" }}>
            <circle cx="11" cy="11" r="8" /><path d="M21 21l-4.35-4.35" />
          </svg>
          <input
            type="text"
            value={searchInv}
            onChange={(e) => setSearchInv(e.target.value)}
            placeholder="Rechercher un produit..."
            style={{ ...CHAMP, width: "100%", borderRadius: 20, padding: "0 14px 0 36px", outline: "none" }}
          />
          {searchInv && (
            <button type="button" onClick={() => setSearchInv("")} style={{
              position: "absolute", right: 10, top: "50%", transform: "translateY(-50%)",
              background: "none", border: "none", color: "#999", cursor: "pointer", fontSize: 14,
            }}>✕</button>
          )}
        </div>
          {activeZone !== SANS_ZONE && (
            <button type="button" onClick={() => { setShowAddProducts(true); setAddProdSearch(""); setAddProdSel(new Set()); }}
              style={{ ...BTN, height: 36, background: ACCENT, borderColor: ACCENT, color: "#fff", fontWeight: 700, flexShrink: 0 }}>
              + Produits
            </button>
          )}
        </div>

        {/* Progress bar + zone summary */}
        <div style={{ marginBottom: 12 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 4, padding: "0 4px" }}>
            <span style={{ fontSize: 12, color: MUTED }}>
              {zoneSummary.saisis} / {zoneSummary.articles} articles saisis
            </span>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              {voirMontants && zoneSummary.value > 0 && (
                <span style={{ fontSize: 12, fontWeight: 700, color: ACCENT, fontVariantNumeric: "tabular-nums" }}>
                  {fmtMoney(zoneSummary.value)}
                </span>
              )}
              {isActive && (
                <button
                  type="button"
                  onClick={() => setFilterNonSaisis(v => !v)}
                  style={{ ...styleFiltre(filterNonSaisis), padding: "3px 10px", fontSize: 12 }}
                >
                  Non saisis
                </button>
              )}
            </div>
          </div>
          {/* Progress bar */}
          <div style={{
            height: 4, borderRadius: 2, background: "#e5ddd0", overflow: "hidden",
          }}>
            <div style={{
              height: "100%", borderRadius: 2,
              background: progressPct === 100 ? BON : ACCENT,
              width: `${progressPct}%`,
              transition: "width 0.3s ease",
            }} />
          </div>
        </div>

        {/* Category-grouped ingredient list */}
        {categoryGroups.length === 0 ? (
          <div style={CADRE}><EtatVide compact icone="produit" titre={filterNonSaisis ? "Tout est saisi" : "Aucun article dans cette zone"} texte={filterNonSaisis ? "Tous les articles de la zone ont une quantité." : "Ajoute des produits à la zone avec « + Produits »."} /></div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 0 }}>
            {categoryGroups.map(({ cat, label, color, items }) => {
              const isCollapsed = searchInv.trim() ? false : collapsedCats.has(cat);
              // Category summary
              let catSaisis = 0;
              let catValue = 0;
              for (const ing of items) {
                const v = quantities[qk(ing.id, activeZone)];
                const qty = Number(v ?? 0);
                if (qty > 0 || v === 0) catSaisis++;
                if (qty > 0 && ing.cost_per_unit != null) catValue += qty * ing.cost_per_unit;
              }
              const catNonSaisis = items.length - catSaisis;

              return (
                <div key={cat}>
                  {/* Category header — same style as ingredients index */}
                  <button
                    type="button"
                    onClick={() => toggleCat(cat)}
                    aria-expanded={!isCollapsed}
                    style={{ ...styleBarreCategorie(color), minHeight: 44, gap: 10, padding: "0 14px", boxShadow: "none", marginTop: 10, borderRadius: isCollapsed ? 14 : "14px 14px 0 0" }}
                  >
                    <span style={{ ...styleTitreCategorie(color), flex: "0 1 auto", minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{label}</span>
                    <span style={stylePastilleBarre(color)}>{catSaisis}/{items.length}</span>
                    <span style={{ fontSize: 12, color: couleurTexteSurBarre(color), opacity: 0.85, flex: 1, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                      {voirMontants && catValue > 0 ? fmtMoney(catValue) : ""}
                    </span>
                    {/* Tout à 0 — span cliquable (un <button> ne peut pas etre imbrique dans le <button> d'en-tete) */}
                    {isActive && catNonSaisis > 0 && (
                      <span
                        role="button"
                        tabIndex={0}
                        onClick={(e) => { e.stopPropagation(); markCategoryZero(items); }}
                        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); markCategoryZero(items); } }}
                        style={{ ...stylePastilleBarre(color), fontSize: 11, cursor: "pointer", whiteSpace: "nowrap" }}
                        title="Confirmer tous les articles non saisis comme 0"
                      >
                        Tout à 0
                      </span>
                    )}
                    {/* Retirer toute la catégorie (25/11/2026), comme une zone */}
                    {!readOnly && items.length > 0 && (
                      <span
                        role="button"
                        tabIndex={0}
                        onClick={(e) => { e.stopPropagation(); void retirerProduits(items, `Retirer les ${items.length} produits de « ${label} » ?\nIls disparaissent de l'inventaire et de la base produits de ce restaurant ; les fiches partagées restent chez l'autre.`); }}
                        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.stopPropagation(); void retirerProduits(items, `Retirer les ${items.length} produits de « ${label} » ?`); } }}
                        style={{ ...stylePastilleBarre(color), fontSize: 11, cursor: "pointer", whiteSpace: "nowrap" }}
                        title="Retirer tous les produits de cette catégorie"
                      >
                        Retirer
                      </span>
                    )}
                    {/* Chevron */}
                    <span style={styleChevronBarre(color, !isCollapsed)}>&#x25BC;</span>
                  </button>

                  {/* Items : cadre blanc accroché sous la barre, liseré de couleur par ligne */}
                  {!isCollapsed && (
                    <div style={{ ...CADRE, borderTop: 0, borderRadius: "0 0 14px 14px" }}>
                      {items.map((ing) => (
                        <LigneInventaire key={ing.id} ing={ing} pack={packInfo[ing.id]} rawQty={quantities[qk(ing.id, activeZone)]} totalAllZones={ingTotals.totals[ing.id] ?? 0}
                          prevQty={prevQuantities[ing.id]} theo={theoreticalStock[ing.id]} zoneCouleur={ing.storage_zone ? (zones.find((zz) => zz.name === ing.storage_zone)?.couleur ?? "#b0a894") : "#b0a894"}
                          supplier={ingSupplier[ing.id]} isActive={isActive} readOnly={readOnly} color={color} voirMontants={voirMontants} onQty={handleQtyChange} onRetirer={retirerProduit} />
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
      {nonComptes && (
        <ModalNonComptes produits={nonComptes} onFermer={() => setNonComptes(null)}
          onFait={(nb) => { setNonComptes(null); alert(`${nb} produit${nb > 1 ? "s" : ""} mis inactif${nb > 1 ? "s" : ""}. Ils se réactivent dans la Base produits.`); void reload(); }} />
      )}
    </RequireRole>
  );
}

/**
 * Inventaires « feuille » (fin d'exercice, mensuel) : création (date, type) et liste ;
 * la saisie se fait dans l'ordre de la feuille papier, sur /inventaire/[id].
 */
function BlocFeuilles({ etabId, userId, feuilles }: { etabId: string; userId: string; feuilles: Inventaire[] }) {
  const router = useRouter();
  const [date, setDate] = useState(() => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" }));
  const [type, setType] = useState<"fin_exercice" | "mensuel">("fin_exercice");
  const [envoi, setEnvoi] = useState(false);
  /** Inventaires supprimés depuis cette page (retirés de la liste sans recharger) */
  const [supprimes, setSupprimes] = useState<Set<string>>(new Set());
  const [suppression, setSuppression] = useState<string | null>(null);
  const supprimer = async (f: Inventaire) => {
    if (!confirm(`Supprimer l'inventaire du ${new Date(f.date + "T12:00:00").toLocaleDateString("fr-FR")} et toutes ses lignes ?`)) return;
    setSuppression(f.id);
    try {
      const res = await fetchApi(`/api/inventaires/${f.id}`, { method: "DELETE" });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) { alert(json.error ?? `Erreur ${res.status}`); return; }
      setSupprimes((s) => new Set(s).add(f.id));
    } catch (e) {
      alert(`Pas supprimé : ${e instanceof Error ? e.message : "réseau indisponible"}`);
    } finally { setSuppression(null); }
  };
  const creer = async () => {
    setEnvoi(true);
    const { data, error } = await supabase.from("inventaires")
      .insert({ etablissement_id: etabId, created_by: userId, date, type, saisie: "feuille" }).select("id").single();
    setEnvoi(false);
    if (error || !data) { alert(error?.message ?? "Création impossible"); return; }
    router.push(`/inventaire/${data.id}`);
  };
  const champ: React.CSSProperties = { ...CHAMP, height: 38, padding: "0 10px" };
  return (
    <div style={{ ...CADRE, padding: 16 }}>
      <div style={{ ...TH, padding: 0, border: 0, marginBottom: 4 }}>Inventaire sur feuille</div>
      <p style={{ fontSize: 13, color: MUTED, margin: "0 0 10px" }}>Saisie zone par zone, dans l&apos;ordre de la feuille papier, en colis et unités.</p>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <input type="date" value={date} onChange={(e) => setDate(e.target.value)} style={champ} />
        <select value={type} onChange={(e) => setType(e.target.value as "fin_exercice" | "mensuel")} style={champ}>
          <option value="fin_exercice">Fin d&apos;exercice</option>
          <option value="mensuel">Mensuel</option>
        </select>
        <button type="button" onClick={creer} disabled={envoi || !date}
          style={{ ...BTN, height: 38, background: ACCENT, borderColor: ACCENT, color: "#fff", fontWeight: 700, padding: "0 16px" }}>
          {envoi ? "Création…" : "Créer l'inventaire"}
        </button>
      </div>
      {feuilles.length > 0 && (
        <div style={{ marginTop: 12 }}>
          {feuilles.filter((f) => !supprimes.has(f.id)).map((f) => (
            <div key={f.id} style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 6 }}>
              <button type="button" onClick={() => router.push(`/inventaire/${f.id}`)} style={{
                flex: 1, minWidth: 0, display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, textAlign: "left",
                background: "#fff", border: `1px solid ${BORD}`, borderRadius: 12, padding: "9px 12px 9px 14px", cursor: "pointer", fontFamily: "inherit",
              }}>
                <span style={{ fontSize: 13.5, fontWeight: 600, color: "#1a1a1a" }}>
                  {new Date(f.date + "T12:00:00").toLocaleDateString("fr-FR")} · {f.type === "fin_exercice" ? "Fin d'exercice" : "Mensuel"}
                </span>
                <span style={pastille(f.statut === "cloture" ? BON : ACCENT)}>{f.statut === "cloture" ? "Clôturé" : "En cours"}</span>
              </button>
              {f.statut !== "cloture" && (
                <button type="button" onClick={() => void supprimer(f)} disabled={suppression === f.id} title="Supprimer cet inventaire et ses lignes"
                  style={{ ...BTN, flexShrink: 0, color: MAUVAIS, fontSize: 12 }}>
                  {suppression === f.id ? "…" : "Supprimer"}
                </button>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
