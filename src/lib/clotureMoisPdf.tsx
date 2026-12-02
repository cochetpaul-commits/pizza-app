import React from "react";
import { Document, Page, Text, View } from "@react-pdf/renderer";
import { evolution, moisDeComparaison, parCouvert, parJour, type RecapMois, type VentesMois } from "@/lib/clotureMois";

/**
 * Récap mensuel des clôtures au format ticket de caisse : 70 mm de large, hauteur selon le contenu, police à
 * chasse fixe. S'imprime sur l'imprimante à tickets (ou sur une feuille) et s'agrafe aux rapports journaliers.
 */
const MM = 72 / 25.4;
export const LARGEUR_TICKET = 70 * MM;
const MARGE = 9;
export const eur = (n: number) => n.toLocaleString("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).replace(/[  ]/g, " ");
const JOURS = ["Di", "Lu", "Ma", "Me", "Je", "Ve", "Sa"];
const MOIS = ["Janvier", "Février", "Mars", "Avril", "Mai", "Juin", "Juillet", "Août", "Septembre", "Octobre", "Novembre", "Décembre"];
export const libelleMois = (mois: string) => `${MOIS[Number(mois.slice(5, 7)) - 1]} ${mois.slice(0, 4)}`;

type Rang =
  | { t: "titre"; texte: string }
  | { t: "centre"; texte: string; gras?: boolean }
  | { t: "trait" }
  | { t: "note"; texte: string }
  | { t: "section"; texte: string }
  | { t: "ligne"; libelle: string; valeur: string; gras?: boolean; retrait?: boolean }
  | { t: "tri"; c: [string, string, string]; entete?: boolean; gras?: boolean }
  | { t: "quad"; c: [string, string, string, string]; entete?: boolean; gras?: boolean }
  | { t: "jourEntete" }
  | { t: "jour"; c: [string, string, string, string, string] }
  | { t: "vide"; h: number };

const HAUTEUR: Record<Rang["t"], number> = { titre: 18, centre: 11, trait: 9, note: 9, section: 15, ligne: 11, tri: 11, quad: 11, jourEntete: 12, jour: 11, vide: 0 };

const MOIS_COURT = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
export const moisCourt = (mois: string) => `${MOIS_COURT[Number(mois.slice(5, 7)) - 1]} ${mois.slice(2, 4)}`;
export const pct = (n: number | null) => (n == null ? "-" : `${n > 0 ? "+" : n < 0 ? "-" : ""}${Math.abs(n).toLocaleString("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %`);
export const entier = (n: number) => Math.round(n).toLocaleString("fr-FR").replace(/[\u202f\u00a0]/g, " ");
const court = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}.` : s);

export type VentesRecap = { mois: VentesMois; precedent: VentesMois | null; anDernier: VentesMois | null };

/** Sections tirées des ventes de la caisse : chiffre d'affaires et comparaison, catégories, TVA, employés */
function rangsVentes(mois: string, v: VentesRecap): Rang[] {
  const m = v.mois, cmp = moisDeComparaison(mois);
  const vide = (x: VentesMois | null) => !x || x.ttc <= 0;
  const ev = (f: (x: VentesMois) => number, ref: VentesMois | null) => pct(vide(ref) ? null : evolution(f(m), f(ref as VentesMois)));
  const refs: [string, VentesMois | null][] = [[moisCourt(cmp.precedent), v.precedent], [moisCourt(cmp.anDernier), v.anDernier]];
  /** Un indicateur face aux deux mois de référence : le chiffre du mois comparé, et l'évolution */
  const bloc = (libelle: string, f: (x: VentesMois) => number, fmt: (n: number) => string): Rang[] => [
    { t: "tri", c: [libelle, fmt(f(m)), ""], gras: true },
    ...refs.map(([nom, ref]): Rang => ({ t: "tri", c: [`  ${nom}`, vide(ref) ? "-" : fmt(f(ref as VentesMois)), ev(f, ref)] })),
  ];
  const catRef = (ref: VentesMois | null, nom: string) => (vide(ref) ? null : (ref as VentesMois).categories.find((c) => c.nom === nom)?.ttc ?? null);
  const nomCat = (n: string) => court(n === "Uncategorized" ? "Sans catégorie" : n, 14);
  return [
    { t: "section", texte: "CHIFFRE D'AFFAIRES" },
    { t: "ligne", libelle: "CA TTC", valeur: eur(m.ttc), gras: true },
    { t: "ligne", libelle: "CA HT", valeur: eur(m.ht) },
    { t: "ligne", libelle: "Couverts", valeur: entier(m.couverts) },
    { t: "ligne", libelle: "Tickets", valeur: entier(m.tickets) },
    { t: "ligne", libelle: "Par couvert (TTC)", valeur: eur(parCouvert(m)) },
    { t: "ligne", libelle: `Par jour (${m.jours} j, TTC)`, valeur: eur(parJour(m)) },
    ...((m.segments ?? []).length ? [
      { t: "vide", h: 4 } as Rang,
      { t: "quad", c: ["", "CA TTC", "Couv.", "/couv."], entete: true } as Rang,
      ...(m.segments ?? []).map((x): Rang => ({ t: "quad", c: [x.nom, eur(x.ttc), entier(x.couverts), x.couverts > 0 ? eur(x.ttc / x.couverts) : "-"] })),
    ] : []),
    { t: "trait" },
    { t: "section", texte: "ÉVOLUTION" },
    ...bloc("CA TTC", (x) => x.ttc, eur),
    ...bloc("Couverts", (x) => x.couverts, entier),
    ...bloc("Par couvert", parCouvert, eur),
    ...bloc("Par jour", parJour, eur),
    { t: "trait" },
    { t: "section", texte: "VENTES PAR CATÉGORIE (TTC)" },
    { t: "quad", c: ["", "Montant", refs[0][0], refs[1][0]], entete: true },
    ...m.categories.map((c): Rang => ({ t: "quad", c: [nomCat(c.nom), eur(c.ttc), pct(evolution(c.ttc, catRef(v.precedent, c.nom))), pct(evolution(c.ttc, catRef(v.anDernier, c.nom)))] })),
    { t: "quad", c: ["TOTAL", eur(m.ttc), ev((x) => x.ttc, v.precedent), ev((x) => x.ttc, v.anDernier)], gras: true },
    { t: "trait" },
    { t: "section", texte: "TVA" },
    { t: "tri", c: ["Taux", "HT", "TVA"], entete: true },
    ...m.taux.map((x): Rang => ({ t: "tri", c: [x.taux, eur(x.ht), eur(x.tva)] })),
    { t: "tri", c: ["TOTAL", eur(m.ht), eur(m.tva)], gras: true },
    { t: "trait" },
    { t: "section", texte: "RECETTES PAR EMPLOYÉ (TTC)" },
    { t: "tri", c: ["Employé", "Tickets", "Recette"], entete: true },
    ...m.employes.map((e): Rang => ({ t: "tri", c: [court(e.nom, 17), entier(e.tickets), eur(e.ttc)] })),
    { t: "trait" },
  ];
}

export function rangsDuRecap(r: RecapMois, etablissement: string, societe: string, editeLe: string, ventes?: VentesRecap | null): Rang[] {
  const out: Rang[] = [
    { t: "titre", texte: etablissement.toUpperCase() },
    { t: "centre", texte: societe },
    { t: "vide", h: 4 },
    { t: "centre", texte: "RÉCAP MENSUEL DES CLÔTURES", gras: true },
    { t: "centre", texte: libelleMois(r.mois), gras: true },
    { t: "centre", texte: `${r.nbJours} jour${r.nbJours > 1 ? "s" : ""} de caisse${r.nbNonValidees ? `, dont ${r.nbNonValidees} non validé${r.nbNonValidees > 1 ? "s" : ""}` : ""}` },
    { t: "trait" },
    ...(ventes && ventes.mois.ttc > 0 ? rangsVentes(r.mois, ventes) : []),
    { t: "section", texte: "ENCAISSEMENTS (CAISSE POPINA)" },
    ...r.modes.map((m): Rang => ({ t: "ligne", libelle: m.libelle, valeur: eur(m.montant) })),
    { t: "ligne", libelle: "TOTAL ENCAISSÉ", valeur: eur(r.totalEncaisse), gras: true },
    { t: "trait" },
    { t: "section", texte: "TERMINAL CARTE (Z FLATPAY)" },
    { t: "ligne", libelle: "Total net carte", valeur: eur(r.tpe.total) },
    { t: "ligne", libelle: "dont American Express", valeur: eur(r.tpe.amex), retrait: true },
    { t: "ligne", libelle: "dont pourboires", valeur: eur(r.tpe.pourboires), retrait: true },
    { t: "ligne", libelle: "Titres-restaurant Conecs", valeur: eur(r.tpe.conecs) },
    { t: "trait" },
    { t: "section", texte: "POURBOIRES DE L'ÉQUIPE" },
    { t: "ligne", libelle: "Carte", valeur: eur(r.pourboires.carte) },
    { t: "ligne", libelle: "Espèces (cagnotte)", valeur: eur(r.pourboires.especes) },
    { t: "ligne", libelle: "TOTAL POURBOIRES", valeur: eur(r.pourboires.total), gras: true },
    { t: "trait" },
    { t: "section", texte: "ESPÈCES" },
    { t: "ligne", libelle: "Espèces à déposer en banque", valeur: eur(r.enveloppes) },
    { t: "trait" },
    { t: "section", texte: "DÉTAIL PAR JOUR" },
    { t: "jourEntete" },
    ...r.jours.map((j): Rang => {
      const d = new Date(`${j.jour}T12:00:00Z`);
      return { t: "jour", c: [`${JOURS[d.getUTCDay()]} ${j.jour.slice(8, 10)}${j.validee ? "" : "*"}`, eur(j.especes), eur(j.carte), eur(j.encaisse), eur(j.pourboires)] };
    }),
    ...(r.nbNonValidees ? [{ t: "centre", texte: "* clôture non validée" } as Rang] : []),
    { t: "trait" },
    { t: "vide", h: 4 },
    { t: "ligne", libelle: "Contrôlé par :", valeur: "" },
    { t: "vide", h: 26 },
    { t: "ligne", libelle: "Signature :", valeur: "" },
    { t: "vide", h: 30 },
    { t: "trait" },
    { t: "centre", texte: `Édité le ${editeLe}` },
    { t: "centre", texte: "d'après les clôtures de l'appli" },
    { t: "vide", h: 10 },
  ];
  return out;
}

export const hauteurTicket = (rangs: Rang[]) => rangs.reduce((t, x) => t + (x.t === "vide" ? x.h : HAUTEUR[x.t]), 0) + 2 * MARGE;

const COLS = [29, 36, 40, 41, 34];

const TRI = [70, 60, 50];
const QUAD = [60, 48, 36, 36];

export function RecapMoisTicket({ recap, etablissement, societe, editeLe, ventes }: { recap: RecapMois; etablissement: string; societe: string; editeLe: string; ventes?: VentesRecap | null }) {
  const rangs = rangsDuRecap(recap, etablissement, societe, editeLe, ventes);
  const base = { fontFamily: "Courier", fontSize: 8, color: "#000" } as const;
  const gras = { fontFamily: "Courier-Bold" } as const;
  return (
    <Document title={`Récap des clôtures - ${etablissement} - ${libelleMois(recap.mois)}`}>
      <Page size={[LARGEUR_TICKET, hauteurTicket(rangs)]} style={{ padding: MARGE, ...base }}>
        {rangs.map((x, i) => {
          if (x.t === "vide") return <View key={i} style={{ height: x.h }} />;
          const h = HAUTEUR[x.t];
          if (x.t === "titre") return <View key={i} style={{ height: h, justifyContent: "center" }}><Text style={{ ...gras, fontSize: 13, textAlign: "center" }}>{x.texte}</Text></View>;
          if (x.t === "centre") return <View key={i} style={{ height: h, justifyContent: "center" }}><Text style={{ textAlign: "center", ...(x.gras ? { ...gras, fontSize: 9 } : {}) }}>{x.texte}</Text></View>;
          if (x.t === "trait") return <View key={i} style={{ height: h, justifyContent: "center" }}><View style={{ borderBottomWidth: 0.7, borderBottomColor: "#000", borderBottomStyle: "dashed" }} /></View>;
          if (x.t === "note") return <View key={i} style={{ height: h, justifyContent: "center" }}><Text style={{ fontSize: 6.5, paddingLeft: 8 }}>{x.texte}</Text></View>;
          if (x.t === "section") return <View key={i} style={{ height: h, justifyContent: "center" }}><Text style={gras}>{x.texte}</Text></View>;
          if (x.t === "ligne") return (
            <View key={i} style={{ height: h, flexDirection: "row", justifyContent: "space-between", alignItems: "center" }}>
              <Text style={{ ...(x.gras ? gras : {}), paddingLeft: x.retrait ? 8 : 0 }}>{x.libelle}</Text>
              <Text style={x.gras ? gras : {}}>{x.valeur}</Text>
            </View>
          );
          if (x.t === "tri") return (
            <View key={i} style={{ height: h, flexDirection: "row", alignItems: "center" }}>
              {x.c.map((c, k) => <Text key={k} style={{ width: TRI[k], textAlign: k ? "right" : "left", ...(x.entete || x.gras ? gras : {}), ...(x.entete ? { fontSize: 7 } : {}) }}>{c}</Text>)}
            </View>
          );
          if (x.t === "quad") return (
            <View key={i} style={{ height: h, flexDirection: "row", alignItems: "center" }}>
              {x.c.map((c, k) => <Text key={k} style={{ width: QUAD[k], fontSize: 7, textAlign: k ? "right" : "left", ...(x.entete || x.gras ? gras : {}) }}>{c}</Text>)}
            </View>
          );
          const cellules = x.t === "jourEntete" ? ["Jour", "Espèces", "Cartes", "Total", "Pourb."] : x.c;
          return (
            <View key={i} style={{ height: h, flexDirection: "row", alignItems: "center" }}>
              {cellules.map((c, k) => <Text key={k} style={{ width: COLS[k], fontSize: 7, textAlign: k ? "right" : "left", ...(x.t === "jourEntete" ? gras : {}) }}>{c}</Text>)}
            </View>
          );
        })}
      </Page>
    </Document>
  );
}
