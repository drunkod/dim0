import assert from "node:assert/strict";
import test from "node:test";
import { Effect } from "effect";
import { createMcpNote, readBoard } from "../src/board-service.ts";

const boardId = "11111111-1111-4111-8111-111111111111";
const ownerId = "22222222-2222-4222-8222-222222222222";

function fixture() {
  const title = "Synthetic ordinary Board";
  const rows = new Map([
    ["boards", [{ id: boardId, ownerId, title }]],
    ["shapes", Array.from({ length: 50 }, (_, zIndex) => ({
      id: "33333333-3333-4333-8333-" + String(zIndex).padStart(12, "0"),
      kind: "note", boardId, text: "Existing note " + (zIndex + 1), zIndex, x: 0, y: 0,
    }))],
    ["mcpRequests", []],
  ]);
  let writeTransactions = 0;
  const shapeReads = [];

  async function all(query) {
    const { table, conditions, orderBy, limit } = JSON.parse(JSON.stringify(query));
    assert.ok(rows.has(table), "offline fixture supports only ordinary Board tables");
    assert.ok(conditions.every(condition => condition.op === "eq"));
    const result = rows.get(table).filter(row =>
      conditions.every(({ column, value }) => row[column] === value));
    for (const [column, direction] of orderBy) {
      assert.equal(column, "zIndex");
      assert.ok(direction === "asc" || direction === "desc");
      result.sort((a, b) => direction === "asc" ? a[column] - b[column] : b[column] - a[column]);
    }
    if (table === "shapes") shapeReads.push({ limit, returned: result.slice(0, limit).length });
    return result.slice(0, limit);
  }

  const one = async query => (await all(query))[0] ?? null;
  const db = {
    all, one,
    async serializableTransaction(run) {
      const staged = [];
      const value = await run({
        one, all,
        insert(table, record, { id }) { staged.push({ table: JSON.parse(JSON.stringify(table)).table, record: { id, ...record } }); },
      });
      return { value, async wait() {
        if (staged.length) writeTransactions++;
        for (const { table, record } of staged) rows.get(table).push(record);
      } };
    },
  };
  return { db, rows, title, shapeReads, get writeTransactions() { return writeTransactions; } };
}

test("a confirmed ordinary create outside the bounded Board read does not duplicate on exact replay", async () => {
  const f = fixture();
  const read = () => Effect.runPromise(readBoard(f.db, boardId));
  const command = { boardId, actorId: ownerId, requestId: "ordinary-window-51", text: "New ordinary note" };
  const create = () => Effect.runPromise(createMcpNote(f.db, command));
  const before = await read();
  assert.equal(before.title, f.title);
  assert.equal(before.notes.length, 50);
  assert.equal(before.truncated, false);

  const created = await create();
  assert.equal(created.board_id, boardId);
  assert.equal(f.rows.get("shapes").at(-1).id, created.note_id);
  const bounded = await read();
  assert.equal(bounded.truncated, true);
  assert.deepEqual(bounded.notes.map(note => note.id), before.notes.map(note => note.id));
  assert.deepEqual(f.shapeReads.at(-1), { limit: 51, returned: 51 });

  assert.deepEqual(await create(), created);
  assert.deepEqual(await read(), bounded);
  assert.equal(f.rows.get("shapes").length, 51);
  assert.equal(f.rows.get("mcpRequests").length, 1);
  assert.equal(f.writeTransactions, 1);
});
