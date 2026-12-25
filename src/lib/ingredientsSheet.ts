import { CATEGORIES, CAT_LABELS, type Category } from "@/types/ingredients";

/**
 * Feuille Excel « base produits » : une ligne par produit, une colonne par
 * paramètre. Sert à l'export (tri / correction dans Excel) et à la
 * réimportation. Les en-têtes sont la clé : ne pas les renommer.
 */
export const SHEET_PRODUITS = "Produits";
export const SHEET_LISTES = "Listes";

export const UNITES_BASE = ["g", "kg", "l", "pc"] as const;
export const OUI = "oui", NON = "non";

/** Colonnes dans l'ordre du fichier. `edit:false` = information, ignorée à l'import. */
export const COLS = [
  { key: "id", header: "ID (ne pas modifier)", edit: false },
  { key: "name", header: "Nom", edit: true },
  { key: "is_active", header: "Actif (oui/non)", edit: true },
  { key: "establishments", header: "Établissements (Bello Mio / Piccola Mia / les deux)", edit: true },
  { key: "achete_chez", header: "Acheté chez (info)", edit: false },
  { key: "category", header: "Catégorie", edit: true },
  { key: "sub_category", header: "Sous-catégorie", edit: true },
  { key: "fournisseur", header: "Fournisseur (info)", edit: false },
  { key: "prix_base", header: "Base de prix (kg / L / pièce)", edit: true },
  { key: "prix_unitaire", header: "Prix HT par kg, L ou pièce", edit: true },
  { key: "prix_nb", header: "Nb de kg / L / pièces par conditionnement (prix)", edit: true },
  { key: "prix_cond", header: "Prix HT du conditionnement", edit: true },
  { key: "prix_kg", header: "Prix au kg / L (info)", edit: false },
  { key: "supplier_sku", header: "Réf. fournisseur", edit: true },
  { key: "prix_date", header: "Date du prix (AAAA-MM-JJ)", edit: true },
  { key: "order_unit_label", header: "Conditionnement de commande", edit: true },
  { key: "order_quantity", header: "Qté par conditionnement", edit: true },
  { key: "order_element", header: "Élément du conditionnement", edit: true },
  { key: "order_element_permis", header: "Commande à l'élément (oui/non)", edit: true },
  { key: "default_unit", header: "Unité de base (g/kg/l/pc)", edit: true },
  { key: "piece_weight_g", header: "Poids d'une pièce (g)", edit: true },
  { key: "piece_volume_ml", header: "Volume d'une pièce (ml)", edit: true },
  { key: "density_g_per_ml", header: "Densité (g/ml)", edit: true },
  // Zones PAR ÉTABLISSEMENT : l'export ne sort que les colonnes du périmètre choisi (les deux en périmètre « Les deux »),
  // l'import écrit chaque colonne dans son établissement. Les en-têtes génériques (anciens fichiers) vont dans l'établissement de l'import.
  { key: "storage_zone_bm", header: "Zone de stockage Bello Mio", edit: true },
  { key: "storage_zone_2_bm", header: "Zone 2 Bello Mio", edit: true },
  { key: "storage_zone_pm", header: "Zone de stockage Piccola Mia", edit: true },
  { key: "storage_zone_2_pm", header: "Zone 2 Piccola Mia", edit: true },
  { key: "storage_zone", header: "Zone de stockage", edit: true },
  { key: "storage_zone_2", header: "Zone de stockage 2", edit: true },
  { key: "stock_min", header: "Stock mini", edit: true },
  { key: "stock_objectif", header: "Stock objectif", edit: true },
  { key: "stock_max", header: "Stock maxi", edit: true },
  { key: "favori_commande", header: "Favori commande (oui/non)", edit: true },
  { key: "status", header: "Statut (à vérifier / validé)", edit: true },
  { key: "allergens", header: "Allergènes (séparés par ;)", edit: true },
  { key: "popina_name", header: "Nom Popina", edit: true },
  { key: "import_name", header: "Libellé facture (info)", edit: false },
] as const;

export type ColKey = (typeof COLS)[number]["key"];
export const EDITABLE: ColKey[] = COLS.filter((c) => c.edit).map((c) => c.key);
export const HEADER_TO_KEY: Record<string, ColKey> = Object.fromEntries(COLS.map((c) => [c.header.trim().toLowerCase(), c.key])) as Record<string, ColKey>;

export const ETAB_LABEL: Record<string, string> = { bellomio: "Bello Mio", piccola: "Piccola Mia" };
export const CATEGORY_HELP = CATEGORIES.map((c) => `${c} = ${CAT_LABELS[c as Category] ?? c}`);

