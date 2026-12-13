-- Catégories de fiches entièrement en couleurs Pantone de l'année (13/12/2026, validé par Paul).
-- Anciennes valeurs : accompagnement #117A65, antipasti #ffa57d, dessert #C9952C, preparation #3F4A5A
update categories c set couleur = v.couleur
from (values ('accompagnement','#009473'),('antipasti','#FF6F61'),('dessert','#F0C05A'),('preparation','#6667AB')) v(slug, couleur)
where c.slug = v.slug;
