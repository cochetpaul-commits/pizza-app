/**
 * Grille de tarification des vins (08/12/2026, carte Hiver 27).
 * Coefficient dégressif par points d'ancrage (achat HT → prix carte TTC), interpolation linéaire entre deux points.
 * Les valeurs par défaut ci-dessous sont celles de la grille validée ; un réglage « grille_vins » dans
 * etablissement_params les remplace, sans toucher au code.
 */
export type GrilleVins = {
  /** [achat HT, prix carte TTC] pour une bouteille de 75 cl, par achat croissant */
  ancres: [number, number][];
  /** Prix plancher TTC de la bouteille 75 cl */
  plancher: number;
  /** Verre : contenance en cl, majoration par rapport au prix de la bouteille au prorata, prix minimum */
  verreCl: number;
  verreCoef: number;
  verreMin: number;
  /** Pichet 50 cl : part du prix de la bouteille 75 cl */
  pichetCoef: number;
  /** Écart signalé entre prix carte et prix conseillé (0,10 = 10 %) */
  ecartMax: number;
  /** Âge au delà duquel un prix d'achat est signalé comme ancien */
  achatPerimeMois: number;
};

export const GRILLE_VINS_DEFAUT: GrilleVins = {
  ancres: [[0, 0], [5, 24], [7, 32], [10, 38], [15, 46], [20, 56], [30, 74], [50, 110], [80, 150], [100, 180], [150, 250], [300, 450], [400, 583]],
  plancher: 30,
  verreCl: 12.5,
  verreCoef: 1.35,
  verreMin: 6,
  pichetCoef: 0.7,
  ecartMax: 0.1,
  achatPerimeMois: 6,
};

export const CLE_GRILLE_VINS = "grille_vins";

const nombre = (x: unknown): number | null => (typeof x === "number" && Number.isFinite(x) ? x : null);

/** Réglage enregistré → grille complète : ce qui manque ou est invalide reprend la valeur par défaut */
export function lireGrille(valeur: unknown): GrilleVins {
  const v = (valeur && typeof valeur === "object" ? valeur : {}) as Partial<Record<keyof GrilleVins, unknown>>;
  const ancres = Array.isArray(v.ancres)
    ? (v.ancres as unknown[]).map((p) => (Array.isArray(p) && nombre(p[0]) != null && nombre(p[1]) != null ? [p[0], p[1]] as [number, number] : null)).filter((p): p is [number, number] => !!p).sort((a, b) => a[0] - b[0])
    : [];
  const d = GRILLE_VINS_DEFAUT;
  const pos = (x: unknown, defaut: number) => { const n = nombre(x); return n != null && n > 0 ? n : defaut; };
  return {
    ancres: ancres.length >= 2 ? ancres : d.ancres,
    plancher: nombre(v.plancher) ?? d.plancher,
    verreCl: pos(v.verreCl, d.verreCl),
    verreCoef: pos(v.verreCoef, d.verreCoef),
    verreMin: nombre(v.verreMin) ?? d.verreMin,
    pichetCoef: pos(v.pichetCoef, d.pichetCoef),
    ecartMax: pos(v.ecartMax, d.ecartMax),
    achatPerimeMois: pos(v.achatPerimeMois, d.achatPerimeMois),
  };
}

/** Prix carte non arrondi d'une bouteille de 75 cl ; au delà du dernier point, la dernière pente continue */
function interpoler(achat: number, ancres: [number, number][]): number {
  let i = ancres.findIndex((p) => p[0] >= achat);
  if (i === -1) i = ancres.length - 1;
  if (i === 0) i = 1;
  const [x0, y0] = ancres[i - 1], [x1, y1] = ancres[i];
  return x1 === x0 ? y1 : y0 + ((y1 - y0) * (achat - x0)) / (x1 - x0);
}

/**
 * Prix carte TTC conseillé de la bouteille, arrondi à l'euro.
 * Autre format que 75 cl : le prix d'achat est ramené à l'équivalent 75 cl, la grille appliquée (plancher compris),
 * puis le prix ramené au format réel.
 */
export function prixBouteille(achatHt: number, formatMl = 750, g: GrilleVins = GRILLE_VINS_DEFAUT): number | null {
  if (!(achatHt > 0) || !(formatMl > 0)) return null;
  const ratio = formatMl / 750;
  return Math.round(Math.max(g.plancher, interpoler(achatHt / ratio, g.ancres)) * ratio);
}

/** Verre : prix de la bouteille au prorata du nombre de verres (6 dans 75 cl, 4 dans 50 cl), majoré, avec un minimum */
export function prixVerre(bouteille: number, formatMl = 750, g: GrilleVins = GRILLE_VINS_DEFAUT): number {
  const verres = formatMl / 10 / g.verreCl;
  return Math.max(g.verreMin, Math.round((bouteille / verres) * g.verreCoef));
}

