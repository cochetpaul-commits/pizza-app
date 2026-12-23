-- Rangement des droits (23/12/2026), préparé et testé en local. À n'appliquer en production qu'avec l'accord de Paul.
--
-- 1. Deux tables de secours gardaient des droits accordés aux visiteurs et aux comptes connectés. Sans règle
--    d'accès ils ne donnaient rien à lire ; on les retire. Seul le serveur (service_role) les lit et les écrit.
--    La corbeille continue de se remplir : son déclencheur est « security definer ».
-- 2. 58 fonctions restaient appelables sans connexion. Aucune page sans connexion n'en appelle une
--    (/, /login, /auth, /installer : vérifié dans le code). On les ferme aux visiteurs, en redonnant
--    explicitement l'accès aux comptes connectés et au serveur, qui l'avaient déjà.
--    RESTENT OUVERTES, volontairement : les 8 fonctions utilisées dans les règles d'accès
--    (est_admin, etabs_manager, etabs_acces, mes_employes, employes_geres, user_has_etablissement_access,
--    user_role, cle_planning_admin). Plusieurs règles sont écrites « to public » (postes, etablissements,
--    shifts, notifications…) : un visiteur qui lit ces tables doit recevoir zéro ligne, pas une erreur.
--    Sans connexion, ces 8 fonctions ne renvoient rien d'utile (faux, vide ou nul).
-- Retour arrière : supabase/retour-arriere/20261223220000_rangement_droits_RETOUR.sql
begin;

revoke all on public.kitchen_recipes_corbeille from anon, authenticated;
revoke all on public.vins_accords_archives from anon, authenticated;
grant select, insert, update, delete on public.kitchen_recipes_corbeille, public.vins_accords_archives to service_role;

