"use client";

import { use, useEffect } from "react";
import { useRouter } from "next/navigation";

/** Ancien écran fermé (24/12/2026) : la fiche s'ouvre dans le formulaire unique. */
export default function Redirection({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const router = useRouter();
  useEffect(() => { router.replace(`/fiche/${id}`); }, [router, id]);
  return null;
}
