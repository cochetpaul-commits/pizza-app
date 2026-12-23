"use client";

import { RequireRole } from "@/components/RequireRole";
import { JournalActivite } from "@/components/planning/JournalActivite";

export default function PageJournal() {
  return (
    <RequireRole allowedRoles={["group_admin", "manager"]}>
      <JournalActivite />
    </RequireRole>
  );
}
