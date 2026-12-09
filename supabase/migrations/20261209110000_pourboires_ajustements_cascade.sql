-- Supprimer un employé supprime aussi ses corrections de pourboires (comme ses contrats, absences et shifts) :
-- sans cela la suppression du compte échouait sur la clé étrangère.
alter table public.pourboires_ajustements
  drop constraint pourboires_ajustements_employe_id_fkey,
  add constraint pourboires_ajustements_employe_id_fkey foreign key (employe_id) references public.employes(id) on delete cascade;
