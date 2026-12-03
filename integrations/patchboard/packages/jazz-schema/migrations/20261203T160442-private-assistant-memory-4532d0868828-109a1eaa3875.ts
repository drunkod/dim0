import { schema as s, migration as m } from "jazz-tools";

export default m.defineMigration({
  createTables: {
    "assistantMemoryBuckets": true,
    "assistantMemoryReceipts": true,
  },
  fromHash: "4532d0868828",
  toHash: "109a1eaa3875",
  from: {},
  to: {
  "assistantMemoryBuckets": s.table({
    "accountId": s.uuid(),
    "scopeKey": s.string(),
    "version": s.int(),
    "records": s.json(),
  }, {

  }).indexOnly(["accountId","scopeKey"]),
  "assistantMemoryReceipts": s.table({
    "accountId": s.uuid(),
    "scopeKey": s.string(),
    "requestId": s.string(),
    "fingerprint": s.string(),
    "committedVersion": s.int(),
    "recordId": s.uuid(),
  }, {

  }).indexOnly(["accountId","scopeKey","requestId"])
},
});
