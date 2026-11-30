-- 30/11/2026 : filet de rattrapage du stock par les factures. Quand une commande n'a pas été réceptionnée dans
-- l'appli, la facture importée entre ses lignes en stock (mouvements « reception », reference_type « facture »)
-- et se rattache à la commande correspondante, avec le nombre d'écarts constatés.
ALTER TABLE public.supplier_invoices
  ADD COLUMN IF NOT EXISTS commande_session_id uuid REFERENCES public.commande_sessions(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS ecarts_commande integer,
  ADD COLUMN IF NOT EXISTS stock_rattrape_at timestamptz;
CREATE INDEX IF NOT EXISTS supplier_invoices_commande_session_idx ON public.supplier_invoices(commande_session_id) WHERE commande_session_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS stock_movements_reference_idx ON public.stock_movements(reference_type, reference_id) WHERE reference_id IS NOT NULL;
