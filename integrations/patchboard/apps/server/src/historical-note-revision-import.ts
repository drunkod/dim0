/** Operator-only import on a stopped Jazz copy. No routes, grants or live-note
 * updates. A single receipt per canonical entity fences retries and rollback. */
import { PersistedWriteRejectedError, WriteWaitTimeoutError, type Db } from "jazz-tools";
import {
  app, type CanvasNoteRevision, type CanvasNoteRevisionHead, type CanvasNoteRestoreReceipt,
  type HistoricalNoteRevisionImport,
} from "@patchboard/jazz-schema";
import {
  CanvasConflict, CanvasInvalid, CanvasPermissionDenied, jazzCanvasStorageId, projectCanvasEntity, type CanvasEntity,
} from "./canvas-entity-service.ts";
import { noteRestoreOperationIdentity } from "./canvas-note-revisions.ts";
import { CanvasPatchCommitUnknown } from "./canvas-commit-identity.ts";
import {
  historicalRevisionHash as hash, historicalRevisionRequestHash, planHistoricalNoteRevisions, reviewedHistoricalNoteRevisions,
  type HistoricalNoteRevisionRequest, type HistoricalNoteRevisionPlan,
} from "./historical-note-revision-plan.ts";

type Command = HistoricalNoteRevisionRequest & {
  mode: "dry-run" | "apply" | "rollback";
  expectedPlanHash?: string;
};
type Status = "ready" | "applied" | "replayed" | "rolled_back";

function receiptFor(input: Command, plan: HistoricalNoteRevisionPlan): HistoricalNoteRevisionImport {
  const { boardId, actorId, sourceHash, targetHash, expectedVersion: targetVersion } = input;
  const { planHash, targetWriter, head: { entityId }, provenance } = plan;
  return { id: entityId, boardId, entityId, actorId, planHash, requestHash: historicalRevisionRequestHash(input),
    sourceHash, targetHash, targetVersion, targetWriter, revisionIds: plan.rows.map(row => row.id), provenance, state: "applied" };
}

function report(plan: HistoricalNoteRevisionPlan, status: Status) {
  return { status, planHash: plan.planHash, sourceHash: plan.sourceHash, revisionIds: plan.rows.map(row => row.id) };
}

/** A real Restore advances the CAS and consumes a suffix in reverse order.
 * Replay only verifies; never repair or recreate missing rows. Rollback
 * admits only the original, exactly unconsumed generation. */
function verifyImportedState(input: Command, plan: HistoricalNoteRevisionPlan, target: CanvasEntity,
  head: CanvasNoteRevisionHead | null, revisions: CanvasNoteRevision[], restores: CanvasNoteRestoreReceipt[]) {
  const rows = [...revisions].sort((a, b) => a.sequence - b.sequence);
  const consumed = rows.filter(row => row.consumed).length;
  const version = plan.expectedVersion + consumed;
  if (rows.length !== 2 || restores.length !== consumed || (input.mode === "rollback" && consumed !== 0) ||
      hash(rows) !== hash(plan.rows.map((row, i) => ({ ...row, consumed: i >= 2 - consumed }))) ||
      hash(head) !== hash({ ...plan.head, lastVersion: version }) || target.version !== version) throw new CanvasConflict();
  if (!consumed) {
    if (target.updatedBy !== plan.targetWriter || hash(target.payload) !== plan.targetHash) throw new CanvasConflict();
    return;
  }
  const ordered = [...restores].sort((a, b) => a.committedVersion - b.committedVersion);
  for (const [index, receipt] of ordered.entries()) {
    const expectedVersion = plan.expectedVersion + index;
    const identity = noteRestoreOperationIdentity({ boardId: plan.boardId, id: plan.noteId, expectedVersion,
      actorId: receipt.actorId, requestId: receipt.requestId });
    if (receipt.boardId !== plan.boardId || receipt.committedVersion !== expectedVersion + 1 ||
        receipt.id !== identity.receiptId || receipt.fingerprint !== identity.fingerprint) throw new CanvasConflict();
  }
  if (target.updatedBy !== ordered.at(-1)?.actorId ||
      hash(target.payload) !== hash({ ...plan.rows[2 - consumed]!.snapshot, version })) throw new CanvasConflict();
}

