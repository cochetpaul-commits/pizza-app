"use client";

import React, { useCallback, useState, useMemo, useSyncExternalStore, type CSSProperties, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";
import { useProfile } from "@/lib/ProfileContext";
import { useEtablissement } from "@/lib/EtablissementContext";
import { navEtablissement, navTablette, NAV_EQUIPIER, NAV_GROUPE, type NavEntry, type NavItemV2 } from "./SidebarNav";
import { useTablette } from "@/lib/tablette/store";
import { IconSwitch, IconStore } from "./Icons";
import { ICONES_NAV as ICON_MAP } from "./iconesNav";
import type { Role } from "@/lib/rbac";
import { peutSortir } from "@/lib/sortieGardee";
import { useMenuReplie } from "@/lib/menuReplie";
import { MenuFlottant } from "@/components/ui/MenuFlottant";
import type { AncreMenu } from "@/lib/menuFlottant";

/**
 * Barre latérale bureau, calquée sur ComandR (08/10/2026) : logo, un bouton
 * d'établissement avec chevron, puis une liste à plat avec une icône par
 * entrée ; seules Analyse, HACCP, Événementiel et Paramètres se déploient.
 * Changer d'établissement garde la page ouverte. Depuis le 10/10/2026 le même
 * contenu sert au téléphone, dans un tiroir latéral ouvert par le burger de
 * la barre du haut (MenuLateral) : plus de barre d'onglets ni de bouton flottant.
 */

const ROLE_LABELS: Record<string, string> = {
  group_admin: "DIRECTION", admin: "ADMIN", manager: "MANAGER",
  cuisine: "CUISINE", salle: "SALLE", plonge: "PLONGE",
};

const abonnerHash = (rappel: () => void) => {
  window.addEventListener("hashchange", rappel);
  window.addEventListener("popstate", rappel);
  return () => { window.removeEventListener("hashchange", rappel); window.removeEventListener("popstate", rappel); };
};
const lireHash = () => window.location.hash;

const C = {
  bgItem: "rgba(0,0,0,0.035)",
  bgItemActive: "rgba(0,0,0,0.06)",
  textMuted: "rgba(0,0,0,0.48)",
  textNormal: "rgba(0,0,0,0.72)",
  textActive: "#1a1a1a",
  divider: "rgba(0,0,0,0.06)",
  border: "rgba(0,0,0,0.10)",
  ifratelli: "#b45f57",
  piccolaMia: "#e6c428",
};

function isRoleAllowed(roles: Role[] | undefined, role: Role | null): boolean {
  if (!roles) return true;
  if (!role) return false;
  return roles.includes(role);
}

/* ═══════════════════════════════════════════════════════
   CONTENU
   ═══════════════════════════════════════════════════════ */

/** `garderOuvert` (tiroir du téléphone, 03/11/2026) : changer d'établissement ne referme pas le menu, il montre tout de suite
 *  le menu de l'établissement choisi pour aller directement à la bonne page ; le tiroir suit la nouvelle page. */
export function SidebarContent({ onNaviguer, garderOuvert, etroit = false }: { onNaviguer?: () => void; garderOuvert?: (page: string) => void; /** Rétracté : une colonne d'icônes */ etroit?: boolean } = {}) {
  const pathname = usePathname();
  const router = useRouter();
  const { role, can } = useProfile();
  const { current, setCurrent, etablissements, isGroupView, setGroupView } = useEtablissement();

  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});
  const tablette = useTablette();
  const [hovered, setHovered] = useState<string | null>(null);
  /** Menu rétracté : le groupe dont les pages sont ouvertes à côté de son icône */
  const [groupeOuvert, setGroupeOuvert] = useState<{ label: string; ancre: AncreMenu; bouton: HTMLElement } | null>(null);
  const fermerGroupe = useCallback((rendreFocus: boolean) => setGroupeOuvert((g) => { if (rendreFocus) g?.bouton.focus({ preventScroll: true }); return null; }), []);

  const isManager = role === "group_admin" || role === "manager";
  const isPiccola = !!current?.slug?.includes("piccola");
  const accueil = isPiccola ? "/piccola-mia" : "/bello-mio";
  const etabColor = isGroupView ? C.ifratelli : (current?.couleur ?? C.ifratelli);

  // Visibilité d'une page : rôle, puis permission (rôle + exceptions de la fiche employé)
  const visible = (item: { roles?: Role[]; permission?: string }) =>
    isRoleAllowed(item.roles, role) && (!item.permission || can(item.permission));

  const entries: NavEntry[] = useMemo(() => {
    const base = !isManager ? NAV_EQUIPIER : isGroupView ? NAV_GROUPE : navEtablissement(accueil, isPiccola);
    const liste = tablette.actif ? navTablette(base) : base;
    return liste
      .map((e) => (e.kind === "group" ? { ...e, items: e.items.filter(visible) } : e))
      .filter((e) => (e.kind === "page" ? visible(e) : e.kind === "group" ? visible(e) && e.items.length > 0 : true));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isManager, isGroupView, accueil, isPiccola, role, can, tablette.actif]);

  const allHrefs = useMemo(
    () => entries.flatMap((e) => (e.kind === "page" ? [e.href] : e.kind === "group" ? e.items.map((i) => i.href) : [])),
    [entries],
  );

  // Ancre de l'URL (#couverts…) : les entrées « Chiffre d'affaires » et « Couverts » pointent la même page
  const hash = useSyncExternalStore(abonnerHash, lireHash, () => "");
  const isActive = (hrefComplet: string) => {
    const [href, ancre] = hrefComplet.split("#");
    if (ancre !== undefined) return pathname === href && hash === `#${ancre}`;
    if (pathname === href) return !allHrefs.some((h) => h.startsWith(href + "#") && hash === h.slice(href.length));
    if (!pathname.startsWith(href + "/")) return false;
    // /ventes ne doit pas s'allumer quand une page plus précise (/ventes/marges) est dans la liste
    return !allHrefs.some((h) => h !== href && h.startsWith(href + "/") && (pathname === h || pathname.startsWith(h + "/")));
  };

  /* ── Choix de l'établissement ── */
  const choisirEtab = (etab: (typeof etablissements)[number]) => {
    // Changer d'établissement vide la page ouverte : on demande d'abord s'il y reste des changements non enregistrés
    if (!peutSortir()) return;
    if (!garderOuvert) onNaviguer?.();
    const depuisGroupe = isGroupView || pathname === "/dashboard" || pathname === "/groupe";
    setGroupView(false);
    setCurrent(etab);
    // On garde la page ouverte ; depuis la vue groupe, on ouvre l'accueil de l'établissement
    if (depuisGroupe) {
      const page = etab.slug?.includes("piccola") ? "/piccola-mia" : "/bello-mio";
      garderOuvert?.(page);
      router.push(page);
    }
  };
  const choisirGroupe = () => {
    if (!peutSortir()) return;
    if (garderOuvert) garderOuvert("/dashboard"); else onNaviguer?.();
    setGroupView(true);
    router.push("/dashboard");
  };
  const etabChoixPossible = etablissements.length > 1 || role === "group_admin";

  /* ── Rendu d'une page ── */
  const renderPage = (item: NavItemV2, niveau: 0 | 1) => {
    const active = isActive(item.href);
    const hov = hovered === item.href;
    const IconComp = item.icon ? ICON_MAP[item.icon] : null;
    return (
      <Link
        key={item.href}
        href={item.href}
        onClick={onNaviguer}
        onMouseEnter={() => setHovered(item.href)}
        onMouseLeave={() => setHovered(null)}
        style={{
          display: "flex", alignItems: "center", gap: 10,
          padding: niveau === 0 ? "6px 12px" : "4px 12px 4px 38px",
          margin: "1px 10px", borderRadius: 9,
          textDecoration: "none",
          fontSize: niveau === 0 ? 13.5 : 12.5, fontWeight: active ? 700 : 500,
          color: active ? C.textActive : hov ? C.textNormal : niveau === 0 ? C.textNormal : C.textMuted,
          background: active ? C.bgItemActive : hov ? C.bgItem : "transparent",
          transition: "background 0.12s ease, color 0.12s ease",
          whiteSpace: "nowrap", overflow: "hidden",
        }}
      >
        {IconComp && <IconComp size={niveau === 0 ? 18 : 15} color={active ? etabColor : C.textMuted} />}
        <span style={{ overflow: "hidden", textOverflow: "ellipsis" }}>{item.label}</span>
      </Link>
    );
  };

  /* ── Rendu d'un groupe à chevron (Analyse, HACCP, Événementiel, Paramètres) ── */
  const renderGroup = (group: Extract<NavEntry, { kind: "group" }>) => {
    const hasActiveChild = group.items.some((it) => isActive(it.href));
    const open = openGroups[group.label] ?? hasActiveChild;
    const hov = hovered === `group:${group.label}`;
    const IconComp = group.icon ? ICON_MAP[group.icon] : null;
    const btn: CSSProperties = {
      display: "flex", alignItems: "center", gap: 10,
      width: "calc(100% - 20px)", padding: "6px 12px", margin: "1px 10px", borderRadius: 9,
      background: hov ? C.bgItem : "transparent",
      border: "none", cursor: "pointer", textAlign: "left",
      color: hasActiveChild ? C.textActive : hov ? C.textNormal : C.textNormal,
      fontSize: 13.5, fontWeight: hasActiveChild ? 700 : 500,
      fontFamily: "inherit",
      whiteSpace: "nowrap", overflow: "hidden",
      transition: "background 0.12s ease, color 0.12s ease",
    };
    return (
      <div key={`group:${group.label}`}>
        <button
          type="button"
          onClick={() => setOpenGroups(() => {
            // Un seul groupe déployé à la fois (30/10/2026) : ouvrir l'un referme les autres, la barre reste courte
            const suivant: Record<string, boolean> = {};
            for (const e of entries) if (e.kind === "group") suivant[e.label] = false;
            suivant[group.label] = !open;
            return suivant;
          })}
          onMouseEnter={() => setHovered(`group:${group.label}`)}
          onMouseLeave={() => setHovered(null)}
          aria-expanded={open}
          style={btn}
        >
          {IconComp && <IconComp size={18} color={hasActiveChild ? etabColor : C.textMuted} />}
          <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis" }}>{group.label}</span>
          <svg width={12} height={12} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"
            style={{ transform: open ? "rotate(90deg)" : "rotate(0)", transition: "transform 0.15s", opacity: 0.55, flexShrink: 0 }}>
            <polyline points="9 6 15 12 9 18" />
          </svg>
        </button>
        {open && <div style={{ marginBottom: 4 }}>{group.items.map((it) => renderPage(it, 1))}</div>}
      </div>
    );
  };

  // Menu rétracté : la page ouverte est ramenée à la vue quand la colonne est plus haute que l'écran
  const colonne = useRef<HTMLElement>(null), nbEntrees = entries.length;
  useEffect(() => { if (etroit) colonne.current?.querySelector('[aria-current="page"],[data-actif]')?.scrollIntoView({ block: "nearest" }); }, [etroit, pathname, nbEntrees]);

  /* ── Menu rétracté (24/12/2026, demande de Paul, comme sa caisse) : une colonne d'icônes, le nom au survol ── */
  if (etroit) {
    const CASE: CSSProperties = { display: "flex", alignItems: "center", justifyContent: "center", width: 44, height: 42, flex: "none", margin: "0 auto", padding: 0, boxSizing: "border-box", borderRadius: 10, border: "none", cursor: "pointer", fontFamily: "inherit", textDecoration: "none" };
    const survol = (cle: string) => ({ onMouseEnter: () => setHovered(cle), onMouseLeave: () => setHovered(null) });
    const fond = (cle: string, actif: boolean) => (actif ? C.bgItemActive : hovered === cle ? C.bgItem : "transparent");
    const groupe = groupeOuvert && entries.find((e): e is Extract<NavEntry, { kind: "group" }> => e.kind === "group" && e.label === groupeOuvert.label);
    const logo = <Image src="/logo-ifratelli.png" alt="" width={30} height={30} style={{ width: 30, height: 30, objectFit: "contain", borderRadius: 8 }} />;
    return (
      <div style={{ display: "flex", flexDirection: "column", height: "100%", width: "100%", padding: "8px 0", boxSizing: "border-box", fontFamily: "var(--font-dm-sans), 'DM Sans', sans-serif" }}>
        {role === "group_admin"
          ? <button type="button" onClick={choisirGroupe} title="Accueil iFratelli Group" aria-label="Accueil iFratelli Group" aria-current={isGroupView ? "page" : undefined} style={{ ...CASE, background: isGroupView ? C.bgItemActive : "transparent" }}>{logo}</button>
          : <div style={{ ...CASE, cursor: "default" }}>{logo}</div>}
        {etabChoixPossible && etablissements.length > 1 && (
          <div role="radiogroup" aria-label="Établissement" style={{ display: "grid", gap: 4, padding: "4px 0" }}>
            {etablissements.map((etab) => {
              const choisi = !isGroupView && current?.id === etab.id, couleur = etab.couleur ?? C.ifratelli;
              return (
                <button key={etab.id} type="button" role="radio" aria-checked={choisi} aria-label={etab.nom} title={etab.nom} onClick={() => choisirEtab(etab)}
                  style={{ ...CASE, height: 38, fontSize: 12.5, fontWeight: 700, color: choisi ? C.textActive : C.textMuted, border: `1px solid ${choisi ? couleur : C.border}`, background: choisi ? `${couleur}1a` : "rgba(255,255,255,0.7)" }}>
                  {etab.nom.split(/\s+/).filter(Boolean).map((m) => m[0]).join("").slice(0, 2).toUpperCase()}
                </button>
              );
            })}
          </div>
        )}
        <nav ref={colonne} className="menu-etroit" style={{ flex: 1, minHeight: 0, overflowY: "auto", overflowX: "hidden", scrollbarWidth: "none", display: "flex", flexDirection: "column", gap: 2, padding: "4px 0" }}>
          {!isManager || isGroupView || current ? entries.map((e, i) => {
            if (e.kind === "divider") return i === 0 ? null : <div key={`div-${i}`} role="separator" aria-label={e.label} style={{ flex: "none", height: 1, margin: "4px 14px", background: C.divider }} />;
            const Icone = ICON_MAP[e.icon ?? ""] ?? IconStore;
            if (e.kind === "page") {
              const actif = isActive(e.href);
              return <Link key={e.href} href={e.href} onClick={onNaviguer} title={e.label} aria-label={e.label} aria-current={actif ? "page" : undefined} {...survol(e.href)} style={{ ...CASE, background: fond(e.href, actif) }}><Icone size={21} color={actif ? etabColor : C.textNormal} /></Link>;
            }
            const cle = `group:${e.label}`, actif = e.items.some((it) => isActive(it.href)), ouvert = groupeOuvert?.label === e.label;
            return (
              <button key={cle} type="button" title={e.label} aria-label={e.label} data-actif={actif || undefined} aria-haspopup="menu" aria-expanded={ouvert} {...survol(cle)} style={{ ...CASE, background: fond(cle, actif || ouvert) }}
                onClick={(ev) => {
                  // Le menu s'ouvre à droite de l'icône, à sa hauteur, sans la recouvrir
                  const bouton = ev.currentTarget, b = bouton.getBoundingClientRect();
                  setGroupeOuvert({ label: e.label, bouton, ancre: { haut: b.bottom + 4, bas: b.top - 4, gauche: b.right + 12, largeurEcran: window.innerWidth, hauteurEcran: window.innerHeight } });
                }}>
                <Icone size={21} color={actif ? etabColor : C.textNormal} />
              </button>
            );
          }) : null}
        </nav>
        <Link href="/session" title="Changer de session" aria-label={`Changer de session (session ${ROLE_LABELS[role ?? ""]?.toLowerCase() ?? role})`} {...survol("session")} style={{ ...CASE, background: fond("session", false) }}><IconSwitch size={21} color={C.textNormal} /></Link>
        {/* Porté dans <body> : le flou du menu enfermerait un élément `position: fixed` */}
        {groupe && groupeOuvert && createPortal(
          <MenuFlottant nom={groupe.label} titre={groupe.label} ancre={groupeOuvert.ancre} fermer={fermerGroupe}
            lignes={groupe.items.map((it) => ({ cle: it.href, libelle: it.label, couleur: isActive(it.href) ? etabColor : undefined, action: () => { if (!peutSortir()) return; onNaviguer?.(); router.push(it.href); } }))} />,
          document.body,
        )}
      </div>
    );
  }

  return (
    <div style={{
      display: "flex", flexDirection: "column", height: "100%",
      color: C.textNormal,
      fontFamily: "var(--font-dm-sans), 'DM Sans', sans-serif",
      width: "100%",
    }}>
      {/* Logo : pour un admin du groupe, c'est l'accueil iFratelli Group (02/11/2026, demande de Paul) */}
      {role === "group_admin" ? (
        <button type="button" onClick={choisirGroupe} aria-current={isGroupView ? "page" : undefined} title="Accueil iFratelli Group"
          style={{ margin: "10px 10px 4px", padding: "6px 8px", display: "flex", alignItems: "center", gap: 9, border: "none", borderRadius: 10, cursor: "pointer", fontFamily: "inherit", textAlign: "left", background: isGroupView ? C.bgItemActive : "transparent" }}>
          <Image src="/logo-ifratelli.png" alt="iFratelli" width={30} height={30}
            style={{ width: 30, height: 30, objectFit: "contain", borderRadius: 8, flexShrink: 0 }} />
          <span style={{ display: "grid", lineHeight: 1 }}>
            <span style={{ fontFamily: "var(--font-oswald), 'Oswald', sans-serif", fontSize: 17, fontWeight: 700, color: C.textActive, letterSpacing: 0.6 }}>iFratelli Group</span>
            <span style={{ fontSize: 10.5, color: isGroupView ? C.ifratelli : C.textNormal, fontWeight: 600, marginTop: 3 }}>{isGroupView ? "vue groupe" : "accueil du groupe"}</span>
          </span>
        </button>
      ) : (
        <div style={{ padding: "14px 18px 8px", display: "flex", alignItems: "center", gap: 9 }}>
          <Image src="/logo-ifratelli.png" alt="iFratelli" width={30} height={30}
            style={{ width: 30, height: 30, objectFit: "contain", borderRadius: 8, flexShrink: 0 }} />
          <span style={{ fontFamily: "var(--font-oswald), 'Oswald', sans-serif", fontSize: 17, fontWeight: 700, color: C.textActive, letterSpacing: 0.6, lineHeight: 1 }}>
            iFratelli
          </span>
        </div>
      )}

      {/* Établissements : un bouton par établissement, côte à côte, un seul geste pour changer */}
      <div style={{ padding: "0 10px 6px" }}>
        {etabChoixPossible && etablissements.length > 1 ? (
          <div role="radiogroup" aria-label="Établissement" style={{ display: "grid", gridTemplateColumns: `repeat(${Math.min(etablissements.length, 3)}, 1fr)`, gap: 6 }}>
            {etablissements.map((etab) => {
              const selected = !isGroupView && current?.id === etab.id;
              const color = etab.couleur ?? C.ifratelli;
              return (
                <button key={etab.id} type="button" role="radio" aria-checked={selected} onClick={() => choisirEtab(etab)}
                  style={{
                    display: "flex", alignItems: "center", justifyContent: "center", gap: 7, padding: "9px 6px", minWidth: 0,
                    borderRadius: 10, cursor: "pointer", fontFamily: "inherit", fontSize: 13, fontWeight: selected ? 700 : 500,
                    border: `1px solid ${selected ? color : C.border}`, background: selected ? `${color}1a` : "rgba(255,255,255,0.7)", color: C.textActive,
                  }}>
                  <span style={{ width: 9, height: 9, borderRadius: "50%", background: color, flexShrink: 0 }} />
                  <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{etab.nom}</span>
                </button>
              );
            })}
          </div>
        ) : current ? (
          <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 10px", borderRadius: 10, border: `1px solid ${C.border}`, background: "rgba(255,255,255,0.7)", color: C.textActive, fontSize: 13, fontWeight: 600 }}>
            <IconStore size={16} color={etabColor} />
            <span style={{ flex: 1, overflow: "hidden", textOverflow: "ellipsis" }}>{current.nom}</span>
          </div>
        ) : null}
      </div>

      {/* Liste */}
      <nav style={{ flex: 1, overflowY: "auto", overflowX: "hidden", padding: "4px 0 8px" }}>
        {!isManager || isGroupView || current ? entries.map((e, i) => {
          if (e.kind === "divider") {
            return (
              <div key={`div-${i}`} style={{ padding: "9px 22px 2px", fontSize: 10.5, fontWeight: 700, letterSpacing: "0.12em", textTransform: "uppercase", color: C.textMuted }}>
                {e.label ?? ""}
              </div>
            );
          }
          if (e.kind === "group") return renderGroup(e);
          return renderPage(e, 0);
        }) : (
          <div style={{ padding: "14px 22px", fontSize: 12.5, color: C.textMuted }}>Choisissez un établissement.</div>
        )}
      </nav>

      {/* Pied */}
      <div style={{ padding: "10px 16px 12px", borderTop: `1px solid ${C.divider}` }}>
        {role && (
          <div style={{
            background: etabColor,
            color: etabColor === C.piccolaMia ? "#5a4a1a" : "#fff",
            borderRadius: 20, padding: "8px 16px",
            textAlign: "center", fontSize: 12, fontWeight: 700, letterSpacing: "0.04em", marginBottom: 6,
          }}>
            Session {ROLE_LABELS[role]?.toLowerCase() ?? role}
          </div>
        )}
        <Link href="/session"
          style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 6, textDecoration: "none", fontSize: 12, color: C.textMuted }}>
          <IconSwitch size={18} color={C.textMuted} />
          <span>Changer de session</span>
        </Link>
      </div>
    </div>
  );
}

/* ── Exports ── */

export function Sidebar() {
  const etroit = useMenuReplie();
  return (
    <>
      <aside id="menu-gauche" aria-label="Menu" className="sidebar-desktop" style={{ position: "fixed", top: 0, left: 0, bottom: 0, zIndex: 40, overflowY: "auto", overflowX: "hidden" }}>
        <SidebarContent etroit={etroit} />
      </aside>
    </>
  );
}