/** Pichet 50 cl, à partir du prix de la bouteille 75 cl */
export function prixPichet(bouteille75: number, g: GrilleVins = GRILLE_VINS_DEFAUT): number {
  return Math.round(bouteille75 * g.pichetCoef);
}

/** Les quatre prix d'un vin : verre, pichet 50 cl (« d »), bouteille, magnum */
export type PrixVin = { b?: number; v?: number; d?: number; m?: number };
export type CodeAlerteTarif = "sans_achat" | "achat_ancien" | "ecart" | "hors_prix_fixe";
export type TarifVin = {
  achat_ht: number | null;
  /** Date du dernier prix d'achat connu (AAAA-MM-JJ), null si inconnue */
  achat_date: string | null;
  format_ml: number;
  /** Prix conseillés par la grille ; null sans prix d'achat. Le pichet n'existe que pour une bouteille de 75 cl. */
  suggere: PrixVin | null;
  /** Prix fixés à la main : ils priment sur la grille */
  fixe: PrixVin | null;
  /** Écart du prix carte au prix conseillé, par format, en fraction (0,12 = carte 12 % au dessus) ; seulement au delà du seuil */
  ecarts: PrixVin;
  alertes: CodeAlerteTarif[];
};

const FORMATS = ["b", "v", "d", "m"] as const;

/** Nombre de mois entiers entre deux dates AAAA-MM-JJ */
export function moisEntre(debut: string, fin: string): number {
  const [a1, m1, j1] = debut.slice(0, 10).split("-").map(Number), [a2, m2, j2] = fin.slice(0, 10).split("-").map(Number);
  return (a2 - a1) * 12 + (m2 - m1) - (j2 < j1 ? 1 : 0);
}

/**
 * Tarif d'un vin : prix conseillés, prix fixés, et ce qui est à revoir.
 * - sans_achat : pas de prix d'achat, donc pas de prix conseillé
 * - achat_ancien : le dernier prix d'achat date de plus de six mois
 * - ecart : un prix carte s'éloigne de plus de 10 % du prix conseillé (format sans prix fixé)
 * - hors_prix_fixe : un prix carte diffère du prix fixé à la main
 */
export function analyserTarif(e: { achatHt: number | null; achatDate: string | null; formatMl: number | null; carte: PrixVin | null; fixe: PrixVin | null; aujourdhui: string }, g: GrilleVins = GRILLE_VINS_DEFAUT): TarifVin {
  const format = e.formatMl && e.formatMl > 0 ? e.formatMl : 750;
  const achat = e.achatHt != null && e.achatHt > 0 ? e.achatHt : null;
  const fixe = e.fixe && FORMATS.some((k) => e.fixe![k] != null) ? e.fixe : null;
  let suggere: PrixVin | null = null;
  if (achat != null) {
    const b = prixBouteille(achat, format, g)!;
    suggere = { b, v: prixVerre(b, format, g) };
    if (format === 750) suggere.d = prixPichet(b, g);
  }
  const alertes: CodeAlerteTarif[] = [];
  const ecarts: PrixVin = {};
  if (achat == null) alertes.push("sans_achat");
  else if (e.achatDate && moisEntre(e.achatDate, e.aujourdhui) >= g.achatPerimeMois) alertes.push("achat_ancien");
  let horsFixe = false;
  for (const k of FORMATS) {
    const carte = e.carte?.[k];
    if (carte == null) continue;
    if (fixe?.[k] != null) { if (fixe[k] !== carte) horsFixe = true; continue; }
    const s = suggere?.[k];
    if (s == null || s <= 0) continue;
    const ecart = (carte - s) / s;
    if (Math.abs(ecart) > g.ecartMax + 1e-9) ecarts[k] = Math.round(ecart * 1000) / 1000;
  }
  if (Object.keys(ecarts).length) alertes.push("ecart");
  if (horsFixe) alertes.push("hors_prix_fixe");
  return { achat_ht: achat, achat_date: e.achatDate, format_ml: format, suggere, fixe, ecarts, alertes };
}

/** Prix d'achat HT d'une bouteille d'après une offre fournisseur : prix à la pièce, ou prix du carton divisé par le nombre de bouteilles */
export function prixBouteilleOffre(o: { price_kind?: string | null; unit?: string | null; unit_price?: number | string | null; pack_price?: number | string | null; pack_count?: number | string | null; price?: number | string | null }): number | null {
  const n = (x: unknown) => { const v = Number(x); return Number.isFinite(v) && v > 0 ? v : null; };
  const unite = String(o.unit ?? "").toLowerCase();
  if (o.price_kind === "pack_composed" || (n(o.pack_count) && n(o.pack_price))) {
    const colis = n(o.pack_price) ?? n(o.price), nb = n(o.pack_count);
    return colis && nb ? Math.round((colis / nb) * 100) / 100 : null;
  }
  if (unite && !["pc", "pcs", "piece", "pièce", "bouteille", "btl"].includes(unite)) return null;
  const u = n(o.unit_price) ?? n(o.price);
  return u ? Math.round(u * 100) / 100 : null;
}
