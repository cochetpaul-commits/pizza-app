"use client";

import { useState, useEffect, useMemo } from "react";
import { useRouter } from "next/navigation";
import { useReglageNomme } from "@/hooks/useReglageDemande";
import { useEtablissement } from "@/lib/EtablissementContext";
import { RequireRole } from "@/components/RequireRole";
import { supabase } from "@/lib/supabaseClient";

type Etab = {
  id: string;
  nom: string;
  slug: string;
  adresse: string | null;
  actif: boolean;
  couleur: string | null;
};

type Poste = { etablissement_id: string; equipe: string };

const CARD: React.CSSProperties = { background: "#fff", borderRadius: 14, border: "1px solid #ddd6c8" };
const INPUT: React.CSSProperties = { padding: "8px 14px", borderRadius: 8, border: "1px solid #ddd6c8", fontSize: 14, width: 260, boxSizing: "border-box" };

export default function EtablissementsListPage() {
  const router = useRouter();
  const [etabs, setEtabs] = useState<Etab[]>([]);
  const [postes, setPostes] = useState<Poste[]>([]);
  const [loading, setLoading] = useState(true);
  // Arrivée depuis Paramètres pour un réglage de la fiche : on va droit à la fiche de l'établissement en cours,
  // et sinon la clé suit jusqu'à la fiche choisie dans la liste.
  const reglage = useReglageNomme();
  const suite = reglage ? `?reglage=${encodeURIComponent(reglage)}` : "";
  const { current, isGroupView } = useEtablissement();
  const enCours = !isGroupView && current?.id ? current.id : null;
  useEffect(() => {
    if (reglage && enCours) router.replace(`/settings/etablissements/${enCours}${suite}`);
  }, [reglage, enCours, suite, router]);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<"actifs" | "inactifs" | "tous">("actifs");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [etabRes, postesRes] = await Promise.all([
        supabase.from("etablissements").select("id, nom, slug, adresse, actif, couleur").order("nom"),
        supabase.from("postes").select("etablissement_id, equipe").eq("actif", true),
      ]);
      if (!cancelled) {
        setEtabs((etabRes.data ?? []) as Etab[]);
        setPostes((postesRes.data ?? []) as Poste[]);
        setLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const filtered = useMemo(() => {
    let list = etabs;
    if (filter === "actifs") list = list.filter(e => e.actif);
    else if (filter === "inactifs") list = list.filter(e => !e.actif);
    if (search) {
      const s = search.toLowerCase();
      list = list.filter(e => e.nom.toLowerCase().includes(s) || (e.adresse ?? "").toLowerCase().includes(s));
    }
    return list;
  }, [etabs, filter, search]);

  const equipesFor = (etabId: string): string[] => {
    const set = new Set<string>();
    postes.filter(p => p.etablissement_id === etabId).forEach(p => set.add(p.equipe));
    return Array.from(set).sort();
  };


  return (
    <RequireRole allowedRoles={["group_admin"]}>
      <div style={{ maxWidth: 900, margin: "0 auto", padding: "24px 16px 60px" }}>
        {/* Header */}
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "flex-start", justifyContent: "space-between", marginBottom: 8 }}>
          <div>
            <h1 style={{ fontFamily: "var(--font-oswald), Oswald, sans-serif", fontSize: 26, fontWeight: 700, letterSpacing: 1, color: "#1a1a1a", marginBottom: 6 }}>
              Etablissements
            </h1>
            <p style={{ fontSize: 13, color: "#999", maxWidth: 600, lineHeight: 1.5 }}>
              Parametrez chacun de vos etablissements : convention collective, regles d&apos;attribution des repas, objectifs de productivite, etc.
            </p>
          </div>
          <button
            type="button"
            onClick={() => router.push("/settings/etablissements/new")}
            style={{
              display: "flex", alignItems: "center", gap: 6,
              padding: "10px 18px", borderRadius: 8,
              background: "#1a1a1a", color: "#fff", border: "none",
              fontSize: 13, fontWeight: 600, cursor: "pointer",
              whiteSpace: "nowrap", flexShrink: 0,
            }}
          >
            + Ajouter un etablissement
          </button>
        </div>

        {/* Search + filter */}
        <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 12, margin: "20px 0 16px" }}>
          <input
            type="text"
            placeholder="Rechercher un etablissement"
            value={search}
            onChange={e => setSearch(e.target.value)}
            style={{ ...INPUT, color: "#D4775A", flex: "1 1 160px", minWidth: 0 }}
          />
          <select
            value={filter}
            onChange={e => setFilter(e.target.value as typeof filter)}
            style={{ ...INPUT, width: "auto", flex: "1 1 160px", minWidth: 0 }}
          >
            <option value="actifs">Etablissements actifs</option>
            <option value="inactifs">Etablissements inactifs</option>
            <option value="tous">Tous</option>
          </select>
        </div>

        {/* Table */}
        <div style={CARD}>
          {loading ? (
            <div style={{ padding: 20, color: "#999", fontSize: 13 }}>Chargement...</div>
          ) : filtered.length === 0 ? (
            <div style={{ padding: 20, color: "#999", fontSize: 13 }}>Aucun etablissement trouve</div>
          ) : (
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead>
                <tr>
                  <th style={{ textAlign: "left", padding: "8px 16px" }}>Etablissement</th>
                  <th style={{ textAlign: "left", padding: "8px 16px" }}>Adresse</th>
                  <th style={{ textAlign: "left", padding: "8px 16px" }}>Equipes</th>
                  <th style={{ width: 50 }} />
                </tr>
              </thead>
              <tbody>
                {filtered.map(etab => (
                  <tr
                    key={etab.id}
                    onClick={() => router.push(`/settings/etablissements/${etab.id}${suite}`)}
                    style={{ cursor: "pointer" }}
                    onMouseOver={e => (e.currentTarget.style.background = "#f5f0e8")}
                    onMouseOut={e => (e.currentTarget.style.background = "transparent")}
                  >
                    <td style={{ padding: "14px 16px", display: "flex", alignItems: "center", gap: 10 }}>
                      <span style={{
                        width: 32, height: 32, borderRadius: 8,
                        background: etab.couleur ?? "#ddd6c8",
                        display: "flex", alignItems: "center", justifyContent: "center",
                        fontSize: 14, color: "#fff", fontWeight: 700,
                        flexShrink: 0,
                      }}>
                        {etab.nom.charAt(0)}
                      </span>
                      <span style={{ fontSize: 14, fontWeight: 600, color: "#2563eb", cursor: "pointer" }}>
                        {etab.nom}
                      </span>
                    </td>
                    <td style={{ padding: "14px 16px", fontSize: 13, color: "#1a1a1a", lineHeight: 1.4 }}>
                      {etab.adresse ?? "—"}
                    </td>
                    <td style={{ padding: "14px 16px" }}>
                      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                        {equipesFor(etab.id).map(eq => (
                          <span key={eq} style={{
                            padding: "3px 10px", borderRadius: 4,
                            background: "#f0ebe3", fontSize: 12, fontWeight: 500, color: "#1a1a1a",
                          }}>
                            {eq}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td style={{ padding: "14px 16px", textAlign: "right" }}>
                      <span style={{ display: "inline-flex", width: 26, height: 26, borderRadius: 8, background: "rgba(26,26,26,0.06)", color: "#1a1a1a", alignItems: "center", justifyContent: "center", fontWeight: 700, fontSize: 13 }}>→</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>

    </RequireRole>
  );
}
