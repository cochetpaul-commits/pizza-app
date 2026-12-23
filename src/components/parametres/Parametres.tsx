"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useProfile } from "@/lib/ProfileContext";
import { canAccess } from "@/lib/rbac";
import { useBureau, useLarge } from "@/hooks/useBureau";
import { useEtablissement } from "@/lib/EtablissementContext";
import { useTablette } from "@/lib/tablette/store";
import { supabase } from "@/lib/supabaseClient";
import { EtatVide } from "@/components/ui/EtatVide";
import { BORD_LIGNE, BTN, CADRE, CHAMP, FAIBLE, FOND_SURVOL, INTERTITRE, MUTED, OSWALD, SOMBRE, filtre, h1 } from "@/components/ui/charte";
import { MODULES_PARAMETRES, chercherReglages, lienModule, lienSection, modulesVisibles, parSection, sectionDeCle, type ModuleParametres, type ReglageCatalogue } from "@/lib/parametres";

/**
 * Paramètres (24/12/2026) : l'accueil montre une tuile par module, rangées comme le menu (Service, Cuisine,
 * Achats et stock, Équipe, Pilotage, Configuration) ; chaque module a sa page, avec ses seuls réglages.
 * Le module Équipe ajoute une tuile par personne, qui mène aux réglages de sa fiche.
 */

/** Les modules que la personne peut ouvrir et utiliser ; null tant que son profil n'est pas lu */
function useModulesPermis(): ModuleParametres[] | null {
  const { role, can } = useProfile();
  const large = useLarge();
  const tablette = useTablette();
  const { current } = useEtablissement();
  // La caisse Popina ne concerne ni Piccola Mia ni le mode tablette
  const piccola = (current?.slug ?? "").includes("piccola");
  const caisse = !tablette.actif && !piccola;
  return useMemo(() => (role ? modulesVisibles(MODULES_PARAMETRES, (href) => canAccess(role, href, can), { role, can, large, caisse, piccola }) : null), [role, can, large, caisse, piccola]);
}

const page = (bureau: boolean) => ({ maxWidth: 900, margin: "0 auto", padding: bureau ? "18px 28px 60px" : "12px 14px 60px" });
const CHARGEMENT = <div style={{ textAlign: "center", color: MUTED, fontSize: 13, padding: "40px 0" }}>Chargement…</div>;
const grille = (bureau: boolean, colonnes: number) => ({ display: "grid", gridTemplateColumns: `repeat(${bureau ? colonnes : 2}, minmax(0, 1fr))`, gap: 10 });

/* ── Accueil : une tuile par module ───────────────────────────────────────────────────────────── */

export function AccueilParametres() {
  const bureau = useBureau();
  const permis = useModulesPermis();
  const [recherche, setRecherche] = useState("");
  const cherche = recherche.trim() !== "";
  const trouves = useMemo(() => (cherche ? chercherReglages(permis ?? [], recherche) : []), [cherche, permis, recherche]);

  return (
    <div style={page(bureau)}>
      <h1 style={h1(bureau)}>Paramètres</h1>
      <div style={{ color: MUTED, fontSize: 13, marginTop: 4 }}>Les réglages de chaque module, rangés comme le menu</div>

      <div style={{ margin: "14px 0 6px" }}>
        <input type="search" value={recherche} onChange={(e) => setRecherche(e.target.value)} placeholder="Chercher un réglage" aria-label="Chercher un réglage"
          style={{ ...CHAMP, borderRadius: 20, padding: "7px 14px", width: "100%", maxWidth: bureau ? 380 : undefined, boxSizing: "border-box" }} />
      </div>

      {!permis ? CHARGEMENT : cherche ? (
        trouves.length === 0 ? (
          <div style={{ ...CADRE, marginTop: 12 }}>
            <EtatVide icone="recherche" titre="Aucun réglage trouvé" texte={<>Rien ne correspond à « {recherche.trim()} ». Essayez un autre mot, ou le nom du module.</>}
              action={<button type="button" style={BTN} onClick={() => setRecherche("")}>Tout afficher</button>} />
          </div>
        ) : trouves.map((m) => (
          <section key={m.id} style={{ ...CADRE, marginTop: 12 }}>
            <div style={{ ...INTERTITRE, padding: "12px 16px 10px" }}>{m.nom}</div>
            {m.reglages.map((r) => <LigneReglage key={`${r.intitule}|${r.href}`} reglage={r} />)}
          </section>
        ))
      ) : permis.length === 0 ? (
        <div style={{ ...CADRE, marginTop: 12 }}><EtatVide titre="Aucun réglage" texte="Aucun réglage n&apos;est ouvert à votre compte." /></div>
      ) : parSection(permis).map((g) => (
        <section key={g.section} style={{ marginTop: 18 }}>
          <Link href={lienSection(g.section)} style={{ ...INTERTITRE, display: "inline-block", marginBottom: 8, textDecoration: "none" }}>{g.section} ›</Link>
          <div style={grille(bureau, 4)}>
            {g.modules.map((m) => <TuileLien key={m.id} href={lienModule(m.id)} titre={m.nom} sous={`${m.reglages.length} réglage${m.reglages.length > 1 ? "s" : ""}`} />)}
          </div>
        </section>
      ))}
    </div>
  );
}

