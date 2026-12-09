"use client";

import { useEffect, useState, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import { useEtablissement } from "@/lib/EtablissementContext";
import { useBureau } from "@/hooks/useBureau";
import { fetchApi } from "@/lib/fetchApi";
import { Chargement } from "@/components/analyse/Blocs";
import { EtatVide } from "@/components/ui/EtatVide";
import { ACCENT, ATTENTION, BON, BORD, BORD_LIGNE, BTN, CADRE, FAIBLE, INTERTITRE, MAUVAIS, MUTED, OSWALD, TD, TH, filtre, h1, liseret, pastille } from "@/components/ui/charte";
import type { ReponsePoint } from "@/app/api/pilotage/point/route";

/**
 * Pilotage › Vue d'ensemble (08/12/2026) : où en est le restaurant, du plus proche au plus large.
 * La dernière journée et la semaine, le mois avec le jour où ses charges sont couvertes, l'année mois par mois,
 * puis le détail des journées avec le cumul du mois. Lecture seule : les réglages sont dans Objectifs.
 */
const eur = (n: number) => `${Math.round(n).toLocaleString("fr-FR")} €`;
const eur2 = (n: number) => `${n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} €`;
const signe = (n: number) => `${n >= 0 ? "+" : "−"}${Math.abs(Math.round(n)).toLocaleString("fr-FR")} €`;
const pct = (n: number) => `${n.toLocaleString("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`;
const evol = (a: number, b: number) => (b > 0 ? `${a >= b ? "+" : "−"}${Math.abs(((a - b) / b) * 100).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} %` : null);
const date = (d: string, o: Intl.DateTimeFormatOptions) => new Date(d + "T12:00:00").toLocaleDateString("fr-FR", o);
const jourLong = (d: string) => date(d, { weekday: "long", day: "numeric", month: "long" });
const libMois = (m: string) => date(m + "-01", { month: "long", year: "numeric" });
const moisPlus = (m: string, n: number) => { const x = new Date(m + "-01T12:00:00"); x.setMonth(x.getMonth() + n); return x.toISOString().slice(0, 7); };

const CHIFFRE: CSSProperties = { fontFamily: OSWALD, fontWeight: 700, fontSize: 26, lineHeight: 1.1, color: "#1a1a1a" };
const SOUS: CSSProperties = { fontSize: 12.5, color: MUTED, marginTop: 4, lineHeight: 1.4 };
const LIEN: CSSProperties = { color: ACCENT, fontWeight: 700, fontSize: 13, textDecoration: "none" };

function Bloc({ titre, droite, children }: { titre: ReactNode; droite?: ReactNode; children: ReactNode }) {
  return (
    <section style={{ ...CADRE, padding: "14px 16px 16px", display: "grid", gap: 10, alignContent: "start" }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}><span style={INTERTITRE}>{titre}</span>{droite}</div>
      {children}
    </section>
  );
}
const Ligne = ({ libelle, valeur, couleur }: { libelle: string; valeur: ReactNode; couleur?: string }) => (
  <div style={{ display: "flex", justifyContent: "space-between", gap: 10, padding: "8px 0", borderTop: `1px solid ${BORD_LIGNE}`, fontSize: 13.5 }}>
    <span>{libelle}</span><span style={{ fontWeight: 700, color: couleur, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{valeur}</span>
  </div>
);
function Case({ libelle, valeur, couleur, sous }: { libelle: string; valeur: ReactNode; couleur?: string; sous?: ReactNode }) {
  return (
    <div style={{ border: `1px solid ${BORD}`, borderRadius: 12, padding: "12px 14px", minWidth: 0 }}>
      <div style={{ fontSize: 12.5, color: MUTED }}>{libelle}</div>
      <div style={{ ...CHIFFRE, color: couleur ?? "#1a1a1a", marginTop: 4 }}>{valeur}</div>
      {sous && <div style={SOUS}>{sous}</div>}
    </div>
  );
}

/** Résultat par mois : barres au-dessus et en dessous de zéro, grises pour les mois sans résultat connu */
function GraphAnnee({ mois }: { mois: ReponsePoint["annee"] }) {
  const valeurs = mois.map((m) => m.resultat ?? 0);
  const haut = Math.max(1, ...valeurs), bas = Math.min(0, ...valeurs);
  const L = 600, H = 150, g = 44, col = (L - g) / 12, y = (v: number) => 10 + ((haut - v) / (haut - bas)) * H;
  const reperes = [haut, haut / 2, 0, ...(bas < 0 ? [bas] : [])];
  return (
    <svg viewBox={`0 0 ${L} ${H + 34}`} style={{ width: "100%", height: "auto", display: "block" }} role="img" aria-label="Résultat par mois">
      {reperes.map((v, i) => <g key={i}><line x1={g} x2={L} y1={y(v)} y2={y(v)} stroke={v === 0 ? "#b9b2a5" : "#ece6db"} strokeWidth={1} /><text x={g - 6} y={y(v) + 3.5} textAnchor="end" fontSize={10} fill={FAIBLE}>{Math.abs(v) >= 1000 ? `${Math.round(v / 1000)} k` : Math.round(v)}</text></g>)}
      {mois.map((m, i) => {
        const x = g + i * col + col * 0.2, l = col * 0.6;
        const lib = <text x={x + l / 2} y={H + 26} textAnchor="middle" fontSize={10.5} fill={MUTED}>{date(m.mois + "-01", { month: "short" }).replace(".", "")}</text>;
        if (m.resultat == null) return <g key={m.mois}>{m.ca_ht > 0 && <rect x={x} y={y(0) - 3} width={l} height={3} rx={1.5} fill="#d9d2c4"><title>{`${libMois(m.mois)} : ${m.clos ? "paie pas encore connue" : "mois en cours"}`}</title></rect>}{lib}</g>;
        const h = Math.max(2, Math.abs(y(m.resultat) - y(0)));
        return <g key={m.mois}><rect x={x} y={m.resultat >= 0 ? y(m.resultat) : y(0)} width={l} height={h} rx={3} fill={m.resultat >= 0 ? BON : MAUVAIS} opacity={0.85}><title>{`${libMois(m.mois)} : ${signe(m.resultat)} pour ${eur(m.ca_ht)} de CA HT`}</title></rect>{lib}</g>;
      })}
    </svg>
  );
}

export function VueEnsemble() {
  const bureau = useBureau();
  const { current: etab, etablissements, isGroupView, loading } = useEtablissement();
  // Le choix reste dans la page : « Les deux » additionne les restaurants, sans changer l'établissement du reste de l'appli
  const [choix, setChoix] = useState<string | null>(null);
  const plusieurs = etablissements.length > 1;
  const defaut = plusieurs && (isGroupView || !etab) ? "groupe" : etab?.id ?? etablissements[0]?.id ?? "";
  const actif = choix ?? defaut;
  const etabId = loading ? "" : actif === "groupe" ? etablissements.map((e) => e.id).join(",") : actif;
  const [mois, setMois] = useState<string | null>(null);
  const [annee, setAnnee] = useState<"exercice" | "civile">("exercice");
  const [d, setD] = useState<ReponsePoint | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  useEffect(() => {
    if (!etabId) return;
    let annule = false;
    (async () => {
      try {
        const res = await fetchApi(`/api/pilotage/point?etablissement_id=${etabId}${mois ? `&mois=${mois}` : ""}${annee === "civile" ? "&annee=civile" : ""}`);
        const j = await res.json().catch(() => null);
        if (annule) return;
        if (!res.ok) { setErreur(j?.error ?? `Erreur ${res.status}`); setD(null); } else { setErreur(null); setD(j as ReponsePoint); }
      } catch (e) { if (!annule) setErreur(e instanceof Error ? e.message : "Chargement impossible"); }
    })();
    return () => { annule = true; };
  }, [etabId, mois, annee]);

  const entete = (
    <div style={{ display: "flex", flexWrap: "wrap", alignItems: "flex-end", justifyContent: "space-between", gap: 10 }}>
      <div>
        <h1 style={h1(bureau)}>Vue d&apos;ensemble</h1>
        <div style={{ color: MUTED, fontSize: 13, marginTop: 4 }}>{d ? `${jourLong(d.aujourdhui).replace(/^./, (c) => c.toUpperCase())} : voici où vous en êtes.` : "Où en est le restaurant."}</div>
      </div>
      {plusieurs && <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>{[{ id: "groupe", nom: "Les deux" }, ...etablissements].map((e) => <button key={e.id} type="button" onClick={() => { if (e.id !== actif) { setD(null); setMois(null); setChoix(e.id); } }} aria-pressed={e.id === actif} style={filtre(e.id === actif)}>{e.nom}</button>)}</div>}
    </div>
  );
  if (erreur) return <div style={{ maxWidth: 1100, margin: "0 auto", padding: bureau ? "18px 28px 60px" : "12px 14px 60px", display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 14 }}>{entete}<EtatVide titre="Chargement impossible" texte={erreur} /></div>;
  if (!d) return <div style={{ maxWidth: 1100, margin: "0 auto", padding: bureau ? "18px 28px 60px" : "12px 14px 60px", display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 14 }}>{entete}<Chargement texte="Ventes et charges…" /></div>;

  return <PointContenu d={d} bureau={bureau} entete={entete} onMois={setMois} onAnnee={setAnnee} />;
}

/** Le contenu de la page, une fois les chiffres chargés */
export function PointContenu({ d, bureau, entete, onMois, onAnnee }: { d: ReponsePoint; bureau: boolean; entete: ReactNode; onMois: (m: string) => void; onAnnee?: (a: "exercice" | "civile") => void }) {
  const deux = bureau ? "1fr 1fr" : "1fr";
  const { lecture: l, semaine: s, reperes: seuils } = d;
  const base = l.paliers[0] ?? null;
  const part = 1 - (seuils?.tauxMatiere ?? 30) / 100;
  const manque = base && l.reste < 0 ? Math.round(-l.reste / part) : 0;
  const evoMois = evol(l.ca_ht, d.caAnDernier), evoSemaine = evol(s.ca_ht, s.ca_precedent);
  const connus = d.annee.filter((m) => m.resultat != null);
  const resultatAnnee = connus.reduce((t, m) => t + (m.resultat ?? 0), 0), caConnus = connus.reduce((t, m) => t + m.ca_ht, 0), caAnnee = d.annee.reduce((t, m) => t + m.ca_ht, 0);
  const couleurRatio = (v: number, cible: number) => (v <= cible ? BON : v <= cible + 3 ? ATTENTION : MAUVAIS);
  const enCours = !d.moisClos;

  return (
    <div style={{ maxWidth: 1100, margin: "0 auto", padding: bureau ? "18px 28px 60px" : "12px 14px 60px", display: "grid", gridTemplateColumns: "minmax(0, 1fr)", gap: 14, alignContent: "start" }}>
      {entete}

      <div style={{ display: "grid", gridTemplateColumns: deux, gap: 14 }}>
        <Bloc titre={d.dernierJour ? `Dernière journée · ${jourLong(d.dernierJour.date)}` : "Dernière journée"}>
          {d.dernierJour ? (<>
            <div><span style={CHIFFRE}>{eur(d.dernierJour.ca_ht)}</span> <span style={{ fontSize: 12.5, color: MUTED }}>CA HT</span></div>
            <div>
              <Ligne libelle="Couverts" valeur={d.dernierJour.couverts.toLocaleString("fr-FR")} />
              <Ligne libelle="Ticket moyen HT" valeur={d.dernierJour.couverts > 0 ? eur2(d.dernierJour.ca_ht / d.dernierJour.couverts) : "—"} />
              <Ligne libelle="Reste après la matière" valeur={eur(d.dernierJour.ca_ht * part)} />
            </div>
            <div style={SOUS}>{d.jourEnCours && d.jourEnCours.ca_ht > 0 ? `Aujourd'hui, déjà ${eur(d.jourEnCours.ca_ht)} HT remontés de la caisse.` : "Aujourd'hui : journée en cours."}</div>
          </>) : <div style={SOUS}>Aucune vente remontée.</div>}
        </Bloc>
        <Bloc titre={`Semaine ${s.numero} · du ${date(s.debut, { day: "numeric", month: "short" })} au ${date(s.fin, { day: "numeric", month: "short" })}`} droite={<Link href="/analyse/chiffre-affaires" style={LIEN}>Voir les ventes →</Link>}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 10, flexWrap: "wrap" }}>
            <span><span style={CHIFFRE}>{eur(s.ca_ht)}</span> <span style={{ fontSize: 12.5, color: MUTED }}>CA HT</span></span>
            <span style={{ fontSize: 13, color: MUTED }}>{s.couverts.toLocaleString("fr-FR")} couverts · {s.jours} jour{s.jours > 1 ? "s" : ""} reçu{s.jours > 1 ? "s" : ""}</span>
          </div>
          <div>
            <Ligne libelle="Reste après la matière" valeur={eur(s.marge)} />
            <Ligne libelle="CA moyen par jour reçu" valeur={eur(s.moyenneJour)} />
            <Ligne libelle={`Mêmes jours de la semaine ${s.numero > 1 ? s.numero - 1 : "d'avant"}`} valeur={evoSemaine ?? "—"} couleur={evoSemaine ? (s.ca_ht >= s.ca_precedent ? BON : MAUVAIS) : undefined} />
          </div>
        </Bloc>
      </div>

      <Bloc titre={<>Le mois · {libMois(d.mois)} {enCours && <span style={{ ...pastille(ATTENTION), marginLeft: 6, textTransform: "none", letterSpacing: 0 }}>en cours</span>}</>}
        droite={<span style={{ display: "flex", gap: 6, alignItems: "center" }}>
          <button type="button" onClick={() => onMois(moisPlus(d.mois, -1))} style={{ ...BTN, padding: "4px 10px" }} aria-label="Mois précédent">←</button>
          <button type="button" onClick={() => onMois(moisPlus(d.mois, 1))} disabled={d.mois >= d.aujourdhui.slice(0, 7)} style={{ ...BTN, padding: "4px 10px", opacity: d.mois >= d.aujourdhui.slice(0, 7) ? 0.4 : 1 }} aria-label="Mois suivant">→</button>
        </span>}>
        <div style={{ display: "grid", gridTemplateColumns: bureau ? "repeat(4, 1fr)" : "1fr 1fr", gap: 10 }}>
          <Case libelle="CA HT" valeur={eur(l.ca_ht)} sous={<>{evoMois ? <>{evoMois} vs {libMois(moisPlus(d.mois, -12))}{enCours ? ", au même jour" : ""}</> : "pas de comparaison un an plus tôt"}<br />{l.couverts.toLocaleString("fr-FR")} couverts · ticket {eur2(l.ticket)}</>} />
          <Case libelle={enCours ? "Reste à ce jour" : "Reste du mois"} valeur={base ? signe(l.reste) : "—"} couleur={base ? (l.reste >= 0 ? BON : MAUVAIS) : undefined}
            sous={base ? <>après la matière ({pct(seuils!.tauxMatiere)}), l&apos;équipe et les charges ({eur(base.fixes)})</> : "pas assez d'historique pour estimer les charges"} />
          <Case libelle="Charges du mois" valeur={!base ? "—" : base.atteintLe ? "couvertes" : "pas encore"} couleur={!base ? undefined : base.atteintLe ? BON : ATTENTION}
            sous={!base ? null : base.atteintLe ? <>depuis le {jourLong(base.atteintLe)}</> : <>encore {eur(manque)} de CA HT à faire</>} />
          <div style={{ border: `1px solid ${BORD}`, borderRadius: 12, padding: "12px 14px", minWidth: 0 }}>
            <div style={{ fontSize: 12.5, color: MUTED }}>Ratios {d.ratios ? `de ${libMois(d.ratios.mois)}` : ""}</div>
            {d.ratios ? ([["matière", d.ratios.matiere, d.objectifs.matiere], ["équipe", d.ratios.masse, d.objectifs.masse], ["matière + équipe", d.ratios.prime, 68]] as [string, number, number][]).map(([lib, v, cible]) => (
              <div key={lib} style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 13.5, marginTop: 6 }}>
                <span><span style={{ display: "inline-block", width: 8, height: 8, borderRadius: "50%", background: couleurRatio(v, cible), marginRight: 7 }} />{lib}</span>
                <span style={{ fontWeight: 700, fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }} title={`objectif ${pct(cible)}`}>{pct(v)}</span>
              </div>
            )) : <div style={SOUS}>aucun mois clos avec la paie connue</div>}
            {d.ratios && <div style={{ ...SOUS, fontSize: 11.5 }}>dernier mois dont la paie est connue</div>}
          </div>
        </div>
        {l.paliers.length > 1 && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: "6px 8px", alignItems: "center", fontSize: 12.5, color: MUTED }}>
            {l.paliers.map((p) => <span key={p.cle} style={pastille(p.atteintLe ? BON : MUTED, p.atteintLe ? undefined : "rgba(0,0,0,0.06)")}>{p.libelle} : {p.atteintLe ? `le ${date(p.atteintLe, { day: "numeric", month: "short" })}` : `${eur(p.fixes)} à couvrir`}</span>)}
          </div>
        )}
        <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
          <Link href="/analyse/marge" style={LIEN}>Du chiffre d&apos;affaires au résultat →</Link>
          <Link href="/objectifs" style={LIEN}>Seuils et réglages →</Link>
        </div>
      </Bloc>

      <Bloc titre={d.anneeLibelle} droite={<span style={{ display: "inline-flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        {onAnnee && <span style={{ display: "inline-flex", gap: 6 }}>{([["exercice", "Exercice (oct. → sept.)"], ["civile", "Année civile"]] as ["exercice" | "civile", string][]).map(([k, lib]) => <button key={k} type="button" onClick={() => onAnnee(k)} aria-pressed={d.anneeMode === k} style={filtre(d.anneeMode === k)}>{lib}</button>)}</span>}
        <Link href="/analyse/charges" style={LIEN}>Les charges, poste par poste →</Link>
      </span>}>
        <div style={{ display: "grid", gridTemplateColumns: bureau ? "minmax(240px, 2fr) 3fr" : "1fr", gap: 18, alignItems: "center" }}>
          <div>
            <Ligne libelle={`Résultat cumulé (${connus.length} mois connus)`} valeur={connus.length ? signe(resultatAnnee) : "—"} couleur={connus.length ? (resultatAnnee >= 0 ? BON : MAUVAIS) : undefined} />
            <Ligne libelle={d.anneeMode === "civile" ? "CA HT de l'année" : "CA HT de l'exercice"} valeur={eur(caAnnee)} />
            <Ligne libelle="Résultat sur CA" valeur={caConnus > 0 ? pct((resultatAnnee / caConnus) * 100) : "—"} />
            <div style={SOUS}>Résultat : CA HT moins toutes les dépenses Pennylane du mois, direction comprise, avant emprunts et impôt. Un mois n&apos;apparaît qu&apos;une fois sa paie passée en banque.</div>
          </div>
          <div>
            <GraphAnnee mois={d.annee} />
            <div style={{ display: "flex", gap: 14, flexWrap: "wrap", fontSize: 12, color: MUTED, justifyContent: "center" }}>
              {([[BON, "Mois gagnant", d.annee.filter((m) => (m.resultat ?? 0) > 0).length], [MAUVAIS, "Mois en perte", d.annee.filter((m) => m.resultat != null && m.resultat < 0).length], ["#d9d2c4", "Pas encore connu", d.annee.filter((m) => m.resultat == null && m.ca_ht > 0).length]] as [string, string, number][]).map(([c, lib, n]) => (
                <span key={lib}><span style={{ display: "inline-block", width: 10, height: 10, borderRadius: 2, background: c, marginRight: 6 }} />{lib} <b style={{ color: "#1a1a1a" }}>{n}</b></span>
              ))}
            </div>
          </div>
        </div>
      </Bloc>

      <section style={CADRE}>
        <div style={{ padding: "14px 16px 10px" }}><span style={INTERTITRE}>Détail des journées · {libMois(d.mois)}</span></div>
        {l.jours.length === 0 ? <EtatVide compact icone="recherche" titre="Aucune journée" texte="Pas de vente remontée sur ce mois." /> : (
          <div style={{ overflowX: "auto" }}>
            <table style={{ borderCollapse: "collapse", width: "100%" }}>
              <thead><tr>
                <th style={{ ...TH, padding: 0, width: 6 }} />
                <th style={TH}>Jour</th>
                {bureau && <th style={{ ...TH, textAlign: "right" }}>Couverts</th>}
                <th style={{ ...TH, textAlign: "right" }}>CA HT</th>
                {bureau && <th style={{ ...TH, textAlign: "right" }}>Ticket moyen</th>}
                {bureau && <th style={{ ...TH, textAlign: "right" }}>Reste après matière</th>}
                <th style={{ ...TH, textAlign: "right" }}>Cumul du mois</th>
              </tr></thead>
              <tbody>
                {l.jours.map((j) => {
                  const n: CSSProperties = { ...TD, textAlign: "right", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" };
                  const bascule = base?.atteintLe === j.date;
                  return (
                    <tr key={j.date} style={bascule ? { background: "#f3f6f1" } : undefined}>
                      <td style={liseret(!base ? BORD : j.cumul >= 0 ? BON : MAUVAIS)} />
                      <td style={{ ...TD, whiteSpace: "nowrap" }}>{date(j.date, { weekday: "short", day: "2-digit", month: "2-digit" })}{bascule && bureau && <span style={{ ...pastille(BON), marginLeft: 8 }}>charges couvertes</span>}</td>
                      {bureau && <td style={n}>{j.couverts.toLocaleString("fr-FR")}</td>}
                      <td style={{ ...n, fontWeight: 600 }}>{eur(j.ca_ht)}</td>
                      {bureau && <td style={{ ...n, color: MUTED }}>{j.couverts > 0 ? eur2(j.ticket) : "—"}</td>}
                      {bureau && <td style={n}>{eur(j.marge)}</td>}
                      <td style={{ ...n, fontWeight: 700, color: !base ? MUTED : j.cumul >= 0 ? BON : MAUVAIS }}>{base ? signe(j.cumul) : "—"}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {d.sansReperes.length > 0 && <div style={{ ...SOUS, padding: "10px 16px 0", marginTop: 0, color: ATTENTION }}>{d.sansReperes.join(", ")} : pas assez d&apos;historique pour estimer ses charges. Ses ventes sont comptées, pas ses charges.</div>}
        {base && <div style={{ ...SOUS, padding: "10px 16px 14px", marginTop: 0 }}>Le cumul part de −{eur(base.fixes)} : l&apos;équipe ({eur(seuils!.equipe)}) et les charges avec le loyer ({eur(seuils!.exploitation)}), à leur niveau des derniers mois. Chaque journée y ajoute ce qu&apos;elle laisse une fois la matière payée ({pct(seuils!.tauxMatiere)} du CA). C&apos;est une estimation : le résultat réel du mois se lit dans Résultat, une fois les factures et la paie passées.</div>}
      </section>
    </div>
  );
}
