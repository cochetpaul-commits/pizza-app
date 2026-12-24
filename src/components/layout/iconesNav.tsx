import React from "react";
import { Carrot, CircleQuestionMark, CircleUserRound, HandCoins, ListChecks, NotebookPen, Percent, Receipt, Thermometer, UserRoundCheck, Wine } from "lucide-react";
import {
  IconDashboard, IconUsers, IconCalendar, IconClock, IconBeach, IconClipboard, IconCalculator, IconSettings, IconWallet,
  IconShoppingBag, IconTruck, IconFileText, IconPackage, IconBarChart, IconTrendingUp, IconBook, IconTag,
  IconCalendarEvent, IconBox, IconChefHat, IconBuilding, IconStore,
} from "./Icons";

/**
 * Les icônes du menu, par leur nom dans SidebarNav (menu de gauche et accueil de la tablette). Menu rétracté, on ne voit
 * qu'elles : deux entrées voisines n'ont pas la même (24/12/2026).
 */
export type IconeNav = React.FC<{ size?: number; color?: string }>;
const trait = (I: React.ComponentType<{ size?: number; color?: string; strokeWidth?: number; "aria-hidden"?: boolean }>): IconeNav =>
  function Icone({ size = 20, color = "currentColor" }) { return <I size={size} color={color} strokeWidth={1.6} aria-hidden />; };

export const ICONES_NAV: Record<string, IconeNav> = {
  dashboard: IconDashboard, users: IconUsers, calendar: IconCalendar,
  clock: IconClock, beach: IconBeach, clipboard: IconClipboard,
  calculator: IconCalculator, settings: IconSettings, wallet: IconWallet,
  shoppingBag: IconShoppingBag, truck: IconTruck, fileText: IconFileText,
  package: IconPackage, barChart: IconBarChart, trendingUp: IconTrendingUp,
  book: IconBook, tag: IconTag, calendarEvent: IconCalendarEvent,
  box: IconBox, chefHat: IconChefHat, building: IconBuilding, store: IconStore,
  verre: trait(Wine), question: trait(CircleQuestionMark), thermometre: trait(Thermometer), carotte: trait(Carrot),
  liste: trait(ListChecks), carnet: trait(NotebookPen), pourboire: trait(HandCoins), ticket: trait(Receipt),
  pourcent: trait(Percent), personne: trait(UserRoundCheck), compte: trait(CircleUserRound),
};
