import { fusionnerSuites } from "@/lib/reservationsSuites";
import { INFORMATION_MANQUANTE, INFORMATION_REQUISE, fusionnerDonnees, informationComplete } from "@/lib/reservationsDonnees";
import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { CADRES_REGLAGES, PLAFOND, POSITIONS_JARDIN, TYPES_PLUIE, ancienCadreDepasse, cadresChanges, estAncienCadre, estJourMois, fermeturesElargies, fusionnerTelephoneRestaurant, lireJardin, lireReglages, type CadreReglages, type Capacites, type ModifsReglages, type PositionJardin, type ReglagesResa, type TypePluie, verifierFermetures } from "@/lib/reservations";
import { validerNiveaux } from "@/lib/reservationsNiveaux";
import { nettoyerRegles, validerHeuresTables } from "@/lib/reservationsHeures";
import { toutesTables } from "@/lib/reservationsPlan";
import { accesReservations, ecrireReglages, lireCapacites, lirePlanEtab, lireReglagesEtab, lireReglagesVersion } from "../acces";
import { origineSuivi } from "../courriel";

export const runtime = "nodejs";

/**
 * Réglages du cahier de réservations (23/12/2026) : horaires, jours d'ouverture, créneaux, limites, fermetures.
 * GET : les réglages et les places (et `lienSuivi` : les e-mails peuvent-ils porter le lien de suivi du client ?
 * `plansLisibles` : l'atelier des plans de salle peut-il s'ouvrir ? ; `plan`, `planVersion`, `planEnregistre` : les plans,
 * pour l'ordre des tables et leurs heures d'ouverture).
 * PUT { reglages, capacites, cadre?, vu? } : réservé aux managers et à la direction. La page des réglages enregistre
 * cadre par cadre : elle n'envoie que les champs d'un cadre, et tout ce qui n'est pas envoyé garde sa valeur en base.
 * Les cadres sont ceux de CADRES_REGLAGES (un sous-menu en montre un ou plusieurs) : le cadre des places n'envoie que
 * `capacites` avec des réglages vides, celui du jardin que `jardin`, ceux de la réservation en ligne chacun leur part
 * de `enLigne`. Un nom de cadre d'avant les sous-menus (ANCIENS_CADRES : une page restée ouverte) porte tous les champs
 * de l'ancien cadre : il est refusé (409, `conflit` et `cadreChange`) dès qu'un cadre né de sa découpe a été enregistré
 * depuis la lecture de cette page (`ancienCadreDepasse`) ; sinon il est écrit, et les traces vont aux cadres
 * d'aujourd'hui dont le contenu change. La réponse d'un PUT réussi porte `dates` : les cadres qu'il a datés, avec leur date d'avant.
 * `cadre` et `vu` (la date de dernière modification de ce cadre lue quand la saisie a commencé) font refuser
 * (409, `conflit` et `cadreChange`) un enregistrement parti d'un cadre qu'un autre poste a changé entre-temps :
 * l'écran abandonne alors la saisie de ce cadre et montre ce qui est en base. Le serveur note dans `modifs` qui a
 * changé chaque cadre et quand : le prénom de l'employé connecté, jamais son adresse e-mail.
 * Les places à l'abri (salle et pergolas ensemble) et au jardin restent celles d'Objectifs : une seule valeur pour
 * le cahier et le taux de remplissage. La part des pergolas, elle, est un réglage du cahier.
 */
export async function GET(req: NextRequest) {
  const a = await accesReservations(req);
  if ("erreur" in a) return a.erreur;
  try {
    const reglages = await lireReglagesEtab(a.etabId);
    const [capacites, plans] = await Promise.all([lireCapacites(a.etabId, reglages), lirePlanEtab(a.etabId).catch(() => null)]);
    return NextResponse.json({ reglages, capacites, modifiable: a.manager, lienSuivi: origineSuivi() != null, plansLisibles: !!plans, plan: plans?.plan ?? null, planVersion: plans?.version ?? null, planEnregistre: plans?.enregistre ?? false });
  } catch {
    return NextResponse.json({ error: "Les réglages du cahier n'ont pas pu être lus. Réessayez." }, { status: 500 });
  }
}

