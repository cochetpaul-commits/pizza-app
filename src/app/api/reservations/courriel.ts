import { Resend } from "resend";
import { destinatairesBloques } from "@/lib/envoiGardeFou";
import { ADRESSE_CONTACT, origineLiens, texteConfirmation, type Confirmation, type Courriel } from "@/lib/reservationsPublic";
import { messageDeTrop, messageDeTropEtab } from "@/lib/reservationsEchanges";

/**
 * Les e-mails d'une réservation (confirmation, rappel de la veille, annulation, message libre, nouvel horaire proposé), pour le site, le cahier, la page de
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
/** Ce qui part au client ; demande, confirmation, rappel, absence et avis ne partent qu'une fois par réservation */
export type TypeEnvoi = "demande" | "confirmation" | "rappel" | "annulation" | "proposition" | "absence" | "avis";
/** Ce qui s'écrit au journal sans e-mail : les gestes du client depuis son lien */
export type TypeGeste = "annulation_client" | "reconfirmation_client" | "proposition_acceptee" | "proposition_refusee";
export type Suivi = { reservationId: string; etabId: string };
const UNIQUES: TypeEnvoi[] = ["demande", "confirmation", "rappel", "absence", "avis"];
const FROM_EMAIL = process.env.RESEND_FROM ?? "commande@bellomio.fr";
/** Une ligne « en_cours » plus vieille que cela vient d'un envoi interrompu : elle ne bloque plus */
const EN_COURS_PERIME_MS = 15 * 60 * 1000;

/**
 * L'origine des liens de suivi (voir origineLiens) : l'adresse publique réglée à la main, sinon celle de la vraie application
 * que l'hébergeur donne de lui-même (sans « https:// »). Sans l'une ni l'autre, les e-mails partent sans bouton.
 */
export const origineSuivi = (): string | null =>
  origineLiens(process.env.NEXT_PUBLIC_SITE_URL) ?? origineLiens(process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : null);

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
    // Après la visite, mieux vaut un message perdu qu'un message en double : un envoi interrompu ne se rejoue pas
    if (error?.code === "23505" && (type === "absence" || type === "avis")) return "deja";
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
/** Note au journal un geste du client (annulation, reconfirmation, réponse à un nouvel horaire, depuis son lien). Ne lève jamais. */
export const noterGeste = (s: Suivi, type: TypeGeste): Promise<void> => journalBase.noter(s, type, "fait").catch(() => undefined);

/**
 * Retire du journal d'une réservation les lignes d'un type qui ne valent plus : le rappel quand la date change (il
 * repartira la veille de la nouvelle date), l'annulation du client quand l'équipe rétablit la réservation, la
 * confirmation quand une réservation passe sous option (la lever pourra la renvoyer). Un envoi en cours n'est pas touché. Ne lève jamais : journal absent ou muet, rien ne se passe.
 */
