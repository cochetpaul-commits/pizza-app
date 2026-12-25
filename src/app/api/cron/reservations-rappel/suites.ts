import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { VENUS, decalerJour, serviceDe } from "@/lib/reservations";
import { prenomPourCourriel, type Courriel } from "@/lib/reservationsPublic";
import { absenceDe } from "@/lib/reservationsAbsence";
import { JOURS_SUITES, doitDemanderAvis, refuseSuites, type SuitesVisite } from "@/lib/reservationsSuites";
import { texteAbsence, texteAvis } from "@/lib/reservationsSuitesCourriels";
import { envoyerSuivi } from "../../reservations/courriel";

/**
 * Les e-mails d'après la visite, envoyés par la tâche quotidienne du rappel : un mot à qui n'est pas venu, une demande
 * d'avis à qui est venu. Seulement les réservations des JOURS_SUITES derniers jours qui ont une adresse.
 * Une même personne peut avoir deux fiches (deux numéros, une adresse) ou aucune (nouveau client du site jamais venu) :
 * son passé, ses demandes d'avis et ses refus se cherchent donc par fiche, par adresse et par numéro.
 * L'état se relit juste avant chaque envoi. Le journal garantit un seul envoi par réservation et par type ; sans lui
 * (migration non appliquée), rien ne part. Au plus un e-mail par adresse à chaque passage.
 */
type Ligne = { id: string; client_id: string | null; telephone: string | null; prenom: string | null; email: string; jour: string; heure: string; statut: string };
type Compte = { envoyes: number; ignores: number; echecs: number; restants: number };
type Passee = { id: string; jour: string; heure: string; statut: string; email: string | null };
const cle = (r: { jour: string; heure: string }) => `${r.jour} ${String(r.heure).slice(0, 5)}`;
const adresse = (v: string | null | undefined) => (v ?? "").trim().toLowerCase();
/** « _ » et « % » sont des jokers pour la base : une adresse se cherche à la lettre, majuscules à part */
const aLaLettre = (v: string) => v.replace(/[\\%_]/g, "\\$&");

/** Tout ce que l'on sait de la personne ; null si une lecture échoue (alors rien ne part) */
async function passeDe(r: Ligne, etabId: string, aujourdhui: string): Promise<{ resas: Passee[]; avis: string[]; refus: boolean } | null> {
  const mail = adresse(r.email), motif = aLaLettre(mail);
  const resas = () => supabaseAdmin.from("reservations").select("id, jour, heure, statut, email").eq("etablissement_id", etabId).in("statut", [...VENUS, "no_show"]).lte("jour", aujourdhui).order("jour", { ascending: false }).order("heure", { ascending: false }).limit(300);
  const avis = () => supabaseAdmin.from("reservation_journal").select("id, reservation:reservations!inner(client_id, email, jour, heure)").eq("etablissement_id", etabId).eq("type", "avis").in("issue", ["envoye", "en_cours"]).limit(50);
  const fiches = () => supabaseAdmin.from("reservation_clients").select("id, bloque, etiquettes").eq("etablissement_id", etabId).limit(20);
  const [parMail, parFiche, avisMail, avisFiche, fichesMail, ficheLiee] = await Promise.all([
    resas().ilike("email", motif),
    r.client_id ? resas().eq("client_id", r.client_id) : r.telephone ? resas().eq("telephone", r.telephone) : null,
    avis().ilike("reservation.email", motif),
    r.client_id ? avis().eq("reservation.client_id", r.client_id) : null,
    fiches().ilike("email", motif),
    r.client_id ? fiches().eq("id", r.client_id) : r.telephone ? fiches().eq("telephone", r.telephone) : null,
  ]);
  if ([parMail, parFiche, avisMail, avisFiche, fichesMail, ficheLiee].some((x) => x?.error)) return null;
  const uniques = new Map([...(parMail.data ?? []), ...(parFiche?.data ?? [])].map((x) => [x.id as string, x as Passee]));
  const demandes = new Map([...(avisMail.data ?? []), ...(avisFiche?.data ?? [])].map((d) => [d.id as number, cle((d as unknown as { reservation: { jour: string; heure: string } }).reservation)]));
  const refus = [...(fichesMail.data ?? []), ...(ficheLiee?.data ?? [])].some((f) => f.bloque === true || refuseSuites(f.etiquettes));
  return { resas: [...uniques.values()], avis: [...demandes.values()].sort(), refus };
}

export async function envoyerSuites(p: { etabId: string; etabNom: string; suites: SuitesVisite; aujourdhui: string; tempsEpuise: () => boolean }): Promise<Compte> {
  const c: Compte = { envoyes: 0, ignores: 0, echecs: 0, restants: 0 }, { suites, etabId, etabNom } = p;
  const statuts = [...(suites.absence ? ["no_show"] : []), ...(suites.avis && suites.lienAvis ? VENUS : [])];
  if (statuts.length === 0) return c;
  const { data, error } = await supabaseAdmin.from("reservations").select("id, client_id, telephone, prenom, email, jour, heure, statut")
    .eq("etablissement_id", etabId).gte("jour", decalerJour(p.aujourdhui, -JOURS_SUITES)).lt("jour", p.aujourdhui).in("statut", statuts)
    .not("email", "is", null).neq("origine", "sur_place").order("jour", { ascending: false }).order("heure", { ascending: false }).limit(1000);
  if (error) { console.error("[reservations] suites de visite :", error.code ?? "erreur"); c.echecs++; return c; }
  const lignes = (data ?? []) as Ligne[], faits = new Set<string>();
  for (const [i, r] of lignes.entries()) {
    if (p.tempsEpuise()) { c.restants += lignes.length - i; break; }
    const mail = adresse(r.email);
    if (!mail || faits.has(mail)) { c.ignores++; continue; }
    const passe = await passeDe(r, etabId, p.aujourdhui);
    if (!passe) { c.echecs++; continue; }
    const { resas, avis } = passe, venues = resas.filter((x) => x.statut !== "no_show");
    if (passe.refus || resas.find((x) => x.id === r.id)?.statut !== r.statut) { c.ignores++; continue; }
    let type: "absence" | "avis", courriel: Courriel;
    const base = { etabNom, prenom: prenomPourCourriel(r.prenom), jour: r.jour };
    if (r.statut === "no_show") {
      const a = absenceDe(resas, p.aujourdhui);
      // Venu au même service sur une autre réservation (doublon, horaire changé) : la personne était bien là
      const etaitLa = venues.some((x) => x.jour === r.jour && serviceDe(x.heure) === serviceDe(r.heure));
      if (!a || cle(a) !== cle(r) || etaitLa) { c.ignores++; continue; }
      type = "absence"; courriel = texteAbsence({ ...base, heure: String(r.heure).slice(0, 5) });
    } else {
      const derniere = avis[avis.length - 1] ?? "";
      // Un service compte pour une visite, même avec deux tables
      const visitesDepuis = new Set(venues.filter((x) => x.jour < p.aujourdhui && cle(x) > derniere).map((x) => `${x.jour} ${serviceDe(x.heure)}`)).size;
      if (!doitDemanderAvis({ demandes: avis.length, visitesDepuis })) { c.ignores++; continue; }
      type = "avis"; courriel = texteAvis({ ...base, lienAvis: suites.lienAvis });
    }
    const issue = await envoyerSuivi({ type, journalExige: true, suivi: { reservationId: r.id, etabId }, etabNom, email: r.email.trim(), courriel });
    if (issue === "envoye") { c.envoyes++; faits.add(mail); } else if (issue === "aucun") c.ignores++; else c.echecs++;
  }
  return c;
}
