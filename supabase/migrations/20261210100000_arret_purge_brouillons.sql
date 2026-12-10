-- Arrêt de la purge nocturne des brouillons (10/12/2026).
-- kitchen_recipes.is_draft valait true par défaut : toute fiche créée sans le préciser était supprimée
-- au bout de 7 jours (19 fiches « BM Hiver » perdues dans la nuit du 10/12, restaurées depuis la corbeille).
-- Le statut de la fiche (brouillon, validée, publiée) fait foi ; plus rien n'est supprimé automatiquement.
select cron.alter_job(jobid, active := false) from cron.job where jobname in ('purge_pizza_drafts_daily', 'purge_kitchen_drafts_daily');
alter table public.kitchen_recipes alter column is_draft set default false;
update public.kitchen_recipes set is_draft = false where is_draft;