export async function retirerDuJournal(reservationId: string, type: "rappel" | "annulation_client" | "confirmation"): Promise<void> {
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

/**
 * Le message libre de l'équipe (25/12/2026). Plusieurs peuvent partir pour une même réservation, cinq au plus par
 * jour : chaque envoi ouvre d'abord sa ligne « en_cours » au journal, puis compte les messages du jour (messageDeTrop,
 * sa propre ligne comprise). Deux postes au même instant ne dépassent donc pas la limite à eux deux.
 * Un second compte borne tout l'établissement (messageDeTropEtab) : le texte libre ne sert pas à un envoi en nombre.
 */
/** Ce que l'historique garde d'un message : son texte, sans le lien de suivi, et qui l'a écrit */
export type TraceMessage = { contenu: string; par: string };
export type JournalMessages = {
  /** Ouvre la ligne de cet envoi. « absent » : le journal n'accepte pas encore les messages (migration non appliquée). « panne » : base muette. */
  ouvrir: (s: Suivi, trace?: TraceMessage) => Promise<{ id: number } | "absent" | "panne">;
  /** Les lignes « message » récentes de la réservation (issue, cree_le), celle qu'on vient d'ouvrir comprise ; null si illisible */
  recents: (s: Suivi, depuis: string) => Promise<{ issue: string; cree_le: string }[] | null>;
  /** Les lignes « message » récentes de tout l'établissement, toutes réservations confondues ; null si illisible */
  recentsEtab: (s: Suivi, depuis: string) => Promise<{ issue: string; cree_le: string }[] | null>;
  /** L'envoi est fini : la ligne dit s'il est parti. `false` (ou une erreur) : la trace n'a pas pu être écrite, l'appelant réessaie. */
  conclure: (id: number, issue: IssueCourriel) => Promise<boolean | void>;
  /** L'envoi n'a pas eu lieu (limite atteinte) : la ligne est retirée */
  retirer: (id: number) => Promise<void>;
};
const journalMessages: JournalMessages = {
  async ouvrir(s, trace) {
    const { supabaseAdmin } = await import("@/lib/supabaseAdmin");
    const ecrire = (plus: Partial<TraceMessage>) => supabaseAdmin.from("reservation_journal").insert({ reservation_id: s.reservationId, etablissement_id: s.etabId, type: "message", issue: "en_cours", ...plus }).select("id").single();
    let { data, error } = await ecrire(trace ?? {});
    // Colonnes du texte pas encore en base (migration « reservations_historique ») : le message part, sans que son texte soit gardé
    if (error && trace && absentEnBase(error)) ({ data, error } = await ecrire({}));
    if (!error && data) return { id: Number((data as { id: number }).id) };
    // 23514 : la contrainte de type refuse encore « message » ; table absente : même cause, la migration manque
    if (error && (error.code === "23514" || absentEnBase(error))) return "absent";
    console.error("[reservations] journal non écrit :", error?.code ?? "");
    return "panne";
  },
  async recents(s, depuis) {
    const { supabaseAdmin } = await import("@/lib/supabaseAdmin");
    const { data, error } = await supabaseAdmin.from("reservation_journal").select("issue, cree_le").eq("reservation_id", s.reservationId).eq("type", "message").gte("cree_le", depuis).limit(200);
    return error ? null : ((data ?? []) as { issue: string; cree_le: string }[]);
  },
  async recentsEtab(s, depuis) {
    const { supabaseAdmin } = await import("@/lib/supabaseAdmin");
    // Les plus récentes d'abord : au-delà de la limite du jour, le compte exact n'importe plus
    const { data, error } = await supabaseAdmin.from("reservation_journal").select("issue, cree_le").eq("etablissement_id", s.etabId).eq("type", "message").gte("cree_le", depuis).order("cree_le", { ascending: false }).limit(1000);
    return error ? null : ((data ?? []) as { issue: string; cree_le: string }[]);
  },
  async conclure(id, issue) {
    const { supabaseAdmin } = await import("@/lib/supabaseAdmin");
    const { error } = await supabaseAdmin.from("reservation_journal").update({ issue, cree_le: new Date().toISOString() }).eq("id", id);
    if (error) console.error("[reservations] journal non mis à jour :", error.code ?? "");
    return !error;
  },
  async retirer(id) {
    const { supabaseAdmin } = await import("@/lib/supabaseAdmin");
    const { error } = await supabaseAdmin.from("reservation_journal").delete().eq("id", id);
    if (error) console.error("[reservations] journal non libéré :", error.code ?? "");
  },
};
export type MoyensMessage = { journal: JournalMessages; expedier: (m: Envoi) => Promise<IssueCourriel>; maintenant?: () => Date; /** L'attente entre deux essais d'écriture de la trace (les tests n'attendent pas) */ attendre?: (ms: number) => Promise<void> };
/**
 * Envoie un message libre et en garde la trace. « absent » : le journal n'est pas prêt, rien ne part. « limite » : cinq
 * messages sont déjà partis aujourd'hui pour cette réservation, rien ne part. « limite_etab » : le restaurant a atteint
 * sa limite du jour, rien ne part. « panne » : le journal ne répond pas, rien ne part.
 * Message parti : sa trace « envoyé » est écrite, et retentée si la base est muette un instant (comme envoyerSuivi) ;
 * sinon la ligne resterait « en cours », absente de la fiche et bientôt hors du compte de la limite.
 */
export async function envoyerMessage(p: Envoi & { suivi: Suivi; trace?: TraceMessage }, moyens: MoyensMessage = { journal: journalMessages, expedier: expedierResend }): Promise<IssueCourriel | "absent" | "limite" | "limite_etab" | "panne"> {
  const { journal, expedier } = moyens, maintenant = (moyens.maintenant ?? (() => new Date()))();
  const ligne = await journal.ouvrir(p.suivi, p.trace).catch(() => "panne" as const);
  if (ligne === "absent" || ligne === "panne") return ligne;
  // Trente-six heures couvrent toujours le jour en cours à Paris ; le tri par jour se fait dans messageDeTrop
  const depuis = new Date(maintenant.getTime() - 36 * 3600 * 1000).toISOString();
  const recents = await journal.recents(p.suivi, depuis).catch(() => null);
  const refus = recents == null ? "panne" as const : messageDeTrop(recents, maintenant) ? "limite" as const : null;
  // Le compte de l'établissement ne se lit que si celui de la réservation laisse passer
  const duRestaurant = refus ? null : await journal.recentsEtab(p.suivi, depuis).catch(() => null);
  const refusEtab = refus ?? (duRestaurant == null ? "panne" as const : messageDeTropEtab(duRestaurant, maintenant) ? "limite_etab" as const : null);
  if (refusEtab) {
    await journal.retirer(ligne.id).catch(() => undefined);
    return refusEtab;
  }
  let issue: IssueCourriel = "non_envoye";
  try { issue = await expedier({ etabNom: p.etabNom, email: p.email, courriel: p.courriel }); } catch { issue = "non_envoye"; }
  // Parti : la trace doit s'écrire. Non parti : un seul essai suffit, une ligne restée « en cours » ne compte pas longtemps.
  const essais = issue === "envoye" ? ESSAIS_CONCLURE : 1;
  for (let essai = 1; essai <= essais; essai++) {
    const ecrit = await journal.conclure(ligne.id, issue).then((r) => r !== false, () => false);
    if (ecrit || essai === essais) break;
    await (moyens.attendre ?? patienter)(ATTENTE_CONCLURE_MS * essai);
  }
  return issue;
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

/**
 * L'adresse e-mail et le jeton de suivi d'une réservation, lus sur la même ligne au même instant, juste avant un envoi :
 * un lien n'accompagne jamais une adresse qui n'est plus la sienne (changer l'adresse renouvelle le jeton). Avec
 * `avecJeton`, la réservation reçoit d'abord un jeton si elle n'en a pas. null : la base ne répond pas, ou la
 * réservation n'existe plus. Colonne du jeton absente (migration « reservations_suivi ») : l'adresse seule.
 */
export async function adresseEtJeton(reservationId: string, etabId: string, avecJeton: boolean): Promise<{ email: string | null; jeton: string | null } | null> {
  try {
    if (avecJeton) await jetonDe(reservationId);
    const { supabaseAdmin } = await import("@/lib/supabaseAdmin");
    const lire = (colonnes: string) => supabaseAdmin.from("reservations").select(colonnes).eq("id", reservationId).eq("etablissement_id", etabId).maybeSingle();
    let { data, error } = await lire("email, jeton");
    if (error && absentEnBase(error)) ({ data, error } = await lire("email"));
    if (error || !data) return null;
    const ligne = data as unknown as { email: string | null; jeton?: string | null };
    return { email: ligne.email ?? null, jeton: avecJeton ? ligne.jeton ?? null : null };
  } catch {
    return null;
  }
}
