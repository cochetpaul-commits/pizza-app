import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { posteParCompte } from "@/lib/pennylane/posteParCompte";
import { getSupplierInvoices, getInvoiceCategories, getSuppliers, getTransactions, type PlDossier } from "@/lib/pennylane/api";

/**
 * Rapatrie les factures fournisseurs Pennylane dans charges_mensuelles,
 * ventilées par poste à partir des catégories analytiques réelles du
 * dossier (SARL SASHA / Bello Mio).
 *
 * Règles de rattachement à l'EBE :
 *  - dans l'EBE  : achats, charges externes (dont crédits-bails et
 *    locations, compte 612), impôts & taxes, charges de personnel
 *  - hors EBE    : intérêts d'emprunt et prêts (financier), pénalités
 *    (exceptionnel), TVA (non charge), mouvements de trésorerie
 *    (remises CB/chèques/espèces, virements internes, crédits reçus)
 */

/** Libellé exact de catégorie Pennylane → poste. null = hors EBE. */
const MAPPING: Record<string, string | null> = {
  // ── Achats matières ──
  "Achats cuisine (frais & sec)": "achats_matieres",
  "Achats appoint supermarché": "achats_matieres",
  "Boissons 20 %": "achats_matieres",
  "Boissons 5,5 %": "achats_matieres",
  "Cafétéria (café & thé)": "achats_matieres",
  "Packaging & consommables": "achats_matieres",
  "Consignes": "achats_matieres",

  // ── Achats matières — libellés du dossier SARL I FRATELLI (Piccola) ──
  "fournisseur cuisine": "achats_matieres",
  "Alimentaire": "achats_matieres",
  "Boissons": "achats_matieres",

  // ── Personnel ──
  "Masse salariale": "masse_salariale",
  "URSSAF & charges sociales": "masse_salariale",
  "Mutuelle salarié": "masse_salariale",
  "Avantages salariés": "masse_salariale",
  "Médecine du travail & santé": "masse_salariale",
  "Taxe apprentissage & formation": "masse_salariale",
  "Formation professionnelle": "masse_salariale",
  "Repas du personnel": "masse_salariale",
  "ticket restaurant swile": "masse_salariale",
  "Tenues de travail": "masse_salariale",
  "Rémunération des gérants": "remuneration_gerants",

  // ── Loyer ──
  "Loyers": "loyer",
  "Redevance terrasse": "loyer",

  // ── Énergie ──
  "Électricité": "energie",
  "Gaz": "energie",
  "Eau": "energie",

  // ── Encaissement / monétique ──
  "Commissions cartes bancaires": "commissions_cb",
  "Frais monétique": "commissions_cb",
  "Frais bancaires": "commissions_cb",

  // ── Entretien ──
  "Hygiène & entretien": "entretien",
  "Maintenance et réparations": "entretien",
  "Blanchisserie": "entretien",
  "Entretien véhicule": "entretien",

  // ── Assurances ──
  "Assurance": "assurances",

  // ── Honoraires ──
  "Compta & Juridique": "honoraires",

  // ── Locations & crédits-bails (charges externes, dans l'EBE) ──
  "Location TPE": "locations",
  "Location caisse Popina": "locations",
  "Location bouleuse": "locations",
  "Location fourgon Peugeot": "locations",
  "Location Gestion Plus (JDC)": "locations",
  "Location hygiène HACCP (JDC)": "locations",
  "Location planning digital (JDC)": "locations",
  "Location économiseur d'électricité": "locations",
  "Crédit bail machine à café": "locations",
  "Crédit bail équipement pizza": "locations",
  "Crédit-bail four mixte": "locations",
  "Crédit-bail lave-vaisselle": "locations",
  "Crédit-bail pétrin": "locations",
  "Crédits-bails Caisse d'Épargne": "locations",
  "Stockage & logistique": "locations",

  // ── Autres charges d'exploitation ──
  "Téléphone & Internet": "autres_charges",
  "Logiciels & Services Web": "autres_charges",
  "Publicité & com": "autres_charges",
  "SACEM & musique": "autres_charges",
  "Déplacements": "autres_charges",
  "Courrier & fournitures bureau": "autres_charges",
  "Achat Fourniture": "autres_charges",
  "Décoration & fleurs": "autres_charges",
  "Ustensiles de cuisine": "autres_charges",
  "Vaisselle & petit équipement": "autres_charges",
  "Réceptions": "autres_charges",
  "Cotisations professionnelles": "autres_charges",
  "Sécurité": "autres_charges",
  "CFE & taxes locales": "autres_charges",
  // Investissements (validé par Paul, 30/10/2026) : hors EBE, à immobiliser dans Pennylane
  "Gros équipements & travaux": null,
  // Piccola Mia : l'épicerie achetée pour la revente, c'est de la matière (30/10/2026)
  "Achat épicerie": "achats_matieres",
  "En attente de catégorisation": "autres_charges",

  // ── Hors EBE ──
  "Intérêts d'emprunt": null,
  "Prêt immobilier": null,
  "Prêt pergolas": null,
  "Prêt relai cuisine": null,
  "Impôts / TVA": null,
  "Pénalités & amendes": null,
  "Rachat parts SARL LUDO": null,
  "Crédits reçus": null,
  "Remboursement Fournisseur": null,
  "Remise American Express": null,
  "Remise Cartes Bleues": null,
  "Remise Chèques": null,
  "Remise Espèces": null,
  "Remise Titres Restaurant": null,
  "Virement Client": null,
  "Virements internes": null,
};

