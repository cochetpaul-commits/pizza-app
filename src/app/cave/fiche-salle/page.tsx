"use client";

import { RequireRole } from "@/components/RequireRole";
import { FicheSalle } from "@/components/cave/FicheSalle";

export default function Page() {
  return <RequireRole permission="operations.recettes"><FicheSalle /></RequireRole>;
}
