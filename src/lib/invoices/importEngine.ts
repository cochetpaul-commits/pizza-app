import { execFile } from "node:child_process";
import { devinerRayonEpicerie } from "@/lib/rayonsEpicerie";
import { normaliserTvaAchat } from "@/lib/tvaAchat";
import { rattraperFacture } from "@/lib/stock/receptionFacture";
import { promisify } from "node:util";
import * as os from "node:os";
import * as path from "node:path";
import * as fs from "node:fs/promises";
import type { SupabaseClient } from "@supabase/supabase-js";
import { detectCategoryFromName, normalizeIngredientName } from "@/lib/invoices/categoryDetector";
import { detectAllergensFromName } from "@/lib/invoices/allergenDetector";
import { extractPackFromName, extractVolumeFromName, extractWeightGFromName, extractWeightFromName } from "@/lib/invoices/utils";
import type { Category } from "@/types/ingredients";
import { aliasFournisseur, chargerIndexFiches, trouverFiche, estLigneDeFrais, cleReference, estFournisseurInterne, canoniserNomFournisseur } from "@/lib/invoices/rapprochement";

const execFileAsync = promisify(execFile);

// ── Types partagés ─────────────────────────────────────────────────────────────

export interface ParsedLine {
  sku: string | null;
  name: string | null;
  quantity: number | null;
  unit: "pc" | "kg" | "l" | null;
  unit_price: number | null;
  total_price: number | null;
  tax_rate: number | null;
  notes: string | null;
  piece_weight_g: number | null;
  piece_volume_ml: number | null;
  /** Catégorie imposée par le parser (ex. Pomona : famille F/M) — sinon détection par nom */
  category?: Category | null;
}

export interface ParsedInvoice {
  invoice_number: string | null;
  invoice_date: string | null;
  total_ht: number | null;
  total_ttc: number | null;
  lines: ParsedLine[];
}

export interface ImportResult {
  supplierId: string;
  invoiceId: string;
  invoiceAlreadyImported: boolean;
  ingredientsCreated: number;
  offersInserted: number;
  /** Baisses de prix de plus de 20 % mises « à valider » (non appliquées) */
  offresAValider?: number;
  /** Lignes sans fiche correspondante (mode sans création : mises en attente, pas d'offre) */
  lignesSansFiche: string[];
  /** Ce que l'import a changé, produit par produit (04/11/2026) : affiché après l'import */
  changements?: Changement[];
}

export type Changement = {
  /** nouveau : fiche créée ; prix : prix modifié ; premier_prix : premier prix chez ce fournisseur ;
   *  a_valider : baisse de plus de 20 % non appliquée ; reactive : fiche désactivée remise en service */
  type: "nouveau" | "prix" | "premier_prix" | "a_valider" | "reactive";
  nom: string;
  ingredient_id?: string | null;
  ancien?: number | null;
  nouveau?: number | null;
  unite?: string | null;
  /** Baisse à valider : identifiant de la demande, pour l'accepter ou la refuser depuis le compte rendu d'import */
  a_valider_id?: string | null;
};

// ── Utilitaires ────────────────────────────────────────────────────────────────

function toText(v: unknown): string {
  return typeof v === "string" ? v : v == null ? "" : String(v);
}

export async function pdfToText(
  pdfBytes: Uint8Array,
  { prefix, flags }: { prefix: string; flags: string[] }
): Promise<string> {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), prefix));
  const pdfPath = path.join(dir, "invoice.pdf");

  try {
    await fs.writeFile(pdfPath, pdfBytes);
    const { stdout } = await execFileAsync("pdftotext", [...flags, pdfPath, "-"]);
    return toText(stdout);
  } catch (e: unknown) {
    const msg = e instanceof Error ? e.message : toText(e);
    if (String(msg).toLowerCase().includes("enoent")) {
      throw new Error("pdftotext introuvable. Installe Poppler: brew install poppler");
    }
    throw new Error(`pdftotext échec: ${msg}`);
  } finally {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => null);
  }
}

export function ddmmyyyyToIsoDate(s: string | null): string | null {
  if (!s) return null;
  const m = s.match(/^(\d{2})[\/\-.](\d{2})[\/\-.](\d{4})$/);
  if (!m) return null;
  return `${m[3]}-${m[2]}-${m[1]}`;
}

function notesWithTax(base: string | null, taxRate: number | null): string | null {
  const parts: string[] = [];
  if (base) parts.push(base);
  if (taxRate != null) parts.push(`TVA=${taxRate}`);
  return parts.length ? parts.join(" | ") : null;
}

/** Extract the base product name by stripping trailing weight/packaging info.
 *  "BURRATA DE VACHE 8 X 200 G" → "burrata de vache"
 *  "BLANC D'OEUF LIQUIDE 1 KG"  → "blanc d'oeuf liquide"
 *  "CREAM CHEESE 25%"            → "cream cheese"
 */
function toOfferUnit(u: "pc" | "kg" | "l" | null): "pc" | "kg" | "l" {
  if (u === "kg") return "kg";
  if (u === "l") return "l";
  return "pc"; // default to piece when unit unknown
}

// ── Supplier category auto-detection ──────────────────────────────────────────

