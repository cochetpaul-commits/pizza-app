"use client";

import { useState, type ReactNode } from "react";
import { ATTENTION, BON, BORD, BORD_LIGNE, BTN, CADRE, CHAMP, INTERTITRE, MAUVAIS, MUTED, OSWALD, filtre } from "@/components/ui/charte";
import { useBureau } from "@/hooks/useBureau";
import type { ReponseObjectifs } from "@/app/api/objectifs/route";
import { seuilsCroisiere } from "@/lib/objectifs";
import { chiffrerPrestation, hausserPrix, ouvrirService, recruter, viserResultat, type Base } from "@/lib/scenarios";
import { Champ, eur, num, pct } from "./commun";

/**
 * Et si… : les questions simples (08/12/2026). Une question, quelques chiffres à saisir, une réponse en clair.
 * Les repères (part de matière, ticket moyen, services par mois, charges du mois) viennent des mois clos ;
 * rien n'est enregistré ici.
 */
type Cle = "service" | "prix" | "recruter" | "resultat" | "prestation";
const QUESTIONS: { cle: Cle; libelle: string; titre: string }[] = [
  { cle: "service", libelle: "Ouvrir un service ou un jour", titre: "Faut-il ouvrir ce service en plus ?" },
  { cle: "prix", libelle: "Changer les prix", titre: "Ce qu'une hausse de prix rapporte, en théorie" },
  { cle: "recruter", libelle: "Recruter", titre: "Ce qu'une embauche demande de rentrées" },
  { cle: "resultat", libelle: "Viser un résultat", titre: "Partir du résultat que vous voulez" },
  { cle: "prestation", libelle: "Chiffrer une prestation", titre: "Chiffrer une prestation hors carte" },
];

