"use client";

import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import { BON, BORD, MAUVAIS, MUTED, filtre } from "@/components/ui/charte";
import { normaliserGerees } from "@/lib/planning/equipesGerees";

/**
 * Sur la fiche d'un responsable, réservé aux administrateurs : les équipes dont cette personne peut modifier
 * le planning, valider les services et traiter les absences. Aucune équipe cochée = toutes, comme avant.
 */
export function EquipesGereesFiche({ empId, etabIds }: { empId: string; etabIds: string[] }) {
  const [equipes, setEquipes] = useState<string[]>([]);
  const [gerees, setGerees] = useState<string[] | null>(null);
  const [pret, setPret] = useState(false);
  const [message, setMessage] = useState<{ texte: string; erreur: boolean } | null>(null);
  const cle = etabIds.join(",");

  useEffect(() => {
    (async () => {
      const ids = cle ? cle.split(",") : [];
      const [{ data: fiche }, { data: liste }] = await Promise.all([
        supabase.from("employes").select("equipes_gerees").eq("id", empId).maybeSingle(),
        ids.length ? supabase.from("equipes").select("nom, actif").in("etablissement_id", ids) : Promise.resolve({ data: [] as { nom: string; actif: boolean | null }[] }),
      ]);
      const actuelles = normaliserGerees((fiche as { equipes_gerees?: unknown } | null)?.equipes_gerees);
      const noms = [...new Set([...((liste ?? []) as { nom: string; actif: boolean | null }[]).filter((e) => e.actif !== false).map((e) => e.nom), ...(actuelles ?? [])])].sort((a, b) => a.localeCompare(b, "fr"));
      setEquipes(noms); setGerees(actuelles); setPret(true);
    })();
  }, [empId, cle]);

  const basculer = async (nom: string) => {
    const suite = normaliserGerees(gerees?.includes(nom) ? gerees.filter((n) => n !== nom) : [...(gerees ?? []), nom]);
    const avant = gerees;
    setGerees(suite); setMessage(null);
    const { error } = await supabase.from("employes").update({ equipes_gerees: suite }).eq("id", empId);
    if (error) { setGerees(avant); setMessage({ texte: "Les équipes gérées n'ont pas pu être enregistrées.", erreur: true }); }
    else setMessage({ texte: suite ? "Équipes gérées enregistrées." : "Plus de limite : cette personne gère toutes les équipes.", erreur: false });
  };

  if (!pret || equipes.length === 0) return null;
  return (
    <div style={{ borderTop: `1px solid ${BORD}`, marginTop: 10, paddingTop: 10, marginBottom: 8 }}>
      <div style={{ fontSize: 11, fontWeight: 700, color: "#6f6a61", marginBottom: 6 }}>Équipes gérées au planning</div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
        {equipes.map((nom) => (
          <button key={nom} type="button" aria-pressed={!!gerees?.includes(nom)} onClick={() => void basculer(nom)} style={filtre(!!gerees?.includes(nom))}>{nom}</button>
        ))}
      </div>
      <div style={{ fontSize: 10.5, color: MUTED, marginTop: 6, lineHeight: 1.45 }}>
        {gerees ? `Peut modifier le planning, valider les services et traiter les absences de : ${gerees.join(", ")}. Les autres équipes sont en lecture seule.` : "Aucune équipe choisie : cette personne gère toutes les équipes de ses établissements."}
      </div>
      {message && <div role={message.erreur ? "alert" : "status"} style={{ fontSize: 11, fontWeight: 600, color: message.erreur ? MAUVAIS : BON, marginTop: 4 }}>{message.texte}</div>}
    </div>
  );
}
