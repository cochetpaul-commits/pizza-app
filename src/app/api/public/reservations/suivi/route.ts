import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import {
  ADRESSE_CONTACT, MAX_ESSAIS_SUIVI, actionsSuivi, adresseVisiteur, estJeton, etatSuivi, lienPerime, maintenantParis, prenomPourCourriel, texteAnnulation,
} from "@/lib/reservationsPublic";
import { lireReglagesEtab } from "../../../reservations/acces";
import { absentEnBase, envoyerSuivi, noterGeste } from "../../../reservations/courriel";
import { compterEssais } from "../essais";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

/**
 * Suivi d'une réservation par le client (24/12/2026), pour la page /reserver/suivi : ouverte sans connexion, mais
 * seulement à qui tient le jeton secret reçu par e-mail. Elle vaut pour une réservation qui existe déjà : elle répond
 * donc même quand la réservation en ligne est fermée.
 * GET ?r=<jeton> : { etablissement: { nom, telephone }, prenom, jour, heure, couverts, etat, annulable, reconfirmable }.
 *   `telephone` est celui du restaurant (réglage du cahier), null tant qu'il n'est pas saisi. Rien d'autre : ni nom de famille, ni téléphone, ni e-mail, ni table, ni note. Jeton mal formé ou inconnu : même 404.
 *   Le lien ne vaut pas pour toujours : trente jours après le repas (JOURS_LIEN_SUIVI), il répond le même 404.
 *   L'état se lit « passée » dès que l'heure du repas est passée, sauf pour une réservation annulée.
 * POST { r, action: "annuler" | "reconfirmer" } : relit la réservation, vérifie ce qui est permis (actionsSuivi), écrit
 *   l'état seulement s'il n'a pas changé entre-temps, note le geste au journal, répond { ok: true, etat }.
 *   Geste impossible : 409. Après une annulation, un e-mail la confirme au client si les e-mails sont actifs.
 * Les essais sont comptés par adresse de connexion ; les messages sont écrits ici, jamais celui de la base.
 */
const INCONNU = "Ce lien n'est plus valable.";
const PANNE = "Le suivi de votre réservation ne répond pas pour le moment. Réessayez dans un instant.";
const TROP = `Trop de demandes en ce moment. Réessayez dans quelques minutes ou écrivez à ${ADRESSE_CONTACT}.`;

const json = (corps: unknown, status = 200) => NextResponse.json(corps, { status, headers: { "Cache-Control": "no-store" } });

type Lue = { id: string; etablissement_id: string; prenom: string | null; email: string | null; origine: string | null; jour: string; heure: string; couverts: number; statut: string };
/** La réservation de ce jeton, ou null (jeton inconnu, ou colonne pas encore en base). Lève une erreur si la base ne répond pas. */
async function lire(jeton: string): Promise<Lue | null> {
  const { data, error } = await supabaseAdmin.from("reservations").select("id, etablissement_id, prenom, email, origine, jour, heure, couverts, statut").eq("jeton", jeton.toLowerCase()).maybeSingle();
  if (error) { if (absentEnBase(error)) return null; throw new Error(error.message); }
  return data ? { ...(data as unknown as Lue), heure: String((data as { heure: unknown }).heure).slice(0, 5) } : null;
}

/** Compte cet essai pour l'adresse de connexion du visiteur, et dit s'il en a trop fait sur la fenêtre */
async function tropDEssaisSuivi(etabId: string, req: NextRequest): Promise<boolean> {
  const compteurs = await compterEssais<"suivi">(etabId, { suivi: adresseVisiteur((nom) => req.headers.get(nom)) });
  return (compteurs.suivi ?? 0) > MAX_ESSAIS_SUIVI;
}

async function nomEtablissement(etabId: string): Promise<string> {
  const { data, error } = await supabaseAdmin.from("etablissements").select("nom").eq("id", etabId).maybeSingle();
  if (error) throw new Error(error.message);
  return String(data?.nom ?? "");
}

