import { schema as s, migration as m } from "jazz-tools";

export default m.defineMigration({
  createTables: {
    "boardDeletionReceipts": true,
  },
  fromHash: "59204f53a1a7",
  toHash: "4532d0868828",
  from: {},
  to: {
  "boardDeletionReceipts": s.table({
    "boardId": s.uuid(),
    "actorId": s.uuid(),
    "requestId": s.string(),
    "timestamp": s.float(),
  }, {

  }).indexOnly(["actorId","requestId"])
},
});
