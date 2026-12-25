import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { ETIQUETTE_SANS_SUITES, doitDemanderAvis, fusionnerSuites, refuseSuites, lireLienAvis, lireSuites } from "@/lib/reservationsSuites";
import { texteAbsence, texteAvis } from "@/lib/reservationsSuitesCourriels";
import { TYPES_JOURNAL, lireReglages } from "@/lib/reservations";

const base = { etabNom: "Bello Mio", prenom: "Claire", jour: "2027-01-08" }, LIEN = "https://g.page/r/exemple/review";
describe("après la visite", () => {
  it("la migration accepte tous les types du journal, garde un seul envoi, et ne touche à aucune ligne", () => {
    const sql = readFileSync(path.resolve(__dirname, "../../../supabase/migrations/20261228100000_reservations_suites_visite.sql"), "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
    for (const type of TYPES_JOURNAL) expect(sql).toContain(`'${type}'`);
    expect(sql).toContain("where type in ('demande', 'confirmation', 'rappel', 'absence', 'avis')");
    expect(sql).not.toMatch(/\b(delete|truncate|update|drop table|drop column|grant)\b/i);
  });
  it("tout est éteint au départ ; pas de demande d'avis sans lien Google", () => {
    expect(lireReglages(null).suites).toEqual({ absence: false, avis: false, lienAvis: "" });
    expect(lireSuites({ absence: "oui", avis: true })).toEqual({ absence: false, avis: false, lienAvis: "" });
    expect(lireSuites({ avis: true, lienAvis: LIEN }).avis).toBe(true);
  });
  it("le lien ne mène que chez Google, en https", () => {
    for (const l of [LIEN, "https://search.google.com/local/writereview?placeid=abc", "https://maps.app.goo.gl/abc", "https://www.google.fr/maps/x"]) expect(lireLienAvis(l), l).not.toBeNull();
    for (const l of ["http://g.page/r/x", "https://google.com.piege.exemple/", "https://faux-google.com/", "https://g.page@piege.exemple/", "javascript:alert(1)", "", null]) expect(lireLienAvis(l), String(l)).toBeNull();
  });
  it("un enregistrement partiel garde le reste ; un mauvais lien est refusé, jamais effacé en silence", () => {
    const avant = { absence: false, avis: true, lienAvis: LIEN };
    expect(fusionnerSuites(avant, undefined)).toEqual({ valeur: avant });
    expect(fusionnerSuites(avant, { absence: true })).toEqual({ valeur: { ...avant, absence: true } });
    for (const r of [{ lienAvis: "http://g.page/r/x" }, { lienAvis: "" }]) expect(fusionnerSuites(avant, r)).toHaveProperty("erreur");
    expect(fusionnerSuites(avant, { avis: false, lienAvis: "" })).toEqual({ valeur: { absence: false, avis: false, lienAvis: "" } });
  });
  it("l'étiquette de refus se reconnaît malgré les accents, l'apostrophe et la casse", () => {
    for (const e of [ETIQUETTE_SANS_SUITES, "pas d’email apres visite"]) expect(refuseSuites(["VIP 1", e])).toBe(true);
    for (const e of [["VIP 1"], null, "x"]) expect(refuseSuites(e)).toBe(false);
  });
  it("une demande après la première visite, une seconde cinq visites plus tard, puis plus jamais", () => {
    expect(doitDemanderAvis({ demandes: 0, visitesDepuis: 1 })).toBe(true);
    expect(doitDemanderAvis({ demandes: 1, visitesDepuis: 4 })).toBe(false);
    expect(doitDemanderAvis({ demandes: 1, visitesDepuis: 5 })).toBe(true);
    expect(doitDemanderAvis({ demandes: 2, visitesDepuis: 50 })).toBe(false);
  });
  it("les deux textes : la voix de la maison, sans reproche, sans tiret, échappés", () => {
    const a = texteAbsence({ ...base, heure: "19:30" }), v = texteAvis({ ...base, lienAvis: LIEN });
    expect(a.texte).toContain("Nous vous attendions vendredi 8 janvier 2027 à 19 h 30. Nous espérons que tout va bien.");
    expect(v.texte).toContain(`Donner mon avis sur Google : ${LIEN}`);
    expect(a.texte).toContain("Donner de mes nouvelles : contact@bellomio.fr");
    expect(v.html).toContain('aria-label="Donner mon avis sur Google"');
    expect(v.html.match(/&#9733;/g)).toHaveLength(5);
    for (const c of [a, v]) {
      expect(c.texte).not.toMatch(/[—–]|\s-\s|n'hésitez pas|expérience|pizzeria|absen|no-show|manqué/i);
      expect(c.texte).not.toMatch(/\b(tu|ton|ta|tes|toi)\b/i);
      expect(c.texte.split("\n").slice(-2)).toEqual(["A presto,", "Pierre & Paul, et toute la squadra di Bello Mio"]);
    }
    expect(texteAvis({ ...base, etabNom: "<b>x</b>", lienAvis: LIEN }).html).not.toContain("<b>x</b>");
  });
});
