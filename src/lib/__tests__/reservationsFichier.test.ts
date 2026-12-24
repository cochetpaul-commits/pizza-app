import { describe, it, expect } from "vitest";
import {
  CHIFFRES_MIN, RECHERCHE_MAX, TAILLE_PAGE, analyserRecherche, echapperMotif, adresseApresNumero, adresseDuChoix, filtresProposition, plusVenus, texteProposition, filtresRecherche, habituesParLeCahier, ligneCreation, lireFiltre, lirePage,
  motifSansAccents, nombrePages, seuilHabitues, validerCreationClient, valeurFiltre,
} from "@/lib/reservationsFichier";
import { BORNES } from "@/lib/reservationsImport";

/** Le motif tel que la base l'applique : `imatch` ne regarde pas la casse */
const trouve = (motif: string, texte: string) => new RegExp(motif, "i").test(texte);
/** Les valeurs entre guillemets d'une condition, relues comme PostgREST les relit */
const valeurs = (condition: string) => [...condition.matchAll(/"((?:[^"\\]|\\.)*)"/g)].map((m) => m[1].replace(/\\(.)/g, "$1"));

describe("analyserRecherche", () => {
  it("ne cherche rien quand rien n'est tapé", () => {
    for (const v of ["", "   ", null, undefined, 12, {}]) expect(analyserRecherche(v)).toEqual({ type: "aucune" });
  });

  it("reconnaît un numéro entier, quelle que soit son écriture", () => {
    for (const v of ["06 39 98 01 02", "0639980102", "+33 6 39 98 01 02", "0033639980102", "+33 (0)6 39 98 01 02", "06.39.98.01.02"]) {
      expect(analyserRecherche(v), v).toEqual({ type: "telephone", exact: "+33639980102" });
    }
  });

  it("cherche un morceau de numéro à partir de 4 chiffres", () => {
    expect(analyserRecherche("0639")).toEqual({ type: "fragment", motifs: ["^\\+33639", "0639"] });
    expect(analyserRecherche("06 39 98")).toEqual({ type: "fragment", motifs: ["^\\+3363998", "063998"] });
    expect(analyserRecherche("+33 6 39")).toEqual({ type: "fragment", motifs: ["^\\+33639"] });
    expect(analyserRecherche("+33 (0)6 39")).toEqual({ type: "fragment", motifs: ["^\\+33639"] });
    expect(analyserRecherche("0033 06 39")).toEqual({ type: "fragment", motifs: ["^\\+33639", "00330639"] });
    expect(analyserRecherche("98 01")).toEqual({ type: "fragment", motifs: ["9801"] });
    expect(analyserRecherche("+44 79")).toEqual({ type: "fragment", motifs: ["^\\+4479"] });
  });

  it("un morceau de numéro retrouve le numéro enregistré", () => {
    const enBase = "+33639980102";
    const r = (v: string) => { const a = analyserRecherche(v); return a.type === "fragment" && a.motifs.some((m) => new RegExp(m).test(enBase)); };
    for (const v of ["0639", "06 39 98 01", "9801", "0102", "+33 6 39 98", "98 01 02"]) expect(r(v), v).toBe(true);
    for (const v of ["0739", "9802", "+34 6 39"]) expect(r(v), v).toBe(false);
  });

  it("des chiffres qui commencent par 00 sont cherchés comme indicatif et comme milieu de numéro", () => {
    expect(analyserRecherche("0012")).toEqual({ type: "fragment", motifs: ["^\\+12", "0012"] });
    expect(analyserRecherche("00 12 34")).toEqual({ type: "fragment", motifs: ["^\\+1234", "001234"] });
    expect(analyserRecherche("0000")).toEqual({ type: "fragment", motifs: ["^\\+00", "0000"] });
    const trouveNumero = (v: string, enBase: string) => { const a = analyserRecherche(v); return a.type === "fragment" && a.motifs.some((m) => new RegExp(m).test(enBase)); };
    expect(trouveNumero("0012", "+33639980012")).toBe(true);
    expect(trouveNumero("00 12 34", "+33600123456")).toBe(true);
    expect(trouveNumero("00 12 34", "+12345550199")).toBe(true);
    expect(trouveNumero("0012", "+33639980102")).toBe(false);
    // Un « + » tapé dit clairement que c'est un indicatif : pas de recherche au milieu
    expect(analyserRecherche("+12 34")).toEqual({ type: "fragment", motifs: ["^\\+1234"] });
    expect(analyserRecherche("001").type).toBe("incomplete");
  });

  it("un numéro étranger, même long, est cherché comme un début : il n'est peut-être pas fini", () => {
    expect(analyserRecherche("+32 475 55 0")).toEqual({ type: "fragment", motifs: ["^\\+32475550"] });
    expect(analyserRecherche("+32 475 55 01 99")).toEqual({ type: "fragment", motifs: ["^\\+32475550199"] });
    expect(analyserRecherche("0032 475 55 01")).toEqual({ type: "fragment", motifs: ["^\\+324755501", "00324755501"] });
    const enBase = "+32475550199";
    for (const v of ["+32 475", "+32 475 55", "+32 475 55 0", "+32 475 55 01 9", "+32 475 55 01 99", "0032 475 55 01 99"]) {
      const a = analyserRecherche(v);
      expect(a.type === "fragment" && a.motifs.some((m) => new RegExp(m).test(enBase)), v).toBe(true);
    }
    // Un numéro français entier reste comparé à l'identique
    expect(analyserRecherche("+33 6 39 98 01 02")).toEqual({ type: "telephone", exact: "+33639980102" });
  });

  it("demande plus de chiffres ou de lettres quand c'est trop court", () => {
    expect(CHIFFRES_MIN).toBe(4);
    for (const v of ["063", "06", "+33 6", "1 2 3"]) expect(analyserRecherche(v).type, v).toBe("incomplete");
    for (const v of ["a", "+", "é"]) expect(analyserRecherche(v).type, v).toBe("incomplete");
    expect(analyserRecherche("@").type).toBe("incomplete");
  });

  it("reconnaît une adresse e-mail à son arobase", () => {
    expect(analyserRecherche(" Camille.Essai@Exemple.fr ")).toEqual({ type: "email", motif: "Camille\\.Essai@Exemple\\.fr" });
    expect(analyserRecherche("@exemple.fr")).toEqual({ type: "email", motif: "@exemple\\.fr" });
  });

  it("cherche des mots dans le nom, le prénom et l'adresse, cinq au plus", () => {
    const r = analyserRecherche("  Martin   camille ");
    expect(r.type).toBe("nom");
    expect(r.type === "nom" && r.motifs.length).toBe(2);
    const long = analyserRecherche("a b c d e f g h");
    expect(long.type === "nom" && long.motifs.length).toBe(5);
  });

  it("coupe une recherche trop longue et retire les caractères invisibles", () => {
    const r = analyserRecherche(`${"a".repeat(300)}`);
    expect(r.type === "nom" && r.motifs[0].length).toBeLessThanOrEqual(RECHERCHE_MAX * "[aàâäáãAÀÂÄÁÃ]".length);
    expect(analyserRecherche("mar\u0000tin\n")).toEqual(analyserRecherche("mar tin"));
  });
});

