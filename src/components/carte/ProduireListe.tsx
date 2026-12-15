"use client";

import React, { useMemo, useState } from "react";
import { EtatVide } from "@/components/ui/EtatVide";
import { BORD, CHAMP, MUTED, OSWALD, filtre, h1 } from "@/components/ui/charte";
import { useBureau } from "@/hooks/useBureau";
import { useVoirMontants } from "@/lib/useVoirMontants";
import { ProduireFiche, quantiteLisible } from "@/components/fiche/ProduireFiche";
import { clairFiche, couleurFamillePrep, couleurFiche, FAMILLE_SAUCES, LIBELLES_CATEGORIE, nomLisible, paletteDepuis, titreFiche } from "@/lib/ficheTechnique";
import { couleurTexte, couleurTexteSur } from "@/lib/styleCategories";
import { useDonneesCarte } from "./useDonneesCarte";
import { ficheVersProduction } from "./VueFiches";
import type { FicheCarte } from "@/app/api/carte/route";

/**
 * Page « Produire » (27/11/2026, demande de Paul, pensée pour la tablette ; les deux restaurants depuis le 27/11) : les recettes
 * qui ont un ingrédient phare (l'étoile), en grosses tuiles ; une touche ouvre la recette en mode production, en pleine
 * page (réglage et pesées à gauche, instructions à droite sur grand écran). Seulement les recettes étoilées : on se
 * force à mettre une étoile sur chaque recette. Aux couleurs des fiches imprimables. Rien n'est enregistré.
 * Ouvert à l'équipe ; les montants restent réservés aux responsables.
 * 15/12/2026 (Paul) : seulement les préparations (un plat fini se dresse à la commande), un filtre par famille avec sa
 * pastille de couleur, retenu sur l'appareil (tablette de poste), et des cartes resserrées sur téléphone.
 */
const A_CLASSER = "À classer";
const NOMS_COURTS: Record<string, string> = { "Sauces et crèmes": "Sauces", "Pestos et condiments": "Pestos", "Plats et garnitures": "Plats" };
const CLE_FILTRE = "produire.famille";
const estPrep = (f: FicheCarte) => f.categorie === "preparation" || f.categorie === "sauce";
const familleDe = (f: FicheCarte) => f.sous_categorie?.trim() || (f.categorie === "sauce" ? FAMILLE_SAUCES : A_CLASSER);

