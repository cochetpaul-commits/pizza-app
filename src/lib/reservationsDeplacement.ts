import { LIBELLE_ZONE, jardinDu, nomComplet, type ReglagesResa, type Reservation, type ZoneResa } from "@/lib/reservations";
import { tableOuverte } from "@/lib/reservationsHeures";
import { cleGroupe, cleNom, ecrireTables, proposerTables, tablesDe, tablesPrises, toutesTables, voisinesDepuis, type Maintenant, type PlanSalle, type TableSituee } from "@/lib/reservationsPlan";
import { capaciteTables, enumerer, occupeUneTable, phrasePlaces, phrasesHorsHeures, tropPetit } from "@/lib/reservationsPlacement";

/**
 * Changer une réservation de table (24/12/2026, demande de Paul) : la glisser sur le plan, ou « Changer de table » dans son
 * pop-up. Où elle va quand on la lâche sur une table, ce qui l'en empêche, et l'échange de deux tables.
 * Règles pures, les mêmes pour la souris, le doigt et le clavier ; la route /api/reservations/tables revérifie tout.
 */
/** Les tables où la réservation irait */
export type Cible = { tables: string[]; zone: ZoneResa };
export type Destination =
  /** Lâchée sur une de ses propres tables : rien à faire */
  | { etat: "meme" }
  /** Libre, ouverte, assez grande */
  | { etat: "libre"; cible: Cible }
  /** Trop petite, bloquée ou fermée à cette heure, mais libre : `raison` le dit, l'équipe peut placer quand même */
  | { etat: "petite" | "fermee"; cible: Cible; raison: string }
  /** Prise pendant son temps de table. `reserve` : ce qu'il faut savoir en plus (trop petite, bloquée, fermée) */
  | { etat: "prise"; cible: Cible; occupants: Reservation[]; raison: string; reserve: string | null }
  /** Un groupe que ces tables ne peuvent pas recevoir */
  | { etat: "refus"; raison: string };

/** Une réservation qui se déplace : elle occupe une table, ou en attend une */
export const deplacable = (r: Pick<Reservation, "statut">): boolean => occupeUneTable(r.statut);
const memes = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((x) => b.some((y) => cleNom(x) === cleNom(y)));
/** « la table 7 », « les tables 50 et 60 » */
export const nomTables = (noms: readonly string[]): string => (noms.length > 1 ? `les tables ${enumerer(noms)}` : `la table ${noms[0] ?? ""}`);
/** « à la table 7 », « aux tables 50 et 60 » */
export const aTables = (noms: readonly string[]): string => (noms.length > 1 ? `aux tables ${enumerer(noms)}` : `à la table ${noms[0] ?? ""}`);
const majuscule = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
/** « Camille Essai (2) à 13:15 » */
export const quiQuand = (r: Pick<Reservation, "nom" | "prenom" | "prenom_fiche" | "couverts" | "heure">): string => `${nomComplet(r)} (${r.couverts}) à ${r.heure}`;
/** « La table 7 est prise par Camille Essai (2) à 13:15 » */
export function phrasePrise(tables: readonly string[], occupants: readonly Reservation[]): string {
  // Dans un groupe de tables, on ne nomme que celles qui sont prises
  const prises = tables.filter((n) => occupants.some((o) => tablesDe(o.table_label).some((x) => cleNom(x) === cleNom(n)))), noms = prises.length > 0 ? prises : tables;
  return `${majuscule(nomTables(noms))} ${noms.length > 1 ? "sont prises" : "est prise"} par ${enumerer(occupants.map(quiQuand))}`;
}
/** Pourquoi une zone ne reçoit personne sur ce service : le jardin fermé (réglage, saison, pluie annoncée), ou la zone réglée « fermée ». Vide : elle est ouverte */
function zoneFermee(zone: ZoneResa, r: Pick<Reservation, "jour" | "service">, reglages: ReglagesResa): string[] {
  const jardin = zone === "jardin" ? jardinDu(r.jour, r.service, reglages) : null;
  return [
    ...(jardin && !jardin.ouvert ? [`Le jardin est fermé sur ce service : ${jardin.motif}.`] : []),
    ...(reglages.enLigne.zones[r.service][zone] === "fermee" ? [`${LIBELLE_ZONE[zone]} : zone fermée le ${r.service} (réglage « Zones par service »).`] : []),
  ];
}
/** Ce qui prévient sans empêcher : zone fermée sur ce service, tables bloquées sur le plan, ou fermées à l'heure d'arrivée. null : rien à dire */
function reserveDe(noms: readonly string[], plan: PlanSalle, r: Reservation, reglages: ReglagesResa): string | null {
  const bloquees = toutesTables(plan).filter((t) => t.bloquee && noms.some((n) => cleNom(n) === cleNom(t.nom))).map((t) => t.nom), zone = zoneDesTables(noms, plan);
  const phrases = [...(zone ? zoneFermee(zone, r, reglages) : []), ...(bloquees.length > 0 ? [`${majuscule(nomTables(bloquees))} ${bloquees.length > 1 ? "sont bloquées" : "est bloquée"} sur le plan.`] : []), ...phrasesHorsHeures(ecrireTables([...noms]), plan, r, reglages)];
  return phrases.length > 0 ? phrases.join(" ") : null;
}

