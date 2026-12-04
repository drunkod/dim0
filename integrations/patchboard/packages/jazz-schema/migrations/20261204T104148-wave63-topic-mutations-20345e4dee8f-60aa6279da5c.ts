import { schema as s, migration as m } from "jazz-tools";

export default m.defineMigration({
  createTables: {
    "topicSubscriptionReceipts": true,
  },
  migrate: {
    "topicSubscriptions": {
      "version": m.add.int({ default: 1 }),
      "deleted": m.add.boolean({ default: false }),
      "createFingerprint": m.add.string({ default: "" }),
    },
  },
  fromHash: "20345e4dee8f",
  toHash: "60aa6279da5c",
  from: {
  "topicSubscriptions": s.table({
    "accountId": s.uuid(),
    "subscriptionId": s.string(),
    "topic": s.string(),
    "rawDescription": s.string(),
    "createdAtEpochMs": s.float(),
    "updatedAtEpochMs": s.float(),
  }, {

  }).indexOnly(["accountId"])
},
  to: {
  "topicSubscriptionReceipts": s.table({
    "accountId": s.uuid(),
    "subscriptionId": s.string(),
    "requestId": s.string(),
    "fingerprint": s.string(),
    "committedVersion": s.int(),
    "deleted": s.boolean(),
  }, {

  }).indexOnly(["accountId","subscriptionId","requestId"]),
  "topicSubscriptions": s.table({
    "accountId": s.uuid(),
    "subscriptionId": s.string(),
    "topic": s.string(),
    "rawDescription": s.string(),
    "createdAtEpochMs": s.float(),
    "updatedAtEpochMs": s.float(),
    "version": s.int().default(1),
    "deleted": s.boolean().default(false),
    "createFingerprint": s.string().default(""),
  }, {

  }).indexOnly(["accountId"])
},
});
