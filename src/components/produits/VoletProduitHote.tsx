"use client";

import dynamic from "next/dynamic";
import { Suspense, useEffect, useMemo, useState } from "react";
import { declarerHoteVoletProduit, signalerProduitEnregistre } from "@/lib/voletProduit";

const charger = () => import("./PageProduits").then((m) => m.PageProduits);
const PageProduits = dynamic(charger, { ssr: false });

/** À monter une fois dans une page : la fiche produit s'y ouvre en volet (voir src/lib/voletProduit.ts) */
export function VoletProduitHote() {
  const [id, setId] = useState<string | null>(null);
  useEffect(() => {
    void charger(); // le code de la fiche produit est prêt avant le premier clic
    return declarerHoteVoletProduit(setId);
  }, []);
  const volet = useMemo(() => (id ? { id, onFermer: () => setId(null), onEnregistre: (p: string) => { setId(null); signalerProduitEnregistre(p); } } : null), [id]);
  if (!volet) return null;
  return <Suspense fallback={null}><PageProduits key={volet.id} volet={volet} /></Suspense>;
}
