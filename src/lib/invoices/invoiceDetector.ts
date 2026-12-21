/**
 * Auto-detection of establishment and supplier from invoice PDF text.
 */

export type DetectedSupplier = {
  slug: string;
  name: string;
  matchedKeyword: string;
};

export type DetectedEtablissement = {
  slug: string;
  name: string;
  matchedKeyword: string;
};

export type DetectionResult = {
  supplier: DetectedSupplier | null;
  etablissement: DetectedEtablissement | null;
};

const ETAB_KEYWORDS: Record<string, { name: string; keywords: string[] }> = {
  bello_mio: {
    name: "Bello Mio",
    keywords: ["SARL SASHA", "SASHA", "BELLO MIO", "BELLOMIO"],
  },
  piccola_mia: {
    name: "Piccola Mia",
    // "PICCOLAMIA"/"SARL FRATELLI" : factures Cozigou · "VILLE PEPIN" : adresse (factures SUM)
    keywords: ["SARL I FRATELLI", "I FRATELLI", "IFRATELLI", "SARL FRATELLI", "PICCOLA MIA", "PICCOLAMIA", "VILLE PEPIN"],
  },
};

const SUPPLIER_KEYWORDS: Record<string, { name: string; keywords: string[] }> = {
  // En tête : ses factures ne doivent pas être prises pour un autre grossiste en boissons
  ouestboissons: { name: "Ouest Boissons", keywords: ["OUEST BOISSONS", "ST MALO BOISSONS DISTRIBUTION"] },
  mael:     { name: "Maël",     keywords: ["MAEL", "MAËL", "MAEL SARL"] },
  pomona:   { name: "Pomona TerreAzur", keywords: ["TERREAZUR", "TERRE AZUR", "TA BRETAGNE", "TA RENNES", "POMONA"] },
  billard:  { name: "Le Père Billard", keywords: ["LE PERE BILLARD", "PERE BILLARD", "LEPEREBILLARD", "CORSAIRE MAREE"] },
  metro:    { name: "Metro",    keywords: ["METRO", "MÉTRO", "METRO CASH", "METRO FRANCE"] },
  masse:    { name: "Masse",    keywords: ["MASSE"] },
  cozigou:  { name: "Cozigou",  keywords: ["COZIGOU"] },
  vinoflo:  { name: "Vinoflo",  keywords: ["VINOFLO"] },
  carniato: { name: "Carniato", keywords: ["CARNIATO"] },
  barspirits: { name: "Bar Spirits", keywords: ["BAR SPIRITS", "BARSPIRITS"] },
  sum:      { name: "Sum",      keywords: ["SUM SARL", "SUM "] },
  armor:    { name: "Armor",    keywords: ["ARMOR"] },
  lmdw:     { name: "LMDW",    keywords: ["LMDW", "MAISON DU WHISKY", "SOCIETE NOUVELLE DE PRODUITS ALIMENTAIRES"] },
  sdpf:     { name: "SDPF",    keywords: ["S.D.P.F", "SDPF", "PROGOURMANDS", "PRODUITS FINS"] },
  elien:    { name: "Eric Elien", keywords: ["ERIC ELIEN", "ELIEN", "ARTISAN GLACIER"] },
  hardy:    { name: "Maison Hardy", keywords: ["MAISON HARDY", "CHEVILLE 35", "CHEVI35", "SAS CHEVILLE"] },
  snak:     { name: "SNAK", keywords: ["SNAK SRL", "SNAK"] },
  celtik:   { name: "Cafés Celtik", keywords: ["CAFES-CELTIK", "CAFES CELTIK", "CAFÉS CELTIK"] },
};

/**
 * Detect supplier and establishment from raw PDF text.
 * Searches for keywords (case-insensitive) in the text.
 */
export function detectInvoice(rawText: string): DetectionResult {
  // Collapse spaced-out uppercase words: "V I N O F L O" → "VINOFLO"
  // pdfToText sometimes produces this pattern from certain PDFs
  let upper = rawText.toUpperCase();
  upper = upper.replace(/\b([A-ZÀ-Ü])((?:\s[A-ZÀ-Ü]){2,})\b/g, (_, first, rest) => first + rest.replace(/\s/g, ""));

  let supplier: DetectedSupplier | null = null;
  for (const [slug, { name, keywords }] of Object.entries(SUPPLIER_KEYWORDS)) {
    for (const kw of keywords) {
      if (upper.includes(kw.toUpperCase())) {
        supplier = { slug, name, matchedKeyword: kw };
        break;
      }
    }
    if (supplier) break;
  }

  let etablissement: DetectedEtablissement | null = null;
  for (const [slug, { name, keywords }] of Object.entries(ETAB_KEYWORDS)) {
    for (const kw of keywords) {
      if (upper.includes(kw.toUpperCase())) {
        etablissement = { slug, name, matchedKeyword: kw };
        break;
      }
    }
    if (etablissement) break;
  }

  return { supplier, etablissement };
}

/** Map supplier slug to the parser module name used in API routes */
export function supplierSlugToRoute(slug: string): string {
  const map: Record<string, string> = {
    mael: "mael",
    metro: "metro",
    masse: "masse",
    cozigou: "cozigou",
    vinoflo: "vinoflo",
    carniato: "carniato",
    barspirits: "barspirits",
    sum: "sum",
    armor: "armor",
    lmdw: "lmdw",
    sdpf: "sdpf",
    elien: "elien",
    hardy: "hardy",
    snak: "snak",
    pomona: "pomona",
    billard: "billard",
    ouestboissons: "ouestboissons",
  };
  return map[slug] ?? slug;
}
