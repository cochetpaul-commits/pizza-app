/**
 * Alertes du planning, réglables par établissement (19/12/2026). Six règles, chacune avec son seuil, son
 * interrupteur et son caractère bloquant : une alerte bloquante empêche de publier, les autres préviennent.
 * Les seuils par défaut sont ceux du code du travail et de la convention, comme dans Combo.
 */
export type CodeAlerte = "amplitude" | "repos" | "journee" | "semaine" | "pause" | "consecutifs" | "prevenance" | "partiel";
export type RegleAlerte = { actif: boolean; seuil: number; bloquante: boolean };
export type ReglesAlertes = Record<CodeAlerte, RegleAlerte>;
export const CLE_ALERTES = "planning_alertes";

export const DESCRIPTION_ALERTES: { code: CodeAlerte; libelle: string; unite: string; aide: string; min: number; max: number; defaut: number }[] = [
  { code: "amplitude", libelle: "Amplitude de la journée", unite: "h maximum", aide: "Du début du premier service à la fin du dernier.", min: 8, max: 16, defaut: 13 },
  { code: "prevenance", libelle: "Délai de prévenance", unite: "jours minimum", aide: "Un service encore en brouillon, nouveau ou modifié, à moins de ce délai de sa date.", min: 1, max: 15, defaut: 7 },
  { code: "consecutifs", libelle: "Jours travaillés d'affilée", unite: "jours maximum", aide: "Compte aussi les jours travaillés juste avant la semaine.", min: 3, max: 8, defaut: 6 },
  { code: "journee", libelle: "Travail dans la journée", unite: "h maximum", aide: "Heures travaillées, pauses déduites.", min: 6, max: 14, defaut: 11 },
  { code: "pause", libelle: "Service sans pause", unite: "h maximum", aide: "Un service de cette durée sans pause prévue.", min: 3, max: 10, defaut: 6 },
  { code: "repos", libelle: "Repos entre deux journées", unite: "h minimum", aide: "De la fin du dernier service au début du premier du lendemain.", min: 8, max: 14, defaut: 11 },
  { code: "partiel", libelle: "Temps partiel au-delà du contrat", unite: "% maximum", aide: "Heures de la semaine au-delà du contrat d'un temps partiel (heures complémentaires). Alerte aussi dès 35 h.", min: 0, max: 33, defaut: 10 },
  { code: "semaine", libelle: "Travail dans la semaine", unite: "h maximum", aide: "Du lundi au dimanche.", min: 35, max: 60, defaut: 48 },
];
export const ALERTES_DEFAUT = Object.fromEntries(DESCRIPTION_ALERTES.map((d) => [d.code, { actif: true, seuil: d.defaut, bloquante: false }])) as ReglesAlertes;

export function normaliserAlertes(v: unknown): ReglesAlertes {
  const o = v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  return Object.fromEntries(DESCRIPTION_ALERTES.map((d) => {
    const r = o[d.code] && typeof o[d.code] === "object" ? (o[d.code] as Record<string, unknown>) : {};
    const s = Number(r.seuil);
    return [d.code, { actif: r.actif !== false, seuil: Number.isFinite(s) && r.seuil != null ? Math.min(d.max, Math.max(d.min, s)) : d.defaut, bloquante: r.bloquante === true }];
  })) as ReglesAlertes;
}

export type ServiceAlerte = { date: string; heure_debut: string; heure_fin: string; pause_minutes: number | null; statut?: string | null };
export type Alerte = { type: CodeAlerte; date: string; libelle: string; detail: string; bloquante: boolean };

const min = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
const brut = (s: ServiceAlerte) => { const d = min(s.heure_fin) - min(s.heure_debut); return d <= 0 ? d + 1440 : d; };
const duree = (m: number) => `${Math.floor(m / 60)} h${m % 60 ? ` ${String(m % 60).padStart(2, "0")}` : ""}`;
const lendemain = (j: string) => { const d = new Date(`${j}T12:00:00Z`); d.setUTCDate(d.getUTCDate() + 1); return d.toISOString().slice(0, 10); };
const fr = (j: string) => `${j.slice(8, 10)}/${j.slice(5, 7)}`;

/**
 * Alertes d'une personne sur la semaine. `shifts` : ses services du lundi au dimanche ;
 * `veille` : ceux des jours d'avant le lundi, au moins le dimanche (repos de la nuit de dimanche à lundi) et jusqu'à
 * huit jours en arrière pour les jours d'affilée (27/12/2026 : le plafond peut aller jusqu'à 8, comme dans Combo).
 */
const joursEntre = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / 86400000);

/** `aujourdhui` (AAAA-MM-JJ) sert au délai de prévenance ; sans lui, cette règle n'est pas contrôlée. */
/** Durée légale du travail : un temps partiel ne doit jamais l'atteindre */
export const DUREE_LEGALE = 35;

