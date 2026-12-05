-- 05/12/2026 : TVA à l'achat sur les fiches produits. Remplie le jour même d'après la dernière facture de chaque
-- produit (codes Mael traduits : 2 = 5,5 %, 5 = 20 %), sinon d'après la catégorie ; tenue à jour par l'import des
-- factures. tva_achat_source : « facture », « categorie » ou « manuel » (saisie sur la fiche, jamais remplacée).
ALTER TABLE public.ingredients ADD COLUMN IF NOT EXISTS tva_achat numeric(4,2), ADD COLUMN IF NOT EXISTS tva_achat_source text;
