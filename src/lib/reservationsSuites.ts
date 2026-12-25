/**
 * Après la visite (25/12/2026, demande de Paul) : un mot bienveillant à qui n'est pas venu, et une demande d'avis Google.
 * Les deux sont éteints au départ. Ils partent le lendemain en fin de matinée (tâche du rappel), pour laisser à l'équipe
 * le temps de corriger un état ; une seule fois par réservation (journal). Google n'accepte pas d'avis écrit dans un
 * e-mail : les étoiles ouvrent toutes la même page, où le client note et publie lui-même. L'avis se demande à tous de
 * la même façon, jamais aux seuls clients contents (règle de Google).
 */
export type SuitesVisite = { absence: boolean; avis: boolean; /** Le lien « Demander des avis » de la fiche Google ; vide tant qu'il n'est pas saisi */ lienAvis: string };
export const suitesDefaut = (): SuitesVisite => ({ absence: false, avis: false, lienAvis: "" });

const HOTES = /^(g\.page|maps\.app\.goo\.gl|goo\.gl|([a-z0-9-]+\.)*google\.[a-z]{2,3}(\.[a-z]{2})?)$/;
/** Le lien d'avis, seulement s'il mène chez Google en https ; null sinon */
export function lireLienAvis(v: unknown): string | null {
  if (typeof v !== "string" || !v.trim() || v.length > 500) return null;
  try { const u = new URL(v.trim()); return u.protocol === "https:" && !u.username && !u.password && !u.port && HOTES.test(u.hostname) ? u.href : null; } catch { return null; }
}
/** Seul un « vrai » franc allume un envoi ; sans lien Google, pas de demande d'avis */
export function lireSuites(v: unknown): SuitesVisite {
  const b = (v && typeof v === "object" ? v : {}) as Record<string, unknown>, lienAvis = lireLienAvis(b.lienAvis) ?? "";
  return { absence: b.absence === true, avis: b.avis === true && lienAvis !== "", lienAvis };
}

/** L'étiquette à poser sur la fiche d'un client qui ne veut plus de ces messages */
export const ETIQUETTE_SANS_SUITES = "Pas d'e-mail après visite";
const aplat = (v: string) => v.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z]/g, "");
export const refuseSuites = (etiquettes: unknown): boolean => Array.isArray(etiquettes) && etiquettes.some((e) => typeof e === "string" && aplat(e) === aplat(ETIQUETTE_SANS_SUITES));

/** Un enregistrement partiel garde le reste ; un lien illisible, ou une demande d'avis sans lien, est refusé avec un message */
export function fusionnerSuites(avant: SuitesVisite, recu: unknown): { valeur: SuitesVisite } | { erreur: string } {
  if (recu === undefined) return { valeur: avant };
  const r = (recu && typeof recu === "object" ? recu : {}) as Record<string, unknown>, d = { ...avant };
  if (typeof r.absence === "boolean") d.absence = r.absence;
  if (typeof r.avis === "boolean") d.avis = r.avis;
  if (typeof r.lienAvis === "string") {
    const lien = lireLienAvis(r.lienAvis);
    if (r.lienAvis.trim() && !lien) return { erreur: LIEN_REFUSE };
    d.lienAvis = lien ?? "";
  }
  return d.avis && !d.lienAvis ? { erreur: LIEN_MANQUANT } : { valeur: d };
}
export const LIEN_REFUSE = "Ce lien ne mène pas à une page Google. Copiez celui de « Demander des avis » sur votre fiche Google.";
export const LIEN_MANQUANT = "Demande d'avis : indiquez d'abord le lien de votre fiche Google.";

/** On regarde les deux derniers jours : une tâche manquée, ou un état noté le lendemain, se rattrape ; jamais plus loin */
export const JOURS_SUITES = 2;
/** Après une première demande d'avis, la seconde attend cinq visites ; il n'y en a jamais de troisième */
export const VISITES_ENTRE_AVIS = 5, AVIS_MAX = 2;
export function doitDemanderAvis(c: { /** Demandes déjà parties à ce client */ demandes: number; /** Ses visites depuis la dernière demande, celle-ci comprise */ visitesDepuis: number }): boolean {
  return c.demandes === 0 || (c.demandes < AVIS_MAX && c.visitesDepuis >= VISITES_ENTRE_AVIS);
}
