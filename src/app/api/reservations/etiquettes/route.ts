import { NextRequest, NextResponse } from "next/server";
import { CLE_ETIQUETTES, familleReservations, catalogueVisible, categorieFixePerdue, validerCatalogue, type CatalogueEtiquettes } from "@/lib/reservationsEtiquettes";
import { accesReservations, ecrireParam } from "../acces";
import { lireCatalogueEtab } from "../etiquettes";

export const runtime = "nodejs";

/**
 * Le catalogue des étiquettes du fichier clients (26/12/2026) : catégories ordonnées, couleur, étiquettes.
 * Réservé à qui a le cahier (accesReservations) et borné à l'établissement en cours.
 * GET : { catalogue, modifiable, enregistre, version? }.
 *   `catalogue` : entier pour un manager ou la direction ; SANS les catégories réservées pour un équipier (ni leur nom,
 *   ni leurs étiquettes). `enregistre` à faux : c'est le catalogue de départ, rien n'est encore en base.
 *   `version` (managers et direction) : à renvoyer avec le PUT.
 * PUT { catalogue, version } : managers et direction seulement (403 sinon). Le catalogue entier est contrôlé
 *   (validerCatalogue) puis écrit dans `etablissement_params` (clé « reservations_etiquettes ») avec la garde de
 *   version : 409 { conflit: true } si un autre poste l'a changé depuis la lecture. Aucune fiche client n'est touchée :
 *   une étiquette retirée du catalogue reste sur les fiches, rangée dans « Autres ».
 *   Les catégories VIP et Allergies, présentes dans le catalogue en place, ne se suppriment pas (400) : les
 *   propositions de clients s'y appuient. 200 { catalogue, version, enregistre: true }.
 * Deux familles dans la même clé (27/12/2026) : `categories` (fiches clients) et `reservations` (réservations). Le GET
 *   rend toujours les deux (celle de départ si rien n'est enregistré) ; un PUT qui n'envoie pas `reservations` (page
 *   restée ouverte depuis l'ancienne version) garde celle qui est en base.
 * 400 catalogue refusé (message à montrer tel quel) ; 500 base muette.
 */
const non = (error: string, status: number, plus?: Record<string, unknown>) => NextResponse.json({ error, ...plus }, { status });
const ILLISIBLE = "Le catalogue des étiquettes n'a pas pu être lu. Réessayez.";

const entier = (c: CatalogueEtiquettes): CatalogueEtiquettes => ({ ...c, reservations: familleReservations(c).categories });

export async function GET(req: NextRequest) {
  const a = await accesReservations(req);
  if ("erreur" in a) return a.erreur;
  try {
    const lu = await lireCatalogueEtab(a.etabId);
    return NextResponse.json({ catalogue: catalogueVisible(entier(lu.catalogue), a.manager), modifiable: a.manager, enregistre: lu.enregistre, ...(a.manager ? { version: lu.version } : {}) });
  } catch {
    return non(ILLISIBLE, 500);
  }
}

export async function PUT(req: NextRequest) {
  const a = await accesReservations(req);
  if ("erreur" in a) return a.erreur;
  if (!a.manager) return non("Le catalogue des étiquettes est réservé aux managers et à la direction.", 403);
  const corps = (await req.json().catch(() => null)) as { catalogue?: unknown; version?: unknown } | null;
  if (!corps || typeof corps !== "object") return non("Envoi illisible.", 400);
  const v = validerCatalogue(corps.catalogue);
  if ("erreur" in v) return non(v.erreur, 400);
  const version = typeof corps.version === "string" && corps.version ? corps.version : null;
  let perdue, voulu = v.catalogue;
  try {
    const enBase = (await lireCatalogueEtab(a.etabId)).catalogue;
    perdue = categorieFixePerdue(enBase, voulu);
    // Une page d'avant la famille « pour les réservations » ne l'envoie pas : celle qui est enregistrée reste
    if (!voulu.reservations && enBase.reservations) {
      const complet = validerCatalogue({ ...voulu, reservations: enBase.reservations });
      if ("erreur" in complet) return non(complet.erreur, 400);
      voulu = complet.catalogue;
    }
  } catch { return non(ILLISIBLE, 500); }
  if (perdue) return non(`La catégorie « ${perdue.nom} » sert aux propositions de clients : renommez-la ou changez ses étiquettes, elle ne se supprime pas.`, 400);
  const issue = await ecrireParam(a.etabId, a.userId, CLE_ETIQUETTES, voulu, version);
  if (issue === "conflit") return non("Les étiquettes ont été changées sur un autre poste pendant votre saisie. La page les relit : refaites votre changement.", 409, { conflit: true });
  if (issue === "erreur") return non("Les étiquettes n'ont pas pu être enregistrées. Réessayez.", 500);
  try {
    const lu = await lireCatalogueEtab(a.etabId);
    return NextResponse.json({ catalogue: entier(lu.catalogue), version: lu.version, enregistre: true });
  } catch {
    return non("Les étiquettes sont enregistrées, mais n'ont pas pu être relues. Rechargez la page.", 500);
  }
}
