import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { VENUS, type StatutResa, champManquant, estPassage, decalerJour, estJour, normaliserTelephone, validerSaisie, type SaisieResa } from "@/lib/reservations";
import { accesReservations as acces, lireCapacites, lirePlanEtab, lireReglagesEtab } from "./acces";
import { doitConfirmer, maintenantParis, prenomPourCourriel } from "@/lib/reservationsPublic";
import { clientConnu, rattacherClient } from "./clients";
import { envoyerConfirmation, type IssueCourriel } from "./courriel";

export const runtime = "nodejs";

/**
 * Cahier de réservations (23/12/2026). Les tables n'ont aucune règle de lecture côté navigateur
 * (données personnelles des clients) : tout passe ici, avec l'autorisation « Cahier de réservations ».
 * GET ?du=AAAA-MM-JJ&au=AAAA-MM-JJ : les réservations de la période, les places et les réglages de l'établissement.
 * GET ?telephone=… : le client connu sous ce numéro, ses venues, sa dernière visite.
 * POST { jour, heure, couverts, nom, … } : nouvelle réservation. PATCH { id, … } : modification ou statut.
 * E-mail de confirmation (réglage « Envoyer un e-mail de confirmation au client ») : il part après l'écriture quand
 * `doitConfirmer` le dit, et la réponse porte courriel: "envoye" | "non_envoye" | "aucun". `sans_courriel: true` dans le
 * corps l'évite pour cette écriture (rien n'en est gardé).
 * Les champs obligatoires (réglages) sont exigés ici aussi, pas seulement à l'écran.
 * DELETE ?id=… : suppression (erreur de saisie ; une annulation se note par le statut).
 */
const COLONNES = "id, jour, heure, service, couverts, nom, prenom, civilite, pris_par, jardin_souhaite, telephone, email, zone, table_label, statut, origine, notes, client_id, created_at";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Les prénoms de l'équipe en poste, pour désigner qui prend la réservation. Deux mêmes prénoms : l'initiale du nom
 * les départage. Liste vide si la lecture échoue : l'écran laisse alors saisir le prénom à la main.
 */
async function lireEquipe(etabId: string): Promise<string[]> {
  if (!UUID.test(etabId)) return [];
  const { data } = await supabaseAdmin.from("employes").select("prenom, nom").eq("actif", true)
    .or(`etablissement_id.eq.${etabId},etablissements_ids.cs.{${etabId}}`).limit(500);
  const gens = (data ?? []).map((e) => ({ prenom: String(e.prenom ?? "").trim(), nom: String(e.nom ?? "").trim() })).filter((e) => e.prenom);
  const compte = new Map<string, number>();
  for (const e of gens) compte.set(e.prenom.toLowerCase(), (compte.get(e.prenom.toLowerCase()) ?? 0) + 1);
  const court = (e: { prenom: string; nom: string }) => ((compte.get(e.prenom.toLowerCase()) ?? 0) > 1 && e.nom ? `${e.prenom} ${e.nom[0].toUpperCase()}.` : e.prenom);
  // Même prénom et même initiale : le nom entier
  const courts = gens.map(court);
  const noms = gens.map((e, i) => (courts.indexOf(courts[i]) !== courts.lastIndexOf(courts[i]) && e.nom ? `${e.prenom} ${e.nom}` : courts[i]));
  return [...new Set(noms)].sort((a, b) => a.localeCompare(b, "fr"));
}

const heureCourte = <T extends { heure: string }>(r: T): T => ({ ...r, heure: String(r.heure).slice(0, 5) });

const noteClientDe = (corps: Record<string, unknown>): string | null | undefined => {
  if (!("note_client" in corps)) return undefined;
  const s = typeof corps.note_client === "string" ? corps.note_client.trim().slice(0, 500) : "";
  return s || null;
};

