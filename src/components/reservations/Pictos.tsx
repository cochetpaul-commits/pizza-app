import { ArrowLeftRight, CalendarCheck, CalendarClock, CalendarDays, CalendarOff, CalendarX2, CircleCheckBig, ClipboardList, Clock, Copy, DoorOpen, History, Hourglass, Mail, Pencil, Phone, ReceiptText, UserX, Utensils, type LucideIcon } from "lucide-react";
import type { Onglet } from "@/lib/reservationsCahier";
import type { StatutResa } from "@/lib/reservations";

/** Les pictos du cahier (24/12/2026, demande de Paul) : un par état, par action et par compteur, les mêmes partout */
export const PICTO_STATUT: Record<StatutResa, LucideIcon> = {
  en_attente: Hourglass, confirmee: CalendarCheck, a_reconfirmer: Hourglass, reconfirmee: CalendarCheck, arrivee: DoorOpen, assise: Utensils,
  addition: ReceiptText, terminee: CircleCheckBig, annulee: CalendarX2, no_show: UserX, liste_attente: Hourglass,
};
export const PICTO_ACTION = {
  option: CalendarCheck, modifier: Pencil, table: ArrowLeftRight, dupliquer: Copy, message: Mail, horaire: CalendarClock, retirerHoraire: CalendarOff, client: ClipboardList, appeler: Phone, historique: History,
} satisfies Record<string, LucideIcon>;
export const PICTO_ONGLET: Record<Onglet, LucideIcon> = { total: CalendarDays, aVenir: Clock, enSalle: Utensils, enAttente: Hourglass, terminees: CircleCheckBig };