/* ── conversions cellule ⇄ base ── */
export const boolOut = (b: unknown) => (b ? OUI : NON);
export function boolIn(v: unknown): boolean | undefined {
  const s = String(v ?? "").trim().toLowerCase();
  if (!s) return undefined;
  if (["oui", "o", "yes", "y", "1", "true", "vrai", "x"].includes(s)) return true;
  if (["non", "n", "no", "0", "false", "faux"].includes(s)) return false;
  return undefined;
}
export function numIn(v: unknown): number | null | "invalide" {
  if (v === null || v === undefined) return null;
  const s = String(v).trim().replace(/\s/g, "").replace(",", ".").replace(/€|kg|g|l|ml/gi, "");
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : "invalide";
}
export function estabsOut(arr: unknown): string {
  const a = Array.isArray(arr) ? (arr as string[]) : [];
  if (!a.length) return "";
  return a.map((e) => ETAB_LABEL[e] ?? e).join(" ; ");
}
export function estabsIn(v: unknown): string[] | undefined | "invalide" {
  const s = String(v ?? "").trim().toLowerCase();
  if (!s) return undefined;
  const out = new Set<string>();
  if (/deux|tous|both|all/.test(s)) { out.add("bellomio"); out.add("piccola"); }
  if (/bello/.test(s)) out.add("bellomio");
  if (/piccola/.test(s)) out.add("piccola");
  if (!out.size) return "invalide";
  return [...out].sort();
}
export function allergensOut(v: unknown): string {
  try {
    const arr = typeof v === "string" ? JSON.parse(v) : v;
    // Liste vide enregistrée = « vérifié, aucun allergène » : on l'écrit en toutes lettres pour qu'elle survive à la réimportation
    return Array.isArray(arr) ? (arr.length ? arr.join(" ; ") : "aucun") : "";
  } catch { return typeof v === "string" ? v : ""; }
}
export function allergensIn(v: unknown): string | null {
  const s = String(v ?? "").trim();
  if (!s) return null;
  if (/^aucun$/i.test(s)) return "[]";
  const arr = s.split(/[;,/|]/).map((x) => x.trim()).filter(Boolean);
  return JSON.stringify(arr);
}
export function statusOut(s: unknown): string { return s === "validated" ? "validé" : "à vérifier"; }
export function statusIn(v: unknown): "validated" | "to_check" | undefined | "invalide" {
  const s = String(v ?? "").trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
  if (!s) return undefined;
  if (/^valid/.test(s) || s === "ok") return "validated";
  if (/verif|check|controle/.test(s)) return "to_check";
  return "invalide";
}
export const norm = (s: unknown) => String(s ?? "").trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");

/* ── Prix : lecture de l'offre active (même logique que la fiche produit) ── */
export type PrixBase = "kg" | "L" | "pièce";
export type PrixInfo = { base: PrixBase | null; unitaire: number | null; nb: number | null; cond: number | null; sku?: string | null; date?: string | null };
/** Date Excel (nombre de jours depuis 1899-12-30) ou texte → AAAA-MM-JJ */
export function dateIn(v: unknown): string | null | "invalide" {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") { const d = new Date(Math.round((v - 25569) * 86400 * 1000)); return isNaN(d.getTime()) ? "invalide" : d.toISOString().slice(0, 10); }
  const s = String(v).trim();
  let m = s.match(/^(\d{4})-(\d{2})-(\d{2})/); if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/); if (m) return `${m[3]}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  return "invalide";
}
const r2 = (n: number) => Math.round(n * 100) / 100;
export function prixDepuisOffre(o: Record<string, unknown> | undefined | null, ing: Record<string, unknown>): PrixInfo {
  const vide: PrixInfo = { base: null, unitaire: null, nb: null, cond: null };
  if (!o) {
    // Ancien modèle : prix porté par le produit
    const pp = Number(ing.purchase_price) || 0, pu = Number(ing.purchase_unit) || 1, pul = String(ing.purchase_unit_label ?? "").toLowerCase();
    if (!(pp > 0)) return vide;
    const base: PrixBase = pul === "kg" ? "kg" : pul === "l" || pul === "litre" ? "L" : "pièce";
    return { base, unitaire: r2(pp / pu), nb: null, cond: null };
  }
  const kind = String(o.price_kind ?? "");
  const unit = String(o.unit ?? o.pack_unit ?? "").toLowerCase();
  const meta = { sku: (o.supplier_sku as string | null) ?? null, date: o.valid_from ? String(o.valid_from).slice(0, 10) : o.created_at ? String(o.created_at).slice(0, 10) : null };
  const toBase = (u: string): PrixBase => (u === "kg" || u === "g" ? "kg" : u === "l" || u === "ml" ? "L" : "pièce");
  if (kind === "unit") {
    const up = Number(o.unit_price) || 0;
    return { base: toBase(unit), unitaire: up > 0 ? r2(unit === "g" ? up * 1000 : unit === "ml" ? up * 1000 : up) : null, nb: null, cond: null, ...meta };
  }
  if (kind === "pack_simple") {
    const pp = Number(o.pack_price) || 0, tq = Number(o.pack_total_qty) || 0;
    const base = toBase(String(o.pack_unit ?? unit));
    return { base, unitaire: pp > 0 && tq > 0 ? r2(pp / tq) : null, nb: tq || null, cond: pp || null, ...meta };
  }
  if (kind === "pack_composed") {
    const pp = Number(o.pack_price) || 0, pc = Number(o.pack_count) || 0, eq = Number(o.pack_each_qty) || 0, eu = String(o.pack_each_unit ?? "pc").toLowerCase();
    if (eq > 0 && (eu === "kg" || eu === "g" || eu === "l" || eu === "ml")) {
      const total = pc * eq * (eu === "g" || eu === "ml" ? 0.001 : 1);
      return { base: toBase(eu), unitaire: pp > 0 && total > 0 ? r2(pp / total) : null, nb: total || null, cond: pp || null, ...meta };
    }
    return { base: "pièce", unitaire: pp > 0 && pc > 0 ? r2(pp / pc) : null, nb: pc || null, cond: pp || null, ...meta };
  }
  return vide;
}
export function prixBaseIn(v: unknown): PrixBase | undefined | "invalide" {
  const s = norm(v);
  if (!s) return undefined;
  if (s === "kg" || s === "kilo" || s === "kilos") return "kg";
  if (s === "l" || s === "litre" || s === "litres") return "L";
  if (/^(piece|pieces|pc|pcs|bouteille|bouteilles|unite|unites|btl)$/.test(s)) return "pièce";
  return "invalide";
}
