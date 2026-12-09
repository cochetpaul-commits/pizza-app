-- Familles de préparations (09/12/2026) : la barre Préparations de la Carte les range en sous-menu.
-- Premier rangement d'après le nom ; chaque fiche se corrige ensuite dans sa sous-catégorie.
update kitchen_recipes set sous_categorie = case
 when name ilike '%pizza%' then 'Pizza'
 when name ~* '(choux|craquelin|meringue|ganache|gla[cç]age|insert|pralin|croustillant|gianduja|baba|montee vanille|pistache dessert)' then 'Desserts'
 when name ~* '(arancini|poulpe|burrata|encornet|marinade tonno|tartare de thon|chapelure parm|panure)' then 'Entrées'
 when name ~* '(rago[uû]t|garniture|polenta|polopette|polpette|pasta fresca|cuisson p[aâ]tes|moules|risotto prep|blé et légumes|r[oô]tis|confites|caponata)' then 'Plats et garnitures'
 when name ~* '(pesto|salsa verde|gremolata|anchoiade|huile)' then 'Pestos et condiments'
 else 'Sauces et crèmes' end
where category in ('preparation','sauce') and sous_categorie is null;
update categories set sous_categories = array['Sauces et crèmes','Pestos et condiments','Entrées','Plats et garnitures','Desserts','Pizza'] where slug in ('preparation','sauce');
