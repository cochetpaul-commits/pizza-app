"use client";

import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { supabase } from "@/lib/supabaseClient";
import { useBureau } from "@/hooks/useBureau";
import { useEtablissement } from "@/lib/EtablissementContext";
import { Tuile } from "@/components/ui/Tuile";
import { ACCENT, ATTENTION, BON, BORD, BTN, CADRE, CHAMP, INTERTITRE, MAUVAIS, MUTED, SOMBRE, TD, TH, h1, pastille } from "@/components/ui/charte";
import { nomComplet } from "@/lib/planning/affichage";
import { loadEtabParam } from "@/lib/etabParams";
import { CLE_POINTEUSE, POINTEUSE_DEFAUT, serviceDe, normaliserPointeuse, LIBELLE_ETAT, dureeReelle, ecartPointe, etatControle, pointesParShift, reelPropose, reelValide, type EtatControle, type LignePointage, type Pointe, type Reel } from "@/lib/planning/controle";
import { ajouterJours, formatDuree, formatEcartMinutes, heuresNettes, hhmm, signatureValidation, type ShiftPlan } from "@/lib/planning/semaine";

/**
 * Contrôle du jour (18/12/2026) : une ligne par service, avec ce qui était prévu, ce qui a été pointé et les heures
 * réelles à retenir. Le responsable corrige, puis valide un service ou toute la sélection. « Pas venu ? » remplace
 * le service par une absence injustifiée.
 */
const SHIFT = "id, employe_id, poste_id, date, heure_debut, heure_fin, pause_minutes, note, statut, source, heures_reelles_debut, heures_reelles_fin, pause_reelle_minutes, pauses, repas, valide_par_nom, valide_le";
type Personne = { id: string; prenom: string; nom: string | null };
type Poste = { id: string; nom: string; couleur: string | null };
const paris = () => { const d = new Date(); return { jour: d.toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" }), heure: d.toLocaleTimeString("fr-FR", { timeZone: "Europe/Paris", hour: "2-digit", minute: "2-digit", hour12: false }).replace("h", ":").slice(0, 5) }; };
const jourLong = (j: string) => new Date(`${j}T12:00:00Z`).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });
const TON: Record<EtatControle, string> = { valide: BON, en_cours: "#2563EB", a_traiter: ATTENTION, a_venir: MUTED };

