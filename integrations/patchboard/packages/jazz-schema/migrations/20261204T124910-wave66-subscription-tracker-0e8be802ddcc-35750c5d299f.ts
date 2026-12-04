import { schema as s, migration as m } from "jazz-tools";

export default m.defineMigration({
  migrate: {
    "topicSubscriptions": {
      "trackerJson": m.add.string({ default: "" }),
    },
  },
  fromHash: "0e8be802ddcc",
  toHash: "35750c5d299f",
  from: {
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
  to: {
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
    "trackerJson": s.string().default(""),
  }, {

  }).indexOnly(["accountId"])
},
});
