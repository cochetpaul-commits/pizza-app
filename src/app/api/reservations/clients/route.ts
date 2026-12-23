import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { normaliserTelephone } from "@/lib/reservations";
import { ecritureFicheClient, etiquettesUtilisees, validerFicheClient, type FicheClientEnBase } from "@/lib/reservationsEchanges";
import { ligneCreation, validerCreationClient } from "@/lib/reservationsFichier";
import { accesReservations } from "../acces";
import { absentEnBase } from "../courriel";
import { lireFicheClient } from "../clients";
import { UUID } from "../lignes";

export const runtime = "nodejs";

/**
 * La fiche client du cahier, modifiable (25/12/2026). Réservée à qui a le cahier (accesReservations) et bornée à
 * l'établissement en cours : une fiche d'un autre établissement répond 404.
 * GET ?telephone=… ou ?id=… : { client, etiquettes, droits }.
 *   `client` : la fiche (nom, prénom, civilité, e-mail, note, étiquettes, bloqué, accords pour les e-mails et les SMS
 *   d'information et leur date) et, en lecture seule, venues (cahier et avant le cahier), dernière visite, « déjà pas venu », réservations
 *   non honorées, et ses dernières réservations (10 au plus : jour, heure, couverts, statut). null s'il n'a pas de fiche.
 *   `etiquettes` : celles déjà utilisées dans le fichier de l'établissement, en ordre alphabétique.
 *   `droits.reserve` : vrai pour un manager ou la direction (bloquer, débloquer, changer les étiquettes).
 * PATCH { id, nom?, prenom?, civilite?, email?, notes?, etiquettes?, bloque?, optin_email?, optin_sms? } : seuls les champs envoyés
 *   sont contrôlés (validerFicheClient) et écrits (ecritureFicheClient). Le numéro de téléphone ne se change pas ici.
 *   `bloque` et `etiquettes` : managers et direction seulement (403 sinon). Poser l'accord à Oui exige une adresse et
 *   note la date ; changer l'adresse fait tomber l'accord ; une fiche importée que l'on change perd sa marque d'import.
 *   `optin_sms` (accord pour les SMS d'information) : Oui note la date, Non l'efface.
 *   200 { client } : la fiche relue.
 * POST { nom, telephone, prenom?, civilite?, email?, notes?, etiquettes?, langue?, optin_email?, optin_sms? } : crée une fiche
 *   hors réservation (23/12/2026, page /reservations/clients). Managers et direction seulement (403 sinon). Chaque champ
 *   est contrôlé (validerCreationClient) ; le numéro est ramené à sa seule écriture. Les accords notent leur date.
 *   201 { client } : la fiche créée, relue.
 *   409 { error, existant: { id, telephone, nom, prenom } } : ce numéro a déjà une fiche dans l'établissement ; rien
 *   n'est écrit, l'écran propose d'ouvrir la fiche existante.
 * 400 saisie refusée (message à montrer tel quel) ; 403 champ réservé ; 404 fiche introuvable ; 409 la base ne porte pas
 * encore ces colonnes (migration « reservation_clients_import » non appliquée) ; 500 base muette.
 */
const non = (error: string, status: number) => NextResponse.json({ error }, { status });

/** Les étiquettes déjà portées par les fiches de l'établissement ; liste vide si la lecture échoue (elles ne sont qu'une aide à la saisie) */
async function lireEtiquettes(etabId: string): Promise<string[]> {
  const listes: unknown[][] = [];
  try {
    for (let page = 0; page < 20; page++) {
      const { data, error } = await supabaseAdmin.from("reservation_clients").select("id, etiquettes").eq("etablissement_id", etabId).neq("etiquettes", "{}").order("id").range(page * 1000, page * 1000 + 999);
      if (error) return [];
      for (const l of data ?? []) if (Array.isArray(l.etiquettes)) listes.push(l.etiquettes as unknown[]);
      if ((data ?? []).length < 1000) break;
    }
  } catch { return []; }
  return etiquettesUtilisees(listes);
}

export async function GET(req: NextRequest) {
  const a = await accesReservations(req);
  if ("erreur" in a) return a.erreur;
  const q = req.nextUrl.searchParams, id = q.get("id"), telephone = normaliserTelephone(q.get("telephone") ?? "");
  if (id != null && !UUID.test(id)) return non("Fiche introuvable.", 400);
  if (id == null && !telephone) return NextResponse.json({ client: null, etiquettes: [], droits: { reserve: a.manager } });
  const [client, etiquettes] = await Promise.all([lireFicheClient(a.etabId, id != null ? { id } : { telephone: telephone as string }), lireEtiquettes(a.etabId)]);
  if (client === "panne") return non("La fiche du client n'a pas pu être lue. Réessayez.", 500);
  return NextResponse.json({ client, etiquettes, droits: { reserve: a.manager } });
}

