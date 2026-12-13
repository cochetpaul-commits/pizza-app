"use client";

import { Suspense } from "react";
import { useSearchParams } from "next/navigation";
import { RequireRole } from "@/components/RequireRole";
import { Carte } from "@/components/carte/Carte";

/**
 * Cuisine › Fiches techniques (13/12/2026, demande de Paul) : l'atelier de la cuisine. Toutes les fiches,
 * préparations et brouillons compris, avec la création. La Carte (Service) ne montre plus que les plats publiés.
 */
function Inner() {
  const sp = useSearchParams();
  return <Carte mode="atelier" ficheInitiale={sp.get("fiche")} vueInitiale="fiches" />;
}

export default function FichesTechniquesPage() {
  return (
    <RequireRole permission="operations.recettes">
      <Suspense fallback={<div style={{ textAlign: "center", padding: 60, color: "#999" }}>Chargement…</div>}>
        <Inner />
      </Suspense>
    </RequireRole>
  );
}
