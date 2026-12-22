import { schema as s, migration as m } from "jazz-tools";

export default m.defineMigration({
  createTables: {
    "pageConfigLifetimes": true,
    "pagePersonalReceipts": true,
    "pagePersonalSettings": true,
  },
  fromHash: "8a2d030366c3",
  toHash: "c436b9696000",
  from: {},
  to: {
  "pageConfigLifetimes": s.table({
    "boardId": s.uuid(),
    "configEntityId": s.uuid(),
    "lifetimeId": s.uuid(),
    "active": s.boolean(),
  }, {

  }).indexOnly(["boardId","configEntityId"]),
  "pagePersonalReceipts": s.table({
    "accountId": s.uuid(),
    "boardId": s.uuid(),
    "pageId": s.string(),
    "membershipEpoch": s.uuid(),
    "lifetimeId": s.uuid(),
    "requestId": s.string(),
    "version": s.int(),
    "changed": s.boolean(),
    "fingerprint": s.string(),
  }, {

  }).indexOnly(["accountId","boardId","pageId","requestId"]),
  "pagePersonalSettings": s.table({
    "accountId": s.uuid(),
    "boardId": s.uuid(),
    "pageId": s.string(),
    "membershipEpoch": s.uuid(),
    "lifetimeId": s.uuid(),
    "version": s.int(),
    "hideOptionalDescription": s.boolean(),
    "meetingPlace": s.enum("normal", "first"),
  }, {

  }).indexOnly(["accountId","boardId","pageId"])
},
});