export async function PATCH(req: NextRequest) {
  const a = await accesReservations(req);
  if ("erreur" in a) return a.erreur;
  const corps = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const id = typeof corps?.id === "string" ? corps.id : "";
  if (!corps || !UUID.test(id)) return non("Fiche introuvable.", 400);
  const { id: _id, ...saisie } = corps;
  void _id;
  const v = validerFicheClient(saisie, { manager: a.manager });
  if ("erreur" in v) return non(v.erreur, v.interdit ? 403 : 400);

  const { data: enBase, error } = await supabaseAdmin.from("reservation_clients").select("id, nom, prenom, civilite, email, notes, etiquettes, bloque, optin_email, optin_email_le, optin_sms, optin_sms_le, source").eq("id", id).eq("etablissement_id", a.etabId).maybeSingle();
  if (error) return absentEnBase(error) ? non("La fiche client ne peut pas encore être modifiée ici : une mise à jour de la base de données (« reservation_clients_import ») n'est pas appliquée.", 409) : non("La fiche du client n'a pas pu être lue. Réessayez.", 500);
  if (!enBase) return non("Fiche introuvable.", 404);
  const ecriture = ecritureFicheClient(enBase as unknown as FicheClientEnBase, v.valeurs, new Date().toISOString());
  if ("erreur" in ecriture) return non(ecriture.erreur, 400);
  if (Object.keys(ecriture.maj).length > 0) {
    const { data: ecrit, error: e2 } = await supabaseAdmin.from("reservation_clients").update(ecriture.maj).eq("id", id).eq("etablissement_id", a.etabId).select("id").maybeSingle();
    if (e2) { console.error("[reservations] fiche client non écrite :", e2.code ?? ""); return non("La fiche n'a pas pu être enregistrée. Réessayez.", 500); }
    if (!ecrit) return non("Fiche introuvable.", 404);
  }
  const client = await lireFicheClient(a.etabId, { id });
  if (client === "panne" || !client) return non("La fiche est enregistrée, mais n'a pas pu être relue. Fermez et rouvrez-la.", 500);
  return NextResponse.json({ client });
}

const PAS_PRETE = "Une fiche ne peut pas encore être créée ici : une mise à jour de la base de données (« reservation_clients_import ») n'est pas appliquée.";

export async function POST(req: NextRequest) {
  const a = await accesReservations(req);
  if ("erreur" in a) return a.erreur;
  if (!a.manager) return non("Créer une fiche dans le fichier clients est réservé aux managers et à la direction.", 403);
  const corps = (await req.json().catch(() => null)) as unknown;
  const v = validerCreationClient(corps, { manager: a.manager });
  if ("erreur" in v) return non(v.erreur, v.interdit ? 403 : 400);

  // Le cahier n'est tenu qu'à Bello Mio (même règle que l'import) : aucune fiche ne se crée dans le fichier d'un autre restaurant
  const { data: etab, error: erreurEtab } = await supabaseAdmin.from("etablissements").select("slug").eq("id", a.etabId).maybeSingle();
  if (erreurEtab || !etab) return non("La fiche n'a pas pu être créée. Réessayez.", 500);
  if (String(etab.slug ?? "").includes("piccola")) return non("Le cahier de réservations n'est pas ouvert pour cet établissement : aucune fiche n'est créée.", 403);

  /** Ce numéro a déjà sa fiche : on ne crée pas de doublon, on la désigne */
  const dejaLa = async () => {
    const { data, error } = await supabaseAdmin.from("reservation_clients").select("id, telephone, nom, prenom").eq("etablissement_id", a.etabId).eq("telephone", v.valeurs.telephone).maybeSingle();
    return { existant: data as { id: string; telephone: string; nom: string | null; prenom: string | null } | null, error };
  };
  const refus = (existant: { id: string; telephone: string; nom: string | null; prenom: string | null }) =>
    NextResponse.json({ error: "Ce numéro a déjà une fiche dans le fichier clients.", existant: { id: existant.id, telephone: existant.telephone, nom: existant.nom ?? "", prenom: existant.prenom ?? null } }, { status: 409 });

  const avant = await dejaLa();
  if (avant.error) return absentEnBase(avant.error) ? non(PAS_PRETE, 409) : non("Le fichier clients n'a pas pu être lu. Réessayez.", 500);
  if (avant.existant) return refus(avant.existant);

  const { data: cree, error } = await supabaseAdmin.from("reservation_clients").insert(ligneCreation(v.valeurs, a.etabId, new Date().toISOString())).select("id").maybeSingle();
  if (error || !cree?.id) {
    // Un autre poste vient de créer ce numéro : la clé unique a refusé, la fiche existe
    if (error?.code === "23505") { const apres = await dejaLa(); if (apres.existant) return refus(apres.existant); }
    if (error && absentEnBase(error)) return non(PAS_PRETE, 409);
    console.error("[reservations] fiche client non créée :", error?.code ?? "");
    return non("La fiche n'a pas pu être créée. Réessayez.", 500);
  }
  const client = await lireFicheClient(a.etabId, { id: cree.id as string });
  if (client === "panne" || !client) return non("La fiche est créée, mais n'a pas pu être relue. Cherchez le client dans la liste.", 500);
  return NextResponse.json({ client }, { status: 201 });
}
