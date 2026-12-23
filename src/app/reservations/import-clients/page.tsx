"use client";

import { RequireRole } from "@/components/RequireRole";
import { ImportClients } from "@/components/reservations/ImportClients";

/** Import du fichier clients de Zenchef : réservé à la direction (la route serveur le contrôle elle aussi) */
export default function Page() {
  return (
    <RequireRole allowedRoles={["group_admin"]}>
      <ImportClients />
    </RequireRole>
  );
}