/**
 * Où va cette réservation si on la lâche sur une table : une fonction prête à répondre table par table (le plan la
 * demande pour toutes, pendant le geste). L'occupation se lit sur tout le temps de table de la réservation, sans elle.
 *
 * Une réservation d'une seule table va sur la table visée, assez grande ou non (« Trop petite » se force à la main).
 * Une réservation sur plusieurs tables se déplace d'un bloc : le groupe du plan qui contient la table visée et convient à
 * son nombre de couverts, sinon la table visée si elle suffit, sinon des voisines réunies autour d'elle, sinon refus.
 * Une réservation sans table prend la table visée si elle suffit, sinon le groupe, sinon les voisines ; à défaut, la table seule, à forcer.
 * Entre plusieurs possibilités : d'abord celle qui est entièrement libre et ouverte, puis celle qui dérange le moins de monde.
 */
export function destinations(plan: PlanSalle, liste: Reservation[], r: Reservation, reglages: ReglagesResa, maintenant?: Maintenant): (table: string) => Destination {
  const prises = tablesPrises(liste, r, reglages, r.id, maintenant), siennes = tablesDe(r.table_label), n = r.couverts;
  const rang = (id: string) => { const i = plan.ordre.indexOf(cleGroupe(id)); return i < 0 ? plan.ordre.length : i; };
  const occupants = (noms: readonly string[]) => { const m = new Map<string, Reservation>(); for (const x of noms) for (const o of prises.get(cleNom(x)) ?? []) m.set(o.id, o); return [...m.values()].sort((a, b) => a.heure.localeCompare(b.heure)); };
  return (nom) => {
    const salle = plan.salles.find((s) => s.tables.some((t) => cleNom(t.nom) === cleNom(nom))), visee = salle?.tables.find((t) => cleNom(t.nom) === cleNom(nom));
    if (!salle || !visee) return { etat: "refus", raison: "Cette table n'est plus dans les plans de salle." };
    if (siennes.some((x) => cleNom(x) === cleNom(nom))) return { etat: "meme" };
    const prete = (t: { id: string; bloquee?: boolean }) => !t.bloquee && tableOuverte({ id: t.id, zone: salle.zone }, r, reglages);
    const seule = [visee.nom], suffit = visee.max >= n;
    const groupes = plan.groupes.filter((g) => g.salle === salle.id && n >= g.min && n <= g.max && g.tables.some((x) => cleNom(x) === cleNom(nom)))
      .map((g) => ({ g, tables: g.tables.flatMap((x) => salle.tables.find((t) => cleNom(t.nom) === cleNom(x)) ?? []) })).filter((x) => x.tables.length === x.g.tables.length)
      .sort((a, b) => a.tables.reduce((s, t) => s + t.max, 0) - b.tables.reduce((s, t) => s + t.max, 0) || rang(a.g.id) - rang(b.g.id)).map((x) => x.tables.map((t) => t.nom));
    // Autour de la table visée : ce qui est libre et ouvert, plus les tables de ceux qui occupent déjà la table visée (on leur proposera l'échange)
    const chez = occupants(seule), ouvertes = salle.tables.filter((t) => t === visee || (prete(t) && (prises.get(cleNom(t.nom)) ?? []).every((o) => chez.some((c) => c.id === o.id))));
    const reunies = suffit ? null : voisinesDepuis(visee, ouvertes, n)?.groupe.map((t) => t.nom) ?? null;
    const possibles = siennes.length === 1 ? [seule] : siennes.length > 1 ? [...groupes, ...(suffit ? [seule] : []), ...(reunies ? [reunies] : [])] : [...(suffit ? [seule] : []), ...groupes, ...(reunies ? [reunies] : []), ...(suffit ? [] : [seule])];
    if (possibles.length === 0) return { etat: "refus", raison: `${phrasePlaces(seule, visee.max)}, pas assez pour ${n}, et les tables libres autour n'y suffisent pas.` };
    const vues = possibles.map((tables, i) => ({ tables, i, qui: occupants(tables), reserve: reserveDe(tables, plan, r, reglages), petit: tropPetit(ecrireTables(tables), n, plan) }));
    const peine = (v: (typeof vues)[number]) => (v.petit != null ? 5 : 0) + v.qui.length * 10 + (v.reserve ? 1 : 0);
    const v = vues.sort((a, b) => peine(a) - peine(b) || a.i - b.i)[0], cible: Cible = { tables: v.tables, zone: salle.zone };
    const petite = v.petit != null ? `${phrasePlaces(v.tables, v.petit)}, pas assez pour ${n}.` : null, reserve = [petite, v.reserve].filter(Boolean).join(" ") || null;
    if (v.qui.length > 0) return { etat: "prise", cible, occupants: v.qui, raison: `${phrasePrise(v.tables, v.qui)}.`, reserve };
    return reserve ? { etat: petite ? "petite" : "fermee", cible, raison: reserve } : { etat: "libre", cible };
  };
}

