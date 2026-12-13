-- Couleurs des catégories de fiches (13/12/2026) : trois verts et trois bruns se confondaient dans la liste.
-- Reprise de la palette de la caisse quand elle existe (Cuisine bleu, Boissons turquoise, Alcool mauve, Boissons chaudes moka).
-- Anciennes valeurs : plat_cuisine #4a6741, preparation #5e7a5e, mocktail #6B8E6B, cocktail #D4775A, dessert #A0522D, boissons_chaudes #999999
update categories c set couleur = v.couleur
from (values ('plat_cuisine','#0F4C81'),('preparation','#3F4A5A'),('mocktail','#7BC4C4'),('cocktail','#B163A3'),('dessert','#C9952C'),('boissons_chaudes','#A47864')) v(slug, couleur)
where c.slug = v.slug;
