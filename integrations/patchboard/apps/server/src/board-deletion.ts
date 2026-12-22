import {retirePageLifetimes, type PageLifetimeRetirementStore} from "./page-lifetime-retirement.ts";
import {retireHistoricalImports} from "./historical-note-revision-retention.ts";
import { PersistedWriteRejectedError, WriteWaitTimeoutError, type Db } from "jazz-tools";
import { app } from "@patchboard/jazz-schema";
import { CanvasInvalid, CanvasPermissionDenied } from "./canvas-entity-service.ts";
import { CanvasPatchCommitUnknown } from "./canvas-versioned-patch.ts";

export type BoardDeletionInput = { boardId: string; actorId: string; requestId: string };
export type BoardDeletionResult = { boardId: string; deleted: true; replayed: boolean };

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
const requestIdPattern = /^[A-Za-z0-9_-]{1,128}$/;

/** Delete a board for its owner and persist an immutable board-ID tombstone.
 * Board scoped live rows are removed atomically; native revision and operation receipts remain private history.
 */
export async function deletePrivateBoard(db: Db, input: BoardDeletionInput, attempt=0, lifetimes?: PageLifetimeRetirementStore): Promise<BoardDeletionResult> {
  if (!uuid.test(input.boardId) || !uuid.test(input.actorId) || !requestIdPattern.test(input.requestId))
    throw new CanvasInvalid("Invalid board deletion request");

  const write = await db.serializableTransaction(async tx => {
    const tombstone = await tx.one(app.boardDeletionReceipts.where({ id: input.boardId }));
    if (tombstone) {
      if (tombstone.boardId !== input.boardId || tombstone.actorId !== input.actorId || tombstone.requestId !== input.requestId)
        throw new CanvasPermissionDenied();
      return { result: { boardId: input.boardId, deleted: true as const, replayed: true }, changed: false };
    }

    const board = await tx.one(app.boards.where({ id: input.boardId }));
    if (!board || board.ownerId !== input.actorId) throw new CanvasPermissionDenied();

    // Live resources, including independently shared typed views, disappear
    // in the SAME Jazz transaction as the board. Canonical canvas IDs remain
    // tombstoned to prevent reuse by another board; retained private history
    // and receipts can never authorize reads or restore a deleted board.
    for(const row of await tx.all(app.canvasEntities.where({boardId:input.boardId,deleted:false})))
      tx.update(app.canvasEntities,row.id,{deleted:true,version:row.version+1,updatedBy:input.actorId});
    for(const row of await tx.all(app.boardWorkspaceBindings.where({boardId:input.boardId})))tx.delete(app.boardWorkspaceBindings,row.id);
    for(const row of await tx.all(app.baseMemberships.where({boardId:input.boardId})))tx.delete(app.baseMemberships,row.id);
    for(const row of await tx.all(app.boardMembers.where({boardId:input.boardId})))tx.delete(app.boardMembers,row.id);
    for(const row of await tx.all(app.boardInvites.where({boardId:input.boardId})))tx.delete(app.boardInvites,row.id);
    for(const row of await tx.all(app.appletStates.where({boardId:input.boardId})))tx.delete(app.appletStates,row.id);
    for(const row of await tx.all(app.portableAnalyzerChunks.where({boardId:input.boardId})))tx.delete(app.portableAnalyzerChunks,row.id);
    for(const row of await tx.all(app.portableAnalyzerArtifacts.where({boardId:input.boardId})))tx.delete(app.portableAnalyzerArtifacts,row.id);
    for(const row of await tx.all(app.portableAnalyzerRuns.where({boardId:input.boardId})))tx.delete(app.portableAnalyzerRuns,row.id);
    for(const row of await tx.all(app.canvasAssetChunks.where({boardId:input.boardId})))tx.delete(app.canvasAssetChunks,row.id);
    for(const row of await tx.all(app.canvasAssets.where({boardId:input.boardId})))tx.delete(app.canvasAssets,row.id);
    for(const row of await tx.all(app.canvasDocumentTexts.where({boardId:input.boardId})))tx.delete(app.canvasDocumentTexts,row.id);
    for(const row of await tx.all(app.typedViews.where({boardId:input.boardId})))tx.delete(app.typedViews,row.id);
    for(const row of await tx.all(app.typedRecords.where({boardId:input.boardId})))tx.delete(app.typedRecords,row.id);
    for(const row of await tx.all(app.typedFields.where({boardId:input.boardId})))tx.delete(app.typedFields,row.id);
    for(const row of await tx.all(app.typedDatasets.where({boardId:input.boardId})))tx.delete(app.typedDatasets,row.id);
    for(const row of await tx.all(app.shapes.where({boardId:input.boardId})))tx.delete(app.shapes,row.id);
    for(const task of await tx.all(app.tasks.where({boardId:input.boardId}))){
      for(const comment of await tx.all(app.comments.where({taskId:task.id})))tx.delete(app.comments,comment.id);
      tx.delete(app.tasks,task.id);
    }
    for(const row of await tx.all(app.cursors.where({boardId:input.boardId})))tx.delete(app.cursors,row.id);
    for(const row of await tx.all(app.proposals.where({boardId:input.boardId})))tx.delete(app.proposals,row.id);
    for(const row of await tx.all(app.checkpoints.where({boardId:input.boardId})))tx.delete(app.checkpoints,row.id);
    for(const row of await tx.all(app.agentRuns.where({boardId:input.boardId})))tx.delete(app.agentRuns,row.id);
    // Private conversation history is account-owned; board-scoped rows are
    // marked deleted and access still requires the live board.
    for(const row of await tx.all(app.assistantChatThreads.where({scopeKey:input.boardId,deleted:false})))
      tx.update(app.assistantChatThreads,row.id,{deleted:true,updatedAtEpochMs:Date.now(),version:row.version+1});
    // Imported source history follows its board; retain only native history.
    await retireHistoricalImports(tx,{boardId:input.boardId},"deleted");
    // Immutable native receipts/revisions are retained, server-only. Board ID is
    // permanently reserved by the deletion receipt below.
    if (lifetimes) await retirePageLifetimes(tx, lifetimes, {kind:"board", boardId:board.id});
    tx.delete(app.boards, input.boardId);
    tx.insert(app.boardDeletionReceipts, {
      boardId: input.boardId, actorId: input.actorId, requestId: input.requestId, timestamp: Date.now(),
    }, { id: input.boardId });
    return { result: { boardId: input.boardId, deleted: true as const, replayed: false }, changed: true };
  });

  try { if (write.value.changed) await write.wait({ timeoutMs: 10_000 }); }
  catch (error) {
    if (error instanceof WriteWaitTimeoutError) throw new CanvasPatchCommitUnknown(input.requestId, input.boardId);
    if (error instanceof PersistedWriteRejectedError && ["serialization_conflict", "transaction_conflict"].includes(error.code) && attempt<2)
      return deletePrivateBoard(db, input,attempt+1,lifetimes);
    throw error;
  }
  return write.value.result;
}
