"use client";

import { RequireRole } from "@/components/RequireRole";
import { ConfigPlanning } from "@/components/planning/ConfigPlanning";

export default function ConfigPlanningPage() {
  return (
    <RequireRole allowedRoles={["group_admin", "manager"]}>
      <ConfigPlanning />
    </RequireRole>
  );
}
