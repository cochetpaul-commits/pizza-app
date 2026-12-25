import { redirect } from "next/navigation";

/** La vue Mois est une des quatre vues du planning depuis le 25/12/2026 (bouton Jour, Semaine, Mois, Étiquettes). */
export default function Page() {
  redirect("/rh/planning?vue=mois");
}