const SUPPLIER_CATEGORY: Record<string, string> = {
  metro: "alimentaire_general",
  mael: "cremerie_frais",
  maël: "cremerie_frais",
  vinoflo: "vins",
  cozigou: "boissons_spiritueux",
  carniato: "viande_charcuterie",
  "bar spirits": "spiritueux",
  barspirits: "spiritueux",
  sum: "alimentaire_general",
  armor: "emballage",
  masse: "surgeles",
  elien: "glaces",
  sdpf: "produits_fins",
  progourmands: "produits_fins",
  lmdw: "spiritueux",
  "pomona terreazur": "alimentaire_general",
};

function detectSupplierCategory(name: string): string | null {
  const lower = name.toLowerCase().trim();
  return SUPPLIER_CATEGORY[lower] ?? null;
}

// ── Moteur d'import ────────────────────────────────────────────────────────────

export async function runImport(options: {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabase: SupabaseClient<any, any, any>;
  userId: string;
  supplierName: string;
  payload: ParsedInvoice;
  sourceFileName: string;
  rawText: string;
  mode: string;
  defaultUnit?: "g" | "pc" | "kg" | "l";
  establishment?: "bellomio" | "piccola" | "both";
  etabId?: string;
  filterLine?: (l: ParsedLine) => boolean;
  /** false = ne jamais créer de fiche : les lignes inconnues sont listées dans lignesSansFiche (rattrapage d'historique) */
  creerFiches?: boolean;
  /** true = enregistrer la facture et ses lignes sans toucher aux prix (offres) */
  sansOffres?: boolean;
  /** true (relance du rapprochement) : ne remplace JAMAIS une offre active de date égale ou plus récente,
   *  quelle que soit sa valeur — on ne fait que combler les trous (produit sans prix chez ce fournisseur, ou facture strictement plus récente) */
  seulementCombler?: boolean;
  /** true (rattrapage) : n'écrit une offre que pour un produit qui n'a AUCUNE offre active chez ce fournisseur */
  seulementManquantes?: boolean;
}): Promise<ImportResult> {
  const {
    supabase,
    userId,
    supplierName,
    payload,
    sourceFileName,
    rawText,
    mode,
    defaultUnit = "g",
    etabId,
    filterLine,
    creerFiches = true,
    sansOffres = false,
    seulementCombler = false,
    seulementManquantes = false,
  } = options;
  const lignesSansFiche: string[] = [];
  let offresAValider = 0;
  const changements: Changement[] = [];
  if (estFournisseurInterne(supplierName)) throw new Error("Fournisseur interne (sans facture) : aucun import possible");
  // Établissement d'import (30/10/2026) : une fiche créée par une facture appartient à l'établissement qui l'importe,
  // pas aux deux. Les stocks, commandes et prix ne sont pas les mêmes à Bello Mio et à Piccola Mia.
  let etabImport: "bellomio" | "piccola" | null = options.establishment === "bellomio" || options.establishment === "piccola" ? options.establishment : null;
  if (!etabImport && etabId) {
    const { data: e } = await supabase.from("etablissements").select("slug").eq("id", etabId).maybeSingle();
    const slug = String((e as { slug?: string } | null)?.slug ?? "");
    etabImport = slug.includes("piccola") ? "piccola" : slug.includes("bello") ? "bellomio" : null;
  }
  const etabsFiche: string[] = etabImport ? [etabImport] : ["bellomio", "piccola"];

  // 1. Fournisseur : nom canonique (« Armor Emballages » → « Armor »), Title Case, puis ligne existante
  // de l'établissement. Une ligne DÉSACTIVÉE (fusionnée) n'est jamais réactivée : on refuse l'import
  // (vécu 23/09 : « Armor Emballages » Piccola ressuscitée par l'import après sa désactivation).
  const nomCanon = canoniserNomFournisseur(supplierName);
  // Nom issu de la table de correspondance : déjà le nom exact de l'appli (« La Via del Tè »), pas de Title Case (« Del »)
  const normalizedName = nomCanon !== supplierName ? nomCanon : nomCanon
    .split(/\s+/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
    .join(" ");
  let supplierId: string | null = null;
  let existingCat: string | null = null;
  // Usage des fiches créées par ce fournisseur (Sum à Piccola Mia : épicerie, vendu tel quel)
  let usageDefaut: string | null = null;
  {
    let q = supabase.from("suppliers").select("id,category,is_active,usage_defaut").eq("name", normalizedName);
    q = etabId ? q.eq("etablissement_id", etabId) : q.is("etablissement_id", null);
    const { data: found, error: eFound } = await q.limit(1);
    if (eFound) throw new Error(eFound.message);
    const f = found?.[0] as { id: string; category: string | null; is_active: boolean; usage_defaut?: string | null } | undefined;
    if (f && f.is_active === false) throw new Error(`Fournisseur « ${normalizedName} » désactivé (fusionné ?) : import refusé, à rattacher au bon fournisseur`);
    if (f) { supplierId = f.id; existingCat = f.category ?? null; usageDefaut = f.usage_defaut === "epicerie" || f.usage_defaut === "les_deux" ? f.usage_defaut : null; }
  }
  if (!supplierId) {
    const supplierRow: Record<string, unknown> = { user_id: userId, name: normalizedName, is_active: true };
    if (etabId) supplierRow.etablissement_id = etabId;
    const { data: supRows, error: supErr } = await supabase.from("suppliers").insert(supplierRow).select("id,category").limit(1);
    if (supErr) throw new Error(supErr.message);
    supplierId = (supRows?.[0]?.id as string | undefined) ?? null;
    existingCat = (supRows?.[0]?.category as string | null) ?? null;
  }
  if (!supplierId) throw new Error(`Supplier ${normalizedName}: id manquant`);

  // Auto-fill category if not yet set
  if (!existingCat) {
    const detectedCat = detectSupplierCategory(normalizedName);
    if (detectedCat) {
      await supabase.from("suppliers").update({ category: detectedCat }).eq("id", supplierId);
    }
  }

  // 2. Déduplication facture
  const invoiceNumber = payload.invoice_number ?? null;
  const invoiceDateIso = ddmmyyyyToIsoDate(payload.invoice_date);
  let invoiceId: string | null = null;
  let invoiceAlreadyImported = false;

  if (invoiceNumber) {
    // Déduplication globale (fournisseur + n° de facture), PAS par utilisateur :
    // une facture importée depuis un autre compte admin était réimportée en
    // doublon (3 factures LMDW dupliquées le 21/08/2026).
    const { data: existing, error: exErr } = await supabase
      .from("supplier_invoices")
      .select("id")
      .eq("supplier_id", supplierId)
      .eq("invoice_number", invoiceNumber)
      .limit(1);

    if (exErr) throw new Error(exErr.message);

    if (existing && existing.length > 0) {
      invoiceId = existing[0].id as string;
      invoiceAlreadyImported = true;
    }
  }

  // 3. Insert facture si nouvelle
  if (!invoiceId) {
    const invoiceRow: Record<string, unknown> = {
        user_id: userId,
        supplier_id: supplierId,
        supplier_name: normalizedName,
        invoice_number: invoiceNumber,
        invoice_date: invoiceDateIso,
        total_ht: payload.total_ht,
        total_ttc: payload.total_ttc,
        currency: "EUR",
        source_file_name: sourceFileName,
        raw_text: rawText,
        parsed_json: payload,
      };
    if (etabId) invoiceRow.etablissement_id = etabId;
    const { data: invRows, error: invErr } = await supabase
      .from("supplier_invoices")
      .insert(invoiceRow)
      .select("id")
      .limit(1);

    if (invErr) throw new Error(invErr.message);

    invoiceId = (invRows?.[0]?.id as string | undefined) ?? null;
    if (!invoiceId) throw new Error("Insert invoice: id manquant");
  }

  // 4. Insert lignes si absentes
  {
    const { count: linesCount } = await supabase
      .from("supplier_invoice_lines")
      .select("id", { count: "exact", head: true })
      .eq("invoice_id", invoiceId);

    if ((linesCount ?? 0) === 0) {
      const lineInserts = payload.lines.map((l) => ({
        user_id: userId,
        invoice_id: invoiceId,
        supplier_id: supplierId,
        sku: l.sku,
        name: l.name,
        quantity: l.quantity,
        unit: l.unit,
        unit_price: l.unit_price,
        total_price: l.total_price,
        notes: notesWithTax(l.notes, l.tax_rate),
      }));

      if (lineInserts.length) {
        const { error: linesErr } = await supabase.from("supplier_invoice_lines").insert(lineInserts);
        if (linesErr) throw new Error(linesErr.message);
      }
    }
  }

  // 5. Retour précoce pour preview
  if (mode !== "commit") {
    return { supplierId, invoiceId, invoiceAlreadyImported, ingredientsCreated: 0, offersInserted: 0, lignesSansFiche };
  }

  // 6. COMMIT : lookup ingrédients normalisé
  let catQ = supabase
    .from("ingredients")
    .select("category")
    .eq("user_id", userId);
  if (etabId) catQ = catQ.eq("etablissement_id", etabId);
  const { data: catRows, error: catErr } = await catQ.limit(1);

  if (catErr) throw new Error(catErr.message);
  const fallbackCategory = (catRows?.[0]?.category as string | undefined) ?? "autre";

  const statusNote = `import ${normalizedName}${invoiceNumber ? " " + invoiceNumber : ""}${payload.invoice_date ? " " + payload.invoice_date : ""}`.trim();

  let ingredientsCreated = 0;
  let offersInserted = 0;

  // Les lignes de frais (forfait livraison, transport…) ne font ni fiche ni offre
  const allLines = (payload.lines ?? []).filter((l) => (l.name ?? "").trim().length > 0 && !estLigneDeFrais(l.name));
  const lines = filterLine ? allLines.filter(filterLine) : allLines;

  if (lines.length) {
    const skus = Array.from(
      new Set(lines.map((l) => (l.sku ?? "").trim()).filter((s) => s.length > 0))
    );
    const names = Array.from(
      new Set(lines.map((l) => (l.name ?? "").trim()).filter((s) => s.length > 0))
    );

    // Le même fournisseur existe une fois par établissement (Mael Bello / Mael Piccola) :
    // une référence article vaut pour toutes ses lignes. Et les fiches appartiennent à
    // plusieurs utilisateurs (Paul, Pierre, import auto) : NE PAS filtrer par user_id,
    // sinon l'import recrée des doublons de fiches déjà existantes.
    // Logique partagée avec l'écran « Lignes en attente » (rapprochement.ts).
    const supplierAliasIds = await aliasFournisseur(supabase, supplierId, supplierName);
    const idx = await chargerIndexFiches(supabase, supplierId, supplierAliasIds, skus);
    const { skuToIngId, nameToIngId, normalizedToIngId } = idx;

    // Fiches séparées par restaurant (26/11/2026) : une ligne qui retrouve une fiche de l'AUTRE restaurant
    // reçoit sa propre copie de ce côté (même fiche, fournisseur de cet établissement), au lieu de partager.
    if (etabImport) {
      const trouves = new Set<string>();
      for (const l of lines) { const id = trouverFiche(idx, (l.sku ?? "").trim(), (l.name ?? "").trim().toUpperCase()); if (id) trouves.add(id); }
      const ids = [...trouves];
      const remplacer = new Map<string, string>();
      for (let i = 0; i < ids.length; i += 200) {
        const { data: rows, error: eEt } = await supabase.from("ingredients").select("id, establishments").in("id", ids.slice(i, i + 200));
        if (eEt) throw new Error(eEt.message);
        for (const r of (rows ?? []) as { id: string; establishments: string[] | null }[]) {
          if (!r.establishments || r.establishments.length === 0 || r.establishments.includes(etabImport)) continue;
          const { data: copie, error: eCp } = await supabase.rpc("copier_produit_vers", { p_id: r.id, p_cle: etabImport });
          if (eCp) throw new Error(`Copie de la fiche pour ce restaurant : ${eCp.message}`);
          if (copie && copie !== r.id) remplacer.set(r.id, copie as string);
        }
      }
      if (remplacer.size) {
        for (const m of [idx.skuToIngId, idx.nameToIngId, idx.normalizedToIngId, idx.baseNameToIngId]) {
          for (const [k, v] of m) { const n = remplacer.get(v); if (n) m.set(k, n); }
        }
        for (const [ancien, nouveau] of remplacer) { const refs = idx.refsParFiche.get(ancien); if (refs) idx.refsParFiche.set(nouveau, refs); }
      }
    }

    // 7. Création des ingrédients manquants
    const toCreate: Array<Record<string, unknown>> = [];
    for (const l of lines) {
      const sku = (l.sku ?? "").trim();
      const nm = (l.name ?? "").trim().toUpperCase();
      if (!nm) continue;

      const already = trouverFiche(idx, sku, nm) != null;
      // Produit abandonné (référence ignorée depuis « Lignes en attente ») : ni fiche ni attente
      if (!already && idx.ignorees.has(cleReference(sku, nm))) continue;
      if (already) continue;
      if (!creerFiches) { lignesSansFiche.push(`${sku ? sku + " " : ""}${nm}`); continue; }

      const cat = (l.category ?? detectCategoryFromName(nm) ?? fallbackCategory) as Category;

      // piece_volume_ml : valeur parsée, ou 750ml par défaut pour les boissons/alcools
      let pieceVolumeMl: number | null = l.piece_volume_ml ?? null;
      if (pieceVolumeMl == null && l.unit === "pc" && (cat === "vins" || cat === "spiritueux" || cat === "biere" || cat === "liqueurs" || cat === "soft")) {
        pieceVolumeMl = 750;
      }

      const allergens = detectAllergensFromName(nm);

      // piece_weight_g : valeur parsée si unité pièce et pas de volume détecté
      let pieceWeightG: number | null = null;
      if (l.unit === "pc" && pieceVolumeMl == null) {
        pieceWeightG = l.piece_weight_g ?? extractWeightGFromName(nm);
      }

      // storage_zone : auto-détection basée sur la catégorie
      let storageZone: string | null = null;
      if (cat === "cremerie_fromage" || cat === "maree" || cat === "charcuterie_viande" || cat === "legumes_herbes" || cat === "fruit") {
        storageZone = "FRIGO";
      } else if (cat === "vins") {
        storageZone = "CAVE A VIN";
      } else if (cat === "spiritueux" || cat === "liqueurs") {
        storageZone = "BAR";
      } else if (cat === "soft" || cat === "biere" || cat === "cafeteria" || cat === "sirops") {
        storageZone = "BAR";
      }

      const ingRow: Record<string, unknown> = {
        user_id: userId,
        name: nm,
        import_name: nm, // clé stable pour les futurs imports — ne jamais modifier auto
        category: cat,
        allergens: allergens.length ? allergens : null,
        is_active: true,
        default_unit: defaultUnit,
        supplier: normalizedName,
        supplier_id: supplierId,
        default_supplier_id: supplierId,
        supplier_sku: sku || null,
        status: "to_check",
        status_note: statusNote,
        piece_volume_ml: pieceVolumeMl,
        piece_weight_g: pieceWeightG,
        storage_zone: storageZone,
      };
      if (etabId) ingRow.etablissement_id = etabId;
      // La fiche appartient à l'établissement qui importe (les deux seulement si l'import ne le précise pas)
      ingRow.establishments = etabsFiche;
      if (usageDefaut) { ingRow.usage = usageDefaut; ingRow.rayon_epicerie = devinerRayonEpicerie({ category: cat, name: nm }); }
      toCreate.push(ingRow);
    }

    if (toCreate.length) {
      let created = 0;
      for (const row of toCreate) {
        const ins = await supabase.from("ingredients").insert(row).select("id").single();
        if (!ins.error) {
          created++;
          changements.push({ type: "nouveau", nom: String(row.name ?? ""), ingredient_id: (ins.data as { id: string } | null)?.id ?? null });
        } else if ((ins.error as { code?: string }).code !== "23505") {
          throw new Error(ins.error.message);
        } else {
          // skip duplicate
        }
      }
      ingredientsCreated = created;
    }

    // 8. Re-fetch maps après création
    if (skus.length) {
      const skuQ2 = supabase
        .from("ingredients")
        .select("id,supplier_sku,is_active,supplier_id")
        .in("supplier_id", supplierAliasIds)
        .in("supplier_sku", skus)
        .contains("establishments", etabsFiche.length === 1 ? etabsFiche : []);
      const { data: bySku2, error: eSku2 } = await skuQ2;

      if (eSku2) throw new Error(eSku2.message);
      const rows2 = ((bySku2 ?? []) as Array<{ id: string; supplier_sku: string | null; is_active: boolean; supplier_id: string }>)
        .sort((a, b) => Number(b.is_active) - Number(a.is_active) || Number(b.supplier_id === supplierId) - Number(a.supplier_id === supplierId));
      for (const r of rows2) {
        const k = String(r.supplier_sku ?? "").trim();
        if (k && !skuToIngId.has(k)) skuToIngId.set(k, r.id);
      }
    }

    // Re-fetch by name — use UPPERCASE names to match what was created in step 7
    const upperNames = names.map(n => n.toUpperCase());
    const allNames = [...new Set([...names, ...upperNames])];
    if (allNames.length) {
      const nameQ2 = supabase
        .from("ingredients")
        .select("id,name,import_name")
        .eq("user_id", userId)
        .in("name", allNames)
        .contains("establishments", etabsFiche.length === 1 ? etabsFiche : []);
      const { data: byName2, error: eName2 } = await nameQ2;

      if (eName2) throw new Error(eName2.message);
      for (const r of (byName2 ?? []) as Array<{ id: string; name: string; import_name: string | null }>) {
        const primary = ((r.import_name ?? r.name) ?? "").trim();
        nameToIngId.set(primary.toLowerCase(), r.id);
        normalizedToIngId.set(normalizeIngredientName(primary), r.id);
      }
    }

    // 9. Construction offres + deactivate anciens + insert nouveaux
    // Un AVOIR (facture à total négatif) ou une ligne négative (reprise, remise)
    // ne crée ni ne remplace jamais une offre : ce n'est pas un prix d'achat.
    const estAvoir = (payload.total_ht ?? 0) < 0 || (payload.total_ttc ?? 0) < 0;
    const lignesPrix = estAvoir || sansOffres ? [] : lines.filter((l) => (l.quantity ?? 0) >= 0 && (l.total_price ?? 0) >= 0 && (l.unit_price ?? 0) > 0);
    const tvaParFiche = new Map<string, number>();
    const offerCandidates = lignesPrix
      .map((l) => {
        const sku = (l.sku ?? "").trim();
        const nm = (l.name ?? "").trim().toUpperCase();
        const ingId = trouverFiche(idx, sku, nm);

        const u = toOfferUnit(l.unit);
        const p = l.unit_price;

        if (!ingId || !u || !(p != null && Number.isFinite(p) && p > 0)) return null;

        // TVA à l'achat de la fiche : le taux de cette ligne, s'il est fiable
        const tva = normaliserTvaAchat(l.tax_rate, normalizedName);
        if (tva != null) tvaParFiche.set(ingId, tva);

        // Detect pack from product name (e.g., "LAIT 1L X6", "BIERE 33CL X24")
        const packInfo = l.name ? extractPackFromName(l.name) : null;
        const _volumeFromName = l.name ? extractVolumeFromName(l.name) : null;
        // Detect unit weight/volume in name (e.g., "1,5KG", "500G", "75CL")
        // Used to detect that a price is per-pack, not per-kg/L
        const weightInName = l.name ? extractWeightFromName(l.name) : null;
        // Ligne vendue au poids réel : la quantité est un poids et le prix est
        // déjà au kilo (ou au litre). Ne jamais le diviser par le poids du
        // libellé (« JAMBON ROSTELLO ~8 KG » à 11,88 €/kg n'est pas 1,485 €/kg).
        //  - Mael : notes « poids variable » / « volume variable », libellé avec « ~ »
        //  - Metro : notes « VAP=… » (vente au poids), quantité = poids pesé
        const prixDejaAuPoids = /variable|\bVAP\b/i.test(l.notes ?? "") || /~/.test(l.name ?? "");

        const offerRow: Record<string, unknown> = {
          user_id: userId,
          ingredient_id: ingId,
          supplier_id: supplierId,
          supplier_sku: l.sku,
          supplier_label: l.name,
          currency: "EUR",
          is_active: true,
          density_kg_per_l: null,
          establishment: etabImport ?? "both",
        };

        if (packInfo && packInfo.count > 1 && l.total_price && l.total_price > 0 && !prixDejaAuPoids) {
          // Pack detected — use pack_composed or pack_simple
          offerRow.price_kind = "pack_composed";
          offerRow.pack_price = p * (l.quantity ?? 1) > l.total_price ? l.total_price / (l.quantity ?? 1) : p;
          offerRow.price = offerRow.pack_price;
          offerRow.pack_count = packInfo.count;
          offerRow.unit_price = (offerRow.pack_price as number) / packInfo.count;
          if (packInfo.eachQty != null && packInfo.eachUnit) {
            offerRow.pack_each_qty = packInfo.eachQty;
            offerRow.pack_each_unit = packInfo.eachUnit === "cl" || packInfo.eachUnit === "ml" || packInfo.eachUnit === "l" ? "l" : "kg";
          } else {
            offerRow.pack_each_unit = "pc";
          }
          offerRow.piece_weight_g = l.piece_weight_g ?? null;
        } else if (weightInName && weightInName.totalQty !== 1 && u === weightInName.unit && !prixDejaAuPoids) {
          // Weight/volume detected in product name AND matches the offer unit
          // e.g. "HACHE VR 1,5KG" with unit="kg" → price is per barquette (1.5kg), not per kg
          // Create pack_simple so the unit price is correctly derived.
          // Exclu : poids variable (Mael « 8 kg~ », Metro VAP) — le prix est DÉJÀ au kilo.
          offerRow.price_kind = "pack_simple";
          offerRow.pack_price = p;
          offerRow.pack_total_qty = weightInName.totalQty;
          offerRow.pack_unit = weightInName.unit;
          offerRow.unit_price = p / weightInName.totalQty;
          offerRow.unit = weightInName.unit;
          offerRow.price = p;
          offerRow.piece_weight_g = l.piece_weight_g ?? null;
        } else {
          // Standard unit pricing
          offerRow.price_kind = "unit";
          offerRow.unit = u;
          offerRow.unit_price = p;
          offerRow.price = p;
          offerRow.piece_weight_g = l.unit === "pc" ? (l.piece_weight_g ?? null) : null;
        }

        // piece_volume_ml belongs on ingredients table, not supplier_offers
        delete offerRow.piece_volume_ml;
        if (etabId) offerRow.etablissement_id = etabId;
        return offerRow;
      })
      .filter(Boolean) as Array<Record<string, unknown>>;

    const offerByIngredient = new Map<string, Record<string, unknown>>();
    // TVA à l'achat des fiches facturées (05/12/2026) : par taux, sans toucher à une valeur saisie à la main
    for (const taux of new Set(tvaParFiche.values())) {
      const ids = [...tvaParFiche.entries()].filter(([, t]) => t === taux).map(([id]) => id);
      for (let i = 0; i < ids.length; i += 200) {
        const { error: eTva } = await supabase.from("ingredients").update({ tva_achat: taux, tva_achat_source: "facture" }).in("id", ids.slice(i, i + 200)).or("tva_achat_source.is.null,tva_achat_source.neq.manuel");
        if (eTva) console.error("[import] TVA à l'achat", eTva.message);
      }
    }

    // Fiche désactivée : aucune offre créée ni remplacée (une fiche « Actif = non » ne doit plus porter de prix actif)
    {
      const ids = Array.from(new Set(offerCandidates.map((o) => o.ingredient_id as string).filter(Boolean)));
      const inactifs = new Set<string>();
      for (let i = 0; i < ids.length; i += 200) {
        const { data } = await supabase.from("ingredients").select("id").in("id", ids.slice(i, i + 200)).eq("is_active", false);
        for (const r of data ?? []) inactifs.add(r.id as string);
      }
      if (inactifs.size) { const avant = offerCandidates.length; for (let i = offerCandidates.length - 1; i >= 0; i--) if (inactifs.has(offerCandidates[i].ingredient_id as string)) offerCandidates.splice(i, 1); void avant; }
    }
    for (const o of offerCandidates) {
      offerByIngredient.set(String(o.ingredient_id), o);
    }

    const offerRows = Array.from(offerByIngredient.values());

    if (offerRows.length) {
      // Une facture ancienne ne doit jamais écraser un prix plus récent : on
      // ne remplace l'offre active que si la date de facture est ≥ son valid_from
      // (rattrapage d'historique, import Excel daté du jour, etc.).
      const dateFacture = invoiceDateIso ?? new Date().toISOString().slice(0, 10);
      const candidatIds = Array.from(new Set(offerRows.map((x) => String(x.ingredient_id))));
      const plusRecentes = new Set<string>();
      // Rejouer une facture déjà importée (relance du rapprochement) ne doit pas
      // empiler une offre identique à la même date : même prix, même date → rien.
      const identiques = new Set<string>();
      const candidatParIng = new Map(offerRows.map((x) => [String(x.ingredient_id), x]));
      // Offres actives DU MÊME FOURNISSEUR (Mael Bello / Mael Piccola regroupés). Celles des
      // autres fournisseurs ne sont jamais touchées : Paul achète le poulpe chez Terre Azur ET
      // chez Le Père Billard, les deux prix restent actifs.
      const activesMemeFournisseur: Array<{ id: string; ingredient_id: string; valid_from: string | null; unit_price: number | null; unit: string | null }> = [];
      for (let i = 0; i < candidatIds.length; i += 150) {
        const { data: actives } = await supabase
          .from("supplier_offers").select("id, ingredient_id, valid_from, created_at, price_kind, unit_price, pack_price, unit")
          .in("supplier_id", supplierAliasIds).eq("is_active", true).in("ingredient_id", candidatIds.slice(i, i + 150));
        for (const a of actives ?? []) {
          activesMemeFournisseur.push({ id: String(a.id), ingredient_id: String(a.ingredient_id), valid_from: a.valid_from ? String(a.valid_from).slice(0, 10) : null, unit_price: a.unit_price == null ? null : Number(a.unit_price), unit: (a.unit as string | null) ?? null });
          const vf = String(a.valid_from ?? a.created_at ?? "").slice(0, 10);
          if (seulementManquantes || (vf && (vf > dateFacture || (seulementCombler && vf >= dateFacture)))) plusRecentes.add(String(a.ingredient_id));
          const c = candidatParIng.get(String(a.ingredient_id));
          // Tolérance : un prix repassé par le classeur Excel est arrondi au centime (2,468 → 2,47)
          const meme = (x: unknown, y: unknown) => Math.abs(Number(x ?? 0) - Number(y ?? 0)) < 0.0051;
          if (vf === dateFacture && c && c.price_kind === a.price_kind && meme(c.unit_price, a.unit_price) && meme(c.pack_price, a.pack_price)) identiques.add(String(a.ingredient_id));
        }
      }
      // Baisse de plus de 20 % du prix unitaire (même fournisseur, même unité) : pas appliquée, mise « à valider »
      // (règle Pierre 23/09 : une promo ne doit pas remplacer le prix habituel sans validation).
      const aValider = new Set<string>();
      {
        const actParIng = new Map(activesMemeFournisseur.map((a) => [a.ingredient_id, a]));
        const lignesAValider: Record<string, unknown>[] = [];
        for (const x of offerRows) {
          const ing = String(x.ingredient_id);
          if (plusRecentes.has(ing) || identiques.has(ing)) continue;
          const a = actParIng.get(ing);
          const nouveau = Number(x.unit_price ?? NaN);
          if (!a || a.unit_price == null || a.unit_price <= 0 || !Number.isFinite(nouveau) || nouveau <= 0) continue;
          if ((a.unit ?? null) !== ((x.unit as string | null) ?? null)) continue;
          const ecart = (nouveau / a.unit_price - 1) * 100;
          if (ecart < -20) {
            aValider.add(ing);
            changements.push({ type: "a_valider", nom: String(x.supplier_label ?? ""), ingredient_id: ing, ancien: a.unit_price, nouveau, unite: (x.unit as string | null) ?? null });
            lignesAValider.push({ ingredient_id: ing, supplier_id: supplierId, etablissement_id: etabId ?? null, offre: { ...x, valid_from: (x.valid_from as string | undefined) ?? dateFacture },
              ancien_prix: a.unit_price, nouveau_prix: nouveau, ecart_pct: Math.round(ecart * 10) / 10, unite: (x.unit as string | null) ?? null,
              source: `${normalizedName}${invoiceNumber ? " " + invoiceNumber : ""}${payload.invoice_date ? " du " + payload.invoice_date : ""}` });
          }
        }
        if (lignesAValider.length) {
          // Une même baisse déjà en attente (facture réimportée, ou même prix sur la facture suivante) n'est pas redemandée
          const { data: dejaLa } = await supabase.from("supplier_offers_a_valider").select("id, ingredient_id, nouveau_prix")
            .eq("statut", "a_valider").in("supplier_id", supplierAliasIds).in("ingredient_id", lignesAValider.map((l) => String(l.ingredient_id)));
          const cleAV = (ing: unknown, prixAV: unknown) => `${String(ing)}|${Math.round(Number(prixAV) * 1000)}`;
          const idAV = new Map((dejaLa ?? []).map((r) => [cleAV(r.ingredient_id, r.nouveau_prix), String(r.id)]));
          const nouvelles = lignesAValider.filter((l) => !idAV.has(cleAV(l.ingredient_id, l.nouveau_prix)));
          if (nouvelles.length) {
            const ins = await supabase.from("supplier_offers_a_valider").insert(nouvelles).select("id, ingredient_id, nouveau_prix");
            if (ins.error) throw new Error(ins.error.message);
            for (const r of ins.data ?? []) idAV.set(cleAV(r.ingredient_id, r.nouveau_prix), String(r.id));
            offresAValider += nouvelles.length;
          }
          for (const c of changements) if (c.type === "a_valider" && c.ingredient_id && c.nouveau != null) c.a_valider_id = idAV.get(cleAV(c.ingredient_id, c.nouveau)) ?? null;
        }
      }
      const offerRowsAppliquees: Record<string, unknown>[] = offerRows
        .filter((x) => !plusRecentes.has(String(x.ingredient_id)) && !identiques.has(String(x.ingredient_id)) && !aValider.has(String(x.ingredient_id)))
        .map((x) => ({ ...x, valid_from: (x.valid_from as string | undefined) ?? dateFacture }));
      const ingredientIds = Array.from(new Set(offerRowsAppliquees.map((x) => String(x.ingredient_id))));

      // Clôture de l'offre active du même fournisseur (jamais supprimée : historique des prix).
      // valid_to ne descend jamais sous le valid_from de l'offre fermée.
      const fermer = async (o: { id: string; valid_from: string | null }) => {
        const vt = o.valid_from && o.valid_from > dateFacture ? o.valid_from : dateFacture;
        const d = await supabase.from("supplier_offers").update({ is_active: false, valid_to: vt }).eq("id", o.id).eq("is_active", true);
        if (d.error) throw new Error(d.error.message);
      };
      const aFermer = new Set(ingredientIds);
      // Fermeture groupée (30/10/2026) : une écriture par date de fin au lieu d'une par offre
      const parDateFin = new Map<string, string[]>();
      for (const o of activesMemeFournisseur) {
        if (!aFermer.has(o.ingredient_id)) continue;
        const vt = o.valid_from && o.valid_from > dateFacture ? o.valid_from : dateFacture;
        parDateFin.set(vt, [...(parDateFin.get(vt) ?? []), o.id]);
      }
      for (const [vt, ids] of parDateFin) {
        const d = await supabase.from("supplier_offers").update({ is_active: false, valid_to: vt }).in("id", ids).eq("is_active", true);
        if (d.error) throw new Error(d.error.message);
      }

      for (const row of offerRowsAppliquees) {
        const ingId = String(row.ingredient_id);

        let r = await supabase.from("supplier_offers").insert(row);

        if (r.error && (r.error as { code?: string }).code === "23505") {
          const { data: encore } = await supabase.from("supplier_offers").select("id, valid_from")
            .in("supplier_id", supplierAliasIds).eq("ingredient_id", ingId).eq("is_active", true);
          for (const o of encore ?? []) await fermer({ id: String(o.id), valid_from: o.valid_from ? String(o.valid_from).slice(0, 10) : null });
          r = await supabase.from("supplier_offers").insert(row);
        }

        if (r.error) throw new Error(r.error.message);
        offersInserted += 1;
        {
          const avant = activesMemeFournisseur.find((a) => a.ingredient_id === ingId);
          const nouveau = Number(row.unit_price ?? NaN);
          const nom = String(row.supplier_label ?? "");
          if (!avant || avant.unit_price == null) changements.push({ type: "premier_prix", nom, ingredient_id: ingId, nouveau: Number.isFinite(nouveau) ? nouveau : null, unite: (row.unit as string | null) ?? null });
          else if (Number.isFinite(nouveau) && avant.unit_price > 0 && Math.abs(nouveau / avant.unit_price - 1) >= 0.001) changements.push({ type: "prix", nom, ingredient_id: ingId, ancien: avant.unit_price, nouveau, unite: (row.unit as string | null) ?? null });
        }
      }
    }

    // 10. Ensure all matched ingredients are active and have both establishments
    // Un produit supprimé « en douceur » (désactivé) puis refacturé doit
    // réapparaître : sans ça l'import le voyait « déjà présent » et le
    // laissait invisible (vécu sur une facture Carniato le 25/08/2026).
    {
      const allIngIds = Array.from(offerByIngredient.keys());
      if (allIngIds.length) {
        const { data: reactives } = await supabase
          .from("ingredients")
          .update({ is_active: true })
          .in("id", allIngIds)
          .eq("is_active", false)
          .select("id, name");
        for (const r of (reactives ?? []) as { id: string; name: string }[]) changements.push({ type: "reactive", nom: r.name, ingredient_id: r.id });
        const { data: estabRows } = await supabase
          .from("ingredients")
          .select("id,establishments")
          .in("id", allIngIds);

        for (const row of (estabRows ?? []) as Array<{ id: string; establishments: string[] | null }>) {
          const current: string[] = row.establishments ?? [];
          // Une fiche existante facturée ici est au moins dans cet établissement ; on n'ajoute pas l'autre
          const target = etabsFiche;
          const missing = target.filter((e) => !current.includes(e));
          if (missing.length > 0) {
            await supabase
              .from("ingredients")
              .update({ establishments: [...current, ...missing] })
              .eq("id", row.id);
          }
        }
      }
    }
  }

  // Filet de rattrapage du stock (30/11/2026) : la facture entre en stock si sa commande n'a pas été réceptionnée,
  // et elle est comparée à la commande. Une erreur ici ne doit jamais faire échouer l'import de la facture.
  try { await rattraperFacture(supabase, invoiceId); }
  catch (e) { console.error("[import] rattrapage du stock", invoiceId, e instanceof Error ? e.message : e); }

  return { supplierId, invoiceId, invoiceAlreadyImported, ingredientsCreated, offersInserted, offresAValider, lignesSansFiche, changements };
}
