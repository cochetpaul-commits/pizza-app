import { VENUS, LIBELLE_STATUT, LIBELLE_ZONE, afficherTelephone, compte, nomComplet, totalService, trier, type Reservation, type ServiceResa } from "@/lib/reservations";
import { etatOption } from "@/lib/reservationsPrise";

/**
 * La feuille de service imprimée (24/12/2026) : un secours papier si l'appli ou internet tombe en plein service. Du calcul
 * seulement, à partir des réservations déjà à l'écran ; la mise en page est dans FeuilleService.tsx.
 */
export type LigneFeuille = {
  id: string; heure: string; nom: string; couverts: number;
  /** « Salle », « 50 + 60 » : vides si rien n'est choisi */
  zone: string; table: string;
  telephone: string; notes: string;
  /** Jardin souhaité, état s'il change le service, option, VIP, étiquettes lisibles par la personne qui imprime */
  reperes: string[];
};
export type Feuille = {
  /** Ce qui compte dans le service, comme dans le cahier : les demandes en attente y sont, la liste d'attente non */
  reservations: number; couverts: number;
  /** Confirmées, à reconfirmer, arrivées, à table ou déjà parties, de la plus tôt à la plus tard */
  lignes: LigneFeuille[];
  demandes: LigneFeuille[]; listeAttente: LigneFeuille[];
};
type Instant = { jour: string; heure: string };

/** Des lignes vides, pour écrire à la main les clients de passage */
export const LIGNES_VIDES = 6;

/** Les étiquettes et le VIP disent parfois la même chose : une seule fois sur le papier */
const sansDoublon = (l: string[]): string[] => l.filter((x, i) => l.findIndex((y) => y.toLowerCase() === x.toLowerCase()) === i);

export function feuilleService(c: {
  duJour: readonly Reservation[]; service: ServiceResa; instant: Instant;
  /** Les étiquettes VIP des clients, déjà filtrées pour cette personne */
  vip: Readonly<Record<string, readonly { nom: string }[]>>;
}): Feuille {
  const duService = trier(c.duJour.filter((r) => r.service === c.service));
  const ligne = (r: Reservation): LigneFeuille => ({
    id: r.id, heure: r.heure, nom: nomComplet(r), couverts: r.couverts, zone: r.zone ? LIBELLE_ZONE[r.zone] : "", table: r.table_label?.trim() ?? "",
    telephone: afficherTelephone(r.telephone), notes: r.notes?.trim() ?? "",
    reperes: sansDoublon([
      r.jardin_souhaite && r.zone !== "jardin" ? "Jardin si beau" : "",
      // La case « Arrivé » reste vide : l'état connu à l'impression se lit à côté
      VENUS.includes(r.statut) || r.statut === "a_reconfirmer" ? LIBELLE_STATUT[r.statut] : "",
      etatOption(r, c.instant)?.texte ?? "",
      ...(r.client_id ? c.vip[r.client_id] ?? [] : []).map((e) => e.nom),
      ...(r.etiquettes ?? []),
      r.etiquettes_masquees ? "Autres informations : voir un manager" : "",
    ].filter(Boolean)),
  });
  const { reservations, couverts } = totalService(duService, c.service);
  return {
    reservations, couverts,
    lignes: duService.filter((r) => compte(r) && r.statut !== "en_attente").map(ligne),
    demandes: duService.filter((r) => r.statut === "en_attente").map(ligne),
    listeAttente: duService.filter((r) => r.statut === "liste_attente").map(ligne),
  };
}

const pluriel = (n: number, mot: string) => `${n} ${mot}${n > 1 ? "s" : ""}`;
/** « 12 réservations, 34 couverts (dont 2 demandes en attente, 5 couverts) » */
export function totalFeuille(f: Feuille): string {
  const total = `${pluriel(f.reservations, "réservation")}, ${pluriel(f.couverts, "couvert")}`, n = f.demandes.length;
  return n === 0 ? total : `${total} (dont ${n} demande${n > 1 ? "s" : ""} en attente, ${pluriel(f.demandes.reduce((s, l) => s + l.couverts, 0), "couvert")})`;
}

/** « jeudi 24 décembre 2026 » */
export const dateFeuille = (jour: string): string => new Date(`${jour}T12:00:00Z`).toLocaleDateString("fr-FR", { timeZone: "UTC", weekday: "long", day: "numeric", month: "long", year: "numeric" });

/** L'heure d'édition, et celle de la dernière lecture du cahier : sans réseau, le papier peut être en retard sur la base */
export function editionFeuille(edite: Instant, lu: Instant | null): string {
  const quand = (i: Instant) => `le ${i.jour.split("-").reverse().join("/")} à ${i.heure}`;
  return `Édité ${quand(edite)}${lu ? `, cahier lu ${lu.jour === edite.jour ? `à ${lu.heure}` : quand(lu)}` : ""}`;
}
