"use client";

import { RequireRole } from "@/components/RequireRole";
import { Charges } from "@/components/analyse/Charges";

export default function Page() {
  return (
    <RequireRole permission="performances.pilotage">
      <Charges />
    </RequireRole>
  );
}