describe("motifSansAccents", () => {
  it("ne tient compte ni des accents ni de la casse, dans les deux sens", () => {
    for (const tape of ["helene", "Hélène", "HELENE", "hélene"]) {
      const m = motifSansAccents(tape);
      for (const enBase of ["Hélène", "HELENE", "helene", "HÉLÈNE", "Marie-Hélène Essai"]) expect(trouve(m, enBase), `${tape} / ${enBase}`).toBe(true);
      expect(trouve(m, "Helen")).toBe(false);
    }
    expect(trouve(motifSansAccents("francois"), "François")).toBe(true);
    expect(trouve(motifSansAccents("François"), "FRANCOIS")).toBe(true);
    expect(trouve(motifSansAccents("munoz"), "Muñoz")).toBe(true);
  });

  it("un tiret trouve une espace, une apostrophe droite trouve la courbe", () => {
    expect(trouve(motifSansAccents("jean-pierre"), "Jean Pierre")).toBe(true);
    expect(trouve(motifSansAccents("jean-pierre"), "Jean-Pierre")).toBe(true);
    expect(trouve(motifSansAccents("d'essai"), "D’Essai")).toBe(true);
    expect(trouve(motifSansAccents("d’essai"), "d'Essai")).toBe(true);
  });

  it("ne laisse aucun caractère tapé agir comme une expression régulière", () => {
    expect(trouve(motifSansAccents(".*"), "Martin")).toBe(false);
    expect(trouve(motifSansAccents(".*"), "x.*y")).toBe(true);
    expect(trouve(motifSansAccents("a|b"), "b")).toBe(false);
    expect(trouve(motifSansAccents("(martin"), "(Martin)")).toBe(true);
    expect(trouve(motifSansAccents("[a-z]+"), "martin")).toBe(false);
    expect(() => new RegExp(motifSansAccents("(((\\[[{{**??++^^$$"))).not.toThrow();
  });
});

