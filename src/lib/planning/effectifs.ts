/**
 * Effectifs de la journée par demi-heure (19/12/2026) : combien de personnes sont au travail à chaque créneau.
 * Logique pure. Les minutes sont comptées depuis minuit du jour ; un service qui passe minuit déborde au-delà de 1440.
 */
export type ServiceEffectif = { heure_debut: string; heure_fin: string; pauses?: { debut: string; fin: string }[] | null };
export const PAS = 30;

const min = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const bornes = (s: ServiceEffectif) => { const d = min(s.heure_debut); let f = min(s.heure_fin); if (f <= d) f += 1440; return { d, f }; };
const commun = (a1: number, a2: number, b1: number, b2: number) => Math.max(0, Math.min(a2, b2) - Math.max(a1, b1));

/** Du premier début au dernier départ, calés sur la demi-heure. Null s'il n'y a aucun service. */
export function plageJour(services: ServiceEffectif[]): { debut: number; fin: number } | null {
  if (services.length === 0) return null;
  const b = services.map(bornes);
  return { debut: Math.floor(Math.min(...b.map((x) => x.d)) / PAS) * PAS, fin: Math.ceil(Math.max(...b.map((x) => x.f)) / PAS) * PAS };
}

/** Début de chaque créneau de la plage. */
export function creneaux(plage: { debut: number; fin: number } | null): number[] {
  if (!plage) return [];
  return Array.from({ length: Math.max(0, (plage.fin - plage.debut) / PAS) }, (_, i) => plage.debut + i * PAS);
}

/** La personne travaille-t-elle sur le créneau qui commence à `t` ? Oui dès 15 minutes de travail, pauses horodatées déduites. */
export function presentSur(s: ServiceEffectif, t: number): boolean {
  const { d, f } = bornes(s);
  let travail = commun(d, f, t, t + PAS);
  for (const p of s.pauses ?? []) {
    let pd = min(p.debut); if (pd < d) pd += 1440;
    let pf = min(p.fin); if (pf <= pd) pf += 1440;
    travail -= commun(Math.max(pd, d), Math.min(pf, f), t, t + PAS);
  }
  return travail >= PAS / 2;
}

/** Nombre de personnes par créneau. `personnes` : les services de chaque personne ce jour-là. */
export function effectifs(personnes: ServiceEffectif[][], debuts: number[]): number[] {
  return debuts.map((t) => personnes.filter((services) => services.some((s) => presentSur(s, t))).length);
}

/** 570 → « 9 h 30 », 1470 → « 0 h 30 » */
export function libelleCreneau(t: number): string {
  const m = ((t % 1440) + 1440) % 1440;
  return `${Math.floor(m / 60)} h${m % 60 ? ` ${String(m % 60).padStart(2, "0")}` : ""}`;
}

/** Le créneau le plus chargé : son effectif et son heure. */
export function pic(compte: number[], debuts: number[]): { effectif: number; heure: string } | null {
  const max = Math.max(0, ...compte);
  return max > 0 ? { effectif: max, heure: libelleCreneau(debuts[compte.indexOf(max)]) } : null;
}
