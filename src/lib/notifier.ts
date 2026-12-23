import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { notifyUsers } from "@/lib/pushNotify";

/**
 * Notifications côté serveur (23/12/2026) : une ligne dans la cloche de l'appli, puis une notification
 * sur le téléphone quand la personne l'a activée. Un envoi raté ne fait jamais échouer l'action d'origine.
 */
export async function prevenirComptes(comptes: string[], type: "planning" | "conge", titre: string, corps: string, lien: string): Promise<number> {
  const uniques = [...new Set(comptes.filter(Boolean))];
  if (!uniques.length) return 0;
  try {
    await supabaseAdmin.from("notifications").insert(uniques.map((user_id) => ({ user_id, type, titre, corps, lien })));
    await Promise.allSettled(uniques.map((u) => notifyUsers([u], { title: titre, body: corps, url: lien })));
  } catch (e) { console.error("[notifier]", e instanceof Error ? e.message : e); }
  return uniques.length;
}

/** Comptes des responsables de l'établissement et des administrateurs, hors comptes désactivés */
export async function comptesResponsables(etab: string | null, sauf?: string): Promise<string[]> {
  const { data } = await supabaseAdmin.from("profiles").select("id, role, etablissements_access, desactive_le").in("role", ["group_admin", "manager"]);
  return (data ?? []).filter((p) => !p.desactive_le && p.id !== sauf && (p.role === "group_admin" || !etab || ((p.etablissements_access as string[] | null) ?? []).includes(etab))).map((p) => p.id as string);
}

const JOURS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
/** « mardi 22 décembre » */
export function jourEnClair(date: string): string {
  const d = new Date(`${date.slice(0, 10)}T12:00:00Z`);
  return `${JOURS[d.getUTCDay()]} ${d.getUTCDate() === 1 ? "1er" : d.getUTCDate()} ${MOIS[d.getUTCMonth()]}`;
}
