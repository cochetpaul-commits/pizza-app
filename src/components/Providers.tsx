"use client";

import React, { useEffect } from "react";
import { ProfileProvider } from "@/lib/ProfileContext";
import { EtablissementProvider } from "@/lib/EtablissementContext";
import { TopBarProvider } from "@/components/layout/TopBarContext";
import { AppShell } from "@/components/layout/AppShell";
import { ThemeProvider } from "@/lib/ThemeContext";
import { clearAppBadge, entretenirAbonnement } from "@/lib/pushSubscription";
import { useProfile } from "@/lib/ProfileContext";
import { fetchApi } from "@/lib/fetchApi";

/** Une fois par ouverture de l'appli, pour un compte connecté : remet d'aplomb l'abonnement aux notifications de cet appareil */
function EntretienNotifications() {
  const { role } = useProfile();
  useEffect(() => {
    if (!role) return;
    try { if (sessionStorage.getItem("push-entretien") === "1") return; sessionStorage.setItem("push-entretien", "1"); } catch { /* stockage indisponible : on entretient quand même */ }
    void entretenirAbonnement(fetchApi);
  }, [role]);
  return null;
}

export function Providers({ children }: { children: React.ReactNode }) {
  // Clear app badge when user opens/returns to the app
  useEffect(() => {
    clearAppBadge();
    const onFocus = () => clearAppBadge();
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") clearAppBadge();
    });
    return () => window.removeEventListener("focus", onFocus);
  }, []);

  return (
    <ThemeProvider>
      <ProfileProvider>
        <EtablissementProvider>
          <EntretienNotifications />
          <TopBarProvider>
            <AppShell>
              {children}
            </AppShell>
          </TopBarProvider>
        </EtablissementProvider>
      </ProfileProvider>
    </ThemeProvider>
  );
}