/** Une tuile qui mène quelque part : cadre blanc, titre Oswald, une ligne discrète dessous */
function TuileLien({ href, titre, sous, texte }: { href: string; titre: string; sous?: string; texte?: boolean }) {
  const [survol, setSurvol] = useState(false);
  return (
    <Link href={href} onMouseEnter={() => setSurvol(true)} onMouseLeave={() => setSurvol(false)}
      style={{ ...CADRE, display: "flex", flexDirection: "column", justifyContent: texte ? "flex-start" : "space-between", gap: texte ? 6 : 10, minHeight: 78, padding: "12px 14px", textDecoration: "none", color: SOMBRE, background: survol ? FOND_SURVOL : "#fff" }}>
      {/* Un réglage se lit comme une phrase ; un module ou une personne, comme un titre */}
      {texte ? <span style={{ fontSize: 14, fontWeight: 700, lineHeight: 1.3 }}>{titre}</span>
        : <span style={{ fontFamily: OSWALD, fontWeight: 700, fontSize: 15, textTransform: "uppercase", letterSpacing: ".03em", lineHeight: 1.25 }}>{titre}</span>}
      {sous && <span style={{ fontSize: 12.5, color: MUTED, lineHeight: 1.4 }}>{sous}</span>}
    </Link>
  );
}

/* ── La page d'une section du menu : tous ses réglages, en tuiles ─────────────────────────────── */

export function SectionParametresPage({ cle }: { cle: string }) {
  const bureau = useBureau();
  const permis = useModulesPermis();
  const section = sectionDeCle(cle);
  const modules = section && permis ? (parSection(permis).find((g) => g.section === section)?.modules ?? []) : [];
  const retour = <Link href="/settings" style={{ fontSize: 13, color: MUTED, textDecoration: "none" }}>‹ Paramètres</Link>;

  if (!permis) return <div style={page(bureau)}>{CHARGEMENT}</div>;
  if (!section || modules.length === 0) return (
    <div style={page(bureau)}>
      {retour}
      <div style={{ ...CADRE, marginTop: 12 }}>
        <EtatVide titre="Aucun réglage ici" texte="Cette partie n&apos;a pas de réglage ouvert à votre compte." action={<Link href="/settings" style={{ ...BTN, textDecoration: "none" }}>Revenir aux paramètres</Link>} />
      </div>
    </div>
  );
  return (
    <div style={page(bureau)}>
      {retour}
      <h1 style={{ ...h1(bureau), marginTop: 6 }}>Réglages · {section}</h1>
      {/* Les autres sections, pour passer de l'une à l'autre sans revenir au menu */}
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 10 }}>
        {parSection(permis).map((g) => <Link key={g.section} href={lienSection(g.section)} style={{ ...filtre(g.section === section), textDecoration: "none" }}>{g.section}</Link>)}
      </div>
      {modules.map((m) => (
        <section key={m.id} style={{ marginTop: 20 }}>
          <div style={INTERTITRE}>{m.nom}</div>
          <div style={{ fontSize: 13, color: MUTED, margin: "3px 0 8px" }}>{m.detail}</div>
          <div style={grille(bureau, 3)}>
            {m.reglages.map((r) => <TuileLien key={`${r.intitule}|${r.href}`} href={r.href} titre={r.intitule} sous={r.detail} texte />)}
          </div>
          {m.id === "equipe" && <PersonnesEquipe bureau={bureau} />}
        </section>
      ))}
    </div>
  );
}

/* ── La page d'un module ──────────────────────────────────────────────────────────────────────── */

