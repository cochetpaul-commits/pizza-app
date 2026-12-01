import { AUTRES_MODES_POPINA, type SaisieCloture } from "@/lib/cloture";

/**
 * Récap mensuel des clôtures (01/12/2026, demande de Paul) : le « Z du mois », à imprimer au format ticket
 * et à agrafer aux rapports journaliers. Logique pure : additionne les clôtures du mois telles qu'elles ont été
 * saisies (écran Popina, Z du TPE, tiroir), sans rien recalculer.
 */
export type ClotureDuMois = {
  jour: string;
  statut: string;
  saisie: Pick<SaisieCloture, "z" | "popina"> | null;
  /** Autres paiements lus sur le Z Popina par le contrôle de nuit ; à défaut, ceux saisis à la clôture */
  autres?: { nom: string; montant: number }[] | null;
  pourboires_paie: number | null;
  pourboires_especes: number | null;
  resultat: { enveloppe?: number | null; ecartTiroir?: number | null; residu?: number | null } | null;
  corrections?: number;
};

export type JourRecap = { jour: string; validee: boolean; encaisse: number; especes: number; carte: number; pourboires: number; ecartTiroir: number | null };

export type RecapMois = {
  mois: string;
  jours: JourRecap[];
  nbJours: number; nbNonValidees: number;
  modes: { libelle: string; montant: number }[];
  totalEncaisse: number;
  tpe: { total: number; amex: number; conecs: number; pourboires: number };
  pourboires: { carte: number; especes: number; total: number };
  enveloppes: number;
  tiroir: { ecartCumule: number; joursAvecEcart: number };
  joursAvecCorrection: number;
};

const r2 = (n: number) => Math.round(n * 100) / 100;
const v = (n: number | null | undefined) => (n == null || !Number.isFinite(Number(n)) ? 0 : Number(n));

export function autresDuJour(c: ClotureDuMois): { nom: string; montant: number }[] {
  if (c.autres?.length) return c.autres.filter((a) => Math.abs(v(a.montant)) > 0.005).map((a) => ({ nom: a.nom, montant: v(a.montant) }));
  const p = c.saisie?.popina;
  if (!p) return [];
  return AUTRES_MODES_POPINA.filter((m) => Math.abs(v(p[m.cle])) > 0.005).map((m) => ({ nom: m.libelle, montant: v(p[m.cle]) }));
}

export function resumerMois(mois: string, clotures: ClotureDuMois[]): RecapMois {
  const tries = [...clotures].filter((c) => c.jour.startsWith(mois)).sort((a, b) => a.jour.localeCompare(b.jour));
  const somme = { especes: 0, cb: 0, amex: 0, conecs: 0 };
  const autres = new Map<string, number>();
  const tpe = { total: 0, amex: 0, conecs: 0, pourboires: 0 };
  let carte = 0, especesPb = 0, enveloppes = 0, ecartCumule = 0, joursAvecEcart = 0, joursAvecCorrection = 0;
  const jours: JourRecap[] = tries.map((c) => {
    const p = c.saisie?.popina, z = c.saisie?.z;
    const a = autresDuJour(c);
    for (const x of a) autres.set(x.nom, (autres.get(x.nom) ?? 0) + x.montant);
    somme.especes += v(p?.especes); somme.cb += v(p?.cb); somme.amex += v(p?.amex); somme.conecs += v(p?.conecs);
    // Le Z du terminal carte ; les titres-restaurant (Conecs) ont leur propre rapport
    tpe.total += v(z?.total); tpe.amex += v(z?.amex); tpe.conecs += v(z?.conecs); tpe.pourboires += v(z?.pourboires) + v(z?.conecsPourboires);
    carte += v(c.pourboires_paie); especesPb += v(c.pourboires_especes); enveloppes += v(c.resultat?.enveloppe);
    const e = c.resultat?.ecartTiroir;
    if (e != null && Math.abs(e) > 0.005) { ecartCumule += e; joursAvecEcart++; }
    if ((c.corrections ?? 0) > 0) joursAvecCorrection++;
    const cartes = v(p?.cb) + v(p?.amex) + v(p?.conecs);
    return {
      jour: c.jour, validee: c.statut === "validee",
      encaisse: r2(v(p?.especes) + cartes + a.reduce((t, x) => t + x.montant, 0)),
      especes: r2(v(p?.especes)), carte: r2(cartes), pourboires: r2(v(c.pourboires_paie)), ecartTiroir: e ?? null,
    };
  });
  const modes = [
    { libelle: "Espèces", montant: r2(somme.especes) },
    { libelle: "Carte de crédit", montant: r2(somme.cb) },
    { libelle: "American Express", montant: r2(somme.amex) },
    { libelle: "Carte Connecs", montant: r2(somme.conecs) },
    ...[...autres.entries()].sort((a, b) => a[0].localeCompare(b[0], "fr")).map(([libelle, montant]) => ({ libelle, montant: r2(montant) })),
  ].filter((m, i) => i < 2 || Math.abs(m.montant) > 0.005);
  return {
    mois, jours, nbJours: jours.length, nbNonValidees: jours.filter((j) => !j.validee).length,
    modes, totalEncaisse: r2(modes.reduce((t, m) => t + m.montant, 0)),
    tpe: { total: r2(tpe.total), amex: r2(tpe.amex), conecs: r2(tpe.conecs), pourboires: r2(tpe.pourboires) },
    pourboires: { carte: r2(carte), especes: r2(especesPb), total: r2(carte + especesPb) },
    enveloppes: r2(enveloppes), tiroir: { ecartCumule: r2(ecartCumule), joursAvecEcart }, joursAvecCorrection,
  };
}

/** Ventes du mois d'après la caisse (fonction SQL ventes_recap_mois) */
export type VentesMois = {
  ttc: number; ht: number; tva: number; jours: number; tickets: number; couverts: number;
  /** Midi et soir sur place, à emporter (salle « A emporter ») */
  segments?: { nom: string; ttc: number; tickets: number; couverts: number }[];
  categories: { nom: string; ttc: number; ht: number; quantite: number }[];
  employes: { nom: string; ttc: number; tickets: number }[];
  taux: { taux: string; ht: number; tva: number; ttc: number }[];
};

/** Évolution en % de a par rapport à b ; null si la référence est vide */
export function evolution(a: number, b: number | null | undefined): number | null {
  if (b == null || !Number.isFinite(b) || Math.abs(b) < 0.005) return null;
  return Math.round(((a - b) / b) * 1000) / 10;
}

export const parCouvert = (v: Pick<VentesMois, "ttc" | "couverts">) => (v.couverts > 0 ? Math.round((v.ttc / v.couverts) * 100) / 100 : 0);
export const parJour = (v: Pick<VentesMois, "ttc" | "jours">) => (v.jours > 0 ? Math.round((v.ttc / v.jours) * 100) / 100 : 0);

/** Mois précédent et même mois de l'année d'avant (« 2026-11 » → « 2026-10 », « 2025-11 ») */
export function moisDeComparaison(mois: string): { precedent: string; anDernier: string } {
  const a = Number(mois.slice(0, 4)), m = Number(mois.slice(5, 7));
  const p = m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, "0")}`;
  return { precedent: p, anDernier: `${a - 1}-${String(m).padStart(2, "0")}` };
}

export const bornesMois = (mois: string) => ({
  debut: `${mois}-01`,
  fin: new Date(Date.UTC(Number(mois.slice(0, 4)), Number(mois.slice(5, 7)), 0)).toISOString().slice(0, 10),
});
