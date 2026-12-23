import { Resend } from "resend";
import { destinatairesBloques } from "@/lib/envoiGardeFou";
import { ADRESSE_CONTACT, origineLiens, texteConfirmation, type Confirmation, type Courriel } from "@/lib/reservationsPublic";

/**
 * Les e-mails d'une réservation (confirmation, rappel de la veille, annulation), pour le site, le cahier, la page de
 * suivi et la tâche du rappel (serveur seulement). La décision d'écrire se prend avant (`doitConfirmer`,
 * `doitRappeler`) ; ici, l'envoi et sa trace. Son échec ne défait jamais la réservation : il est journalisé (sans
 * l'adresse du client) et rendu à l'appelant, qui le dit à l'équipe.
 *
 * Envoi sans doublon (24/12/2026) : une demande reçue, une confirmation ou un rappel se réserve d'abord par une ligne
 * « en_cours » dans reservation_journal, que son index unique n'accepte qu'une fois par réservation et par type.
 * Ligne refusée : un autre envoi est passé, rien ne part (« aucun »). Envoi fait : la ligne passe à « envoye ».
 * Envoi raté : la ligne est retirée, pour qu'on puisse réessayer. Envoi fait mais trace non écrite (base muette un
 * instant) : l'écriture est retentée, sinon la ligne « en_cours » finirait jugée périmée et le même e-mail repartirait. Tant que le journal n'existe pas en base (migration
 * « reservations_suivi » non appliquée), l'envoi se fait comme avant, sans trace ; seul le rappel l'exige.
 */
export type IssueCourriel = "envoye" | "non_envoye";
/** Ce qui part au client ; les trois premiers ne partent qu'une fois par réservation */
export type TypeEnvoi = "demande" | "confirmation" | "rappel" | "annulation";
/** Ce qui s'écrit au journal sans e-mail : les gestes du client depuis son lien */
export type TypeGeste = "annulation_client" | "reconfirmation_client";
export type Suivi = { reservationId: string; etabId: string };
const UNIQUES: TypeEnvoi[] = ["demande", "confirmation", "rappel"];
const FROM_EMAIL = process.env.RESEND_FROM ?? "commande@bellomio.fr";
/** Une ligne « en_cours » plus vieille que cela vient d'un envoi interrompu : elle ne bloque plus */
const EN_COURS_PERIME_MS = 15 * 60 * 1000;

/** L'origine des liens de suivi : l'adresse publique de l'appli, si elle est réglée (voir origineLiens) */
export const origineSuivi = (): string | null => origineLiens(process.env.NEXT_PUBLIC_SITE_URL);

type ErreurBase = { code?: string; message?: string } | null | undefined;
/** La table ou la colonne n'existe pas encore en base : la migration du suivi n'est pas appliquée */
export const absentEnBase = (e: ErreurBase): boolean => !!e && ["PGRST204", "PGRST205", "PGRST200", "42P01", "42703"].includes(String(e.code ?? ""));

export type Journal = {
  /** Réserve l'envoi. « deja » : un envoi de ce type est passé ou en cours. « absent » : pas de journal en base. */
  reserver: (s: Suivi, type: TypeEnvoi) => Promise<"reserve" | "deja" | "absent">;
  /** L'envoi réservé est parti. `false` (ou une erreur) : la trace n'a pas pu être écrite, l'appelant réessaie. */
  conclure: (s: Suivi, type: TypeEnvoi) => Promise<boolean | void>;
  /** L'envoi réservé a échoué : la ligne est retirée, on pourra réessayer */
  liberer: (s: Suivi, type: TypeEnvoi) => Promise<void>;
  /** Une ligne simple, sans réservation préalable (annulation, gestes du client) */
  noter: (s: Suivi, type: TypeEnvoi | TypeGeste, issue: "envoye" | "non_envoye" | "fait") => Promise<void>;
};

