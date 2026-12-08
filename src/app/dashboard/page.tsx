"use client";

import { RequireRole } from "@/components/RequireRole";
import { VueEnsemble } from "@/components/pilotage/VueEnsemble";

/**
 * Accueil des administrateurs (08/12/2026) : la vue d'ensemble remplace l'ancien tableau du groupe, qui ne servait pas.
 * Les deux restaurants additionnés par défaut, chacun accessible d'un clic.
 */
export default function Accueil() {
  return (
    <RequireRole allowedRoles={["group_admin"]}>
      <VueEnsemble />
    </RequireRole>
  );
}
