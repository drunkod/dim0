import { schema as s, migration as m } from "jazz-tools";

export default m.defineMigration({
  createTables: {
    "assistantChatMessages": true,
    "assistantChatReceipts": true,
    "assistantChatThreads": true,
    "boardAdoptionReceipts": true,
    "canvasNoteRestoreReceipts": true,
    "canvasNoteRevisionHeads": true,
    "canvasNoteRevisions": true,
  },
  fromHash: "3f68e0c18bdb",
  toHash: "3950e31d6533",
  from: {},
  to: {
  "assistantChatMessages": s.table({
    "accountId": s.uuid(),
    "threadId": s.uuid(),
    "messageId": s.string(),
    "order": s.int(),
    "message": s.json(),
  }, {

  }).indexOnly(["accountId","threadId","order"]),
  "assistantChatReceipts": s.table({
    "accountId": s.uuid(),
    "threadId": s.uuid(),
    "requestId": s.string(),
    "fingerprint": s.string(),
    "committedVersion": s.int(),
  }, {

  }).indexOnly(["accountId","threadId","requestId"]),
  "assistantChatThreads": s.table({
    "accountId": s.uuid(),
    "scopeKey": s.string(),
    "label": s.string(),
    "version": s.int(),
    "nextOrder": s.int(),
    "createdAtEpochMs": s.float(),
    "updatedAtEpochMs": s.float(),
    "deleted": s.boolean(),
  }, {

  }).indexOnly(["accountId","scopeKey","deleted","updatedAtEpochMs"]),
  "boardAdoptionReceipts": s.table({
    "boardId": s.uuid(),
    "actorId": s.uuid(),
    "requestId": s.string(),
    "fingerprint": s.string(),
    "capturedSeq": s.int(),
    "entityCount": s.int(),
  }, {

  }).indexOnly(["boardId","actorId","requestId"]),
  "canvasNoteRestoreReceipts": s.table({
    "boardId": s.uuid(),
    "entityId": s.uuid(),
    "actorId": s.uuid(),
    "requestId": s.string(),
    "fingerprint": s.string(),
    "committedVersion": s.int(),
  }, {

  }).indexOnly(["boardId","entityId","actorId","requestId"]),
  "canvasNoteRevisionHeads": s.table({
    "boardId": s.uuid(),
    "entityId": s.uuid(),
    "lastVersion": s.int(),
    "nextSequence": s.int(),
    "deleted": s.boolean(),
  }, {

  }).indexOnly(["boardId","entityId"]),
  "canvasNoteRevisions": s.table({
    "boardId": s.uuid(),
    "entityId": s.uuid(),
    "sequence": s.int(),
    "snapshotVersion": s.int(),
    "snapshot": s.json(),
    "previousWriter": s.uuid(),
    "savedBy": s.uuid(),
    "consumed": s.boolean(),
  }, {

  }).indexOnly(["boardId","entityId","sequence"])
},
});
