import { describe, expect, it } from "vitest";
import {
  BORNES, ERREUR_FICHIER, LOT_MAX, SOURCE_IMPORT, accordEnClair, analyserExport, convertirLigne, couper, debit, ecritureCahier, ecritureImport, enLots, fusionnerFiches, langueEnClair,
  lireCivilite, lireCsv, lireDateExport, lireEtiquettes, lireLangue, lireNote, reunirNotes, validerFicheImport, venuesEnClair, verifierEntetes, type FicheEnBase, type FicheImport,
} from "@/lib/reservationsImport";
import { MODULES_PARAMETRES, modulesVisibles } from "@/lib/parametres";

// Aucune donnée réelle ici : noms inventés, numéros de la plage fictive 06 39 98 xx xx.
const ENTETES = [
  "First Name", "Last Name", "Civility", "Email", "Phone", "Country", "Guest Status", "Email optin market", "Registration date optin mail", "SMS optin market",
  "Registration date optin SMS", "Mail optin review", "Registration date optin review mail", "SMS optin review", "Registration date optin review SMS", "Company",
  "Professional email", "Professional phone", "Birthdate", "Address", "City", "Zip", "Lang", "Has no show", "Is blacklisted", "Allergies notes", "Allergies tags",
  "Guest notes", "Guest tags", "Bookings number Bello Mio", "Updated at", "Created at",
];
const cite = (v: string) => `"${v.replace(/"/g, '""')}"`;
type Ligne = Partial<Record<(typeof ENTETES)[number], string>>;
/** Une ligne de l'export : ce qui n'est pas donné est vide, comme dans le vrai fichier */
const ligne = (v: Ligne) => ENTETES.map((e) => cite(v[e] ?? (e.startsWith("Registration") ? "'-" : ""))).join(";");
const fichier = (...lignes: Ligne[]) => `\uFEFF${ENTETES.map(cite).join(";")}\r\n${lignes.map(ligne).join("\r\n")}\r\n`;
const index = (() => { const r = verifierEntetes(ENTETES); if ("erreur" in r) throw new Error(r.erreur); return r.index; })();
const cellules = (v: Ligne) => ENTETES.map((e) => v[e] ?? "");
const MAINTENANT = new Date("2026-12-24T10:00:00Z");

const CAMILLE: Ligne = {
  "First Name": "Camille", "Last Name": "Fictif", Civility: "mrs", Email: "Camille.Fictif@Exemple.fr", Phone: "'+33639980101", "Email optin market": "yes",
  "Registration date optin mail": "2024-03-03 18:30:00", "SMS optin market": "no", Lang: "fr", "Has no show": "Non", "Is blacklisted": "Non",
  "Guest notes": "'- aime la table près de la fenêtre", "Guest tags": "tags.new, Habitué,VIP, habitue", "Bookings number Bello Mio": "7",
  "Updated at": "2026-10-01 09:00:00", "Created at": "2022-05-14 12:00:00",
  // Colonnes jamais reprises
  Company: "Société Inventée", "Professional email": "pro@exemple.fr", "Professional phone": "'+33639980199", Birthdate: "1980-01-01", "Allergies notes": "arachides", "Allergies tags": "gluten",
};

describe("lecture du CSV", () => {
  it("lit les guillemets, les points-virgules, les guillemets doublés et les retours à la ligne dans un champ", () => {
    const { lignes, incomplet } = lireCsv('\uFEFF"a";"b;c";"d ""e"""\r\n"ligne 1\nligne 2";;sans guillemets\n');
    expect(incomplet).toBe(false);
    expect(lignes).toEqual([["a", "b;c", 'd "e"'], ["ligne 1\nligne 2", "", "sans guillemets"]]);
  });
  it("ignore les lignes vides et lit une dernière ligne sans retour", () => {
    expect(lireCsv('"a";"b"\n\n\r\n"c";"d"').lignes).toEqual([["a", "b"], ["c", "d"]]);
  });
  it("garde un champ vide entre guillemets seul sur sa ligne", () => {
    expect(lireCsv('"a"\n""\n"b"').lignes).toEqual([["a"], [""], ["b"]]);
  });
  it("signale un fichier coupé au milieu d'un champ", () => {
    expect(lireCsv('"a";"b\nsuite').incomplet).toBe(true);
  });
});

