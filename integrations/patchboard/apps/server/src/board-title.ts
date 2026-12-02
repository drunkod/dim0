import { createHash } from "node:crypto";
import { WriteWaitTimeoutError, type Db } from "jazz-tools";
import { CanvasPatchCommitUnknown } from "./canvas-versioned-patch.ts";
import { app } from "@patchboard/jazz-schema";
import { CanvasInvalid, CanvasPermissionDenied, checkAccess } from "./canvas-entity-service.ts";

export type BoardTitle = {
  board_id: string;
  title: string;
  version: number;
  origin: "default" | "user" | "auto";
};

export class BoardTitleConflict extends Error {
  constructor(readonly code: "STALE_STATE" | "REQUEST_ID_CONFLICT" | "RECEIPT_STALE" | "AUTO_TITLE_NOT_DEFAULT") {
    super(code);
    this.name = "BoardTitleConflict";
  }
}

type RenameBoardTitle = {
  boardId: string;
  title: string;
  expectedVersion: number;
  requestId: string;
  origin: "user" | "auto";
};

type TitleRow = { id: string; title: string; titleVersion?: number; titleOrigin?: BoardTitle["origin"] };

function publicTitle(boardId: string, row: TitleRow): BoardTitle {
  return {
    board_id: boardId,
    title: row.title,
    version: row.titleVersion ?? 1,
    origin: row.titleOrigin ?? "user",
  };
}

function deterministicReceiptId(boardId: string, actorId: string, requestId: string): string {
  const bytes = createHash("sha256")
    .update("dim0:board-title:v1\0").update(boardId).update("\0")
    .update(actorId).update("\0").update(requestId).digest();
  bytes[6] = (bytes[6]! & 0x0f) | 0x50;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = bytes.subarray(0, 16).toString("hex");
  return [hex.slice(0, 8), hex.slice(8, 12), hex.slice(12, 16), hex.slice(16, 20), hex.slice(20)].join("-");
}

/** Read an authorized board title with legacy rows projected as user supplied. */
export async function readBoardTitle(db: Db, boardId: string, actorId: string): Promise<BoardTitle> {
  const result = await db.serializableTransaction(async tx => {
    await checkAccess(tx, boardId, actorId, false);
    const board = await tx.one(app.boards.where({ id: boardId }));
    if (!board) throw new CanvasPermissionDenied();
    return publicTitle(boardId, board as TitleRow);
  });
  return result.value;
}

export function boardTitleOperationIdentity(actorId:string,input:RenameBoardTitle) {
  return {tool:"rename_board_title" as const,boardId:input.boardId,actorId,requestId:input.requestId,
    expectedVersion:input.expectedVersion,receiptId:deterministicReceiptId(input.boardId,actorId,input.requestId),
    fingerprint:createHash("sha256").update(JSON.stringify({title:input.title.trim(),expectedVersion:input.expectedVersion,origin:input.origin})).digest("hex")};
}

/** Rename with in-transaction authorization, CAS, and an idempotent private receipt. */
export async function renameBoardTitle(db: Db, actorId: string, input: RenameBoardTitle,options:{beforeWriteSubmit?:()=>void}={}): Promise<BoardTitle & { changed: boolean }> {
  const title = typeof input.title === "string" ? input.title.trim() : "";
  if (!title || title.length > 80 || !Number.isSafeInteger(input.expectedVersion) || input.expectedVersion < 1 ||
      !/^[a-zA-Z0-9_-]{1,128}$/.test(input.requestId) || !actorId || (input.origin!=="user" && input.origin!=="auto")) {
    throw new CanvasInvalid("Invalid board title request");
  }
  const {receiptId,fingerprint}=boardTitleOperationIdentity(actorId,input);
  options.beforeWriteSubmit?.();
  const write = await db.serializableTransaction(async tx => {
    await checkAccess(tx, input.boardId, actorId, true);
    options.beforeWriteSubmit?.();
    const board = await tx.one(app.boards.where({ id: input.boardId }));
    if (!board) throw new CanvasPermissionDenied();
    const row = board as TitleRow;
    const current = publicTitle(input.boardId, row);
    const prior = await tx.one(app.boardTitleReceipts.where({ id: receiptId }));
    if (prior) {
      if (prior.fingerprint !== fingerprint) throw new BoardTitleConflict("REQUEST_ID_CONFLICT");
      if (prior.titleVersion !== current.version || prior.title !== current.title || prior.titleOrigin !== current.origin)
        throw new BoardTitleConflict("RECEIPT_STALE");
      return { ...current, changed: prior.changed, hasWrite: false as const };
    }
    if (current.version !== input.expectedVersion) throw new BoardTitleConflict("STALE_STATE");
    if (input.origin === "auto" && (current.origin !== "default" || current.title !== "Untitled board"))
      throw new BoardTitleConflict("AUTO_TITLE_NOT_DEFAULT");
    const changed = current.title !== title || current.origin !== input.origin;
    const next = changed ? { ...current, title, version: current.version + 1, origin: input.origin } : current;
    options.beforeWriteSubmit?.();
    if (changed) tx.update(app.boards, row.id, { title, titleVersion: next.version, titleOrigin: next.origin });
    tx.insert(app.boardTitleReceipts, {
      boardId: input.boardId, actorId, requestId: input.requestId, fingerprint,
      title: next.title, titleVersion: next.version, titleOrigin: next.origin, changed,
    }, { id: receiptId });
    return { ...next, changed, hasWrite: true as const };
  });
  try { if (write.value.hasWrite) await write.wait({ timeoutMs: 10_000 }); }
  catch(error) { if(error instanceof WriteWaitTimeoutError)throw new CanvasPatchCommitUnknown(input.requestId,receiptId);throw error; }
  const { hasWrite: _hasWrite, ...result } = write.value;
  return result;
}
