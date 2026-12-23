import { supabaseAdmin } from "@/lib/supabaseAdmin";

/**
 * Le journal d'une réservation tel que le cahier le montre (24/12/2026) : ce qui a été envoyé au client et ce qu'il
 * a fait depuis son lien. Trois champs par ligne, jamais le jeton. Un envoi seulement réservé (« en_cours ») n'est pas
 * montré. Journal illisible (table absente tant que la migration « reservations_suivi » n'est pas appliquée, ou base
 * muette) : liste vide, sans erreur ; le cahier s'ouvre comme avant.
 */
export type LigneJournal = {
  type: "demande" | "confirmation" | "rappel" | "annulation" | "annulation_client" | "reconfirmation_client";
  issue: "envoye" | "non_envoye" | "fait";
  /** Horodatage ISO (UTC) : l'écran l'affiche à l'heure de Paris */
  cree_le: string;
};
type Brute = LigneJournal & { reservation_id: string };
const PAGE = 1000;
const propre = (l: Brute): LigneJournal => ({ type: l.type, issue: l.issue, cree_le: l.cree_le });

/** Le journal des réservations d'une période, rangé par réservation, du plus ancien au plus récent */
export async function lireJournalPeriode(etabId: string, du: string, au: string): Promise<Map<string, LigneJournal[]>> {
  const parResa = new Map<string, LigneJournal[]>();
  try {
    for (let page = 0; page < 10; page++) {
      const { data, error } = await supabaseAdmin.from("reservation_journal")
        .select("id, reservation_id, type, issue, cree_le, reservations!inner(jour)")
        .eq("etablissement_id", etabId).neq("issue", "en_cours").gte("reservations.jour", du).lte("reservations.jour", au)
        .order("cree_le").order("id").range(page * PAGE, (page + 1) * PAGE - 1);
      if (error) return new Map();
      const lignes = (data ?? []) as unknown as Brute[];
      for (const l of lignes) parResa.set(l.reservation_id, [...(parResa.get(l.reservation_id) ?? []), propre(l)]);
      if (lignes.length < PAGE) break;
    }
  } catch {
    return new Map();
  }
  return parResa;
}

/** Le journal d'une seule réservation (après une écriture du cahier) */
export async function lireJournalDe(etabId: string, reservationId: string): Promise<LigneJournal[]> {
  try {
    const { data, error } = await supabaseAdmin.from("reservation_journal").select("reservation_id, type, issue, cree_le")
      .eq("etablissement_id", etabId).eq("reservation_id", reservationId).neq("issue", "en_cours").order("cree_le").order("id").limit(200);
    return error ? [] : ((data ?? []) as unknown as Brute[]).map(propre);
  } catch {
    return [];
  }
}
