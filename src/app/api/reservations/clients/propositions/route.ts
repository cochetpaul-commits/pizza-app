import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { VENUS, type CiviliteResa } from "@/lib/reservations";
import { ID_ALLERGIES, ID_VIP, etiquettesDe, etiquettesVisibles } from "@/lib/reservationsEtiquettes";
import { RESERVE_PROPOSITIONS, filtresProposition, plusVenus, type ClientPropose } from "@/lib/reservationsFichier";
import { frequenceClient } from "@/lib/reservationsFrequence";
import { absenceDe } from "@/lib/reservationsAbsence";
import { maintenantParis } from "@/lib/reservationsPublic";
import { accesReservations } from "../../acces";
import { absentEnBase } from "../../courriel";
import { lireCatalogueEtab } from "../../etiquettes";

export const runtime = "nodejs";

/**
 * Les clients proposés pendant qu'on remplit une réservation (24/12/2026). Ouverte à toute l'équipe qui a le cahier
 * (accesReservations), équipiers compris, et bornée à l'établissement en cours. Une lecture : rien n'est écrit.
 *
 * POST { champ: "telephone" | "nom", texte } : en POST pour que le nom ou le numéro tapé voyage dans le corps de la
 *   demande, jamais dans une adresse gardée par les journaux ou l'historique (même limite connue que la liste du fichier
 *   clients entre ce serveur et la base).
 * 200 { clients } : 6 au plus (PROPOSITIONS_MAX), les plus venus d'abord (cahier et avant le cahier), choisis
 *   parmi 60 fiches au plus (RESERVE_PROPOSITIONS, les plus venues avant le cahier) : au-delà de 60 homonymes, un client
 *   connu du seul cahier peut manquer, et taper aussi le prénom ou le numéro le retrouve. À partir de 3 lettres ou de 4 chiffres ; en dessous, liste vide sans lecture. Ni page suivante, ni total, ni mention qu'il y en a d'autres : cette
 *   route aide à reconnaître quelqu'un, elle ne sert pas à parcourir le fichier (qui reste aux managers et à la direction).
 *   Seules les étiquettes « VIP » et « Allergies » partent, filtrées selon le rôle : si le restaurant réserve un jour
 *   l'une de ces catégories, un équipier ne la reçoit plus.
 *   Ni note, ni historique, ni accord : ils viennent avec la fiche, une fois le client choisi.
 * 400 envoi illisible ; 403 sans le cahier ; 500 base muette (l'écran se tait et la saisie continue).
 * Aucun nom ni numéro dans les journaux : seulement le code de l'erreur de la base.
 */
const COLONNES = "id, nom, prenom, civilite, telephone, email, visites_importees, importe_le, bloque, etiquettes";
/** Une lecture de la base rend 1 000 lignes au plus : les venues se lisent par tranches, 10 000 au plus */
const TRANCHE = 1000, VENUES_MAX = 10_000;
type Brute = { id: string; nom: string | null; prenom: string | null; civilite: string | null; telephone: string; email: string | null; visites_importees: number | null; importe_le: string | null; bloque: boolean | null; etiquettes: string[] | null };

const echec = (etape: string, e?: { code?: string } | null) => {
  console.error(`[reservations] propositions de clients, ${etape} :`, e?.code ?? "erreur");
  return NextResponse.json({ error: "Les clients n'ont pas pu être cherchés." }, { status: 500 });
};

export async function POST(req: NextRequest) {
  const a = await accesReservations(req);
  if ("erreur" in a) return a.erreur;
  const corps = (await req.json().catch(() => null)) as { champ?: unknown; texte?: unknown } | null;
  if (!corps || typeof corps.texte !== "string" || (corps.champ !== "telephone" && corps.champ !== "nom")) return NextResponse.json({ error: "Envoi illisible." }, { status: 400 });
  const conditions = filtresProposition(corps.champ, corps.texte);
  if (!conditions) return NextResponse.json({ clients: [] });

  // Sans catalogue lu, on ne sait pas ce qu'un équipier a le droit de voir : rien n'est rendu
  const catalogue = await lireCatalogueEtab(a.etabId).then((c) => c.catalogue, () => null);
  if (!catalogue) return echec("catalogue");

  let q = supabaseAdmin.from("reservation_clients").select(COLONNES).eq("etablissement_id", a.etabId).not("telephone", "is", null);
  for (const condition of conditions) q = q.or(condition);
  const { data, error } = await q.order("visites_importees", { ascending: false, nullsFirst: false }).order("updated_at", { ascending: false }).order("id").limit(RESERVE_PROPOSITIONS);
  // Fichier clients pas encore repris dans la base : rien à proposer, ce n'est pas une panne
  if (error) return absentEnBase(error) ? NextResponse.json({ clients: [] }) : echec("lecture", error);
  const brutes = (data ?? []) as unknown as Brute[];
  if (brutes.length === 0) return NextResponse.json({ clients: [] });

  // Un nombre de venues faux ferait dire « Pas encore venu » d'un habitué : illisible ou incomplet, plutôt rien
  const jours = new Map<string, string[]>(), passe = new Map<string, { jour: string; heure: string; statut: string }[]>(), ids = brutes.map((b) => b.id);
  for (let debut = 0; ; debut += TRANCHE) {
    if (debut >= VENUES_MAX) return echec("trop de venues");
    const { data: venues, error: e2 } = await supabaseAdmin.from("reservations").select("client_id, jour, heure, statut").eq("etablissement_id", a.etabId).in("client_id", ids).in("statut", [...VENUS, "no_show"]).order("id").range(debut, debut + TRANCHE - 1);
    if (e2) return echec("venues", e2);
    for (const v of venues ?? []) passe.set(v.client_id as string, [...(passe.get(v.client_id as string) ?? []), v as unknown as { jour: string; heure: string; statut: string }]);
    for (const v of venues ?? []) if (v.statut !== "no_show") jours.set(v.client_id as string, [...(jours.get(v.client_id as string) ?? []), v.jour as string]);
    if ((venues ?? []).length < TRANCHE) break;
  }

  const aujourdhui = maintenantParis(new Date()).jour;
  const clients: ClientPropose[] = plusVenus(brutes, new Map([...jours].map(([id, l]) => [id, l.length]))).map((b) => ({
    id: b.id, nom: b.nom ?? "", prenom: b.prenom, civilite: b.civilite as CiviliteResa | null, telephone: b.telephone, email: b.email,
    visites: b.visites, frequence: frequenceClient({ jours: jours.get(b.id) ?? [], importees: b.visites_importees, importeLe: b.importe_le, aujourdhui }),
    etiquettes: etiquettesDe(catalogue, etiquettesVisibles(catalogue, b.etiquettes, a.manager), [ID_VIP, ID_ALLERGIES]), bloque: b.bloque === true, absence: absenceDe(passe.get(b.id) ?? [], aujourdhui),
  }));
  return NextResponse.json({ clients });
}
