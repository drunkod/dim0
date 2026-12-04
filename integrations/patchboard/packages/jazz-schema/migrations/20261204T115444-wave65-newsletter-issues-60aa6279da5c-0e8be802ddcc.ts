import { schema as s, migration as m } from "jazz-tools";

export default m.defineMigration({
  createTables: {
    "newsletterIssueReceipts": true,
    "newsletterIssues": true,
  },
  fromHash: "60aa6279da5c",
  toHash: "0e8be802ddcc",
  from: {},
  to: {
  "newsletterIssueReceipts": s.table({
    "accountId": s.uuid(),
    "subscriptionId": s.string(),
    "issueId": s.string(),
    "requestId": s.string(),
    "fingerprint": s.string(),
    "committedVersion": s.int(),
    "deleted": s.boolean(),
  }, {

  }).indexOnly(["accountId","subscriptionId","issueId","requestId"]),
  "newsletterIssues": s.table({
    "accountId": s.uuid(),
    "subscriptionId": s.string(),
    "issueId": s.string(),
    "topicVersion": s.int(),
    "version": s.int(),
    "status": s.enum("pending", "ready", "failed", "deleted"),
    "article": s.string(),
    "sources": s.json(),
    "tracker": s.json(),
    "markedAsRead": s.boolean(),
    "failure": s.string(),
    "createdAtEpochMs": s.float(),
    "updatedAtEpochMs": s.float(),
  }, {

  }).indexOnly(["accountId","subscriptionId"])
},
});