describe("échappement du filtre", () => {
  it("echapperMotif neutralise chaque caractère spécial", () => {
    const special = "\\^$.|?*+()[]{}";
    expect(new RegExp(`^${echapperMotif(special)}$`).test(special)).toBe(true);
    expect(echapperMotif("martin")).toBe("martin");
  });

  it("% et _ ne sont pas des jokers : ils se cherchent tels quels", () => {
    const r = analyserRecherche("100%_x");
    expect(r.type).toBe("nom");
    const m = r.type === "nom" ? r.motifs[0] : "";
    expect(trouve(m, "100%_x")).toBe(true);
    expect(trouve(m, "100abx")).toBe(false);
    // Aucune comparaison « like » n'est produite : ni % ni _ ni * n'y ont de sens
    for (const v of ["100%", "a_b", "a*b", "06 39 98", "x@y.fr"]) expect(filtresRecherche(analyserRecherche(v)).join(" ")).not.toMatch(/\.i?like\./);
  });

  it("valeurFiltre met la valeur entre guillemets et protège guillemet et barre oblique", () => {
    expect(valeurFiltre("a,b)")).toBe('"a,b)"');
    expect(valeurFiltre('a"b')).toBe('"a\\"b"');
    expect(valeurFiltre("a\\b")).toBe('"a\\\\b"');
    expect(valeurs(valeurFiltre('x\\"y,z'))).toEqual(['x\\"y,z']);
  });

  it("une virgule, des parenthèses ou un guillemet tapés ne sortent jamais de la valeur", () => {
    const attaques = ['x,bloque.eq.true', 'x),or(bloque.eq.true', 'x",id.neq."', 'x\\",id.neq.\\"', "x.eq.y", "nom.imatch.a", 'a")) or 1=1 --', "x@y.fr,bloque.eq.true", 'x@"),or=(id.gt."'];
    for (const attaque of attaques) {
      const conditions = filtresRecherche(analyserRecherche(attaque));
      expect(conditions.length, attaque).toBeGreaterThan(0);
      for (const condition of conditions) {
        // Hors des guillemets, il ne reste que des comparaisons écrites par le code, séparées par des virgules
        const hors = condition.replace(/"(?:[^"\\]|\\.)*"/g, '""');
        expect(hors, attaque).toMatch(/^(?:(?:nom|prenom|email|telephone)\.(?:imatch|match|eq)\.""(?:,|$))+$/);
      }
    }
  });

  it("pose une condition par mot, chacune sur le nom, le prénom et l'adresse", () => {
    const conditions = filtresRecherche(analyserRecherche("martin camille"));
    expect(conditions).toHaveLength(2);
    expect(conditions[0].split(",").map((c) => c.split(".").slice(0, 2).join("."))).toEqual(["nom.imatch", "prenom.imatch", "email.imatch"]);
    expect(valeurs(conditions[0])[0]).toBe(motifSansAccents("martin"));
  });

  it("un numéro entier se compare à l'identique, un morceau par motif, sans recherche rien", () => {
    expect(filtresRecherche(analyserRecherche("06 39 98 01 02"))).toEqual(['telephone.eq."+33639980102"']);
    const morceau = filtresRecherche(analyserRecherche("0639"));
    expect(morceau).toHaveLength(1);
    expect(valeurs(morceau[0])).toEqual(["^\\+33639", "0639"]);
    expect(filtresRecherche({ type: "aucune" })).toEqual([]);
    expect(filtresRecherche(analyserRecherche("06"))).toEqual([]);
  });
});

