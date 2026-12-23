-- Date de prise des prévisions (23/12/2026).
-- Le cahier de réservations peut fermer le jardin quand la pluie est annoncée. Il ne doit pas le faire sur une
-- prévision restée en base depuis des jours parce que la tâche du matin s'est arrêtée : chaque ligne porte
-- désormais la date à laquelle elle a été prise (écrite par /api/meteo), et une ligne trop vieille est écartée.
-- Sans valeur par défaut, exprès : l'âge des lignes déjà en base n'est pas connu, elles ne décident de rien
-- jusqu'à la prochaine prise.
alter table public.meteo_daily add column if not exists maj timestamptz;
