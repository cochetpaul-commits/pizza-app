-- Sécurité (22/12/2026) : plus aucun accès sans connexion aux vues, tables, fonctions et documents
-- relevés par le contrôle du 21/12. Rien ne change pour un compte connecté ni pour le serveur.
-- Retour arrière : supabase/retour-arriere/20261222000000_securite_acces_anonymes_RETOUR.sql

begin;

-- 1. Vues : fermées aux non-connectés, et soumises aux règles d'accès de la personne qui lit.
revoke all on public.v_ca_journalier from anon;
alter view public.v_ca_journalier set (security_invoker = true);
revoke all on public.v_ca_par_rayon from anon;
alter view public.v_ca_par_rayon set (security_invoker = true);
revoke all on public.v_controle_journaux from anon;
alter view public.v_controle_journaux set (security_invoker = true);
revoke all on public.v_latest_offers from anon;
alter view public.v_latest_offers set (security_invoker = true);
revoke all on public.v_latest_offers_named from anon;
alter view public.v_latest_offers_named set (security_invoker = true);
revoke all on public.v_latest_supplier_offers from anon;
alter view public.v_latest_supplier_offers set (security_invoker = true);
revoke all on public.v_recipe_cost_by_ingredient from anon;
alter view public.v_recipe_cost_by_ingredient set (security_invoker = true);
revoke all on public.v_recipe_cost_coverage_v31 from anon;
alter view public.v_recipe_cost_coverage_v31 set (security_invoker = true);
revoke all on public.v_recipe_cost_expanded from anon;
alter view public.v_recipe_cost_expanded set (security_invoker = true);
revoke all on public.v_recipe_cost_per_kg from anon;
alter view public.v_recipe_cost_per_kg set (security_invoker = true);
revoke all on public.v_recipe_cost_per_kg_v2 from anon;
alter view public.v_recipe_cost_per_kg_v2 set (security_invoker = true);
revoke all on public.v_recipe_cost_summary from anon;
alter view public.v_recipe_cost_summary set (security_invoker = true);
revoke all on public.v_recipe_cost_tree from anon;
alter view public.v_recipe_cost_tree set (security_invoker = true);
revoke all on public.v_recipe_cost_tree_unresolved_units from anon;
alter view public.v_recipe_cost_tree_unresolved_units set (security_invoker = true);
revoke all on public.v_recipe_cost_v3 from anon;
alter view public.v_recipe_cost_v3 set (security_invoker = true);
revoke all on public.v_recipe_line_cost_calc from anon;
alter view public.v_recipe_line_cost_calc set (security_invoker = true);
revoke all on public.v_recipe_line_cost_expanded from anon;
alter view public.v_recipe_line_cost_expanded set (security_invoker = true);
revoke all on public.v_recipe_line_cost_ingredients from anon;
alter view public.v_recipe_line_cost_ingredients set (security_invoker = true);
revoke all on public.v_recipe_lines_expanded from anon;
alter view public.v_recipe_lines_expanded set (security_invoker = true);
revoke all on public.v_recipe_lines_ui_tree from anon;
alter view public.v_recipe_lines_ui_tree set (security_invoker = true);
revoke all on public.v_recipe_total_weight_g from anon;
alter view public.v_recipe_total_weight_g set (security_invoker = true);
revoke all on public.v_recipe_total_weight_g_v2 from anon;
alter view public.v_recipe_total_weight_g_v2 set (security_invoker = true);
revoke all on public.v_recipe_totals_v3 from anon;
alter view public.v_recipe_totals_v3 set (security_invoker = true);
revoke all on public.v_recipe_units_diagnostic_v3 from anon;
alter view public.v_recipe_units_diagnostic_v3 set (security_invoker = true);
revoke all on public.v_reglements_journaliers from anon;
alter view public.v_reglements_journaliers set (security_invoker = true);