describe("en-têtes", () => {
  it("reconnaît l'export, quel que soit le nom de l'établissement dans la colonne des réservations", () => {
    expect("index" in verifierEntetes(ENTETES)).toBe(true);
    expect("index" in verifierEntetes(ENTETES.map((e) => (e.startsWith("Bookings") ? "Bookings number Autre Maison" : e)))).toBe(true);
  });
  it("refuse un fichier qui n'est pas cet export, avec un message clair", () => {
    expect(verifierEntetes(["Nom", "Prénom", "Téléphone"])).toEqual({ erreur: ERREUR_FICHIER });
    expect(verifierEntetes(undefined)).toEqual({ erreur: ERREUR_FICHIER });
    expect(analyserExport("nom,prenom\nFictif,Camille")).toEqual({ erreur: ERREUR_FICHIER });
  });
  it("dit quelles colonnes manquent quand il n'en manque que quelques-unes", () => {
    const r = verifierEntetes(ENTETES.filter((e) => e !== "Phone" && e !== "Guest tags"));
    expect("erreur" in r && r.erreur).toContain("Phone, Guest tags");
  });
});

describe("conversion d'une ligne", () => {
  it("reprend ce qui a été arrêté, et rien d'autre", () => {
    const l = convertirLigne(cellules(CAMILLE), index);
    expect(l).toEqual({
      maj: "2026-10-01T07:00:00.000Z",
      fiche: {
        telephone: "+33639980101", nom: "Fictif", prenom: "Camille", civilite: "mme", email: "camille.fictif@exemple.fr", langue: "fr", visites: 7, absence: false, bloque: false,
        etiquettes: ["Habitué", "VIP"], notes: "- aime la table près de la fenêtre",
        optin_email: true, optin_email_le: "2024-03-03T17:30:00.000Z", optin_sms: false, optin_sms_le: null, cree_le: "2022-05-14T10:00:00.000Z",
      },
    });
    // Ni société, ni e-mail ou téléphone professionnels, ni naissance, ni allergies
    expect(JSON.stringify(l)).not.toMatch(/Inventée|pro@exemple|980199|1980|arachides|gluten/);
  });
  it("écarte une fiche sans téléphone ou au numéro illisible", () => {
    expect(convertirLigne(cellules({ ...CAMILLE, Phone: "" }), index)).toEqual({ ecart: "sans_telephone" });
    expect(convertirLigne(cellules({ ...CAMILLE, Phone: "'" }), index)).toEqual({ ecart: "sans_telephone" });
    expect(convertirLigne(cellules({ ...CAMILLE, Phone: "'+3363998" }), index)).toEqual({ ecart: "illisible" });
    expect(convertirLigne(["Camille"], index)).toEqual({ ecart: "sans_telephone" });
  });
  it("garde l'indicatif d'un numéro étranger", () => {
    const l = convertirLigne(cellules({ ...CAMILLE, Phone: "'+447700900123" }), index);
    expect("fiche" in l && l.fiche.telephone).toBe("+447700900123");
  });
  it("civilité : mr → m, mrs et ms → mme, mx et vide → rien", () => {
    expect([lireCivilite("mr"), lireCivilite("MRS"), lireCivilite("ms"), lireCivilite("mx"), lireCivilite("")]).toEqual(["m", "mme", "mme", null, null]);
  });
  it("sans nom de famille, le prénom tient lieu de nom ; sans rien, le nom reste vide", () => {
    const sansNom = convertirLigne(cellules({ ...CAMILLE, "Last Name": "" }), index);
    expect("fiche" in sansNom && [sansNom.fiche.nom, sansNom.fiche.prenom]).toEqual(["Camille", null]);
    const sansRien = convertirLigne(cellules({ ...CAMILLE, "Last Name": "", "First Name": "" }), index);
    expect("fiche" in sansRien && [sansRien.fiche.nom, sansRien.fiche.prenom]).toEqual(["", null]);
  });
  it("étiquettes : sans « tags.new », sans doublon, bornées", () => {
    expect(lireEtiquettes("tags.new")).toEqual([]);
    expect(lireEtiquettes(" Terrasse ,, terrasse,TAGS.NEW, Ami de la maison ")).toEqual(["Terrasse", "Ami de la maison"]);
    expect(lireEtiquettes(Array.from({ length: 60 }, (_, i) => `e${i}`).join(","))).toHaveLength(BORNES.etiquettes);
    expect(lireEtiquettes("x".repeat(90))[0]).toHaveLength(BORNES.etiquette);
  });
  it("note : sans apostrophe de tête, bornée à la longueur de la fiche", () => {
    expect(lireNote("'+ de pain\nsans sel")).toBe("+ de pain\nsans sel");
    expect(lireNote("  ")).toBeNull();
    expect(lireNote("n".repeat(900))).toHaveLength(BORNES.note);
  });
  it("dates : heure de Paris, été comme hiver ; « '- » et dates impossibles ne donnent rien", () => {
    expect(lireDateExport("2024-07-14 12:00:00")).toBe("2024-07-14T10:00:00.000Z");
    expect(lireDateExport("2024-01-14 12:00:00")).toBe("2024-01-14T11:00:00.000Z");
    expect(lireDateExport("2024-01-14")).toBe("2024-01-13T23:00:00.000Z");
    for (const v of ["'-", "-", "", "2024-02-31 10:00:00", "2024-13-01", "14/01/2024", "2024-01-14 25:00:00"]) expect(lireDateExport(v)).toBeNull();
  });
  it("un accord refusé ne garde pas de date ; langue lue en minuscules", () => {
    const l = convertirLigne(cellules({ ...CAMILLE, "Email optin market": "no", "SMS optin market": "yes", "Registration date optin SMS": "2025-02-01 08:00:00", Lang: "EN" }), index);
    expect("fiche" in l && [l.fiche.optin_email, l.fiche.optin_email_le, l.fiche.optin_sms, l.fiche.optin_sms_le, l.fiche.langue]).toEqual([false, null, true, "2025-02-01T07:00:00.000Z", "en"]);
    expect([lireLangue("pt_BR"), lireLangue("français"), lireLangue("")]).toEqual(["pt-br", null, null]);
  });
  it("pas d'accord pour les e-mails sans adresse lisible", () => {
    for (const Email of ["", "pas une adresse"]) {
      const l = convertirLigne(cellules({ ...CAMILLE, Email }), index);
      expect("fiche" in l && [l.fiche.email, l.fiche.optin_email, l.fiche.optin_email_le]).toEqual([null, false, null]);
    }
  });
  it("une coupe ne laisse jamais un demi-emoji, et un demi-caractère isolé du fichier est retiré", () => {
    const seul = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
    expect(couper("a".repeat(499) + "😀", 500)).toBe("a".repeat(499));
    expect(couper("a".repeat(498) + "😀", 500)).toBe("a".repeat(498) + "😀");
    expect(couper("abc", 500)).toBe("abc");
    const note = lireNote("n".repeat(BORNES.note - 1) + "😀 suite");
    expect(note).toBe("n".repeat(BORNES.note - 1));
    const l = convertirLigne(cellules({ ...CAMILLE, "Last Name": "N".repeat(BORNES.nom - 1) + "😀", "First Name": "P".repeat(BORNES.prenom - 1) + "😀", "Guest tags": "e".repeat(BORNES.etiquette - 1) + "😀", "Guest notes": "Bien \uD83D reçu \uDE00 😀" }), index);
    if (!("fiche" in l)) throw new Error("fiche attendue");
    for (const texte of [l.fiche.nom, l.fiche.prenom ?? "", l.fiche.etiquettes.join(""), l.fiche.notes ?? ""]) expect(texte).not.toMatch(seul);
    expect(l.fiche.notes).toBe("Bien  reçu  😀");
    expect(reunirNotes(["a".repeat(300), "b".repeat(198) + "😀😀"])).not.toMatch(seul);
    // Le serveur recoupe de la même façon ce que le navigateur envoie
    const f = validerFicheImport({ telephone: "+33639980707", nom: "N".repeat(BORNES.nom - 1) + "😀", notes: "x".repeat(BORNES.note - 1) + "😀" + "\uD83D" }, MAINTENANT)!;
    expect([f.nom, f.notes]).toEqual(["N".repeat(BORNES.nom - 1), "x".repeat(BORNES.note - 1)]);
  });
  it("venues, « déjà pas venu » et bloqué", () => {
    const l = convertirLigne(cellules({ ...CAMILLE, "Has no show": "Oui", "Is blacklisted": "Oui", "Bookings number Bello Mio": "abc" }), index);
    expect("fiche" in l && [l.fiche.visites, l.fiche.absence, l.fiche.bloque]).toEqual([0, true, true]);
  });
});