describe("pages et filtres", () => {
  it("borne le numéro de page et ignore ce qui n'en est pas un", () => {
    expect(TAILLE_PAGE).toBe(50);
    expect(lirePage(3)).toBe(3);
    expect(lirePage("4")).toBe(4);
    for (const v of [0, -2, "abc", null, undefined, NaN, Infinity, 1.5, {}, "1e9"]) expect(lirePage(v), String(v)).toBe(1);
    expect(lirePage(10 ** 9)).toBe(100_000);
  });
  it("compte les pages", () => {
    expect([0, 1, 50, 51, 23824].map(nombrePages)).toEqual([1, 1, 1, 2, 477]);
  });
  it("un filtre inconnu vaut « tous »", () => {
    expect(lireFiltre("bloques")).toBe("bloques");
    for (const v of ["", "tout", null, 3, "bloque.eq.true"]) expect(lireFiltre(v)).toBe("tous");
  });
});

describe("filtresProposition : proposer sans laisser parcourir le fichier", () => {
  it("rien sous 3 lettres ou 4 chiffres, ni hors de ce que le champ attend", () => {
    for (const v of ["", "a", "ex", "Le M", "a b c", "...", "''-", 3, null, "elodie@exemple.fr", "0639"]) expect(filtresProposition("nom", v), String(v)).toBeNull();
    for (const v of ["", "063", "06 3", "+33", "+33 6 39", "0033 639", "Exemplaire", null]) expect(filtresProposition("telephone", v), String(v)).toBeNull();
  });
  it("à partir de 3 lettres : début d'un nom ou d'un prénom, sans accent, jamais dans l'e-mail", () => {
    const f = filtresProposition("nom", "Élo exe")!;
    expect(f).toHaveLength(2);
    expect(f.join()).not.toContain("email");
    expect(f[0]).toBe('nom.imatch."(^|[^[:alpha:]])[eéèêëEÉÈÊË]l[oôöóõOÔÖÓÕ]",prenom.imatch."(^|[^[:alpha:]])[eéèêëEÉÈÊË]l[oôöóõOÔÖÓÕ]"');
  });
  it("un caractère spécial tapé reste du texte", () => {
    expect(filtresProposition("nom", 'abc")*,id.neq.')!.join()).toContain('\\\\)\\\\*');
    expect(filtresProposition("nom", "...abc")).toHaveLength(1);
  });
  it("à partir de 4 chiffres : un morceau, ou le numéro entier", () => {
    expect(filtresProposition("telephone", "06 39")).toEqual(['telephone.match."^\\\\+33639",telephone.match."0639"']);
    expect(filtresProposition("telephone", "+33 6 39 9")).toHaveLength(1);
    expect(filtresProposition("telephone", "06 39 98 01 02")).toEqual(['telephone.eq."+33639980102"']);
  });
});

describe("clients proposés : lesquels, et ce que leur choix remplit", () => {
  it("compte aussi les venues du cahier avant de couper", () => {
    const fiches = [{ id: "a", visites_importees: 2 }, { id: "b", visites_importees: 1 }, { id: "c", visites_importees: null }];
    expect(plusVenus(fiches, new Map([["c", 9]]), 2).map((f) => [f.id, f.visites])).toEqual([["c", 9], ["a", 2]]);
    expect(plusVenus(fiches, new Map([["b", 1]])).map((f) => f.id)).toEqual(["a", "b", "c"]);
  });
  it("ne joint l'autre champ que s'il a été tapé à la main", () => {
    expect(texteProposition("nom", { nom: "Essai", prenom: "Anne" }, { nom: "Essai", prenom: "" })).toBe("Essai");
    expect(texteProposition("nom", { nom: "Essai", prenom: "Anne" }, { nom: "Essai", prenom: "Anne" })).toBe("Anne Essai");
    expect(texteProposition("prenom", { nom: "Essai", prenom: "Anne" }, { nom: "Autre", prenom: "Anne" })).toBe("Anne");
  });
  it("numéro corrigé : l'adresse du client précédent ne reste pas", () => {
    const base = { remplie: "a@exemple.fr", fiche: "b@exemple.fr", depart: "r@exemple.fr", creation: false };
    expect(adresseApresNumero({ ...base, vue: "a@exemple.fr" })).toBe("r@exemple.fr");
    expect(adresseApresNumero({ ...base, vue: "tapee@exemple.fr" })).toBe("tapee@exemple.fr");
    // La fiche relue du client choisi : rien ne bouge
    expect(adresseApresNumero({ ...base, vue: "a@exemple.fr", fiche: "a@exemple.fr" })).toBe("a@exemple.fr");
    // En modification, l'adresse d'une fiche ne s'écrit jamais seule
    expect(adresseApresNumero({ ...base, vue: "", remplie: "" })).toBe("");
    expect(adresseApresNumero({ ...base, vue: "a@exemple.fr", creation: true })).toBe("b@exemple.fr");
    expect(adresseApresNumero({ ...base, vue: "tapee@exemple.fr", creation: true })).toBe("tapee@exemple.fr");
  });
  it("client choisi sans e-mail : garde l'adresse d'une réservation sans numéro, pas celle d'un autre client", () => {
    const base = { vue: "r@exemple.fr", remplie: "", fiche: "", depart: "r@exemple.fr", departSansNumero: true };
    expect(adresseDuChoix(base)).toBe("r@exemple.fr");
    expect(adresseDuChoix({ ...base, departSansNumero: false })).toBe("");
    expect(adresseDuChoix({ ...base, vue: "a@exemple.fr", remplie: "a@exemple.fr" })).toBe("r@exemple.fr");
    expect(adresseDuChoix({ ...base, vue: "tapee@exemple.fr", departSansNumero: false })).toBe("tapee@exemple.fr");
    expect(adresseDuChoix({ ...base, vue: "" })).toBe("");
    expect(adresseDuChoix({ ...base, fiche: "b@exemple.fr" })).toBe("b@exemple.fr");
  });
});

