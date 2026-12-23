import type { ServiceResa } from "@/lib/reservations";

/**
 * Le verrou de la réservation en ligne (24/12/2026) : deux demandes arrivées au même instant sur la dernière table
 * passent l'une après l'autre. Un bail court en base (table reservation_verrous) par établissement, jour et service ;
 * celle qui l'obtient relit le cahier, décide, vérifie qu'elle tient encore le bail, écrit, puis le rend.
 * La route ne prend qu'un bail par journée (BAIL_JOURNEE) : les tables se comptent sur tout le jour, pas par service.
 */
export type MagasinVerrou = {
  /** Vrai si le bail est obtenu pour ce jeton */
  prendre: (etabId: string, jour: string, service: ServiceResa, jeton: string, secondes: number) => Promise<boolean>;
  rendre: (etabId: string, jour: string, service: ServiceResa, jeton: string) => Promise<void>;
  /** Attente entre deux essais, en millisecondes (remplacée dans les tests) */
  attendre?: (ms: number) => Promise<void>;
  jeton?: () => string;
};

export class VerrouOccupe extends Error {
  constructor() { super("Beaucoup de demandes arrivent en même temps. Réessayez dans un instant."); this.name = "VerrouOccupe"; }
}

/**
 * Le bail dure autant que la requête peut vivre (maxDuration de la route, 30 s) : une demande ralentie par la base
 * ne peut plus écrire après que son bail a été repris par une autre.
 */
export const DUREE_BAIL_SECONDES = 30;
/** La valeur de service sous laquelle la route prend le bail de toute la journée (la table n'admet que midi ou soir) */
export const BAIL_JOURNEE: ServiceResa = "soir";
export const ESSAIS = 8;
const pause = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms));

/** Le bail en base, par les deux fonctions SQL réservées au serveur. Chargé à la demande : les tests ne touchent pas à la base. */
const magasinBase: MagasinVerrou = {
  async prendre(etabId, jour, service, jeton, secondes) {
    const { supabaseAdmin } = await import("@/lib/supabaseAdmin");
    const { data, error } = await supabaseAdmin.rpc("prendre_verrou_reservation", { p_etab: etabId, p_jour: jour, p_service: service, p_jeton: jeton, p_secondes: secondes });
    if (error) throw new Error(error.message);
    return data === true;
  },
  async rendre(etabId, jour, service, jeton) {
    const { supabaseAdmin } = await import("@/lib/supabaseAdmin");
    const { error } = await supabaseAdmin.rpc("rendre_verrou_reservation", { p_etab: etabId, p_jour: jour, p_service: service, p_jeton: jeton });
    if (error) throw new Error(error.message);
  },
};

/**
 * Exécute `fn` seule sur ce service : prend le bail (huit essais, avec une attente qui s'allonge), exécute, rend le bail
 * quoi qu'il arrive. Bail jamais obtenu : VerrouOccupe, dont le message se montre tel quel.
 * `fn` reçoit `bailTenu`, à appeler juste avant d'écrire : il redemande le bail avec le même jeton (ce qui le prolonge
 * s'il est libre) et rend faux si une autre demande l'a pris entre-temps ; il ne faut alors plus écrire.
 */
export async function avecVerrou<T>(etabId: string, jour: string, service: ServiceResa, fn: (bailTenu: () => Promise<boolean>) => Promise<T>, magasin: MagasinVerrou = magasinBase): Promise<T> {
  const jeton = (magasin.jeton ?? (() => crypto.randomUUID()))();
  const attendre = magasin.attendre ?? pause;
  let pris = false;
  for (let essai = 0; essai < ESSAIS && !pris; essai++) {
    if (essai > 0) await attendre(120 * essai);
    pris = await magasin.prendre(etabId, jour, service, jeton, DUREE_BAIL_SECONDES);
  }
  if (!pris) throw new VerrouOccupe();
  try {
    return await fn(() => magasin.prendre(etabId, jour, service, jeton, DUREE_BAIL_SECONDES));
  } finally {
    // Un bail qu'on n'arrive pas à rendre expire seul au bout de trente secondes
    await magasin.rendre(etabId, jour, service, jeton).catch((e) => console.error("[reservation en ligne] bail non rendu :", e));
  }
}
