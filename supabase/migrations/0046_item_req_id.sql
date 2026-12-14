-- 0046: annotator item payload also returns req_id (shown next to the requirement heading).
-- Same as the 0021 version of batch_payload with one added key.
CREATE OR REPLACE FUNCTION batch_payload(p_session_id TEXT, p_batch_id TEXT)
RETURNS JSONB LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT jsonb_build_object(
    'status', 'ok',
    'batch_id', p_batch_id,
    'batch_number', (SELECT count(*) FROM batches WHERE session_id = p_session_id AND created_at <= b.created_at),
    'items', COALESCE((
      SELECT jsonb_agg(jsonb_build_object(
        'batch_item_id', bi.batch_item_id,
        'position', bi.position,
        'req_id', r.req_id,
        'language_tag', r.language_tag,
        'text', CASE WHEN r.language_tag = 'EN' THEN r.text_en ELSE r.text_tr END,
        'scores', COALESCE((
          SELECT jsonb_agg(jsonb_build_object('metric_id', s.metric_id, 'score', s.score, 'note', s.note))
          FROM scores s WHERE s.batch_item_id = bi.batch_item_id AND s.session_id = p_session_id), '[]'::jsonb)
      ) ORDER BY bi.position)
      FROM batch_items bi JOIN requirements r ON r.req_id = bi.req_id
      WHERE bi.batch_id = p_batch_id), '[]'::jsonb))
  FROM batches b WHERE b.batch_id = p_batch_id;
$$;

-- Verify: expect true
SELECT prosrc LIKE '%''req_id'', r.req_id%' AS has_req_id FROM pg_proc WHERE proname = 'batch_payload';
