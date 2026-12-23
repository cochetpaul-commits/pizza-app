"use client";

import { use } from "react";
import { SectionParametresPage } from "@/components/parametres/Parametres";

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <SectionParametresPage cle={id} />;
}
