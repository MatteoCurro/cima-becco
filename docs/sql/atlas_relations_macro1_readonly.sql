-- Cima Becco · Macrostep 1 · relazione canonica: proiezione a zero righe aggiuntive
-- Already applied to production as migration atlas_relations_macro1_read_only_reconciliation_view.
-- Non decide la pubblicazione: i candidati V9 restano privati, il contesto ≠ accesso.
CREATE OR REPLACE VIEW cima_atlas_v2_private.relation_reconciliation_v1
WITH (security_invoker = true) AS
SELECT
  r.from_entity_id,
  r.to_entity_id,
  r.relation_type,
  a.kind AS source_kind,
  b.kind AS target_kind,
  a.path AS source_path,
  b.path AS target_path,
  a.publication_state AS source_publication_state,
  b.publication_state AS target_publication_state,
  r.evidence ->> 'method' AS evidence_method,
  r.evidence ->> 'status' AS evidence_status,
  CASE
    WHEN r.from_entity_id = r.to_entity_id
      THEN 'quarantine_self_relation'
    WHEN coalesce(a.publication_state, '') <> 'published'
      OR coalesce(b.publication_state, '') <> 'published'
      THEN 'hold_draft_endpoint'
    WHEN r.relation_type IN ('part_of', 'next_stage', 'alternative_to', 'serves')
      THEN 'published_structural_or_service'
    WHEN r.relation_type = 'related_to'
      THEN 'published_source_context_not_access'
    WHEN r.relation_type = 'destination_summit'
      THEN 'destination_candidate_review'
    ELSE 'hold_unclassified_type'
  END AS review_state,
  EXISTS (
    SELECT 1
    FROM cima_atlas_v2_private.entity_relations reverse_edge
    WHERE reverse_edge.from_entity_id = r.to_entity_id
      AND reverse_edge.to_entity_id = r.from_entity_id
      AND reverse_edge.relation_type = r.relation_type
  ) AS has_reciprocal_same_type
FROM cima_atlas_v2_private.entity_relations r
JOIN public.cima_atlas_entities a ON a.entity_id = r.from_entity_id
JOIN public.cima_atlas_entities b ON b.entity_id = r.to_entity_id;

REVOKE ALL ON cima_atlas_v2_private.relation_reconciliation_v1
FROM PUBLIC, anon, authenticated;
COMMENT ON VIEW cima_atlas_v2_private.relation_reconciliation_v1 IS
'Macrostep 1: classification of existing canonical relations, zero extra relation rows. Review states are not editorial approvals; draft endpoints never become public links. Source and reciprocal evidence preserved.';

-- Readback: must yield 24,984 for the 2026-12-17 snapshot; may rise when new
-- source associations are legitimately imported. Never rely on a fixed count.
SELECT review_state, count(*) AS edges,
       count(*) FILTER (WHERE has_reciprocal_same_type) AS reciprocal_edges
FROM cima_atlas_v2_private.relation_reconciliation_v1
GROUP BY review_state ORDER BY edges DESC;

-- Security gate: both MUST be false.
SELECT has_table_privilege('anon',
  'cima_atlas_v2_private.relation_reconciliation_v1', 'select') AS anon_select,
  has_table_privilege('authenticated',
  'cima_atlas_v2_private.relation_reconciliation_v1', 'select') AS auth_select;
