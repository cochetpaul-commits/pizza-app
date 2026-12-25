"use client";

import React, { Suspense, useEffect, useLayoutEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useProfile } from "@/lib/ProfileContext";
import { canAccess } from "@/lib/rbac";
import { Sidebar } from "./Sidebar";
import { OngletsPilotage } from "./OngletsPilotage";
import { MobileHeader } from "./MobileHeader";
import { TopBarDesktop } from "./TopBarDesktop";
import { useTablette } from "@/lib/tablette/store";
import { useMenuReplie } from "@/lib/menuReplie";
import { BandeauAppel } from "@/components/reservations/BandeauAppel";
import { TabletteVerrou } from "@/components/tablette/TabletteVerrou";

// /reserver : la page publique de réservation du site, sans menu ni connexion
const EXCLUDED_PATHS = ["/login", "/auth", "/installer", "/reserver"];

function isExcluded(pathname: string): boolean {
  return EXCLUDED_PATHS.some(p => pathname === p || pathname.startsWith(p + "/"));
}

function AccessDenied() {
  const router = useRouter();
  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", minHeight: "50vh", gap: 16 }}>
      <div style={{ fontSize: 40 }}>&#128274;</div>
      <p style={{ fontSize: 15, fontWeight: 600, color: "#1a1a1a" }}>Acces non autorise</p>
      <p style={{ fontSize: 13, color: "#999" }}>Vous n&apos;avez pas les droits pour acceder a cette page.</p>
      <button
        type="button"
        onClick={() => router.push("/dashboard")}
        style={{
          padding: "10px 24px", borderRadius: 20, border: "none",
          background: "#D4775A", color: "#fff", fontSize: 13,
          fontWeight: 600, cursor: "pointer", fontFamily: "inherit",
        }}>
        Retour a l&apos;accueil
      </button>
    </div>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { role, loading, can } = useProfile();
  const excluded = isExcluded(pathname);
  const tablette = useTablette();
  const menuReplie = useMenuReplie();

  // Sur <html> : les barres fixes et les écrans portés dans <body> suivent la même largeur (globals.css). Avant l'affichage, pour ne pas voir le menu clignoter.
  useLayoutEffect(() => {
    document.documentElement.toggleAttribute("data-menu-replie", menuReplie);
  }, [menuReplie]);

  // Pas de session (jeton expiré, déconnexion) sur une page de l'app :
  // renvoyer vers la connexion au lieu de laisser une page blanche.
  useEffect(() => {
    if (!loading && !role && !excluded && pathname !== "/") router.replace("/login");
  }, [loading, role, excluded, pathname, router]);

  // iPad et iPhone, application posée sur l'écran d'accueil : le système floute le haut de l'écran (voir globals.css, .ios-installe)
  useEffect(() => {
    if ((navigator as Navigator & { standalone?: boolean }).standalone === true) document.documentElement.classList.add("ios-installe");
  }, []);

  if (excluded || loading || !role) {
    // La même limite que plus bas : une page qui lit l'adresse (useSearchParams) en a besoin dès le rendu statique
    return <Suspense fallback={null}>{children}</Suspense>;
  }

  // Global route guard — enforce RBAC on every page
  const allowed = canAccess(role, pathname, can);
  // Mode tablette : personne d'identifié → pavé à code, rien d'autre à l'écran
  if (tablette.actif && !tablette.employe) return <TabletteVerrou />;

  return (
    <>
      <Sidebar />
      <BandeauAppel />

      <div className="app-main">
        <TopBarDesktop />
        <MobileHeader />
        <main>{allowed ? <><OngletsPilotage /><Suspense fallback={null}>{children}</Suspense></> : <AccessDenied />}</main>
      </div>
    </>
  );
}