describe("le filtre « Habitués » suit les niveaux réglés", () => {
  it("5 venues tant que rien n'est réglé, puis le plus petit niveau", () => {
    expect(seuilHabitues([])).toBe(5);
    expect(seuilHabitues(null)).toBe(5);
    expect(seuilHabitues([{ nom: "B", des: 12, couleur: "bleu" }, { nom: "A", des: 3, couleur: "vert" }])).toBe(12);
  });
});

describe("habituesParLeCahier", () => {
  it("garde ceux qui passent le seuil grâce au cahier seulement", () => {
    const venues = new Map([["a", 5], ["b", 2], ["c", 2], ["d", 1], ["e", 3]]);
    const importees = new Map([["a", 0], ["b", 3], ["c", 2], ["d", 9]]);
    // a : 5 dans le cahier ; b : 2 + 3 ; c : 2 + 2, pas assez ; d : déjà habitué par l'ancien outil ; e : fiche sans venue importée, 3
    expect(habituesParLeCahier(venues, importees)).toEqual(["a", "b"]);
    expect(habituesParLeCahier(new Map(), importees)).toEqual([]);
  });
  it("met les plus venus d'abord, puis l'identifiant : une coupe retire les moins assidus", () => {
    expect(habituesParLeCahier(new Map([["a", 5], ["d", 6], ["c", 6], ["z", 4]]), new Map([["z", 4]]))).toEqual(["z", "c", "d", "a"]);
  });
});

