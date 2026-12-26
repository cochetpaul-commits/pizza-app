"use client";

import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import { supabase } from "@/lib/supabaseClient";
import { useEtablissement } from "@/lib/EtablissementContext";
import { useProfile } from "@/lib/ProfileContext";
import { useBureau } from "@/hooks/useBureau";
import { useReglageNomme } from "@/hooks/useReglageDemande";
import { deleteEtabParam, loadEtabParam, saveEtabParam } from "@/lib/etabParams";
import { ACCENT, ATTENTION, BON, BORD, BORD_LIGNE, BTN, CADRE, CHAMP, INTERTITRE, MAUVAIS, MUTED, OSWALD, SOMBRE, filtre, h1, pastille } from "@/components/ui/charte";
import {
  CLE_HORAIRES, CLE_SHIFTS_TYPES, NOMS_JOURS, ORDRE_JOURS, PALETTE, joursFermes, normaliserHoraires, normaliserShiftsTypes, serviceValide,
  type Horaires, type ShiftType,
} from "@/lib/planning/config";
import { ALERTES_DEFAUT, CLE_ALERTES, DESCRIPTION_ALERTES, normaliserAlertes, type CodeAlerte, type RegleAlerte, type ReglesAlertes } from "@/lib/planning/alertes";
import { CLE_POINTEUSE, HEURES_SOIR, POINTEUSE_DEFAUT, TOLERANCES, normaliserPointeuse, type ReglagePointeuse } from "@/lib/planning/controle";
import { CLE_POINTAGE, RAYON_DEFAUT, normaliserReglagePointage, type ReglagePointage } from "@/lib/planning/pointage";
import { basculerPersonne } from "@/lib/planning/etiquettes";

/**
 * Configuration du planning d'un établissement (18/12/2026) : ouverture et services, équipes, étiquettes de shift,
 * métiers, shifts types, et la liste de ce qu'il reste à compléter pour que le planning soit juste.
 */

type Equipe = { id: string; nom: string; couleur: string | null; ordre: number };
type Poste = { id: string; nom: string; equipe: string; couleur: string; type: "metier" | "etiquette"; actif: boolean; employes_ids?: string[] | null };
type Employe = { id: string; prenom: string; nom: string; poste_id: string | null; equipes_access: string[] | null };

const PRIMAIRE: CSSProperties = { ...BTN, background: ACCENT, borderColor: ACCENT, color: "#fff", fontWeight: 700 };
import { CLE_EQUIPES_PERSONNES, equipeSelonFiche, normaliserEquipesPersonnes, type EquipesPersonnes } from "@/lib/planning/equipesPersonnes";
const champ = (largeur: number | string): CSSProperties => ({ ...CHAMP, width: largeur, boxSizing: "border-box" });
const LIEN_DANGER: CSSProperties = { border: "none", background: "none", color: MAUVAIS, fontWeight: 700, fontSize: 12.5, cursor: "pointer", fontFamily: "inherit", padding: "4px 2px" };

/** Les sections que la page « Paramètres » peut demander par `?reglage=<cle>` : la clé est l'id de la section */
const SECTIONS_REGLAGE = ["alertes", "equipes", "etiquettes", "favoris", "metiers", "ouverture", "pointage", "services"];

