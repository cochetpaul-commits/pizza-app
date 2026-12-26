"use client";

import { useCallback, useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabaseClient";
import { useEtablissement } from "@/lib/EtablissementContext";
import { useBureau } from "@/hooks/useBureau";
import { loadEtabParam } from "@/lib/etabParams";
import { Tuile } from "@/components/ui/Tuile";
import { ACCENT, BON, BORD, BTN, CADRE, FAIBLE, MAUVAIS, MUTED, OSWALD, SOMBRE, alpha, filtre, h1, messageEtat } from "@/components/ui/charte";
import { useProfile } from "@/lib/ProfileContext";
import { useGlisserCase } from "@/hooks/useGlisserCase";
import { correspondRecherche } from "@/lib/planning/recherche";
import { CLE_EQUIPES_PERSONNES, equipeDansEtablissement, normaliserEquipesPersonnes, type EquipesPersonnes } from "@/lib/planning/equipesPersonnes";
import { gereesDuCompte, peutGerer } from "@/lib/planning/equipesGerees";
import { CLE_HORAIRES, joursFermes, normaliserHoraires } from "@/lib/planning/config";
import { libelleAbsence } from "@/lib/planning/absences";
import { nomComplet } from "@/lib/planning/affichage";
import { formatDuree, jourSemaine, lundiDe, type ShiftPlan } from "@/lib/planning/semaine";
import { ajouterMois, heuresCase, joursDuMois, ligneMois, moisDe, refusDeplacementMois, sigleAbsence, titreMois, type AbsenceMois } from "@/lib/planning/mois";

type Employe = { id: string; prenom: string; nom: string; poste_id: string | null; equipes_access: string[] | null; affichage_planning: boolean | null };
type Poste = { id: string; equipe: string };
type Equipe = { nom: string; couleur: string | null; ordre: number };

const INITIALES = ["D", "L", "M", "M", "J", "V", "S"];
const JOURS_LONGS = ["dimanche", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi"];
const SEP = "\u0001";
const COULEUR_DEFAUT = "#6667AB";
const SHIFT = "id, employe_id, poste_id, date, heure_debut, heure_fin, pause_minutes, note, statut, heures_reelles_debut, heures_reelles_fin, pause_reelle_minutes";
const LARGEUR = 34;
const NOM: CSSProperties = { position: "sticky", left: 0, zIndex: 1, background: "#fff", textAlign: "left", padding: "0 10px 0 14px", fontSize: 13, whiteSpace: "nowrap", maxWidth: 150, overflow: "hidden", textOverflow: "ellipsis", borderRight: `1px solid ${BORD}` };
const CASE: CSSProperties = { width: LARGEUR, minWidth: LARGEUR, height: 34, textAlign: "center", fontSize: 12, padding: 0, borderLeft: `1px solid ${BORD}`, borderTop: `1px solid ${BORD}` };
const aujourdhui = () => new Intl.DateTimeFormat("sv-SE", { timeZone: "Europe/Paris" }).format(new Date());

/** Le planning sur un mois : une ligne par personne, une colonne par jour. Lecture seule ; un jour ouvre sa semaine. */
/** Dans le planning (bouton de vue) : `selecteur` remplace le lien « Vue semaine », `onOuvrirJour` ouvre la semaine sans changer de page. */
export function PlanningMois({ selecteur, moisInitial, onOuvrirJour, recherche = "" }: { selecteur?: ReactNode; moisInitial?: string; onOuvrirJour?: (jour: string) => void; /** texte cherché : ne filtre que les lignes affichées, pas les totaux */ recherche?: string } = {}) {
  const { current: etab } = useEtablissement();
  const etabId = etab?.id ?? null;
  const fermeture = etab?.jours_fermeture;
  const bureau = useBureau();
  const router = useRouter();
  const [mois, setMois] = useState(() => moisInitial ?? moisDe(aujourdhui()));
  const [charge, setCharge] = useState<string | null>(null);
  const [employes, setEmployes] = useState<Employe[]>([]);
  const [postes, setPostes] = useState<Poste[]>([]);
  const [equipes, setEquipes] = useState<Equipe[]>([]);
  const [shifts, setShifts] = useState<ShiftPlan[]>([]);
  const [absences, setAbsences] = useState<AbsenceMois[]>([]);
  const [fermes, setFermes] = useState<Set<number>>(new Set());
  const [erreur, setErreur] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [occupe, setOccupe] = useState(false);
  const [equipesPersonnes, setEquipesPersonnes] = useState<EquipesPersonnes>({});
  // Équipes que ce responsable gère (null = toutes) ; la base applique la même limite
  const { isGroupAdmin } = useProfile();
  const [gerees, setGerees] = useState<string[] | null>(null);
  useEffect(() => { (async () => {
    if (isGroupAdmin) { setGerees(null); return; }
    const { data: u } = await supabase.auth.getUser();
    if (!u.user) return;
    const { data } = await supabase.from("employes").select("equipes_gerees").eq("auth_user_id", u.user.id);
    setGerees(gereesDuCompte((data ?? []) as { equipes_gerees?: unknown }[]));
  })(); }, [isGroupAdmin]);
  const jours = useMemo(() => joursDuMois(mois), [mois]);

  const charger = useCallback(async () => {
    if (!etabId) return;
    const du = `${mois}-01`, au = joursDuMois(mois).at(-1)!;
    const [e, p, q, h, a] = await Promise.all([
      supabase.from("employes").select("id, prenom, nom, poste_id, equipes_access, affichage_planning").contains("etablissements_ids", [etabId]).eq("actif", true).order("prenom"),
      supabase.from("postes").select("id, equipe").eq("etablissement_id", etabId),
      supabase.from("equipes").select("nom, couleur, ordre").eq("etablissement_id", etabId).eq("actif", true),
      loadEtabParam<unknown>(etabId, CLE_HORAIRES),
      supabase.from("absences").select("employe_id, type, date_debut, date_fin, statut").eq("etablissement_id", etabId).in("statut", ["valide", "en_attente"]).lte("date_debut", au).gte("date_fin", du),
    ]);
    // Un mois dépasse vite mille services : lecture par pages
    const tous: ShiftPlan[] = [];
    for (let page = 0; page < 10; page++) {
      const s = await supabase.from("shifts").select(SHIFT).eq("etablissement_id", etabId).gte("date", du).lte("date", au).order("date").order("id").range(page * 1000, page * 1000 + 999);
      if (s.error) { setErreur("Les services du mois n'ont pas pu être lus."); break; }
      tous.push(...((s.data ?? []) as unknown as ShiftPlan[]));
      if ((s.data ?? []).length < 1000) break;
    }
    setEmployes(((e.data ?? []) as Employe[]).filter((x) => x.affichage_planning !== false));
    setPostes((p.data ?? []) as Poste[]);
    setEquipes((q.data ?? []) as Equipe[]);
    setEquipesPersonnes(normaliserEquipesPersonnes(await loadEtabParam<unknown>(etabId, CLE_EQUIPES_PERSONNES)));
    setFermes(new Set(h ? joursFermes(normaliserHoraires(h, [])) : fermeture ?? []));
    setAbsences((a.data ?? []) as AbsenceMois[]);
    setShifts(tous);
    setCharge(`${etabId}|${mois}`);
  }, [etabId, mois, fermeture]);
  useEffect(() => { (async () => { await charger(); })(); }, [charger]);

  const groupes = useMemo(() => {
    const equipeDe = new Map(postes.map((p) => [p.id, p.equipe]));
    const lignes = employes.map((e) => ({ e, nom: nomComplet(e.prenom, e.nom), equipe: equipeDansEtablissement({ id: e.id, equipeMetier: (e.poste_id ? equipeDe.get(e.poste_id) : null) ?? null, equipesAccess: e.equipes_access }, equipesPersonnes, equipes.map((x) => x.nom)) ?? "Autres", ...ligneMois(e.id, shifts, absences, jours) }))
      .filter((l) => l.cases.size > 0);
    const rang = (nom: string) => equipes.find((x) => x.nom === nom)?.ordre ?? 99;
    return [...new Set(lignes.map((l) => l.equipe))].sort((a, b) => rang(a) - rang(b) || a.localeCompare(b, "fr"))
      .map((nom) => ({ nom, couleur: equipes.find((x) => x.nom === nom)?.couleur ?? COULEUR_DEFAUT, lignes: lignes.filter((l) => l.equipe === nom).sort((a, b) => a.nom.localeCompare(b.nom, "fr")) }));
  }, [employes, postes, equipes, shifts, absences, jours, equipesPersonnes]);

  const lignes = groupes.flatMap((g) => g.lignes);
  const groupesVus = recherche.trim() ? groupes.map((g) => ({ ...g, lignes: g.lignes.filter((l) => correspondRecherche(l.nom, recherche)) })).filter((g) => g.lignes.length > 0) : groupes;
  /** Glisser la case d'un jour : tous ses services passent au jour, et à la personne, de la case d'arrivée */
  const deplacer = async (origine: string, cible: string) => {
    const [deId, deJour] = origine.split(SEP), [versId, versJour] = cible.split(SEP);
    const de = lignes.find((l) => l.e.id === deId), vers = lignes.find((l) => l.e.id === versId);
    if (!de || !vers || !versJour) return;
    setInfo(null);
    if (!peutGerer(gerees, de.equipe) || !peutGerer(gerees, vers.equipe)) { setErreur("Cette personne n'est pas dans une équipe que tu gères : son planning est en lecture seule pour toi."); return; }
    const aDeplacer = shifts.filter((x) => x.employe_id === deId && x.date === deJour);
    const refus = refusDeplacementMois(aDeplacer, versId, versJour, shifts);
    if (refus) { setErreur(refus); return; }
    setOccupe(true); setErreur(null);
    const r = await supabase.from("shifts").update({ employe_id: versId, date: versJour, statut: "brouillon" }).in("id", aDeplacer.map((x) => x.id)).select("id");
    await charger();
    setOccupe(false);
    if (r.error || (r.data ?? []).length !== aDeplacer.length) { setErreur("Le déplacement n'a pas pu être enregistré en entier : vérifie la case de départ et celle d'arrivée."); return; }
    const n = aDeplacer.length, republier = aDeplacer.some((x) => x.statut === "publié");
    setInfo(`${n > 1 ? `${n} services` : "Service"} de ${de.nom} ${n > 1 ? "déplacés" : "déplacé"} au ${JOURS_LONGS[jourSemaine(versJour)]} ${Number(versJour.slice(8))}${versId === deId ? "" : `, pour ${vers.nom}`}${republier ? ` : ${n > 1 ? "ils repassent" : "il repasse"} en brouillon, à republier` : ""}.`);
  };
  const { glisse, poignee } = useGlisserCase<{ origine: string; nom: string; heures: number }>(occupe ? undefined : (o, cible) => { void deplacer(o.origine, cible); });

  if (!etab) return <p style={{ textAlign: "center", color: MUTED, padding: 40 }}>Choisis un établissement pour voir son planning.</p>;
  const totalHeures = lignes.reduce((t, l) => t + l.heures, 0);
  const brouillons = shifts.filter((s) => s.statut === "brouillon").length;
  const presents = jours.map((j) => lignes.filter((l) => (l.cases.get(j)?.services ?? 0) > 0).length);
  const jourAbsences = lignes.reduce((t, l) => t + l.absences, 0);
  const chargement = charge !== `${etabId}|${mois}`;
  const ceJour = aujourdhui();
  const ouvrir = (j: string) => (onOuvrirJour ? onOuvrirJour(j) : router.push(`/rh/planning?lundi=${lundiDe(j)}`));
  const fond = (j: string): string | undefined => (fermes.has(jourSemaine(j)) ? "#f6f2ea" : undefined);

  return (
    <div style={{ maxWidth: 1400, margin: "0 auto", padding: bureau ? "18px 28px 40px" : "12px 14px 32px", display: "grid", gap: bureau ? 16 : 12 }}>
      <div>
        <h1 style={h1(bureau)}>{selecteur ? "Planning" : "Planning du mois"}</h1>
        <p style={{ margin: "2px 0 0", fontSize: 13, color: MUTED }}>{etab.nom} · {titreMois(mois)}</p>
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <button type="button" style={BTN} onClick={() => setMois(ajouterMois(mois, -1))} aria-label="Mois précédent">‹</button>
        <button type="button" style={filtre(mois === moisDe(ceJour))} onClick={() => setMois(moisDe(ceJour))}>{mois === moisDe(ceJour) ? "Ce mois-ci" : titreMois(mois)}</button>
        <button type="button" style={BTN} onClick={() => setMois(ajouterMois(mois, 1))} aria-label="Mois suivant">›</button>
        {selecteur}
        <span style={{ flex: 1 }} />
        {!selecteur && <Link href="/rh/planning" style={{ ...BTN, textDecoration: "none", color: SOMBRE }}>Vue semaine</Link>}
      </div>
      {erreur && <div role="alert" style={{ ...messageEtat(MAUVAIS), display: "flex", justifyContent: "space-between", gap: 10 }}><span>{erreur}</span><button type="button" onClick={() => setErreur(null)} style={{ border: "none", background: "none", color: MUTED, cursor: "pointer", fontFamily: "inherit" }}>Fermer</button></div>}
      {info && <div role="status" style={{ ...messageEtat(BON), display: "flex", justifyContent: "space-between", gap: 10 }}><span>{info}</span><button type="button" onClick={() => setInfo(null)} style={{ border: "none", background: "none", color: MUTED, cursor: "pointer", fontFamily: "inherit" }}>Fermer</button></div>}
      <div style={{ display: "grid", gridTemplateColumns: bureau ? "repeat(4, minmax(0, 1fr))" : "repeat(2, minmax(0, 1fr))", gap: bureau ? 12 : 8 }}>
        <Tuile libelle="Heures du mois" valeur={formatDuree(totalHeures)} couleur={SOMBRE} compacte={!bureau} />
        <Tuile libelle="Personnes planifiées" valeur={lignes.filter((l) => l.jours > 0).length} couleur={SOMBRE} compacte={!bureau} />
        <Tuile libelle="Jours d'absence" valeur={jourAbsences} couleur={SOMBRE} compacte={!bureau} />
        <Tuile libelle="Services en brouillon" valeur={brouillons} couleur={SOMBRE} compacte={!bureau} />
      </div>

      {chargement ? <p style={{ textAlign: "center", color: MUTED, padding: 30 }}>Chargement du mois…</p>
        : lignes.length === 0 ? <div style={{ ...CADRE, padding: 28, textAlign: "center", color: MUTED }}>Aucun service ni absence ce mois-ci.</div>
        : groupesVus.length === 0 ? <div style={{ ...CADRE, padding: 28, textAlign: "center", color: MUTED, fontSize: 14 }}>Personne ne correspond à « {recherche.trim()} ».</div>
        : (
          <div style={{ ...CADRE, padding: 0, overflow: "hidden" }}>
            {glisse && (
              <div aria-hidden style={{ position: "fixed", left: glisse.x + 10, top: glisse.y + 10, zIndex: 80, pointerEvents: "none", display: "grid", gap: 1, padding: "5px 9px", borderRadius: 3, border: `1px solid ${ACCENT}`, background: "#fff", boxShadow: "0 6px 16px rgba(0,0,0,.18)", fontSize: 12, color: SOMBRE }}>
                <b>{glisse.objet.nom}</b>
                <span style={{ fontSize: 11 }}>{formatDuree(glisse.objet.heures)}</span>
              </div>
            )}
            <div style={{ overflowX: "auto" }}>
              <table style={{ borderCollapse: "collapse", fontFamily: "inherit" }}>
                <thead>
                  <tr>
                    <th style={{ ...NOM, background: "#faf7f1", height: 44 }} />
                    {jours.map((j) => (
                      <th key={j} style={{ ...CASE, borderTop: "none", height: 44, background: "#faf7f1", padding: 0 }}>
                        <button type="button" onClick={() => ouvrir(j)} title="Ouvrir cette semaine" aria-label={`Ouvrir la semaine du ${Number(j.slice(8))}`} style={{ border: "none", background: "none", cursor: "pointer", fontFamily: "inherit", width: "100%", height: "100%", padding: 0, display: "grid", alignContent: "center", gap: 1 }}>
                          <span style={{ fontSize: 10, color: fermes.has(jourSemaine(j)) ? FAIBLE : MUTED }}>{INITIALES[jourSemaine(j)]}</span>
                          <span style={{ fontFamily: OSWALD, fontWeight: 700, fontSize: 13, color: j === ceJour ? "#fff" : fermes.has(jourSemaine(j)) ? FAIBLE : SOMBRE, background: j === ceJour ? SOMBRE : "none", borderRadius: 9, margin: "0 5px", lineHeight: "18px" }}>{Number(j.slice(8))}</span>
                        </button>
                      </th>
                    ))}
                    <th style={{ ...CASE, borderTop: "none", height: 44, width: 64, minWidth: 64, background: "#faf7f1", fontSize: 10.5, color: MUTED, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.06em" }}>Heures</th>
                    <th style={{ ...CASE, borderTop: "none", height: 44, width: 44, minWidth: 44, background: "#faf7f1", fontSize: 10.5, color: MUTED, fontWeight: 600, textTransform: "uppercase", letterSpacing: "0.06em" }}>Jours</th>
                  </tr>
                </thead>
                <tbody>
                  {groupesVus.map((g) => [
                    <tr key={`g-${g.nom}`}>
                      <th scope="row" style={{ ...NOM, height: 28, fontFamily: OSWALD, fontWeight: 700, fontSize: 12.5, textTransform: "uppercase", letterSpacing: "0.04em", color: SOMBRE, borderTop: `1px solid ${BORD}` }}><span aria-hidden style={{ display: "inline-block", width: 8, height: 8, borderRadius: 4, background: g.couleur, marginRight: 7 }} />{g.nom}</th>
                      <td colSpan={jours.length + 2} style={{ borderTop: `1px solid ${BORD}`, background: alpha(g.couleur, 0.08) }} />
                    </tr>,
                    ...g.lignes.map((l) => (
                      <tr key={l.e.id}>
                        <th scope="row" style={{ ...NOM, fontWeight: 600, color: SOMBRE, borderTop: `1px solid ${BORD}` }}><Link href={`/rh/employe/${l.e.id}`} className="lien-nom" title={`Ouvrir la fiche de ${l.nom}`} style={{ color: SOMBRE, textDecoration: "none" }}>{l.nom}</Link></th>
                        {jours.map((j) => {
                          const c = l.cases.get(j), cle = `${l.e.id}${SEP}${j}`, visee = glisse?.cible === cle && glisse.objet.origine !== cle;
                          const depot: CSSProperties = visee ? { background: alpha(ACCENT, 0.2), boxShadow: `inset 0 0 0 1px ${ACCENT}` } : {};
                          if (!c) return <td key={j} data-depot={cle} style={{ ...CASE, background: fond(j), ...depot }} />;
                          if (c.services === 0 && c.absence) return <td key={j} data-depot={cle} title={`${libelleAbsence(c.absence.type)}${c.absence.statut === "valide" ? "" : " (en attente)"}`} style={{ ...CASE, background: "repeating-linear-gradient(135deg, #f1ece2 0 5px, #faf7f1 5px 10px)", color: MUTED, fontSize: 10, fontWeight: 700, ...depot }}>{sigleAbsence(c.absence.type)}</td>;
                          return <td key={j} data-depot={cle} {...poignee({ origine: cle, nom: l.nom, heures: c.heures }, cle)} title={`${formatDuree(c.heures)}${c.services > 1 ? `, ${c.services} services` : ""}${c.brouillon ? ", brouillon" : ""}${c.absence ? `, ${libelleAbsence(c.absence.type)}` : ""}`} style={{ ...CASE, background: alpha(g.couleur, c.brouillon ? 0.1 : 0.22), color: SOMBRE, fontWeight: 600, boxShadow: c.brouillon ? `inset 0 0 0 1px ${alpha(g.couleur, 0.7)}` : undefined, fontStyle: c.brouillon ? "italic" : undefined, cursor: "grab", opacity: glisse?.objet.origine === cle ? 0.4 : 1, userSelect: "none", WebkitUserSelect: "none", WebkitTouchCallout: "none", touchAction: "manipulation", ...depot }}>{heuresCase(c.heures)}</td>;
                        })}
                        <td style={{ ...CASE, width: 64, minWidth: 64, fontWeight: 700, color: SOMBRE, whiteSpace: "nowrap" }}>{formatDuree(l.heures)}</td>
                        <td style={{ ...CASE, width: 44, minWidth: 44, color: MUTED }}>{l.jours}</td>
                      </tr>
                    )),
                  ])}
                  <tr>
                    <th scope="row" style={{ ...NOM, fontWeight: 700, color: MUTED, borderTop: `1px solid ${BORD}`, background: "#faf7f1" }}>Personnes</th>
                    {presents.map((n, i) => <td key={i} style={{ ...CASE, background: "#faf7f1", fontWeight: 700, color: n ? SOMBRE : FAIBLE }}>{n || ""}</td>)}
                    <td style={{ ...CASE, width: 64, minWidth: 64, background: "#faf7f1", fontWeight: 700, whiteSpace: "nowrap" }}>{formatDuree(totalHeures)}</td>
                    <td style={{ ...CASE, width: 44, minWidth: 44, background: "#faf7f1" }} />
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        )}
      {!chargement && lignes.length > 0 && (
        <p style={{ margin: 0, fontSize: 12, color: MUTED, lineHeight: 1.6 }}>
          Chaque case donne les heures de la journée, pauses déduites. Case en italique cerclée : brouillon, pas encore publié. Case hachurée : absence (CP congé payé, MAL maladie, ÉC école, RC repos compensateur, ABS autre). Toucher un jour ouvre sa semaine. Glisser une case d&apos;heures vers un autre jour, ou vers une autre personne, déplace les services de cette journée ; au doigt, garder l&apos;appui un instant avant de glisser.
        </p>
      )}
    </div>
  );
}
