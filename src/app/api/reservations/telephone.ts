import { createHash, randomBytes, randomUUID } from "node:crypto";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { compte, type Reservation } from "@/lib/reservations";
import { absenceDe } from "@/lib/reservationsAbsence";
import { VENUS } from "@/lib/reservations";
import { ID_ALLERGIES, ID_VIP, etiquettesDe, etiquettesVisibles } from "@/lib/reservationsEtiquettes";
import { frequenceClient } from "@/lib/reservationsFrequence";
import { maintenantParis } from "@/lib/reservationsPublic";
import type { ClientAppel, EvenementAppel, LigneAppel, ProchaineResa } from "@/lib/reservationsAppels";
import { absentEnBase } from "./courriel";
import { lireCatalogueEtab } from "./etiquettes";

/** Côté serveur des appels du restaurant : le code secret de l'adresse, les lignes notées, et ce qu'on sait de qui appelle. */

export const empreinteDe = (code: string): string => createHash("sha256").update(code).digest("hex");
export const nouveauCode = (): string => randomBytes(32).toString("base64url");
export const nouveauCanal = (): string => `appels-${randomUUID()}`;
export const estCode = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{43}$/.test(v);

/** Note l'étape et réveille les écrans si elle change quelque chose ; rend vrai dans ce cas. Lève une erreur si la base ne répond pas. */
export async function noterAppel(etabId: string, canal: string, e: EvenementAppel): Promise<boolean> {
  const { data, error } = await supabaseAdmin.rpc("noter_appel_reservation", { p_etab: etabId, p_appel: e.appel, p_telephone: e.telephone, p_etat: e.etat, p_sonne: e.sonneLe, p_decroche: e.decrocheLe });
  if (error) throw new Error(error.code ?? "erreur");
  if (data === true) await reveiller(canal);
  return data === true;
}

/**
 * Un signal vide sur le canal de l'établissement : ni numéro ni nom. Les écrans relisent alors /api/reservations/appels, qui
 * contrôle qui demande. Perdu ou refusé, les écrans relisent d'eux-mêmes un peu plus tard : ce n'est jamais une erreur.
 */
async function reveiller(canal: string): Promise<void> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, cle = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !cle) return;
  try {
    const res = await fetch(`${url}/realtime/v1/api/broadcast`, {
      method: "POST", signal: AbortSignal.timeout(2000), headers: { "Content-Type": "application/json", apikey: cle, Authorization: `Bearer ${cle}` },
      body: JSON.stringify({ messages: [{ topic: canal, event: "appel", payload: {}, private: false }] }),
    });
    if (!res.ok) console.error("[appels] signal refusé :", res.status);
  } catch { console.error("[appels] signal non parti"); }
}

/**
 * Le ménage de la nuit : les appels de plus de quatorze jours s'effacent, même si plus aucun n'arrive, et le canal qui réveille
 * les écrans change de nom (qui n'a plus accès au cahier ne peut plus l'écouter). Base pas à jour ou muette : la nuit suivante.
 */
export async function menageAppels(maintenant: Date): Promise<void> {
  try {
    const { error } = await supabaseAdmin.from("reservation_appels").delete().lt("sonne_le", new Date(maintenant.getTime() - 14 * 86_400_000).toISOString());
    if (error) { if (!absentEnBase(error)) console.error("[appels] ménage :", error.code); return; }
    const { data } = await supabaseAdmin.from("reservation_telephonie").select("etablissement_id, canal");
    for (const t of data ?? []) await supabaseAdmin.from("reservation_telephonie").update({ canal: nouveauCanal() }).eq("etablissement_id", t.etablissement_id).eq("canal", t.canal);
  } catch { console.error("[appels] ménage impossible"); }
}

const COLONNES = "id, appel_id, telephone, etat, sonne_le, decroche_le, fini_le, maj_le, rappele_le";
export const LIGNES_MAX = 1000;
export async function lireLignes(etabId: string, depuis: Date): Promise<LigneAppel[]> {
  const { data, error } = await supabaseAdmin.from("reservation_appels").select(COLONNES).eq("etablissement_id", etabId).gte("sonne_le", depuis.toISOString()).order("sonne_le", { ascending: false }).order("id").limit(LIGNES_MAX);
  if (error) throw new Error(error.code ?? "erreur");
  return (data ?? []) as LigneAppel[];
}