const fiche = (v: Partial<FicheImport>): FicheImport => ({
  telephone: "+33639980202", nom: "Inventé", prenom: null, civilite: null, email: null, langue: null, visites: 0, absence: false, bloque: false, etiquettes: [], notes: null,
  optin_email: false, optin_email_le: null, optin_sms: false, optin_sms_le: null, cree_le: null, ...v,
});

describe("fusion par numéro", () => {
  it("garde l'identité de la fiche qui a le plus de réservations et réunit le reste", () => {
    const [f, autre] = fusionnerFiches([
      { maj: "2026-01-01T00:00:00.000Z", fiche: fiche({ nom: "Inventé", prenom: "Louis", civilite: "m", email: "louis@exemple.fr", langue: "fr", visites: 2, etiquettes: ["Terrasse"], notes: "Vient le midi", cree_le: "2023-06-01T00:00:00.000Z" }) },
      { maj: "2025-01-01T00:00:00.000Z", fiche: fiche({ nom: "Imaginaire", prenom: "Rose", civilite: "mme", email: "rose@exemple.fr", langue: "en", visites: 5, absence: true, etiquettes: ["VIP", "terrasse"], notes: "Table ronde", optin_email: true, optin_email_le: "2024-01-01T00:00:00.000Z", cree_le: "2021-02-01T00:00:00.000Z" }) },
      { maj: null, fiche: fiche({ telephone: "+33639980303", nom: "Seul" }) },
      // Un accord donné pour une autre adresse (ou sans adresse) ne compte pas pour l'adresse gardée
      { maj: "2024-01-01T00:00:00.000Z", fiche: fiche({ nom: "Tiers", bloque: true, visites: 1, notes: "vient le midi", email: "tiers@exemple.fr", optin_email: true, optin_email_le: "2025-05-05T00:00:00.000Z", optin_sms: true }) },
    ]);
    expect(f).toEqual({
      telephone: "+33639980202", nom: "Imaginaire", prenom: "Rose", civilite: "mme", email: "rose@exemple.fr", langue: "en", visites: 8, absence: true, bloque: true,
      etiquettes: ["VIP", "terrasse"], notes: "Table ronde\nVient le midi",
      optin_email: true, optin_email_le: "2024-01-01T00:00:00.000Z", optin_sms: true, optin_sms_le: null, cree_le: "2021-02-01T00:00:00.000Z",
    });
    expect(autre.nom).toBe("Seul");
  });
  it("à égalité de réservations, la plus récemment mise à jour l'emporte", () => {
    const [f] = fusionnerFiches([
      { maj: "2024-01-01T00:00:00.000Z", fiche: fiche({ nom: "Ancien", visites: 3 }) },
      { maj: "2026-01-01T00:00:00.000Z", fiche: fiche({ nom: "Récent", visites: 3 }) },
    ]);
    expect([f.nom, f.visites]).toEqual(["Récent", 6]);
  });
  it("ce que la fiche de tête n'a pas (identité, e-mail, langue) vient de la suivante qui l'a", () => {
    const [f] = fusionnerFiches([
      { maj: null, fiche: fiche({ nom: "", visites: 9, email: null }) },
      { maj: null, fiche: fiche({ nom: "Nommé", prenom: "Paul", email: "paul@exemple.fr", langue: "en", visites: 1 }) },
    ]);
    expect([f.nom, f.prenom, f.email, f.langue]).toEqual(["Nommé", "Paul", "paul@exemple.fr", "en"]);
  });
  it("l'accord pour les e-mails suit l'adresse gardée, jamais une autre", () => {
    // La fiche de tête n'a pas d'adresse : l'adresse de la suivante est gardée, avec son accord
    const [avec] = fusionnerFiches([
      { maj: "2026-01-01T00:00:00.000Z", fiche: fiche({ visites: 3 }) },
      { maj: "2024-01-01T00:00:00.000Z", fiche: fiche({ visites: 3, email: "lea@exemple.fr", optin_email: true, optin_email_le: "2023-03-03T00:00:00.000Z" }) },
    ]);
    expect([avec.email, avec.optin_email, avec.optin_email_le]).toEqual(["lea@exemple.fr", true, "2023-03-03T00:00:00.000Z"]);
    // L'accord a été donné pour une autre adresse que celle gardée : il n'est pas repris
    const [sans] = fusionnerFiches([
      { maj: null, fiche: fiche({ visites: 5, email: "gardee@exemple.fr" }) },
      { maj: null, fiche: fiche({ visites: 1, email: "autre@exemple.fr", optin_email: true, optin_email_le: "2025-05-05T00:00:00.000Z", optin_sms: true, optin_sms_le: "2025-06-06T00:00:00.000Z" }) },
    ]);
    expect([sans.email, sans.optin_email, sans.optin_email_le]).toEqual(["gardee@exemple.fr", false, null]);
    // L'accord pour les SMS suit le numéro : il reste
    expect([sans.optin_sms, sans.optin_sms_le]).toEqual([true, "2025-06-06T00:00:00.000Z"]);
    // Aucune adresse dans le groupe : pas d'accord
    const [rien] = fusionnerFiches([{ maj: null, fiche: fiche({ visites: 2 }) }, { maj: null, fiche: fiche({ visites: 1, optin_email: true }) }]);
    expect([rien.email, rien.optin_email]).toEqual([null, false]);
  });
  it("les notes réunies restent dans la longueur de la fiche", () => {
    expect(reunirNotes(["a".repeat(400), "b".repeat(400)])).toHaveLength(BORNES.note);
    expect(reunirNotes([null, " ", "Une note", "une  NOTE"])).toBe("Une note");
  });
});