export const LIBELLES: Record<string, string> = {
  achats_matieres: "Achats matières",
  masse_salariale: "Masse salariale chargée",
  remuneration_gerants: "Direction (gérants, holding)",
  loyer: "Loyer & redevances",
  energie: "Énergie (électricité, gaz, eau)",
  commissions_cb: "Commissions & frais bancaires",
  entretien: "Hygiène, entretien & maintenance",
  assurances: "Assurances",
  honoraires: "Comptabilité & juridique",
  locations: "Locations & crédits-bails",
  autres_charges: "Autres charges d'exploitation",
  a_categoriser: "À catégoriser dans Pennylane",
};

const norm = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]/g, "");

// Les libellés Pennylane arrivent parfois avec un espace final ou une casse
// différente d'un dossier à l'autre : on compare en forme normalisée.
const MAPPING_NORM = new Map<string, string | null>(Object.entries(MAPPING).map(([k, v]) => [norm(k), v]));
/** Poste EBE d'un libellé de catégorie : par le compte en préfixe (plan du 29/10/2026), sinon par
 *  le nom historique ; `undefined` = libellé inconnu. */
/** Fournisseurs sans catégorie Pennylane, mais au poste connu : [nom normalisé, poste (null = hors EBE), libellé] */
const FOURNISSEURS_SANS_CATEGORIE: [string, string | null, string][] = [
  ["da carmela", "remuneration_gerants", "Holding Da Carmela (direction, sans catégorie)"],
  ["collaborative steel", null, "Travaux (investissement, sans catégorie)"],
];

function posteDe(label: string): string | null | undefined {
  const parCompte = posteParCompte(label);
  if (parCompte !== undefined) return parCompte;
  return MAPPING_NORM.has(norm(label)) ? MAPPING_NORM.get(norm(label)) : undefined;
}

export type SyncResult = {
  mois: string;
  factures: number;
  postes: Record<string, number>;
  parFournisseur: number;
  nonClassees: number;
  horsEbe: number;
  transactions: number;
  erreurTx?: string | null;
};

