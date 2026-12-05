import { schema as s, migration as m } from "jazz-tools";

export default m.defineMigration({
  createTables: {
    "accountBillingStates": true,
    "accountPrivateCleanupReceipts": true,
  },
  fromHash: "35750c5d299f",
  toHash: "49bd1b887e6e",
  from: {},
  to: {
  "accountBillingStates": s.table({
    "accountId": s.uuid(),
    "plan": s.enum("free", "basic", "plus"),
    "status": s.enum("active", "trialing", "past_due", "canceled", "incomplete"),
    "cancelAtPeriodEnd": s.boolean().default(false),
    "periodStartMs": s.float().optional(),
    "periodEndMs": s.float().optional(),
    "boardQuotaVersion": s.int().default(1),
  }, {

  }).indexOnly(["accountId"]),
  "accountPrivateCleanupReceipts": s.table({
    "accountId": s.uuid(),
    "requestId": s.string(),
    "completedAtEpochMs": s.float(),
    "privateRowsRemoved": s.int(),
    "relationshipsRemoved": s.int(),
  }, {

  }).indexOnly(["accountId","requestId"])
},
});