describe("le fichier entier", () => {
  it("rend les fiches et un bilan qui tombe juste", () => {
    const r = analyserExport(fichier(
      CAMILLE,
      { ...CAMILLE, "First Name": "Jules", "Bookings number Bello Mio": "2", "Guest notes": "Note de\nplusieurs lignes ; avec un point-virgule et des \"guillemets\"", "Guest tags": "Famille" },
      { "First Name": "Sans", "Last Name": "Numéro" },
      { "First Name": "Numéro", "Last Name": "Court", Phone: "'+3312" },
      { "First Name": "Lina", "Last Name": "Fabriquée", Phone: "'0639980404", "Bookings number Bello Mio": "1" },
    ));
    if ("erreur" in r) throw new Error(r.erreur);
    expect(r.bilan).toEqual({ lues: 5, reprises: 2, fusionnees: 1, sansTelephone: 1, illisibles: 1 });
    expect(r.bilan.lues).toBe(r.bilan.reprises + r.bilan.fusionnees + r.bilan.sansTelephone + r.bilan.illisibles);
    expect(r.fiches.map((f) => [f.telephone, f.nom, f.visites])).toEqual([["+33639980101", "Fictif", 9], ["+33639980404", "Fabriquée", 1]]);
    expect(r.fiches[0].etiquettes).toEqual(["Habitué", "VIP", "Famille"]);
    expect(r.fiches[0].notes).toContain('des "guillemets"');
  });
  it("refuse un fichier coupé ou sans client", () => {
    expect("erreur" in analyserExport(`${fichier(CAMILLE)}"Coupé";"au milieu`)).toBe(true);
    expect("erreur" in analyserExport(fichier())).toBe(true);
  });
  it("découpe en lots d'au plus 500", () => {
    const lots = enLots(Array.from({ length: 1201 }, (_, i) => i));
    expect(lots.map((l) => l.length)).toEqual([LOT_MAX, LOT_MAX, 201]);
    expect(enLots([])).toEqual([]);
  });
});

