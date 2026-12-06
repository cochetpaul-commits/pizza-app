"use client";

import { Cadre, Note } from "@/components/analyse/Blocs";
import { GraphBarres } from "@/components/analyse/GraphBarres";
import { Tuile } from "@/components/ui/Tuile";
import { ACCENT, ATTENTION, CADRE, TD, TH, liseret, MUTED, BON, MAUVAIS } from "@/components/ui/charte";
import { useBureau } from "@/hooks/useBureau";
import type { ReponseObjectifs } from "@/app/api/objectifs/route";
import { plancherHebdoTtc, plancherMensuelHt, servicesType, seuilsCroisiere } from "@/lib/objectifs";
import { eur, libMois, num, pct, Pastille } from "./commun";

/** Onglet Rythme de croisière : le plancher, le CA par mois face au plancher, le service type */
export function Rythme({ d }: { d: ReponseObjectifs }) {
  const bureau = useBureau();
  const { reglages: r } = d;
  const plancherMois = plancherMensuelHt(r.plancher, r.ttcHt);
  const plancherService = r.plancher.couverts * r.plancher.tm;
  const mois = d.mois.filter((m) => m.ca_ht > 0 || m.clos);
  const dernierClos = [...mois].reverse().find((m) => m.clos && m.ca_ht > 0);
  const enCours = d.mois[d.mois.length - 1];
  const types = servicesType(d.services);
  // Les trois seuils : d'après les mois clos (le mois en cours est partiel)
  const seuils = seuilsCroisiere(d.mois.filter((m) => m.clos && m.ca_ht > 0), r);
  const COULEUR_SEUIL = { exploitation: MAUVAIS, direction: ATTENTION, emprunts: BON } as const;
  const atteint = seuils ? [...seuils.seuils].reverse().find((x) => seuils.caMoyen >= x.caHt) ?? null : null;
  const nbServices = types.length;
  return (
    <div style={{ display: "grid", gap: 14 }}>
      <div style={{ display: "grid", gridTemplateColumns: bureau ? "repeat(4, 1fr)" : "repeat(2, 1fr)", gap: 8 }}>
        <Tuile libelle="Plancher mensuel HT" valeur={eur(plancherMois)} couleur="#1a1a1a" icone="euro" sous={`${r.plancher.couverts} × ${r.plancher.tm} € TTC × ${r.plancher.services} services`} />
        <Tuile libelle="Couverts par semaine" valeur={num(r.plancher.couverts * r.plancher.services)} couleur="#1a1a1a" icone="couverts" sous={`${eur(plancherHebdoTtc(r.plancher))} TTC par semaine`} />
        <Tuile libelle={dernierClos ? `Couverts par service, ${libMois(dernierClos.mois)}` : "Couverts par service"} valeur={dernierClos && dernierClos.services ? num(dernierClos.couverts / dernierClos.services) : "—"}
          couleur={dernierClos && dernierClos.services && dernierClos.couverts / dernierClos.services >= r.plancher.couverts ? BON : MAUVAIS} icone="ticket"
          sous={dernierClos ? `${num(dernierClos.couverts)} couverts, ${dernierClos.services} services · ${dernierClos.couverts ? eur(dernierClos.ca_ttc / dernierClos.couverts, 1) : "—"} TTC` : "pas encore de mois clos"} />
        <Tuile libelle={`${libMois(enCours.mois)} au ${d.aujourdhui.slice(8, 10)}`} valeur={eur(enCours.ca_ht)} couleur={enCours.ca_ht >= plancherMois ? BON : "#1a1a1a"} icone="euro"
          sous={enCours.services ? `${num(enCours.couverts / enCours.services)} couverts / service · ${enCours.couverts ? eur(enCours.ca_ttc / enCours.couverts, 1) : "—"} TTC` : "pas encore de vente"} />
      </div>

      {seuils && (
        <Cadre titre="Les trois seuils" sous={`À partir de quel chiffre d'affaires le restaurant tient, puis gagne de l'argent. Calculé sur les ${seuils.nbMois} derniers mois clos.`} sansMarge>
          <div style={{ padding: "10px 16px 0", fontSize: 13.5 }}>
            Moyenne des {seuils.nbMois} mois : <b>{eur(seuils.caMoyen)} HT par mois</b>.{" "}
            {atteint ? <>C&apos;est au-dessus du seuil « {atteint.libelle.toLowerCase()} » ({eur(atteint.caHt)}).</> : <>C&apos;est en dessous du premier seuil ({eur(seuils.seuils[0].caHt)}).</>}
            {atteint && atteint.cle !== "emprunts" ? <> Il manque {eur(seuils.seuils[seuils.seuils.indexOf(atteint) + 1].caHt - seuils.caMoyen)} par mois pour le seuil suivant.</> : null}
          </div>
          <div style={{ ...CADRE, border: 0, borderRadius: 0, marginTop: 10, overflowX: "auto" }}>
            <table style={{ borderCollapse: "collapse", width: "100%" }}>
              <thead><tr>
                <th style={{ ...TH, padding: 0, width: 6 }} /><th style={TH}>Seuil</th><th style={{ ...TH, textAlign: "right" }}>{bureau ? "CA HT par mois" : "CA HT / mois"}</th>
                {bureau && <th style={{ ...TH, textAlign: "right" }}>Couverts par mois</th>}<th style={{ ...TH, textAlign: "right" }}>{bureau ? "Couverts par service" : "Couv. / service"}</th><th style={{ ...TH, textAlign: "right" }}>{bureau ? "Mois au-dessus" : "Mois"}</th>
              </tr></thead>
              <tbody>
                {seuils.seuils.map((x, i) => (
                  <tr key={x.cle}>
                    <td style={liseret(COULEUR_SEUIL[x.cle])} />
                    <td style={TD}><div style={{ fontWeight: 600 }}>{i + 1}. {x.libelle}</div><div style={{ fontSize: 11.5, color: MUTED }}>{x.detail}</div></td>
                    <td style={{ ...TD, textAlign: "right", fontVariantNumeric: "tabular-nums", fontWeight: 700, whiteSpace: "nowrap" }}>{eur(x.caHt)}</td>
                    {bureau && <td style={{ ...TD, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{num(x.couverts)}</td>}
                    <td style={{ ...TD, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{num(x.couvertsService)}</td>
                    <td style={{ ...TD, textAlign: "right", whiteSpace: "nowrap" }}><Pastille niveau={x.moisAuDessus >= seuils.nbMois / 2 ? "bon" : "mauvais"}>{x.moisAuDessus} / {seuils.nbMois}</Pastille></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div style={{ padding: "10px 16px 14px" }}>
            <Note>Hypothèses : achats à {pct(seuils.tauxMatiere, 1)} du CA HT (réel) ; équipe à {eur(seuils.equipe)} par mois ({seuils.moisPaie ? `moyenne des ${seuils.moisPaie} dernières paies, hors primes et soldes` : "estimée d'après l'objectif de masse salariale"}) ; charges d&apos;exploitation à {eur(seuils.exploitation)} par mois, loyer de {eur(seuils.loyer)} compris ; direction {eur(seuils.direction)} et emprunts {eur(seuils.emprunts)} par mois, repris des réglages. Ticket moyen {eur(seuils.ticketHt, 2)} HT par couvert, {num(seuils.servicesMois)} services par mois. L&apos;équipe et les charges sont comptées comme fixes. Les amortissements et l&apos;impôt ne sont pas dans l&apos;appli : au-dessus du troisième seuil il reste de la trésorerie, pas encore le bénéfice comptable.</Note>
          </div>
        </Cadre>
      )}

      <Cadre titre="Chiffre d'affaires HT par mois" sous="Ventes Popina, hors annulations. Trait noir : le plancher réglé. Trait vert : le troisième seuil, au-dessus duquel il reste de l'argent.">
        <GraphBarres etiquettes={mois.map((m) => libMois(m.mois))} format={(v) => eur(v)}
          series={[{ libelle: "CA HT réalisé", couleur: ACCENT, valeurs: mois.map((m) => m.ca_ht) }, { libelle: "Plancher", couleur: "#1a1a1a", valeurs: mois.map(() => plancherMois), courbe: true },
            ...(seuils ? [{ libelle: "Seuil 3 : direction et emprunts payés", couleur: BON, valeurs: mois.map(() => seuils.seuils[2].caHt), courbe: true }] : [])]} />
        <Note>Le mois en cours est partiel. Objectif : chaque mois au-dessus du plancher, et un été qui finance l&apos;hiver.</Note>
      </Cadre>

      <div style={{ display: "grid", gridTemplateColumns: bureau ? "3fr 2fr" : "1fr", gap: 14, alignItems: "start" }}>
        <Cadre titre="Un service type" sous={`Moyenne par service des huit dernières semaines pleines · ${nbServices} services par semaine`} sansMarge>
          <div style={{ ...CADRE, border: 0, borderRadius: 0, marginTop: 10 }}>
            <table style={{ borderCollapse: "collapse", width: "100%", tableLayout: "fixed" }}>
              {/* Autant de colonnes que de cellules : sur téléphone la colonne CA HT n'existe pas (06/12/2026 : une colonne vide de largeur 0 décalait tout, le ticket moyen passait sous la pastille) */}
              <colgroup><col style={{ width: 6 }} /><col /><col style={{ width: bureau ? 70 : 62 }} />{bureau && <col style={{ width: 80 }} />}<col style={{ width: bureau ? 70 : 66 }} /><col style={{ width: bureau ? 110 : 92 }} /></colgroup>
              <thead><tr>
                <th style={{ ...TH, padding: 0 }} /><th style={TH}>Service</th><th style={{ ...TH, textAlign: "right" }}>Couverts</th>
                {bureau && <th style={{ ...TH, textAlign: "right" }}>CA HT</th>}<th style={{ ...TH, textAlign: "right" }}>TM TTC</th><th style={{ ...TH, textAlign: "right" }}>vs plancher</th>
              </tr></thead>
              <tbody>
                {types.map((t) => {
                  const ecart = t.ca_ttc - plancherService;
                  return (
                    <tr key={t.libelle}>
                      <td style={liseret(ecart >= 0 ? BON : MAUVAIS)} />
                      <td style={{ ...TD, whiteSpace: "nowrap", fontWeight: 600 }}>{t.libelle}</td>
                      <td style={{ ...TD, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{num(t.couverts)}</td>
                      {bureau && <td style={{ ...TD, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{eur(t.ca_ht)}</td>}
                      <td style={{ ...TD, textAlign: "right", fontVariantNumeric: "tabular-nums", whiteSpace: "nowrap" }}>{eur(t.tmTtc, 1)}</td>
                      <td style={{ ...TD, textAlign: "right", whiteSpace: "nowrap", paddingLeft: 4 }}><Pastille niveau={ecart >= 0 ? "bon" : "mauvais"}>{ecart >= 0 ? "+" : "−"}{num(Math.abs(ecart))} €</Pastille></td>
                    </tr>
                  );
                })}
                {types.length === 0 && <tr><td colSpan={6} style={{ ...TD, color: MUTED, textAlign: "center", padding: 20 }}>Pas de vente sur les huit dernières semaines.</td></tr>}
              </tbody>
            </table>
          </div>
        </Cadre>
        <Cadre titre="Comment le suivi se lit">
          <div style={{ display: "grid", gap: 10, fontSize: 13.5, lineHeight: 1.45 }}>
            <div><b>Jour.</b> Après chaque clôture : couverts et CA du service contre le plancher ({r.plancher.couverts} × {r.plancher.tm} € = {eur(plancherService)} TTC). Vert au-dessus, rouge en dessous deux services de suite.</div>
            <div><b>Semaine.</b> Le lundi : CA de la semaine contre le plancher hebdo ({eur(plancherHebdoTtc(r.plancher))} TTC), achats commandés contre le budget achats de la semaine ({pct(r.objectifs.achats_matieres, 0)} du CA HT).</div>
            <div><b>Mois.</b> Le 5 du mois suivant : chaque poste Pennylane contre son budget (onglet Budget), masse salariale courante contre le ratio.</div>
          </div>
        </Cadre>
      </div>
    </div>
  );
}
