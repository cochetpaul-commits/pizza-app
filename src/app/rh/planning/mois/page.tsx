"use client";

import { RequireRole } from "@/components/RequireRole";
import { PlanningMois } from "@/components/planning/PlanningMois";

export default function PlanningMoisPage() {
  return (
    <RequireRole allowedRoles={["group_admin", "manager"]}>
      <PlanningMois />
    </RequireRole>
  );
}
