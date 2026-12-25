import { compte, creneaux, reglesCreneau, type ReglagesResa, type Reservation, type ServiceResa } from "@/lib/reservations";

/**
 * Le « contexte » d'une réservation (25/12/2026, demande de Paul d'après Zenchef) : combien de couverts arrivent à chaque
 * créneau de son service, pour voir d'un coup d'œil si son heure est chargée. Tous les créneaux ouverts y sont, vides
 * compris, et les heures hors créneau qui portent une réservation. Les annulées et les no-shows ne comptent pas.
 */
export type CreneauContexte = { heure: string; couverts: number; reservations: number; /** Couverts au plus à cette heure ; null : pas de limite */ limite: number | null };
export function contexteService(liste: readonly Reservation[], jour: string, service: ServiceResa, reglages: ReglagesResa): CreneauContexte[] {
  const m = new Map(creneaux(service, reglages, jour).map((h) => [h, { couverts: 0, reservations: 0 }]));
  for (const r of liste) {
    if (r.jour !== jour || r.service !== service || !compte(r)) continue;
    const c = m.get(r.heure) ?? { couverts: 0, reservations: 0 };
    m.set(r.heure, { couverts: c.couverts + r.couverts, reservations: c.reservations + 1 });
  }
  return [...m].sort(([a], [b]) => a.localeCompare(b)).map(([heure, c]) => ({ heure, ...c, limite: reglesCreneau(jour, service, heure, reglages).maxCouverts }));
}
/** Le haut du graphique, sur un compte rond : au moins le plus chargé, et la limite de l'heure regardée */
export function hautContexte(creneaux: readonly CreneauContexte[], heure: string): number {
  const max = Math.max(4, ...creneaux.map((c) => c.couverts), creneaux.find((c) => c.heure === heure)?.limite ?? 0), pas = max <= 10 ? 2 : max <= 25 ? 5 : max <= 60 ? 10 : 20;
  // Un multiple de deux pas : le milieu de l'axe est rond lui aussi
  return Math.ceil(max / (2 * pas)) * 2 * pas;
}