const Reponse = ({ libelle, valeur, couleur, fort }: { libelle: ReactNode; valeur: ReactNode; couleur?: string; fort?: boolean }) => (
  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", gap: 12, padding: "9px 0", borderTop: `1px solid ${BORD_LIGNE}` }}>
    <span style={{ fontSize: 13.5 }}>{libelle}</span>
    <span style={{ fontFamily: fort ? OSWALD : undefined, fontWeight: 700, fontSize: fort ? 22 : 14, color: couleur ?? "#1a1a1a", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{valeur}</span>
  </div>
);
const Phrase = ({ children, couleur }: { children: ReactNode; couleur?: string }) => <div style={{ fontSize: 13.5, padding: "10px 12px", borderRadius: 10, background: "#f7f3ec", boxShadow: `inset 6px 0 0 ${couleur ?? BORD}`, lineHeight: 1.45 }}>{children}</div>;

export function Scenarios({ d }: { d: ReponseObjectifs }) {
  const bureau = useBureau();
  const s = seuilsCroisiere(d.mois.filter((m) => m.clos && m.ca_ht > 0), d.reglages);
  const [q, setQ] = useState<Cle>("service");
  // Hypothèses de chaque question
  const [sv, setSv] = useState({ couverts: 40, ticketHt: Math.round(s?.ticketHt ?? 30), personnel: 300, autres: 60, ouvertures: 4 });
  const [hausse, setHausse] = useState(3);
  const [cout, setCout] = useState(2800);
  const [vise, setVise] = useState(5000);
  const [pr, setPr] = useState({ nom: "", personnes: 30, prixHt: 45, couts: 0, matiere: 0, aLaMain: false });
  if (!s) return <div style={{ ...CADRE, padding: 16, fontSize: 13.5, color: MUTED }}>Pas assez de mois clos pour poser les repères (chiffre d&apos;affaires, couverts, services).</div>;

  const base: Base = { tauxMatiere: s.tauxMatiere, ticketHt: s.ticketHt, servicesMois: s.servicesMois, caMois: s.caMoyen, couvertsMois: s.ticketHt > 0 ? s.caMoyen / s.ticketHt : 0, fixes: s.equipe + s.exploitation + s.direction };
  const question = QUESTIONS.find((x) => x.cle === q)!;
  const colonnes = bureau ? "repeat(3, 1fr)" : "1fr 1fr";
  const signe = (n: number) => `${n >= 0 ? "+" : "−"}${eur(Math.abs(n))}`;

  let contenu: ReactNode = null;
  if (q === "service") {
    const r = ouvrirService(base, sv);
    contenu = (<>
      <div style={{ display: "grid", gridTemplateColumns: colonnes, gap: 12 }}>
        <Champ libelle="Couverts attendus par ouverture" valeur={sv.couverts} onChange={(x) => setSv((v) => ({ ...v, couverts: x }))} />
        <Champ libelle="Ticket moyen HT attendu" valeur={sv.ticketHt} onChange={(x) => setSv((v) => ({ ...v, ticketHt: x }))} suffixe="€" source={`moyenne actuelle : ${eur(s.ticketHt, 2)}`} />
        <Champ libelle="Ouvertures par mois" valeur={sv.ouvertures} onChange={(x) => setSv((v) => ({ ...v, ouvertures: x }))} />
        <Champ libelle="Personnel en plus par ouverture" valeur={sv.personnel} onChange={(x) => setSv((v) => ({ ...v, personnel: x }))} pas={10} suffixe="€" source="extras, heures en plus, charges comprises" />
        <Champ libelle="Autres coûts par ouverture" valeur={sv.autres} onChange={(x) => setSv((v) => ({ ...v, autres: x }))} pas={10} suffixe="€" source="énergie, consommables" />
      </div>
      <div>
        <Reponse libelle="Gain par ouverture" valeur={signe(r.gain)} couleur={r.gain >= 0 ? BON : MAUVAIS} fort />
        <Reponse libelle={`Gain sur le mois (${num(sv.ouvertures)} ouvertures)`} valeur={signe(r.gainMois)} couleur={r.gainMois >= 0 ? BON : MAUVAIS} />
      </div>
      <Phrase couleur={r.gain >= 0 ? BON : MAUVAIS}>{r.couvertsMini != null ? <>Rentable dès <b>{num(r.couvertsMini)} couverts</b> par ouverture avec ces hypothèses. {r.gain >= 0 ? "Vous en attendez davantage : l'ouverture se paie." : "Vous en attendez moins : l'ouverture coûte plus qu'elle ne rapporte."}</> : "Indiquez un ticket moyen."}</Phrase>
    </>);
  } else if (q === "prix") {
    const r = hausserPrix(base, hausse);
    contenu = (<>
      <div style={{ display: "grid", gridTemplateColumns: colonnes, gap: 12 }}><Champ libelle="Hausse moyenne des prix" valeur={hausse} onChange={setHausse} pas={0.5} suffixe="%" /></div>
      <div>
        <Reponse libelle="Chiffre d'affaires en plus par mois" valeur={signe(r.caEnPlus)} couleur={BON} fort />
        <Reponse libelle="Ticket moyen HT" valeur={<>{eur(r.ticketAvant, 2)} → {eur(r.ticketApres, 2)}</>} />
        <Reponse libelle="Sur un an" valeur={signe(r.parAn)} />
      </div>
      <Phrase couleur={ATTENTION}>À fréquentation égale : la matière ne coûte pas plus cher, tout ce chiffre d&apos;affaires en plus reste. En pratique une hausse fait perdre quelques couverts ; au-delà de 3 à 4 % d&apos;un coup, elle se voit.</Phrase>
    </>);
  } else if (q === "recruter") {
    const r = recruter(base, cout);
    contenu = (<>
      <div style={{ display: "grid", gridTemplateColumns: colonnes, gap: 12 }}><Champ libelle="Coût mensuel chargé du poste" valeur={cout} onChange={setCout} pas={50} suffixe="€" source="brut + charges patronales" /></div>
      <div>
        <Reponse libelle="Chiffre d'affaires HT en plus par mois" valeur={eur(r.caEnPlus)} fort />
        <Reponse libelle={`En couverts (ticket moyen ${eur(s.ticketHt, 2)} HT)`} valeur={`${num(r.couvertsMois)} par mois`} />
        <Reponse libelle={`Par service (${num(s.servicesMois)} services par mois)`} valeur={r.couvertsService != null ? `${r.couvertsService.toLocaleString("fr-FR")} couverts de plus` : "—"} />
      </div>
      <Phrase>L&apos;embauche est payée si elle fait venir, ou permet de servir, <b>{r.couvertsService != null ? r.couvertsService.toLocaleString("fr-FR") : "—"} couverts de plus par service</b>. Si elle soulage seulement l&apos;équipe, elle pèse sur le résultat du même montant.</Phrase>
    </>);
  } else if (q === "resultat") {
    const r = viserResultat(base, vise);
    contenu = (<>
      <div style={{ display: "grid", gridTemplateColumns: colonnes, gap: 12 }}><Champ libelle="Résultat mensuel visé" valeur={vise} onChange={setVise} pas={500} suffixe="€" source="une fois l'équipe, les charges et la direction payées, avant emprunts" /></div>
      <div>
        <Reponse libelle="Chiffre d'affaires HT à faire par mois" valeur={eur(r.ca)} fort />
        <Reponse libelle={`En couverts (ticket moyen ${eur(s.ticketHt, 2)} HT)`} valeur={`${num(r.couvertsMois)} par mois`} />
        <Reponse libelle="Par service" valeur={r.couvertsService != null ? `${num(r.couvertsService)} couverts` : "—"} />
        <Reponse libelle={`Face à la moyenne des ${s.nbMois} derniers mois (${eur(s.caMoyen)})`} valeur={r.ecart <= 0 ? "déjà atteint" : `encore ${eur(r.ecart)}`} couleur={r.ecart <= 0 ? BON : ATTENTION} />
      </div>
    </>);
  } else {
    const r = chiffrerPrestation({ personnes: pr.personnes, prixHt: pr.prixHt, tauxMatiere: s.tauxMatiere, matiere: pr.aLaMain ? pr.matiere : null, couts: pr.couts });
    contenu = (<>
      <label style={{ display: "grid", gap: 4, fontSize: 12, color: MUTED }}>Intitulé (mariage, séminaire, privatisation)
        <input value={pr.nom} onChange={(e) => setPr((v) => ({ ...v, nom: e.target.value }))} style={{ ...CHAMP, width: "100%" }} />
      </label>
      <div style={{ display: "grid", gridTemplateColumns: colonnes, gap: 12 }}>
        <Champ libelle="Nombre de personnes" valeur={pr.personnes} onChange={(x) => setPr((v) => ({ ...v, personnes: x }))} />
        <Champ libelle="Prix HT par personne" valeur={pr.prixHt} onChange={(x) => setPr((v) => ({ ...v, prixHt: x }))} suffixe="€" />
        <Champ libelle="Ce que la prestation coûte en plus" valeur={pr.couts} onChange={(x) => setPr((v) => ({ ...v, couts: x }))} pas={50} suffixe="€" source="extras, location, décoration, prestataire, transport" />
        {pr.aLaMain && <Champ libelle="Matière chiffrée à la main" valeur={pr.matiere} onChange={(x) => setPr((v) => ({ ...v, matiere: x }))} pas={10} suffixe="€" />}
      </div>
      <div><button type="button" onClick={() => setPr((v) => ({ ...v, aLaMain: !v.aLaMain, matiere: v.aLaMain ? v.matiere : Math.round(v.personnes * v.prixHt * (s.tauxMatiere / 100)) }))} style={BTN}>{pr.aLaMain ? `Revenir au taux habituel (${pct(s.tauxMatiere)})` : "Chiffrer la matière moi-même"}</button></div>
      <div>
        <Reponse libelle="Chiffre d'affaires HT de la prestation" valeur={eur(r.ca)} />
        <Reponse libelle={pr.aLaMain ? "Matière chiffrée" : `Matière estimée au taux habituel (${pct(s.tauxMatiere)})`} valeur={`−${eur(r.matiere)}`} />
        <Reponse libelle="Ce que la prestation laisse, ses propres coûts payés" valeur={signe(r.reste)} couleur={r.reste >= 0 ? BON : MAUVAIS} fort />
        <Reponse libelle="Part du prix qui reste" valeur={r.partRestante != null ? pct(r.partRestante) : "—"} />
        <Reponse libelle="Prix plancher par personne" valeur={r.plancher != null && (pr.couts > 0 || pr.aLaMain) ? `${eur(r.plancher, 2)} HT` : "chiffrez ce qu'elle coûte en plus"} />
      </div>
      <Phrase>Les charges fixes ne se comptent pas ici : elles tombent de toute façon. Ce chiffrage sert à fixer un prix, ce n&apos;est pas le devis : tout est hors taxes et rien n&apos;est enregistré.</Phrase>
    </>);
  }

  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>{QUESTIONS.map((x) => <button key={x.cle} type="button" onClick={() => setQ(x.cle)} aria-pressed={q === x.cle} style={filtre(q === x.cle)}>{x.libelle}</button>)}</div>
      <section style={{ ...CADRE, padding: "14px 16px 16px", display: "grid", gap: 14 }}>
        <div style={{ fontFamily: OSWALD, fontWeight: 700, fontSize: 17, textTransform: "uppercase", letterSpacing: ".03em" }}>{question.titre}</div>
        {contenu}
      </section>
      <div style={{ fontSize: 12.5, color: MUTED, lineHeight: 1.5 }}>
        <span style={INTERTITRE}>Repères utilisés</span><br />
        Sur {s.nbMois} mois clos : matière {pct(s.tauxMatiere)} du CA HT, ticket moyen {eur(s.ticketHt, 2)} HT, {num(s.servicesMois)} services par mois, {eur(s.caMoyen)} de CA HT par mois.
        Chaque mois : équipe {eur(s.equipe)}, charges et loyer {eur(s.exploitation)}, direction {eur(s.direction)}.
      </div>
    </div>
  );
}
