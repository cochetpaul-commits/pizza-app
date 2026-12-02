import React from "react";
import { Document, Page, Text, View } from "@react-pdf/renderer";
import { evolution, moisDeComparaison, parCouvert, parJour, type RecapMois, type VentesMois } from "@/lib/clotureMois";
import { entier, eur, libelleMois, moisCourt, pct, type VentesRecap } from "@/lib/clotureMoisPdf";

/**
 * Récap mensuel des clôtures au format A4 (02/12/2026, demande de Paul : à envoyer au comptable). Mêmes chiffres
 * que le ticket de caisse (clotureMoisPdf), mis en tableaux sur une page, le détail par jour à la suite.
 */
const NOIR = "#1a1a1a", GRIS = "#777", TRAIT = "#d9d2c5", FOND = "#f5f1ea";
const JOURS = ["dim.", "lun.", "mar.", "mer.", "jeu.", "ven.", "sam."];

type Col = { titre: string; w: number; droite?: boolean };
type Ligne = { c: string[]; gras?: boolean };

function Tableau({ titre, cols, lignes, note }: { titre: string; cols: Col[]; lignes: Ligne[]; note?: string }) {
  return (
    <View style={{ marginBottom: 12 }} wrap={false}>
      <Text style={{ fontFamily: "Helvetica-Bold", fontSize: 9, letterSpacing: 0.6, marginBottom: 4 }}>{titre.toUpperCase()}</Text>
      <View style={{ flexDirection: "row", backgroundColor: FOND, borderTopWidth: 0.7, borderBottomWidth: 0.7, borderColor: TRAIT, paddingVertical: 3 }}>
        {cols.map((c, i) => <Text key={i} style={{ width: `${c.w}%`, fontFamily: "Helvetica-Bold", fontSize: 7.5, color: GRIS, textAlign: c.droite ? "right" : "left", paddingHorizontal: 4 }}>{c.titre}</Text>)}
      </View>
      {lignes.map((l, k) => (
        <View key={k} style={{ flexDirection: "row", borderBottomWidth: 0.5, borderColor: TRAIT, paddingVertical: 3, ...(l.gras ? { backgroundColor: FOND } : {}) }}>
          {l.c.map((x, i) => <Text key={i} style={{ width: `${cols[i].w}%`, fontSize: 8.5, fontFamily: l.gras ? "Helvetica-Bold" : "Helvetica", textAlign: cols[i].droite ? "right" : "left", paddingHorizontal: 4 }}>{x}</Text>)}
        </View>
      ))}
      {note ? <Text style={{ fontSize: 7, color: GRIS, marginTop: 3 }}>{note}</Text> : null}
    </View>
  );
}

function Chiffre({ libelle, valeur, sous }: { libelle: string; valeur: string; sous?: string }) {
  return (
    <View style={{ flex: 1, borderWidth: 0.7, borderColor: TRAIT, borderRadius: 6, paddingVertical: 7, paddingHorizontal: 8 }}>
      <Text style={{ fontSize: 7.5, color: GRIS, fontFamily: "Helvetica-Bold" }}>{libelle.toUpperCase()}</Text>
      <Text style={{ fontSize: 13, fontFamily: "Helvetica-Bold", marginTop: 3 }}>{valeur}</Text>
      {sous ? <Text style={{ fontSize: 7.5, color: GRIS, marginTop: 2 }}>{sous}</Text> : null}
    </View>
  );
}

const D = true;