type Fiche = { id: string; telephone: string; nom: string | null; prenom: string | null; visites_importees: number | null; importe_le: string | null; bloque: boolean | null; etiquettes: string[] | null };
type Resa = Pick<Reservation, "id" | "jour" | "heure" | "statut" | "couverts" | "nom" | "client_id" | "telephone"> & { prenom: string | null };
const TRANCHE = 1000, PAR_LOT = 100;

/** Pour chaque numéro : sa fiche client (étiquettes filtrées selon le rôle) et sa prochaine réservation, même sans fiche */
export async function reconnaitre(etabId: string, numeros: readonly string[], manager: boolean): Promise<Map<string, { client: ClientAppel | null; prochaine: ProchaineResa | null }>> {
  const rendu = new Map<string, { client: ClientAppel | null; prochaine: ProchaineResa | null }>(), uniques = [...new Set(numeros)];
  if (uniques.length === 0) return rendu;
  const { catalogue } = await lireCatalogueEtab(etabId);
  const maintenant = maintenantParis(new Date());
  for (let i = 0; i < uniques.length; i += PAR_LOT) {
    const lot = uniques.slice(i, i + PAR_LOT);
    const { data, error } = await supabaseAdmin.from("reservation_clients").select("id, telephone, nom, prenom, visites_importees, importe_le, bloque, etiquettes").eq("etablissement_id", etabId).in("telephone", lot);
    if (error) throw new Error(error.code ?? "erreur");
    const fiches = (data ?? []) as Fiche[], resas = new Map<string, Resa>();
    for (const [colonne, valeurs] of [["telephone", lot], ["client_id", fiches.map((f) => f.id)]] as const) {
      if (valeurs.length === 0) continue;
      for (let debut = 0; ; debut += TRANCHE) {
        const { data: lues, error: e2 } = await supabaseAdmin.from("reservations").select("id, jour, heure, statut, couverts, nom, prenom, client_id, telephone").eq("etablissement_id", etabId).in(colonne, valeurs).order("id").range(debut, debut + TRANCHE - 1);
        if (e2) throw new Error(e2.code ?? "erreur");
        for (const r of (lues ?? []) as Resa[]) resas.set(r.id, { ...r, heure: r.heure.slice(0, 5) });
        if ((lues ?? []).length < TRANCHE) break;
      }
    }
    for (const tel of lot) {
      const f = fiches.find((x) => x.telephone === tel) ?? null;
      const siennes = [...resas.values()].filter((r) => (r.client_id ? r.client_id === f?.id : r.telephone === tel));
      const venues = siennes.filter((r) => f && r.client_id === f.id && VENUS.includes(r.statut) && r.jour <= maintenant.jour).map((r) => r.jour).sort();
      // Aujourd'hui compris, même un peu passée : le client en retard qui appelle
      const suite = siennes.filter((r) => r.jour >= maintenant.jour && compte(r) && !VENUS.includes(r.statut)).sort((a, b) => `${a.jour} ${a.heure}`.localeCompare(`${b.jour} ${b.heure}`))[0];
      rendu.set(tel, {
        client: f && {
          id: f.id, nom: f.nom ?? "", prenom: f.prenom, visites: venues.length + (f.visites_importees ?? 0), bloque: f.bloque === true,
          frequence: frequenceClient({ jours: venues, importees: f.visites_importees, importeLe: f.importe_le, aujourdhui: maintenant.jour }),
          etiquettes: etiquettesDe(catalogue, etiquettesVisibles(catalogue, f.etiquettes, manager), [ID_VIP, ID_ALLERGIES]),
          absence: absenceDe(siennes.filter((r) => r.client_id === f.id), maintenant.jour), derniereVenue: venues[venues.length - 1] ?? null,
        },
        prochaine: suite ? { id: suite.id, jour: suite.jour, heure: suite.heure, couverts: suite.couverts, nom: suite.nom, prenom: suite.prenom } : null,
      });
    }
  }
  return rendu;
}