/** La règle `doitConfirmer` pour une ligne du cahier, à l'heure qu'il est à Paris */
const aConfirmer = (emailsActifs: boolean, r: LigneEcrite, statutAvant: string | null, sansCourriel: boolean): boolean =>
  doitConfirmer({ emailsActifs, email: r.email, origine: r.origine, statutAvant, statutApres: r.statut, jour: r.jour, heure: r.heure, maintenant: maintenantParis(new Date()), sansCourriel });

type LigneEcrite = { jour: string; heure: string; couverts: number; prenom: string | null; email: string | null; origine: string | null; statut: string; jardin_souhaite: boolean | null };
/**
 * Après une écriture réussie : l'e-mail de confirmation, si la règle le demande. « aucun » : rien n'était à envoyer.
 * Rien ici ne fait échouer la réservation, déjà enregistrée ; le nom de l'établissement vient de sa fiche.
 */
async function confirmerParCourriel(etabId: string, emailsActifs: boolean, r: LigneEcrite, statutAvant: string | null, sansCourriel: boolean): Promise<IssueCourriel | "aucun"> {
  if (!aConfirmer(emailsActifs, r, statutAvant, sansCourriel)) return "aucun";
  try {
    const { data: etab, error } = await supabaseAdmin.from("etablissements").select("nom").eq("id", etabId).maybeSingle();
    if (error) throw new Error(error.message);
    return await envoyerConfirmation({
      etabNom: String(etab?.nom ?? ""), email: (r.email as string).trim(), prenom: prenomPourCourriel(r.prenom), jour: r.jour, heure: String(r.heure).slice(0, 5), couverts: r.couverts,
      statut: r.statut as "confirmee" | "en_attente", jardinSouhaite: r.jardin_souhaite === true,
    });
  } catch (e) {
    console.error("[reservations] e-mail non envoyé :", e);
    return "non_envoye";
  }
}

export async function GET(req: NextRequest) {
  const a = await acces(req);
  if ("erreur" in a) return a.erreur;
  const q = req.nextUrl.searchParams;

  const brut = q.get("telephone");
  if (brut != null) {
    const telephone = normaliserTelephone(brut);
    if (!telephone) return NextResponse.json({ client: null });
    const { data: client } = await supabaseAdmin.from("reservation_clients").select("id, nom, telephone, email, notes").eq("etablissement_id", a.etabId).eq("telephone", telephone).maybeSingle();
    if (!client) return NextResponse.json({ client: null });
    const { data: passees } = await supabaseAdmin.from("reservations").select("jour, statut").eq("client_id", client.id).order("jour", { ascending: false }).limit(500);
    const venues = (passees ?? []).filter((r) => VENUS.includes(r.statut as StatutResa));
    return NextResponse.json({
      client: {
        ...client, visites: venues.length, derniere: (venues[0]?.jour as string | undefined) ?? null,
        absences: (passees ?? []).filter((r) => r.statut === "no_show").length,
      },
    });
  }

  const du = q.get("du"), au = q.get("au") ?? du;
  // Un mois au plus par lecture : l'écran en demande sept jours
  if (!estJour(du) || !estJour(au) || au < du || au > decalerJour(du, 31)) return NextResponse.json({ error: "Période requise : du et au (AAAA-MM-JJ)." }, { status: 400 });
  let lu;
  try {
    lu = await Promise.all([
      supabaseAdmin.from("reservations").select(COLONNES).eq("etablissement_id", a.etabId).gte("jour", du).lte("jour", au).order("jour").order("heure").limit(5000),
      lireReglagesEtab(a.etabId).then(async (reglages) => ({ reglages, places: await lireCapacites(a.etabId, reglages) })),
      lireEquipe(a.etabId).catch(() => [] as string[]),
      // Le plan est accessoire : illisible, le cahier s'ouvre quand même, sans permettre de le réenregistrer
      lirePlanEtab(a.etabId).catch(() => null),
    ]);
  } catch {
    // Réglages ou places illisibles : mieux vaut une erreur que des valeurs de départ prises pour les vraies
    return NextResponse.json({ error: "Les réglages du cahier n'ont pas pu être lus. Réessayez." }, { status: 500 });
  }
  const [{ data, error }, { places, reglages }, equipe, planLu] = lu;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ reservations: (data ?? []).map(heureCourte), capacites: places, reglages, equipe, plan: planLu?.plan ?? null, planDispose: !!planLu?.enregistre, planVersion: planLu?.version ?? null, planIllisible: !planLu, modifiable: a.manager });
}

