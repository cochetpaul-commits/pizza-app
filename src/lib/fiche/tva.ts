import { coutLigne, type LigneIngredient } from "@/components/fiche/ficheTypes";

/**
 * TVA d'une fiche technique (05/12/2026, demande de Paul) : on achète les ingrédients à 5,5 % (20 % pour l'alcool),
 * on transforme, et l'on revend à 5,5, 10 ou 20 % selon le mode de vente. Par portion : la TVA payée sur les
 * ingrédients, la TVA collectée à la vente, et la différence, qui est ce que la portion fait reverser à l'État.
 * Les coûts des lignes sont hors taxes. Un ingrédient sans taux connu (préparation maison surtout) est compté à
 * 5,5 % et signalé.
 */
export const TVA_ACHAT_PAR_DEFAUT = 5.5;

export type TvaFiche = {
  /** TVA payée sur les ingrédients, par portion (€) */
  achat: number;
  /** Taux moyen à l'achat, pondéré par le coût (%) ; null sans coût */
  tauxMoyenAchat: number | null;
  /** TVA collectée sur une portion vendue (€) */
  vente: number;
  /** Ce que la portion fait reverser : collectée − payée (€) */
  aReverser: number;
  /** Lignes chiffrées dont le taux d'achat n'est pas connu (comptées au taux par défaut) */
  lignesSansTaux: number;
};

const r2 = (n: number) => Math.round(n * 100) / 100;

export function tvaFiche(lignes: LigneIngredient[], portions: number, prixVenteHt: number, tauxVente: number): TvaFiche {
  let cout = 0, tva = 0, sansTaux = 0;
  for (const l of lignes) {
    const c = coutLigne(l);
    if (!(c > 0)) continue;
    const taux = l.ingredient?.tva_achat;
    if (taux == null) sansTaux++;
    cout += c;
    tva += c * ((taux ?? TVA_ACHAT_PAR_DEFAUT) / 100);
  }
  const n = Math.max(1, portions || 1);
  const achat = tva / n;
  const vente = Math.max(0, prixVenteHt) * (tauxVente / 100);
  return { achat: r2(achat), tauxMoyenAchat: cout > 0 ? Math.round((tva / cout) * 1000) / 10 : null, vente: r2(vente), aReverser: r2(vente - achat), lignesSansTaux: sansTaux };
}
