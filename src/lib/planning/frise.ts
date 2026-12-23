/**
 * Frise horaire d'une journée (24/12/2026) : placer, déplacer et étirer un service sur un axe des heures.
 * Logique pure. Les minutes sont comptées depuis minuit du jour ; un service qui passe minuit déborde au-delà de 1440.
 */
export const CRAN = 15;
export const DUREE_MIN = 30;
export type Plage = { debut: number; fin: number };
export type ModeGlisse = "deplacer" | "debut" | "fin";

const min = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
export function bornesService(s: { heure_debut: string; heure_fin: string }): { d: number; f: number } {
  const d = min(s.heure_debut); let f = min(s.heure_fin); if (f <= d) f += 1440;
  return { d, f };
}
/** 570 → « 09:30 », 1470 → « 00:30 » */
export function hhmmDe(m: number): string {
  const x = ((Math.round(m) % 1440) + 1440) % 1440;
  return `${String(Math.floor(x / 60)).padStart(2, "0")}:${String(x % 60).padStart(2, "0")}`;
}

/** Axe affiché : de 8 h à minuit au moins, élargi d'une heure autour des services, par heures pleines. Au plus jusqu'à 6 h le lendemain. */
export function plageFrise(services: { heure_debut: string; heure_fin: string }[]): Plage {
  let debut = 8 * 60, fin = 24 * 60;
  for (const s of services) { const { d, f } = bornesService(s); debut = Math.min(debut, d - 60); fin = Math.max(fin, f + 60); }
  return { debut: Math.max(0, Math.floor(debut / 60) * 60), fin: Math.min(30 * 60, Math.ceil(fin / 60) * 60) };
}

/**
 * Nouvelles bornes après un glissé de `delta` minutes : calées sur le quart d'heure, dans l'axe,
 * au moins 30 minutes de service, et un service ne peut pas commencer le lendemain.
 */
export function ajuster(d0: number, f0: number, mode: ModeGlisse, delta: number, plage: Plage): { d: number; f: number } {
  const cran = Math.round(delta / CRAN) * CRAN;
  const finMax = Math.min(plage.fin, d0 + 1440 - CRAN);
  if (mode === "debut") return { d: Math.min(Math.max(d0 + cran, plage.debut), f0 - DUREE_MIN), f: f0 };
  if (mode === "fin") return { d: d0, f: Math.max(Math.min(f0 + cran, finMax), d0 + DUREE_MIN) };
  const duree = f0 - d0;
  const d = Math.min(Math.max(d0 + cran, plage.debut), Math.min(plage.fin - duree, 1440 - CRAN));
  return { d, f: d + duree };
}

/**
 * Pauses à heure fixe après un changement d'horaires : elles suivent un service déplacé ;
 * après un étirement, null si l'une d'elles sort du service (à régler dans le volet).
 */
export function pausesApres(pauses: { debut: string; fin: string }[], avant: { d: number; f: number }, apres: { d: number; f: number }, mode: ModeGlisse): { debut: string; fin: string }[] | null {
  const delta = apres.d - avant.d;
  const out: { debut: string; fin: string }[] = [];
  for (const p of pauses) {
    let pd = min(p.debut); if (pd < avant.d) pd += 1440;
    let pf = min(p.fin); if (pf <= pd) pf += 1440;
    if (mode === "deplacer") { pd += delta; pf += delta; }
    if (pd < apres.d || pf > apres.f) return null;
    out.push({ debut: hhmmDe(pd), fin: hhmmDe(pf) });
  }
  return out;
}
