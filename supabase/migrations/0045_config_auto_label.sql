-- ReqIQ-ANN: migration 0045. Automatic configuration version label.
-- Until now the label of a new configuration version was the label of the uploaded file only
-- (ui_texts_version, or the rubric version_label), so after a rubric upload the list showed "v1.10" although the
-- screen texts were still 2.38. From now on, when no label is given, the label is built from the MERGED content:
--   "UI <ui_texts_version> | Rubrik <rubric version_label>"   (a part is left out if its key is missing)
-- A label typed in admin -> İçe aktar still wins. If neither key exists the previous behaviour is kept.
-- Only the fallback of the label changes: content merge, "(unchanged)" check, activation, grants and old rows are untouched.
-- Metric hints carry no version key, so a hints-only upload gets the same label as the version before it;
-- the list's date and note columns tell them apart.
-- Rollback: re-run the _config_new_version definition from 0018_consistency_hardening.sql.

CREATE OR REPLACE FUNCTION _config_new_version(p_patch JSONB, p_label TEXT, p_note TEXT)
RETURNS TEXT LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  cur rubric_config%ROWTYPE;
  v_label TEXT;
  v_content JSONB;
  v_auto TEXT;
BEGIN
  IF jsonb_typeof(p_patch) <> 'object' THEN RAISE EXCEPTION 'JSON object expected'; END IF;
  SELECT * INTO cur FROM rubric_config WHERE is_active LIMIT 1 FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'no active rubric_config row'; END IF;
  IF NOT EXISTS (SELECT 1 FROM jsonb_each(p_patch - '_comment') e WHERE cur.content -> e.key IS DISTINCT FROM e.value) THEN
    RETURN cur.version_label || ' (unchanged)';            -- every key already equal: no new version
  END IF;
  v_content := cur.content || (p_patch - '_comment');
  v_auto := concat_ws(' | ',
              'UI ' || NULLIF(btrim(v_content ->> 'ui_texts_version'), ''),
              'Rubrik ' || NULLIF(btrim(v_content ->> 'version_label'), ''));
  v_label := COALESCE(NULLIF(btrim(p_label), ''),
                      NULLIF(v_auto, ''),
                      split_part(cur.version_label, ' ', 1) || ' ' || to_char(now() AT TIME ZONE 'Europe/Istanbul', 'YYYY-MM-DD HH24:MI'));
  UPDATE rubric_config SET is_active = FALSE WHERE config_id = cur.config_id;
  INSERT INTO rubric_config (version_label, content, is_active, note)
  VALUES (v_label, v_content, TRUE, left(p_note, 500));
  RETURN v_label;
END;
$$;
REVOKE ALL ON FUNCTION _config_new_version(JSONB, TEXT, TEXT) FROM PUBLIC, anon, authenticated;

SELECT version_label, content ->> 'ui_texts_version' AS ui_texts_version, content ->> 'version_label' AS rubric_version
FROM rubric_config WHERE is_active = TRUE;
