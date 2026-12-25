-- Cave : 23 vins de la carte reliés directement à leur produit (accord de Paul du 25/12/2026 sur la liste).
-- Jusqu'ici ces vins retrouvaient leur produit par le nom de la touche de caisse : une touche renommée dans
-- Popina leur faisait perdre stock et prix d'achat sans prévenir. Le produit écrit ici est celui que la touche
-- donnait déjà le 25/12/2026 : rien ne change à l'écran.
-- Une seule colonne est écrite (vins.ingredient_id), seulement si elle est vide. Aucun produit, aucun prix,
-- aucune touche de caisse n'est modifié. Pas de nouvelle table, colonne ni règle d'accès.
-- Retour arrière : supabase/retour-arriere/20261230100000_cave_vins_liaison_produit_RETOUR.sql

begin;

update public.vins v
   set ingredient_id = l.ingredient_id
  from (values
  ('8f6ee7a8-e06b-4b74-a2f5-71bd89ae69dc'::uuid, 'f4e5938a-0f65-49d8-ab28-e38b3d202eca'::uuid), -- Barolo Scrimaglio
  ('fe390fe9-aca4-436a-bb3e-cb6f8862851b'::uuid, '0134d38b-07de-4211-8281-7d16c5db4976'::uuid), -- Champagne Cuvée des Cèdres Le Gallais
  ('0e1a32ad-313a-4081-8c04-db1db5a068bd'::uuid, '8bd9aae1-6778-455b-8c1d-668651727b26'::uuid), -- Champagne Cuvée du Manoir Le Gallais
  ('c3d1410a-0ecb-4594-8db8-3ccda0cff5cb'::uuid, 'f6392eb0-bdd8-4578-bb2b-03aa59f42f3c'::uuid), -- Champagne Jacquesson Cuvée 745
  ('9e5c45c0-3370-4bf4-894b-708c8a3e2979'::uuid, 'd347bcbf-f9d7-4428-a02a-ba0f86d3567d'::uuid), -- Champagne La Pavillonne Le Gallais
  ('712e9c80-96db-4532-80d2-47917ab4b89c'::uuid, 'fdca5ff8-0422-4d28-b37e-09b5470a6111'::uuid), -- Champagne Le Poète rosé Le Gallais
  ('cf53c5d6-5db8-47b6-aaaf-e7ffe41149aa'::uuid, '29f01cb7-cee9-42c7-80f6-e98a28592127'::uuid), -- Etna Rosso Murgo
  ('1d08313f-e085-4178-b5d1-bb660b853486'::uuid, '96e2431a-cbdd-4ed9-942a-9983e27b7e56'::uuid), -- Gamma Etna Bianco Federico Curtaz
  ('7a2b6565-f4e3-4cc5-909c-1af6019ad9bc'::uuid, 'b9068331-12f0-460d-83ef-9cf1cf858d55'::uuid), -- Grillo Timpa Feudo Montoni
  ('df2d909f-402a-40b3-abc4-a24ca3b38c20'::uuid, '76d20924-82f4-42fa-8b5d-5423a2c61c4d'::uuid), -- Lagnusa Nero d'Avola Feudo Montoni
  ('1a0e7a86-9dee-49d2-9559-61573d85ed8d'::uuid, 'c6b5998a-93d9-40be-802c-20c811b6ebe0'::uuid), -- Langhe Arneis Barivel Galarin
  ('ab7c0d31-82b1-4e47-b0e6-becb43d26424'::uuid, '00f6b88c-87f1-450b-a4cc-e190c708c587'::uuid), -- Lucente Tenuta Luce
  ('ce381cc8-a5e4-4f9c-b46a-7f1d20d04248'::uuid, 'e88590d6-773c-4fd5-94ad-11dcd789eab0'::uuid), -- Lugana Olivini
  ('925c52a3-26ac-44f5-8828-e410017af647'::uuid, 'caf5c349-d381-40ff-a0f9-eb21d0013fd8'::uuid), -- Moscato d'Asti Pra Donè Galarin
  ('f2c314a0-ff94-4f13-9dc4-0fc03d24f2ea'::uuid, '5fbc34c3-b003-47b8-b263-ffbeddb0c3d6'::uuid), -- Pecorino Fonte di Vita Murola
  ('f053e8c5-f243-4521-ae4c-f9317f769b3f'::uuid, '54f82e55-092d-46b2-945e-3fe016bcebe0'::uuid), -- Procanico Antonio Camillo
  ('3841afbe-0293-41ec-99a2-81f71fee7622'::uuid, '2daeb509-f0e5-494a-b592-5ebfc6a711a1'::uuid), -- Rosso di Montalcino Cinelli Colombini
  ('76265c0c-7c1f-4935-8ba1-98e4745f158f'::uuid, '705f4d38-5091-440f-9bf9-2d80f6dcb889'::uuid), -- Sassicaia Tenuta San Guido
  ('54d9a914-538a-4477-83e4-02ad032e9f15'::uuid, '670af929-3b93-4c18-8cf8-c07eacd11906'::uuid), -- Solaia Antinori
  ('ed7aaf38-d046-454f-9a0f-859433f8fba5'::uuid, '2429a9f6-65d6-4000-9703-00003a1de0ad'::uuid), -- Soldera Case Basse
  ('3b95eb11-a343-46fa-85a7-6109a359296a'::uuid, '7265a9e6-d4f2-4bf5-ac78-b76492593d74'::uuid), -- Terre di Elio Feudo Montoni
  ('1c743d6a-be5f-4145-9c90-ffe7fdca2318'::uuid, 'f9888343-1c5e-40d6-b585-5fa4a2e8506c'::uuid), -- Vernaccia Tre Sorelle e un Cane San Donato
  ('8feec0de-3d3c-402e-9c36-59dc2638a5a9'::uuid, 'ca6f5169-30bb-47e8-9886-4186508ec4d3'::uuid)  -- Zibibbo Pellegrino 1880
  ) as l(vin_id, ingredient_id)
 where v.id = l.vin_id
   and v.ingredient_id is null
   and exists (select 1 from public.ingredients i where i.id = l.ingredient_id);

commit;
