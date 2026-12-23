import type { Metadata } from "next";
import type { ReactNode } from "react";

/**
 * La page publique de réservation ne reprend ni le nom ni la description de l'application interne, ne s'installe pas
 * comme elle, et ne doit pas sortir dans les moteurs de recherche : on y arrive par le site du restaurant.
 */
export const metadata: Metadata = {
  title: "Réserver une table",
  description: "Réservation en ligne",
  robots: { index: false, follow: false },
  manifest: null,
  applicationName: null,
  appleWebApp: null,
};

export default function Layout({ children }: { children: ReactNode }) {
  return children;
}
