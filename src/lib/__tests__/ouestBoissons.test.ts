import { describe, it, expect } from "vitest";
import { parseOuestBoissonsInvoiceText } from "@/lib/invoices/ouestboissons";
import { detectInvoice } from "@/lib/invoices/invoiceDetector";
import { extractPackFromName } from "@/lib/invoices/utils";

// Extrait du texte lu par l'appli sur la facture VTE-20261210509 du 21/12/2026
const TEXTE = `OUEST BOISSONS MAYENNE - ILLE ET VILAINE 009197 (DSAC) COMMUNAUTE EUROPEENNE
Ets ST MALO BOISSONS DISTRIBUTION BELLO MIO
RCS : 321815664 CAPITAL 592000 EUROS SARL SASHA
FACTURE VTE-20261210509 du 21/12/2026 BL ORIGINE 00020615
Code Désignation Nom. CEE Montant V Drt Unit. PU Avec Drt Consigne Decons. Vol Effectif Alcool Pur Poids Brut Poids Net
0004249 SIROP MONIN ROSE 70CL 1 BTL 1 BTL 9.7876 9.79 2 9.7876 0.700 0.70 1.45 1.45
0003182 LIQUEUR LIMONCELLO QUAGLIA 28% 70CL*** 1 BTL 1 BTL 13.9879 17.78 1 3.7875 17.7754 28.00 0.700 0.70 0.20 1.40 1.40
0006424 PASTILLES NETTOYANTES PULY 1GR BTE X100 1 CAR 12 UNI 13.3733 160.48 1 13.3733 12.00 12.00
0000488 PET LA FRENCH GINGER BEER 100CL X6** 1 CAR 6 BTL 1.8584 11.43 2 0.0461 1.9045 1.000 6.00 6.36 6.36
Dont 1 BOUTEILLE Offerts
0000342 F.30L PORETTI 4 LUPPOLI 1 FUT 30 L 2.8300 97.26 1 0.4120 3.2420 30.00 5.00 1.000 30.00 1.50 35.00 35.00
0003952 SUCRE BUCHET EXTRA FIN ILLY CARTON 2.4KG 1 PAQ 1 PAQ 19.8872 19.89 2 19.8872 2.40 2.40
0004052 PAILLES FIBRE VEGETALE 40X250 1 UNI 1 UNI 7.5493 7.55 1 7.5493 1.000 1.00
OUEST BOISSONS MAYENNE - ILLE ET VILAINE 009197 BELLO MIO FACTURE VTE-20261210509 du 21/12/2026 Page: 2 2/
7006223 LIQUEUR LIMONCELLO VILLA DUCA 25%70CL*** 1 BTL 1 BTL 7.2300 10.61 1 3.3817 10.6117 25.00 0.700 0.70 0.18 1.45 1.45
0072607 PET LIMONADE ABEILLE PET 100CL X6 1 FAR 6 PET 0.6152 5.01 2 0.2192 0.8344 1.000 6.00 6.37 6.37
0002553 BIB 3L BRASTIS PASTIS BRETON 45% 1 BIB 3 L 16.8008 76.49 1 8.6959 25.4967 45.00 1.000 3.00 1.35 3.00 3.00
TOT QTE 23.00
ART. EN PRECOMMANDE LIVRES DES RECEPTION
0004848 *FRUIT FOR MIX ANANAS GIFFARD 100CL*** 1 BTL
Marchandises: 552.05 - Cotisation sécu: 15.56 - Accise: 12.36 - Régie: 57.43 - Autre Droit: 1.87 - Fr liv&comp G.O: 6.80 - Eco taxe: 0.54 Totaux 64.60 4.26 91.85 91.85
Taux TVA Montant H.T. Montant TVA Total TTC 760.44 € Transport
Consignes 30.00 € 5 3
1 20.00 % 539.86 107.97 RECETTES DE DOUANES DE RENNES
Total Facturé 790.44 €
2 5.50 % 106.74 5.87 5 JOURS
646.60 113.84 Déconsignes Parcours : RO N°Vehicule ET-053-YG
Net facture 790.44 € Entreprise du signataire et n° de téléphone`;

describe("facture Ouest Boissons", () => {
  const f = parseOuestBoissonsInvoiceText(TEXTE);
  const ligne = (sku: string) => f.lines.find((l) => l.sku === sku)!;

  it("lit le numéro, la date et les totaux", () => {
    expect(f.invoice_number).toBe("VTE-20261210509");
    expect(f.invoice_date).toBe("21/12/2026");
    expect(f.total_ht).toBe(646.6);
    expect(f.total_ttc).toBe(760.44);
  });

  it("garde les lignes facturées et écarte la précommande sans prix", () => {
    expect(f.lines).toHaveLength(10);
    expect(f.lines.some((l) => l.sku === "0004848")).toBe(false);
  });

  it("prend le prix droits compris et retire les astérisques", () => {
    const l = ligne("0003182");
    expect(l.name).toBe("LIQUEUR LIMONCELLO QUAGLIA 28% 70CL");
    expect(l.unit_price).toBe(17.78);
    expect(l.tax_rate).toBe(20);
    expect(l.piece_volume_ml).toBe(700);
    expect(ligne("0004249").tax_rate).toBe(5.5);
    expect(ligne("7006223").piece_volume_ml).toBe(700);
  });

  it("compte un fût et un bib à la pièce, pas au litre", () => {
    expect(ligne("0000342")).toMatchObject({ quantity: 1, unit_price: 97.26, piece_volume_ml: 30000 });
    expect(ligne("0002553")).toMatchObject({ quantity: 1, unit_price: 76.49, piece_volume_ml: 3000 });
  });

  it("compte un carton entier au prix du carton", () => {
    // « X6 » dans le nom : l'import divise le prix par 6, il lui faut donc le prix du carton (vécu 21/12 : 0,32 € la bouteille)
    expect(ligne("0000488")).toMatchObject({ quantity: 1, unit_price: 11.43, piece_volume_ml: 1000, notes: "Dont 1 BOUTEILLE Offerts" });
    expect(ligne("0072607")).toMatchObject({ quantity: 1, unit_price: 5.01, name: "PET LIMONADE ABEILLE PET 100CL X6" });
    // 12 boîtes de 100 pastilles : le prix est celui de la boîte
    expect(ligne("0006424")).toMatchObject({ quantity: 12, unit_price: 13.3733 });
    expect(ligne("0003952").piece_weight_g).toBe(2400);
  });

  it("ne prend pas un carton de 2,4 kg pour un lot de 2", () => {
    expect(extractPackFromName("SUCRE BUCHET EXTRA FIN ILLY CARTON 2.4KG")).toBeNull();
    expect(extractPackFromName("CARTON DE 12")?.count).toBe(12);
    expect(extractPackFromName("PET LA FRENCH GINGER BEER 100CL X6")?.count).toBe(6);
  });

  it("est reconnue comme Ouest Boissons, pour Bello Mio", () => {
    const d = detectInvoice(TEXTE);
    expect(d.supplier?.slug).toBe("ouestboissons");
    expect(d.etablissement?.slug).toBe("bello_mio");
  });
});