export async function POST(req: NextRequest) {
  const a = await acces(req);
  if ("erreur" in a) return a.erreur;
  const corps = (await req.json().catch(() => null)) as (SaisieResa & Record<string, unknown>) | null;
  if (!corps) return NextResponse.json({ error: "Saisie illisible." }, { status: 400 });
  const v = validerSaisie(corps, true);
  if ("erreur" in v) return NextResponse.json({ error: v.erreur }, { status: 400 });
  let reglages;
  try { reglages = await lireReglagesEtab(a.etabId); } catch { return NextResponse.json({ error: "Les réglages du cahier n'ont pas pu être lus. Réessayez." }, { status: 500 }); }
  const manque = champManquant(v.valeurs, reglages.obligatoires, estPassage(v.valeurs.origine, v.valeurs.statut));
  if (manque) return NextResponse.json({ error: manque }, { status: 400 });
  const ligne: Record<string, unknown> = { ...v.valeurs, etablissement_id: a.etabId, created_by: a.userId, updated_by: a.userId };
  if (typeof ligne.telephone === "string") {
    const clientId = await rattacherClient(a.etabId, ligne.telephone, ligne.nom as string, (ligne.email as string | null | undefined) ?? null, noteClientDe(corps));
    if (clientId) ligne.client_id = clientId;
  }
  const { data, error } = await supabaseAdmin.from("reservations").insert(ligne).select(COLONNES).single();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  const courriel = await confirmerParCourriel(a.etabId, reglages.enLigne.emails, data as LigneEcrite, null, corps.sans_courriel === true);
  return NextResponse.json({ reservation: heureCourte(data), courriel });
}