-- 2. Tables : mêmes règles qu'avant, mais pour les comptes connectés seulement.
revoke all on public.articles_vente from anon;
revoke all on public.catalogue_fiches from anon;
revoke all on public.daily_weather from anon;
revoke all on public.equipes from anon;
revoke all on public.ingredient_usage from anon;
revoke all on public.meteo_daily from anon;
revoke all on public.periodes_modulation from anon;
revoke all on public.popina_dose_map from anon;
revoke all on public.popina_products from anon;
revoke all on public.storage_zones from anon;
revoke all on public.wines from anon;
alter policy "articles_vente_all" on public.articles_vente to authenticated;
alter policy "catalogue_delete" on public.catalogue_fiches to authenticated;
alter policy "catalogue_read" on public.catalogue_fiches to authenticated;
alter policy "catalogue_update" on public.catalogue_fiches to authenticated;
alter policy "catalogue_write" on public.catalogue_fiches to authenticated;
alter policy "Service role full access" on public.daily_weather to authenticated;
alter policy "equipes_delete" on public.equipes to authenticated;
alter policy "equipes_insert" on public.equipes to authenticated;
alter policy "equipes_select" on public.equipes to authenticated;
alter policy "equipes_update" on public.equipes to authenticated;
alter policy "delete ingredient_usage" on public.ingredient_usage to authenticated;
alter policy "insert ingredient_usage" on public.ingredient_usage to authenticated;
alter policy "select ingredient_usage" on public.ingredient_usage to authenticated;
alter policy "meteo_all" on public.meteo_daily to authenticated;
alter policy "periodes_mod_delete" on public.periodes_modulation to authenticated;
alter policy "periodes_mod_insert" on public.periodes_modulation to authenticated;
alter policy "periodes_mod_select" on public.periodes_modulation to authenticated;
alter policy "periodes_mod_update" on public.periodes_modulation to authenticated;
alter policy "dose_map_read" on public.popina_dose_map to authenticated;
alter policy "dose_map_write" on public.popina_dose_map to authenticated;
alter policy "popina_products_read" on public.popina_products to authenticated;
alter policy "popina_products_write" on public.popina_products to authenticated;
alter policy "storage_zones_all" on public.storage_zones to authenticated;
alter policy "wines_delete" on public.wines to authenticated;
alter policy "wines_insert" on public.wines to authenticated;
alter policy "wines_select" on public.wines to authenticated;
alter policy "wines_update" on public.wines to authenticated;

-- 3. Fonctions : plus appelables sans connexion (comptes connectés et serveur inchangés).
revoke execute on function public.apply_costs_from_offers_v3() from public, anon;
grant execute on function public.apply_costs_from_offers_v3() to authenticated, service_role;
revoke execute on function public.cmd_synchroniser_articles(uuid) from public, anon;
grant execute on function public.cmd_synchroniser_articles(uuid) to authenticated, service_role;
revoke execute on function public.etab_de_employe(uuid) from public, anon;
grant execute on function public.etab_de_employe(uuid) to authenticated, service_role;
revoke execute on function public.produits_disparus(uuid) from public, anon;
grant execute on function public.produits_disparus(uuid) to authenticated, service_role;
revoke execute on function public.ventes_ca_periode(uuid, date, date) from public, anon;
grant execute on function public.ventes_ca_periode(uuid, date, date) to authenticated, service_role;
revoke execute on function public.ventes_operateurs_recents(uuid, date) from public, anon;
grant execute on function public.ventes_operateurs_recents(uuid, date) to authenticated, service_role;
revoke execute on function public.ventes_par_produit(uuid, date, date) from public, anon;
grant execute on function public.ventes_par_produit(uuid, date, date) to authenticated, service_role;
revoke execute on function public.ventes_par_produit_sc(uuid, date, date) from public, anon;
grant execute on function public.ventes_par_produit_sc(uuid, date, date) to authenticated, service_role;
revoke execute on function public.ventes_services_periode(uuid, date, date) from public, anon;
grant execute on function public.ventes_services_periode(uuid, date, date) to authenticated, service_role;

commit;

-- 4. Fichiers (transaction à part) : documents d'événements privés, lisibles par les comptes
--    connectés ; plus aucune écriture anonyme dans le dossier « pizzas » (vide).
begin;
update storage.buckets set public = false where id = 'event-documents';
drop policy "event_docs_read" on storage.objects;
create policy "event_docs_read" on storage.objects for select to authenticated using (bucket_id = 'event-documents');
drop policy "Give anon users access to JPG images in folder 1ip0jqj_0" on storage.objects;
drop policy "Give anon users access to JPG images in folder 1ip0jqj_1" on storage.objects;
drop policy "Give anon users access to JPG images in folder 1ip0jqj_2" on storage.objects;
drop policy "Give anon users access to JPG images in folder 1ip0jqj_3" on storage.objects;
commit;
