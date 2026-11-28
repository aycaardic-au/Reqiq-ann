-- ReqIQ-ANN migration 0044 — BOTH sessions get single requirements in mixed order; interface language is recorded (28 Nov 2026, D-86).
-- A. BOTH (UI comment 5b): assign_batch no longer builds TR+EN pairs. It picks n_unique single requirements from both languages with the
--    normal allocation rules (coverage tiers, SCORE-STRAT / DIST / RAND, ProjectID cap). The two language versions of one base_id
--    never share a batch; a version already shown to the session is never shown again; the other version may come in a later batch.
--    pick_requirements is re-created from 0043 with TWO changes: p_lang NULL selects from both languages, and a pick in that mode also
--    excludes its sibling version for the rest of the batch. EN and TR sessions call it with a language and behave as before.
--    assign_batch is re-created from 0042 with ONLY the BOTH branch replaced. pick_pairs (0043) stays in the database unused.
-- B. sessions.ui_lang + set_ui_lang(): last interface language chosen with the top-bar toggle ('tr' or 'en'). Best-effort write by the client.
--    withdraw_session is re-created from 0040 with ONE change: ui_lang is cleared on withdrawal.
-- Compatibility: old client code works with this migration (items arrive one by one); new client code works without it (the ui_lang call
--    fails silently; BOTH batches then stay paired). Open batches are not touched.
-- Rollback: re-run assign_batch from 0042 and pick_requirements from 0043. The ui_lang column and set_ui_lang can stay.
-- Run once in Supabase SQL Editor AFTER 0043. Re-run safe (CREATE OR REPLACE, IF NOT EXISTS).

BEGIN;

-- B. ui_lang
ALTER TABLE sessions ADD COLUMN IF NOT EXISTS ui_lang TEXT;
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'sessions_ui_lang_chk') THEN
    ALTER TABLE sessions ADD CONSTRAINT sessions_ui_lang_chk CHECK (ui_lang IS NULL OR ui_lang IN ('tr', 'en'));
  END IF;
END $$;