/** Le journal en base. Chargé à la demande : les tests ne touchent pas à la base. Aucune de ses pannes ne remonte. */
const journalBase: Journal = {
  async reserver(s, type) {
    const { supabaseAdmin } = await import("@/lib/supabaseAdmin");
    const ligne = { reservation_id: s.reservationId, etablissement_id: s.etabId, type, issue: "en_cours" };
    let { error } = await supabaseAdmin.from("reservation_journal").insert(ligne);
    if (error?.code === "23505") {
      // Un envoi interrompu (serveur coupé entre la réservation et l'envoi) ne bloque pas pour toujours
      const { data: perimees } = await supabaseAdmin.from("reservation_journal").delete().eq("reservation_id", s.reservationId).eq("type", type).eq("issue", "en_cours")
        .lt("cree_le", new Date(Date.now() - EN_COURS_PERIME_MS).toISOString()).select("id");
      if ((perimees ?? []).length === 0) return "deja";
      ({ error } = await supabaseAdmin.from("reservation_journal").insert(ligne));
      if (error?.code === "23505") return "deja";
    }
    if (!error) return "reserve";
    if (!absentEnBase(error)) console.error("[reservations] journal illisible :", error.code ?? "");
    return "absent";
  },
  async conclure(s, type) {
    const { supabaseAdmin } = await import("@/lib/supabaseAdmin");
    const { error } = await supabaseAdmin.from("reservation_journal").update({ issue: "envoye", cree_le: new Date().toISOString() }).eq("reservation_id", s.reservationId).eq("type", type).eq("issue", "en_cours");
    if (error) console.error("[reservations] journal non mis à jour :", error.code ?? "");
    return !error;
  },
  async liberer(s, type) {
    const { supabaseAdmin } = await import("@/lib/supabaseAdmin");
    const { error } = await supabaseAdmin.from("reservation_journal").delete().eq("reservation_id", s.reservationId).eq("type", type).eq("issue", "en_cours");
    if (error) console.error("[reservations] journal non libéré :", error.code ?? "");
  },
  async noter(s, type, issue) {
    const { supabaseAdmin } = await import("@/lib/supabaseAdmin");
    const { error } = await supabaseAdmin.from("reservation_journal").insert({ reservation_id: s.reservationId, etablissement_id: s.etabId, type, issue });
    if (error && !absentEnBase(error)) console.error("[reservations] journal non écrit :", error.code ?? "");
  },
};
/** Note au journal un geste du client (annulation ou reconfirmation depuis son lien). Ne lève jamais. */
export const noterGeste = (s: Suivi, type: TypeGeste): Promise<void> => journalBase.noter(s, type, "fait").catch(() => undefined);

/**
 * Retire du journal d'une réservation les lignes d'un type qui ne valent plus : le rappel quand la date change (il
 * repartira la veille de la nouvelle date), l'annulation du client quand l'équipe rétablit la réservation. Un envoi
 * en cours n'est pas touché. Ne lève jamais : journal absent ou muet, rien ne se passe.
 */
export async function retirerDuJournal(reservationId: string, type: "rappel" | "annulation_client"): Promise<void> {
  try {
    const { supabaseAdmin } = await import("@/lib/supabaseAdmin");
    const { error } = await supabaseAdmin.from("reservation_journal").delete().eq("reservation_id", reservationId).eq("type", type).neq("issue", "en_cours");
    if (error && !absentEnBase(error)) console.error("[reservations] journal non nettoyé :", error.code ?? "");
  } catch { /* le journal est accessoire */ }
}

/** Le rappel de cette réservation est-il bien parti (ligne « envoye » au journal) ? Faux dans le doute. */
export async function rappelParti(reservationId: string): Promise<boolean> {
  try {
    const { supabaseAdmin } = await import("@/lib/supabaseAdmin");
    const { data, error } = await supabaseAdmin.from("reservation_journal").select("id").eq("reservation_id", reservationId).eq("type", "rappel").eq("issue", "envoye").limit(1);
    return !error && (data ?? []).length > 0;
  } catch { return false; }
}

export type Envoi = { etabNom: string; email: string; courriel: Courriel };
/** L'envoi lui-même, par Resend. Rien ne part sans clé, sans nom d'établissement, ni hors production vers l'extérieur. */
async function expedierResend(m: Envoi): Promise<IssueCourriel> {
  const cle = process.env.RESEND_API_KEY;
  // Sans nom d'établissement, rien ne part : l'e-mail ne s'invente pas un expéditeur
  if (!cle || !m.etabNom.trim()) return "non_envoye";
  // Hors production (aperçu, poste local), rien ne part vers une adresse extérieure
  if (destinatairesBloques([m.email]).length > 0) return "non_envoye";
  try {
    const { objet, texte, html } = m.courriel;
    const { error } = await new Resend(cle).emails.send({ from: `${m.etabNom} <${FROM_EMAIL}>`, to: [m.email], replyTo: ADRESSE_CONTACT, subject: objet, text: texte, html });
    if (error) { console.error("[reservations] e-mail non envoyé :", error); return "non_envoye"; }
    return "envoye";
  } catch (e) {
    console.error("[reservations] e-mail non envoyé :", e);
    return "non_envoye";
  }
}

