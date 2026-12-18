"use client";

import { RequireRole } from "@/components/RequireRole";
import { ExportPaie } from "@/components/planning/ExportPaie";

export default function PagePaie() {
  return (
    <RequireRole allowedRoles={["group_admin", "manager"]}>
      <ExportPaie />
    </RequireRole>
  );
}