CREATE OR REPLACE FUNCTION set_ui_lang(p_session_id TEXT, p_ui_lang TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF p_ui_lang IS NULL OR p_ui_lang NOT IN ('tr', 'en') THEN RAISE EXCEPTION 'invalid interface language'; END IF;
  -- ended and withdrawn sessions are left alone (no error: the client call is best effort)
  UPDATE sessions SET ui_lang = p_ui_lang
  WHERE session_id = p_session_id AND ended_at IS NULL AND withdrawn_at IS NULL;
END;
$$;
REVOKE ALL ON FUNCTION set_ui_lang(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION set_ui_lang(TEXT, TEXT) TO anon;

-- B. withdrawal clears ui_lang too
CREATE OR REPLACE FUNCTION withdraw_session(p_session_id TEXT)
RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  PERFORM 1 FROM sessions WHERE session_id = p_session_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'unknown session'; END IF;
  DELETE FROM scores WHERE session_id = p_session_id;
  DELETE FROM briefing_views WHERE session_id = p_session_id;
  DELETE FROM batch_items WHERE batch_id IN (SELECT batch_id FROM batches WHERE session_id = p_session_id);
  DELETE FROM batches WHERE session_id = p_session_id;
  DELETE FROM client_errors WHERE session_id = p_session_id;
  UPDATE sessions SET
    withdrawn_at = COALESCE(withdrawn_at, now()), ended_at = COALESCE(ended_at, now()), excluded = TRUE,
    annotator_type = NULL, annotator_type_other = NULL, language_pref = NULL,
    role_category = NULL, role_other = NULL, experience_band = NULL,
    study_level = NULL, study_level_other = NULL, study_year = NULL, school_dept = NULL,
    comment = NULL, ui_lang = NULL, flag_consistency = FALSE, flag_speed = FALSE,
    batches_completed = 0, last_active_at = now()
  WHERE session_id = p_session_id;
END;
$$;
REVOKE ALL ON FUNCTION withdraw_session(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION withdraw_session(TEXT) TO anon;

-- A. pick_requirements (from 0043; p_lang NULL = both languages)
CREATE OR REPLACE FUNCTION pick_requirements(p_session_id TEXT, p_lang TEXT, p_n INT, p_exclude TEXT[], p_by_base BOOLEAN)
RETURNS TEXT[] LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  cfg app_config%ROWTYPE;
  picked TEXT[] := '{}';
  used TEXT[] := COALESCE(p_exclude, '{}');
  per_project JSONB := '{}';
  cap INT;
  rec RECORD;
  best RECORD;
  best_sc DOUBLE PRECISION;
  best_lv INT[];
  found BOOLEAN;
  sc DOUBLE PRECISION;
  sum_sc DOUBLE PRECISION;
  cnt_sc INT;
  pass INT;
  tier_i INT;
  n_now INT;
  cur_lvl INT;
  shares JSONB := '{}';                       -- 'sentence_bin|X' -> pool share (bins with >= 2 items)
  bcnt JSONB := '{}';                         -- 'sentence_bin|X' -> picks so far in this batch
  sshare DOUBLE PRECISION[] := ARRAY[0,0,0];  -- SCORE-STRAT target share for levels 0,1,2
  scnt INT[] := array_fill(0, ARRAY[18]);     -- (metric-1)*3 + level + 1 -> picks so far
  lv INT[];
  m INT;
  idx INT;
  k TEXT;
BEGIN
  SELECT * INTO cfg FROM app_config WHERE id = 1;
  IF p_n <= 0 THEN RETURN picked; END IF;
  cap := GREATEST(1, floor(cfg.project_id_cap_pct * p_n)::INT);

  CREATE TEMP TABLE IF NOT EXISTS _cand (
    req_id TEXT, key TEXT, project_id TEXT, sbin TEXT, cnt INT, tier INT, rnd DOUBLE PRECISION,
    l1 SMALLINT, l2 SMALLINT, l3 SMALLINT, l4 SMALLINT, l5 SMALLINT, l6 SMALLINT
  ) ON COMMIT DROP;
  TRUNCATE _cand;
  INSERT INTO _cand
  SELECT r.req_id,
         CASE WHEN p_by_base THEN COALESCE(r.base_id, r.req_id) ELSE r.req_id END,
         r.project_id,
         r.sentence_bin,
         COALESCE(c.n, 0),
         CASE WHEN COALESCE(c.n, 0) = 0 THEN 0 WHEN c.n < cfg.coverage_target THEN 1 ELSE 2 END,
         random(),
         (SELECT rl.llm_score FROM reference_labels rl WHERE rl.base_id = COALESCE(r.base_id, r.req_id) AND rl.metric_id = 'M_IND_01'),
         (SELECT rl.llm_score FROM reference_labels rl WHERE rl.base_id = COALESCE(r.base_id, r.req_id) AND rl.metric_id = 'M_IND_02'),
         (SELECT rl.llm_score FROM reference_labels rl WHERE rl.base_id = COALESCE(r.base_id, r.req_id) AND rl.metric_id = 'M_IND_03'),
         (SELECT rl.llm_score FROM reference_labels rl WHERE rl.base_id = COALESCE(r.base_id, r.req_id) AND rl.metric_id = 'M_IND_04'),
         (SELECT rl.llm_score FROM reference_labels rl WHERE rl.base_id = COALESCE(r.base_id, r.req_id) AND rl.metric_id = 'M_IND_05'),
         (SELECT rl.llm_score FROM reference_labels rl WHERE rl.base_id = COALESCE(r.base_id, r.req_id) AND rl.metric_id = 'M_IND_06')
  FROM requirements r
  LEFT JOIN alloc_session_counts(p_session_id) c ON c.req_id = r.req_id   -- 0043: scored + in-flight
  WHERE r.eligible AND (p_lang IS NULL OR r.language_tag = p_lang);   -- 0044: NULL = both languages

  IF NOT EXISTS (SELECT 1 FROM _cand) THEN RETURN picked; END IF;

  -- Sentence-bin pool shares (fallback balance for every candidate without a pre-score)
  SELECT COALESCE(jsonb_object_agg('sentence_bin|' || x.sbin, x.cnt::DOUBLE PRECISION / t.total), '{}')
  INTO shares
  FROM (SELECT sbin, count(*) AS cnt FROM _cand WHERE sbin IS NOT NULL GROUP BY sbin HAVING count(*) >= 2) x,
       (SELECT count(*) AS total FROM _cand) t;

  -- SCORE-STRAT target shares from app_config (default equal thirds)
  IF cfg.sampling_strategy = 'SCORE-STRAT' THEN
    sshare := ARRAY[
      COALESCE((cfg.score_strat_allocation ->> '0')::DOUBLE PRECISION, 0),
      COALESCE((cfg.score_strat_allocation ->> '1')::DOUBLE PRECISION, 0),
      COALESCE((cfg.score_strat_allocation ->> '2')::DOUBLE PRECISION, 0)];
  END IF;

  FOR pass IN 1..2 LOOP            -- pass 2 relaxes the ProjectID cap (ADD-01 §5 step 5)
    FOR tier_i IN 0..2 LOOP        -- tier order (tiers follow the count, so this is also the count order)
      LOOP
        EXIT WHEN cardinality(picked) >= p_n;
        n_now := cardinality(picked);
        found := FALSE;
        best_sc := NULL;
        -- lowest count still available in this tier (respecting the cap of this pass)
        SELECT min(c.cnt) INTO cur_lvl FROM _cand c
        WHERE c.tier = tier_i AND NOT (c.key = ANY (used)) AND NOT (c.req_id = ANY (picked))
          AND (pass = 2 OR COALESCE((per_project ->> c.project_id)::INT, 0) < cap);
        FOR rec IN SELECT * FROM _cand WHERE tier = tier_i AND cnt = cur_lvl ORDER BY rnd LOOP
          CONTINUE WHEN rec.key = ANY (used) OR rec.req_id = ANY (picked);
          IF pass = 1 AND COALESCE((per_project ->> rec.project_id)::INT, 0) >= cap THEN CONTINUE; END IF;

          sc := 0;
          IF cfg.sampling_strategy IN ('DIST', 'SCORE-STRAT') THEN
            sum_sc := 0;
            cnt_sc := 0;
            IF cfg.sampling_strategy = 'SCORE-STRAT' THEN
              lv := ARRAY[rec.l1, rec.l2, rec.l3, rec.l4, rec.l5, rec.l6]::INT[];
              FOR m IN 1..6 LOOP
                IF lv[m] IS NOT NULL THEN
                  idx := (m - 1) * 3 + lv[m] + 1;
                  sum_sc := sum_sc + sshare[lv[m] + 1] * (n_now + 1) - scnt[idx];
                  cnt_sc := cnt_sc + 1;
                END IF;
              END LOOP;
            END IF;
            -- no pre-score (or DIST strategy): sentence-bin deficit
            IF cnt_sc = 0 AND rec.sbin IS NOT NULL AND shares ? ('sentence_bin|' || rec.sbin) THEN
              k := 'sentence_bin|' || rec.sbin;
              sum_sc := (shares ->> k)::DOUBLE PRECISION * (n_now + 1) - COALESCE((bcnt ->> k)::DOUBLE PRECISION, 0);
              cnt_sc := 1;
            END IF;
            IF cnt_sc > 0 THEN sc := sum_sc / cnt_sc; END IF;
          END IF;

          -- strictly greater keeps the first (random) candidate on ties; RAND scores are always 0
          IF NOT found OR sc > best_sc THEN
            best := rec;
            best_sc := sc;
            found := TRUE;
          END IF;
        END LOOP;

        EXIT WHEN NOT found;

        picked := picked || best.req_id;
        used := used || best.key;
        -- 0044: BOTH sessions (p_lang IS NULL): the other language version of the same base_id may not share this batch
        IF p_lang IS NULL THEN
          used := used || COALESCE((SELECT array_agg(r2.req_id) FROM requirements r2
                                    WHERE r2.base_id IS NOT NULL
                                      AND r2.base_id = (SELECT r3.base_id FROM requirements r3 WHERE r3.req_id = best.req_id)), '{}'::TEXT[]);
        END IF;
        per_project := per_project || jsonb_build_object(best.project_id, COALESCE((per_project ->> best.project_id)::INT, 0) + 1);

        -- counters for all picks (both fallback and level balance refer to all picks of the batch)
        IF best.sbin IS NOT NULL AND shares ? ('sentence_bin|' || best.sbin) THEN
          k := 'sentence_bin|' || best.sbin;
          bcnt := bcnt || jsonb_build_object(k, COALESCE((bcnt ->> k)::INT, 0) + 1);
        END IF;
        lv := ARRAY[best.l1, best.l2, best.l3, best.l4, best.l5, best.l6]::INT[];
        FOR m IN 1..6 LOOP
          IF lv[m] IS NOT NULL THEN
            idx := (m - 1) * 3 + lv[m] + 1;
            scnt[idx] := scnt[idx] + 1;
          END IF;
        END LOOP;
      END LOOP;
    END LOOP;
    EXIT WHEN cardinality(picked) >= p_n;
  END LOOP;
  RETURN picked;
END;
$$;

-- A. assign_batch (from 0042; BOTH branch replaced)
CREATE OR REPLACE FUNCTION assign_batch(p_session_id TEXT)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  cfg app_config%ROWTYPE;
  ses sessions%ROWTYPE;
  open_batch TEXT;
  n_unique INT;
  used_bases TEXT[];
  used_reqs TEXT[];
  extra TEXT[];
  units TEXT[] := '{}';
  ord TEXT[];
  ac_n INT;
  ac_src INT;
  ins INT;
  i INT;
  pos INT := 0;
  v_batch TEXT := gen_random_uuid()::TEXT;
  v_req TEXT;
  is_ac BOOLEAN;
  ac_pos TEXT[] := '{}';
  b_bases TEXT[];
  b TEXT;
  en_req TEXT;
  tr_req TEXT;
BEGIN
  SELECT * INTO ses FROM sessions WHERE session_id = p_session_id FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'unknown session'; END IF;
  IF ses.ended_at IS NOT NULL THEN RETURN jsonb_build_object('status', 'ended'); END IF;   -- 0042: before the background check, so ended and withdrawn sessions (0040 clears annotator_type) get 'ended'
  IF ses.annotator_type IS NULL THEN RAISE EXCEPTION 'background form not completed'; END IF;
  SELECT * INTO cfg FROM app_config WHERE id = 1;

  SELECT batch_id INTO open_batch FROM batches
  WHERE session_id = p_session_id AND completed_at IS NULL ORDER BY created_at DESC LIMIT 1;
  IF open_batch IS NOT NULL THEN
    RETURN batch_payload(p_session_id, open_batch);
  END IF;

  IF ses.batches_completed >= cfg.max_batches_per_session THEN
    RETURN jsonb_build_object('status', 'max_reached');
  END IF;

  -- Serialise assignment so concurrent sessions see consistent coverage counts
  PERFORM pg_advisory_xact_lock(hashtext('reqiq_assign'));

  n_unique := cfg.batch_size - cfg.attention_check_count;

  -- Requirements already shown to this session (EN/TR sessions: base-level rule, FR-ASN-009)
  SELECT COALESCE(array_agg(DISTINCT COALESCE(r.base_id, r.req_id)), '{}') INTO used_bases
  FROM batches b JOIN batch_items bi ON bi.batch_id = b.batch_id JOIN requirements r ON r.req_id = bi.req_id
  WHERE b.session_id = p_session_id;
  SELECT COALESCE(array_agg(DISTINCT bi.req_id), '{}') INTO used_reqs
  FROM batches b JOIN batch_items bi ON bi.batch_id = b.batch_id
  WHERE b.session_id = p_session_id;

  IF ses.language_pref = 'BOTH' THEN
    -- 0044 (28 Nov 2026, D-86): single requirements from both languages in random order; the two language versions of one
    -- base_id never share a batch (they may come in different batches). Requirements already shown to this session stay excluded.
    units := pick_requirements(p_session_id, NULL, n_unique, used_reqs, FALSE);
  ELSE
    units := pick_requirements(p_session_id, ses.language_pref, n_unique, used_bases, TRUE);
  END IF;

  IF cardinality(units) = 0 THEN
    RETURN jsonb_build_object('status', 'exhausted');          -- FR-BTH-004
  END IF;

  -- Random order of the units (a pair stays together)
  SELECT array_agg(x ORDER BY random()) INTO ord FROM unnest(units) AS x;

  -- Attention checks (FR-ASN-005): duplicate of a unit's first item, placed at least 3 units after the original
  ac_n := CASE WHEN cardinality(ord) >= 8 THEN cfg.attention_check_count ELSE 0 END;
  FOR i IN 1..ac_n LOOP
    ac_src := 1 + floor(random() * (cardinality(ord) - 4))::INT;
    WHILE ord[ac_src] = ANY (ac_pos) OR ord[ac_src] LIKE 'AC:%' LOOP
      ac_src := 1 + floor(random() * (cardinality(ord) - 4))::INT;
    END LOOP;
    ins := ac_src + 3 + floor(random() * (cardinality(ord) - ac_src - 2))::INT;
    ac_pos := ac_pos || ord[ac_src];
    ord := ord[1:ins - 1] || ('AC:' || split_part(ord[ac_src], '|', 1)) || ord[ins:cardinality(ord)];
  END LOOP;

  -- 0033: the strategy in force at assignment time is stored with the batch (FR-CFG-VER-002 style record)
  INSERT INTO batches (batch_id, session_id, config_id, sampling_strategy)
  VALUES (v_batch, p_session_id, (SELECT config_id FROM rubric_config WHERE is_active LIMIT 1), cfg.sampling_strategy);

  FOR i IN 1..cardinality(ord) LOOP
    is_ac := ord[i] LIKE 'AC:%';
    FOR v_req IN
      SELECT x FROM unnest(string_to_array(CASE WHEN is_ac THEN substr(ord[i], 4) ELSE ord[i] END, '|')) AS x
    LOOP
      pos := pos + 1;
      INSERT INTO batch_items (batch_id, req_id, position, is_attention_check, attention_check_original_req_id, round)
      VALUES (v_batch, v_req, pos, is_ac, CASE WHEN is_ac THEN v_req END, 1 + req_score_sessions(v_req, p_session_id));   -- D-07
    END LOOP;
  END LOOP;

  UPDATE sessions SET last_active_at = now() WHERE session_id = p_session_id;
  RETURN batch_payload(p_session_id, v_batch);
END;
$$;
REVOKE ALL ON FUNCTION assign_batch(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION assign_batch(TEXT) TO anon;

REVOKE ALL ON FUNCTION pick_requirements(TEXT, TEXT, INT, TEXT[], BOOLEAN) FROM PUBLIC, anon;

COMMIT;

-- Verify (expected: ui_lang column present; both functions listed)
SELECT (SELECT count(*) FROM information_schema.columns WHERE table_name = 'sessions' AND column_name = 'ui_lang') AS ui_lang_column,
       (SELECT count(*) FROM pg_proc WHERE proname = 'set_ui_lang') AS set_ui_lang_fn,
       (SELECT count(*) FROM pg_proc WHERE proname = 'pick_requirements') AS pick_requirements_fn;