export async function GET(req: NextRequest) {
  const r = req.nextUrl.searchParams.get("r");
  if (!estJeton(r)) return json({ error: INCONNU }, 404);
  try {
    const resa = await lire(r);
    const maintenant = maintenantParis(new Date());
    if (!resa || lienPerime(resa.jour, maintenant.jour)) return json({ error: INCONNU }, 404);
    if (await tropDEssaisSuivi(resa.etablissement_id, req)) return json({ error: TROP }, 429);
    // Le téléphone du restaurant accompagne la page s'il est réglé ; des réglages illisibles ne cassent pas le suivi
    const [nom, telephone] = await Promise.all([
      nomEtablissement(resa.etablissement_id),
      lireReglagesEtab(resa.etablissement_id).then((r) => r.telephoneRestaurant || null, () => null),
    ]);
    const quand = { statut: resa.statut, jour: resa.jour, heure: resa.heure, maintenant };
    return json({
      etablissement: { nom, telephone }, prenom: prenomPourCourriel(resa.prenom), jour: resa.jour, heure: resa.heure, couverts: resa.couverts,
      etat: etatSuivi(quand), ...actionsSuivi(quand),
    });
  } catch (e) {
    console.error("[reservation suivi] lecture :", e instanceof Error ? e.message : "");
    return json({ error: PANNE }, 503);
  }
}

/** Pourquoi le geste n'est pas possible, en mots simples */
function refus(action: "annuler" | "reconfirmer", statut: string): string {
  if (statut === "annulee") return "Cette réservation est déjà annulée.";
  if (action === "reconfirmer" && statut === "reconfirmee") return "Votre venue est déjà confirmée.";
  if (action === "reconfirmer" && (statut === "en_attente" || statut === "confirmee")) return "Cette réservation n'a pas besoin d'être confirmée à nouveau.";
  return action === "annuler"
    ? `Cette réservation ne peut plus être annulée ici. Écrivez à ${ADRESSE_CONTACT}.`
    : `Cette réservation ne peut plus être confirmée ici. Écrivez à ${ADRESSE_CONTACT}.`;
}

export async function POST(req: NextRequest) {
  const corps = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  const r = corps?.r, action = corps?.action;
  if (!estJeton(r)) return json({ error: INCONNU }, 404);
  if (action !== "annuler" && action !== "reconfirmer") return json({ error: "Cette action n'est pas reconnue." }, 400);
  try {
    const resa = await lire(r);
    const maintenant = maintenantParis(new Date());
    if (!resa || lienPerime(resa.jour, maintenant.jour)) return json({ error: INCONNU }, 404);
    if (await tropDEssaisSuivi(resa.etablissement_id, req)) return json({ error: TROP }, 429);
    const permis = actionsSuivi({ statut: resa.statut, jour: resa.jour, heure: resa.heure, maintenant });
    if (!(action === "annuler" ? permis.annulable : permis.reconfirmable)) return json({ error: refus(action, resa.statut) }, 409);

    // L'état ne s'écrit que s'il est encore celui qu'on vient de lire : un geste de l'équipe au même instant n'est pas écrasé
    const vers = action === "annuler" ? "annulee" : "reconfirmee";
    const { data: ecrit, error } = await supabaseAdmin.from("reservations").update({ statut: vers, updated_at: new Date().toISOString() })
      .eq("id", resa.id).eq("statut", resa.statut).select("id").maybeSingle();
    if (error) throw new Error(error.message);
    if (!ecrit) return json({ error: "Votre réservation vient de changer. Rechargez la page." }, 409);
    const suivi = { reservationId: resa.id, etabId: resa.etablissement_id };
    await noterGeste(suivi, action === "annuler" ? "annulation_client" : "reconfirmation_client");

    // L'e-mail qui confirme l'annulation : son échec ne défait rien, et la page n'en dit rien
    if (action === "annuler" && typeof resa.email === "string" && resa.email.trim() && resa.origine !== "sur_place") {
      try {
        const [reglages, etabNom] = await Promise.all([lireReglagesEtab(resa.etablissement_id), nomEtablissement(resa.etablissement_id)]);
        if (reglages.enLigne.emails === true) {
          await envoyerSuivi({
            type: "annulation", suivi, etabNom, email: resa.email.trim(),
            courriel: texteAnnulation({ etabNom, prenom: prenomPourCourriel(resa.prenom), jour: resa.jour, heure: resa.heure, couverts: resa.couverts, telephone: reglages.telephoneRestaurant }),
          });
        }
      } catch (e) {
        console.error("[reservation suivi] e-mail d'annulation :", e instanceof Error ? e.message : "");
      }
    }
    return json({ ok: true, etat: etatSuivi({ statut: vers, jour: resa.jour, heure: resa.heure, maintenant }) });
  } catch (e) {
    console.error("[reservation suivi] geste :", e instanceof Error ? e.message : "");
    return json({ error: PANNE }, 503);
  }
}
