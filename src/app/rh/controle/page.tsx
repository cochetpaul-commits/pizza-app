"use client";

import { RequireRole } from "@/components/RequireRole";
import { ControleJour } from "@/components/planning/ControleJour";

export default function PageControle() {
  return (
    <RequireRole allowedRoles={["group_admin", "manager"]}>
      <ControleJour />
    </RequireRole>
  );
}
