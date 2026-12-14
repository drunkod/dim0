import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";

const query = readFileSync(new URL("./historical-mini-app-inventory.sql", import.meta.url), "utf8");

// The original keys are synthetic CTE values. No source connection, schema
// creation, application writes or private state column is needed.
function count(projection) {
  const db = new DatabaseSync(":memory:", { readOnly: true });
  try {
    const statement = query.trimEnd().replace(/;$/, "");
    return { ...db.prepare(`${projection}\nSELECT * FROM (
${statement}
)`).get() };
  } finally {
    db.close();
  }
}

test("two users of one note are distinct, with no identity or value in the output", () => {
  const keys = "WITH mini_app_state(note_uid,user_uid) AS (VALUES ('n1','a'),('n1','b'),('n2','a'))";
  const expected = { source_rows: 3, distinct_pairs: 3, distinct_users: 2, distinct_notes: 2, multi_user_notes: 1 };
  assert.deepEqual(count("WITH mini_app_state(note_uid,user_uid,state) AS (VALUES " +
    "('n1','a','{\"count\":2}'),('n1','b','{\"count\":7}'),('n2','a','null'))"), expected);
  assert.deepEqual(count(keys), expected);
});

test("duplicated export rows do not manufacture a second user", () => {
  const repeated = "WITH mini_app_state(note_uid,user_uid) AS (VALUES ('n1','a'),('n1','a'))";
  assert.deepEqual(count(repeated), {
    source_rows: 2, distinct_pairs: 1, distinct_users: 1, distinct_notes: 1, multi_user_notes: 0,
  });
});

test("a missing or incomplete projection is not an empty source", () => {
  assert.throws(() => count(""), /no such table: mini_app_state/);
  assert.throws(() => count("WITH mini_app_state(note_uid) AS (VALUES ('n1'))"), /no such column: user_uid/);
  assert.deepEqual(count("WITH mini_app_state(note_uid,user_uid) AS (SELECT 'n','a' WHERE FALSE)"), {
    source_rows: 0, distinct_pairs: 0, distinct_users: 0, distinct_notes: 0, multi_user_notes: 0,
  });
});