async function ecrireCapacite(etabId: string, cle: string, valeur: number): Promise<string | null> {
  const { data: lignes, error } = await supabaseAdmin.from("objectifs").update({ valeur, updated_at: new Date().toISOString() })
    .eq("etablissement_id", etabId).eq("cle", cle).is("periode_debut", null).select("id");
  if (error) return error.message;
  if ((lignes ?? []).length > 0) return null;
  const { error: e2 } = await supabaseAdmin.from("objectifs").insert({ etablissement_id: etabId, cle, valeur, unite: "couverts" });
  return e2?.message ?? null;
}

/** Le prénom de la personne connectée, d'après sa fiche employé ; à défaut le nom de son profil. Jamais une adresse e-mail : vide plutôt. */
async function prenomDe(userId: string): Promise<string> {
  const propre = (v: unknown) => (typeof v === "string" && !v.includes("@") ? v.trim().slice(0, 60) : "");
  try {
    const { data: fiches } = await supabaseAdmin.from("employes").select("prenom, actif").eq("auth_user_id", userId).limit(5);
    const fiche = (fiches ?? []).find((f) => f.actif !== false && propre(f.prenom)) ?? (fiches ?? []).find((f) => propre(f.prenom));
    if (fiche) return propre(fiche.prenom);
    const { data: profil } = await supabaseAdmin.from("profiles").select("display_name").eq("id", userId).maybeSingle();
    return propre(profil?.display_name).split(/\s+/)[0] ?? "";
  } catch {
    return "";
  }
}

type Corps = { reglages: Record<string, unknown>; capacites?: { salle?: unknown; pergolas?: unknown; jardin?: unknown }; cadre?: unknown; vu?: unknown };
const refus = (error: string, status: number, plus?: Record<string, unknown>) => NextResponse.json({ error, ...plus }, { status });

