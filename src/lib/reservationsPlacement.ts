import { compte, type ReglagesResa, type Reservation, type ZoneResa } from "@/lib/reservations";
import { enumerer, phrasesFermees, tableOuverte } from "@/lib/reservationsHeures";
import { cleGroupe, cleNom, ecrireTables, proposerTables, tablesDe, tablesPrises, toutesTables, type Maintenant, type PlanSalle, type TableSituee } from "@/lib/reservationsPlan";

/**
 * Placer une réservation du cahier (24/12/2026, demandes de Paul après essai) : la table s'attribue seule tant que
 * l'équipe n'en a pas choisi une, et une réservation ne s'enregistre plus sur des tables où elle ne tient pas.
 * Règles pures, les mêmes à l'écran et sur le serveur. La réservation en ligne ne passe pas par ici.
 */

/** Une réservation annulée, pas venue, en liste d'attente ou terminée n'occupe pas de table : rien à attribuer ni à contrôler */
export const occupeUneTable = (statut: Reservation["statut"]): boolean => compte({ statut }) && statut !== "terminee";

/**
 * Les couverts que des tables peuvent recevoir : la somme de leurs places, ou le maxi déclaré d'un groupe du plan composé
 * exactement de ces tables s'il est plus grand (on y serre exprès). null : aucune table, ou un nom absent du plan
 * (saisie libre), dont on ne sait rien.
 */
export function capaciteTables(label: string | null | undefined, plan: PlanSalle): number | null {
  const cles = tablesDe(label).map(cleNom), places = new Map(toutesTables(plan).map((t) => [cleNom(t.nom), t.max]));
  if (cles.length === 0 || cles.some((c) => !places.has(c))) return null;
  const somme = cles.reduce((n, c) => n + places.get(c)!, 0);
  const declares = plan.groupes.filter((g) => g.tables.length === cles.length && g.tables.every((n) => cles.includes(cleNom(n)))).map((g) => g.max);
  return Math.max(somme, ...declares);
}
/** Les places qu'offrent ces tables quand la réservation n'y tient pas ; null si elle y tient, ou si on ne sait pas */
export function tropPetit(label: string | null | undefined, couverts: number, plan: PlanSalle): number | null {
  const places = capaciteTables(label, plan);
  return places != null && places < couverts ? places : null;
}

export { enumerer };
/** « La table 1 a 2 places », « Les tables 1 et 2 ont 4 places » */
export function phrasePlaces(noms: readonly string[], places: number): string {
  const p = `${places} place${places > 1 ? "s" : ""}`;
  return noms.length > 1 ? `Les tables ${enumerer(noms)} ont ${p}` : `La table ${noms[0] ?? ""} a ${p}`;
}

/** Où se trouve une zone, dans une phrase */
export const OU_ZONE: Record<ZoneResa, string> = { salle: "en salle", pergolas: "sous les pergolas", jardin: "au jardin" };
/** Les tables choisies, quand aucune ne se trouve dans cette zone ; vide si l'une y est, sans zone, ou si le plan ne les connaît pas */
export function tablesHorsZone(label: string | null | undefined, zone: ZoneResa | null, plan: PlanSalle): TableSituee[] {
  const cles = tablesDe(label).map(cleNom), auPlan = toutesTables(plan).filter((t) => cles.includes(cleNom(t.nom)));
  return !zone || auPlan.some((t) => t.zone === zone) ? [] : auPlan;
}
/** « La table 7 est en salle, pas sous les pergolas. » ; null si rien ne se contredit */
export function phraseHorsZone(label: string | null | undefined, zone: ZoneResa | null, plan: PlanSalle): string | null {
  const hors = tablesHorsZone(label, zone, plan);
  if (!zone || hors.length === 0) return null;
  const noms = enumerer(hors.map((t) => t.nom)), ou = enumerer([...new Set(hors.map((t) => OU_ZONE[t.zone]))]);
  return `${hors.length > 1 ? `Les tables ${noms} sont` : `La table ${noms} est`} ${ou}, pas ${OU_ZONE[zone]}.`;
}

type Pour = Pick<Reservation, "jour" | "service" | "heure" | "couverts">;
export type Attribution = { tables: string[]; zone: ZoneResa; preferee?: true; /** La table touchée sur le plan convient : c'est un choix de l'équipe, pas une attribution */ touchee?: true };
export type OptionsAttribution = { /** La zone demandée ; null : pas de préférence */ zone?: ZoneResa | null; maintenant?: Maintenant; preferees?: readonly string[] | null; /** Le nom de la table touchée sur le plan pour ouvrir la fiche */ depart?: string | null };

/**
 * La ou les tables retenues d'office. Sans table touchée : la proposition habituelle (`proposerTables`).
 * Avec une table touchée sur le plan : elle, si la réservation y tient ; sinon le groupe du plan qui la contient, prévu
 * pour ce nombre de couverts, entièrement libre et ouvert à cette heure (le moins de places vides, puis l'ordre de priorité) ; sinon la
 * proposition habituelle, dans sa zone d'abord. Une autre zone demandée ensuite fait oublier la table touchée.
 */