export function ControleJour() {
  const bureau = useBureau();
  const { current: etab } = useEtablissement();
  const etabId = etab?.id ?? null;
  const [jour, setJour] = useState(() => paris().jour);
  const [shifts, setShifts] = useState<ShiftPlan[] | null>(null);
  const [personnes, setPersonnes] = useState<Map<string, Personne>>(new Map());
  const [postes, setPostes] = useState<Map<string, Poste>>(new Map());
  const [pointes, setPointes] = useState<Map<string, Pointe>>(new Map());
  const [pointeuse, setPointeuse] = useState(POINTEUSE_DEFAUT);
  const [saisies, setSaisies] = useState<Record<string, Reel>>({});
  const [choisis, setChoisis] = useState<Set<string>>(new Set());
  const [pasVenu, setPasVenu] = useState<string | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);

  const charger = useCallback(async () => {
    if (!etabId) return;
    const { data, error } = await supabase.from("shifts").select(SHIFT).eq("etablissement_id", etabId).eq("date", jour).neq("statut", "brouillon").order("heure_debut");
    if (error) { setErreur("Les services du jour n'ont pas pu être lus."); setShifts([]); return; }
    const liste = (data ?? []) as unknown as ShiftPlan[];
    const ids = liste.map((s) => s.id);
    const [e, p, pt, reg] = await Promise.all([
      supabase.from("employes").select("id, prenom, nom").in("id", [...new Set(liste.map((s) => s.employe_id))]),
      supabase.from("postes").select("id, nom, couleur").eq("etablissement_id", etabId),
      ids.length ? supabase.from("pointages").select("shift_id, type, horodatage, commentaire").in("shift_id", ids) : Promise.resolve({ data: [] }),
      loadEtabParam<unknown>(etabId, CLE_POINTEUSE),
    ]);
    setPointeuse(normaliserPointeuse(reg));
    setPersonnes(new Map(((e.data ?? []) as Personne[]).map((x) => [x.id, x])));
    setPostes(new Map(((p.data ?? []) as Poste[]).map((x) => [x.id, x])));
    setPointes(pointesParShift((pt.data ?? []) as LignePointage[]));
    setShifts(liste); setSaisies({}); setChoisis(new Set()); setPasVenu(null);
  }, [etabId, jour]);
  useEffect(() => { (async () => { await charger(); })(); }, [charger]);

  const maintenant = paris();
  const service = (l: { s: ShiftPlan }) => serviceDe(l.s.heure_debut, pointeuse.debutSoir);
  const lignes = useMemo(() => (shifts ?? []).map((s) => {
    const pointe = pointes.get(s.id);
    const propose = reelPropose(s, pointe, pointeuse);
    const reel = saisies[s.id] ?? propose;
    const p = personnes.get(s.employe_id);
    return { s, pointe, propose, reel, etat: etatControle(s, maintenant.jour, maintenant.heure), nom: p ? nomComplet(p.prenom, p.nom) : "Sans fiche", poste: s.poste_id ? postes.get(s.poste_id) ?? null : null };
  }).sort((a, b) => a.s.heure_debut.localeCompare(b.s.heure_debut) || a.nom.localeCompare(b.nom, "fr")), [shifts, pointes, pointeuse, saisies, personnes, postes, maintenant.jour, maintenant.heure]);
  const deuxServices = new Set(lignes.map(service)).size > 1;
  type L = (typeof lignes)[number];

  const validables = lignes.filter((l) => l.etat === "a_traiter" || l.etat === "en_cours");
  const selection = validables.filter((l) => choisis.has(l.s.id));
  const agir = async (f: () => PromiseLike<{ error: unknown }>, message: string) => {
    setOccupe(true); setErreur(null);
    const { error } = await f();
    if (error) setErreur(message); else await charger();
    setOccupe(false);
  };
  const valider = (cibles: L[]) => {
    const faux = cibles.find((l) => !reelValide(l.reel));
    if (faux) { setErreur(`Heures réelles à corriger pour ${faux.nom}.`); return; }
    void agir(async () => {
      for (const l of cibles) {
        const { error } = await supabase.from("shifts").update({ heures_reelles_debut: l.reel.debut, heures_reelles_fin: l.reel.fin, pause_reelle_minutes: l.reel.pause, statut: "validé" }).eq("id", l.s.id);
        if (error) return { error };
      }
      return { error: null };
    }, "La validation n'a pas pu être enregistrée.");
  };
  const devalider = (l: L) => void agir(() => supabase.from("shifts").update({ heures_reelles_debut: null, heures_reelles_fin: null, pause_reelle_minutes: null, statut: "publié" }).eq("id", l.s.id), "Le service n'a pas pu être dévalidé.");
  const absent = (l: L) => void agir(async () => {
    const { data } = await supabase.auth.getUser();
    const a = await supabase.from("absences").insert({ employe_id: l.s.employe_id, etablissement_id: etabId, type: "absence_injustifiee", date_debut: l.s.date, date_fin: l.s.date, heures: heuresNettes(l.s), statut: "valide", source: "app", note: `Pas venu au service de ${hhmm(l.s.heure_debut)} à ${hhmm(l.s.heure_fin)}`, valideur_id: data.user?.id ?? null, validated_at: new Date().toISOString() });
    if (a.error) return a;
    return supabase.from("shifts").delete().eq("id", l.s.id);
  }, "L'absence n'a pas pu être enregistrée.");
  const saisir = (l: L, champ: Partial<Reel>) => setSaisies((x) => ({ ...x, [l.s.id]: { ...l.reel, ...champ } }));
  const basculer = (id: string) => setChoisis((x) => { const n = new Set(x); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  if (!etabId) return <div style={{ padding: 40, textAlign: "center", color: MUTED }}>Choisis un établissement pour contrôler la journée.</div>;

  const compte = (e: EtatControle) => lignes.filter((l) => l.etat === e).length;
  const heuresRetenues = lignes.filter((l) => l.etat === "valide").reduce((t, l) => t + dureeReelle(l.reel), 0);
  const prevu = (l: L) => <>{hhmm(l.s.heure_debut)} – {hhmm(l.s.heure_fin)}{l.s.pause_minutes ? <span style={{ color: MUTED }}> ({l.s.pause_minutes} mn)</span> : null}</>;
  const pointeTexte = (l: L) => {
    if (!l.pointe?.arrivee && !l.pointe?.depart) return <span style={{ color: MUTED }}>Aucun</span>;
    const couleur = (e: number | null) => (e != null && Math.abs(e) > 10 ? ATTENTION : BON);
    return <>
      <span style={{ color: couleur(ecartPointe(l.pointe.arrivee, l.s.heure_debut)), fontWeight: 600 }}>{l.pointe.arrivee ?? "—"}</span>{" – "}
      <span style={{ color: couleur(ecartPointe(l.pointe.depart, l.s.heure_fin)), fontWeight: 600 }}>{l.pointe.depart ?? "—"}</span>
      {l.pointe.commentaire && <span style={{ display: "block", fontSize: 12, color: MUTED, fontStyle: "italic", whiteSpace: "normal", maxWidth: 200, overflowWrap: "anywhere" }}>« {l.pointe.commentaire} »</span>}
    </>;
  };
  const champHeure = (l: L, c: "debut" | "fin", libelle: string) => <input type="time" aria-label={`${libelle} de ${l.nom}`} value={l.reel[c]} onChange={(e) => saisir(l, { [c]: e.target.value })} style={{ ...CHAMP, width: 96, padding: "0 6px" }} />;
  const reelZone = (l: L) => l.etat === "valide" || l.etat === "a_venir"
    ? <span style={{ fontWeight: l.etat === "valide" ? 700 : 400, color: l.etat === "valide" ? SOMBRE : MUTED }}>{l.etat === "valide" ? `${l.reel.debut} – ${l.reel.fin}${l.reel.pause ? ` (${l.reel.pause} mn)` : ""}` : "—"}{l.etat === "valide" && signatureValidation(l.s) && <span style={{ display: "block", fontWeight: 400, fontSize: 11.5, color: MUTED, whiteSpace: "normal" }}>validé {signatureValidation(l.s)}</span>}</span>
    : <span style={{ display: "inline-flex", gap: 6, alignItems: "center", flexWrap: bureau ? "nowrap" : "wrap" }}>
        {champHeure(l, "debut", "Arrivée réelle")}{champHeure(l, "fin", "Départ réel")}
        <input type="number" min={0} step={5} aria-label={`Pause réelle de ${l.nom}`} value={l.reel.pause} onChange={(e) => saisir(l, { pause: Math.max(0, Number(e.target.value) || 0) })} style={{ ...CHAMP, width: 56, padding: "0 6px" }} /><span style={{ color: MUTED, fontSize: 12 }}>mn</span>
      </span>;
  const duree = (l: L) => {
    if (l.etat === "a_venir") return <span style={{ color: MUTED }}>{formatDuree(heuresNettes(l.s))} prévu</span>;
    const ecart = Math.round((dureeReelle(l.reel) - heuresNettes(l.s)) * 60);
    return <>{reelValide(l.reel) ? formatDuree(dureeReelle(l.reel)) : "—"}{ecart !== 0 && reelValide(l.reel) ? <span style={{ ...pastille(ecart > 0 ? ATTENTION : MUTED), marginLeft: 6 }}>{formatEcartMinutes(ecart)}</span> : null}</>;
  };
  const actions = (l: L) => {
    if (l.etat === "a_venir") return null;
    if (l.etat === "valide") return <button type="button" disabled={occupe} onClick={() => devalider(l)} style={{ ...BTN, padding: "5px 12px", fontSize: 12 }}>Dévalider</button>;
    if (pasVenu === l.s.id) return <span style={{ display: "inline-flex", gap: 6, flexWrap: "wrap" }}>
      <button type="button" disabled={occupe} onClick={() => absent(l)} style={{ ...BTN, padding: "5px 12px", fontSize: 12, color: MAUVAIS, borderColor: MAUVAIS }}>Absence injustifiée</button>
      <button type="button" onClick={() => setPasVenu(null)} style={{ ...BTN, padding: "5px 12px", fontSize: 12 }}>Annuler</button>
    </span>;
    return <span style={{ display: "inline-flex", gap: 6, flexWrap: "wrap" }}>
      <button type="button" disabled={occupe} onClick={() => valider([l])} style={{ ...BTN, padding: "5px 12px", fontSize: 12, background: BON, borderColor: BON, color: "#fff", fontWeight: 700 }}>Valider</button>
      {l.etat === "a_traiter" && !l.pointe?.arrivee && <button type="button" onClick={() => setPasVenu(l.s.id)} style={{ ...BTN, padding: "5px 12px", fontSize: 12 }}>Pas venu ?</button>}
    </span>;
  };
  const etiquette = (l: L) => l.poste && <span style={{ display: "inline-flex", alignItems: "center", gap: 5, color: MUTED, fontSize: 12 }}><span style={{ width: 8, height: 8, borderRadius: "50%", background: l.poste.couleur ?? MUTED }} />{l.poste.nom}</span>;
  const coche = (l: L) => (l.etat === "a_traiter" || l.etat === "en_cours") && <input type="checkbox" aria-label={`Sélectionner ${l.nom}`} checked={choisis.has(l.s.id)} onChange={() => basculer(l.s.id)} style={{ width: 18, height: 18, accentColor: ACCENT }} />;
  const aTraiter = validables.filter((l) => l.etat === "a_traiter");

  return (
    <div style={{ maxWidth: 1100, margin: "0 auto", padding: bureau ? "18px 28px 60px" : "12px 14px 60px" }}>
      <h1 style={h1(bureau)}>Contrôle du jour</h1>
      <div style={{ color: MUTED, fontSize: 13, marginTop: 4 }}>Ce qui était prévu, ce qui a été pointé, et les heures à retenir pour la paie.</div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", marginTop: 16 }}>
        <button type="button" aria-label="Jour précédent" onClick={() => setJour(ajouterJours(jour, -1))} style={BTN}>‹</button>
        <input type="date" aria-label="Jour contrôlé" value={jour} onChange={(e) => e.target.value && setJour(e.target.value)} style={{ ...CHAMP, width: 160 }} />
        <button type="button" aria-label="Jour suivant" onClick={() => setJour(ajouterJours(jour, 1))} style={BTN}>›</button>
        {jour !== maintenant.jour && <button type="button" onClick={() => setJour(maintenant.jour)} style={BTN}>Aujourd&apos;hui</button>}
        <span style={{ fontSize: 13, color: MUTED, textTransform: "capitalize" }}>{jourLong(jour)}</span>
      </div>

      <div style={{ display: "grid", gridTemplateColumns: bureau ? "repeat(4, 1fr)" : "repeat(2, 1fr)", gap: 10, marginTop: 14 }}>
        <Tuile libelle="À traiter" valeur={String(compte("a_traiter"))} couleur={compte("a_traiter") ? ATTENTION : BON} />
        <Tuile libelle="En cours" valeur={String(compte("en_cours"))} couleur={SOMBRE} />
        <Tuile libelle="Validés" valeur={`${compte("valide")} / ${lignes.length}`} couleur={SOMBRE} />
        <Tuile libelle="Heures retenues" valeur={formatDuree(heuresRetenues)} couleur={SOMBRE} />
      </div>

      {validables.length > 0 && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", marginTop: 14 }}>
          <button type="button" disabled={occupe || !selection.length} onClick={() => valider(selection)} style={{ ...BTN, background: BON, borderColor: BON, color: "#fff", fontWeight: 700, opacity: selection.length ? 1 : 0.5 }}>Valider la sélection ({selection.length})</button>
          {aTraiter.length > 0 && <button type="button" onClick={() => setChoisis(new Set(aTraiter.every((l) => choisis.has(l.s.id)) ? [] : aTraiter.map((l) => l.s.id)))} style={BTN}>{aTraiter.every((l) => choisis.has(l.s.id)) ? "Tout désélectionner" : `Sélectionner les ${aTraiter.length} à traiter`}</button>}
        </div>
      )}
      {erreur && <div role="alert" style={{ ...CADRE, marginTop: 12, padding: "10px 14px", color: MAUVAIS, fontSize: 13 }}>{erreur}</div>}

      {shifts === null && <div style={{ padding: 40, textAlign: "center", color: MUTED }}>Chargement…</div>}
      {shifts !== null && lignes.length === 0 && <div style={{ ...CADRE, marginTop: 14, padding: 28, textAlign: "center", color: MUTED }}>Aucun service publié ce jour-là.</div>}

      {lignes.length > 0 && bureau && (
        <div style={{ ...CADRE, marginTop: 14, overflow: "hidden" }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead><tr>{["", "Personne", "Prévu", "Pointé", "Réel retenu", "Durée", "État", ""].map((t, i) => <th key={i} style={TH}>{t}</th>)}</tr></thead>
            <tbody>
              {lignes.map((l, i) => (<Fragment key={l.s.id}>
                {deuxServices && (i === 0 || service(l) !== service(lignes[i - 1])) && <tr><td colSpan={8} style={{ ...TH, background: "#faf7f1" }}>{service(l) === "soir" ? "Soir" : "Midi"}</td></tr>}
                <tr>
                  <td style={{ ...TD, width: 34, boxShadow: `inset 6px 0 0 ${TON[l.etat]}` }}>{coche(l)}</td>
                  <td style={TD}><div style={{ fontWeight: 700, whiteSpace: "nowrap" }}>{l.nom}</div>{etiquette(l)}</td>
                  <td style={{ ...TD, whiteSpace: "nowrap" }}>{prevu(l)}</td>
                  <td style={{ ...TD, whiteSpace: "nowrap" }}>{pointeTexte(l)}</td>
                  <td style={TD}>{reelZone(l)}</td>
                  <td style={{ ...TD, whiteSpace: "nowrap" }}>{duree(l)}</td>
                  <td style={TD}><span style={pastille(TON[l.etat])}>{LIBELLE_ETAT[l.etat]}</span></td>
                  <td style={{ ...TD, textAlign: "right" }}>{actions(l)}</td>
                </tr>
              </Fragment>))}
            </tbody>
          </table>
        </div>
      )}
      {lignes.length > 0 && !bureau && (
        <div style={{ display: "grid", gap: 10, marginTop: 14 }}>
          {lignes.map((l, i) => (<Fragment key={l.s.id}>
            {deuxServices && (i === 0 || service(l) !== service(lignes[i - 1])) && <div style={{ ...INTERTITRE, marginTop: i ? 6 : 0 }}>{service(l) === "soir" ? "Soir" : "Midi"}</div>}
            <div style={{ ...CADRE, padding: "12px 14px", position: "relative", overflow: "hidden" }}>
              <span aria-hidden style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: 6, background: TON[l.etat] }} />
              <div style={{ display: "flex", gap: 10, alignItems: "flex-start" }}>
                {coche(l)}
                <div style={{ flex: 1, minWidth: 0 }}><div style={{ fontWeight: 700 }}>{l.nom}</div>{etiquette(l)}</div>
                <span style={pastille(TON[l.etat])}>{LIBELLE_ETAT[l.etat]}</span>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr", gap: 8, marginTop: 10, fontSize: 13 }}>
                <div><div style={{ ...INTERTITRE, fontSize: 10 }}>Prévu</div><div style={{ marginTop: 2 }}>{prevu(l)}</div></div>
                <div><div style={{ ...INTERTITRE, fontSize: 10 }}>Pointé</div><div style={{ marginTop: 2 }}>{pointeTexte(l)}</div></div>
                <div><div style={{ ...INTERTITRE, fontSize: 10 }}>Durée</div><div style={{ marginTop: 2 }}>{duree(l)}</div></div>
              </div>
              {l.etat !== "a_venir" && <div style={{ marginTop: 10 }}><div style={{ ...INTERTITRE, fontSize: 10, marginBottom: 4 }}>Réel retenu</div>{reelZone(l)}</div>}
              {actions(l) && <div style={{ marginTop: 10 }}>{actions(l)}</div>}
            </div>
          </Fragment>))}
        </div>
      )}
      {lignes.some((l) => l.s.source === "combo") && <div style={{ color: MUTED, fontSize: 12, marginTop: 10, lineHeight: 1.5, borderTop: `1px solid ${BORD}`, paddingTop: 10 }}>Des services de ce jour viennent de Combo : tant que Combo reste la référence, ses heures réelles reprennent la main à la recopie suivante.</div>}
    </div>
  );
}