export async function PUT(req: NextRequest) {
  const a = await accesReservations(req);
  if ("erreur" in a) return a.erreur;
  if (!a.manager) return refus("Les réglages du cahier sont réservés aux managers et à la direction.", 403);
  const corps = (await req.json().catch(() => null)) as Corps | null;
  if (!corps?.reglages || typeof corps.reglages !== "object") return refus("Réglages illisibles.", 400);
  const recus = corps.reglages;

  // Les places sont contrôlées avant toute écriture. Une place laissée vide n'est pas touchée (l'écran refuse de la vider).
  const lues: Record<"salle" | "pergolas" | "jardin", number | null> = { salle: null, pergolas: null, jardin: null };
  for (const zone of ["salle", "pergolas", "jardin"] as const) {
    const brut = corps.capacites?.[zone];
    if (brut === undefined || brut === null || brut === "") continue;
    const n = Number(brut);
    if (!Number.isInteger(n) || n < 1 || n > PLAFOND.places) return refus(`Le nombre de places doit être un entier entre 1 et ${PLAFOND.places}.`, 400);
    lues[zone] = n;
  }
  // Les niveaux d'habitués : un nom ou un seuil en double est refusé ici, la relecture (lireReglages) le laisserait tomber en silence
  if (recus.habitues !== undefined) {
    const n = validerNiveaux(recus.habitues);
    if ("erreur" in n) return refus(`Habitués : ${n.erreur} Rien n'est enregistré.`, 400);
  }
  // Les heures d'ouverture des tables : dites ici règle par règle, la relecture laisserait tomber une règle bancale
  const heures = recus.heuresTables === undefined ? null : validerHeuresTables(recus.heuresTables);
  if (heures && "erreur" in heures) return refus(`${heures.erreur} Rien n'est enregistré.`, 400);
  // Les fermetures : une date qui manque ou une fin avant le début est dite ici, la relecture laisserait tomber la ligne
  const fermetures = recus.fermetures === undefined ? null : verifierFermetures(recus.fermetures);
  if (fermetures) return refus(`${fermetures} Rien n'est enregistré.`, 400);
  const cadre = CADRES_REGLAGES.includes(corps.cadre as CadreReglages) ? (corps.cadre as CadreReglages) : null;
  // Une page restée ouverte sur la version d'avant les sous-menus envoie le nom d'un ancien cadre, avec tous ses champs
  const ancien = estAncienCadre(corps.cadre) ? corps.cadre : null;
  const vu = typeof corps.vu === "string" ? corps.vu : null;
  const [{ data: etab }, par] = await Promise.all([
    supabaseAdmin.from("etablissements").select("jours_fermeture").eq("id", a.etabId).maybeSingle(),
    prenomDe(a.userId),
  ]);
  const joursFermeture = (etab?.jours_fermeture as number[] | null) ?? [];

  /** Les places partent en premier, une seule fois : vrai dès qu'elles sont écrites dans Objectifs */
  let placesEcrites = false;
  /**
   * Les réglages à écrire, à partir de ceux de la base : tout ce que le corps ne dit pas garde sa valeur (la page
   * enregistre cadre par cadre, et une page restée ouverte sur une version d'avant n'efface rien de ce qu'elle ne connaît pas).
   */
  const composer = async (avant: ReglagesResa): Promise<{ reponse: NextResponse } | { reglages: ReglagesResa; places: [string, number][] }> => {
    // Le cadre a été changé sur un autre poste depuis que cet écran l'a lu : on ne l'écrase pas en silence
    if (cadre && (avant.modifs[cadre]?.le ?? null) !== vu) {
      const autre = avant.modifs[cadre]?.par;
      return { reponse: refus(`Ce cadre vient d'être changé sur un autre poste${autre ? `, par ${autre}` : ""}. ${placesEcrites ? "Les places sont enregistrées, mais pas le reste" : "Rien n'est enregistré"} : la page montre maintenant les réglages actuels de ce cadre. Refaites votre changement, puis enregistrez.`, 409, { conflit: true, cadreChange: true }) };
    }
    // Une page d'avant les sous-menus : son envoi porte tout un ancien cadre, lu parfois la veille. On ne le laisse pas
    // passer par-dessus ce qu'un cadre d'aujourd'hui, né de sa découpe, a enregistré depuis
    if (ancien && ancienCadreDepasse(avant.modifs, ancien, vu)) {
      return { reponse: refus(`Cette page est restée ouverte sur une ancienne version des réglages, et ce cadre a été changé depuis. ${placesEcrites ? "Les places sont enregistrées, mais pas le reste" : "Rien n'est enregistré"} : rechargez la page, puis refaites votre changement.`, 409, { conflit: true, cadreChange: true }) };
    }
    // Une page d'avant les fermetures au service près ne connaît pas leurs services : « fermé à partir du soir » deviendrait la journée entière
    if (fermeturesElargies(recus.fermetures, avant.fermetures)) {
      return { reponse: refus(`Cette page est restée ouverte sur une ancienne version des réglages, qui ne connaît pas les fermetures d'un seul service. ${placesEcrites ? "Les places sont enregistrées, mais pas le reste" : "Rien n'est enregistré"} : rechargez la page, puis refaites votre changement.`, 409, { conflit: true, cadreChange: true }) };
    }
    const pergolas = corps.capacites && "pergolas" in corps.capacites ? lues.pergolas : avant.placesPergolas;
    // Objectifs garde l'abri entier (salle et pergolas ensemble) : le taux de remplissage des analyses ne change pas
    const places: [string, number][] = [];
    if (lues.salle != null) {
      const abri = lues.salle + (pergolas ?? 0);
      if (abri > PLAFOND.places) return { reponse: refus(`Salle et pergolas ensemble : ${PLAFOND.places} places au plus.`, 400) };
      places.push(["capacite_salle", abri]);
    }
    if (lues.jardin != null) places.push(["capacite_jardin", lues.jardin]);

    // Les règles en ligne se fusionnent champ par champ : ce que l'écran n'envoie pas, ou envoie de travers, garde sa valeur
    const recu = (recus as { enLigne?: unknown }).enLigne;
    const e = (recu && typeof recu === "object" ? recu : {}) as Record<string, unknown>;
    const z = (e.zones && typeof e.zones === "object" ? e.zones : {}) as Record<string, Record<string, unknown> | undefined>;
    const enLigne = lireReglages({ enLigne: avant.enLigne }).enLigne;
    const fusion = lireReglages({ enLigne: { ...e, zones: { midi: { ...enLigne.zones.midi, ...z.midi }, soir: { ...enLigne.zones.soir, ...z.soir } } } }).enLigne;
    for (const cle of ["confirmationAuto", "avanceMaxJours", "delaiMinutes"] as const) if (!(cle in e)) (fusion[cle] as number | null) = enLigne[cle];
    // L'ouverture au public et les e-mails ne changent que sur un oui ou un non explicite : une page restée ouverte
    // sur une version d'avant ne referme pas (et n'ouvre pas) la réservation en ligne en enregistrant
    for (const cle of ["ouvert", "emails", "rappel"] as const) fusion[cle] = typeof e[cle] === "boolean" ? (e[cle] as boolean) : enLigne[cle];
    // Ouvrir au public sans le verrou ni le compteur d'essais en base, c'est une page qui propose des horaires et refuse
    // toutes les demandes : on le dit ici plutôt qu'au premier client
    if (fusion.ouvert && !enLigne.ouvert) {
      const sondes = await Promise.all((["reservation_verrous", "reservation_essais"] as const).map((table) => supabaseAdmin.from(table).select("*", { count: "exact", head: true })));
      if (sondes.some((r) => r.error)) {
        return { reponse: refus("La réservation en ligne ne peut pas encore être ouverte : la base n'est pas prête (migration « reservations_en_ligne » à appliquer). Rien n'est enregistré.", 409) };
      }
    }
    // Le rappel de la veille ne part qu'avec le journal (un seul rappel par réservation) et le jeton du lien de suivi
    if (fusion.rappel && !enLigne.rappel) {
      const [journal, jeton] = await Promise.all([
        supabaseAdmin.from("reservation_journal").select("*", { count: "exact", head: true }),
        supabaseAdmin.from("reservations").select("jeton", { count: "exact", head: true }),
      ]);
      if (journal.error || jeton.error) {
        return { reponse: refus("Le rappel de la veille ne peut pas encore être activé : la base n'est pas prête (migration « reservations_suivi » à appliquer). Rien n'est enregistré.", 409) };
      }
      if (!origineSuivi()) {
        return { reponse: refus("Le rappel de la veille ne peut pas encore être activé : l'adresse publique de l'application n'est pas réglée, le lien de confirmation ne peut pas être fabriqué. Rien n'est enregistré.", 409) };
      }
    }
    // Les e-mails d'après la visite s'appuient sur deux types du journal : la base dit si elle les connaît. L'essai vise une
    // réservation qui n'existe pas, rien ne s'écrit dans aucun cas (type refusé, 23514 ; ou réservation inconnue, 23503)
    const suites = fusionnerSuites(avant.suites, (recus as { suites?: unknown }).suites);
    if ("erreur" in suites) return { reponse: refus(suites.erreur, 400) };
    if ((suites.valeur.absence && !avant.suites.absence) || (suites.valeur.avis && !avant.suites.avis)) {
      const { error } = await supabaseAdmin.from("reservation_journal").insert({ reservation_id: "00000000-0000-4000-8000-000000000000", etablissement_id: a.etabId, type: "avis", issue: "en_cours" });
      if (error?.code !== "23503") return { reponse: refus("Ces e-mails ne peuvent pas encore être activés : la base n'est pas prête (migration « reservations_suites_visite » à appliquer). Rien n'est enregistré.", 409) };
    }
    // Les données des clients : la direction seule ; pas d'ouverture au public sans dire qui en répond et où écrire
    const donneesRecues = (recus as { donnees?: unknown }).donnees;
    if (donneesRecues !== undefined && !a.direction) return { reponse: refus("Les données des clients se règlent par la direction. Rien n'est enregistré.", 403) };
    const donnees = fusionnerDonnees(avant.donnees, donneesRecues);
    if ("erreur" in donnees) return { reponse: refus(`${donnees.erreur} Rien n'est enregistré.`, 400) };
    if (fusion.ouvert && !informationComplete(donnees.valeur)) {
      if (!enLigne.ouvert) return { reponse: refus(`${INFORMATION_MANQUANTE} Rien n'est enregistré.`, 409) };
      // Déjà ouverte : seul l'enregistrement qui viderait l'information est refusé, pas les autres cadres
      if (informationComplete(avant.donnees)) return { reponse: refus(`${INFORMATION_REQUISE} Rien n'est enregistré.`, 409) };
    }
    for (const sv of ["midi", "soir"] as const) for (const zone of ["salle", "pergolas", "jardin"] as const) if (!["en_ligne", "main", "fermee"].includes(z[sv]?.[zone] as string)) fusion.zones[sv][zone] = enLigne.zones[sv][zone];
    // Le jardin : ce que l'écran n'envoie pas garde sa valeur (une page restée sur une version d'avant n'envoie que
    // l'ancien « jardinOuvert », qui ne change alors rien). « Selon la saison » ne s'enregistre qu'avec ses deux dates :
    // aucune date n'est supposée à la place du restaurateur. Les services rouverts à la main malgré la pluie restent
    // ceux de la base : ils se changent depuis le cahier (route /api/reservations/jardin).
    const jardinRecu = (recus as { jardin?: unknown }).jardin;
    let jardin = avant.jardin;
    if (jardinRecu && typeof jardinRecu === "object") {
      const jr = jardinRecu as { position?: unknown; saison?: { du?: unknown; au?: unknown } | null; pluie?: { actif?: unknown; types?: unknown } };
      if (!POSITIONS_JARDIN.includes(jr.position as PositionJardin)) return { reponse: refus("Jardin : choisissez Ouvert, Fermé ou Selon la saison. Rien n'est enregistré.", 400) };
      if (jr.position === "saison" && !(estJourMois(jr.saison?.du) && estJourMois(jr.saison?.au))) {
        return { reponse: refus("Jardin selon la saison : indiquez le premier et le dernier jour de la saison. Rien n'est enregistré.", 400) };
      }
      if (jr.pluie?.actif === true && !(Array.isArray(jr.pluie.types) && jr.pluie.types.some((t) => TYPES_PLUIE.includes(t as TypePluie)))) {
        return { reponse: refus("Jardin et pluie : cochez au moins un temps qui ferme le jardin. Rien n'est enregistré.", 400) };
      }
      jardin = lireJardin({ position: jr.position, saison: jr.saison ?? avant.jardin.saison, pluie: jr.pluie ?? avant.jardin.pluie, malgrePluie: avant.jardin.malgrePluie });
    }
    // Le téléphone du restaurant : ce que l'écran n'envoie pas garde sa valeur ; vide l'efface ; un numéro illisible est
    // refusé ici, pour qu'il ne disparaisse pas en silence des pages et des e-mails
    const tel = fusionnerTelephoneRestaurant(avant.telephoneRestaurant, (recus as { telephoneRestaurant?: unknown }).telephoneRestaurant);
    if ("erreur" in tel) return { reponse: refus(tel.erreur, 400) };
    // Les tables nommées par les règles d'heures doivent être au plan ; celles retirées depuis en sortent
    let heuresTables = avant.heuresTables;
    if (heures) {
      const plans = await lirePlanEtab(a.etabId).catch(() => null);
      if (!plans) return { reponse: refus("Les plans de salle n'ont pas pu être lus. Rien n'est enregistré, réessayez.", 500) };
      const n = nettoyerRegles(heures.regles, new Set(toutesTables(plans.plan).map((t) => t.id)), avant.heuresTables);
      if ("erreur" in n) return { reponse: refus(`${n.erreur} Rien n'est enregistré.`, 400) };
      heuresTables = n.regles;
    }
    // Tout part des réglages de la base : horaires, jours d'ouverture, écart, limites et fermetures compris, qu'un
    // cadre qui ne les porte pas ne remet donc pas à leur valeur de départ. Les traces `modifs` ne viennent jamais de l'écran.
    return { reglages: lireReglages({ ...avant, ...recus, jardin, heuresTables, enLigne: fusion, placesPergolas: pergolas, telephoneRestaurant: tel.valeur, suites: suites.valeur, donnees: donnees.valeur, modifs: avant.modifs }, joursFermeture), places };
  };

  // On n'écrit que si les réglages n'ont pas changé depuis leur lecture. Changés entre-temps (« Ouvrir quand même »
  // fait au même moment depuis le cahier, ou un autre cadre enregistré sur un autre poste) : on relit, on recompose
  // à partir des réglages frais, et on refait une fois. Rien de ce que l'autre a écrit n'est perdu.
  let reglages: ReglagesResa | null = null, issue: "ok" | "conflit" | "erreur" = "conflit";
  // Les cadres que cet enregistrement date, avec leur date d'avant : la page s'en sert pour ne pas prendre pour
  // « un autre poste » le cadre que son propre envoi vient de changer (créneaux retirés avec les horaires ou l'écart)
  let dates: Partial<Record<CadreReglages, string | null>> = {};
  // Les places d'avant le premier essai : au second, celles de la base sont déjà les nouvelles
  let placesDepart: Capacites | null = null;
  for (let essai = 0; essai < 2 && issue === "conflit"; essai++) {
    let avant: ReglagesResa, version: string | null, placesAvant: Capacites;
    try {
      ({ reglages: avant, version } = await lireReglagesVersion(a.etabId));
      placesAvant = placesDepart ?? await lireCapacites(a.etabId, avant);
      placesDepart = placesAvant;
    } catch {
      return refus(placesEcrites ? "Les places sont enregistrées, mais pas le reste : les réglages n'ont pas pu être relus. Réessayez." : "Les réglages du cahier n'ont pas pu être lus. Rien n'est enregistré.", 500);
    }
    const compose = await composer(avant);
    if ("reponse" in compose) return compose.reponse;
    // Les places d'abord : si elles échouent, rien n'est enregistré, et la part des pergolas ne se retrouve pas
    // appliquée à un ancien total.
    if (!placesEcrites) {
      for (const [cle, n] of compose.places) {
        const echec = await ecrireCapacite(a.etabId, cle, n);
        if (echec) return refus("Les réglages n'ont pas pu être enregistrés. Réessayez.", 500);
      }
      placesEcrites = compose.places.length > 0;
    }
    // Qui a changé quoi : seuls les cadres dont le contenu change prennent la date et le prénom
    const placesApres: Capacites = { ...placesAvant };
    if (lues.salle != null) { placesApres.salle = lues.salle; placesApres.pergolas = compose.reglages.placesPergolas; }
    else if (compose.reglages.placesPergolas !== avant.placesPergolas) placesApres.pergolas = compose.reglages.placesPergolas;
    if (lues.jardin != null) placesApres.jardin = lues.jardin;
    const modifs: ModifsReglages = { ...avant.modifs }, le = new Date().toISOString();
    dates = {};
    for (const c of cadresChanges(avant, compose.reglages, placesAvant, placesApres)) { dates[c] = avant.modifs[c]?.le ?? null; modifs[c] = { le, par }; }
    reglages = { ...compose.reglages, modifs };
    issue = await ecrireReglages(a.etabId, a.userId, reglages, version);
  }
  const debut = placesEcrites ? "Les places sont enregistrées, mais pas le reste" : "Rien n'est enregistré";
  if (issue === "conflit") return refus(`${debut} : les réglages viennent d'être changés sur un autre poste. La page les relit : vérifiez, puis enregistrez à nouveau.`, 409, { conflit: true });
  if (issue === "erreur" || !reglages) return refus(`${debut} : l'enregistrement n'a pas abouti. Réessayez.`, 500);
  const capacites = await lireCapacites(a.etabId, reglages).catch(() => null);
  if (!capacites) return refus("Réglages enregistrés, mais leur relecture a échoué. Rechargez la page.", 500);
  return NextResponse.json({ reglages, capacites, dates, modifiable: true, lienSuivi: origineSuivi() != null });
}