function Bloc({ titre, aide, children, action, id }: { titre: string; aide?: string; children: ReactNode; action?: ReactNode; id?: string }) {
  return (
    <section id={id} style={{ ...CADRE, padding: 16, display: "grid", gap: 12, scrollMarginTop: 72 }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, flexWrap: "wrap" }}>
        <div>
          <h2 style={{ margin: 0, fontFamily: OSWALD, fontWeight: 700, fontSize: 17, textTransform: "uppercase", letterSpacing: ".02em" }}>{titre}</h2>
          {aide && <p style={{ margin: "2px 0 0", fontSize: 12.5, color: MUTED }}>{aide}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function Nuancier({ valeur, onChange }: { valeur: string; onChange: (c: string) => void }) {
  return (
    <span style={{ display: "flex", gap: 5, flexWrap: "wrap" }} role="group" aria-label="Couleur">
      {PALETTE.map((c) => (
        <button key={c} type="button" onClick={() => onChange(c)} aria-label={`Couleur ${c}`} aria-pressed={valeur.toLowerCase() === c.toLowerCase()} className="bouton-rond"
          style={{ width: 22, height: 22, borderRadius: "50%", background: c, border: valeur.toLowerCase() === c.toLowerCase() ? `2px solid ${SOMBRE}` : "2px solid #fff", boxShadow: `0 0 0 1px ${BORD}`, cursor: "pointer", padding: 0 }} />
      ))}
    </span>
  );
}

export function ConfigPlanning() {
  const { current: etab } = useEtablissement();
  const { isGroupAdmin } = useProfile();
  const bureau = useBureau();
  const etabId = etab?.id ?? null;
  const [pret, setPret] = useState<string | null>(null);
  const [message, setMessage] = useState<{ texte: string; ok: boolean } | null>(null);
  // Équipe choisie pour chacun dans cet établissement (personnes de plusieurs établissements, ou sans métier ici)
  const [equipesPers, setEquipesPers] = useState<EquipesPersonnes>({});
  const [equipesPersModif, setEquipesPersModif] = useState(false);
  const [horaires, setHoraires] = useState<Horaires | null>(null);
  const [horairesModifies, setHorairesModifies] = useState(false);
  const [types, setTypes] = useState<ShiftType[]>([]);
  const [typesModifies, setTypesModifies] = useState(false);
  const [equipes, setEquipes] = useState<Equipe[]>([]);
  const [postes, setPostes] = useState<Poste[]>([]);
  const [employes, setEmployes] = useState<Employe[]>([]);
  const [sansContrat, setSansContrat] = useState<Set<string>>(new Set());
  const [nouvelleEquipe, setNouvelleEquipe] = useState("");
  const [pointage, setPointage] = useState<ReglagePointage | null>(null);
  const [pointeuse, setPointeuse] = useState<ReglagePointeuse>(POINTEUSE_DEFAUT);
  const [alertes, setAlertes] = useState<ReglesAlertes>(ALERTES_DEFAUT);
  const [rayon, setRayon] = useState(String(RAYON_DEFAUT));
  const [localise, setLocalise] = useState(false);
  const [edition, setEdition] = useState<{ id: string | null; type: Poste["type"]; nom: string; equipe: string; couleur: string; employes_ids: string[] } | null>(null);
  const fermeture = etab?.jours_fermeture;

  const charger = useCallback(async () => {
    if (!etabId) return;
    const [h, t, e, p, emp, pt, pz] = await Promise.all([
      loadEtabParam<unknown>(etabId, CLE_HORAIRES),
      loadEtabParam<unknown>(etabId, CLE_SHIFTS_TYPES),
      supabase.from("equipes").select("id, nom, couleur, ordre").eq("etablissement_id", etabId).eq("actif", true).order("ordre").order("nom"),
      supabase.from("postes").select("id, nom, equipe, couleur, type, actif, employes_ids").eq("etablissement_id", etabId).eq("actif", true).order("nom"),
      supabase.from("employes").select("id, prenom, nom, poste_id, equipes_access, affichage_planning").contains("etablissements_ids", [etabId]).eq("actif", true).order("prenom"),
      loadEtabParam<unknown>(etabId, CLE_POINTAGE),
      loadEtabParam<unknown>(etabId, CLE_POINTEUSE),
    ]);
    setPointeuse(normaliserPointeuse(pz));
    setAlertes(normaliserAlertes(await loadEtabParam<unknown>(etabId, CLE_ALERTES)));
    const reglage = normaliserReglagePointage(pt);
    setPointage(reglage);
    setRayon(String(reglage?.rayon ?? RAYON_DEFAUT));
    const liste = ((emp.data ?? []) as (Employe & { affichage_planning: boolean | null })[]).filter((x) => x.affichage_planning !== false);
    setHoraires(normaliserHoraires(h, fermeture ?? []));
    setTypes(normaliserShiftsTypes(t));
    setEquipes((e.data ?? []) as Equipe[]);
    setPostes((p.data ?? []) as Poste[]);
    setEmployes(liste);
    setEquipesPers(normaliserEquipesPersonnes(await loadEtabParam<unknown>(etabId, CLE_EQUIPES_PERSONNES)));
    setEquipesPersModif(false);
    if (liste.length > 0) {
      const c = await supabase.from("contrats").select("employe_id").in("employe_id", liste.map((x) => x.id)).eq("actif", true);
      const avec = new Set(((c.data ?? []) as { employe_id: string }[]).map((x) => x.employe_id));
      setSansContrat(new Set(liste.filter((x) => !avec.has(x.id)).map((x) => x.id)));
    }
    setHorairesModifies(false);
    setTypesModifies(false);
    setPret(etabId);
  }, [etabId, fermeture]);

  useEffect(() => { (async () => { await charger(); })(); }, [charger]);

  // Paramètres (23/12/2026) : `?reglage=<cle>` fait défiler jusqu'à la section demandée, une seule fois, quand la page est chargée
  const reglageDemande = useReglageNomme();
  const reglageMontre = useRef<string | null>(null);
  const charge = !!etab && pret === etabId && !!horaires;
  useEffect(() => {
    if (!charge || !reglageDemande || reglageMontre.current === reglageDemande || !SECTIONS_REGLAGE.includes(reglageDemande)) return;
    reglageMontre.current = reglageDemande;
    document.getElementById(reglageDemande)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [charge, reglageDemande]);

  if (!etab || pret !== etabId || !horaires) return <p style={{ textAlign: "center", color: MUTED, padding: 40 }}>Chargement…</p>;

  const dire = (texte: string, ok = true) => setMessage({ texte, ok });
  const ecrire = async (action: PromiseLike<{ error: { message: string } | null }>, succes: string) => {
    const { error } = await action;
    dire(error ? "L'enregistrement a échoué." : succes, !error);
    await charger();
  };

  /* ── Ouverture ── */
  const changerJour = (j: number, maj: (jour: Horaires[number]) => Horaires[number]) => { setHoraires({ ...horaires, [j]: maj(horaires[j]) }); setHorairesModifies(true); };
  const horairesValides = ORDRE_JOURS.every((j) => !horaires[j].ouvert || horaires[j].services.every(serviceValide));
  const enregistrerHoraires = async () => {
    await saveEtabParam(etab.id, CLE_HORAIRES, horaires);
    const fermes = joursFermes(horaires);
    let note = "";
    if (JSON.stringify(fermes) !== JSON.stringify([...(etab.jours_fermeture ?? [])].sort((a, b) => a - b))) {
      const { error } = isGroupAdmin ? await supabase.from("etablissements").update({ jours_fermeture: fermes }).eq("id", etab.id) : { error: { message: "droits" } };
      note = error ? " Les jours de fermeture de la fiche établissement n'ont pas été mis à jour (réservé à l'administrateur)." : " Les jours de fermeture de la fiche établissement suivent.";
    }
    setHorairesModifies(false);
    dire(`Ouverture enregistrée.${note}`);
  };

  /* ── Pointage sur téléphone ── */
  const rayonValide = Number(rayon) >= 30 && Number(rayon) <= 2000;
  const enregistrerPosition = () => {
    if (!navigator.geolocation) { dire("Cet appareil ne donne pas sa position.", false); return; }
    setLocalise(true);
    navigator.geolocation.getCurrentPosition(async (p) => {
      const v: ReglagePointage = { lat: p.coords.latitude, lng: p.coords.longitude, rayon: rayonValide ? Math.round(Number(rayon)) : RAYON_DEFAUT };
      await saveEtabParam(etab.id, CLE_POINTAGE, v);
      setPointage(v); setLocalise(false);
      dire(`Position du restaurant enregistrée (précision du relevé : ${Math.round(p.coords.accuracy)} m).`);
    }, (e) => { setLocalise(false); dire(e.code === 1 ? "Autorise la position pour ce site, puis réessaie." : "La position n'a pas pu être lue. Réessaie près d'une fenêtre.", false); }, { enableHighAccuracy: true, timeout: 20000 });
  };
  const enregistrerRayon = async () => { if (!pointage || !rayonValide) return; const v = { ...pointage, rayon: Math.round(Number(rayon)) }; await saveEtabParam(etab.id, CLE_POINTAGE, v); setPointage(v); dire("Rayon enregistré."); };
  const reglerPointeuse = async (v: ReglagePointeuse) => { setPointeuse(v); await saveEtabParam(etab.id, CLE_POINTEUSE, v); dire("Réglage enregistré."); };
  const reglerAlerte = async (code: CodeAlerte, v: Partial<RegleAlerte>) => {
    const suite = normaliserAlertes({ ...alertes, [code]: { ...alertes[code], ...v } });
    setAlertes(suite); await saveEtabParam(etab.id, CLE_ALERTES, suite); dire("Alerte enregistrée.");
  };
  const couperPointage = async () => { await deleteEtabParam(etab.id, CLE_POINTAGE); setPointage(null); dire("Pointage sur téléphone désactivé."); };

  /* ── Équipes ── */
  const monter = async (i: number, sens: -1 | 1) => {
    const j = i + sens;
    if (j < 0 || j >= equipes.length) return;
    const ordre = [...equipes];
    [ordre[i], ordre[j]] = [ordre[j], ordre[i]];
    await Promise.all(ordre.map((e, k) => supabase.from("equipes").update({ ordre: k }).eq("id", e.id)));
    await charger();
  };
  const ajouterEquipe = async () => {
    const nom = nouvelleEquipe.trim();
    if (!nom || equipes.some((e) => e.nom.toLowerCase() === nom.toLowerCase())) return;
    setNouvelleEquipe("");
    await ecrire(supabase.from("equipes").insert({ etablissement_id: etab.id, nom, actif: true, ordre: equipes.length, couleur: PALETTE[equipes.length % PALETTE.length] }), `Équipe ${nom} ajoutée.`);
  };

  /* ── Étiquettes et métiers ── */
  const enregistrerPoste = async () => {
    if (!edition || !edition.nom.trim() || !edition.equipe) return;
    const valeurs = { nom: edition.nom.trim(), equipe: edition.equipe, couleur: edition.couleur, type: edition.type, ...(edition.type === "etiquette" ? { employes_ids: edition.employes_ids } : {}) };
    setEdition(null);
    await ecrire(edition.id ? supabase.from("postes").update(valeurs).eq("id", edition.id) : supabase.from("postes").insert({ ...valeurs, etablissement_id: etab.id, actif: true }), edition.type === "etiquette" ? "Étiquette enregistrée." : "Métier enregistré.");
  };
  const equipeEmploye = (e: Employe) => postes.find((p) => p.id === e.poste_id)?.equipe ?? e.equipes_access?.[0] ?? null;
  const listePostes = (type: Poste["type"]) => {
    const liste = postes.filter((p) => p.type === type);
    const nb = (id: string) => employes.filter((e) => e.poste_id === id).length;
    return (
      <div style={{ display: "grid", gap: 10 }}>
        {equipes.map((eq) => {
          const siens = liste.filter((p) => p.equipe === eq.nom);
          return (
            <div key={eq.id} style={{ display: "grid", gap: 6 }}>
              <span style={INTERTITRE}>{eq.nom}</span>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {siens.map((p) => (
                  <button key={p.id} type="button" onClick={() => setEdition({ id: p.id, type, nom: p.nom, equipe: p.equipe, couleur: p.couleur, employes_ids: p.employes_ids ?? [] })} style={{ ...BTN, display: "flex", alignItems: "center", gap: 7 }}>
                    <span style={{ width: 10, height: 10, borderRadius: "50%", background: p.couleur }} />{p.nom}
                    {type === "metier" ? <span style={{ color: MUTED, fontSize: 12 }}>{nb(p.id)}</span> : (p.employes_ids?.length ?? 0) > 0 && <span style={{ color: MUTED, fontSize: 12 }}>{p.employes_ids!.filter((id) => employes.some((e) => e.id === id)).length}</span>}
                  </button>
                ))}
                <button type="button" onClick={() => setEdition({ id: null, type, nom: "", equipe: eq.nom, couleur: eq.couleur ?? PALETTE[0], employes_ids: [] })} style={{ ...BTN, borderStyle: "dashed", color: MUTED }}>+ Ajouter</button>
              </div>
            </div>
          );
        })}
        {edition?.type === type && (
          <div style={{ border: `1px solid ${BORD}`, borderRadius: 12, padding: 12, display: "grid", gap: 10, background: "#faf7f1" }}>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <input autoFocus value={edition.nom} onChange={(e) => setEdition({ ...edition, nom: e.target.value })} placeholder={type === "etiquette" ? "Nom de l'étiquette" : "Nom du métier"} maxLength={40} style={champ(bureau ? 220 : "100%")} />
              <select value={edition.equipe} onChange={(e) => setEdition({ ...edition, equipe: e.target.value })} style={champ(bureau ? 150 : "100%")}>{equipes.map((e) => <option key={e.id} value={e.nom}>{e.nom}</option>)}</select>
            </div>
            <Nuancier valeur={edition.couleur} onChange={(c) => setEdition({ ...edition, couleur: c })} />
            {type === "etiquette" && (
              <div style={{ display: "grid", gap: 6 }}>
                <span style={INTERTITRE}>Collaborateurs habituels</span>
                <div role="group" aria-label="Collaborateurs de l'étiquette" style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                  {[...employes].sort((a, b) => Number(equipeEmploye(b) === edition.equipe) - Number(equipeEmploye(a) === edition.equipe) || a.prenom.localeCompare(b.prenom, "fr")).map((e) => (
                    <button key={e.id} type="button" aria-pressed={edition.employes_ids.includes(e.id)} onClick={() => setEdition({ ...edition, employes_ids: basculerPersonne(edition.employes_ids, e.id) })} style={filtre(edition.employes_ids.includes(e.id))}>{e.prenom} {e.nom}</button>
                  ))}
                </div>
                <span style={{ fontSize: 12, color: MUTED }}>L{"'"}étiquette leur est proposée en premier à la création d{"'"}un service.</span>
              </div>
            )}
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              {edition.id && (type === "etiquette" || nb(edition.id) === 0) && <button type="button" style={LIEN_DANGER} onClick={() => { const id = edition.id!; setEdition(null); void ecrire(supabase.from("postes").update({ actif: false }).eq("id", id), "Retiré de la liste."); }}>Retirer</button>}
              <span style={{ flex: 1 }} />
              <button type="button" style={BTN} onClick={() => setEdition(null)}>Annuler</button>
              <button type="button" style={{ ...PRIMAIRE, opacity: edition.nom.trim() ? 1 : 0.5 }} disabled={!edition.nom.trim()} onClick={() => void enregistrerPoste()}>Enregistrer</button>
            </div>
          </div>
        )}
      </div>
    );
  };

  /* ── À compléter ── */
  const manques: { cle: string; texte: string; lien: string }[] = [];
  for (const e of employes) {
    const trous = [!e.poste_id && "métier", sansContrat.has(e.id) && "contrat", !(e.equipes_access?.length) && !e.poste_id && "équipe"].filter(Boolean);
    if (trous.length) manques.push({ cle: e.id, texte: `${e.prenom} ${e.nom} : ${trous.join(", ")} à renseigner`, lien: `/rh/employe/${e.id}` });
  }
  if (!etab.siret || !etab.code_ape) manques.push({ cle: "siret", texte: `Fiche établissement : ${[!etab.siret && "Siret", !etab.code_ape && "code APE"].filter(Boolean).join(" et ")} à renseigner`, lien: `/settings/etablissements/${etab.id}` });
  if (postes.filter((p) => p.type === "etiquette").length === 0) manques.push({ cle: "etiq", texte: "Aucune étiquette de shift : les shifts n'auront pas de couleur de poste", lien: "#etiquettes" });

  return (
    <div style={{ maxWidth: 900, margin: "0 auto", padding: bureau ? "18px 28px 40px" : "12px 14px 32px", display: "grid", gap: bureau ? 16 : 12 }}>
      <div>
        <Link href="/rh/planning" style={{ fontSize: 13, color: MUTED, textDecoration: "none" }}>‹ Planning</Link>
        <h1 style={h1(bureau)}>Configuration du planning</h1>
        <p style={{ margin: "2px 0 0", fontSize: 13, color: MUTED }}>{etab.nom} · convention {etab.convention === "RAPIDE_1501" ? "restauration rapide (IDCC 1501)" : "HCR (IDCC 1979)"}</p>
      </div>

      {message && <div role="status" style={{ ...CADRE, boxShadow: `inset 6px 0 0 ${message.ok ? BON : MAUVAIS}`, padding: "10px 14px 10px 18px", fontSize: 13, display: "flex", justifyContent: "space-between", gap: 10 }}><span>{message.texte}</span><button type="button" onClick={() => setMessage(null)} style={{ border: "none", background: "none", color: MUTED, cursor: "pointer", fontFamily: "inherit" }}>Fermer</button></div>}

      <Bloc titre="À compléter" aide="Ce qui manque pour que les compteurs et les couleurs du planning soient justes.">
        {manques.length === 0 ? <span style={{ ...pastille(BON), justifySelf: "start" }}>Tout est renseigné</span> : (
          <div style={{ display: "grid" }}>
            {manques.map((m, i) => (
              <a key={m.cle} href={m.lien} style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "9px 4px 9px 14px", borderTop: i ? `1px solid ${BORD_LIGNE}` : "none", boxShadow: `inset 6px 0 0 ${ATTENTION}`, color: SOMBRE, textDecoration: "none", fontSize: 13.5 }}>
                <span>{m.texte}</span><span style={{ color: MUTED }}>›</span>
              </a>
            ))}
          </div>
        )}
      </Bloc>

      <Bloc id="ouverture" titre="Ouverture et services" aide="Les jours fermés sont grisés dans le planning. Les services serviront à croiser les heures avec le chiffre d'affaires."
        action={<button type="button" style={{ ...PRIMAIRE, opacity: horairesModifies && horairesValides ? 1 : 0.5 }} disabled={!horairesModifies || !horairesValides} onClick={() => void enregistrerHoraires()}>Enregistrer</button>}>
        <div style={{ display: "grid" }}>
          {ORDRE_JOURS.map((j, i) => {
            const jour = horaires[j];
            return (
              <div key={j} style={{ display: "flex", gap: 10, alignItems: "flex-start", flexWrap: "wrap", padding: "10px 0", borderTop: i ? `1px solid ${BORD_LIGNE}` : "none" }}>
                <span style={{ width: 84, fontWeight: 700, fontSize: 14, paddingTop: 7 }}>{NOMS_JOURS[j]}</span>
                <button type="button" aria-pressed={jour.ouvert} onClick={() => changerJour(j, (x) => ({ ouvert: !x.ouvert, services: x.ouvert ? x.services : x.services.length ? x.services : [{ nom: "Midi", debut: "12:00", fin: "14:30" }] }))} style={{ ...BTN, minWidth: 74, color: jour.ouvert ? BON : MUTED, fontWeight: 700 }}>{jour.ouvert ? "Ouvert" : "Fermé"}</button>
                {jour.ouvert && (
                  <div style={{ flex: 1, minWidth: bureau ? 380 : "100%", display: "grid", gap: 6 }}>
                    {jour.services.map((s, k) => (
                      <div key={k} style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                        <input aria-label="Nom du service" value={s.nom} maxLength={20} onChange={(e) => changerJour(j, (x) => ({ ...x, services: x.services.map((y, n) => (n === k ? { ...y, nom: e.target.value } : y)) }))} style={champ(bureau ? 130 : 96)} />
                        <input aria-label="Début du service" type="time" value={s.debut} onChange={(e) => changerJour(j, (x) => ({ ...x, services: x.services.map((y, n) => (n === k ? { ...y, debut: e.target.value } : y)) }))} style={champ(104)} />
                        <span style={{ color: MUTED }}>–</span>
                        <input aria-label="Fin du service" type="time" value={s.fin} onChange={(e) => changerJour(j, (x) => ({ ...x, services: x.services.map((y, n) => (n === k ? { ...y, fin: e.target.value } : y)) }))} style={champ(104)} />
                        <button type="button" style={LIEN_DANGER} onClick={() => changerJour(j, (x) => ({ ...x, services: x.services.filter((_, n) => n !== k) }))}>Retirer</button>
                      </div>
                    ))}
                    {jour.services.length < 3 && <button type="button" onClick={() => changerJour(j, (x) => ({ ...x, services: [...x.services, { nom: x.services.length ? "Soir" : "Midi", debut: x.services.length ? "19:00" : "12:00", fin: x.services.length ? "22:30" : "14:30" }] }))} style={{ ...BTN, borderStyle: "dashed", color: MUTED, justifySelf: "start" }}>+ Service</button>}
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <button type="button" style={{ ...BTN, justifySelf: "start", whiteSpace: "normal", textAlign: "left" }} onClick={() => { const modele = horaires[1]; setHoraires(Object.fromEntries(ORDRE_JOURS.map((j) => [j, horaires[j].ouvert ? { ouvert: true, services: modele.services.map((s) => ({ ...s })) } : horaires[j]]))); setHorairesModifies(true); }}>Appliquer les services du lundi aux autres jours ouverts</button>
      </Bloc>

      <Bloc id="equipes" titre="Équipes" aide="L'ordre et la couleur des barres du planning.">
        <div style={{ display: "grid" }}>
          {equipes.map((e, i) => (
            <div key={e.id} style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", padding: "9px 0 9px 14px", borderTop: i ? `1px solid ${BORD_LIGNE}` : "none", boxShadow: `inset 6px 0 0 ${e.couleur ?? PALETTE[3]}` }}>
              <span style={{ width: 96, fontWeight: 700, fontSize: 14 }}>{e.nom}</span>
              <Nuancier valeur={e.couleur ?? ""} onChange={(c) => void ecrire(supabase.from("equipes").update({ couleur: c }).eq("id", e.id), `Couleur de l'équipe ${e.nom} enregistrée.`)} />
              <span style={{ flex: 1 }} />
              <button type="button" style={{ ...BTN, opacity: i === 0 ? 0.4 : 1 }} disabled={i === 0} onClick={() => void monter(i, -1)} aria-label={`Monter ${e.nom}`}>↑</button>
              <button type="button" style={{ ...BTN, opacity: i === equipes.length - 1 ? 0.4 : 1 }} disabled={i === equipes.length - 1} onClick={() => void monter(i, 1)} aria-label={`Descendre ${e.nom}`}>↓</button>
            </div>
          ))}
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <input value={nouvelleEquipe} onChange={(e) => setNouvelleEquipe(e.target.value)} placeholder="Nouvelle équipe" maxLength={30} style={champ(bureau ? 220 : "100%")} />
          <button type="button" style={{ ...BTN, opacity: nouvelleEquipe.trim() ? 1 : 0.5 }} disabled={!nouvelleEquipe.trim()} onClick={() => void ajouterEquipe()}>Ajouter l’équipe</button>
        </div>
      </Bloc>

      <Bloc id="equipes-personnes" titre="Équipe de chacun dans cet établissement" aide="L'équipe vient d'abord du métier inscrit sur la fiche. Choisis-la ici pour une personne qui travaille dans plusieurs établissements ou qui n'a pas de métier ici, un administrateur par exemple : elle apparaîtra dans cette équipe sur le planning de cet établissement seulement."
        action={<button type="button" style={{ ...BTN, background: equipesPersModif ? ACCENT : "#fff", color: equipesPersModif ? "#fff" : SOMBRE, borderColor: equipesPersModif ? ACCENT : BORD, opacity: equipesPersModif ? 1 : 0.5 }} disabled={!equipesPersModif || !etabId}
          onClick={() => { if (!etabId) return; const valides = Object.fromEntries(Object.entries(equipesPers).filter(([id, q]) => employes.some((x) => x.id === id) && equipes.some((x) => x.nom === q))); void ecrire(supabase.from("etablissement_params").upsert({ etablissement_id: etabId, cle: CLE_EQUIPES_PERSONNES, valeur: valides, updated_at: new Date().toISOString() }, { onConflict: "etablissement_id,cle" }), "Équipes de chacun enregistrées."); }}>Enregistrer</button>}>
        <div style={{ display: "grid" }}>
          {[...employes].sort((a, b) => `${a.prenom} ${a.nom}`.localeCompare(`${b.prenom} ${b.nom}`, "fr")).map((e, i) => {
            const fiche = equipeSelonFiche({ id: e.id, equipeMetier: postes.find((p) => p.id === e.poste_id)?.equipe ?? null, equipesAccess: e.equipes_access }, equipes.map((x) => x.nom));
            const connue = fiche && equipes.some((x) => x.nom === fiche);
            return (
              <div key={e.id} style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", padding: "8px 0", borderTop: i ? `1px solid ${BORD_LIGNE}` : "none" }}>
                <span style={{ flex: "1 1 160px", minWidth: 0, fontWeight: 600, fontSize: 14 }}>{e.prenom} {e.nom}</span>
                <select aria-label={`Équipe de ${e.prenom} ${e.nom} dans cet établissement`} value={equipesPers[e.id] ?? ""} style={champ(bureau ? 250 : "100%")}
                  onChange={(ev) => { const v = ev.target.value; setEquipesPers((o) => { const n = { ...o }; if (v) n[e.id] = v; else delete n[e.id]; return n; }); setEquipesPersModif(true); }}>
                  <option value="">{fiche ? `Selon la fiche : ${fiche}${connue ? "" : " (inconnue ici)"}` : "Selon la fiche : aucune équipe"}</option>
                  {equipes.map((q) => <option key={q.id} value={q.nom}>{q.nom}</option>)}
                </select>
              </div>
            );
          })}
        </div>
      </Bloc>

      <div id="etiquettes" style={{ scrollMarginTop: 72 }}>
        <Bloc titre="Étiquettes de shift" aide="Le poste tenu pendant un shift (Chaud, Froid, Pizza, Bar…). C'est elle qui donne sa couleur au shift.">
          {listePostes("etiquette")}
        </Bloc>
      </div>

      <Bloc id="metiers" titre="Métiers" aide="Le métier inscrit sur la fiche de chaque employé. Le chiffre est le nombre de personnes concernées.">
        {listePostes("metier")}
      </Bloc>

      <Bloc id="pointage" titre="Pointage" aide="Sur la tablette du restaurant, chacun pointe avec son code. Sur son téléphone, le pointage n'est accepté que sur place : enregistre la position du restaurant en étant dedans.">
        <div style={{ display: "grid", gap: 10 }}>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <span style={pastille(pointage ? BON : MUTED)}>{pointage ? "Pointage sur téléphone actif" : "Pointage sur téléphone inactif"}</span>
            {pointage && <span style={{ fontSize: 12.5, color: MUTED }}>Position enregistrée : {pointage.lat.toFixed(5)}, {pointage.lng.toFixed(5)}</span>}
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13 }}>Rayon accepté
              <input aria-label="Rayon accepté en mètres" type="number" min={30} max={2000} step={10} value={rayon} onChange={(e) => setRayon(e.target.value)} style={champ(90)} /> m
            </label>
            {pointage && Number(rayon) !== pointage.rayon && <button type="button" style={{ ...BTN, opacity: rayonValide ? 1 : 0.5 }} disabled={!rayonValide} onClick={enregistrerRayon}>Enregistrer le rayon</button>}
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <button type="button" style={{ ...PRIMAIRE, opacity: localise ? 0.6 : 1 }} disabled={localise} onClick={enregistrerPosition}>{localise ? "Lecture de la position…" : pointage ? "Remplacer par ma position actuelle" : "Je suis au restaurant : enregistrer cette position"}</button>
            {pointage && <button type="button" style={LIEN_DANGER} onClick={couperPointage}>Désactiver</button>}
          </div>
          <div style={{ borderTop: `1px solid ${BORD}`, paddingTop: 12, display: "grid", gap: 10 }}>
            <div style={{ fontSize: 12.5, color: MUTED, lineHeight: 1.5 }}>Heures proposées au Contrôle du jour : une arrivée en avance garde l&apos;heure prévue ; un retard compte dès qu&apos;il dépasse la tolérance. Le responsable peut toujours corriger avant de valider.</div>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 13, flexWrap: "wrap" }}>Tolérance de retard à l&apos;arrivée
              <select aria-label="Tolérance de retard à l'arrivée" value={pointeuse.tolerance} onChange={(e) => void reglerPointeuse({ ...pointeuse, tolerance: Number(e.target.value) })} style={champ(130)}>
                {TOLERANCES.map((t) => <option key={t} value={t}>{t === 0 ? "Aucune" : `${t} minutes`}</option>)}
              </select>
            </label>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 13 }}>
              <input type="checkbox" checked={pointeuse.arrondi5} onChange={(e) => void reglerPointeuse({ ...pointeuse, arrondi5: e.target.checked })} style={{ width: 18, height: 18 }} />
              Arrondir les heures pointées aux 5 minutes les plus proches
            </label>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 13 }}>
              <input type="checkbox" checked={pointeuse.commentaireRetard} onChange={(e) => void reglerPointeuse({ ...pointeuse, commentaireRetard: e.target.checked })} style={{ width: 18, height: 18, flexShrink: 0 }} />
              <span>Demander un mot d&apos;explication à l&apos;arrivée en retard (au-delà de la tolérance, 5 minutes au moins)</span>
            </label>
            <label style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 13 }}>
              <input type="checkbox" checked={pointeuse.sansService} onChange={(e) => void reglerPointeuse({ ...pointeuse, sansService: e.target.checked })} style={{ width: 18, height: 18, flexShrink: 0 }} />
              Autoriser le pointage sans service prévu (le service est créé à l&apos;arrivée, à relire au Contrôle du jour)
            </label>
          </div>
        </div>
      </Bloc>

      <Bloc id="services" titre="Services" aide="Deux réglages utilisés à la création des services et au Contrôle du jour.">
        <div style={{ display: "grid", gap: 10 }}>
          <label style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 13 }}>
            <input type="checkbox" checked={pointeuse.repasDefaut} onChange={(e) => void reglerPointeuse({ ...pointeuse, repasDefaut: e.target.checked })} style={{ width: 18, height: 18, flexShrink: 0 }} />
            Poser un repas sur chaque nouveau service (nature de repas de l&apos;établissement)
          </label>
          <label style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 13, flexWrap: "wrap" }}>Un service est « du soir » à partir de
            <select aria-label="Heure de début des services du soir" value={pointeuse.debutSoir} onChange={(e) => void reglerPointeuse({ ...pointeuse, debutSoir: Number(e.target.value) })} style={champ(90)}>
              {HEURES_SOIR.map((h) => <option key={h} value={h}>{h} h</option>)}
            </select>
          </label>
        </div>
      </Bloc>

      <Bloc id="alertes" titre="Alertes" aide="Les contrôles faits sur le planning de chaque personne. Une alerte bloquante empêche de publier ses services tant qu'elle n'est pas corrigée ; les autres préviennent seulement.">
        <div style={{ display: "grid", gap: 0 }}>
          {DESCRIPTION_ALERTES.map((d, i) => { const r = alertes[d.code]; return (
            <div key={d.code} style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", padding: "10px 0", borderTop: i ? `1px solid ${BORD}` : "none", opacity: r.actif ? 1 : 0.6 }}>
              <label style={{ display: "inline-flex", alignItems: "center", gap: 8, flex: "1 1 220px", minWidth: 0 }}>
                <input type="checkbox" aria-label={`Activer : ${d.libelle}`} checked={r.actif} onChange={(e) => void reglerAlerte(d.code, { actif: e.target.checked })} style={{ width: 18, height: 18, flexShrink: 0 }} />
                <span style={{ minWidth: 0 }}><span style={{ fontSize: 13.5, fontWeight: 600, display: "block" }}>{d.libelle}</span><span style={{ fontSize: 12, color: MUTED }}>{d.aide}</span></span>
              </label>
              <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13, whiteSpace: "nowrap" }}>
                <select aria-label={`Seuil : ${d.libelle}`} disabled={!r.actif} value={r.seuil} onChange={(e) => void reglerAlerte(d.code, { seuil: Number(e.target.value) })} style={champ(72)}>
                  {Array.from({ length: d.max - d.min + 1 }, (_, k) => d.min + k).map((n) => <option key={n} value={n}>{n}</option>)}
                </select>{d.unite}
              </label>
              <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13, whiteSpace: "nowrap" }}>
                <input type="checkbox" aria-label={`Bloquer la publication : ${d.libelle}`} disabled={!r.actif} checked={r.bloquante} onChange={(e) => void reglerAlerte(d.code, { bloquante: e.target.checked })} style={{ width: 18, height: 18 }} />
                Bloque la publication
              </label>
            </div>
          ); })}
        </div>
      </Bloc>

      <Bloc id="favoris" titre="Shifts favoris" aide="Des shifts tout prêts, proposés en un toucher à la création. Réserve-les à une équipe ou à une étiquette ; la pause vide reprend celle des réglages."
        action={<button type="button" style={{ ...PRIMAIRE, opacity: typesModifies && types.every(serviceValide) ? 1 : 0.5 }} disabled={!typesModifies || !types.every(serviceValide)} onClick={async () => { await saveEtabParam(etab.id, CLE_SHIFTS_TYPES, types); setTypesModifies(false); dire("Shifts favoris enregistrés."); }}>Enregistrer</button>}>
        <div style={{ display: "grid", gap: 6 }}>
          {types.map((t, k) => {
            const maj = (v: Partial<ShiftType>) => { setTypes(types.map((x, n) => (n === k ? { ...x, ...v } : x))); setTypesModifies(true); };
            return (
              <div key={k} style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                <input aria-label="Nom du shift favori" value={t.nom} maxLength={24} placeholder="Nom" onChange={(e) => maj({ nom: e.target.value })} style={champ(bureau ? 170 : "100%")} />
                <input aria-label="Début" type="time" value={t.debut} onChange={(e) => maj({ debut: e.target.value })} style={champ(104)} />
                <span style={{ color: MUTED }}>–</span>
                <input aria-label="Fin" type="time" value={t.fin} onChange={(e) => maj({ fin: e.target.value })} style={champ(104)} />
                <select aria-label="Équipe" value={t.equipe ?? ""} onChange={(e) => maj({ equipe: e.target.value || null })} style={champ(130)}><option value="">Toutes les équipes</option>{equipes.map((e) => <option key={e.id} value={e.nom}>{e.nom}</option>)}</select>
                <select aria-label="Étiquette" value={t.poste_id ?? ""} onChange={(e) => maj({ poste_id: e.target.value || null })} style={champ(150)}><option value="">Sans étiquette</option>{postes.filter((p) => p.type === "etiquette" && p.actif && (!t.equipe || p.equipe === t.equipe)).sort((a, b) => a.nom.localeCompare(b.nom, "fr")).map((p) => <option key={p.id} value={p.id}>{p.nom}</option>)}</select>
                <input aria-label="Pause en minutes" type="number" min={0} step={5} placeholder="Pause" title="Pause en minutes (vide : celle des réglages)" value={t.pause ?? ""} onChange={(e) => maj({ pause: e.target.value === "" ? null : Math.max(0, Number(e.target.value) || 0) })} style={champ(84)} />
                <button type="button" style={LIEN_DANGER} onClick={() => { setTypes(types.filter((_, n) => n !== k)); setTypesModifies(true); }}>Retirer</button>
              </div>
            );
          })}
          {types.length === 0 && <span style={{ fontSize: 13, color: MUTED }}>Aucun shift favori pour l’instant. Tu peux aussi en garder un depuis le volet d’un shift.</span>}
          <button type="button" style={{ ...BTN, borderStyle: "dashed", color: MUTED, justifySelf: "start" }} onClick={() => { setTypes([...types, { nom: "", debut: "09:30", fin: "14:15", equipe: null }]); setTypesModifies(true); }}>+ Shift favori</button>
        </div>
      </Bloc>

      <p style={{ margin: 0, fontSize: 12.5, color: MUTED }}>
        Pause proposée à la création : {etab.pause_defaut_minutes ?? 0} minutes. La convention, les repas et les congés se règlent dans la fiche établissement (Réglages › Établissements).
      </p>
    </div>
  );
}