/** L'échange de deux réservations, ou pourquoi il est impossible */
export type Echange = { possible: true; versR: Cible; versAutre: Cible; autre: Reservation; reserve: string | null } | { possible: false; raison: string };
/** La zone des tables, dans le plan ; null si l'une n'y est pas */
export function zoneDesTables(noms: readonly string[], plan: PlanSalle): ZoneResa | null {
  const trouvees = noms.map((n) => toutesTables(plan).find((t) => cleNom(t.nom) === cleNom(n)));
  return trouvees.length > 0 && trouvees.every((t): t is TableSituee => !!t) ? trouvees[0].zone : null;
}
/**
 * Interchanger les tables de deux réservations : chacune prend toutes les tables de l'autre. Possible seulement si chacune
 * tient chez l'autre et qu'aucune troisième réservation n'y est pendant leur temps de table ; sinon la raison, en clair.
 */
export function echangeEntre(plan: PlanSalle, liste: Reservation[], r: Reservation, occupants: readonly Reservation[], reglages: ReglagesResa, maintenant?: Maintenant): Echange {
  const non = (raison: string): Echange => ({ possible: false, raison });
  if (occupants.length !== 1) return non(`${occupants.length} réservations occupent ces tables`);
  const autre = occupants[0], chezR = tablesDe(r.table_label), chezAutre = tablesDe(autre.table_label);
  if (chezR.length === 0) return non(`${nomComplet(r)} n'a pas encore de table`);
  if (memes(chezR, chezAutre)) return non("Elles sont déjà sur les mêmes tables");
  // Une table en commun resterait aux deux après l'échange : le serveur le refuserait toujours
  const communes = chezR.filter((x) => chezAutre.some((y) => cleNom(x) === cleNom(y)));
  if (communes.length > 0) return non(`Elles partagent déjà ${nomTables(communes)}`);
  const zoneR = zoneDesTables(chezAutre, plan), zoneAutre = zoneDesTables(chezR, plan);
  if (!zoneR || !zoneAutre) return non("Une de leurs tables n'est pas dans les plans de salle");
  for (const [x, tables] of [[r, chezAutre], [autre, chezR]] as const) if (tropPetit(ecrireTables(tables), x.couverts, plan) != null) return non(`${nomComplet(x)} (${x.couverts}) ne tient pas ${aTables(tables)} (${capaciteTables(ecrireTables(tables), plan)} places)`);
  const sansEux = liste.filter((x) => x.id !== r.id && x.id !== autre.id);
  for (const [x, tables] of [[r, chezAutre], [autre, chezR]] as const) {
    const prises = tablesPrises(sansEux, x, reglages, null, maintenant), gene = tables.flatMap((n) => prises.get(cleNom(n)) ?? [])[0];
    if (gene) return non(`${majuscule(nomTables(tables))} : aussi ${quiQuand(gene)}`);
  }
  const reserve = [reserveDe(chezAutre, plan, r, reglages), reserveDe(chezR, plan, autre, reglages)].filter(Boolean).join(" ") || null;
  return { possible: true, autre, versR: { tables: chezAutre, zone: zoneR }, versAutre: { tables: chezR, zone: zoneAutre }, reserve };
}

