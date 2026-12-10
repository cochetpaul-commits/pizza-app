"use client";

import { Suspense } from "react";
import { PageProduits } from "@/components/produits/PageProduits";

export default function IngredientsPage() {
  return (
    <Suspense fallback={<div style={{ padding: 40, textAlign: "center", color: "#999" }}>Chargement…</div>}>
      <PageProduits />
    </Suspense>
  );
}
