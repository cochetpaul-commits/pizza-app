"use client";

import { RequireRole } from "@/components/RequireRole";
import { ReglagesCahier } from "@/components/reservations/Reglages";

/**
 * Réglages du cahier de réservations : managers et direction qui ont le cahier (la route serveur contrôle les deux elle aussi).
 * Les autres ne voient pas la page.
 */
export default function Page() {
  return (
    <RequireRole permission="salle.reservations">
      <RequireRole allowedRoles={["group_admin", "manager"]}>
        <ReglagesCahier />
      </RequireRole>
    </RequireRole>
  );
}