/** « Attribution automatique » : une autre table libre pour la réservation déplacée, dans sa zone d'abord si elle est ouverte sur ce service ; ni la table visée, ni celle qu'elle quitte. */
export function autreTable(plan: PlanSalle, liste: Reservation[], r: Reservation, visees: readonly string[], reglages: ReglagesResa, maintenant?: Maintenant): Cible | null {
  const ecartees = new Set([...tablesDe(r.table_label), ...visees].map(cleNom)), filtre = { table: (t: { nom: string }) => !ecartees.has(cleNom(t.nom)) };
  const chercher = (zone: ZoneResa | null) => { const p = proposerTables(plan, liste, r, reglages, { zone, sauf: r.id, maintenant, filtre }); return p && { tables: p.tables, zone: p.zone }; };
  return (r.zone && zoneFermee(r.zone, r, reglages).length === 0 ? chercher(r.zone) : null) ?? chercher(null);
}

/* ── Ce que l'écran envoie, et ce que le serveur vérifie ── */

/** La réservation telle que l'écran la montrait au moment du geste */
export type Attendu = { table_label: string | null; heure: string; couverts: number };
export type Mouvement = { id: string; attendu: Attendu; table_label: string | null; /** Seulement pour « remettre » : la zone d'avant */ zone?: ZoneResa | null;
  /** Seulement pour « remettre » : les réservations qui partageaient déjà ces tables avant le geste (`dejaLa`) ; elles n'ont pris la place de personne */ avec?: string[] };
export type DemandeTables = { action: "deplacer" | "interchanger" | "remettre"; jour: string; mouvements: Mouvement[]; /** L'équipe a vu l'avertissement (trop petite, bloquée, fermée) et place quand même */ forcer?: boolean };
export const attenduDe = (r: Reservation): Attendu => ({ table_label: r.table_label ?? null, heure: r.heure, couverts: r.couverts });
export const memeEtat = (r: Pick<Reservation, "table_label" | "heure" | "couverts">, a: Attendu): boolean => (r.table_label ?? "") === (a.table_label ?? "") && r.heure.slice(0, 5) === a.heure && r.couverts === a.couverts;
export const demandeDeplacer = (r: Reservation, vers: Cible, forcer = false): DemandeTables => ({ action: "deplacer", jour: r.jour, forcer, mouvements: [{ id: r.id, attendu: attenduDe(r), table_label: ecrireTables(vers.tables) }] });
export const demandeInterchanger = (r: Reservation, e: Extract<Echange, { possible: true }>): DemandeTables => ({
  action: "interchanger", jour: r.jour, forcer: e.reserve !== null,
  mouvements: [{ id: r.id, attendu: attenduDe(r), table_label: ecrireTables(e.versR.tables) }, { id: e.autre.id, attendu: attenduDe(e.autre), table_label: ecrireTables(e.versAutre.tables) }],
});
/** « Annuler » : chacun retrouve ses tables et sa zone d'avant, si personne n'a touché la réservation depuis (`apres` : ce que le serveur a rendu ; `avec` : pour chacune, ce que `dejaLa` disait avant le geste) */
export const demandeRemettre = (avant: readonly Reservation[], apres: readonly Reservation[], avec: Readonly<Record<string, string[]>> = {}): DemandeTables => ({
  action: "remettre", jour: avant[0]?.jour ?? "",
  mouvements: avant.flatMap((r) => { const x = apres.find((y) => y.id === r.id); return x ? [{ id: r.id, attendu: attenduDe(x), table_label: r.table_label ?? null, zone: r.zone ?? null, avec: avec[r.id] ?? [] }] : []; }),
});
/** Celles qui occupent déjà les tables d'une réservation pendant son temps de table : un doublon accepté plus tôt depuis la fiche */
export function dejaLa(liste: Reservation[], r: Reservation, reglages: ReglagesResa, maintenant?: Maintenant): string[] {
  const prises = tablesPrises(liste, r, reglages, r.id, maintenant);
  return [...new Set(tablesDe(r.table_label).flatMap((n) => prises.get(cleNom(n)) ?? []).map((o) => o.id))];
}

