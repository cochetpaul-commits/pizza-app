-- 01/12/2026 : ventes du mois pour le récap mensuel des clôtures (ticket) : chiffre d'affaires, couverts, tickets,
-- montants par catégorie, par employé (opérateur de caisse) et par taux de TVA. Lignes « Produit » non annulées.
CREATE OR REPLACE FUNCTION public.ventes_recap_mois(p_etab uuid, p_debut date, p_fin date)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  WITH v AS (SELECT * FROM ventes_lignes WHERE etablissement_id = p_etab AND date_service BETWEEN p_debut AND p_fin AND type_ligne = 'Produit' AND NOT coalesce(annule, false)),
  t AS (SELECT coalesce(num_fiscal, ouvert_a::text || coalesce(table_num, '')) k, max(coalesce(couverts, 0)) c FROM v GROUP BY 1)
  SELECT jsonb_build_object(
    'ttc', coalesce((SELECT round(sum(ttc), 2) FROM v), 0),
    'ht', coalesce((SELECT round(sum(ht), 2) FROM v), 0),
    'tva', coalesce((SELECT round(sum(tva), 2) FROM v), 0),
    'jours', (SELECT count(DISTINCT date_service) FROM v),
    'tickets', (SELECT count(*) FROM t),
    'couverts', coalesce((SELECT sum(c) FROM t), 0),
    'categories', coalesce((SELECT jsonb_agg(jsonb_build_object('nom', nom, 'ttc', ttc, 'ht', ht, 'quantite', q) ORDER BY ttc DESC) FROM (SELECT coalesce(nullif(trim(categorie), ''), 'Sans catégorie') nom, round(sum(ttc), 2) ttc, round(sum(ht), 2) ht, sum(quantite) q FROM v GROUP BY 1 HAVING abs(sum(ttc)) > 0.005) z), '[]'::jsonb),
    'employes', coalesce((SELECT jsonb_agg(jsonb_build_object('nom', nom, 'ttc', ttc, 'tickets', n) ORDER BY ttc DESC) FROM (SELECT coalesce(nullif(trim(operateur), ''), 'Sans nom') nom, round(sum(ttc), 2) ttc, count(DISTINCT num_fiscal) n FROM v GROUP BY 1 HAVING abs(sum(ttc)) > 0.005) z), '[]'::jsonb),
    'taux', coalesce((SELECT jsonb_agg(jsonb_build_object('taux', taux, 'ht', ht, 'tva', tva, 'ttc', ttc) ORDER BY taux_n) FROM (SELECT coalesce(taux_tva, '?') taux, coalesce(nullif(regexp_replace(replace(coalesce(taux_tva, ''), ',', '.'), '[^0-9.]', '', 'g'), '')::numeric, 0) taux_n, round(sum(ht), 2) ht, round(sum(tva), 2) tva, round(sum(ttc), 2) ttc FROM v GROUP BY 1, 2 HAVING abs(sum(ttc)) > 0.005) z), '[]'::jsonb)
  );
$$;
REVOKE ALL ON FUNCTION public.ventes_recap_mois(uuid, date, date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.ventes_recap_mois(uuid, date, date) TO service_role;