/** `contratHeures` : heures par semaine du contrat ; en dessous de 35 h, c'est un temps partiel (règle « partiel »). */
export function alertesPersonne(shifts: ServiceAlerte[], veille: ServiceAlerte[], regles: ReglesAlertes = ALERTES_DEFAUT, aujourdhui?: string, contratHeures?: number | null): Alerte[] {
  const out: Alerte[] = [];
  const poser = (type: CodeAlerte, date: string, libelle: string, detail: string) => { if (regles[type].actif) out.push({ type, date, libelle, detail, bloquante: regles[type].bloquante }); };
  const parJour = new Map<string, ServiceAlerte[]>();
  for (const s of [...veille, ...shifts]) parJour.set(s.date, [...(parJour.get(s.date) ?? []), s]);
  const semaine = new Set(shifts.map((s) => s.date));
  const jours = [...parJour.keys()].sort();
  const bornes = new Map(jours.map((j) => { const l = parJour.get(j)!; return [j, { debut: Math.min(...l.map((s) => min(s.heure_debut))), fin: Math.max(...l.map((s) => min(s.heure_debut) + brut(s))) }]; }));

  let total = 0;
  for (const j of jours) {
    if (!semaine.has(j)) continue;
    const l = parJour.get(j)!, b = bornes.get(j)!;
    const net = l.reduce((t, s) => t + Math.max(0, brut(s) - (s.pause_minutes ?? 0)), 0);
    total += net;
    if (b.fin - b.debut > regles.amplitude.seuil * 60) poser("amplitude", j, `Amplitude ${duree(b.fin - b.debut)}`, `Amplitude de ${duree(b.fin - b.debut)} le ${fr(j)}, pour ${regles.amplitude.seuil} h au plus.`);
    if (net > regles.journee.seuil * 60) poser("journee", j, `Journée ${duree(net)}`, `${duree(net)} de travail le ${fr(j)}, pour ${regles.journee.seuil} h au plus.`);
    const long = l.find((s) => !(s.pause_minutes ?? 0) && brut(s) > regles.pause.seuil * 60);
    if (long) poser("pause", j, `Sans pause ${duree(brut(long))}`, `Service de ${duree(brut(long))} sans pause le ${fr(j)} : une pause est due au-delà de ${regles.pause.seuil} h.`);
  }
  for (const j of jours) {
    const suivant = lendemain(j);
    if (!semaine.has(suivant) || !bornes.has(suivant)) continue;
    const repos = bornes.get(suivant)!.debut + 1440 - bornes.get(j)!.fin;
    if (repos < regles.repos.seuil * 60) poser("repos", suivant, `Repos ${duree(Math.max(0, repos))}`, `${duree(Math.max(0, repos))} de repos entre le ${fr(j)} et le ${fr(suivant)}, pour ${regles.repos.seuil} h au moins.`);
  }
  const dernier = [...semaine].sort().at(-1);
  if (dernier && total > regles.semaine.seuil * 60) poser("semaine", dernier, `Semaine ${duree(total)}`, `${duree(total)} de travail dans la semaine, pour ${regles.semaine.seuil} h au plus.`);
  if (dernier && contratHeures != null && contratHeures > 0 && contratHeures < DUREE_LEGALE) {
    const contrat = Math.round(contratHeures * 60), plafond = Math.round(contrat * (1 + regles.partiel.seuil / 100));
    if (total >= DUREE_LEGALE * 60) poser("partiel", dernier, `Temps partiel à ${duree(total)}`, `${duree(total)} dans la semaine pour un contrat à temps partiel de ${duree(contrat)} : un temps partiel doit rester sous ${DUREE_LEGALE} h.`);
    else if (total > plafond) poser("partiel", dernier, `Temps partiel +${duree(total - contrat)}`, `${duree(total)} dans la semaine pour un contrat de ${duree(contrat)}, soit ${duree(total - contrat)} d'heures complémentaires : ${regles.partiel.seuil} % du contrat au plus (${duree(plafond - contrat)}).`);
  }
  let suite = 0, signalee = false;
  for (let i = 0; i < jours.length; i++) {
    const continue_ = i > 0 && lendemain(jours[i - 1]) === jours[i];
    suite = continue_ ? suite + 1 : 1;
    if (!continue_) signalee = false;
    // Une alerte par série, sur le premier jour de la semaine qui dépasse : une série commencée avant le lundi compte aussi
    if (suite > regles.consecutifs.seuil && semaine.has(jours[i]) && !signalee && (signalee = true)) poser("consecutifs", jours[i], `${suite}e jour d'affilée`, `${suite} jours travaillés d'affilée au ${fr(jours[i])}, pour ${regles.consecutifs.seuil} au plus.`);
  }
  if (aujourdhui) {
    for (const j of [...new Set(shifts.filter((s) => s.statut === "brouillon").map((s) => s.date))].sort()) {
      const n = joursEntre(aujourdhui, j);
      if (n >= 0 && n < regles.prevenance.seuil) poser("prevenance", j, n === 0 ? "Prévenance : le jour même" : `Prévenance ${n} j`, `Service du ${fr(j)} encore en brouillon ${n === 0 ? "le jour même" : `à ${n} jour${n > 1 ? "s" : ""} de sa date`} : le délai de prévenance est de ${regles.prevenance.seuil} jours.`);
    }
  }
  return out;
}

/** Alerte portant sur la semaine entière (affichée sous le nom, pas dans un jour) */
export const estHebdo = (a: { type: string }) => a.type === "semaine" || a.type === "partiel";
