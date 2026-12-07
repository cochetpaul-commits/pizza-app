-- 07/12/2026 : rayons de l'épicerie et de la cave de Piccola Mia (liste arrêtée avec Paul et Pierre, à reprendre
-- dans Kezia). ingredients.rayon_epicerie : code du rayon (src/lib/rayonsEpicerie.ts). Le même jour : M&C, Flamigni,
-- Lucia di Olio, La Via del Tè, LMDW, Cozigou et Carniato de Piccola Mia deviennent des fournisseurs d'épicerie
-- (usage_defaut), leurs fiches hors recette passent en épicerie, et les 315 fiches d'épicerie reçoivent un rayon
-- d'après leur catégorie, leur sous-catégorie et leur nom.
ALTER TABLE public.ingredients ADD COLUMN IF NOT EXISTS rayon_epicerie text;
