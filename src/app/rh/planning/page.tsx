"use client";

import { RequireRole } from "@/components/RequireRole";
import { Planning } from "@/components/planning/Planning";

export default function PlanningPage() {
  return (
    <RequireRole allowedRoles={["group_admin", "manager"]}>
      <Planning />
    </RequireRole>
  );
}
