-- Sécurité (22/12/2026) : les fiches PDF du catalogue (coût de revient, food cost, marge, fournisseur)
-- ne sont plus lisibles sans connexion. L'appli ne lit pas ces PDF par leur lien : aucun écran ne change.
-- Retour arrière : supabase/retour-arriere/20261222150000_catalogue_fiches_prive_RETOUR.sql
begin;
update storage.buckets set public = false where id = 'catalogue-fiches';
drop policy "catalogue_fiches_public_read" on storage.objects;
create policy "catalogue_fiches_public_read" on storage.objects for select to authenticated using (bucket_id = 'catalogue-fiches');
commit;