/** Synchronise un mois (YYYY-MM-01 → fin de mois). Idempotent. */
export async function syncPennylaneMois(etabId: string, moisDebut: string, dossier: PlDossier = "bello"): Promise<SyncResult> {
  const d = new Date(moisDebut + "T12:00:00Z");
  const fin = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0));
  const from = moisDebut;
  const to = fin.toISOString().slice(0, 10);

  const [invoices, plSuppliers, { data: appSuppliers }] = await Promise.all([
    getSupplierInvoices(from, to, dossier),
    getSuppliers(dossier),
    // Les fournisseurs de la mercuriale : s'ils facturent, c'est de la matière
    supabaseAdmin.from("suppliers").select("name").eq("is_active", true),
  ]);

  const plNameById = new Map(plSuppliers.map(s => [s.id, s.name]));
  const mercuriale = new Set((appSuppliers ?? []).map(s => norm(s.name as string)).filter(n => n.length > 3));

  // Catégories analytiques : un appel par facture, par vagues
  const cats = new Map<number, { label: string; weight?: number }[]>();
  // Rafales modérées : l'API Pennylane limite le débit
  const BATCH = 4;
  for (let i = 0; i < invoices.length; i += BATCH) {
    const lot = invoices.slice(i, i + BATCH);
    const res = await Promise.all(lot.map(inv => getInvoiceCategories(inv.id, dossier)));
    lot.forEach((inv, k) => cats.set(inv.id, res[k] as { label: string; weight?: number }[]));
    if (i + BATCH < invoices.length) await new Promise(r => setTimeout(r, 250));
  }

  const totaux = new Map<string, number>();
  let parFournisseur = 0, nonClassees = 0, horsEbe = 0;
  const add = (poste: string, montant: number) => totaux.set(poste, (totaux.get(poste) ?? 0) + montant);
  // Détail facture / transaction × catégorie Pennylane (affiché dans Rentabilité)
  type Detail = { date: string | null; poste: string; categorie: string; fournisseur: string | null; libelle: string | null; montant_ht: number; type: "facture" | "transaction"; ref_externe: string | null };
  const details: Detail[] = [];

  for (const inv of invoices) {
    const ht = Number(inv.currency_amount_before_tax ?? 0);
    if (!Number.isFinite(ht) || ht === 0) continue;
    const c = cats.get(inv.id) ?? [];

    if (c.length > 0) {
      // Ventilation par poids (Pennylane répartit avec `weight`)
      const totalPoids = c.reduce((s, x) => s + (Number(x.weight) || 1), 0);
      const fourn = inv.supplier?.id ? plNameById.get(inv.supplier.id) ?? null : null;
      for (const cat of c) {
        const part = ht * ((Number(cat.weight) || 1) / totalPoids);
        const p = posteDe(cat.label);
        const poste = p === undefined ? "autres_charges" : p;
        if (poste === null) { horsEbe += part; continue; }
        add(poste, part);
        details.push({ date: inv.date ?? null, poste, categorie: cat.label, fournisseur: fourn, libelle: inv.label ?? null, montant_ht: part, type: "facture", ref_externe: String(inv.id) });
      }
      continue;
    }

    // Sans catégorie : un fournisseur de la mercuriale = achats matières
    const nomFournisseur = inv.supplier?.id ? plNameById.get(inv.supplier.id) ?? "" : "";
    const n = norm(nomFournisseur);
    // Fournisseurs connus sans catégorie dans Pennylane (validé par Paul, 30/10/2026) : la holding Da Carmela facture
    // la direction des deux sociétés ; Collaborative Steel, ce sont des travaux, donc un investissement hors EBE
    const connu = FOURNISSEURS_SANS_CATEGORIE.find(([nom]) => n.includes(nom));
    if (connu) {
      const [, poste, libelle] = connu;
      if (poste === null) { horsEbe += ht; continue; }
      add(poste, ht);
      details.push({ date: inv.date ?? null, poste, categorie: libelle, fournisseur: nomFournisseur, libelle: inv.label ?? null, montant_ht: ht, type: "facture", ref_externe: String(inv.id) });
      continue;
    }
    const estMatiere = n.length > 3 && [...mercuriale].some(m => n.includes(m) || m.includes(n));
    if (estMatiere) { add("achats_matieres", ht); parFournisseur++; }
    else { add("a_categoriser", ht); nonClassees++; }
    details.push({ date: inv.date ?? null, poste: estMatiere ? "achats_matieres" : "a_categoriser", categorie: estMatiere ? "Fournisseur mercuriale (sans catégorie)" : "En attente de catégorisation", fournisseur: nomFournisseur || null, libelle: inv.label ?? null, montant_ht: ht, type: "facture", ref_externe: String(inv.id) });
  }

  // ── Charges sans facture (salaires, URSSAF, prélèvements) ──
  // Transactions catégorisées, en sortie, et NON rapprochées à une
  // facture — sinon la charge serait comptée deux fois.
  let transactionsPrises = 0;
  let erreurTx: string | null = null;
  // ATTENTION double comptage : les achats et charges avec facture sont
  // déjà comptés plus haut. On ne prend ici QUE les postes de personnel,
  // qui n'ont jamais de facture fournisseur (virements de paie, URSSAF).
  const ACCEPTES = ["masse_salariale", "remuneration_gerants"];
  try {
    const txs = await getTransactions(from, to, dossier);
    for (const t of txs) {
      const montant = Number(t.amount ?? 0);
      if (!(montant < 0)) continue;
      const cats = t.categories ?? [];
      if (cats.length === 0) continue;
      const ht = Math.abs(montant);
      const totalPoids = cats.reduce((s2, x) => s2 + (Number(x.weight) || 1), 0);
      for (const c of cats) {
        const label = c.label ?? "";
        const poste = posteDe(label) ?? null;
        if (poste === null || !ACCEPTES.includes(poste)) continue;
        const part = ht * ((Number(c.weight) || 1) / totalPoids);
        add(poste, part);
        details.push({ date: t.date ?? null, poste, categorie: label, fournisseur: null, libelle: t.label ?? null, montant_ht: part, type: "transaction", ref_externe: String(t.id) });
        transactionsPrises++;
      }
    }
  } catch (e) { erreurTx = e instanceof Error ? e.message : "erreur transactions"; }

  // TVA déductible du mois (05/12/2026) : TTC − HT de toutes les factures fournisseurs, y compris celles qui ne
  // sont pas des charges (investissements). Gardée à part de charges_mensuelles : ce n'est pas une charge.
  {
    let ht = 0, ttc = 0;
    for (const inv of invoices) {
      const h = Number(inv.currency_amount_before_tax ?? 0), t = Number(inv.currency_amount ?? 0);
      if (!Number.isFinite(h) || !Number.isFinite(t)) continue;
      ht += h; ttc += t;
    }
    const r = (n: number) => Math.round(n * 100) / 100;
    const { error: eTva } = await supabaseAdmin.from("tva_mensuelle").upsert({
      etablissement_id: etabId, mois: moisDebut, tva_deductible: r(ttc - ht), achats_ht: r(ht), achats_ttc: r(ttc), nb_factures: invoices.length, source: "pennylane", updated_at: new Date().toISOString(),
    }, { onConflict: "etablissement_id,mois" });
    if (eTva) console.error("[pennylane] TVA du mois", eTva.message);
  }

  // Remplacement des lignes Pennylane du mois
  await supabaseAdmin
    .from("charges_mensuelles").delete()
    .eq("etablissement_id", etabId).eq("mois", moisDebut).eq("source", "pennylane");

  const rows = [...totaux.entries()]
    .filter(([, m]) => Math.abs(m) > 0.5)
    .map(([poste, montant]) => ({
      etablissement_id: etabId,
      mois: moisDebut,
      poste,
      libelle: LIBELLES[poste] ?? poste,
      montant_ht: Math.round(montant * 100) / 100,
      source: "pennylane",
      note: `${invoices.length} factures`,
    }));

  if (rows.length > 0) {
    const { error } = await supabaseAdmin.from("charges_mensuelles").insert(rows);
    if (error) throw new Error(`Écriture charges : ${error.message}`);
  }

  // Détail (remplacement du mois)
  await supabaseAdmin.from("charges_detail").delete().eq("etablissement_id", etabId).eq("mois", moisDebut);
  const detailRows = details
    .filter(d => Math.abs(d.montant_ht) > 0.005)
    .map(d => ({ ...d, etablissement_id: etabId, mois: moisDebut, montant_ht: Math.round(d.montant_ht * 100) / 100 }));
  for (let i = 0; i < detailRows.length; i += 500) {
    const { error } = await supabaseAdmin.from("charges_detail").insert(detailRows.slice(i, i + 500));
    if (error) throw new Error(`Écriture détail : ${error.message}`);
  }

  return {
    mois: moisDebut,
    factures: invoices.length,
    postes: Object.fromEntries([...totaux.entries()].map(([k, v]) => [k, Math.round(v)])),
    parFournisseur,
    nonClassees,
    horsEbe: Math.round(horsEbe),
    transactions: transactionsPrises,
    erreurTx,
  };
}