describe("revalidation côté serveur", () => {
  it("accepte une fiche convertie telle quelle", () => {
    const l = convertirLigne(cellules(CAMILLE), index);
    if (!("fiche" in l)) throw new Error("fiche attendue");
    expect(validerFicheImport(JSON.parse(JSON.stringify(l.fiche)), MAINTENANT)).toEqual(l.fiche);
  });
  it("refuse ce qui n'est pas une fiche ou n'a pas de numéro lisible", () => {
    for (const v of [null, "texte", 3, [], {}, { telephone: 639980101 }, { telephone: "12" }, { telephone: "0".repeat(60) }]) expect(validerFicheImport(v, MAINTENANT)).toBeNull();
  });
  it("renormalise le numéro et ne fait confiance à aucun champ", () => {
    const f = validerFicheImport({
      telephone: "06 39 98 05 05", nom: `  ${"N".repeat(300)}`, prenom: { $ne: null }, civilite: "mr", email: "pas un e-mail", langue: "<script>", visites: -4, absence: "oui", bloque: 1,
      etiquettes: ["A", 3, null, "tags.new", "a", "B".repeat(200), ...Array.from({ length: 50 }, (_, i) => `t${i}`)], notes: `'${"x".repeat(2000)}`,
      optin_email: true, optin_email_le: "n'importe quoi", optin_sms: false, optin_sms_le: "2024-01-01T00:00:00.000Z", cree_le: "2999-01-01T00:00:00.000Z",
      source: "cahier", id: "autre", etablissement_id: "ailleurs",
    }, MAINTENANT);
    expect(f).not.toBeNull();
    expect(f!.telephone).toBe("+33639980505");
    expect(f!.nom).toHaveLength(BORNES.nom);
    expect([f!.prenom, f!.civilite, f!.email, f!.langue, f!.visites, f!.absence, f!.bloque]).toEqual([null, null, null, null, 0, false, false]);
    expect(f!.etiquettes).toHaveLength(BORNES.etiquettes);
    expect(f!.etiquettes.slice(0, 2)).toEqual(["A", "B".repeat(BORNES.etiquette)]);
    expect(f!.notes).toHaveLength(BORNES.note);
    // Pas d'adresse lisible : pas d'accord pour les e-mails
    expect([f!.optin_email, f!.optin_email_le, f!.optin_sms, f!.optin_sms_le, f!.cree_le]).toEqual([false, null, false, null, null]);
    const avecAdresse = validerFicheImport({ telephone: "06 39 98 05 05", email: "Lea@Exemple.fr", optin_email: true, optin_email_le: "n'importe quoi" }, MAINTENANT);
    expect([avecAdresse!.email, avecAdresse!.optin_email, avecAdresse!.optin_email_le]).toEqual(["lea@exemple.fr", true, null]);
    // Rien d'autre que les champs connus ne passe
    expect(Object.keys(f!).sort()).toEqual(Object.keys(fiche({})).sort());
  });
  it("borne les venues et retire les caractères nuls", () => {
    const f = validerFicheImport({ telephone: "+33639980606", nom: "Nu\u0000l", visites: 1e9 }, MAINTENANT);
    expect([f!.nom, f!.visites]).toEqual(["Nul", BORNES.visites]);
    expect(validerFicheImport({ telephone: "+33639980606", nom: "X", visites: 2.5 }, MAINTENANT)!.visites).toBe(0);
  });
});

