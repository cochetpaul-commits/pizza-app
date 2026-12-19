"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { fetchApi } from "@/lib/fetchApi";
import { useRouter } from "next/navigation";
import { useProfile } from "@/lib/ProfileContext";
import { useEtablissement } from "@/lib/EtablissementContext";
import { etatTablette, useTablette } from "@/lib/tablette/store";
import { useBureau } from "@/hooks/useBureau";
import { navEtablissement, navTablette, NAV_EQUIPIER, type NavEntry, type NavItemV2 } from "@/components/layout/SidebarNav";
import { AccueilTabletteVue, type MeteoTablette, type PointageTablette } from "@/components/tablette/AccueilTablette";
import type { Role } from "@/lib/rbac";

/**
 * Accueil de la tablette (05/11/2026, logique de Paul) : la tablette est un poste de service partagé. Après son code,
 * chacun arrive ici, sur les seules sections Service, Cuisine et Achats et stock, en grosses touches.
 * Pas de chiffres personnels : chacun les retrouve avec son propre compte, sur son téléphone ou son ordinateur.
 */

const jourIso = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris" }).format(new Date());

export default function AccueilTablette() {
  const router = useRouter();
  const bureau = useBureau();
  const tablette = useTablette();
  const { role, can } = useProfile();
  const { current } = useEtablissement();
  const piccola = !!current?.slug?.includes("piccola");
  // Lu directement dans le stockage : au premier rendu, le store n'est pas encore hydraté (il renvoyait « inactif »)
  useEffect(() => { if (!etatTablette().actif) router.replace("/"); }, [router]);
  // Météo du jour, midi et soir (05/11/2026)
  const [meteo, setMeteo] = useState<MeteoTablette[]>([]);
  useEffect(() => {
    const j = jourIso();
    fetchApi(`/api/meteo?from=${j}&to=${j}`).then((r) => (r.ok ? r.json() : null)).then((d) => setMeteo(((d?.meteo ?? []) as MeteoTablette[]))).catch(() => undefined);
  }, []);

  // Badgeuse (18/12/2026) : le service du jour de la personne identifiée par son code
  type EtatApi = { disponible?: boolean; action?: "arrivee" | "depart" | null; message?: string; shift?: PointageTablette["shift"]; error?: string; pointe?: string; heure?: string; commentaireRequis?: boolean };
  const [etat, setEtat] = useState<EtatApi | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [erreur, setErreur] = useState<string | null>(null);
  const [confirmation, setConfirmation] = useState<string | null>(null);
  const employeId = tablette.employe?.id ?? null;
  const chargerPointage = useCallback(async () => {
    if (!employeId) { setEtat(null); return; }
    const d = await fetchApi("/api/pointage").then((r) => (r.ok ? r.json() : null)).catch(() => null);
    setEtat(d as EtatApi | null);
  }, [employeId]);
  useEffect(() => { (async () => { await chargerPointage(); })(); }, [chargerPointage]);
  const pointer = useCallback(async (commentaire?: string) => {
    if (!etat?.action) return;
    setOccupe(true); setErreur(null); setConfirmation(null);
    try {
      const r = await fetchApi("/api/pointage", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: etat.action, commentaire }) });
      const d = (await r.json().catch(() => ({}))) as EtatApi;
      if (!r.ok) setErreur(d.error ?? "Le pointage n'a pas été enregistré. Réessaie.");
      else setConfirmation(d.pointe === "depart" ? `Départ enregistré à ${d.heure}. Bonne fin de journée.` : `Arrivée enregistrée à ${d.heure}. Bon service.`);
      if (d.disponible != null) setEtat(d); else await chargerPointage();
    } catch { setErreur("Pas de connexion : le pointage n'a pas été enregistré."); }
    setOccupe(false);
  }, [etat, chargerPointage]);
  const pointage: PointageTablette | null = etat?.disponible
    ? { action: etat.action ?? null, message: etat.message ?? "", shift: etat.shift ?? null, occupe, erreur, confirmation, onPointer: pointer, commentaireRequis: etat.commentaireRequis }
    : null;

  const sections = useMemo(() => {
    const manager = role === "group_admin" || role === "manager";
    const base = navTablette(manager ? navEtablissement(piccola ? "/piccola-mia" : "/bello-mio", piccola) : NAV_EQUIPIER);
    const visible = (i: { roles?: Role[]; permission?: string }) => (!i.roles || (role != null && i.roles.includes(role))) && (!i.permission || can(i.permission));
    const out: { titre: string; pages: NavItemV2[] }[] = [];
    for (const e of base as NavEntry[]) {
      if (e.kind === "divider") out.push({ titre: e.label ?? "", pages: [] });
      else if (out.length && e.kind === "page" && e.href !== "/tablette" && visible(e)) out[out.length - 1].pages.push(e);
      else if (out.length && e.kind === "group" && visible(e)) out[out.length - 1].pages.push(...e.items.filter(visible));
    }
    return out.filter((s) => s.pages.length);
  }, [role, can, piccola]);

  return <AccueilTabletteVue prenom={tablette.employe?.prenom ?? ""} etabNom={current?.nom ?? ""} meteo={meteo} sections={sections} bureau={bureau} pointage={pointage} />;
}
