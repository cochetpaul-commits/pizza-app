"use client";

import { ReserverEnLigne } from "@/components/reservations/ReserverEnLigne";

/** Page publique de réservation, sans menu ni connexion (voir EXCLUDED_PATHS dans AppShell) : /reserver?etab=bello_mio */
export default function Page() {
  return <ReserverEnLigne />;
}