export type Moyens = { journal: Journal; expedier: (m: Envoi) => Promise<IssueCourriel>; /** L'attente entre deux essais d'écriture de la trace (les tests n'attendent pas) */ attendre?: (ms: number) => Promise<void> };
const MOYENS: Moyens = { journal: journalBase, expedier: expedierResend };
/** Essais d'écriture de la trace « envoyé », et l'attente entre deux */
const ESSAIS_CONCLURE = 3, ATTENTE_CONCLURE_MS = 400;
const patienter = (ms: number) => new Promise<void>((fini) => setTimeout(fini, ms));

/**
 * Envoie un e-mail et en garde la trace. `suivi` absent : envoi simple, sans journal (réservation dont on ne connaît
 * pas l'identifiant). `journalExige` : sans journal en base, rien ne part (le rappel, qui ne doit partir qu'une fois).
 * « aucun » : cet e-mail est déjà parti, ou part en ce moment, pour cette réservation.
 */
export async function envoyerSuivi(p: Envoi & { type: TypeEnvoi; suivi?: Suivi | null; journalExige?: boolean }, moyens: Moyens = MOYENS): Promise<IssueCourriel | "aucun"> {
  const { journal, expedier } = moyens;
  const envoi: Envoi = { etabNom: p.etabNom, email: p.email, courriel: p.courriel };
  if (!p.suivi) return p.journalExige ? "non_envoye" : expedier(envoi);
  const suivi = p.suivi;
  if (!UNIQUES.includes(p.type)) {
    const issue = await expedier(envoi);
    await journal.noter(suivi, p.type, issue).catch(() => undefined);
    return issue;
  }
  const reserve = await journal.reserver(suivi, p.type).catch(() => "absent" as const);
  if (reserve === "deja") return "aucun";
  if (reserve === "absent") return p.journalExige ? "non_envoye" : expedier(envoi);
  let issue: IssueCourriel = "non_envoye";
  try { issue = await expedier(envoi); } catch { issue = "non_envoye"; }
  if (issue === "envoye") {
    // L'e-mail est parti : sa trace doit s'écrire, sinon il pourrait repartir. Une panne passagère se rattrape ici.
    for (let essai = 1; essai <= ESSAIS_CONCLURE; essai++) {
      const ecrit = await journal.conclure(suivi, p.type).then((r) => r !== false, () => false);
      if (ecrit || essai === ESSAIS_CONCLURE) break;
      await (moyens.attendre ?? patienter)(ATTENTE_CONCLURE_MS * essai);
    }
  }
  else await journal.liberer(suivi, p.type).catch(() => undefined);
  return issue;
}

/**
 * L'e-mail de confirmation (ou l'accusé de réception d'une demande en attente). Avec `suivi`, il ne part qu'une fois
 * par réservation et par nature (demande reçue, puis confirmation), et le journal en garde la trace.
 */
export function envoyerConfirmation(m: Confirmation & { email: string; suivi?: Suivi | null }, moyens: Moyens = MOYENS): Promise<IssueCourriel | "aucun"> {
  return envoyerSuivi({ type: m.statut === "en_attente" ? "demande" : "confirmation", suivi: m.suivi, etabNom: m.etabNom, email: m.email, courriel: texteConfirmation(m) }, moyens);
}

/** Un jeton de suivi neuf, tiré au hasard */
export const nouveauJeton = (): string => crypto.randomUUID();

/**
 * Le jeton de suivi d'une réservation ; elle en reçoit un si elle n'en a pas (réservation d'avant le suivi). null si la
 * base ne répond pas ou si la colonne n'existe pas encore : l'e-mail part alors sans lien. Ne sort jamais du serveur
 * autrement que dans le lien envoyé au client.
 */
export async function jetonDe(reservationId: string): Promise<string | null> {
  try {
    const { supabaseAdmin } = await import("@/lib/supabaseAdmin");
    const lire = async () => {
      const { data, error } = await supabaseAdmin.from("reservations").select("jeton").eq("id", reservationId).maybeSingle();
      return error || !data ? undefined : ((data as { jeton: string | null }).jeton ?? null);
    };
    const connu = await lire();
    if (connu === undefined) return null;
    if (connu) return connu;
    // Écrit seulement si la place est encore vide : deux envois au même instant gardent le même jeton
    const { data: ecrit } = await supabaseAdmin.from("reservations").update({ jeton: nouveauJeton() }).eq("id", reservationId).is("jeton", null).select("jeton").maybeSingle();
    return (ecrit as { jeton: string | null } | null)?.jeton ?? (await lire()) ?? null;
  } catch {
    return null;
  }
}
