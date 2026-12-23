"use client";

import { Suspense } from "react";
import { SuiviReservation } from "@/components/reservations/SuiviReservation";

/** Page publique de suivi, sans menu ni connexion (voir EXCLUDED_PATHS dans AppShell) : /reserver/suivi?r=<jeton> */
export default function Page() {
  return <Suspense fallback={null}><SuiviReservation /></Suspense>;
}