describe("validerCreationClient", () => {
  const manager = { manager: true };
  const base = { nom: " Essai ", telephone: "06 39 98 01 02" };

  it("exige un nom et un numéro lisible", () => {
    expect(validerCreationClient({ telephone: "06 39 98 01 02" }, manager)).toEqual({ erreur: "Le nom est obligatoire." });
    expect(validerCreationClient({ nom: "  ", telephone: "06 39 98 01 02" }, manager)).toEqual({ erreur: "Le nom est obligatoire." });
    expect("erreur" in validerCreationClient({ nom: "Essai" }, manager)).toBe(true);
    expect("erreur" in validerCreationClient({ nom: "Essai", telephone: "06 39" }, manager)).toBe(true);
    for (const v of [null, "x", [], 3]) expect(validerCreationClient(v, manager)).toEqual({ erreur: "Saisie illisible." });
  });

  it("ramène le numéro à sa seule écriture et nettoie les champs", () => {
    const v = validerCreationClient({ ...base, prenom: " Camille ", civilite: "mme", email: " Camille@Exemple.FR ", notes: " Table ronde ", langue: "EN", etiquettes: ["Habitué", "habitue", " Terrasse "], optin_email: true, optin_sms: true }, manager);
    expect(v).toEqual({ valeurs: {
      nom: "Essai", telephone: "+33639980102", prenom: "Camille", civilite: "mme", email: "camille@exemple.fr", notes: "Table ronde",
      etiquettes: ["Habitué", "Terrasse"], langue: "en", optin_email: true, optin_sms: true,
    } });
  });

  it("une fiche réduite au nom et au numéro est acceptée, tout le reste vide", () => {
    expect(validerCreationClient({ ...base, prenom: "", email: "", notes: "", civilite: null, langue: "", etiquettes: [] }, manager)).toEqual({ valeurs: {
      nom: "Essai", telephone: "+33639980102", prenom: null, civilite: null, email: null, notes: null, etiquettes: [], langue: null, optin_email: false, optin_sms: false,
    } });
  });

  it("refuse l'accord pour les e-mails sans adresse", () => {
    expect("erreur" in validerCreationClient({ ...base, optin_email: true }, manager)).toBe(true);
    expect("erreur" in validerCreationClient({ ...base, email: "", optin_email: true }, manager)).toBe(true);
    expect("valeurs" in validerCreationClient({ ...base, email: "camille@exemple.fr", optin_email: true }, manager)).toBe(true);
  });

  it("reprend les règles de la fiche : adresse, civilité, longueurs, étiquettes", () => {
    const refuse = (plus: Record<string, unknown>) => "erreur" in validerCreationClient({ ...base, ...plus }, manager);
    expect(refuse({ email: "pas-une-adresse" })).toBe(true);
    expect(refuse({ civilite: "dr" })).toBe(true);
    expect(refuse({ nom: "x".repeat(BORNES.nom + 1) })).toBe(true);
    expect(refuse({ notes: "x".repeat(BORNES.note + 1) })).toBe(true);
    expect(refuse({ etiquettes: ["x".repeat(BORNES.etiquette + 1)] })).toBe(true);
    expect(refuse({ etiquettes: Array.from({ length: BORNES.etiquettes + 1 }, (_, i) => `e${i}`) })).toBe(true);
    expect(refuse({ etiquettes: "vip" })).toBe(true);
    expect(refuse({ langue: "français !" })).toBe(true);
    expect(refuse({ optin_sms: "oui" })).toBe(true);
    expect(refuse({ optin_email: "oui" })).toBe(true);
    expect(refuse({ bloque: true })).toBe(true);
  });

  it("les étiquettes restent réservées aux managers et à la direction", () => {
    expect(validerCreationClient({ ...base, etiquettes: ["VIP"] }, { manager: false })).toMatchObject({ interdit: true });
    expect("valeurs" in validerCreationClient(base, { manager: false })).toBe(true);
  });

  it("ne garde aucun champ qu'elle ne connaît pas", () => {
    const v = validerCreationClient({ ...base, etablissement_id: "autre", source: "zenchef", visites_importees: 99, id: "x" }, manager);
    expect("valeurs" in v && Object.keys(v.valeurs).sort()).toEqual(["civilite", "email", "etiquettes", "langue", "nom", "notes", "optin_email", "optin_sms", "prenom", "telephone"]);
  });
});

describe("ligneCreation", () => {
  const instant = "2026-12-26T10:00:00.000Z";
  const v = (plus: Record<string, unknown>) => {
    const r = validerCreationClient({ nom: "Essai", telephone: "06 39 98 01 02", ...plus }, { manager: true });
    if ("erreur" in r) throw new Error(r.erreur);
    return r.valeurs;
  };
  it("note la date de chaque accord donné, et rien sinon", () => {
    const avec = ligneCreation(v({ email: "camille@exemple.fr", optin_email: true, optin_sms: true }), "etab", instant);
    expect(avec).toMatchObject({ etablissement_id: "etab", telephone: "+33639980102", optin_email: true, optin_email_le: instant, optin_sms: true, optin_sms_le: instant });
    const sans = ligneCreation(v({}), "etab", instant);
    expect(sans).toMatchObject({ optin_email: false, optin_email_le: null, optin_sms: false, optin_sms_le: null });
  });
  it("n'écrit ni marque d'import, ni blocage, ni venues", () => {
    const ligne = ligneCreation(v({}), "etab", instant);
    for (const cle of ["source", "bloque", "visites_importees", "absence_importee", "importe_le", "id"]) expect(cle in ligne, cle).toBe(false);
  });
});
