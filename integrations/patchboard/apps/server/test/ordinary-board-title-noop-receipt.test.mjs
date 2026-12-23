import assert from "node:assert/strict";
import test from "node:test";
import { boardTitleOperationIdentity, readBoardTitle, renameBoardTitle } from "../src/board-title.ts";

const boardId = "11111111-1111-4111-8111-111111111111";
const ownerId = "22222222-2222-4222-8222-222222222222";

function fixture() {
  const title = "Published ordinary title";
  const board = { id: boardId, ownerId, title, titleVersion: 7, titleOrigin: "user" };
  const receipts = new Map();
  let boardUpdates = 0;
  let waits = 0;
  const one = async query => {
    const { table, conditions } = JSON.parse(JSON.stringify(query));
    assert.deepEqual(conditions.map(c => [c.column, c.op]), [["id", "eq"]]);
    const id = conditions[0].value;
    if (table === "boards") return id === boardId ? board : null;
    assert.equal(table, "boardTitleReceipts");
    return receipts.get(id) ?? null;
  };
  return {
    board, receipts, get boardUpdates() { return boardUpdates; }, get waits() { return waits; },
    db: { async serializableTransaction(run) {
      const staged = [];
      const value = await run({
        one,
        update() { boardUpdates++; },
        insert(table, record, { id }) {
          assert.equal(JSON.parse(JSON.stringify(table)).table, "boardTitleReceipts");
          staged.push({ id, ...record });
        },
      });
      return { value, async wait() {
        waits++;
        for (const receipt of staged) receipts.set(receipt.id, receipt);
      } };
    } },
  };
}

test("ordinary title no-op records one normalized receipt without changing title/version", async () => {
  const f = fixture();
  const result = await readBoardTitle(f.db, boardId, ownerId);
  const input = {
    boardId, title: "  " + f.board.title + "  ",
    expectedVersion: result.version, requestId: "ordinary-same-title", origin: "user",
  };
  const normalized = { ...input, title: f.board.title };
  const identity = boardTitleOperationIdentity(ownerId, input);
  assert.deepEqual(boardTitleOperationIdentity(ownerId, normalized), identity);

  const first = await renameBoardTitle(f.db, ownerId, input);
  assert.deepEqual(first, { ...result, changed: false });
  assert.equal(f.waits, 1, "an unchanged title still waits for its first receipt");
  assert.deepEqual(f.receipts.get(identity.receiptId), {
    id: identity.receiptId, boardId, actorId: ownerId, requestId: input.requestId,
    fingerprint: identity.fingerprint, title: result.title,
    titleVersion: result.version, titleOrigin: result.origin, changed: false,
  });

  assert.deepEqual(await renameBoardTitle(f.db, ownerId, normalized), first);
  assert.deepEqual(await readBoardTitle(f.db, boardId, ownerId), result);
  assert.equal(f.receipts.size, 1);
  assert.equal(f.boardUpdates, 0);
  assert.equal(f.waits, 1, "exact replay performs no second commit wait");
});
