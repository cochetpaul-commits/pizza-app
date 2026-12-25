"use client";

import { RequireRole } from "@/components/RequireRole";
import { StatistiquesCahier } from "@/components/reservations/StatistiquesCahier";

/** Statistiques du cahier : managers et direction qui ont le cahier (la route serveur le contrôle elle aussi). */
export default function Page() {
  return (
    <RequireRole permission="salle.reservations">
      <RequireRole allowedRoles={["group_admin", "manager"]}>
        <StatistiquesCahier />
      </RequireRole>
    </RequireRole>
  );
}
