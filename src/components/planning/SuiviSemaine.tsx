"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useEtablissement } from "@/lib/EtablissementContext";
import { useBureau } from "@/hooks/useBureau";
import { fetchApi } from "@/lib/fetchApi";
import { Tuile } from "@/components/ui/Tuile";
import { ATTENTION, BON, BORD, BTN, CADRE, INFO, INTERTITRE, MAUVAIS, MUTED, SOMBRE, h1, pastille } from "@/components/ui/charte";
import { ajouterJours, formatDuree, jourSemaine, lundiDe, numeroSemaine } from "@/lib/planning/semaine";
import { heureJournal, jourJournal, phraseJournal, type LigneJournal } from "@/lib/planning/journal";
import { euros, type JourSuivi, type MoisPaie, type TotauxSuivi } from "@/lib/planning/suivi";

type Mouvement = { employe_id: string; date: string; nom: string };
type Donnees = {
  objectifs: { productivite: number; masse: number | null };
  lundi: string; jours: JourSuivi[]; totaux: TotauxSuivi; coutHeure: number;
  paie: MoisPaie[] | null;
  cout: { mode: "contrats" | "moyen"; auTauxMoyen: string[]; cotisations: number };
  entrees: Mouvement[]; sorties: Mouvement[];
  incomplets: { id: string; nom: string; trous: string[] }[];
  journal: (LigneJournal & { nom: string | null })[];
};

const JOURS = ["dim.", "lun.", "mar.", "mer.", "jeu.", "ven.", "sam."];
const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const jourMois = (d: string) => `${Number(d.slice(8, 10))} ${MOIS[Number(d.slice(5, 7)) - 1]}`;
const ceJour = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris" }).format(new Date());