export function ModuleParametresPage({ id }: { id: string }) {
  const bureau = useBureau();
  const permis = useModulesPermis();
  const m = permis?.find((x) => x.id === id) ?? null;
  const retour = <Link href="/settings" style={{ fontSize: 13, color: MUTED, textDecoration: "none" }}>‹ Paramètres</Link>;

  if (!permis) return <div style={page(bureau)}>{CHARGEMENT}</div>;
  if (!m) return (
    <div style={page(bureau)}>
      {retour}
      <div style={{ ...CADRE, marginTop: 12 }}>
        <EtatVide titre="Aucun réglage ici" texte="Ce module n&apos;a pas de réglage ouvert à votre compte." action={<Link href="/settings" style={{ ...BTN, textDecoration: "none" }}>Revenir aux paramètres</Link>} />
      </div>
    </div>
  );
  return (
    <div style={page(bureau)}>
      {retour}
      <h1 style={{ ...h1(bureau), marginTop: 6 }}>{m.nom}</h1>
      <div style={{ color: MUTED, fontSize: 13, marginTop: 4 }}>{m.detail}</div>

      <section style={{ ...CADRE, marginTop: 16 }}>
        {m.reglages.map((r, i) => <LigneReglage key={`${r.intitule}|${r.href}`} reglage={r} premiere={i === 0} />)}
      </section>

      {m.id === "equipe" && <PersonnesEquipe bureau={bureau} />}
    </div>
  );
}

function LigneReglage({ reglage: r, premiere }: { reglage: ReglageCatalogue; premiere?: boolean }) {
  const [survol, setSurvol] = useState(false);
  return (
    <Link href={r.href} onMouseEnter={() => setSurvol(true)} onMouseLeave={() => setSurvol(false)}
      style={{ display: "flex", alignItems: "center", gap: 10, padding: "11px 16px", borderTop: premiere ? "none" : `1px solid ${BORD_LIGNE}`, background: survol ? FOND_SURVOL : "transparent", textDecoration: "none", color: SOMBRE }}>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: "block", fontSize: 14, fontWeight: 700, lineHeight: 1.3 }}>{r.intitule}</span>
        <span style={{ display: "block", fontSize: 13, color: MUTED, marginTop: 2, lineHeight: 1.4 }}>{r.detail}</span>
        {r.parEtablissement && <span style={{ display: "block", fontSize: 12, color: FAIBLE, marginTop: 2 }}>Réglé établissement par établissement</span>}
      </span>
      <span aria-hidden style={{ color: FAIBLE, fontSize: 18 }}>›</span>
    </Link>
  );
}

/* ── Équipe : une tuile par personne ──────────────────────────────────────────────────────────── */

type Personne = { id: string; prenom: string; nom: string; postes: { nom: string } | null };

/** Les personnes en poste dans l'établissement : chacune mène à sa fiche, où se règlent ses accès, son contrat et sa tablette */
function PersonnesEquipe({ bureau }: { bureau: boolean }) {
  const { role, can } = useProfile();
  const { current, isGroupView } = useEtablissement();
  const etabId = !isGroupView && current?.id ? current.id : null;
  const permis = !!role && canAccess(role, "/rh/employe", can);
  const [charge, setCharge] = useState<{ etab: string; liste: Personne[] } | null>(null);

  useEffect(() => {
    if (!etabId || !permis) return;
    let annule = false;
    supabase.from("employes").select("id, prenom, nom, postes(nom)").contains("etablissements_ids", [etabId]).eq("actif", true).order("prenom", { ascending: true })
      .then(({ data }) => { if (!annule) setCharge({ etab: etabId, liste: (data ?? []) as unknown as Personne[] }); });
    return () => { annule = true; };
  }, [etabId, permis]);

  if (!permis) return null;
  const liste = charge && charge.etab === etabId ? charge.liste : null;
  return (
    <section style={{ marginTop: 22 }}>
      <div style={INTERTITRE}>Réglages par personne</div>
      <div style={{ fontSize: 13, color: MUTED, margin: "4px 0 10px" }}>Accès, contrat, équipes et tablette se règlent sur la fiche de chacun.</div>
      {!etabId ? <div style={{ fontSize: 13, color: MUTED }}>Choisissez un établissement pour voir son équipe.</div>
        : !liste ? CHARGEMENT
        : liste.length === 0 ? <div style={{ fontSize: 13, color: MUTED }}>Personne en poste dans cet établissement.</div>
        : <div style={grille(bureau, 4)}>{liste.map((p) => <TuileLien key={p.id} href={`/rh/employe/${p.id}`} titre={[p.prenom, p.nom].filter(Boolean).join(" ")} sous={p.postes?.nom ?? undefined} />)}</div>}
    </section>
  );
}
