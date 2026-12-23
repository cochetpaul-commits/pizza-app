import type { Metadata } from "next";
import type { ReactNode } from "react";

/**
 * Page de suivi d'une réservation : même habillage que /reserver, dont elle hérite le reste (pas d'indexation, pas
 * d'installation). L'adresse porte le jeton secret du client : elle n'est jamais transmise à un autre site.
 */
export const metadata: Metadata = {
  title: "Votre réservation",
  description: "Suivi de votre réservation",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