/** Ce que le serveur écrit pour chacun ; ou pourquoi il refuse. `change` : quelqu'un a touché la réservation entre-temps */
export type Controle = { ecrire: { id: string; table_label: string | null; zone: ZoneResa | null }[] } | { refus: string; change?: true };
/**
 * Le contrôle du serveur, contre le cahier de cette journée relu sous le bail : chaque réservation est encore telle que
 * l'écran la montrait, ses tables d'arrivée existent et sont libres une fois tout le monde déplacé, et assez grandes.
 * Une table prise n'est JAMAIS forcée (« remettre » retrouve seulement ceux qui y étaient déjà, `avec`) ; trop petite, bloquée ou fermée ne passe qu'avec `forcer` (jamais trop petite pour un échange).
 */
export function controlerMouvements(d: DemandeTables, plan: PlanSalle, liste: Reservation[], reglages: ReglagesResa, maintenant?: Maintenant): Controle {
  const change = (): Controle => ({ change: true, refus: "Cette réservation vient d'être modifiée sur un autre poste. Rien n'est changé : vérifiez le cahier, puis recommencez." });
  const lues: Reservation[] = [];
  for (const m of d.mouvements) {
    const r = liste.find((x) => x.id === m.id);
    if (!r || r.jour !== d.jour || !memeEtat(r, m.attendu)) return change();
    if (!deplacable(r)) return { change: true, refus: `La réservation de ${nomComplet(r)} n'occupe plus de table. Rien n'est changé.` };
    lues.push(r);
  }
  if (d.action === "interchanger") {
    const [a, b] = lues, [ma, mb] = d.mouvements;
    if (!memes(tablesDe(ma.table_label), tablesDe(b.table_label)) || !memes(tablesDe(mb.table_label), tablesDe(a.table_label))) return change();
  }
  const apres = liste.map((r) => { const m = d.mouvements.find((x) => x.id === r.id); return m ? { ...r, table_label: m.table_label } : r; });
  const ecrire: Extract<Controle, { ecrire: unknown }>["ecrire"] = [];
  for (const [i, m] of d.mouvements.entries()) {
    const r = lues[i], noms = tablesDe(m.table_label), zone = zoneDesTables(noms, plan);
    if (d.action !== "remettre" && !zone) return { refus: "Une table n'est plus dans les plans de salle. Rien n'est changé : rechargez le cahier." };
    const prises = tablesPrises(apres, r, reglages, r.id, maintenant), qui = [...new Map(noms.flatMap((n) => prises.get(cleNom(n)) ?? []).filter((o) => d.action !== "remettre" || !m.avec?.includes(o.id)).map((o) => [o.id, o])).values()];
    if (qui.length > 0) return { refus: `${phrasePrise(noms, qui)}. Rien n'est changé.` };
    // Remettre une réservation où elle était : on ne lui reproche pas d'y être à l'étroit, ni d'y être à une heure fermée
    if (d.action !== "remettre") {
      const places = tropPetit(m.table_label, r.couverts, plan), reserve = reserveDe(noms, plan, r, reglages);
      if (places != null && (!d.forcer || d.action === "interchanger")) return { refus: `${phrasePlaces(noms, places)}, pas assez pour ${r.couverts}. Rien n'est changé.` };
      if (reserve && !d.forcer) return { refus: `${reserve} Rien n'est changé.` };
    }
    ecrire.push({ id: r.id, table_label: noms.length > 0 ? (d.action === "remettre" ? m.table_label : ecrireTables(noms)) : null, zone: d.action === "remettre" ? m.zone ?? null : zone });
  }
  return { ecrire };
}
