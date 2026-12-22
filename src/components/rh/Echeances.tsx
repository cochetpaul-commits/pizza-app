"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import { ATTENTION, CADRE, INFO, INTERTITRE, MAUVAIS, MUTED, SOMBRE, BORD_LIGNE, pastille } from "@/components/ui/charte";
import { echeances, type ContratEcheance, type EmployeEcheance } from "@/lib/rh/echeances";

const COULEUR = { depassee: MAUVAIS, proche: ATTENTION, a_venir: INFO } as const;

/** Échéances RH de l'établissement dans les 30 jours : fin d'essai, fin de CDD, visite médicale. Rien à afficher : le bloc disparaît. */
export function Echeances({ employes }: { employes: EmployeEcheance[] }) {
  const router = useRouter();
  const [contrats, setContrats] = useState<ContratEcheance[]>([]);
  const ids = useMemo(() => employes.filter((e) => e.actif !== false).map((e) => e.id), [employes]);
  const cle = ids.join(",");

  useEffect(() => {
    let annule = false;
    if (ids.length === 0) return;
    void supabase.from("contrats").select("employe_id, type, date_debut, date_fin, date_fin_essai, actif").in("employe_id", ids).eq("actif", true)
      .then(({ data }) => { if (!annule) setContrats((data ?? []) as ContratEcheance[]); });
    return () => { annule = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cle]);

  const liste = useMemo(() => echeances(employes, contrats, new Date().toLocaleDateString("fr-CA", { timeZone: "Europe/Paris" })), [employes, contrats]);
  if (liste.length === 0) return null;

  return (
    <div style={{ ...CADRE, overflow: "hidden", marginBottom: 16 }}>
      <div style={{ ...INTERTITRE, padding: "12px 16px 8px" }}>Échéances à 30 jours · {liste.length}</div>
      {liste.map((x, i) => (
        <button key={`${x.employe_id}-${x.type}`} type="button" className="barre-sous-categorie" onClick={() => router.push(`/rh/employe/${x.employe_id}`)}
          style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", width: "100%", boxSizing: "border-box", padding: "10px 16px 10px 20px", border: "none", borderTop: i ? `1px solid ${BORD_LIGNE}` : `1px solid ${BORD_LIGNE}`, background: "#fff", boxShadow: `inset 6px 0 0 ${COULEUR[x.urgence]}`, fontFamily: "inherit", color: SOMBRE, textAlign: "left", cursor: "pointer" }}>
          <span style={{ fontSize: 14, fontWeight: 600, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{x.nom}</span>
          <span style={pastille(COULEUR[x.urgence])}>{x.libelle}</span>
          <span style={{ fontSize: 13, color: MUTED, marginLeft: "auto", textAlign: "right" }}>
            {x.date.slice(8, 10)}/{x.date.slice(5, 7)} · {x.jours < 0 ? `dépassée de ${-x.jours} j` : x.jours === 0 ? "aujourd'hui" : `dans ${x.jours} j`}{x.estimee ? " · estimée" : ""}
          </span>
        </button>
      ))}
    </div>
  );
}
