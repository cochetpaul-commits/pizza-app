import { NextRequest, NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { LOT_RENOMMAGE, cleEtiquette, familleClients, familleReservations, renommerSurFiche, validerRenommage } from "@/lib/reservationsEtiquettes";
import { accesReservations } from "../../acces";
import { absentEnBase } from "../../courriel";
import { lireCatalogueEtab } from "../../etiquettes";
import { UUID } from "../../lignes";

export const runtime = "nodejs";

/**
 * Renommer une étiquette sur les fiches clients qui la portent (26/12/2026), après son renommage dans le catalogue.
 * Managers et direction seulement, borné à l'établissement en cours.
 * POST { ancien, nouveau, apres? } : le nouveau nom doit être une étiquette du catalogue ENREGISTRÉ et l'ancien ne plus
 *   y être (validerRenommage) : la route ne sert pas à verser une étiquette dans une autre.
 *   Par lots : chaque appel parcourt les fiches dans l'ordre de leur identifiant à partir de `apres`, en renomme 200 au
 *   plus (LOT_RENOMMAGE), et rend { renommees, sautees, apres, fini }. L'écran rappelle avec `apres` tant que `fini`
 *   est faux. `sautees` : fiches changées par quelqu'un d'autre entre la lecture et l'écriture, laissées telles quelles
 *   (relancer le renommage les reprend). Seule la liste des étiquettes de la fiche est écrite : ni sa date de mise à
 *   jour ni sa marque d'import ne bougent (le fichier clients garde son ordre).
 *   `famille` : "clients" (sans elle aussi) pour les fiches clients, "reservations" pour les réservations qui portent
 *   l'étiquette ; le nom se contrôle alors contre cette famille du catalogue. Tant que la migration
 *   « reservations_etiquettes_couleur_option » n'est pas appliquée, aucune réservation n'en porte : zéro renommée, fini.
 * Compte rendu sans nom ni numéro : seulement des nombres.
 * 400 demande refusée ; 403 hors managers et direction ; 409 colonne absente du fichier clients ; 500 base muette.
 */
const non = (error: string, status: number) => NextResponse.json({ error }, { status });
/** Fiches relues au plus par appel, par pages de 1 000 */
const PAGES_MAX = 10, PAGE = 1000, ENSEMBLE = 10;

export async function POST(req: NextRequest) {
  const a = await accesReservations(req);
  if ("erreur" in a) return a.erreur;
  if (!a.manager) return non("Renommer une étiquette sur les fiches est réservé aux managers et à la direction.", 403);
  const corps = (await req.json().catch(() => null)) as { ancien?: unknown; nouveau?: unknown; apres?: unknown; famille?: unknown } | null;
  if (!corps || typeof corps !== "object") return non("Envoi illisible.", 400);
  if (corps.famille !== undefined && corps.famille !== "clients" && corps.famille !== "reservations") return non("Envoi illisible.", 400);
  const resas = corps.famille === "reservations", table = resas ? "reservations" : "reservation_clients";
  let catalogue;
  try { const lu = (await lireCatalogueEtab(a.etabId)).catalogue; catalogue = resas ? familleReservations(lu) : familleClients(lu); } catch { return non("Le catalogue des étiquettes n'a pas pu être lu. Réessayez.", 500); }
  const v = validerRenommage(catalogue, corps.ancien, corps.nouveau);
  if ("erreur" in v) return non(v.erreur, 400);
  if (corps.apres != null && (typeof corps.apres !== "string" || !UUID.test(corps.apres))) return non("Envoi illisible.", 400);

  const cle = cleEtiquette(v.ancien);
  let apres = (corps.apres as string | null | undefined) ?? null, fini = false;
  const aRenommer: { id: string; etiquettes: string[]; updated_at: string | null }[] = [];
  for (let page = 0; page < PAGES_MAX && aRenommer.length < LOT_RENOMMAGE; page++) {
    let q = supabaseAdmin.from(table).select("id, etiquettes, updated_at").eq("etablissement_id", a.etabId).neq("etiquettes", "{}").order("id").limit(PAGE);
    if (apres) q = q.gt("id", apres);
    const { data, error } = await q;
    // Sans la colonne, aucune réservation ne porte d'étiquette : il n'y a rien à renommer
    if (resas && absentEnBase(error)) return NextResponse.json({ renommees: 0, sautees: 0, apres: null, fini: true });
    if (error) return absentEnBase(error) ? non("Les étiquettes ne peuvent pas encore être renommées sur les fiches : une mise à jour de la base de données (« reservation_clients_import ») n'est pas appliquée.", 409) : non(resas ? "Les réservations n'ont pas pu être lues. Réessayez." : "Le fichier clients n'a pas pu être lu. Réessayez.", 500);
    const lignes = (data ?? []) as { id: string; etiquettes: unknown; updated_at: string | null }[];
    for (const l of lignes) {
      apres = l.id;
      const nouvelles = Array.isArray(l.etiquettes) && l.etiquettes.some((e) => typeof e === "string" && cleEtiquette(e) === cle) ? renommerSurFiche(l.etiquettes, v.ancien, v.nouveau) : null;
      if (nouvelles) aRenommer.push({ id: l.id, etiquettes: nouvelles, updated_at: l.updated_at ?? null });
      // Le lot est plein : on s'arrête sur cette fiche, l'appel suivant repart juste après
      if (aRenommer.length >= LOT_RENOMMAGE) break;
    }
    if (lignes.length < PAGE && aRenommer.length < LOT_RENOMMAGE) { fini = true; break; }
  }

  let renommees = 0, sautees = 0;
  for (let i = 0; i < aRenommer.length; i += ENSEMBLE) {
    const issues = await Promise.all(aRenommer.slice(i, i + ENSEMBLE).map(async (f) => {
      // La fiche ne s'écrit que si personne ne l'a changée depuis la lecture : ses autres étiquettes ne sont pas écrasées
      const q = supabaseAdmin.from(table).update({ etiquettes: f.etiquettes, ...(table === "reservations" ? { updated_by: a.userId } : {}) }).eq("id", f.id).eq("etablissement_id", a.etabId);
      const { data, error } = await (f.updated_at ? q.eq("updated_at", f.updated_at) : q.is("updated_at", null)).select("id");
      if (error) return "erreur" as const;
      return (data ?? []).length > 0 ? ("ok" as const) : ("sautee" as const);
    }));
    if (issues.includes("erreur")) {
      console.error("[reservations] renommage d'étiquette interrompu");
      return NextResponse.json({ error: `Le renommage s'est arrêté en route : ${renommees + issues.filter((x) => x === "ok").length} ${resas ? "réservations" : "fiches"} renommées. Relancez-le pour finir.` }, { status: 500 });
    }
    renommees += issues.filter((x) => x === "ok").length;
    sautees += issues.filter((x) => x === "sautee").length;
  }
  return NextResponse.json({ renommees, sautees, apres, fini });
}
