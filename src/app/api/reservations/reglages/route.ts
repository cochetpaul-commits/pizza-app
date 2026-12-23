import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { PLAFOND, POSITIONS_JARDIN, TYPES_PLUIE, estJourMois, fusionnerTelephoneRestaurant, lireJardin, lireReglages, type PositionJardin, type TypePluie } from "@/lib/reservations";
import { accesReservations, ecrireReglages, lireCapacites, lireReglagesEtab, lireReglagesVersion } from "../acces";
import { origineSuivi } from "../courriel";

export const runtime = "nodejs";

/**
 * Réglages du cahier de réservations (23/12/2026) : horaires, jours d'ouverture, créneaux, limites, fermetures.
 * GET : les réglages et les places (et `lienSuivi` : les e-mails peuvent-ils porter le lien de suivi du client ?). PUT { reglages, capacites } : réservé aux managers et à la direction.
 * Les places à l'abri (salle et pergolas ensemble) et au jardin restent celles d'Objectifs : une seule valeur pour
 * le cahier et le taux de remplissage. La part des pergolas, elle, est un réglage du cahier.
 */
export async function GET(req: NextRequest) {
  const a = await accesReservations(req);
  if ("erreur" in a) return a.erreur;
  try {
    const reglages = await lireReglagesEtab(a.etabId);
    const capacites = await lireCapacites(a.etabId, reglages);
    return NextResponse.json({ reglages, capacites, modifiable: a.manager, lienSuivi: origineSuivi() != null });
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

export async function PUT(req: NextRequest) {
  const a = await accesReservations(req);
  if ("erreur" in a) return a.erreur;
  if (!a.manager) return NextResponse.json({ error: "Les réglages du cahier sont réservés aux managers et à la direction." }, { status: 403 });
  const corps = (await req.json().catch(() => null)) as { reglages?: unknown; capacites?: { salle?: unknown; pergolas?: unknown; jardin?: unknown } } | null;
  if (!corps?.reglages || typeof corps.reglages !== "object") return NextResponse.json({ error: "Réglages illisibles." }, { status: 400 });

  // Les places sont contrôlées avant toute écriture. Une place laissée vide n'est pas touchée (l'écran refuse de la vider).
  const lues: Record<"salle" | "pergolas" | "jardin", number | null> = { salle: null, pergolas: null, jardin: null };
  for (const zone of ["salle", "pergolas", "jardin"] as const) {
    const brut = corps.capacites?.[zone];
    if (brut === undefined || brut === null || brut === "") continue;
    const n = Number(brut);
    if (!Number.isInteger(n) || n < 1 || n > PLAFOND.places) return NextResponse.json({ error: `Le nombre de places doit être un entier entre 1 et ${PLAFOND.places}.` }, { status: 400 });
    lues[zone] = n;
  }
  // Ce que le corps ne dit pas garde sa valeur en base : une page restée ouverte sur une version d'avant les
  // exceptions ou les pergolas ne doit pas les effacer en enregistrant.
  let avant, version: string | null;
  try { ({ reglages: avant, version } = await lireReglagesVersion(a.etabId)); } catch {
    return NextResponse.json({ error: "Les réglages du cahier n'ont pas pu être lus. Rien n'est enregistré." }, { status: 500 });
  }
  const pergolas = corps.capacites && "pergolas" in corps.capacites ? lues.pergolas : avant.placesPergolas;
  // Objectifs garde l'abri entier (salle et pergolas ensemble) : le taux de remplissage des analyses ne change pas
  const places: [string, number][] = [];
  if (lues.salle != null) {
    const abri = lues.salle + (pergolas ?? 0);
    if (abri > PLAFOND.places) return NextResponse.json({ error: `Salle et pergolas ensemble : ${PLAFOND.places} places au plus.` }, { status: 400 });
    places.push(["capacite_salle", abri]);
  }
  if (lues.jardin != null) places.push(["capacite_jardin", lues.jardin]);

  const { data: etab } = await supabaseAdmin.from("etablissements").select("jours_fermeture").eq("id", a.etabId).maybeSingle();
  // Les règles en ligne se fusionnent champ par champ : ce que l'écran n'envoie pas, ou envoie de travers, garde sa valeur
  const recu = (corps.reglages as { enLigne?: unknown }).enLigne;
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
      return NextResponse.json({ error: "La réservation en ligne ne peut pas encore être ouverte : la base n'est pas prête (migration « reservations_en_ligne » à appliquer). Rien n'est enregistré." }, { status: 409 });
    }
  }
  // Le rappel de la veille ne part qu'avec le journal (un seul rappel par réservation) et le jeton du lien de suivi
  if (fusion.rappel && !enLigne.rappel) {
    const [journal, jeton] = await Promise.all([
      supabaseAdmin.from("reservation_journal").select("*", { count: "exact", head: true }),
      supabaseAdmin.from("reservations").select("jeton", { count: "exact", head: true }),
    ]);
    if (journal.error || jeton.error) {
      return NextResponse.json({ error: "Le rappel de la veille ne peut pas encore être activé : la base n'est pas prête (migration « reservations_suivi » à appliquer). Rien n'est enregistré." }, { status: 409 });
    }
    if (!origineSuivi()) {
      return NextResponse.json({ error: "Le rappel de la veille ne peut pas encore être activé : l'adresse publique de l'application n'est pas réglée, le lien de confirmation ne peut pas être fabriqué. Rien n'est enregistré." }, { status: 409 });
    }
  }
  for (const sv of ["midi", "soir"] as const) for (const zone of ["salle", "pergolas", "jardin"] as const) if (!["en_ligne", "main", "fermee"].includes(z[sv]?.[zone] as string)) fusion.zones[sv][zone] = enLigne.zones[sv][zone];
  // Le jardin : ce que l'écran n'envoie pas garde sa valeur (une page restée sur une version d'avant n'envoie que
  // l'ancien « jardinOuvert », qui ne change alors rien). « Selon la saison » ne s'enregistre qu'avec ses deux dates :
  // aucune date n'est supposée à la place du restaurateur. Les services rouverts à la main malgré la pluie restent
  // ceux de la base : ils se changent depuis le cahier (route /api/reservations/jardin).
  const jardinRecu = (corps.reglages as { jardin?: unknown }).jardin;
  let jardin = avant.jardin;
  if (jardinRecu && typeof jardinRecu === "object") {
    const jr = jardinRecu as { position?: unknown; saison?: { du?: unknown; au?: unknown } | null; pluie?: { actif?: unknown; types?: unknown } };
    if (!POSITIONS_JARDIN.includes(jr.position as PositionJardin)) return NextResponse.json({ error: "Jardin : choisissez Ouvert, Fermé ou Selon la saison. Rien n'est enregistré." }, { status: 400 });
    if (jr.position === "saison" && !(estJourMois(jr.saison?.du) && estJourMois(jr.saison?.au))) {
      return NextResponse.json({ error: "Jardin selon la saison : indiquez le premier et le dernier jour de la saison. Rien n'est enregistré." }, { status: 400 });
    }
    if (jr.pluie?.actif === true && !(Array.isArray(jr.pluie.types) && jr.pluie.types.some((t) => TYPES_PLUIE.includes(t as TypePluie)))) {
      return NextResponse.json({ error: "Jardin et pluie : cochez au moins un temps qui ferme le jardin. Rien n'est enregistré." }, { status: 400 });
    }
    jardin = lireJardin({ position: jr.position, saison: jr.saison ?? avant.jardin.saison, pluie: jr.pluie ?? avant.jardin.pluie, malgrePluie: avant.jardin.malgrePluie });
  }
  // Le téléphone du restaurant : ce que l'écran n'envoie pas garde sa valeur ; vide l'efface ; un numéro illisible est
  // refusé ici, pour qu'il ne disparaisse pas en silence des pages et des e-mails
  const tel = fusionnerTelephoneRestaurant(avant.telephoneRestaurant, (corps.reglages as { telephoneRestaurant?: unknown }).telephoneRestaurant);
  if ("erreur" in tel) return NextResponse.json({ error: tel.erreur }, { status: 400 });
  const telephoneRestaurant = tel.valeur;
  let reglages = lireReglages({ exceptions: avant.exceptions, obligatoires: avant.obligatoires, durees: avant.durees, maxParReservation: avant.maxParReservation, retardMinutes: avant.retardMinutes, creneaux: avant.creneaux, ...corps.reglages, jardin, enLigne: fusion, placesPergolas: pergolas, telephoneRestaurant }, (etab?.jours_fermeture as number[] | null) ?? []);
  // Les places d'abord : si elles échouent, rien n'est enregistré, et la part des pergolas ne se retrouve pas
  // appliquée à un ancien total.
  for (const [cle, n] of places) {
    const echec = await ecrireCapacite(a.etabId, cle, n);
    if (echec) return NextResponse.json({ error: "Les réglages n'ont pas pu être enregistrés. Réessayez." }, { status: 500 });
  }
  // On n'écrit que si les réglages n'ont pas changé depuis leur lecture. Changés entre-temps : c'est presque toujours
  // « Ouvrir quand même » fait au même moment depuis le cahier. On relit, on reprend les services rouverts à la main
  // (la seule chose que ce volet ne règle pas), et on refait une fois ; le reste est ce que ce volet vient d'envoyer.
  let issue = await ecrireReglages(a.etabId, a.userId, reglages, version);
  if (issue === "conflit") {
    const frais = await lireReglagesVersion(a.etabId).catch(() => null);
    if (frais) {
      reglages = { ...reglages, jardin: { ...reglages.jardin, malgrePluie: frais.reglages.jardin.malgrePluie } };
      issue = await ecrireReglages(a.etabId, a.userId, reglages, frais.version);
    }
  }
  if (issue === "conflit") return NextResponse.json({ error: "Les places sont enregistrées, mais le reste des réglages vient d'être changé sur un autre poste. Fermez ce volet, rouvrez-le et recommencez." }, { status: 409 });
  if (issue === "erreur") return NextResponse.json({ error: "Les places sont enregistrées, mais pas les horaires, les alertes ni les exceptions. Réessayez." }, { status: 500 });
  const capacites = await lireCapacites(a.etabId, reglages).catch(() => null);
  if (!capacites) return NextResponse.json({ error: "Réglages enregistrés, mais leur relecture a échoué. Rechargez la page." }, { status: 500 });
  return NextResponse.json({ reglages, capacites, modifiable: true, lienSuivi: origineSuivi() != null });
}