export async function PATCH(req: NextRequest) {
  const a = await acces(req);
  if ("erreur" in a) return a.erreur;
  const corps = (await req.json().catch(() => null)) as (SaisieResa & Record<string, unknown>) | null;
  const id = typeof corps?.id === "string" ? corps.id : "";
  if (!corps || !UUID.test(id)) return NextResponse.json({ error: "Réservation introuvable." }, { status: 400 });
  const v = validerSaisie(corps, false);
  if ("erreur" in v) return NextResponse.json({ error: v.erreur }, { status: 400 });
  const { data: avant } = await supabaseAdmin.from("reservations").select("id, nom, prenom, pris_par, telephone, email, origine, statut, client_id").eq("id", id).eq("etablissement_id", a.etabId).maybeSingle();
  if (!avant) return NextResponse.json({ error: "Réservation introuvable." }, { status: 404 });
  // Un champ obligatoire ne se vide pas par une modification ; ce qui n'est pas touché n'est pas contrôlé
  // Un client de passage qui devient une réservation (origine changée) doit alors fournir tout ce qui est exigé
  const devientResa = avant.origine === "sur_place" && v.valeurs.origine !== undefined && v.valeurs.origine !== "sur_place";
  if (devientResa || ["prenom", "telephone", "email", "pris_par"].some((c) => c in v.valeurs && v.valeurs[c] == null)) {
    let reglages;
    try { reglages = await lireReglagesEtab(a.etabId); } catch { return NextResponse.json({ error: "Les réglages du cahier n'ont pas pu être lus. Réessayez." }, { status: 500 }); }
    const manque = devientResa
      ? champManquant({ ...avant, ...v.valeurs }, reglages.obligatoires, false)
      : champManquant(v.valeurs, reglages.obligatoires, estPassage(v.valeurs.origine ?? avant.origine, avant.statut), true);
    if (manque) return NextResponse.json({ error: manque }, { status: 400 });
  }

  const maj: Record<string, unknown> = { ...v.valeurs, updated_by: a.userId, updated_at: new Date().toISOString() };
  // Numéro, nom ou note du client touchés : la fiche client suit (ou se détache si le numéro est retiré)
  const note = noteClientDe(corps);
  // Une demande venue du site n'a pas de fiche tant que l'équipe ne l'a pas reprise : elle la reçoit quand un employé
  // change son état (confirmation, arrivée), pas quand il l'annule. Une fiche qui existerait déjà n'est pas modifiée.
  const reprise = avant.origine === "en_ligne" && !avant.client_id && !!avant.telephone && typeof maj.statut === "string" && !["annulee", "no_show"].includes(maj.statut);
  if ("telephone" in maj || "nom" in maj || "email" in maj || note !== undefined) {
    const telephone = ("telephone" in maj ? maj.telephone : avant.telephone) as string | null;
    const nom = ((maj.nom as string | undefined) ?? avant.nom) as string;
    const email = ("email" in maj ? maj.email : avant.email) as string | null;
    if (!telephone) maj.client_id = null;
    else {
      const clientId = await rattacherClient(a.etabId, telephone, nom, email, note);
      if (clientId) maj.client_id = clientId;
    }
  }
  else if (reprise) {
    const clientId = (await clientConnu(a.etabId, avant.telephone as string)) ?? (await rattacherClient(a.etabId, avant.telephone as string, avant.nom as string, (avant.email as string | null) ?? null, undefined));
    if (clientId) maj.client_id = clientId;
  }
  const ecrire = () => supabaseAdmin.from("reservations").update(maj).eq("id", id).eq("etablissement_id", a.etabId);
  // Le passage d'« en attente » à « confirmée » écrit au client : il ne s'écrit que si la ligne est encore en attente.
  // Deux appuis, ou deux postes, au même instant : un seul des deux passe ici, donc un seul e-mail part.
  const confirme = avant.statut === "en_attente" && maj.statut === "confirmee";
  let gagne = true;
  let { data, error } = confirme ? await ecrire().eq("statut", "en_attente").select(COLONNES).maybeSingle() : await ecrire().select(COLONNES).maybeSingle();
  if (!error && !data && confirme) {
    // Un autre geste a changé l'état entre la lecture et l'écriture : le reste de la modification s'écrit, sans e-mail
    gagne = false;
    ({ data, error } = await ecrire().select(COLONNES).maybeSingle());
  }
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!data) return NextResponse.json({ error: "Réservation introuvable." }, { status: 404 });
  // Les réglages ne sont relus que dans ce cas
  let courriel: IssueCourriel | "aucun" = "aucun";
  if (confirme && gagne && (data as LigneEcrite).statut === "confirmee") {
    const emailsActifs = await lireReglagesEtab(a.etabId).then((r) => r.enLigne.emails, () => null);
    const sansCourriel = corps.sans_courriel === true;
    // Réglages illisibles : on n'écrit pas au client sans savoir si la maison le veut, et l'équipe l'apprend, seulement
    // si un e-mail était dû (même règle que l'envoi, le réglage supposé actif)
    courriel = emailsActifs == null
      ? (aConfirmer(true, data as LigneEcrite, avant.statut as string, sansCourriel) ? "non_envoye" : "aucun")
      : await confirmerParCourriel(a.etabId, emailsActifs, data as LigneEcrite, avant.statut as string, sansCourriel);
  }
  return NextResponse.json({ reservation: heureCourte(data), courriel });
}

export async function DELETE(req: NextRequest) {
  const a = await acces(req);
  if ("erreur" in a) return a.erreur;
  const id = req.nextUrl.searchParams.get("id") ?? "";
  if (!UUID.test(id)) return NextResponse.json({ error: "Réservation introuvable." }, { status: 400 });
  const { error } = await supabaseAdmin.from("reservations").delete().eq("id", id).eq("etablissement_id", a.etabId);
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}
