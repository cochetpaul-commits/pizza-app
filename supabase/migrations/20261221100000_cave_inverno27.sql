-- Cave et accords mets et vins, carte Inverno 27 (21/12/2026).
-- Schéma : rupture et remplaçant sur un vin, type de conseil (verre ou bouteille) sur un accord.
-- Données : fiches alignées sur la carte des vins finale « Menu Vin Inverno 26-2 » (prix, millésimes listés par Paul,
-- phrase de la carte quand la fiche n'en avait pas), entrées et sorties, accords plat par plat.
-- Sauvegardes : vins_sauvegarde_20261221 et vins_accords_archives. Aucun produit ni prix d'achat n'est touché.
alter table public.vins add column if not exists en_rupture boolean not null default false;
alter table public.vins add column if not exists remplacant_id uuid references public.vins(id) on delete set null;
alter table public.vins_accords add column if not exists type text check (type in ('verre','bouteille'));

create table if not exists public.vins_sauvegarde_20261221 as select * from public.vins;
alter table public.vins_sauvegarde_20261221 enable row level security;
revoke all on public.vins_sauvegarde_20261221 from anon, authenticated;

-- Prix de la carte, millésime (seulement s'il est vide ou listé par Paul), phrase de la carte si la fiche n'en a pas
with carte(cle_ou_nom, prix, mil, forcer_mil, phrase) as (values
  ('Lambrusco Grasparossa Tre Medaglie amabile Cavicchioli', '{"b":30,"v":7}'::jsonb, null, false, null),
  ('Lugana Olivini', '{"b":36}', null, false, null),
  ('Langhe Arneis Barivel Galarin', '{"b":37,"v":8,"d":26}', null, false, null),
  ('Langhe Chardonnay Valentine Ca'' del Baio', '{"b":56}', null, false, 'Chardonnay élevé en grand fût, citron, miel et noisette, finale saline et savoureuse'),
  ('Vernaccia di San Gimignano Tre Sorelle e un Cane San Donato', '{"b":33,"v":7,"d":23}', null, false, null),
  ('Procanico Antonio Camillo', '{"b":41}', null, false, null),
  ('Pecorino Fonte di Vita Murola', '{"b":32,"v":7,"d":22}', null, false, null),
  ('Pecorino Incastro Bianco Torre Zambra', '{"b":31}', null, false, 'Bio, ananas, fruit de la passion et fleurs blanches, solaire, gourmand et frais'),
  ('Greco di Tufo Cantina di Marzo', '{"b":37,"v":8,"d":26}', '2022', false, null),
  ('Su''Aro Marmilla Su''Entu', '{"b":41}', null, false, null),
  ('Gamma Etna Bianco Federico Curtaz', '{"b":55}', null, false, null),
  ('Grillo Timpa Feudo Montoni', '{"b":34,"v":8,"d":24}', null, false, null),
  ('Rosé Trevenezie Terrazza d''Italia', '{"b":30,"v":7,"d":21}', '2024', true, null),
  ('Rose di Adele Feudo Montoni', '{"b":34,"v":8,"d":24}', null, false, 'Nerello d''altitude, pétales de roses et grenade, élégant avec une finale sapide et poivrée'),
  ('Allegretto Valpolicella Ca'' della Scala', '{"b":35}', '2020', false, 'Cerise fraîche et épices douces, léger et croquant, le rouge de tous les jours'),
  ('Barbera d''Asti Le Querce Galarin', '{"b":37,"v":8,"d":26}', null, false, 'Le cépage du Piémont, bel équilibre, tanin fondu'),
  ('Barbera d''Alba Superiore Mugiot Piazzo', '{"b":40}', null, false, null),
  ('Dolcetto d''Alba Lodoli Ca'' del Baio', '{"b":34,"v":8,"d":24}', null, false, 'Cerise, fraise des bois et mûre, sec et harmonieux, finale amandée'),
  ('Langhe Nebbiolo BricdelBaio Ca'' del Baio', '{"b":41}', null, false, 'Nebbiolo fin et parfumé, prune, framboise et thym citronné, tanins en dentelle'),
  ('Barbaresco Vallegrande Ca'' del Baio', '{"b":61}', null, false, 'Fleurs fanées, sous-bois et fruits confits, velouté, finale tannique chaleureuse'),
  ('Villamagna Torre Zambra', '{"b":54}', null, false, 'Bio, fruits noirs mûrs, épices et cacao, puissant et soyeux, grande longueur'),
  ('Solaia Antinori', '{"b":298}', null, false, null),
  ('Chianti Classico Le Tre Vigne Terreno', '{"b":40,"v":9,"d":28}', null, false, null),
  ('Chianti Classico Riserva Terreno', '{"b":50}', '2021', true, null),
  ('Ornellaia Bolgheri Superiore', '{"b":236}', null, false, null),
  ('Sassicaia Tenuta San Guido', '{"b":475}', null, false, null),
  ('Vino Nobile di Montepulciano Calimaia', '{"b":50}', '2021', true, null),
  ('Lucente Tenuta Luce', '{"b":49}', '2022', true, null),
  ('Rosso di Montalcino Cinelli Colombini', '{"b":45}', null, false, null),
  ('Soldera Case Basse', '{"b":497}', null, false, null),
  ('Primitivo Solu Pajaru', '{"b":33,"v":7,"d":23}', null, false, null),
  ('Cannonau Su''Anima Su''Entu', '{"b":38}', '2022', false, null),
  ('Etna Rosso Murgo', '{"b":39}', '2023', true, null),
  ('Terre di Elio Feudo Montoni', '{"b":40}', null, false, null),
  ('Lagnusa Nero d''Avola Feudo Montoni', '{"b":34}', null, false, null),
  ('Moscato d''Asti Pra Donè Galarin', '{"b":37,"v":8}', null, false, null),
  ('Zibibbo Pellegrino 1880', '{"v":8}', null, false, null),
  ('Vin Santo San Donato', '{"v":11}', null, false, 'Raisins séchés et dix ans de petits fûts, miel, abricot sec, figue et noix'),
  -- Retours sur la carte (fiches archivées)
  ('Champagne Deutz Brut Classic (magnum)', '{"m":115}', null, false, null),
  ('Montepulciano d''Abruzzo Emidio Pepe', '{"b":122}', '2017', false, 'Légende des Abruzzes, vin vivant et sauvage, cerise noire, terre et épices, immense garde'),
  ('Montepulciano d''Abruzzo Zaccagnini', '{"b":33}', '2024', true, 'Un vin bien équilibré, structuré, tannique et velouté, véritable vin de plaisir'),
  ('Pianissimo Amarone Ca'' della Scala', '{"b":64}', '2017', false, 'Raisins séchés, cacao et cerise noire, concentré et soyeux, un Amarone tout en retenue'),
  ('Mezzogiorno Ripasso Ca'' della Scala', '{"b":41}', '2020', false, 'Fruits mûrs et vanille, rond et velouté, la puissance maîtrisée du Ripasso vénitien')
)
update public.vins v set
  prix = c.prix,
  millesime = case when c.mil is not null and (c.forcer_mil or coalesce(v.millesime,'') = '') then c.mil else v.millesime end,
  pitch = case when coalesce(v.pitch,'') = '' and c.phrase is not null then c.phrase else v.pitch end,
  statut = case when not v.sur_carte then 'a_valider' else v.statut end,
  sur_carte = true, updated_at = now()
from carte c where v.nom = c.cle_ou_nom;

update public.vins set prix_fixe = '{"m":115}' where cle = 'deutz-classic';

-- Entrées sans fiche : le strict contenu de la carte, à compléter et valider
insert into public.vins (cle, nom, couleur, domaine, appellation, millesime, cepages, pitch, prix, prix_fixe, sur_carte, statut) values
  ('prosecco-corvezzo', 'Prosecco Brut Corvezzo', 'bulles', 'Corvezzo', 'Prosecco DOC', null, 'Glera', 'Frais et floral, la bulle italienne de l''aperitivo', '{"b":30,"v":7}', null, true, 'a_valider'),
  ('monts-de-la-vallee-bouvet', 'Champagne Les Monts de la Vallée Antoine Bouvet', 'champagne', 'Antoine Bouvet', 'Champagne AOC', null, 'Pinot noir', null, '{"b":90}', '{"b":90}', true, 'a_valider'),
  ('martin-fontaine-ruppert-leroy', 'Champagne Martin Fontaine Brut Nature Ruppert Leroy', 'champagne', 'Ruppert Leroy', 'Champagne AOC', null, 'Chardonnay', null, '{"b":130}', '{"b":130}', true, 'a_valider'),
  ('suoi-barolo-garetto', 'Barolo Suoi Tenuta Garetto', 'rouge', 'Tenuta Garetto', 'Barolo DOCG', '2021', 'Nebbiolo', 'Barolo élégant et sur le fruit, cerise noire, épices douces et tanins soyeux', '{"b":71}', null, true, 'a_valider')
on conflict (cle) do nothing;

-- Sorties de la carte : archivées, la fiche et son historique restent
update public.vins set sur_carte = false, statut = 'archive', updated_at = now() where nom in ('Prosecco DOC Treviso Edoardo Rota', 'Barolo Sottocastello di Novello Piazzo');

-- Greco di Tufo en rupture : le Pecorino Muròla le remplace au verre
update public.vins set en_rupture = true, remplacant_id = (select id from public.vins where nom = 'Pecorino Fonte di Vita Murola') where nom = 'Greco di Tufo Cantina di Marzo';
-- Valentine en rupture chez le fournisseur jusqu'en janvier, sans remplaçant
update public.vins set en_rupture = true where nom = 'Langhe Chardonnay Valentine Ca'' del Baio';

-- Accords : ceux de la carte d'hiver précédente partent en archive, ceux d'Inverno 27 les remplacent
with sortis as (delete from public.vins_accords where source = 'hiver27' returning *)
insert into public.vins_accords_archives (id, vin_id, plat_nom, plat_popina_id, raison, ordre, source, created_at)
select id, vin_id, plat_nom, plat_popina_id, raison, ordre, source, created_at from sortis;

with a(plat, touche, verre, bouteille, raison) as (values
  ('Parma 24 mesi', 'Parma 24 mesi', 'Lambrusco Grasparossa Tre Medaglie amabile Cavicchioli', 'Lambrusco Grasparossa Tre Medaglie amabile Cavicchioli', 'La bulle rouge nettoie le gras du jambon'),
  ('Piatto di salumi', 'Piatto di salumi', 'Lambrusco Grasparossa Tre Medaglie amabile Cavicchioli', 'Dolcetto d''Alba Lodoli Ca'' del Baio', 'Fruit et fraîcheur avec la charcuterie'),
  ('Burrata', 'Burrata 125g', 'Vernaccia di San Gimignano Tre Sorelle e un Cane San Donato', 'Lugana Olivini', 'Un blanc vif contre le crémeux'),
  ('Stracciatella', 'Straciatella', 'Vernaccia di San Gimignano Tre Sorelle e un Cane San Donato', 'Lugana Olivini', 'Un blanc vif contre le crémeux'),
  ('Arancini al tartufo', 'Arancini al tartufo', 'Langhe Arneis Barivel Galarin', 'Langhe Chardonnay Valentine Ca'' del Baio', 'Rondeur avec la truffe et le parmesan'),
  ('Burrata d''inverno', 'Burrata Inverno', 'Grillo Timpa Feudo Montoni', 'Grillo Timpa Feudo Montoni', 'Les agrumes avec l''orange et l''olive'),
  ('Toast de polenta croccante', 'Toast polenta', 'Langhe Arneis Barivel Galarin', 'Langhe Arneis Barivel Galarin', 'Texture avec la ricotta et le speck'),
  ('Carpaccio di polpo', 'Carpaccio polpo', 'Grillo Timpa Feudo Montoni', 'Gamma Etna Bianco Federico Curtaz', 'Agrumes et sel avec le poulpe'),
  ('Calamari fritti rosso', 'Calamari rosso', 'Prosecco Brut Corvezzo', 'Prosecco Brut Corvezzo', 'La bulle contre la friture'),
  ('Mafaldine alla tartufata', 'ALLA TARTUFATA', 'Langhe Arneis Barivel Galarin', 'Langhe Chardonnay Valentine Ca'' del Baio', 'Gras et noisette avec la crème de truffe'),
  ('Ai 3 formaggi', '3 FORMAGGI', 'Barbera d''Asti Le Querce Galarin', 'Barbera d''Alba Superiore Mugiot Piazzo', 'L''acidité allège la crème, le fruit tient le piquant'),
  ('Risotto capesante', 'RISOTTO CAPESANTE', 'Greco di Tufo Cantina di Marzo', 'Gamma Etna Bianco Federico Curtaz', 'Minéral avec la Saint Jacques'),
  ('Ragù de cinghiale', 'RAGÙ CINGHIALE', 'Chianti Classico Le Tre Vigne Terreno', 'Rosso di Montalcino Cinelli Colombini', 'Même cépage que la sauce'),
  ('Pistacchio et gamberi', 'PISTACCHIO GAMBAS', 'Grillo Timpa Feudo Montoni', 'Greco di Tufo Cantina di Marzo', 'Agrumes avec les gambas et le citron'),
  ('Alle vongole, pesto verde', 'VONGOLE', 'Vernaccia di San Gimignano Tre Sorelle e un Cane San Donato', 'Pecorino Fonte di Vita Murola', 'Salin et herbacé avec les palourdes et le basilic'),
  ('Margherita', 'MARGHERITA', 'Barbera d''Asti Le Querce Galarin', 'Barbera d''Alba Superiore Mugiot Piazzo', 'Acidité de la Barbera avec la tomate'),
  ('Calabrese', 'CALABRESE', 'Primitivo Solu Pajaru', 'Nero di Troia Auru Pajaru', 'Le fruit mûr calme le piment'),
  ('Burrata e Fico', 'BURRATA FICO', 'Barbera d''Asti Le Querce Galarin', 'Lambrusco Grasparossa Tre Medaglie amabile Cavicchioli', 'Tomate, coppa et figue'),
  ('Patata', 'PATATA', 'Langhe Arneis Barivel Galarin', 'Langhe Arneis Barivel Galarin', 'Rondeur avec la patate douce et le miel'),
  ('Carbolova', 'CARBOLOVA', 'Langhe Arneis Barivel Galarin', 'Langhe Chardonnay Valentine Ca'' del Baio', 'Gras avec le jaune d''œuf et le guanciale'),
  ('Bonite & Clyde', 'BONITE & CLYDE', 'Grillo Timpa Feudo Montoni', 'Rose di Adele Feudo Montoni', 'Agrumes et sel avec le thon et le citron'),
  ('Formaggi e Pera', 'FORMAGGI E PERA', 'Langhe Arneis Barivel Galarin', 'Langhe Chardonnay Valentine Ca'' del Baio', 'Poire, miel et fromages fondus'),
  ('Tartufo', 'TARTUFO', 'Dolcetto d''Alba Lodoli Ca'' del Baio', 'Langhe Nebbiolo BricdelBaio Ca'' del Baio', 'Rouge léger qui ne couvre pas la truffe'),
  ('Crudo', 'CRUDO', 'Barbera d''Asti Le Querce Galarin', 'Lambrusco Grasparossa Tre Medaglie amabile Cavicchioli', 'Tomate et jambon de Parme'),
  ('Zucca', 'ZUCCA', 'Langhe Arneis Barivel Galarin', 'Su''Aro Marmilla Su''Entu', 'Rondeur avec la butternut et la scamorza'),
  ('Osso bucco del nonno', 'OSSO BUCCO', 'Barbera d''Asti Le Querce Galarin', 'Barolo Scrimaglio', 'Acidité pour la tomate, tanins pour le jarret'),
  ('Saltimbocca de veau', 'SALTIMBOCCA', 'Dolcetto d''Alba Lodoli Ca'' del Baio', 'Etna Rosso Murgo', 'Un rouge léger pour une viande fine'),
  ('Tagliata di manzo al mirto', 'TAGLIATA MIRTO', 'Chianti Classico Le Tre Vigne Terreno', 'Cannonau Su''Anima Su''Entu', 'Le Cannonau sarde avec la myrte de Sardaigne'),
  ('Lieu jaune alla toscana', 'LIEU JAUNE', 'Greco di Tufo Cantina di Marzo', 'Rose di Adele Feudo Montoni', 'Tomate séchée et parmesan'),
  ('Tiramisù della mamma', 'TIRAMISÙ', 'Vin Santo San Donato', null, 'Fruits secs et café'),
  ('Pera e amaretto', 'PERA E AMARETTO', 'Moscato d''Asti Pra Donè Galarin', 'Moscato d''Asti Pra Donè Galarin', 'Poire et pêche, bulle légère'),
  ('The Lost Pandoro', 'THE LOST PANDOTO', 'Zibibbo Pellegrino 1880', null, 'Abricot confit avec le Dulcey et la pistache'),
  ('Big profiterole', 'BIG PROFITEROLE', 'Zibibbo Pellegrino 1880', null, 'Douceur qui tient le chocolat'),
  ('Sorbetto del capo', 'SORBETTO DEL CAPO', 'Prosecco Brut Corvezzo', null, 'Déjà dans le dessert'),
  ('Vin Santo e cantucci', 'VIN SANTO', 'Vin Santo San Donato', null, 'Formule à 12 €')
), lignes as (
  select plat, touche, verre vin, 'verre' type, 0 ordre, raison from a
  union all select plat, touche, bouteille, 'bouteille', 1, raison from a where bouteille is not null
)
insert into public.vins_accords (vin_id, plat_nom, plat_popina_id, raison, ordre, source, type)
select v.id, l.plat, (select p.id from public.popina_products p where p.active and p.category in ('ANTIPASTI','PIZZE','CUCINA','DOLCI') and p.name = l.touche order by p.id limit 1), l.raison, l.ordre, 'inverno27', l.type
from lignes l join public.vins v on v.nom = l.vin
where not exists (select 1 from public.vins_accords x where x.source = 'inverno27');

-- Vins absents de la carte finale, archivés à la demande de Paul (21/12/2026) : fiches gardées, sorties de la carte.
update public.vins set sur_carte = false, statut = 'archive' where sur_carte and id in (
  'deeb357d-91d1-4228-990c-b738f2766370','0b1093c7-bfa7-4a14-b13b-5c5a6d854bb0','f574dedb-8be5-486d-b031-8d2812f8b1d1',
  'ca12368c-3f5b-405b-bab5-f5861714507d','523aeda0-82ae-4a61-b7f5-f491e0425d2b','3376e8e9-11c7-4c26-a0e1-cf1757c0f38d',
  'fa4c6754-787a-4765-8117-bfe21fa47e95','d66e616f-0c63-46fc-a6d8-61ddc279d516','1a655082-7fe6-419b-9682-3c1257e0994b');