export function ProduireListe() {
  const bureau = useBureau();
  const voirMontants = useVoirMontants();
  const { donnees, erreur } = useDonneesCarte(0);
  const [q, setQ] = useState("");
  const [choisie, setChoisie] = useState<FicheCarte | null>(null);
  const [famille, setFamille] = useState<string | null>(() => {
    try { return typeof window === "undefined" ? null : window.localStorage.getItem(CLE_FILTRE); } catch { return null; }
  });
  const choisirFamille = (f: string | null) => {
    setFamille(f);
    try { if (f) window.localStorage.setItem(CLE_FILTRE, f); else window.localStorage.removeItem(CLE_FILTRE); } catch { /* stockage indisponible */ }
  };

  const fiches = useMemo(() => (donnees?.fiches ?? []).filter(estPrep), [donnees]);
  // Mêmes couleurs que les barres de la page Fiches techniques (13/12/2026)
  const palette = useMemo(() => paletteDepuis(donnees?.categories), [donnees]);
  const etoilees = useMemo(() => fiches
    .filter((f) => f.pivot_ingredient_id && f.lignes.some((l) => l.ingredient_id === f.pivot_ingredient_id))
    .sort((a, b) => titreFiche(a.nom).localeCompare(titreFiche(b.nom), "fr")), [fiches]);
  const sansEtoile = fiches.length - etoilees.length;
  // Familles présentes, en ordre alphabétique, « À classer » en dernier
  const familles = useMemo(() => {
    const n = new Map<string, number>();
    for (const f of etoilees) n.set(familleDe(f), (n.get(familleDe(f)) ?? 0) + 1);
    return [...n.entries()].sort((a, b) => (a[0] === A_CLASSER ? 1 : b[0] === A_CLASSER ? -1 : a[0].localeCompare(b[0], "fr")));
  }, [etoilees]);
  // Un filtre retenu qui n'existe plus (famille vidée) ne cache pas la liste
  const familleActive = famille && familles.some(([f]) => f === famille) ? famille : null;
  const filtrees = useMemo(() => {
    const t = q.trim().toLowerCase();
    return etoilees.filter((f) => (!familleActive || familleDe(f) === familleActive) && (!t || f.nom.toLowerCase().includes(t)));
  }, [etoilees, q, familleActive]);
  const pastilleFamille = (f: string) => couleurFamillePrep(f === A_CLASSER ? null : f, palette);

  const page: React.CSSProperties = { maxWidth: 1100, margin: "0 auto", padding: bureau ? "18px 28px 40px" : "12px 14px 32px" };

  if (choisie) {
    const { ficheProduction, famProduction, poidsCru, estPizza } = ficheVersProduction(choisie);
    return (
      <div style={page}>
        <ProduireFiche pleinePage fiche={ficheProduction} fam={famProduction} poidsCru={poidsCru} totalCost={choisie.total_cost ?? 0} voirMontants={voirMontants} estPizza={estPizza}
          habillage={{ couleur: couleurFiche(choisie.categorie, choisie.sous_categorie, palette), clair: clairFiche(choisie.categorie, choisie.sous_categorie, palette), categorie: LIBELLES_CATEGORIE[choisie.categorie] ?? choisie.categorie }}
          onFermer={() => { setChoisie(null); window.scrollTo(0, 0); }} />
      </div>
    );
  }

  return (
    <div style={page}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end", gap: 12, flexWrap: "wrap", marginBottom: 14 }}>
        <div>
          <h1 style={h1(bureau)}>Produire</h1>
          <div style={{ color: MUTED, fontSize: 13 }}>Les préparations avec un ingrédient phare ★ : touche une recette pour la produire.</div>
        </div>
        {etoilees.length > 6 && (
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher une recette…" style={{ ...CHAMP, borderRadius: 20, width: bureau ? 280 : "100%", height: 44, fontSize: 16 }} />
        )}
      </div>

      {erreur && <div style={{ padding: 14, borderRadius: 12, background: "rgba(180,68,58,0.08)", color: "#b4443a", fontSize: 13 }}>{erreur}</div>}
      {!donnees && !erreur && <div style={{ padding: 30, textAlign: "center", color: MUTED }}>Chargement des recettes…</div>}
      {donnees && etoilees.length === 0 && (
        <EtatVide icone="liste" titre="Aucune préparation étoilée" texte="Dans chaque fiche, touche l'étoile ☆ devant l'ingrédient phare, celui sur lequel on se cale pour produire, puis enregistre." />
      )}

      {familles.length > 1 && (
        <div style={{ display: "flex", gap: 8, overflowX: "auto", minWidth: 0, paddingBottom: 4, marginBottom: 12, WebkitOverflowScrolling: "touch" }}>
          <button type="button" onClick={() => choisirFamille(null)} style={{ ...filtre(!familleActive), flex: "0 0 auto", minHeight: 40, whiteSpace: "nowrap" }}>Tout · {etoilees.length}</button>
          {familles.map(([f, n]) => (
            <button key={f} type="button" onClick={() => choisirFamille(familleActive === f ? null : f)}
              style={{ ...filtre(familleActive === f), flex: "0 0 auto", minHeight: 40, whiteSpace: "nowrap", display: "inline-flex", alignItems: "center", gap: 7 }}>
              <span style={{ width: 11, height: 11, borderRadius: 6, background: pastilleFamille(f), flex: "0 0 auto" }} />
              {NOMS_COURTS[f] ?? f} · {n}
            </button>
          ))}
        </div>
      )}

      {donnees && etoilees.length > 0 && filtrees.length === 0 && (
        <div style={{ padding: 30, textAlign: "center", color: MUTED, fontSize: 13 }}>Aucune préparation ne correspond.</div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: bureau ? "repeat(auto-fill, minmax(320px, 1fr))" : "minmax(0, 1fr)", gap: bureau ? 12 : 8 }}>
        {filtrees.map((f) => {
          const c = couleurFiche(f.categorie, f.sous_categorie, palette); const sur = couleurTexteSur(c);
          const phare = f.lignes.find((l) => l.ingredient_id === f.pivot_ingredient_id);
          const parts = Math.max(1, f.nb_parts);
          const ouvrir = () => { setChoisie(f); window.scrollTo(0, 0); };
          // Téléphone : carte resserrée, le nom dans un bandeau à la couleur de la famille, toute la carte se touche
          if (!bureau) return (
            <button key={f.id} type="button" onClick={ouvrir}
              style={{ display: "grid", padding: 0, border: `1px solid ${BORD}`, borderRadius: 12, background: "#fff", cursor: "pointer", textAlign: "left", fontFamily: "inherit", overflow: "hidden", touchAction: "manipulation", minWidth: 0 }}>
              <span style={{ background: c, color: sur, padding: "7px 12px 6px", fontFamily: OSWALD, fontWeight: 700, fontSize: 16, lineHeight: 1.15, textTransform: "uppercase", overflowWrap: "anywhere" }}>{titreFiche(f.nom)}</span>
              <span style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, padding: "7px 12px", fontSize: 13, color: MUTED, minWidth: 0 }}>
                <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {phare && <b style={{ color: couleurTexte(c) }}>★ {nomLisible(phare.nom)}</b>}
                  {phare?.qty != null ? ` · ${quantiteLisible(phare.qty, phare.unit ?? "g")}` : ""}
                </span>
                <span aria-hidden style={{ flex: "0 0 auto", fontSize: 18, lineHeight: 1 }}>›</span>
              </span>
            </button>
          );
          return (
            <button key={f.id} type="button" onClick={ouvrir}
              style={{ display: "grid", gridTemplateRows: "auto 1fr", padding: 0, border: `1px solid ${BORD}`, borderRadius: 16, background: "#fff", cursor: "pointer", textAlign: "left", fontFamily: "inherit", overflow: "hidden", touchAction: "manipulation", minHeight: 150 }}>
              {/* Bandeau à la couleur de la catégorie, comme la fiche imprimable */}
              <span style={{ background: c, color: sur, padding: "12px 16px 10px", display: "grid", gap: 2 }}>
                <span style={{ fontSize: 10.5, fontWeight: 700, fontStyle: "italic", letterSpacing: ".06em", textTransform: "uppercase" }}>{LIBELLES_CATEGORIE[f.categorie] ?? f.categorie}</span>
                <span style={{ fontFamily: OSWALD, fontWeight: 700, fontSize: 24, lineHeight: 1.05, textTransform: "uppercase", overflowWrap: "anywhere" }}>{titreFiche(f.nom)}</span>
              </span>
              <span style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, padding: "12px 16px" }}>
                <span style={{ fontSize: 14, color: MUTED, minWidth: 0 }}>
                  {phare && <b style={{ color: couleurTexte(c), display: "block", fontSize: 15 }}>★ {nomLisible(phare.nom)}</b>}
                  {phare?.qty != null ? `${quantiteLisible(phare.qty, phare.unit ?? "g")} pour ${parts} ${parts > 1 ? "portions" : "portion"}` : ""}
                </span>
                <span style={{ flex: "0 0 auto", background: c, color: sur, fontWeight: 700, fontSize: 15, padding: "10px 16px", borderRadius: 12 }}>Produire</span>
              </span>
            </button>
          );
        })}
      </div>

      {donnees && sansEtoile > 0 && (
        <div style={{ fontSize: 12.5, color: MUTED, textAlign: "center", padding: "16px 8px 0" }}>
          {sansEtoile} préparation{sansEtoile > 1 ? "s n'ont" : " n'a"} pas encore d&apos;ingrédient phare : l&apos;étoile ☆ se met dans la fiche.
        </div>
      )}
    </div>
  );
}