export function attribuerTables(plan: PlanSalle, liste: Reservation[], pour: Pour, reglages: ReglagesResa, options: OptionsAttribution = {}): Attribution | null {
  const { zone = null, maintenant, preferees } = options;
  const habituelle = (z: ZoneResa | null) => proposerTables(plan, liste, pour, reglages, { zone: z, maintenant, preferees });
  const touchee = options.depart ? toutesTables(plan).find((t) => cleNom(t.nom) === cleNom(options.depart!)) : undefined;
  if (!touchee || (zone && zone !== touchee.zone)) return habituelle(zone);
  if (touchee.max >= pour.couverts) return { tables: [touchee.nom], zone: touchee.zone, touchee: true };
  const prises = tablesPrises(liste, pour, reglages, null, maintenant), rang = (id: string) => { const i = plan.ordre.indexOf(cleGroupe(id)); return i < 0 ? plan.ordre.length : i; };
  const groupes = plan.groupes.flatMap((g) => {
    if (pour.couverts < g.min || pour.couverts > g.max || !g.tables.some((n) => cleNom(n) === cleNom(touchee.nom))) return [];
    const tables = g.tables.map((n) => plan.salles.find((s) => s.id === g.salle)?.tables.find((t) => cleNom(t.nom) === cleNom(n)));
    if (tables.some((t) => !t || t.bloquee || prises.has(cleNom(t.nom)) || !tableOuverte({ id: t.id, zone: touchee.zone }, pour, reglages))) return [];
    return [{ noms: tables.map((t) => t!.nom), vides: Math.max(0, tables.reduce((n, t) => n + t!.max, 0) - pour.couverts), rang: rang(g.id) }];
  }).sort((a, b) => a.vides - b.vides || a.rang - b.rang);
  if (groupes[0]) return { tables: groupes[0].noms, zone: touchee.zone };
  return habituelle(touchee.zone) ?? (zone ? null : habituelle(null));
}

/** Les tables choisies qui n'ouvrent pas à cette heure d'arrivée : ce que la fiche écrit pour prévenir, sans bloquer */
export function phrasesHorsHeures(label: string | null | undefined, plan: PlanSalle, pour: Pick<Pour, "jour" | "service" | "heure">, reglages: ReglagesResa): string[] {
  const cles = tablesDe(label).map(cleNom);
  return phrasesFermees(toutesTables(plan).filter((t) => cles.includes(cleNom(t.nom))), pour, reglages).map((p) => `${p}.`);
}
/** Aucune table ne convient : le dire, et citer les heures d'ouverture quand ce sont elles qui empêchent */
export function motifSansTable(plan: PlanSalle, liste: Reservation[], pour: Pour, reglages: ReglagesResa, options: Pick<OptionsAttribution, "zone" | "maintenant"> = {}): { constat: string; raison: string | null } {
  const ou = options.zone ? ` ${OU_ZONE[options.zone]}` : "", autrement = proposerTables(plan, liste, pour, reglages, { ...options, horsHeures: true });
  const raison = autrement ? phrasesHorsHeures(ecrireTables(autrement.tables), plan, pour, reglages).join(" ") : "";
  return { constat: `Aucune table libre${raison ? " et ouverte" : ""}${ou} pour ${pour.couverts} à ${pour.heure}`, raison: raison || null };
}

/** Pourquoi la table touchée n'est pas celle retenue, en une phrase ; null si elle l'est, ou si elle ne compte plus */
export function phraseTouchee(depart: { nom: string; max: number }, couverts: number, retenue: Attribution | null): string | null {
  if (retenue?.touchee || depart.max >= couverts) return null;
  const debut = phrasePlaces([depart.nom], depart.max);
  if (!retenue) return `${debut}, pas assez pour ${couverts}.`;
  return `${debut} : ${retenue.tables.length > 1 ? "tables" : "table"} ${enumerer(retenue.tables)} proposée${retenue.tables.length > 1 ? "s" : ""} pour ${couverts}.`;
}

/**
 * Au moment d'écrire : la table que l'écran avait attribuée vaut encore si elle est libre, ouverte à cette heure et assez grande. Sinon la même
 * règle en reprend une autre ; null : plus rien ne convient.
 */
export function confirmerAttribution(plan: PlanSalle, liste: Reservation[], pour: Pour, reglages: ReglagesResa, label: string | null, options: OptionsAttribution = {}): { label: string | null; zone: ZoneResa | null } {
  const noms = tablesDe(label), prises = tablesPrises(liste, pour, reglages, null, options.maintenant);
  const auPlan = toutesTables(plan).filter((t) => noms.some((n) => cleNom(n) === cleNom(t.nom)));
  if (noms.length > 0 && auPlan.length === noms.length && auPlan.every((t) => !t.bloquee && !prises.has(cleNom(t.nom)) && tableOuverte(t, pour, reglages)) && tropPetit(label, pour.couverts, plan) == null) return { label: ecrireTables(noms), zone: auPlan[0].zone };
  const autre = attribuerTables(plan, liste, pour, reglages, options);
  if (autre) return { label: ecrireTables(autre.tables), zone: autre.zone };
  const touchee = options.depart ? toutesTables(plan).find((t) => cleNom(t.nom) === cleNom(options.depart!)) : undefined;
  return { label: null, zone: options.zone ?? touchee?.zone ?? null };
}
