"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { RequireRole } from "@/components/RequireRole";
import { Carte, type VueCarte } from "@/components/carte/Carte";

const VUES: VueCarte[] = ["articles", "fiches"];

function Inner() {
  const sp = useSearchParams();
  const vue = sp.get("vue");
  // L'ancien onglet Préparations est devenu une barre de la vue Fiches techniques (09/12/2026)
  return <Carte ficheInitiale={sp.get("fiche")} vueInitiale={vue === "preparations" ? "fiches" : VUES.includes(vue as VueCarte) ? (vue as VueCarte) : null} />;
}

export default function CartePage() {
  return (
    <RequireRole permission="operations.recettes">
      <Suspense fallback={<div style={{ textAlign: "center", padding: 60, color: "#999" }}>Chargement…</div>}>
        <Inner />
      </Suspense>
    </RequireRole>
  );
}
