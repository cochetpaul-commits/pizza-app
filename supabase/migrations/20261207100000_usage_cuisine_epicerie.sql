-- 07/12/2026 : la base produits de Piccola Mia se scinde entre ce qu'on travaille en cuisine et ce qu'on vend à
-- l'épicerie. ingredients.usage : « cuisine » (défaut), « epicerie » (vendu tel quel, hors recherche d'ingrédients
-- des fiches techniques) ou « les_deux ». suppliers.usage_defaut : l'usage des fiches créées par les factures de ce
-- fournisseur (Sum à Piccola Mia : épicerie). Le même jour, les 241 fiches Sum de Piccola Mia passent en épicerie.
ALTER TABLE public.ingredients ADD COLUMN IF NOT EXISTS usage text NOT NULL DEFAULT 'cuisine';
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'ingredients_usage_check') THEN
    ALTER TABLE public.ingredients ADD CONSTRAINT ingredients_usage_check CHECK (usage IN ('cuisine','epicerie','les_deux'));
  END IF;
END $$;
ALTER TABLE public.suppliers ADD COLUMN IF NOT EXISTS usage_defaut text;
UPDATE suppliers SET usage_defaut = 'epicerie' WHERE name ILIKE 'sum' AND etablissement_id = 'a1259b66-86b2-439d-b9fa-f38404fcdb83';
UPDATE ingredients i SET usage = 'epicerie' FROM suppliers s WHERE s.id = i.supplier_id AND s.name ILIKE 'sum' AND 'piccola' = ANY(i.establishments)
  AND NOT EXISTS (SELECT 1 FROM kitchen_recipe_lines l JOIN kitchen_recipes r ON r.id = l.recipe_id AND r.is_active WHERE l.ingredient_id = i.id);