describe("ce qui s'écrit pour un numéro", () => {
  const f = fiche({ nom: "Fichier", prenom: "Zoé", civilite: "mme", email: "zoe@exemple.fr", langue: "en", visites: 5, absence: true, bloque: true, etiquettes: ["VIP", "Terrasse"], notes: "Note du fichier", optin_email: true, optin_email_le: "2024-01-01T00:00:00.000Z", cree_le: "2020-01-01T00:00:00.000Z" });
  const QUAND = "2026-12-24T10:00:00.000Z";
  const enBase = (v: Partial<FicheEnBase>): FicheEnBase => ({ id: "1", source: null, prenom: null, civilite: null, email: null, langue: null, etiquettes: [], ...v });

  it("fiche absente : créée, marquée zenchef", () => {
    const e = ecritureImport(null, f, QUAND);
    expect(e.action).toBe("creer");
    expect(e.valeurs).toMatchObject({ telephone: f.telephone, nom: "Fichier", prenom: "Zoé", notes: "Note du fichier", source: SOURCE_IMPORT, visites_importees: 5, absence_importee: true, bloque: true, etiquettes: ["VIP", "Terrasse"], optin_email: true, importe_le: QUAND, cree_origine_le: "2020-01-01T00:00:00.000Z" });
  });
  it("fiche d'un import précédent : mise à jour avec les valeurs du fichier, venues posées et non ajoutées", () => {
    const e = ecritureImport(enBase({ source: SOURCE_IMPORT, prenom: "Ancien", etiquettes: ["Vieille"] }), f, QUAND);
    expect(e.action).toBe("mettre_a_jour");
    expect(e.valeurs).toMatchObject({ nom: "Fichier", prenom: "Zoé", notes: "Note du fichier", etiquettes: ["VIP", "Terrasse"], visites_importees: 5, source: SOURCE_IMPORT });
    // Deux imports de suite écrivent la même chose
    expect(ecritureImport(enBase({ source: SOURCE_IMPORT }), f, QUAND).valeurs).toEqual(e.valeurs);
  });
  it("fiche du cahier : ni nom ni note, seulement ce qui est vide, et les venues, étiquettes, accords, bloqué, absence", () => {
    const e = ecritureImport(enBase({ prenom: "Déjà", email: null, etiquettes: ["Maison", "vip"] }), f, QUAND);
    expect(e.action).toBe("completer");
    expect(Object.keys(e.valeurs)).not.toEqual(expect.arrayContaining(["nom"]));
    for (const interdit of ["nom", "notes", "prenom", "source", "telephone"]) expect(e.valeurs).not.toHaveProperty(interdit);
    expect(e.valeurs).toMatchObject({ civilite: "mme", email: "zoe@exemple.fr", langue: "en", etiquettes: ["Maison", "vip", "Terrasse"], visites_importees: 5, absence_importee: true, bloque: true, optin_email: true, optin_email_le: "2024-01-01T00:00:00.000Z" });
  });
  it("fiche du cahier déjà remplie : rien de son identité ne change", () => {
    const e = ecritureImport(enBase({ prenom: "Déjà", civilite: "m", email: "deja@exemple.fr", langue: "fr" }), f, QUAND);
    for (const interdit of ["prenom", "civilite", "email", "langue"]) expect(e.valeurs).not.toHaveProperty(interdit);
  });
  it("fiche du cahier qui garde une autre adresse : l'accord du fichier n'est pas posé, celui de la fiche n'est pas touché", () => {
    const e = ecritureImport(enBase({ email: "deja@exemple.fr" }), f, QUAND);
    for (const interdit of ["email", "optin_email", "optin_email_le"]) expect(e.valeurs).not.toHaveProperty(interdit);
    // L'accord pour les SMS suit le numéro : il est posé
    expect(e.valeurs).toHaveProperty("optin_sms", false);
    // Même adresse, à la casse près : l'accord vaut pour elle
    expect(ecritureImport(enBase({ email: "Zoe@Exemple.fr" }), f, QUAND).valeurs).toMatchObject({ optin_email: true, optin_email_le: "2024-01-01T00:00:00.000Z" });
  });
  it("fiche déjà passée par un import puis reprise par l'équipe : ni « bloqué » ni l'accord pour les e-mails ne sont remis", () => {
    // L'équipe a débloqué le client et noté son refus des e-mails dans le cahier : la fiche a perdu sa marque, pas sa date d'import
    const e = ecritureImport(enBase({ email: "zoe@exemple.fr", importe_le: "2026-12-20T10:00:00.000Z" }), f, QUAND);
    expect(e.action).toBe("completer");
    for (const interdit of ["bloque", "optin_email", "optin_email_le"]) expect(e.valeurs).not.toHaveProperty(interdit);
    // Le reste se complète comme avant
    expect(e.valeurs).toMatchObject({ visites_importees: 5, absence_importee: true, importe_le: QUAND });
    // Une fiche née dans le cahier, jamais importée, les reçoit une première fois
    expect(ecritureImport(enBase({ email: "zoe@exemple.fr", importe_le: null }), f, QUAND).valeurs).toMatchObject({ bloque: true, optin_email: true });
    // L'accord pour les SMS se change maintenant sur la fiche : un nouvel import ne le réécrit pas non plus
    for (const interdit of ["optin_sms", "optin_sms_le"]) expect(e.valeurs).not.toHaveProperty(interdit);
  });
  it("premier import sur une fiche du cahier : rien de ce que l'équipe a posé n'est retiré", () => {
    const fichier = fiche({ ...f, bloque: false, optin_email: false, optin_email_le: null, optin_sms: false, optin_sms_le: null });
    const posee = enBase({ email: "zoe@exemple.fr", bloque: true, optin_email: true, optin_email_le: "2026-12-23T09:00:00.000Z", optin_sms: true, optin_sms_le: "2026-12-23T09:00:00.000Z" });
    const e = ecritureImport(posee, fichier, QUAND);
    expect(e.action).toBe("completer");
    // Bloqué dans le cahier : il le reste, même si le fichier dit non
    expect(e.valeurs).toHaveProperty("bloque", true);
    // Accords notés dans le cahier : ni leur valeur ni leur date ne sont réécrites
    for (const interdit of ["optin_email", "optin_email_le", "optin_sms", "optin_sms_le"]) expect(e.valeurs).not.toHaveProperty(interdit);
    // Le fichier dit oui là où la fiche n'a encore rien : l'accord et le blocage du fichier se posent
    const vide = ecritureImport(enBase({ email: "zoe@exemple.fr", bloque: false, optin_email: false, optin_sms: false }), fiche({ ...f, optin_sms: true, optin_sms_le: "2025-02-01T07:00:00.000Z" }), QUAND);
    expect(vide.valeurs).toMatchObject({ bloque: true, optin_email: true, optin_email_le: "2024-01-01T00:00:00.000Z", optin_sms: true, optin_sms_le: "2025-02-01T07:00:00.000Z" });
    // Fichier non bloqué, fiche non bloquée : non
    expect(ecritureImport(enBase({}), fichier, QUAND).valeurs).toHaveProperty("bloque", false);
  });
});

