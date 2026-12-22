-- RETOUR ARRIÈRE de 20261222150000_catalogue_fiches_prive.sql : rouvre les fiches du catalogue au public.
begin;
update storage.buckets set public = true where id = 'catalogue-fiches';
drop policy "catalogue_fiches_public_read" on storage.objects;
create policy "catalogue_fiches_public_read" on storage.objects for select to public using (bucket_id = 'catalogue-fiches');
commit;
