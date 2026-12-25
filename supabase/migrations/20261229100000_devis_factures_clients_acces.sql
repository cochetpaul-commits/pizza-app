-- Événementiel (25/12/2026) : les anciens devis et factures clients, et le carnet clients, ne sont plus lisibles
-- ni modifiables par tout compte connecté. PRÉPARÉE, NON APPLIQUÉE : à relire par la discussion Sécurité,
-- puis sauvegarde et accord de Paul.
-- Avant : devis, devis_lignes, factures, facture_lignes ouverts en lecture et écriture à tout compte connecté ;
--         clients lisible par tout compte connecté (écriture déjà réservée à la direction).
-- Après : devis et factures réservés à la direction (comme leurs écrans) ; carnet clients lu par la direction
--         et par le responsable de l'établissement du client. Aucune donnée n'est modifiée.
begin;
drop policy if exists auth_all_devis on public.devis;
create policy devis_direction on public.devis for all to authenticated using (public.est_admin()) with check (public.est_admin());
drop policy if exists auth_all_devis_lignes on public.devis_lignes;
create policy devis_lignes_direction on public.devis_lignes for all to authenticated using (public.est_admin()) with check (public.est_admin());
drop policy if exists auth_all_factures on public.factures;
create policy factures_direction on public.factures for all to authenticated using (public.est_admin()) with check (public.est_admin());
drop policy if exists auth_all_facture_lignes on public.facture_lignes;
create policy facture_lignes_direction on public.facture_lignes for all to authenticated using (public.est_admin()) with check (public.est_admin());
drop policy if exists clients_read on public.clients;
create policy clients_read on public.clients for select to authenticated
  using (public.est_admin() or public.est_manager_etab(etablissement_id));
commit;
