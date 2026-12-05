-- 05/12/2026 : TVA des factures fournisseurs Pennylane, par mois (TTC − HT), pour le tableau de rentabilité.
-- À part de charges_mensuelles : la TVA n'est pas une charge. Écrite par la synchronisation Pennylane (clé service).
CREATE TABLE IF NOT EXISTS public.tva_mensuelle (
  etablissement_id uuid NOT NULL REFERENCES public.etablissements(id) ON DELETE CASCADE,
  mois date NOT NULL,
  tva_deductible numeric NOT NULL DEFAULT 0,
  achats_ht numeric NOT NULL DEFAULT 0,
  achats_ttc numeric NOT NULL DEFAULT 0,
  nb_factures integer NOT NULL DEFAULT 0,
  source text NOT NULL DEFAULT 'pennylane',
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (etablissement_id, mois)
);
ALTER TABLE public.tva_mensuelle ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.tva_mensuelle FROM anon, authenticated;
