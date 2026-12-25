-- Retour arrière de 20261229100000_devis_factures_clients_acces.sql
-- Remet les règles relevées en base le 25/12/2026 (ouvertes à tout compte connecté). Aucune donnée touchée.
begin;
drop policy if exists devis_direction on public.devis;
create policy auth_all_devis on public.devis for all using (auth.role() = 'authenticated');
drop policy if exists devis_lignes_direction on public.devis_lignes;
create policy auth_all_devis_lignes on public.devis_lignes for all using (auth.role() = 'authenticated');
drop policy if exists factures_direction on public.factures;
create policy auth_all_factures on public.factures for all using (auth.role() = 'authenticated');
drop policy if exists facture_lignes_direction on public.facture_lignes;
create policy auth_all_facture_lignes on public.facture_lignes for all using (auth.role() = 'authenticated');
drop policy if exists clients_read on public.clients;
create policy clients_read on public.clients for select to authenticated using (true);
commit;
