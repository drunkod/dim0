import { schema as s, migration as m } from "jazz-tools";

export default m.defineMigration({
  createTables: {
    "pagePersonalSaveAttempts": true,
  },
  fromHash: "c436b9696000",
  toHash: "cbd6196f1795",
  from: {},
  to: {
  "pagePersonalSaveAttempts": s.table({
    "admissionId": s.uuid(),
    "accountId": s.uuid(),
    "boardId": s.uuid(),
    "membershipEpoch": s.uuid(),
    "lifetimeId": s.uuid(),
    "grantId": s.string(),
    "subjectId": s.string(),
    "clientId": s.string(),
    "resource": s.string(),
    "authorityStoreId": s.string(),
    "pageId": s.string(),
    "layerId": s.string().optional(),
    "requestId": s.string(),
    "fingerprint": s.string(),
    "grantVersion": s.int(),
    "expectedVersion": s.int(),
    "version": s.int(),
    "openedAtMs": s.float(),
    "changed": s.boolean(),
    "businessReplay": s.boolean(),
  }, {

  }).indexOnly(["admissionId"])
},
});