/** Tableau de bord de la semaine : heures, ventes, productivité, absences, mouvements et fiches à compléter. */
export function SuiviSemaine() {
  const { current: etab } = useEtablissement();
  const etabId = etab?.id ?? null;
  const bureau = useBureau();
  const [lundi, setLundi] = useState(() => lundiDe(ceJour()));
  const [donnees, setDonnees] = useState<Donnees | null>(null);
  const [erreur, setErreur] = useState(false);

  useEffect(() => {
    (async () => {
      if (!etabId) return;
      setDonnees(null); setErreur(false);
      try {
        const r = await fetchApi(`/api/planning/suivi?lundi=${lundi}`);
        if (!r.ok) { setErreur(true); return; }
        setDonnees(await r.json() as Donnees);
      } catch { setErreur(true); }
    })();
  }, [etabId, lundi]);

  if (!etabId) return <div style={{ padding: 40, textAlign: "center", color: MUTED }}>Choisis un établissement pour voir son suivi.</div>;

  const t = donnees?.totaux;
  const maxHeures = Math.max(1, ...(donnees?.jours ?? []).map((j) => j.heures));
  const sansVentes = donnees ? donnees.jours.filter((j) => j.heures > 0 && j.ca === null && j.date < ceJour()).length : 0;
  const cadre = { ...CADRE, padding: bureau ? 18 : 14, marginTop: 14 } as const;
  const cellule = { padding: "9px 6px", fontSize: 13, borderTop: `1px solid ${BORD}`, whiteSpace: "nowrap" } as const;
  const entete = { ...INTERTITRE, padding: "0 6px 8px", textAlign: "right" } as const;

  return (
    <div style={{ maxWidth: 900, margin: "0 auto", padding: bureau ? "18px 28px 60px" : "12px 14px 60px" }}>
      <h1 style={h1(bureau)}>Suivi de la semaine</h1>
      <div style={{ color: MUTED, fontSize: 13, marginTop: 4 }}>{etab?.nom} · semaine {numeroSemaine(lundi)} · du {jourMois(lundi)} au {jourMois(ajouterJours(lundi, 6))}</div>

      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 16 }}>
        <button type="button" aria-label="Semaine précédente" style={BTN} onClick={() => setLundi(ajouterJours(lundi, -7))}>‹</button>
        <button type="button" style={BTN} onClick={() => setLundi(lundiDe(ceJour()))}>Cette semaine</button>
        <button type="button" aria-label="Semaine suivante" style={BTN} onClick={() => setLundi(ajouterJours(lundi, 7))}>›</button>
        <Link href={`/rh/planning?lundi=${lundi}`} style={{ ...BTN, textDecoration: "none", color: SOMBRE, marginLeft: "auto" }}>Ouvrir le planning</Link>
      </div>

      {erreur && <div role="alert" style={{ ...CADRE, marginTop: 14, padding: "10px 14px", color: MAUVAIS, fontSize: 13 }}>Le suivi n&apos;a pas pu être lu.</div>}
      {!donnees && !erreur && <div style={{ padding: 40, textAlign: "center", color: MUTED }}>Chargement…</div>}

      {donnees && t && (
        <>
          <div style={{ display: "grid", gridTemplateColumns: bureau ? "repeat(4, 1fr)" : "repeat(2, 1fr)", gap: 10, marginTop: 16 }}>
            <Tuile libelle="Heures" valeur={formatDuree(t.heures)} sous={t.heures > 0 ? `dont ${formatDuree(t.heuresValidees)} validées` : "aucun service"} couleur={SOMBRE} />
            <Tuile libelle="Ventes hors taxe" valeur={t.ca === null ? "–" : euros(t.ca)} sous={t.ca === null ? "aucune vente connue" : "jours importés de la caisse"} couleur={SOMBRE} />
            <Tuile libelle="Productivité" valeur={t.productivite === null ? "–" : `${Math.round(t.productivite)} €/h`} sous={`objectif ${Math.round(donnees.objectifs.productivite)} €/h`} couleur={t.productivite === null ? INFO : t.productivite >= donnees.objectifs.productivite ? BON : MAUVAIS} />
            <Tuile libelle="Poids de l'équipe" valeur={t.ratio === null ? "–" : `${t.ratio.toLocaleString("fr-FR")} %`} sous={donnees.objectifs.masse ? `objectif ${donnees.objectifs.masse.toLocaleString("fr-FR")} % · ${donnees.cout.mode === "contrats" ? "coût" : "estimé"} ${euros(t.cout)}` : `coût ${donnees.cout.mode === "contrats" ? "" : "estimé "}${euros(t.cout)}`} couleur={t.ratio === null || !donnees.objectifs.masse ? ATTENTION : t.ratio <= donnees.objectifs.masse ? BON : MAUVAIS} />
          </div>

          <section style={cadre}>
            <div style={INTERTITRE}>Jour par jour</div>
            <table style={{ width: "100%", borderCollapse: "collapse", marginTop: 10, tableLayout: "fixed" }}>
              <thead>
                <tr>
                  <th style={{ ...entete, textAlign: "left", width: bureau ? 110 : 58 }}>Jour</th>
                  <th style={{ ...entete, textAlign: "left" }}>Heures</th>
                  <th style={{ ...entete, width: bureau ? 110 : 74 }}>{bureau ? "Ventes HT" : "Ventes"}</th>
                  <th style={{ ...entete, width: bureau ? 90 : 56 }}>€/h</th>
                  <th style={{ ...entete, width: bureau ? 90 : 46 }}>{bureau ? "Absents" : "Abs."}</th>
                </tr>
              </thead>
              <tbody>
                {donnees.jours.map((j) => (
                  <tr key={j.date}>
                    <td style={{ ...cellule, fontWeight: 700, color: SOMBRE }}>{JOURS[jourSemaine(j.date)]} {Number(j.date.slice(8, 10))}</td>
                    <td style={cellule}>
                      {j.heures > 0 ? (
                        <div style={{ display: "flex", alignItems: "center", gap: 8, minWidth: 0 }}>
                          <div aria-hidden style={{ flex: "1 1 0", minWidth: 0, height: 8, borderRadius: 4, background: "#f2ede4", overflow: "hidden" }}>
                            <div style={{ width: `${Math.round((j.heures / maxHeures) * 100)}%`, height: "100%", background: SOMBRE, borderRadius: 4 }} />
                          </div>
                          <span style={{ fontVariantNumeric: "tabular-nums", color: SOMBRE }}>{formatDuree(j.heures)}</span>
                        </div>
                      ) : <span style={{ color: MUTED }}>–</span>}
                    </td>
                    <td style={{ ...cellule, textAlign: "right", fontVariantNumeric: "tabular-nums", color: j.ca === null ? MUTED : SOMBRE }}>{j.ca === null ? "–" : euros(j.ca)}</td>
                    <td style={{ ...cellule, textAlign: "right", fontVariantNumeric: "tabular-nums", fontWeight: 700, color: j.productivite === null ? MUTED : j.productivite >= donnees.objectifs.productivite ? BON : MAUVAIS }}>{j.productivite === null ? "–" : Math.round(j.productivite)}</td>
                    <td style={{ ...cellule, textAlign: "right" }}>{j.absents > 0 ? <span style={pastille(ATTENTION)}>{j.absents}</span> : <span style={{ color: MUTED }}>–</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div style={{ color: MUTED, fontSize: 12, marginTop: 10 }}>
              Heures réelles des services validés, heures planifiées pour les autres. Les objectifs se règlent dans <Link href="/objectifs#reglages" style={{ color: MUTED }}>Rentabilité › Objectifs › Réglages</Link>. {donnees.cout.mode === "contrats"
                ? <> Le coût de l&apos;équipe compte chaque heure au taux du contrat de la personne (brut du contrat, cotisations patronales de {donnees.cout.cotisations.toLocaleString("fr-FR")} %), hors primes et majorations. Ce calcul n&apos;est visible que des administrateurs.{donnees.cout.auTauxMoyen.length > 0 && ` Sans contrat ou sans rémunération, comptés au taux moyen de ${donnees.coutHeure.toLocaleString("fr-FR")} € : ${donnees.cout.auTauxMoyen.join(", ")}.`}</>
                : <> Le poids de l&apos;équipe est une estimation : heures au taux moyen chargé de {donnees.coutHeure.toLocaleString("fr-FR")} € de l&apos;heure, pas les salaires réels.</>}
              {sansVentes > 0 && ` ${sansVentes} jour${sansVentes > 1 ? "s" : ""} travaillé${sansVentes > 1 ? "s" : ""} sans vente importée : ${sansVentes > 1 ? "ils ne comptent" : "il ne compte"} ni dans la productivité ni dans le poids de l'équipe.`}
            </div>
          </section>

          {donnees.paie && (
            <section style={cadre}>
              <div style={INTERTITRE}>Paie réelle des derniers mois</div>
              <table style={{ width: "100%", borderCollapse: "collapse", marginTop: 10, tableLayout: "fixed" }}>
                <thead>
                  <tr>
                    <th style={{ ...entete, textAlign: "left" }}>Mois</th>
                    <th style={entete}>Paie</th>
                    <th style={entete}>Ventes HT</th>
                    <th style={{ ...entete, width: bureau ? 110 : 76 }}>Poids</th>
                  </tr>
                </thead>
                <tbody>
                  {donnees.paie.map((m) => (
                    <tr key={m.mois}>
                      <td style={{ ...cellule, fontWeight: 700, color: SOMBRE }}>{MOIS[Number(m.mois.slice(5, 7)) - 1]}</td>
                      <td style={{ ...cellule, textAlign: "right", fontVariantNumeric: "tabular-nums", color: m.masse === null ? MUTED : SOMBRE }}>{m.masse === null ? "à venir" : euros(m.masse)}</td>
                      <td style={{ ...cellule, textAlign: "right", fontVariantNumeric: "tabular-nums", color: m.ca === null ? MUTED : SOMBRE }}>{m.ca === null ? "–" : euros(m.ca)}</td>
                      <td style={{ ...cellule, textAlign: "right", fontVariantNumeric: "tabular-nums", fontWeight: 700, color: m.ratio === null ? MUTED : donnees.objectifs.masse && m.ratio > donnees.objectifs.masse ? MAUVAIS : BON }}>{m.partielle ? <span style={{ fontWeight: 500 }}>en cours</span> : m.ratio === null ? "–" : `${m.ratio.toLocaleString("fr-FR")} %`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <div style={{ color: MUTED, fontSize: 12, marginTop: 10 }}>Écritures de paie de Pennylane, charges comprises, avec les corrections de la page Charges. La paie d&apos;un mois s&apos;écrit le mois suivant : tant que ce mois n&apos;est pas fini, elle est « en cours » et ne donne pas de poids. Visible des administrateurs seulement.</div>
            </section>
          )}

          <div style={{ display: "grid", gridTemplateColumns: bureau ? "1fr 1fr" : "1fr", gap: bureau ? 14 : 0 }}>
            <section style={cadre}>
              <div style={INTERTITRE}>Entrées et sorties de {MOIS[Number(lundi.slice(5, 7)) - 1]}</div>
              {donnees.entrees.length + donnees.sorties.length === 0 ? <div style={{ color: MUTED, fontSize: 13, marginTop: 10 }}>Aucun mouvement ce mois-ci.</div> : (
                <div style={{ display: "grid", gap: 8, marginTop: 10 }}>
                  {donnees.entrees.map((m) => <Link key={`e${m.employe_id}`} href={`/rh/employe/${m.employe_id}`} style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 13, color: SOMBRE, textDecoration: "none" }}><span><span style={pastille(BON)}>Entrée</span> {m.nom}</span><span style={{ color: MUTED, whiteSpace: "nowrap" }}>{jourMois(m.date)}</span></Link>)}
                  {donnees.sorties.map((m) => <Link key={`s${m.employe_id}`} href={`/rh/employe/${m.employe_id}`} style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 13, color: SOMBRE, textDecoration: "none" }}><span><span style={pastille(MAUVAIS)}>Sortie</span> {m.nom}</span><span style={{ color: MUTED, whiteSpace: "nowrap" }}>{jourMois(m.date)}</span></Link>)}
                </div>
              )}
            </section>
            <section style={cadre}>
              <div style={INTERTITRE}>Fiches à compléter · {donnees.incomplets.length}</div>
              {donnees.incomplets.length === 0 ? <div style={{ marginTop: 10 }}><span style={pastille(BON)}>Tout est renseigné</span></div> : (
                <div style={{ display: "grid", gap: 8, marginTop: 10 }}>
                  {donnees.incomplets.map((e) => <Link key={e.id} href={`/rh/employe/${e.id}`} style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 13, color: SOMBRE, textDecoration: "none" }}><span style={{ fontWeight: 700 }}>{e.nom}</span><span style={{ color: MUTED, textAlign: "right" }}>{e.trous.join(", ")}</span></Link>)}
                </div>
              )}
            </section>
          </div>

          <section style={cadre}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 8 }}>
              <div style={INTERTITRE}>Dernières activités</div>
              <Link href="/rh/journal" style={{ fontSize: 13, color: MUTED }}>Tout le journal</Link>
            </div>
            {donnees.journal.length === 0 ? <div style={{ color: MUTED, fontSize: 13, marginTop: 10 }}>Rien à signaler pour l&apos;instant.</div> : (
              <div style={{ display: "grid", marginTop: 6 }}>
                {donnees.journal.map((l) => {
                  const p = phraseJournal(l, l.nom);
                  return (
                    <div key={l.id} style={{ padding: "9px 0", borderTop: `1px solid ${BORD}`, fontSize: 13 }}>
                      <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}><span style={{ fontWeight: 700, color: SOMBRE }}>{p.titre}</span><span style={{ color: MUTED, whiteSpace: "nowrap" }}>{jourJournal(l.created_at)} · {heureJournal(l.created_at)}</span></div>
                      {(p.precision || l.acteur_nom) && <div style={{ color: MUTED, marginTop: 2 }}>{[p.precision, l.acteur_nom && `par ${l.acteur_nom}`].filter(Boolean).join(" · ")}</div>}
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
