"use client";

import { RequireRole } from "@/components/RequireRole";
import { FichierClients } from "@/components/reservations/FichierClients";

/**
 * Fichier clients du cahier : managers et direction qui ont le cahier (les deux routes serveur le contrôlent elles aussi).
 * Un équipier ne voit pas la page ; il garde la fiche d'un client ouverte depuis une réservation.
 */
export default function Page() {
  return (
    <RequireRole permission="salle.reservations">
      <RequireRole allowedRoles={["group_admin", "manager"]}>
        <FichierClients />
      </RequireRole>
    </RequireRole>
  );
}
