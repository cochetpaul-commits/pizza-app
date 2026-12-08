"use client";

import { RequireRole } from "@/components/RequireRole";
import { VueEnsemble } from "@/components/pilotage/VueEnsemble";

export default function Page() {
  return (
    <RequireRole permission="performances.pilotage">
      <VueEnsemble />
    </RequireRole>
  );
}
