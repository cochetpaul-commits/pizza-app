import { supabaseAdmin } from "@/lib/supabaseAdmin";

/**
 * Le client de ce numéro : créé s'il est nouveau, complété sinon (e-mail, note). Le nom d'une fiche existante
 * n'est pas touché : une réservation prise pour quelqu'un d'autre avec le même numéro ne renomme pas l'habitué.
 * Renvoie son identifiant, ou null si la base n'a pas répondu (la réservation garde alors son rattachement).
 * Réservé au cahier, donc à un employé connecté : la réservation en ligne passe par clientConnu, qui n'écrit rien.
 */
export async function rattacherClient(etabId: string, telephone: string, nom: string, email: string | null, noteClient: string | null | undefined): Promise<string | null> {
  const { data: connu } = await supabaseAdmin.from("reservation_clients").select("id").eq("etablissement_id", etabId).eq("telephone", telephone).maybeSingle();
  if (connu) {
    const maj: Record<string, unknown> = { updated_at: new Date().toISOString() };
    if (email) maj.email = email;
    if (noteClient !== undefined) maj.notes = noteClient;
    await supabaseAdmin.from("reservation_clients").update(maj).eq("id", connu.id);
    return connu.id as string;
  }
  const { data: cree } = await supabaseAdmin.from("reservation_clients")
    .insert({ etablissement_id: etabId, nom, telephone, email, notes: noteClient ?? null }).select("id").maybeSingle();
  if (cree?.id) return cree.id as string;
  // Deux postes ont créé le même numéro en même temps : la fiche existe, on la reprend
  const { data: relu } = await supabaseAdmin.from("reservation_clients").select("id").eq("etablissement_id", etabId).eq("telephone", telephone).maybeSingle();
  return (relu?.id as string | undefined) ?? null;
}

/**
 * Pour une demande venue du site, d'une personne que personne n'a vérifiée : la fiche qui porte déjà ce numéro,
 * s'il y en a une, pour que l'équipe reconnaisse un habitué dans le cahier. Rien n'est écrit : ni fiche créée au nom
 * choisi par un inconnu, ni e-mail posé sur la fiche d'un autre. Nom, numéro et e-mail restent sur la réservation ;
 * la fiche se crée quand un employé reprend la demande dans le cahier.
 */
export async function clientConnu(etabId: string, telephone: string): Promise<string | null> {
  const { data } = await supabaseAdmin.from("reservation_clients").select("id").eq("etablissement_id", etabId).eq("telephone", telephone).maybeSingle();
  return (data?.id as string | undefined) ?? null;
}
