import { schema as s, migration as m } from "jazz-tools";

export default m.defineMigration({
  createTables: {
    "historicalNoteRevisionImports": true,
  },
  fromHash: "2dde9ab807f1",
  toHash: "8a2d030366c3",
  from: {},
  to: {
  "historicalNoteRevisionImports": s.table({
    "boardId": s.uuid(),
    "entityId": s.uuid(),
    "actorId": s.uuid(),
    "planHash": s.string(),
    "requestHash": s.string(),
    "sourceHash": s.string(),
    "targetHash": s.string(),
    "targetVersion": s.int(),
    "targetWriter": s.uuid(),
    "revisionIds": s.json(),
    "provenance": s.json(),
    "state": s.enum("applied", "rolled_back"),
  }, {

  }).indexOnly(["boardId","entityId"])
},
});
