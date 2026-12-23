"use client";

import { useState } from "react";
import { useSearchParams } from "next/navigation";

/**
 * Paramètres (23/12/2026) : la page « Paramètres » mène droit à un réglage rangé dans son module, par une adresse
 * du type `/reservations/reglages?reglage=horaires`. Ce crochet dit, une seule fois par arrivée, si le réglage `cle` est demandé :
 * la page ouvre alors son volet, sa fenêtre ou son onglet, et l'utilisateur peut le refermer sans qu'il se rouvre.
 *
 *   const demande = useReglageDemande("reglages");
 *   const [ouvert, setOuvert] = useState(false);
 *   if (demande.aOuvrir) { demande.vu(); setOuvert(true); }
 *
 * La page doit se trouver sous une limite Suspense : AppShell en pose une autour de toutes les pages.
 */
export function useReglageDemande(cle: string): { aOuvrir: boolean; vu: () => void } {
  const demande = useSearchParams().get("reglage");
  const [traite, setTraite] = useState<string | null>(null);
  return { aOuvrir: demande === cle && traite !== cle, vu: () => setTraite(cle) };
}

/** La valeur brute de `?reglage=`, pour une page qui choisit un onglet d'après elle */
export function useReglageNomme(): string | null {
  return useSearchParams().get("reglage");
}

/** L'adresse qui ouvre un réglage dans sa page */
export const lienReglage = (page: string, cle: string) => `${page}${page.includes("?") ? "&" : "?"}reglage=${cle}`;

/**
 * Une page à sous-menus (réglages du cahier) : le sous-menu choisi est écrit dans l'adresse, sans recharger la page ni
 * perdre ce qui y est en cours de saisie. Le bouton Précédent revient au sous-menu d'avant, un rechargement ou un lien
 * copié rouvre le même ; `useReglageNomme` suit le changement.
 */
export function choisirReglage(cle: string): void {
  const adresse = new URL(window.location.href);
  if (adresse.searchParams.get("reglage") === cle) return;
  adresse.searchParams.set("reglage", cle);
  window.history.pushState(null, "", adresse);
}
