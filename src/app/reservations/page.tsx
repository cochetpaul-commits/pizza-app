"use client";

import { RequireRole } from "@/components/RequireRole";
import { Cahier } from "@/components/reservations/Cahier";

export default function Page() {
  return (
    <RequireRole permission="salle.reservations">
      <Cahier />
    </RequireRole>
  );
}