describe("ce que le cahier écrit sur une fiche connue", () => {
  const QUAND = "2026-12-26T10:00:00.000Z";
  const connue = { nom: "Fichier", email: "zoe@exemple.fr", notes: "Note du fichier", source: SOURCE_IMPORT };
  it("rien ne change : la fiche importée garde sa marque et son accord", () => {
    expect(ecritureCahier(connue, { nom: "Autre nom", email: "Zoe@exemple.fr", noteClient: "Note du fichier" }, QUAND, true)).toEqual({ updated_at: QUAND, email: "Zoe@exemple.fr", notes: "Note du fichier" });
    expect(ecritureCahier(connue, { nom: "Autre nom", email: null, noteClient: undefined }, QUAND, true)).toEqual({ updated_at: QUAND });
  });
  it("l'adresse change : l'accord pour les e-mails tombe et la fiche importée perd sa marque", () => {
    expect(ecritureCahier(connue, { nom: "Fichier", email: "nouvelle@exemple.fr", noteClient: undefined }, QUAND, true)).toEqual({ updated_at: QUAND, email: "nouvelle@exemple.fr", optin_email: false, optin_email_le: null, source: null });
    // Fiche du cahier : l'accord tombe aussi, la marque n'est pas écrite
    expect(ecritureCahier({ ...connue, source: null }, { nom: "Fichier", email: "nouvelle@exemple.fr", noteClient: undefined }, QUAND, true)).toEqual({ updated_at: QUAND, email: "nouvelle@exemple.fr", optin_email: false, optin_email_le: null });
  });
  it("la note est changée ou effacée, ou un nom est posé sur une fiche sans nom : la fiche importée perd sa marque", () => {
    expect(ecritureCahier(connue, { nom: "Fichier", email: null, noteClient: null }, QUAND, true)).toEqual({ updated_at: QUAND, notes: null, source: null });
    expect(ecritureCahier(connue, { nom: "Fichier", email: null, noteClient: "Corrigée" }, QUAND, true)).toEqual({ updated_at: QUAND, notes: "Corrigée", source: null });
    expect(ecritureCahier({ ...connue, nom: " " }, { nom: "Saisi", email: null, noteClient: undefined }, QUAND, true)).toEqual({ updated_at: QUAND, nom: "Saisi", source: null });
  });
  it("une fiche ainsi corrigée n'est plus réécrite par un nouvel import : ni nom, ni note, ni adresse", () => {
    const fichier = fiche({ nom: "Fichier", email: "zoe@exemple.fr", notes: "Note du fichier", optin_email: true });
    const maj = ecritureCahier(connue, { nom: "Fichier", email: "nouvelle@exemple.fr", noteClient: null }, QUAND, true);
    const e = ecritureImport({ id: "1", source: maj.source as null, prenom: null, civilite: null, email: maj.email as string, langue: null, etiquettes: [] }, fichier, QUAND);
    expect(e.action).toBe("completer");
    for (const interdit of ["nom", "notes", "email", "optin_email", "source"]) expect(e.valeurs).not.toHaveProperty(interdit);
  });
  it("tant que la migration n'est pas appliquée, aucune colonne de l'import n'est écrite", () => {
    expect(ecritureCahier({ nom: "", email: "a@exemple.fr", notes: null }, { nom: "Saisi", email: "b@exemple.fr", noteClient: "Note" }, QUAND, false)).toEqual({ updated_at: QUAND, nom: "Saisi", email: "b@exemple.fr", notes: "Note" });
  });
});

