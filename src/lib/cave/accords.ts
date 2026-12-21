/**
 * Accords mets et vins de la carte (Inverno 27, 21/12/2026) : pour un plat, le vin conseillé au verre et la bouteille
 * pour monter en gamme. Un vin en rupture laisse la place à son remplaçant quand il en a un. Logique pure.
 */
export type TypeAccord = "verre" | "bouteille";
export type PrixCarte = { b?: number; v?: number; d?: number; m?: number };
export type AccordVin = { plat_nom: string; plat_popina_id: string | null; raison: string | null; ordre: number; type?: string | null };
export type VinAccords = {
  id: string; nom: string; couleur: string; pitch: string | null; prix: PrixCarte | null; sur_carte: boolean;
  en_rupture?: boolean | null; remplacant_id?: string | null; accords: AccordVin[];
};
export type Conseil = {
  type: TypeAccord | null;
  vin: { id: string; nom: string; couleur: string; pitch: string | null; prix: PrixCarte | null };
  raison: string | null;
  /** Nom du vin prévu, en rupture, que celui-ci remplace */
  remplace: string | null;
  /** Le vin prévu est en rupture et n'a pas de remplaçant */
  rupture: boolean;
};

/** Les accords des cartes précédentes sont gardés derrière (ordre 10 et plus) */
export const ORDRE_ANCIENNE_CARTE = 10;
export const REGLE_PIZZE = "Pizza rouge, Barbera (Le Querce). Pizza blanche, Arneis (Barivel). Et ça pique, Primitivo (Solu).";

const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
const rang = (t: string | null | undefined) => (t === "verre" ? 0 : t === "bouteille" ? 1 : 2);
const lireType = (t: string | null | undefined): TypeAccord | null => (t === "verre" || t === "bouteille" ? t : null);

/** Le plat d'un accord : la touche de caisse quand elle est reliée, sinon le nom */
export function estLePlat(a: AccordVin, plat: { id?: string | null; nom: string }): boolean {
  return (!!plat.id && a.plat_popina_id === plat.id) || norm(a.plat_nom) === norm(plat.nom);
}

/** Conseils d'un plat : le verre d'abord, puis la bouteille. Rupture : le remplaçant prend la place. */
export function conseilsDuPlat(vins: VinAccords[], plat: { id?: string | null; nom: string }): Conseil[] {
  const parId = new Map(vins.map((v) => [v.id, v]));
  const bruts: { v: VinAccords; a: AccordVin }[] = [];
  for (const v of vins) {
    if (!v.sur_carte) continue;
    for (const a of v.accords) if (a.ordre < ORDRE_ANCIENNE_CARTE && estLePlat(a, plat)) bruts.push({ v, a });
  }
  bruts.sort((x, y) => rang(x.a.type) - rang(y.a.type) || x.a.ordre - y.a.ordre || x.v.nom.localeCompare(y.v.nom, "fr"));
  const vus = new Set<string>();
  const out: Conseil[] = [];
  for (const { v, a } of bruts) {
    const type = lireType(a.type);
    const remplacant = v.en_rupture && v.remplacant_id ? parId.get(v.remplacant_id) : null;
    const sert = remplacant && remplacant.sur_carte && !remplacant.en_rupture ? remplacant : v;
    const cle = `${type ?? ""}|${sert.id}`;
    if (vus.has(cle)) continue;
    vus.add(cle);
    out.push({
      type, vin: { id: sert.id, nom: sert.nom, couleur: sert.couleur, pitch: sert.pitch, prix: sert.prix },
      raison: a.raison, remplace: sert.id !== v.id ? v.nom : null, rupture: !!v.en_rupture && sert.id === v.id,
    });
  }
  return out;
}

/** « 8 € le verre · 26 € le pichet » ou « 37 € la bouteille », selon le conseil */
export function prixDuConseil(c: Conseil): string {
  const p = c.vin.prix ?? {};
  if (c.type === "verre") return [p.v != null ? `${p.v} € le verre` : null, p.d != null ? `${p.d} € le pichet` : null].filter(Boolean).join(" · ");
  if (c.type === "bouteille") return p.b != null ? `${p.b} € la bouteille` : "";
  return [p.v != null ? `${p.v} € le verre` : null, p.b != null ? `${p.b} € la bouteille` : null].filter(Boolean).join(" · ");
}

/** Les plats qu'un vin accompagne (fiche du vin), sans doublon, avec « verre », « bouteille » ou les deux */
export function platsDuVin(v: Pick<VinAccords, "accords">): { plat_nom: string; plat_popina_id: string | null; raison: string | null; types: TypeAccord[] }[] {
  const parPlat = new Map<string, { plat_nom: string; plat_popina_id: string | null; raison: string | null; types: TypeAccord[]; ordre: number }>();
  for (const a of v.accords) {
    if (a.ordre >= ORDRE_ANCIENNE_CARTE) continue;
    const cle = norm(a.plat_nom);
    const l = parPlat.get(cle) ?? { plat_nom: a.plat_nom, plat_popina_id: a.plat_popina_id, raison: a.raison, types: [], ordre: a.ordre };
    const t = lireType(a.type);
    if (t && !l.types.includes(t)) l.types.push(t);
    parPlat.set(cle, l);
  }
  return [...parPlat.values()].sort((a, b) => a.plat_nom.localeCompare(b.plat_nom, "fr")).map(({ ordre, ...l }) => { void ordre; return { ...l, types: l.types.sort((x, y) => rang(x) - rang(y)) }; });
}

/** Vins servis au verre : ceux de la carte qui ont un prix au verre, le remplaçant d'un vin en rupture signalé */
export function vinsAuVerre(vins: VinAccords[]): { vin: VinAccords; statut: string }[] {
  const parId = new Map(vins.map((v) => [v.id, v]));
  const remplace = new Map<string, string>();
  for (const v of vins) if (v.sur_carte && v.en_rupture && v.remplacant_id) remplace.set(v.remplacant_id, v.nom);
  return vins.filter((v) => v.sur_carte && v.prix?.v != null)
    .sort((a, b) => a.couleur.localeCompare(b.couleur) || a.nom.localeCompare(b.nom, "fr"))
    .map((vin) => ({
      vin,
      statut: vin.en_rupture ? `En rupture${vin.remplacant_id && parId.get(vin.remplacant_id) ? `, remplacé par ${parId.get(vin.remplacant_id)!.nom}` : ""}`
        : remplace.has(vin.id) ? `Remplace ${remplace.get(vin.id)}` : "",
    }));
}
