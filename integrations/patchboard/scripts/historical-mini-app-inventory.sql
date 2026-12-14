-- #110: counts only, against a complete, authorized frozen key projection
-- of build/schema.sql mini_app_state(note_uid, user_uid). Never read state.
-- Missing relation = unknown, not zero. No board_id exists here. Even one
-- source row needs private reconciliation; this is not an import decision.
WITH source_pairs AS (
  SELECT note_uid, user_uid, COUNT(*) AS copies
  FROM mini_app_state
  GROUP BY note_uid, user_uid
),
per_note AS (
  SELECT note_uid, COUNT(*) AS users_per_note
  FROM source_pairs
  GROUP BY note_uid
)
SELECT COALESCE(SUM(copies), 0) AS source_rows,
       COUNT(*) AS distinct_pairs,
       COUNT(DISTINCT user_uid) AS distinct_users,
       (SELECT COUNT(*) FROM per_note) AS distinct_notes,
       (SELECT COUNT(*) FROM per_note WHERE users_per_note > 1) AS multi_user_notes
FROM source_pairs;