export async function importHistoricalNoteRevisions(db: Db, command: Command) {
  // Pin the reviewed data across all asynchronous checks and transaction retries.
  const input = structuredClone(command);
  const { mode, actorId, boardId, expectedPlanHash } = input;
  if (!["dry-run", "apply", "rollback"].includes(mode)) throw new CanvasInvalid("Invalid historical import mode");
  const entityId = jazzCanvasStorageId(input.noteId);
  try {
    const write = await db.serializableTransaction(async tx => {
      const board = await tx.one(app.boards.where({ id: boardId }));
      if (!board || board.ownerId !== actorId) throw new CanvasPermissionDenied();
      const live = await tx.one(app.canvasEntities.where({ id: entityId }));
      if (!live || live.deleted || live.boardId !== boardId || live.kind !== "node") throw new CanvasConflict();
      const target = projectCanvasEntity(live);
      if (target.id !== input.noteId || target.payload.graphUid !== boardId) throw new CanvasConflict();

      const prior = await tx.one(app.historicalNoteRevisionImports.where({ id: entityId }));
      const ledgers = await tx.all(app.historicalNoteRevisionImports.where({ entityId }).limit(2));
      if (ledgers.length !== Number(!!prior) || ledgers.some(row => row.id !== entityId)) throw new CanvasConflict();
      // Match the source, mappings, operator and exact original review BEFORE
      // checking current history: a legitimate restore already changed the target.
      if (prior && (prior.state !== "applied" || prior.requestHash !== historicalRevisionRequestHash(input)))
        throw new CanvasConflict();
      if (!prior && (mode === "rollback" || target.version !== input.expectedVersion || hash(target.payload) !== input.targetHash))
        throw new CanvasConflict();
      const plan = prior ? reviewedHistoricalNoteRevisions(input, prior.targetWriter) : planHistoricalNoteRevisions(input, target);
      if (mode !== "dry-run" && expectedPlanHash !== plan.planHash)
        throw new CanvasInvalid("Historical import review hash mismatch");
      const ledger = receiptFor(input, plan);
      if (prior && hash(prior) !== hash(ledger)) throw new CanvasConflict();

      const head = await tx.one(app.canvasNoteRevisionHeads.where({ id: entityId }));
      const heads = await tx.all(app.canvasNoteRevisionHeads.where({ entityId }).limit(2));
      const rows = await tx.all(app.canvasNoteRevisions.where({ entityId }).limit(3));
      const restores = await tx.all(app.canvasNoteRestoreReceipts.where({ entityId }).limit(3));
      if (heads.length !== Number(!!head) || heads.some(row => row.id !== entityId) ||
          await tx.one(app.appletStates.where({ id: entityId })) || await tx.one(app.canvasDocumentTexts.where({ id: entityId })))
        throw new CanvasConflict();

      if (prior) {
        verifyImportedState(input, plan, target, head, rows, restores);
        if (mode !== "rollback") return report(plan, "replayed");
        for (const row of plan.rows) tx.delete(app.canvasNoteRevisions, row.id);
        // Jazz tombstones deleted IDs. Keep this empty head at sequence 3:
        // neither the head nor sequence 1/2 can safely be re-inserted on edit.
        tx.update(app.historicalNoteRevisionImports, entityId, { state: "rolled_back", provenance: [] });
        return report(plan, "rolled_back");
      }

      if (head || rows.length || restores.length) throw new CanvasConflict();
      for (const row of plan.rows)
        if (await tx.one(app.canvasNoteRevisions.where({ id: row.id }))) throw new CanvasConflict();
      // Identity bindings are evidence, not grants; no access row is created.
      for (const userId of new Set(plan.rows.flatMap(row => [row.savedBy, row.previousWriter])))
        if (userId !== actorId && !await tx.one(app.boardMembers.where({ boardId, userId }))) throw new CanvasPermissionDenied();
      if (mode === "dry-run") return report(plan, "ready");

      for (const { id, ...fields } of plan.rows) tx.insert(app.canvasNoteRevisions, fields, { id });
      const { id, ...headFields } = plan.head;
      tx.insert(app.canvasNoteRevisionHeads, headFields, { id });
      const { id: receiptId, ...receiptFields } = ledger;
      tx.insert(app.historicalNoteRevisionImports, receiptFields, { id: receiptId });
      return report(plan, "applied");
    });
    if (write.value.status === "applied" || write.value.status === "rolled_back")
      await write.wait({ timeoutMs: 10000 });
    return write.value;
  } catch (error) {
    if (error instanceof WriteWaitTimeoutError) throw new CanvasPatchCommitUnknown(expectedPlanHash!, entityId);
    if (error instanceof PersistedWriteRejectedError && ["transaction_conflict", "serialization_conflict"].includes(error.code))
      throw new CanvasConflict();
    throw error;
  }
}
