import { schema as s, migration as m } from "jazz-tools";

export default m.defineMigration({
  createTables: {
    "pageConfigIncarnationEvidence": true,
  },
  fromHash: "cbd6196f1795",
  toHash: "52c0a4b33f61",
  from: {},
  to: {
  "pageConfigIncarnationEvidence": s.table({
    "authorityStoreId": s.string(),
    "boardId": s.uuid(),
    "pageId": s.string(),
    "configEntityId": s.uuid(),
    "incarnationId": s.uuid(),
    "lifetimeId": s.uuid(),
    "locatorKind": s.enum("root", "layer"),
    "layerId": s.string().optional(),
    "version": s.int(),
    "provenanceVersion": s.int(),
    "status": s.enum("active", "retired"),
    "provenanceStatus": s.enum("verified", "unconfirmed"),
  }, {

  }).indexOnly(["authorityStoreId","boardId","configEntityId","provenanceVersion"])
},
});
