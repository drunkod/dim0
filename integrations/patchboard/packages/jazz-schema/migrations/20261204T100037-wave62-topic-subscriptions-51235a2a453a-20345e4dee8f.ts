import { schema as s, migration as m } from "jazz-tools";

export default m.defineMigration({
  createTables: {
    "topicSubscriptions": true,
  },
  fromHash: "51235a2a453a",
  toHash: "20345e4dee8f",
  from: {},
  to: {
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
});
