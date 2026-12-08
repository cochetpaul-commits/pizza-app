/**
 * Objectifs › Et si… : les questions simples (08/12/2026). Chaque scénario répond à une question par un ou deux
 * chiffres, à partir des repères du restaurant : part de matière, ticket moyen HT, services par mois.
 * Calculs purs ; la simulation complète (équipe personne par personne) reste dans calculerSimulation.
 */
export type Base = {
  /** Part de matière en % du CA HT */
  tauxMatiere: number;
  ticketHt: number;
  /** Services ouverts par mois, en moyenne */
  servicesMois: number;
  /** CA HT moyen par mois et couverts moyens par mois */
  caMois: number; couvertsMois: number;
  /** Ce qu'il faut payer chaque mois quoi qu'il arrive : équipe, charges et loyer, direction */
  fixes: number;
};
const part = (b: Pick<Base, "tauxMatiere">) => 1 - b.tauxMatiere / 100;
const r2 = (n: number) => Math.round(n * 100) / 100;

/** Faut-il ouvrir ce service en plus ? */
export function ouvrirService(b: Base, e: { couverts: number; ticketHt: number; personnel: number; autres: number; ouvertures: number }) {
  const parCouvert = e.ticketHt * part(b), couts = e.personnel + e.autres;
  const gain = e.couverts * parCouvert - couts;
  return { gain: r2(gain), gainMois: r2(gain * e.ouvertures), couvertsMini: parCouvert > 0 ? Math.ceil(couts / parCouvert) : null };
}

/** Ce qu'une hausse de prix rapporte, à fréquentation égale (la matière ne coûte pas plus cher) */
export function hausserPrix(b: Base, pct: number) {
  const plus = b.caMois * (pct / 100);
  return { caEnPlus: r2(plus), ticketAvant: r2(b.ticketHt), ticketApres: r2(b.ticketHt * (1 + pct / 100)), parAn: r2(plus * 12) };
}

/** Ce qu'une embauche demande de rentrées */
export function recruter(b: Base, coutMensuelCharge: number) {
  const ca = part(b) > 0 ? coutMensuelCharge / part(b) : 0, couverts = b.ticketHt > 0 ? ca / b.ticketHt : 0;
  return { caEnPlus: r2(ca), couvertsMois: Math.ceil(couverts), couvertsService: b.servicesMois > 0 ? Math.round((couverts / b.servicesMois) * 10) / 10 : null };
}

/** Partir du résultat voulu : le CA qu'il faut faire */
export function viserResultat(b: Base, resultatMensuel: number) {
  const ca = part(b) > 0 ? (b.fixes + resultatMensuel) / part(b) : 0, couverts = b.ticketHt > 0 ? ca / b.ticketHt : 0;
  return { ca: r2(ca), couvertsMois: Math.ceil(couverts), couvertsService: b.servicesMois > 0 ? Math.round(couverts / b.servicesMois) : null, ecart: r2(ca - b.caMois) };
}

/** Chiffrer une prestation hors carte (mariage, séminaire, privatisation) */
export function chiffrerPrestation(e: { personnes: number; prixHt: number; tauxMatiere: number; /** matière chiffrée à la main, sinon au taux */ matiere?: number | null; couts: number }) {
  const ca = e.personnes * e.prixHt;
  const matiere = e.matiere != null ? e.matiere : ca * (e.tauxMatiere / 100);
  const reste = ca - matiere - e.couts;
  // Prix en dessous duquel la prestation coûte plus qu'elle ne rapporte
  const plancher = e.personnes > 0 ? (e.matiere != null ? (e.matiere + e.couts) / e.personnes : e.couts / e.personnes / (1 - e.tauxMatiere / 100)) : null;
  return { ca: r2(ca), matiere: r2(matiere), reste: r2(reste), partRestante: ca > 0 ? Math.round((reste / ca) * 1000) / 10 : null, plancher: plancher != null ? r2(plancher) : null };
}
