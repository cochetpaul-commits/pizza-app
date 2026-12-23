"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useProfile } from "@/lib/ProfileContext";
import { canAccess } from "@/lib/rbac";
import { useBureau, useLarge } from "@/hooks/useBureau";
import { useEtablissement } from "@/lib/EtablissementContext";
import { useTablette } from "@/lib/tablette/store";
import { EtatVide } from "@/components/ui/EtatVide";
import { BORD_LIGNE, BTN, CADRE, CHAMP, FAIBLE, FOND_SURVOL, MUTED, OSWALD, SOMBRE, h1 } from "@/components/ui/charte";
import { MODULES_PARAMETRES, chercherReglages, modulesVisibles, type ModuleParametres, type ReglageCatalogue } from "@/lib/parametres";

/**
 * Paramètres (23/12/2026) : l'accueil de TOUS les réglages de l'application, rangés par module.
 * Un cadre par module (ordre alphabétique), une ligne par réglage, un clic pour y aller.
 * Chacun ne voit que les réglages qu'il peut ouvrir. Le catalogue vit dans src/lib/parametres.ts.
 */
export default function Page() {
  const bureau = useBureau();
  const { role, can } = useProfile();
  const [recherche, setRecherche] = useState("");

  // Sans rôle (profil en cours de lecture), rien n'est permis : la liste reste vide
  const large = useLarge();
  const tablette = useTablette();
  const { current } = useEtablissement();
  // La caisse Popina ne concerne ni Piccola Mia ni le mode tablette
  const caisse = !tablette.actif && !(current?.slug ?? "").includes("piccola");
  const permis = useMemo(() => (role ? modulesVisibles(MODULES_PARAMETRES, (href) => canAccess(role, href, can), { role, can, large, caisse }) : []), [role, can, large, caisse]);
  const modules = useMemo(() => chercherReglages(permis, recherche), [permis, recherche]);
  const nombre = modules.reduce((n, m) => n + m.reglages.length, 0);
  const cherche = recherche.trim() !== "";

  return (
    <div style={{ maxWidth: 900, margin: "0 auto", padding: bureau ? "18px 28px 60px" : "12px 14px 60px" }}>
      <h1 style={h1(bureau)}>Paramètres</h1>
      <div style={{ color: MUTED, fontSize: 13, marginTop: 4 }}>Tous les réglages, rangés par module</div>

      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", margin: "14px 0 16px" }}>
        <input
          type="search"
          value={recherche}
          onChange={(e) => setRecherche(e.target.value)}
          placeholder="Chercher un réglage"
          aria-label="Chercher un réglage"
          style={{ ...CHAMP, borderRadius: 20, padding: "7px 14px", flex: "1 1 240px", maxWidth: bureau ? 380 : undefined }}
        />
        {cherche && nombre > 0 && <span style={{ fontSize: 13, color: MUTED }}>{nombre} réglage{nombre > 1 ? "s" : ""}</span>}
      </div>

      {!role ? (
        <div style={{ textAlign: "center", color: MUTED, fontSize: 13, padding: "40px 0" }}>Chargement…</div>
      ) : modules.length === 0 ? (
        <div style={CADRE}>
          {cherche ? (
            <EtatVide
              icone="recherche"
              titre="Aucun réglage trouvé"
              texte={<>Rien ne correspond à « {recherche.trim()} ». Essayez un autre mot, ou le nom du module.</>}
              action={<button type="button" style={BTN} onClick={() => setRecherche("")}>Tout afficher</button>}
            />
          ) : (
            <EtatVide titre="Aucun réglage" texte="Aucun réglage n&apos;est ouvert à votre compte." />
          )}
        </div>
      ) : (
        // Deux colonnes sur bureau : les modules se lisent de haut en bas, colonne après colonne
        <div style={{ columnCount: bureau ? 2 : 1, columnGap: 14 }}>
          {modules.map((m) => <CadreModule key={m.id} module={m} />)}
        </div>
      )}
    </div>
  );
}

function CadreModule({ module: m }: { module: ModuleParametres }) {
  return (
    <section style={{ ...CADRE, breakInside: "avoid", marginBottom: 14 }}>
      <div style={{ padding: "14px 16px 12px" }}>
        <h2 style={{ fontFamily: OSWALD, fontWeight: 700, fontSize: 17, textTransform: "uppercase", letterSpacing: ".03em", margin: 0, color: SOMBRE }}>{m.nom}</h2>
        <div style={{ fontSize: 13, color: MUTED, marginTop: 3, lineHeight: 1.4 }}>{m.detail}</div>
      </div>
      {m.reglages.map((r) => <LigneReglage key={`${r.intitule}|${r.href}`} reglage={r} />)}
    </section>
  );
}

function LigneReglage({ reglage: r }: { reglage: ReglageCatalogue }) {
  const [survol, setSurvol] = useState(false);
  return (
    <Link
      href={r.href}
      onMouseEnter={() => setSurvol(true)}
      onMouseLeave={() => setSurvol(false)}
      style={{
        display: "flex", alignItems: "center", gap: 10, padding: "11px 16px", borderTop: `1px solid ${BORD_LIGNE}`,
        background: survol ? FOND_SURVOL : "transparent", textDecoration: "none", color: SOMBRE,
      }}
    >
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "block", fontSize: 14, fontWeight: 700, lineHeight: 1.3 }}>{r.intitule}</span>
        <span style={{ display: "block", fontSize: 13, color: MUTED, marginTop: 2, lineHeight: 1.4 }}>{r.detail}</span>
        {r.parEtablissement && <span style={{ display: "block", fontSize: 12, color: FAIBLE, marginTop: 2 }}>Réglé établissement par établissement</span>}
      </span>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={FAIBLE} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}>
        <path d="M9 6l6 6-6 6" />
      </svg>
    </Link>
  );
}
