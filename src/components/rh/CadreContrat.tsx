"use client";

import React, { useMemo, useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import { CadreReglage, Ligne, Rangee, AIDE, type EtatCadre } from "@/components/reservations/CadreReglage";
import { ATTENTION, CHAMP, MUTED, messageEtat } from "@/components/ui/charte";
import { erreursContrat, valeursContrat, type SaisieContrat } from "@/lib/rh/completude";

/**
 * Le contrat actif d'une personne, dans son cadre, avec son bouton « Enregistrer » (26/12/2026). Avant, les heures,
 * les dates et l'emploi ne se saisissaient nulle part : la fenêtre qui les portait n'était ouverte par aucun bouton,
 * et une personne ajoutée dans l'appli restait sans contrat.
 * La base réserve l'écriture des contrats et la lecture du salaire aux administrateurs : un responsable lit, sans salaire.
 */
export type ContratFiche = {
  id: string; type: string; date_debut: string; date_fin: string | null; date_fin_essai: string | null;
  remuneration: number; emploi: string | null; qualification: string | null;
  heures_semaine: number; jours_semaine: number | null; mesure_temps?: string | null; actif: boolean;
};

const TYPES: [string, string][] = [["apprenti", "Apprenti"], ["CDD", "CDD"], ["CDI", "CDI"], ["extra", "Extra"], ["interim", "Intérim"], ["stagiaire", "Stagiaire"], ["TNS", "TNS (gérant)"]];
const A_DUREE_LIMITEE = new Set(["CDD", "extra", "interim", "apprenti", "stagiaire"]);

const saisieDe = (c: ContratFiche | null, admin: boolean): SaisieContrat => ({
  type: c?.type ?? "CDI", date_debut: c?.date_debut ?? "", date_fin: c?.date_fin ?? "", date_fin_essai: c?.date_fin_essai ?? "",
  heures_semaine: c ? String(c.heures_semaine ?? "") : "", jours_semaine: String(c?.jours_semaine ?? 5),
  mesure_temps: c?.mesure_temps === "forfait_jour" ? "forfait_jour" : "heures",
  emploi: c?.emploi ?? "", qualification: c?.qualification ?? "",
  remuneration: c && admin ? String(c.remuneration ?? "") : "",
});

const fr = (d: string | null | undefined) => (d ? `${d.slice(8, 10)}/${d.slice(5, 7)}/${d.slice(0, 4)}` : "non renseignée");
const etroit = { ...CHAMP, width: 110 } as const;
const moyen = { ...CHAMP, width: 170, maxWidth: "100%" } as const;
const largeChamp = { ...CHAMP, width: 280, maxWidth: "100%" } as const;

export function CadreContrat({ employeId, contrat, admin, onEnregistre }: {
  employeId: string;
  /** Le contrat actif, ou rien */
  contrat: ContratFiche | null;
  admin: boolean;
  /** Après un enregistrement réussi : la fiche relit ses contrats */
  onEnregistre: () => Promise<void> | void;
}) {
  const depart = useMemo(() => saisieDe(contrat, admin), [contrat, admin]);
  const [s, setS] = useState<SaisieContrat>(depart);
  const [vu, setVu] = useState(depart);
  const [etat, setEtat] = useState<EtatCadre>({});
  // Le contrat relu après un enregistrement (ou une autre fiche) remplace la saisie
  if (vu !== depart) { setVu(depart); setS(depart); }

  const modifie = (Object.keys(s) as (keyof SaisieContrat)[]).some((k) => s[k] !== depart[k]);
  const poser = (k: keyof SaisieContrat) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => { setS((x) => ({ ...x, [k]: e.target.value })); setEtat({}); };
  const forfait = s.mesure_temps === "forfait_jour";

  const enregistrer = async () => {
    const erreurs = erreursContrat(s);
    if (!contrat && s.remuneration.trim() === "") erreurs.push("Le salaire brut mensuel est obligatoire pour créer le contrat (0 pour un gérant non salarié).");
    if (erreurs.length) { setEtat({ erreur: erreurs.join(" ") }); return; }
    setEtat({ envoi: true });
    const valeurs: Record<string, unknown> = valeursContrat(s);
    if (s.remuneration.trim() !== "") valeurs.remuneration = Number(s.remuneration.replace(",", "."));
    const { error } = contrat
      ? await supabase.from("contrats").update(valeurs).eq("id", contrat.id)
      : await supabase.from("contrats").insert({ ...valeurs, employe_id: employeId, actif: true });
    if (error) { setEtat({ erreur: `L'enregistrement a échoué : ${error.message}` }); return; }
    await onEnregistre();
    setEtat({ ok: true });
  };

  if (!admin) {
    return (
      <CadreReglage id="contrat" titre="Contrat" sous="Seul un administrateur crée ou modifie un contrat.">
        {contrat ? (
          <>
            <Ligne libelle="Type et emploi"><span style={{ fontSize: 14 }}>{TYPES.find(([k]) => k === contrat.type)?.[1] ?? contrat.type}{contrat.emploi ? `, ${contrat.emploi}` : ""}</span></Ligne>
            <Ligne libelle="Temps de travail"><span style={{ fontSize: 14 }}>{contrat.mesure_temps === "forfait_jour" ? "Forfait jour" : `${contrat.heures_semaine} h par semaine`}, {contrat.jours_semaine ?? 5} jours</span></Ligne>
            <Ligne libelle="Dates"><span style={{ fontSize: 14 }}>Début : {fr(contrat.date_debut)}{contrat.date_fin ? `, fin : ${fr(contrat.date_fin)}` : ""}{contrat.date_fin_essai ? `, fin d'essai : ${fr(contrat.date_fin_essai)}` : ""}</span></Ligne>
          </>
        ) : <div style={{ padding: "0 16px 14px" }}><div style={messageEtat(ATTENTION)}>Aucun contrat actif sur cette fiche.</div></div>}
      </CadreReglage>
    );
  }

  return (
    <CadreReglage id="contrat" titre="Contrat" modifie={modifie} etat={etat} enregistrer={enregistrer} annuler={() => { setS(depart); setEtat({}); }}
      sous={contrat ? "Le contrat actif. Il sert au compteur d'heures du planning, à la paie, à la masse salariale et aux échéances." : "Aucun contrat actif : remplissez ce cadre pour le créer."}>
      {!contrat && <div style={{ padding: "0 16px 14px" }}><div style={messageEtat(ATTENTION)}>Sans contrat, le planning et la paie comptent un CDI à 35 heures par défaut.</div></div>}
      <Ligne libelle="Type de contrat">
        <select aria-label="Type de contrat" style={moyen} value={s.type} onChange={poser("type")}>{TYPES.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
      </Ligne>
      <Ligne libelle="Temps de travail" aide="Au forfait jour, il n'y a ni compteur d'heures ni heures supplémentaires.">
        <Rangee>
          <select aria-label="Mesure du temps" style={moyen} value={s.mesure_temps} onChange={poser("mesure_temps")}>
            <option value="heures">En heures</option>
            <option value="forfait_jour">Forfait jour</option>
          </select>
          {!forfait && <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13, color: MUTED }}><input aria-label="Heures par semaine" inputMode="decimal" style={etroit} value={s.heures_semaine} onChange={poser("heures_semaine")} placeholder="35" /> h par semaine</label>}
          <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13, color: MUTED }}><input aria-label="Jours par semaine" inputMode="numeric" style={{ ...etroit, width: 70 }} value={s.jours_semaine} onChange={poser("jours_semaine")} /> jours</label>
        </Rangee>
      </Ligne>
      <Ligne libelle="Date de début">
        <input aria-label="Date de début" type="date" style={moyen} value={s.date_debut} onChange={poser("date_debut")} />
      </Ligne>
      <Ligne libelle="Date de fin" aide={A_DUREE_LIMITEE.has(s.type) ? "Elle est rappelée sur la page Équipe trente jours avant." : "À laisser vide pour un CDI."}>
        <input aria-label="Date de fin" type="date" style={moyen} value={s.date_fin} onChange={poser("date_fin")} />
      </Ligne>
      <Ligne libelle="Fin de la période d'essai" aide="Dernier jour de l'essai, renouvellement compris. Vide, un CDI est estimé à deux mois.">
        <input aria-label="Fin de la période d'essai" type="date" style={moyen} value={s.date_fin_essai} onChange={poser("date_fin_essai")} />
      </Ligne>
      <Ligne libelle="Emploi" aide="L'intitulé qui figure au registre du personnel et dans l'export de paie.">
        <input aria-label="Emploi" style={largeChamp} value={s.emploi} onChange={poser("emploi")} placeholder="Pizzaiolo, serveur…" />
      </Ligne>
      <Ligne libelle="Qualification" aide="Niveau et échelon de la convention, pour le registre du personnel.">
        <input aria-label="Qualification" style={largeChamp} value={s.qualification} onChange={poser("qualification")} placeholder="Niveau II, échelon 1" />
      </Ligne>
      <Ligne libelle="Salaire brut mensuel" aide="Visible des administrateurs seulement.">
        <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13, color: MUTED }}><input aria-label="Salaire brut mensuel" inputMode="decimal" style={{ ...etroit, width: 130 }} value={s.remuneration} onChange={poser("remuneration")} /> € par mois</label>
      </Ligne>
      {contrat && <div style={{ ...AIDE, padding: "0 16px 12px" }}>Un changement d&apos;heures, de salaire ou d&apos;emploi se fait par un avenant signé : ce cadre ne le rédige pas, il tient l&apos;appli à jour.</div>}
    </CadreReglage>
  );
}