describe("limite de débit", () => {
  it("laisse passer jusqu'au plafond, puis refuse jusqu'à ce que la fenêtre glisse", () => {
    let passes: number[] = [];
    for (let i = 0; i < 3; i++) { const d = debit(passes, 1000 + i, 3, 60_000); expect(d.passe).toBe(true); passes = d.passes; }
    expect(debit(passes, 2000, 3, 60_000).passe).toBe(false);
    expect(debit(passes, 61_000, 3, 60_000)).toEqual({ passe: true, passes: [1001, 1002, 61_000] });
  });
});

describe("la fiche client dans le cahier", () => {
  it("venues du cahier et d'avant le cahier", () => {
    expect(venuesEnClair(7, 5)).toBe("7 venues, dont 5 avant le cahier");
    expect(venuesEnClair(5, 5)).toBe("5 venues avant le cahier");
    expect(venuesEnClair(1, 1)).toBe("1 venue avant le cahier");
    expect(venuesEnClair(2, 0)).toBe("2 venues");
    expect(venuesEnClair(0, 0)).toBe("Pas encore venu");
  });
  it("la langue ne se dit que si elle n'est pas le français", () => {
    expect([langueEnClair("fr"), langueEnClair("FR"), langueEnClair(null), langueEnClair("")]).toEqual([null, null, null, null]);
    expect(langueEnClair("en")).toBe("anglais");
    expect(langueEnClair("zz")).toBe("zz");
  });
  it("accord pour les e-mails d'information", () => {
    expect(accordEnClair(true, "2024-03-03T17:30:00.000Z")).toBe("Oui depuis le 3 mars 2024");
    expect(accordEnClair(true, "2024-02-29T23:30:00.000Z")).toBe("Oui depuis le 1er mars 2024");
    expect(accordEnClair(true, null)).toBe("Oui");
    expect(accordEnClair(false, "2024-03-03T17:30:00.000Z")).toBe("Non");
  });
});

describe("l'import dans Paramètres", () => {
  it("n'est proposé qu'à la direction, dans le module Réservations", () => {
    const voit = (role: "group_admin" | "manager" | "equipier") =>
      (modulesVisibles(MODULES_PARAMETRES, () => true, { role, can: () => true, large: true, caisse: true }).find((m) => m.id === "reservations")?.reglages ?? []).map((r) => r.href);
    expect(voit("group_admin")).toContain("/reservations/import-clients");
    expect(voit("manager")).not.toContain("/reservations/import-clients");
    expect(voit("equipier")).not.toContain("/reservations/import-clients");
  });
});
