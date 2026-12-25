"use client";

import { RequireRole } from "@/components/RequireRole";
import { ListeAppels } from "@/components/reservations/ListeAppels";

/** Les appels du restaurant : toute l'équipe qui a le cahier (la route serveur le contrôle elle aussi). */
export default function Page() {
  return <RequireRole permission="salle.reservations"><ListeAppels /></RequireRole>;
}
