import { schema as s, migration as m } from "jazz-tools";

export default m.defineMigration({
  createTables: {
    "accountPreferenceActivity": true,
    "accountPreferenceReceipts": true,
    "accountPreferences": true,
  },
  fromHash: "8f7de573a06a",
  toHash: "db54ed8fe934",
  from: {},
  to: {
  "accountPreferenceActivity": s.table({
    "accountId": s.uuid(),
    "requestId": s.string(),
    "occurredAtEpochMs": s.float(),
    "eventType": s.string(),
    "detail": s.json(),
  }, {

  }).indexOnly(["accountId","requestId"]),
  "accountPreferenceReceipts": s.table({
    "accountId": s.uuid(),
    "requestId": s.string(),
    "fingerprint": s.string(),
    "version": s.int(),
    "locale": s.string(),
    "changed": s.boolean(),
  }, {

  }).indexOnly(["accountId","requestId"]),
  "accountPreferences": s.table({
    "accountId": s.uuid(),
    "locale": s.string(),
    "version": s.int(),
    "updatedAtEpochMs": s.float(),
  }, {

  }).indexOnly(["accountId"])
},
});
