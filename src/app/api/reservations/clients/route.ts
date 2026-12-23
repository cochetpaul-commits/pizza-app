import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { normaliserTelephone } from "@/lib/reservations";
import { ecritureFicheClient, etiquettesUtilisees, validerFicheClient, type FicheClientEnBase } from "@/lib/reservationsEchanges";
import { accesReservations } from "../acces";
import { absentEnBase } from "../courriel";
import { lireFicheClient } from "../clients";
import { UUID } from "../lignes";

export const runtime = "nodejs";

/**
 * La fiche client du cahier, modifiable (25/12/2026). Réservée à qui a le cahier (accesReservations) et bornée à
 * l'établissement en cours : une fiche d'un autre établissement répond 404.
 * GET ?telephone=… ou ?id=… : { client, etiquettes, droits }.
 *   `client` : la fiche (nom, prénom, civilité, e-mail, note, étiquettes, bloqué, accord pour les e-mails d'information et
 *   sa date) et, en lecture seule, venues (cahier et avant le cahier), dernière visite, « déjà pas venu », réservations
 *   non honorées, et ses dernières réservations (10 au plus : jour, heure, couverts, statut). null s'il n'a pas de fiche.
 *   `etiquettes` : celles déjà utilisées dans le fichier de l'établissement, en ordre alphabétique.
 *   `droits.reserve` : vrai pour un manager ou la direction (bloquer, débloquer, changer les étiquettes).
 * PATCH { id, nom?, prenom?, civilite?, email?, notes?, etiquettes?, bloque?, optin_email? } : seuls les champs envoyés
 *   sont contrôlés (validerFicheClient) et écrits (ecritureFicheClient). Le numéro de téléphone ne se change pas ici.
 *   `bloque` et `etiquettes` : managers et direction seulement (403 sinon). Poser l'accord à Oui exige une adresse et
 *   note la date ; changer l'adresse fait tomber l'accord ; une fiche importée que l'on change perd sa marque d'import.
 *   200 { client } : la fiche relue.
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

  const { data: enBase, error } = await supabaseAdmin.from("reservation_clients").select("id, nom, prenom, civilite, email, notes, etiquettes, bloque, optin_email, optin_email_le, source").eq("id", id).eq("etablissement_id", a.etabId).maybeSingle();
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
