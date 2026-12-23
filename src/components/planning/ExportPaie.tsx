"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { fetchApi, openApiFile } from "@/lib/fetchApi";
import { useBureau } from "@/hooks/useBureau";
import { useReglageNomme } from "@/hooks/useReglageDemande";
import { useEtablissement } from "@/lib/EtablissementContext";
import { Tuile } from "@/components/ui/Tuile";
import { ACCENT, ATTENTION, BON, BORD, BTN, CADRE, CHAMP, INTERTITRE, MAUVAIS, MUTED, SOMBRE, TD, TH, filtre, h1, pastille } from "@/components/ui/charte";
import { TYPES_ABSENCE } from "@/lib/planning/absences";
import { bornesMois, valeurSilae, type VariablesPaie } from "@/lib/planning/exportPaie";
import { moisEntier } from "@/lib/planning/paiePourboires";
import type { DonneesPourboires } from "@/components/pourboires/PourboiresMois";
import Link from "next/link";
import { ReposCompensateurs } from "@/components/planning/ReposCompensateurs";

/**
 * Paie (18/12/2026) : les variables de la période par personne et le fichier SILAE, au format de celui de Combo.
 * Combo n'est plus lu tout seul : « Mettre à jour depuis Combo » recopie ses services et ses absences sur la période, pour comparer les exports.
 */
type Donnees = { du: string; au: string; semaines: { lundi: string; dimanche: string }[]; codes: Record<string, string>; variables: VariablesPaie[]; csv: string; etablissement: string; horsSynthese?: string[]; rapide?: boolean };
const fr = (j: string) => `${j.slice(8, 10)}/${j.slice(5, 7)}/${j.slice(0, 4)}`;
const h = (n: number) => (n > 0.004 ? `${valeurSilae(n).replace(".", ",")} h` : "—");
const eur = (n: number) => n.toLocaleString("fr-FR", { style: "currency", currency: "EUR" });
type Onglet = "heures" | "absences" | "autres" | "repos" | "pourboires";
const ONGLETS: [Onglet, string][] = [["heures", "Heures travaillées"], ["absences", "Absences"], ["autres", "Autres éléments"], ["repos", "Repos compensateurs"], ["pourboires", "Pourboires"]];
const moisDe = (decalage: number) => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + decalage); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };

export function ExportPaie() {
  const bureau = useBureau();
  const { current: etab } = useEtablissement();
  const [periode, setPeriode] = useState(() => bornesMois(moisDe(0)));
  const [donnees, setDonnees] = useState<Donnees | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [codes, setCodes] = useState<Record<string, string> | null>(null);
  const [onglet, setOnglet] = useState<Onglet>("heures");
  // Pourboires du mois : les mêmes parts que l'écran Pourboires, seulement quand la période est un mois entier
  const [pourboires, setPourboires] = useState<{ mois: string; d: DonneesPourboires | null } | null>(null);
  const mois = moisEntier(periode.debut, periode.fin);
  useEffect(() => {
    if (!etab?.id || !mois) return;
    let actif = true;
    (async () => {
      const r = await fetchApi(`/api/pourboires?mois=${mois}`);
      const j = r.ok ? ((await r.json().catch(() => null)) as DonneesPourboires | null) : null;
      if (actif) setPourboires({ mois, d: j });
    })();
    return () => { actif = false; };
  }, [etab?.id, mois]);

  const charger = useCallback(async () => {
    if (!etab?.id || !periode.debut || !periode.fin) return;
    const r = await fetchApi(`/api/rh/export-paie?du=${periode.debut}&au=${periode.fin}`);
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setDonnees(null); setErreur(j.error ?? "Les variables de paie n'ont pas pu être calculées."); return; }
    setErreur(null); setDonnees(j as Donnees);
  }, [etab?.id, periode.debut, periode.fin]);
  useEffect(() => { (async () => { await charger(); })(); }, [charger]);

  // Paramètres (23/12/2026) : ?reglage=codes fait défiler jusqu'aux codes d'absence SILAE, une seule fois, quand le cadre est affiché
  const codesDemandes = useReglageNomme() === "codes";
  const codesMontres = useRef(false);
  const cadreCodesAffiche = !!etab?.id && !!donnees;
  useEffect(() => {
    if (!codesDemandes || !cadreCodesAffiche || codesMontres.current) return;
    const cadre = document.getElementById("reglage-codes");
    if (!cadre) return;
    codesMontres.current = true;
    cadre.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [codesDemandes, cadreCodesAffiche]);

  const depuisCombo = async () => {
    setOccupe(true); setInfo(null);
    const r = await fetchApi("/api/rh/export-paie", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ du: periode.debut, au: periode.fin }) });
    const j = await r.json().catch(() => ({}));
    if (r.ok) { setInfo(`Combo recopié : ${j.inseres ?? 0} service${(j.inseres ?? 0) > 1 ? "s" : ""} ajouté${(j.inseres ?? 0) > 1 ? "s" : ""}, ${j.misAJour ?? 0} corrigé${(j.misAJour ?? 0) > 1 ? "s" : ""}, ${j.retires ?? 0} retiré${(j.retires ?? 0) > 1 ? "s" : ""}.${j.sansFiche?.length ? ` Sans fiche dans l'appli : ${j.sansFiche.join(", ")}.` : ""}`); await charger(); }
    else setErreur(j.error ?? "Combo n'a pas pu être recopié.");
    setOccupe(false);
  };
  const telecharger = () => {
    if (!donnees) return;
    const url = URL.createObjectURL(new Blob([donnees.csv], { type: "text/csv;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url; a.download = `${donnees.etablissement || "export"} - ${fr(donnees.du).replace(/\//g, "-")} - ${fr(donnees.au).replace(/\//g, "-")} - export Silae.csv`;
    document.body.appendChild(a); a.click(); a.remove(); URL.revokeObjectURL(url);
  };
  const enregistrerCodes = async () => {
    if (!codes) return;
    setOccupe(true);
    const r = await fetchApi("/api/rh/export-paie", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ codes }) });
    if (r.ok) { setCodes(null); setInfo("Codes d'absence enregistrés."); await charger(); } else setErreur("Les codes n'ont pas pu être enregistrés.");
    setOccupe(false);
  };

  if (!etab?.id) return <div style={{ padding: 40, textAlign: "center", color: MUTED }}>Choisis un établissement pour préparer la paie.</div>;
  const v = donnees?.variables ?? [];
  const dansFichier = v.filter((x) => x.lignes.length > 0).length;
  const totalHeures = v.reduce((t, x) => t + x.heures, 0), totalHs = v.reduce((t, x) => t + x.hs10 + x.hs20 + (x.hs25 ?? 0) + x.hs50, 0), totalManque = v.reduce((t, x) => t + x.manquantes, 0);
  const aVerifier = v.filter((x) => x.points.length > 0).length;
  const raccourci = (libelle: string, mois: string) => { const b = bornesMois(mois); const actif = b.debut === periode.debut && b.fin === periode.fin; return <button key={libelle} type="button" onClick={() => setPeriode(b)} style={{ ...BTN, borderColor: actif ? ACCENT : BORD, background: actif ? "#f5e9e2" : "#fff" }}>{libelle}</button>; };
  const absences = (x: VariablesPaie) => x.absences.map((a) => `${a.libelle} ${valeurSilae(a.valeur).replace(".", ",")} ${a.unite === "jours" ? "j" : "h"}`).join(" · ");
  const points = (x: VariablesPaie) => x.points.length > 0 && <div style={{ fontSize: 12, color: ATTENTION, marginTop: 4, lineHeight: 1.45 }}>{x.points.map((p) => <div key={p}>{p}</div>)}</div>;
  const rapide = !!donnees?.rapide;
  const lignesAbsences = v.flatMap((x) => x.absences.map((a) => ({ x, a })));
  const nb = (n: number | undefined) => (n ? String(n) : "—");
  const autres = (x: VariablesPaie): [string, string, string][] => [
    ["Repas en nature", `${nb(x.repasNature.AN)}${x.repasEstimes ? " *" : ""}`, ""], ["Indemnité repas", nb(x.repasNature.IR), ""], ["Titres restaurant", nb(x.repasNature.TR), ""], ["Prime panier", nb(x.repasNature.PP), ""],
    ["Heures de nuit", h(x.nuit), ""], ["Dimanches", nb(x.dimanches.length), x.dimanches.map(fr).join(", ")], ["Fériés travaillés", nb((x.feries ?? []).length), (x.feries ?? []).map(fr).join(", ")],
  ];
  const pb = mois && pourboires?.mois === mois ? pourboires.d : null;
  const partsPb = pb ? [...pb.lignes].sort((a, b) => `${a.prenom} ${a.nom}`.localeCompare(`${b.prenom} ${b.nom}`, "fr")) : [];
  const etat = (x: VariablesPaie) => <span style={pastille(x.lignes.length ? (x.points.length ? ATTENTION : BON) : MUTED)}>{x.lignes.length ? (x.points.length ? "À vérifier" : "Prêt") : "Hors fichier"}</span>;
  const edition = codes ?? donnees?.codes ?? {};

  return (
    <div style={{ maxWidth: 1100, margin: "0 auto", padding: bureau ? "18px 28px 60px" : "12px 14px 60px" }}>
      <h1 style={h1(bureau)}>Paie</h1>
      <div style={{ color: MUTED, fontSize: 13, marginTop: 4 }}>Les heures, repas et absences de la période, et le fichier à envoyer au cabinet pour SILAE.</div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", marginTop: 16 }}>
        {raccourci("Mois en cours", moisDe(0))}
        {raccourci("Mois précédent", moisDe(-1))}
        <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, color: MUTED }}>Du<input type="date" aria-label="Début de la période" value={periode.debut} onChange={(e) => e.target.value && setPeriode((p) => ({ ...p, debut: e.target.value }))} style={{ ...CHAMP, width: 150 }} /></label>
        <label style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, color: MUTED }}>au<input type="date" aria-label="Fin de la période" value={periode.fin} onChange={(e) => e.target.value && setPeriode((p) => ({ ...p, fin: e.target.value }))} style={{ ...CHAMP, width: 150 }} /></label>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: bureau ? "repeat(4, 1fr)" : "repeat(2, 1fr)", gap: 10, marginTop: 14 }}>
        <Tuile libelle="Heures travaillées" valeur={h(totalHeures)} couleur={SOMBRE} />
        <Tuile libelle="Heures supplémentaires" valeur={h(totalHs)} couleur={SOMBRE} />
        <Tuile libelle="Heures manquantes" valeur={h(totalManque)} couleur={totalManque > 0.004 ? ATTENTION : SOMBRE} />
        <Tuile libelle="À vérifier" valeur={String(aVerifier)} couleur={aVerifier ? ATTENTION : BON} />
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 14 }}>
        <button type="button" onClick={telecharger} disabled={!dansFichier} style={{ ...BTN, background: ACCENT, borderColor: ACCENT, color: "#fff", fontWeight: 700, opacity: dansFichier ? 1 : 0.5 }}>Télécharger le fichier SILAE</button>
        <button type="button" disabled={!v.length} onClick={() => void openApiFile(`/api/rh/export-paie?du=${periode.debut}&au=${periode.fin}&format=xlsx`, { telecharger: true })} style={{ ...BTN, opacity: v.length ? 1 : 0.5 }}>Export comptable (Excel)</button>
        <button type="button" disabled={!v.length} onClick={() => void openApiFile(`/api/rh/export-paie?du=${periode.debut}&au=${periode.fin}&format=nuit`, { telecharger: true })} style={{ ...BTN, opacity: v.length ? 1 : 0.5 }}>Nuit et dimanches (Excel)</button>
        <button type="button" onClick={depuisCombo} disabled={occupe} style={{ ...BTN, opacity: occupe ? 0.6 : 1 }}>{occupe ? "Un instant…" : "Mettre à jour depuis Combo"}</button>
      </div>
      {erreur && <div role="alert" style={{ ...CADRE, marginTop: 12, padding: "10px 14px", color: MAUVAIS, fontSize: 13 }}>{erreur}</div>}
      {info && <div role="status" style={{ ...CADRE, marginTop: 12, padding: "10px 14px", color: BON, fontSize: 13 }}>{info}</div>}

      {donnees && (
        <div style={{ color: MUTED, fontSize: 12.5, marginTop: 12, lineHeight: 1.5 }}>
          {donnees.semaines.length
            ? <>Heures supplémentaires et heures manquantes : calculées sur {donnees.semaines.length > 1 ? `les ${donnees.semaines.length} semaines entières` : "la semaine entière"} qui se {donnees.semaines.length > 1 ? "terminent" : "termine"} dans la période (du lundi {fr(donnees.semaines[0].lundi)} au dimanche {fr(donnees.semaines[donnees.semaines.length - 1].dimanche)}), comme dans Combo.</>
            : <>Aucune semaine ne se termine dans cette période : pas d&apos;heures supplémentaires ni d&apos;heures manquantes calculées.</>}
          {" "}{dansFichier} personne{dansFichier > 1 ? "s" : ""} sur {v.length} dans le fichier.{donnees.horsSynthese?.length ? ` L'export comptable ne range pas dans sa synthèse : ${donnees.horsSynthese.join(", ")}.` : ""}
        </div>
      )}

      {!donnees && !erreur && <div style={{ padding: 40, textAlign: "center", color: MUTED }}>Calcul en cours…</div>}
      {donnees && v.length === 0 && <div style={{ ...CADRE, marginTop: 14, padding: 28, textAlign: "center", color: MUTED }}>Aucun service ni absence sur cette période. Pour comparer avec Combo, utilise « Mettre à jour depuis Combo ».</div>}

      {donnees && v.length > 0 && (
        <div role="tablist" aria-label="Rubriques de la paie" style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 16 }}>
          {ONGLETS.map(([cle, libelle]) => <button key={cle} type="button" role="tab" aria-selected={onglet === cle} onClick={() => setOnglet(cle)} style={filtre(onglet === cle)}>{libelle}</button>)}
        </div>
      )}

      {v.length > 0 && onglet === "heures" && bureau && (
        <div style={{ ...CADRE, marginTop: 14, overflowX: "auto" }}>
          <table style={{ width: "100%", minWidth: 640, borderCollapse: "collapse" }}>
            <thead><tr>{["Personne", "Heures", "Jours", "Repas", ...(rapide ? ["HS 25 %"] : ["HS 10 %", "HS 20 %"]), "HS 50 %", "Manquantes", "Nuit", "Dim.", ""].map((t, i) => <th key={i} style={{ ...TH, textAlign: i === 0 || t === "" ? "left" : "right" }}>{t}</th>)}</tr></thead>
            <tbody>
              {v.map((x) => (
                <tr key={x.employe_id}>
                  <td style={{ ...TD, maxWidth: 380 }}>
                    <div style={{ fontWeight: 700 }}>{x.nom} <span style={{ color: MUTED, fontWeight: 400, fontSize: 12 }}>{x.matricule ?? "sans matricule"}</span></div>
                    {x.absences.length > 0 && <div style={{ fontSize: 12, color: MUTED, marginTop: 2 }}>{absences(x)}</div>}
                    {points(x)}
                  </td>
                  <td style={{ ...TD, textAlign: "right", fontWeight: 700, whiteSpace: "nowrap" }}>{h(x.heures)}</td>
                  <td style={{ ...TD, textAlign: "right" }}>{x.jours || "—"}</td>
                  <td style={{ ...TD, textAlign: "right" }}>{x.repas || "—"}{x.repasEstimes ? " *" : ""}</td>
                  {rapide ? <td style={{ ...TD, textAlign: "right" }}>{h(x.hs25 ?? 0)}</td> : <><td style={{ ...TD, textAlign: "right" }}>{h(x.hs10)}</td><td style={{ ...TD, textAlign: "right" }}>{h(x.hs20)}</td></>}
                  <td style={{ ...TD, textAlign: "right" }}>{h(x.hs50)}</td>
                  <td style={{ ...TD, textAlign: "right", color: x.manquantes > 0.004 ? ATTENTION : undefined }}>{h(x.manquantes)}</td>
                  <td style={{ ...TD, textAlign: "right" }}>{h(x.nuit)}</td>
                  <td style={{ ...TD, textAlign: "right" }} title={x.dimanches.map(fr).join(", ")}>{x.dimanches.length || "—"}</td>
                  <td style={TD}>{etat(x)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {v.length > 0 && onglet === "heures" && !bureau && (
        <div style={{ display: "grid", gap: 10, marginTop: 14 }}>
          {v.map((x) => (
            <div key={x.employe_id} style={{ ...CADRE, padding: "12px 14px" }}>
              <div style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "flex-start" }}>
                <div style={{ minWidth: 0 }}><div style={{ fontWeight: 700 }}>{x.nom}</div><div style={{ color: MUTED, fontSize: 12 }}>{x.matricule ?? "sans matricule"}</div></div>
                {etat(x)}
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: "8px 10px", marginTop: 10, fontSize: 13 }}>
                {([["Heures", h(x.heures)], ["Jours", x.jours || "—"], ["Repas", `${x.repas || "—"}${x.repasEstimes ? " *" : ""}`], ...(rapide ? [["HS 25 %", h(x.hs25 ?? 0)]] : [["HS 10 %", h(x.hs10)], ["HS 20 %", h(x.hs20)]]) as [string, string][], ["HS 50 %", h(x.hs50)], ["Manquantes", h(x.manquantes)], ["Nuit", h(x.nuit)], ["Dimanches", x.dimanches.length || "—"]] as [string, string | number][]).map(([l, val]) => (
                  <div key={l}><div style={{ ...INTERTITRE, fontSize: 10 }}>{l}</div><div style={{ fontWeight: 700, marginTop: 2 }}>{val}</div></div>
                ))}
              </div>
              {x.absences.length > 0 && <div style={{ fontSize: 12, color: MUTED, marginTop: 8 }}>{absences(x)}</div>}
              {points(x)}
            </div>
          ))}
        </div>
      )}
      {v.length > 0 && onglet === "absences" && (lignesAbsences.length === 0
        ? <div style={{ ...CADRE, marginTop: 14, padding: 24, textAlign: "center", color: MUTED }}>Aucune absence validée sur cette période.</div>
        : bureau ? (
          <div style={{ ...CADRE, marginTop: 14, overflowX: "auto" }}>
            <table style={{ width: "100%", minWidth: 640, borderCollapse: "collapse" }}>
              <thead><tr>{["Personne", "Motif", "Du", "Au", "Valeur", "Code SILAE"].map((t, i) => <th key={t} style={{ ...TH, textAlign: i === 4 ? "right" : "left" }}>{t}</th>)}</tr></thead>
              <tbody>
                {lignesAbsences.map(({ x, a }, i) => (
                  <tr key={i}>
                    <td style={{ ...TD, fontWeight: 700 }}>{x.nom}</td>
                    <td style={TD}>{a.libelle}</td>
                    <td style={TD}>{fr(a.du)}</td>
                    <td style={TD}>{fr(a.au)}</td>
                    <td style={{ ...TD, textAlign: "right", whiteSpace: "nowrap" }}>{valeurSilae(a.valeur).replace(".", ",")} {a.unite === "jours" ? "j" : "h"}</td>
                    <td style={TD}>{a.code ?? <span style={pastille(ATTENTION)}>Pas de code</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div style={{ display: "grid", gap: 10, marginTop: 14 }}>
            {v.filter((x) => x.absences.length > 0).map((x) => (
              <div key={x.employe_id} style={{ ...CADRE, padding: "12px 14px" }}>
                <div style={{ fontWeight: 700 }}>{x.nom}</div>
                {x.absences.map((a, i) => (
                  <div key={i} style={{ display: "flex", justifyContent: "space-between", gap: 10, fontSize: 13, marginTop: 8 }}>
                    <div style={{ minWidth: 0 }}><div>{a.libelle}</div><div style={{ color: MUTED, fontSize: 12 }}>{a.du === a.au ? fr(a.du) : `${fr(a.du)} au ${fr(a.au)}`} · {a.code ?? "pas de code SILAE"}</div></div>
                    <div style={{ fontWeight: 700, whiteSpace: "nowrap" }}>{valeurSilae(a.valeur).replace(".", ",")} {a.unite === "jours" ? "j" : "h"}</div>
                  </div>
                ))}
              </div>
            ))}
          </div>
        ))}

      {v.length > 0 && onglet === "autres" && bureau && (
        <div style={{ ...CADRE, marginTop: 14, overflowX: "auto" }}>
          <table style={{ width: "100%", minWidth: 640, borderCollapse: "collapse" }}>
            <thead><tr>{["Personne", "Repas en nature", "Indemnité repas", "Titres restaurant", "Prime panier", "Heures de nuit", "Dimanches", "Fériés travaillés"].map((t, i) => <th key={t} style={{ ...TH, textAlign: i === 0 ? "left" : "right" }}>{t}</th>)}</tr></thead>
            <tbody>
              {v.map((x) => (
                <tr key={x.employe_id}>
                  <td style={{ ...TD, fontWeight: 700 }}>{x.nom}</td>
                  {autres(x).map(([l, val, titre]) => <td key={l} style={{ ...TD, textAlign: "right" }} title={titre || undefined}>{val}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {v.length > 0 && onglet === "autres" && !bureau && (
        <div style={{ display: "grid", gap: 10, marginTop: 14 }}>
          {v.map((x) => (
            <div key={x.employe_id} style={{ ...CADRE, padding: "12px 14px" }}>
              <div style={{ fontWeight: 700 }}>{x.nom}</div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(2, 1fr)", gap: "8px 10px", marginTop: 10, fontSize: 13 }}>
                {autres(x).map(([l, val]) => <div key={l}><div style={{ ...INTERTITRE, fontSize: 10 }}>{l}</div><div style={{ fontWeight: 700, marginTop: 2 }}>{val}</div></div>)}
              </div>
            </div>
          ))}
        </div>
      )}
      {v.length > 0 && onglet === "autres" && <div style={{ color: MUTED, fontSize: 12, marginTop: 8, lineHeight: 1.5 }}>Fériés travaillés : un service qui commence un jour férié.</div>}

      {donnees && v.length > 0 && onglet === "repos" && <ReposCompensateurs key={`${donnees.du}-${donnees.au}`} variables={v} du={donnees.du} au={donnees.au} rapide={rapide} onChange={charger} />}

      {v.length > 0 && onglet === "pourboires" && (!mois
        ? <div style={{ ...CADRE, marginTop: 14, padding: 24, textAlign: "center", color: MUTED }}>Les pourboires se répartissent par mois entier : choisis « Mois en cours » ou « Mois précédent ».</div>
        : !pb ? <div style={{ ...CADRE, marginTop: 14, padding: 24, textAlign: "center", color: MUTED }}>{pourboires?.mois === mois ? "Les pourboires du mois n'ont pas pu être lus." : "Calcul des pourboires…"}</div>
        : (
          <>
            <div style={{ display: "grid", gridTemplateColumns: bureau ? "repeat(4, 1fr)" : "repeat(2, 1fr)", gap: 10, marginTop: 14 }}>
              <Tuile libelle="Pot du mois" valeur={eur(pb.pot.total)} couleur={SOMBRE} />
              <Tuile libelle="Carte" valeur={eur(pb.pot.carte)} couleur={SOMBRE} />
              <Tuile libelle="Espèces" valeur={eur(pb.pot.especes)} couleur={SOMBRE} />
              <Tuile libelle="Valeur d'un jour" valeur={eur(pb.valeur_jour)} couleur={SOMBRE} />
            </div>
            {pb.avertissement && <div role="alert" style={{ ...CADRE, marginTop: 12, padding: "10px 14px", color: ATTENTION, fontSize: 13 }}>{pb.avertissement}</div>}
            {bureau ? (
              <div style={{ ...CADRE, marginTop: 14, overflowX: "auto" }}>
                <table style={{ width: "100%", minWidth: 640, borderCollapse: "collapse" }}>
                  <thead><tr>{["Personne", "Jours comptés", "Part du pot", "Ajustements", "Net à verser"].map((t, i) => <th key={t} style={{ ...TH, textAlign: i === 0 ? "left" : "right" }}>{t}</th>)}</tr></thead>
                  <tbody>
                    {partsPb.map((l) => (
                      <tr key={l.employe_id}>
                        <td style={TD}><span style={{ fontWeight: 700 }}>{l.prenom} {l.nom}</span>{l.exclu && <span style={{ ...pastille(MUTED), marginLeft: 8 }}>Non compté</span>}{l.ajustements.length > 0 && <div style={{ fontSize: 12, color: MUTED, marginTop: 2 }}>{l.ajustements.map((a) => a.motif).join(" · ")}</div>}</td>
                        <td style={{ ...TD, textAlign: "right" }}>{l.jours || "—"}</td>
                        <td style={{ ...TD, textAlign: "right" }}>{eur(l.part)}</td>
                        <td style={{ ...TD, textAlign: "right" }}>{l.ajustements.length ? eur(l.ajustements.reduce((t, a) => t + a.montant, 0)) : "—"}</td>
                        <td style={{ ...TD, textAlign: "right", fontWeight: 700 }}>{eur(l.net)}</td>
                      </tr>
                    ))}
                    <tr>
                      <td style={{ ...TD, fontWeight: 700 }}>Total</td>
                      <td style={{ ...TD, textAlign: "right", fontWeight: 700 }}>{pb.total_jours}</td>
                      <td style={{ ...TD, textAlign: "right", fontWeight: 700 }}>{eur(partsPb.reduce((t, l) => t + l.part, 0))}</td>
                      <td style={TD} />
                      <td style={{ ...TD, textAlign: "right", fontWeight: 700 }}>{eur(partsPb.reduce((t, l) => t + l.net, 0))}</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            ) : (
              <div style={{ display: "grid", gap: 10, marginTop: 14 }}>
                {partsPb.map((l) => (
                  <div key={l.employe_id} style={{ ...CADRE, padding: "12px 14px", display: "flex", justifyContent: "space-between", gap: 10, alignItems: "center" }}>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 700 }}>{l.prenom} {l.nom}</div>
                      <div style={{ color: MUTED, fontSize: 12, marginTop: 2 }}>{l.exclu ? "Non compté ce mois" : `${l.jours} jour${l.jours > 1 ? "s" : ""} · part ${eur(l.part)}`}{l.ajustements.length ? ` · ajustements ${eur(l.ajustements.reduce((t, a) => t + a.montant, 0))}` : ""}</div>
                    </div>
                    <div style={{ fontWeight: 700, whiteSpace: "nowrap" }}>{eur(l.net)}</div>
                  </div>
                ))}
              </div>
            )}
            <div style={{ color: MUTED, fontSize: 12.5, marginTop: 10, lineHeight: 1.5 }}>
              Mêmes parts que l&apos;écran Pourboires, pot arrêté au {fr(pb.a_jour)}. Elles partent dans la feuille « Pourboires » de l&apos;export comptable, pas dans le fichier SILAE. <Link href="/rh/pourboires" style={{ color: ACCENT, fontWeight: 700 }}>Régler la répartition</Link>
            </div>
          </>
        ))}

      {onglet === "heures" && v.some((x) => x.repasEstimes) && <div style={{ color: MUTED, fontSize: 12, marginTop: 8 }}>* Aucun repas saisi sur les services : un repas en avantage en nature compté par service, comme dans Combo.</div>}

      {donnees && (
        <div id="reglage-codes" style={{ ...CADRE, marginTop: 22, padding: bureau ? "16px 18px" : "14px", scrollMarginTop: 16 }}>
          <div style={INTERTITRE}>Codes d&apos;absence SILAE</div>
          <div style={{ color: MUTED, fontSize: 12.5, marginTop: 6, lineHeight: 1.5 }}>Une absence n&apos;entre dans le fichier que si son motif a un code. Seul le congé payé (AB-300) est repris de l&apos;export Combo : les autres codes sont à demander au cabinet.</div>
          <div style={{ display: "grid", gridTemplateColumns: bureau ? "repeat(auto-fill, minmax(280px, 1fr))" : "1fr", gap: "8px 16px", marginTop: 12 }}>
            {TYPES_ABSENCE.map((t) => (
              <label key={t.cle} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, fontSize: 13 }}>
                <span style={{ minWidth: 0 }}>{t.libelle}</span>
                <input aria-label={`Code SILAE : ${t.libelle}`} value={edition[t.cle] ?? ""} placeholder="pas de code" onChange={(e) => setCodes({ ...edition, [t.cle]: e.target.value })} style={{ ...CHAMP, width: 120, flexShrink: 0 }} />
              </label>
            ))}
          </div>
          {codes && <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
            <button type="button" onClick={enregistrerCodes} disabled={occupe} style={{ ...BTN, background: BON, borderColor: BON, color: "#fff", fontWeight: 700 }}>Enregistrer les codes</button>
            <button type="button" onClick={() => setCodes(null)} style={BTN}>Annuler</button>
          </div>}
        </div>
      )}
    </div>
  );
}