revoke execute on function public.accueil_compteurs(p_etab uuid, p_debut_mois date) from public, anon;
grant execute on function public.accueil_compteurs(p_etab uuid, p_debut_mois date) to authenticated, service_role;
revoke execute on function public.accueil_ventes_jour(p_etab uuid, p_from date, p_to date) from public, anon;
grant execute on function public.accueil_ventes_jour(p_etab uuid, p_from date, p_to date) to authenticated, service_role;
revoke execute on function public.cmd_conditionnement_fiche(i ingredients) from public, anon;
grant execute on function public.cmd_conditionnement_fiche(i ingredients) to authenticated, service_role;
revoke execute on function public.cmd_libelle_colisage(uc text, contenu numeric, element text, qte numeric, unite_t text) from public, anon;
grant execute on function public.cmd_libelle_colisage(uc text, contenu numeric, element text, qte numeric, unite_t text) to authenticated, service_role;
revoke execute on function public.cmd_libelle_element(permise boolean, element text, qte numeric, unite_t text) from public, anon;
grant execute on function public.cmd_libelle_element(permise boolean, element text, qte numeric, unite_t text) to authenticated, service_role;
revoke execute on function public.cmd_nom_unite(u text, n numeric) from public, anon;
grant execute on function public.cmd_nom_unite(u text, n numeric) to authenticated, service_role;
revoke execute on function public.cmd_nombre(n numeric) from public, anon;
grant execute on function public.cmd_nombre(n numeric) to authenticated, service_role;
revoke execute on function public.cmd_taille(q numeric, u text) from public, anon;
grant execute on function public.cmd_taille(q numeric, u text) to authenticated, service_role;
revoke execute on function public.cmd_unite_code(p text) from public, anon;
grant execute on function public.cmd_unite_code(p text) to authenticated, service_role;
revoke execute on function public.commande_ligne_apports_total() from public, anon;
grant execute on function public.commande_ligne_apports_total() to authenticated, service_role;
revoke execute on function public.commande_ligne_interdire_suppression() from public, anon;
grant execute on function public.commande_ligne_interdire_suppression() to authenticated, service_role;
revoke execute on function public.commande_session_interdire_suppression() from public, anon;
grant execute on function public.commande_session_interdire_suppression() to authenticated, service_role;
revoke execute on function public.contrats_admin(p_employe_ids uuid[], p_etab uuid) from public, anon;
grant execute on function public.contrats_admin(p_employe_ids uuid[], p_etab uuid) to authenticated, service_role;
revoke execute on function public.daily_sales_normaliser() from public, anon;
grant execute on function public.daily_sales_normaliser() to authenticated, service_role;
revoke execute on function public.devis_replace_lignes(p_devis_id uuid, p_lignes jsonb) from public, anon;
grant execute on function public.devis_replace_lignes(p_devis_id uuid, p_lignes jsonb) to authenticated, service_role;
revoke execute on function public.employe_confidentiel(p_id uuid) from public, anon;
grant execute on function public.employe_confidentiel(p_id uuid) to authenticated, service_role;
revoke execute on function public.employes_garde_modification() from public, anon;
grant execute on function public.employes_garde_modification() to authenticated, service_role;
revoke execute on function public.est_manager_etab(etab uuid) from public, anon;
grant execute on function public.est_manager_etab(etab uuid) to authenticated, service_role;
revoke execute on function public.est_mon_employe(emp uuid) from public, anon;
grant execute on function public.est_mon_employe(emp uuid) to authenticated, service_role;
revoke execute on function public.etab_id_de_cle(p_cle text) from public, anon;
grant execute on function public.etab_id_de_cle(p_cle text) to authenticated, service_role;
revoke execute on function public.facture_replace_lignes(p_facture_id uuid, p_lignes jsonb) from public, anon;
grant execute on function public.facture_replace_lignes(p_facture_id uuid, p_lignes jsonb) to authenticated, service_role;
revoke execute on function public.generate_initiales() from public, anon;
grant execute on function public.generate_initiales() to authenticated, service_role;
revoke execute on function public.haccp_set_updated_at() from public, anon;
grant execute on function public.haccp_set_updated_at() to authenticated, service_role;
revoke execute on function public.handle_new_user() from public, anon;
grant execute on function public.handle_new_user() to authenticated, service_role;
revoke execute on function public.ingredient_zones_miroir() from public, anon;
grant execute on function public.ingredient_zones_miroir() to authenticated, service_role;
revoke execute on function public.ingredients_cmd_sync_trigger() from public, anon;
grant execute on function public.ingredients_cmd_sync_trigger() to authenticated, service_role;
revoke execute on function public.ingredients_doublons() from public, anon;
grant execute on function public.ingredients_doublons() to authenticated, service_role;
revoke execute on function public.ingredients_un_seul_cote() from public, anon;
grant execute on function public.ingredients_un_seul_cote() to authenticated, service_role;
revoke execute on function public.ingredients_zones_sync() from public, anon;
grant execute on function public.ingredients_zones_sync() to authenticated, service_role;
revoke execute on function public.inventaire_replace_movements(p_reference text, p_movements jsonb) from public, anon;
grant execute on function public.inventaire_replace_movements(p_reference text, p_movements jsonb) to authenticated, service_role;
revoke execute on function public.inventaire_verrou() from public, anon;
grant execute on function public.inventaire_verrou() to authenticated, service_role;
revoke execute on function public.journal_absences() from public, anon;
grant execute on function public.journal_absences() to authenticated, service_role;
revoke execute on function public.journal_contrats() from public, anon;
grant execute on function public.journal_contrats() to authenticated, service_role;
revoke execute on function public.journal_shifts() from public, anon;
grant execute on function public.journal_shifts() to authenticated, service_role;
revoke execute on function public.kitchen_recipes_vers_corbeille() from public, anon;
grant execute on function public.kitchen_recipes_vers_corbeille() to authenticated, service_role;
revoke execute on function public.next_devis_numero(etab_id uuid) from public, anon;
grant execute on function public.next_devis_numero(etab_id uuid) to authenticated, service_role;
revoke execute on function public.next_facture_numero(etab_id uuid) from public, anon;
grant execute on function public.next_facture_numero(etab_id uuid) to authenticated, service_role;
revoke execute on function public.purge_pizza_drafts(p_days integer) from public, anon;
grant execute on function public.purge_pizza_drafts(p_days integer) to authenticated, service_role;
revoke execute on function public.recherche_globale(q text, etab uuid, avec_employes boolean) from public, anon;
grant execute on function public.recherche_globale(q text, etab uuid, avec_employes boolean) to authenticated, service_role;
revoke execute on function public.recherche_ingredients(q text) from public, anon;
grant execute on function public.recherche_ingredients(q text) to authenticated, service_role;
revoke execute on function public.set_ingredient_name_key() from public, anon;
grant execute on function public.set_ingredient_name_key() to authenticated, service_role;
revoke execute on function public.set_updated_at() from public, anon;
grant execute on function public.set_updated_at() to authenticated, service_role;
revoke execute on function public.set_user_id_if_null() from public, anon;
grant execute on function public.set_user_id_if_null() to authenticated, service_role;
revoke execute on function public.set_zone_stockage(p_ingredient uuid, p_etab uuid, p_rang smallint, p_zone text) from public, anon;
grant execute on function public.set_zone_stockage(p_ingredient uuid, p_etab uuid, p_rang smallint, p_zone text) to authenticated, service_role;
revoke execute on function public.signer_modification() from public, anon;
grant execute on function public.signer_modification() to authenticated, service_role;
revoke execute on function public.sous_categories_produits(p_etab text) from public, anon;
grant execute on function public.sous_categories_produits(p_etab text) to authenticated, service_role;
revoke execute on function public.supplier_offers_cmd_article_trigger() from public, anon;
grant execute on function public.supplier_offers_cmd_article_trigger() to authenticated, service_role;
revoke execute on function public.sync_employes_primary_etab() from public, anon;
grant execute on function public.sync_employes_primary_etab() to authenticated, service_role;
revoke execute on function public.sync_ingredient_source_recipe_name() from public, anon;
grant execute on function public.sync_ingredient_source_recipe_name() to authenticated, service_role;
revoke execute on function public.top_produit_jour(p_etab uuid, p_date date) from public, anon;
grant execute on function public.top_produit_jour(p_etab uuid, p_date date) to authenticated, service_role;
revoke execute on function public.ventes_articles_distincts(p_etab uuid, p_from date) from public, anon;
grant execute on function public.ventes_articles_distincts(p_etab uuid, p_from date) to authenticated, service_role;
revoke execute on function public.ventes_ca_tickets(p_etab uuid, p_from date, p_to date) from public, anon;
grant execute on function public.ventes_ca_tickets(p_etab uuid, p_from date, p_to date) to authenticated, service_role;
revoke execute on function public.ventes_par_jour_categorie(p_etab uuid, p_from date, p_to date) from public, anon;
grant execute on function public.ventes_par_jour_categorie(p_etab uuid, p_from date, p_to date) to authenticated, service_role;
revoke execute on function public.ventes_tendance_jour(p_etab uuid, p_from date, p_to date, p_product text, p_category text, p_service text, p_par_categorie boolean) from public, anon;
grant execute on function public.ventes_tendance_jour(p_etab uuid, p_from date, p_to date, p_product text, p_category text, p_service text, p_par_categorie boolean) to authenticated, service_role;
revoke execute on function public.ventes_tendance_produits(p_etab uuid, p_from date, p_to date, p_product text, p_category text, p_service text) from public, anon;
grant execute on function public.ventes_tendance_produits(p_etab uuid, p_from date, p_to date, p_product text, p_category text, p_service text) to authenticated, service_role;
revoke execute on function public.ventes_version(p_etab uuid, p_from date, p_to date) from public, anon;
grant execute on function public.ventes_version(p_etab uuid, p_from date, p_to date) to authenticated, service_role;
revoke execute on function public.widget_categories(p_etab uuid, p_debut date, p_fin date) from public, anon;
grant execute on function public.widget_categories(p_etab uuid, p_debut date, p_fin date) to authenticated, service_role;
revoke execute on function public.widget_top_produits(p_etab uuid, p_debut date, p_fin date, p_limit integer) from public, anon;
grant execute on function public.widget_top_produits(p_etab uuid, p_debut date, p_fin date, p_limit integer) to authenticated, service_role;

commit;
