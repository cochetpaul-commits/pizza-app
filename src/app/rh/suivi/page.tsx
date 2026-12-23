"use client";

import { RequireRole } from "@/components/RequireRole";
import { SuiviSemaine } from "@/components/planning/SuiviSemaine";

export default function PageSuivi() {
  return (
    <RequireRole allowedRoles={["group_admin", "manager"]}>
      <SuiviSemaine />
    </RequireRole>
  );
}
