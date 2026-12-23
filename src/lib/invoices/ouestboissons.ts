/**
 * Factures Ouest Boissons (St Malo Boissons Distribution), 21/12/2026.
 * Une ligne : CODE (7 chiffres) · désignation · quantité commandée + unité · quantité facturée + unité ·
 * prix unitaire hors droits · montant HT (droits compris) · code TVA (1 = 20 %, 2 = 5,5 %) · droits…
 * Le prix retenu est le montant HT divisé par la quantité, droits compris, comme chez Cozigou.
 */
import type { ParsedInvoice, ParsedLine } from "@/lib/invoices/importEngine";
import { extractPackFromName } from "@/lib/invoices/utils";

const LIGNE = /^(\d{7})\s+(.+?)\s+(\d+)\s+([A-Z]{1,4})\s+(\d+(?:\.\d+)?)\s+([A-Z]{1,4})\s+(\d+\.\d{4})\s+(\d+\.\d{2})\s+([12])(?:\s|$)/;

const arrondi = (n: number, d = 4) => Math.round(n * 10 ** d) / 10 ** d;

function lignes(text: string): ParsedLine[] {
  const out: ParsedLine[] = [];
  const vues = new Set<string>();
  for (const brut of text.split(/\r?\n/)) {
    const row = brut.trim();
    // « Dont 1 BOUTEILLE Offerts » : précision de la ligne qui précède
    if (/^Dont\s+\d+\s+.+Offerts?/i.test(row) && out.length > 0) {
      out[out.length - 1].notes = row;
      continue;
    }
    const m = row.match(LIGNE);
    if (!m) continue;
    const [, sku, designation, qCde, , qFac, uFac, , montant, tva] = m;
    const commande = parseInt(qCde, 10);
    const facture = parseFloat(qFac);
    const total = parseFloat(montant);
    const name = designation.replace(/\*+/g, "").replace(/\s+/g, " ").trim();

    // Fût et bib : la quantité facturée est en litres. On retient le nombre de contenants (1 fût à 97,26 €,
    // pas 30 litres à 3,24 €) et le volume du contenant.
    const auLitre = uFac === "L";
    // Carton entier (« 100CL X6 », 1 CAR facturé 6 BTL) : l'import lit « X6 » dans le nom et attend le prix du
    // carton, qu'il divise par 6. On retient donc le nombre de cartons (1 carton à 11,43 €, soit 1,905 € la bouteille).
    const colis = extractPackFromName(name);
    const cartonEntier = !auLitre && colis != null && colis.count > 1 && commande > 0 && facture === commande * colis.count;
    const quantity = auLitre ? Math.max(commande, 1) : cartonEntier ? commande : facture;
    let volume: number | null = null;
    if (auLitre) volume = Math.round((facture / quantity) * 1000);
    else {
      const cl = name.match(/(\d+(?:[.,]\d+)?)\s*CL\b/i);
      if (cl) volume = Math.round(parseFloat(cl[1].replace(",", ".")) * 10);
    }
    const kg = name.match(/(\d+(?:[.,]\d+)?)\s*KG\b/i);

    const cle = [sku, quantity, total].join("|");
    if (vues.has(cle)) continue;
    vues.add(cle);
    out.push({
      sku,
      name,
      quantity,
      unit: "pc",
      unit_price: quantity > 0 ? arrondi(total / quantity) : null,
      total_price: total,
      tax_rate: tva === "1" ? 20 : 5.5,
      notes: null,
      piece_weight_g: kg ? Math.round(parseFloat(kg[1].replace(",", ".")) * 1000) : null,
      piece_volume_ml: volume,
    });
  }
  return out;
}

export function parseOuestBoissonsInvoiceText(text: string): ParsedInvoice {
  const entete = text.match(/(FACTURE|AVOIR)\s+([A-Z]{2,4}-\d{6,})\s+du\s+(\d{2}\/\d{2}\/\d{4})/);
  // Tableau de TVA : « 1 20.00 % 539.86 107.97 » puis « 2 5.50 % 106.74 5.87 »
  let ht = 0;
  let trouve = false;
  for (const t of text.matchAll(/(?:^|\n)\s*[12]\s+\d{1,2}\.\d{2}\s*%\s+(\d+\.\d{2})\s+\d+\.\d{2}/g)) {
    ht += parseFloat(t[1]);
    trouve = true;
  }
  const ttc = text.match(/Total TTC\s+(\d+\.\d{2})/);
  return {
    invoice_number: entete ? entete[2] : null,
    invoice_date: entete ? entete[3] : null,
    total_ht: trouve ? arrondi(ht, 2) : null,
    total_ttc: ttc ? parseFloat(ttc[1]) : null,
    lines: lignes(text),
  };
}