export function RecapMoisA4({ recap: r, etablissement, societe, editeLe, ventes }: { recap: RecapMois; etablissement: string; societe: string; editeLe: string; ventes?: VentesRecap | null }) {
  const m = ventes && ventes.mois.ttc > 0 ? ventes.mois : null;
  const cmp = moisDeComparaison(r.mois);
  const vide = (x: VentesMois | null | undefined) => !x || x.ttc <= 0;
  const prec = ventes?.precedent ?? null, an = ventes?.anDernier ?? null;
  const ligneEvo = (libelle: string, f: (x: VentesMois) => number, fmt: (n: number) => string): Ligne => ({
    c: [libelle, fmt(f(m as VentesMois)),
      vide(prec) ? "-" : fmt(f(prec as VentesMois)), pct(vide(prec) ? null : evolution(f(m as VentesMois), f(prec as VentesMois))),
      vide(an) ? "-" : fmt(f(an as VentesMois)), pct(vide(an) ? null : evolution(f(m as VentesMois), f(an as VentesMois)))],
  });
  const catRef = (ref: VentesMois | null, nom: string) => (vide(ref) ? null : (ref as VentesMois).categories.find((c) => c.nom === nom)?.ttc ?? null);
  const colonne = { width: "48.5%" } as const;
  return (
    <Document title={`Récap des clôtures - ${etablissement} - ${libelleMois(r.mois)}`}>
      <Page size="A4" style={{ paddingTop: 34, paddingBottom: 40, paddingHorizontal: 36, fontFamily: "Helvetica", fontSize: 8.5, color: NOIR }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "flex-end", borderBottomWidth: 1.2, borderColor: NOIR, paddingBottom: 8, marginBottom: 12 }}>
          <View>
            <Text style={{ fontFamily: "Helvetica-Bold", fontSize: 17 }}>{`Récap mensuel des clôtures`}</Text>
            <Text style={{ fontSize: 11, marginTop: 3 }}>{`${libelleMois(r.mois)} · ${r.nbJours} jour${r.nbJours > 1 ? "s" : ""} de caisse${r.nbNonValidees ? `, dont ${r.nbNonValidees} non validé${r.nbNonValidees > 1 ? "s" : ""}` : ""}`}</Text>
          </View>
          <View>
            <Text style={{ fontFamily: "Helvetica-Bold", fontSize: 12, textAlign: "right" }}>{etablissement}</Text>
            <Text style={{ fontSize: 9, color: GRIS, textAlign: "right", marginTop: 2 }}>{societe}</Text>
          </View>
        </View>

        {m && (
          <>
            <View style={{ flexDirection: "row", gap: 6, marginBottom: 12 }}>
              <Chiffre libelle="CA TTC" valeur={`${eur(m.ttc)} €`} sous={`HT ${eur(m.ht)} €`} />
              <Chiffre libelle="TVA" valeur={`${eur(m.tva)} €`} />
              <Chiffre libelle="Couverts" valeur={entier(m.couverts)} sous={`${entier(m.tickets)} tickets`} />
              <Chiffre libelle="Par couvert" valeur={`${eur(parCouvert(m))} €`} sous="TTC" />
              <Chiffre libelle="Par jour" valeur={`${eur(parJour(m))} €`} sous={`${m.jours} jours, TTC`} />
            </View>
            <Tableau titre="Évolution"
              cols={[{ titre: "Indicateur", w: 22 }, { titre: libelleMois(r.mois), w: 17, droite: D }, { titre: moisCourt(cmp.precedent), w: 17, droite: D }, { titre: "Évolution", w: 13, droite: D }, { titre: moisCourt(cmp.anDernier), w: 17, droite: D }, { titre: "Évolution", w: 14, droite: D }]}
              lignes={[ligneEvo("CA TTC (€)", (x) => x.ttc, eur), ligneEvo("CA HT (€)", (x) => x.ht, eur), ligneEvo("Couverts", (x) => x.couverts, entier), ligneEvo("Tickets", (x) => x.tickets, entier), ligneEvo("Par couvert (€ TTC)", parCouvert, eur), ligneEvo("Par jour (€ TTC)", parJour, eur), ligneEvo("Jours d'ouverture", (x) => x.jours, entier)]} />
            <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
              <View style={colonne}>
                {(m.segments ?? []).length > 0 && (
                  <Tableau titre="Midi, soir, à emporter"
                    cols={[{ titre: "Service", w: 28 }, { titre: "CA TTC", w: 26, droite: D }, { titre: "Couverts", w: 22, droite: D }, { titre: "Par couvert", w: 24, droite: D }]}
                    lignes={(m.segments ?? []).map((x) => ({ c: [x.nom, eur(x.ttc), entier(x.couverts), x.couverts > 0 ? eur(x.ttc / x.couverts) : "-"] }))} />
                )}
                <Tableau titre="Ventes par catégorie (TTC)"
                  cols={[{ titre: "Catégorie", w: 32 }, { titre: "Montant", w: 21, droite: D }, { titre: "Part", w: 13, droite: D }, { titre: moisCourt(cmp.precedent), w: 17, droite: D }, { titre: moisCourt(cmp.anDernier), w: 17, droite: D }]}
                  lignes={[
                    ...m.categories.map((c) => ({ c: [c.nom === "Uncategorized" ? "Sans catégorie" : c.nom, eur(c.ttc), m.ttc > 0 ? `${Math.round((c.ttc / m.ttc) * 100)} %` : "", pct(evolution(c.ttc, catRef(prec, c.nom))), pct(evolution(c.ttc, catRef(an, c.nom)))] })),
                    { c: ["Total", eur(m.ttc), "100 %", pct(vide(prec) ? null : evolution(m.ttc, (prec as VentesMois).ttc)), pct(vide(an) ? null : evolution(m.ttc, (an as VentesMois).ttc))], gras: true },
                  ]}
                  note="Un tiret : la catégorie n'existait pas sous ce nom dans la caisse ce mois-là." />
              </View>
              <View style={colonne}>
                <Tableau titre="TVA"
                  cols={[{ titre: "Taux", w: 22 }, { titre: "HT", w: 26, droite: D }, { titre: "TVA", w: 24, droite: D }, { titre: "TTC", w: 28, droite: D }]}
                  lignes={[...m.taux.map((x) => ({ c: [x.taux, eur(x.ht), eur(x.tva), eur(x.ttc)] })), { c: ["Total", eur(m.ht), eur(m.tva), eur(m.ttc)], gras: true }]} />
                <Tableau titre="Recettes par employé (TTC)"
                  cols={[{ titre: "Employé", w: 40 }, { titre: "Tickets", w: 25, droite: D }, { titre: "Recette", w: 35, droite: D }]}
                  lignes={m.employes.map((e) => ({ c: [e.nom, entier(e.tickets), eur(e.ttc)] }))} />
              </View>
            </View>
          </>
        )}

        {/* Deuxième page : ce qui vient des clôtures (encaissements, terminal, pourboires, espèces), puis le détail par jour */}
        <View break={!!m} style={{ flexDirection: "row", justifyContent: "space-between" }}>
          <View style={colonne}>
            <Tableau titre="Encaissements (caisse Popina)"
              cols={[{ titre: "Mode de paiement", w: 60 }, { titre: "Montant", w: 40, droite: D }]}
              lignes={[...r.modes.map((x) => ({ c: [x.libelle, eur(x.montant)] })), { c: ["Total encaissé", eur(r.totalEncaisse)], gras: true }]} />
          </View>
          <View style={colonne}>
            <Tableau titre="Terminal carte (Z Flatpay)"
              cols={[{ titre: "", w: 60 }, { titre: "Montant", w: 40, droite: D }]}
              lignes={[{ c: ["Total net carte", eur(r.tpe.total)] }, { c: ["dont American Express", eur(r.tpe.amex)] }, { c: ["dont pourboires", eur(r.tpe.pourboires)] }, { c: ["Titres-restaurant Conecs", eur(r.tpe.conecs)] }]} />
            <Tableau titre="Pourboires et espèces"
              cols={[{ titre: "", w: 60 }, { titre: "Montant", w: 40, droite: D }]}
              lignes={[{ c: ["Pourboires carte", eur(r.pourboires.carte)] }, { c: ["Pourboires espèces (cagnotte)", eur(r.pourboires.especes)] }, { c: ["Total pourboires", eur(r.pourboires.total)], gras: true }, { c: ["Espèces à déposer en banque", eur(r.enveloppes)], gras: true }]} />
          </View>
        </View>

        <View>
          <Tableau titre={`Détail par jour · ${libelleMois(r.mois)}`}
            cols={[{ titre: "Jour", w: 20 }, { titre: "Espèces", w: 16, droite: D }, { titre: "Cartes", w: 16, droite: D }, { titre: "Autres modes", w: 16, droite: D }, { titre: "Total encaissé", w: 16, droite: D }, { titre: "Pourboires carte", w: 16, droite: D }]}
            lignes={[
              ...r.jours.map((j) => {
                const d = new Date(`${j.jour}T12:00:00Z`);
                return { c: [`${JOURS[d.getUTCDay()]} ${j.jour.slice(8, 10)}/${j.jour.slice(5, 7)}${j.validee ? "" : " *"}`, eur(j.especes), eur(j.carte), eur(Math.round((j.encaisse - j.especes - j.carte) * 100) / 100), eur(j.encaisse), eur(j.pourboires)] };
              }),
              { c: ["Total", eur(r.jours.reduce((t, j) => t + j.especes, 0)), eur(r.jours.reduce((t, j) => t + j.carte, 0)), eur(r.jours.reduce((t, j) => t + (j.encaisse - j.especes - j.carte), 0)), eur(r.totalEncaisse), eur(r.pourboires.carte)], gras: true },
            ]}
            note={r.nbNonValidees ? "* clôture non validée" : undefined} />
        </View>

        <Text fixed style={{ position: "absolute", bottom: 20, left: 36, right: 36, fontSize: 7, color: GRIS, textAlign: "center" }}
          render={({ pageNumber, totalPages }) => `${etablissement} · ${societe} · Récap des clôtures ${libelleMois(r.mois)} · édité le ${editeLe} d'après les clôtures saisies et les ventes de la caisse · page ${pageNumber}/${totalPages}`} />
      </Page>
    </Document>
  );
}
