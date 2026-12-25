import { createHash } from "node:crypto";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { notifyUsers } from "@/lib/pushNotify";
import { hasPermission } from "@/lib/permissions";
import { permissionsEmploye } from "@/lib/commandeEnvoi";
import { PREFIXE_ESSAI, type EvenementAppel } from "@/lib/reservationsAppels";
import { LIBELLE_FREQUENCE } from "@/lib/reservationsFrequence";
import { niveauClient } from "@/lib/reservationsNiveaux";
import { lireReglagesEtab } from "./acces";
import { reconnaitre } from "./telephone";
import { CLE_APPAREILS, MEME_APPEL_SECONDES, lireAppareils, premierQuiSonne, texteAlerte, type AppareilAppel } from "@/lib/reservationsAppelsAlerte";

/**
 * Prévenir les appareils qui l'ont demandé qu'un appel arrive, application fermée (25/12/2026).
 * La liste des appareils est dans `etablissement_params` : le compte et l'empreinte de l'adresse d'envoi, jamais l'adresse.
 * À chaque appel, le compte est recontrôlé : actif, de cet établissement, avec l'autorisation du cahier.
 * Ne lève jamais d'erreur et n'écrit ni nom ni numéro dans les journaux : un envoi raté ne gêne pas l'appel noté.
 */
export const empreinteAppareil = (adresse: string): string => createHash("sha256").update(adresse).digest("hex");

export async function lireAppareilsEtab(etabId: string): Promise<{ appareils: AppareilAppel[]; version: string | null }> {
  const { data, error } = await supabaseAdmin.from("etablissement_params").select("valeur, updated_at").eq("etablissement_id", etabId).eq("cle", CLE_APPAREILS).maybeSingle();
  if (error) throw new Error(error.code ?? "erreur");
  return { appareils: lireAppareils(data?.valeur), version: data ? ((data.updated_at as string | null) ?? null) : null };
}

/** Les comptes de la liste qui ont encore le droit de savoir qui appelle cet établissement */
async function comptesAutorises(etabId: string, comptes: string[]): Promise<Set<string>> {
  const { data, error } = await supabaseAdmin.from("profiles").select("id, role, etablissements_access, desactive_le").in("id", comptes);
  if (error) throw new Error(error.code ?? "erreur");
  const gardes = new Set<string>();
  for (const p of data ?? []) {
    const role = String(p.role ?? "");
    if (p.desactive_le) continue;
    if (role !== "group_admin" && !((p.etablissements_access as string[] | null) ?? []).includes(etabId)) continue;
    if (hasPermission(role, "salle.reservations", await permissionsEmploye(p.id as string))) gardes.add(p.id as string);
  }
  return gardes;
}

export async function prevenirAppel(etabId: string, e: EvenementAppel): Promise<void> {
  // Un numéro masqué est dans la liste, sans bandeau : sans notification non plus
  if (e.etat !== "sonne" || !e.telephone) return;
  try {
    const { appareils } = await lireAppareilsEtab(etabId);
    if (appareils.length === 0) return;
    const depuis = new Date(Date.now() - MEME_APPEL_SECONDES * 1000).toISOString();
    const { data: lignes, error } = await supabaseAdmin.from("reservation_appels").select("appel_id, sonne_le").eq("etablissement_id", etabId).eq("telephone", e.telephone).gte("sonne_le", depuis).limit(50);
    if (error) throw new Error(error.code ?? "erreur");
    if (!premierQuiSonne((lignes ?? []) as { appel_id: string; sonne_le: string }[], e.appel)) return;
    const autorises = await comptesAutorises(etabId, [...new Set(appareils.map((a) => a.compte))]);
    const cibles = new Set(appareils.filter((a) => autorises.has(a.compte)).map((a) => `${a.compte}/${a.empreinte}`));
    if (cibles.size === 0) return;
    // Comme le bandeau : la fiche du client, sinon le nom de sa prochaine réservation. Lu sans les étiquettes réservées.
    const [connu, reglages] = await Promise.all([reconnaitre(etabId, [e.telephone], false), lireReglagesEtab(etabId)]);
    const { client = null, prochaine = null } = connu.get(e.telephone) ?? {};
    const qui = client
      ? { nom: client.nom, prenom: client.prenom, statut: niveauClient(reglages.habitues, client.visites)?.nom ?? null, frequence: client.frequence ? LIBELLE_FREQUENCE[client.frequence] : null }
      : prochaine ? { nom: prochaine.nom, prenom: prochaine.prenom } : null;
    const message = texteAlerte(qui, e.telephone, e.appel.startsWith(PREFIXE_ESSAI));
    await notifyUsers([...autorises], { ...message, url: "/reservations/appels" }, (compte, adresse) => cibles.has(`${compte}/${empreinteAppareil(adresse)}`));
  } catch (x) {
    // Seulement un code d'erreur de la base : tout autre message pourrait porter un nom ou un numéro
    const code = x instanceof Error && /^[A-Z0-9]{1,10}$/.test(x.message) ? x.message : "erreur";
    console.error("[appels] notification non partie :", code);
  }
}
