import { schema as s, migration as m } from "jazz-tools";

export default m.defineMigration({
  createTables: {
    "accountStripeCheckoutRetirements": true,
  },
  migrate: {
    "boards": {
      "documentQuotaVersion": m.add.int({ default: 1 }),
    },
  },
  fromHash: "472f18ac7b89",
  toHash: "86481dd14762",
  from: {
  "appletStates": s.table({
    "boardId": s.uuid(),
    "noteId": s.uuid(),
    "value": s.json(),
    "version": s.int(),
    "updatedBy": s.uuid(),
  }, {
    "board": s.rel("boards", "boardId"),
  }).indexOnly(["boardId","noteId"]),
  "boardInvites": s.table({
    "boardId": s.uuid(),
    "token": s.string(),
    "role": s.enum("viewer", "editor"),
    "singleUse": s.boolean().default(false),
    "expiresAtEpochMs": s.float().optional(),
    "intendedUserId": s.uuid().optional(),
  }, {
    "board": s.rel("boards", "boardId"),
  }).indexOnly(["boardId","token"]),
  "boardMembers": s.table({
    "boardId": s.uuid(),
    "userId": s.uuid(),
    "role": s.enum("viewer", "editor", "admin", "agent"),
    "roleVersion": s.int().default(1),
  }, {
    "board": s.rel("boards", "boardId"),
  }).indexOnly(["boardId","userId"]),
  "boards": s.table({
    "title": s.string(),
    "ownerId": s.uuid(),
    "titleVersion": s.int().default(1),
    "titleOrigin": s.enum("default", "user", "auto").default("user"),
    "visibility": s.enum("private", "public").default("private"),
    "visibilityVersion": s.int().default(1),
  }, {
    "membersViaBoard": s.reverse("boardMembers", "board"),
    "shapesViaBoard": s.reverse("shapes", "board"),
    "tasksViaBoard": s.reverse("tasks", "board"),
    "proposalsViaBoard": s.reverse("proposals", "board"),
    "checkpointsViaBoard": s.reverse("checkpoints", "board"),
    "cursorsViaBoard": s.reverse("cursors", "board"),
    "invitesViaBoard": s.reverse("boardInvites", "board"),
    "appletStatesViaBoard": s.reverse("appletStates", "board"),
  }),
  "checkpoints": s.table({
    "boardId": s.uuid(),
    "label": s.string(),
    "snapshot": s.json(),
  }, {
    "board": s.rel("boards", "boardId"),
  }).indexOnly(["boardId"]),
  "comments": s.table({
    "taskId": s.uuid(),
    "authorId": s.uuid(),
    "body": s.string(),
  }, {
    "task": s.rel("tasks", "taskId"),
  }).indexOnly(["taskId"]),
  "cursors": s.table({
    "boardId": s.uuid(),
    "userId": s.uuid(),
    "name": s.string(),
    "x": s.float(),
    "y": s.float(),
    "active": s.boolean().default(false),
  }, {
    "board": s.rel("boards", "boardId"),
  }).indexOnly(["boardId","userId"]),
  "proposals": s.table({
    "boardId": s.uuid(),
    "proposerId": s.uuid(),
    "targetId": s.uuid().optional(),
    "operation": s.enum("create_note", "move_shape", "create_task"),
    "payload": s.json(),
    "status": s.enum("pending", "approved", "rejected"),
    "reviewedBy": s.uuid().optional(),
  }, {
    "board": s.rel("boards", "boardId"),
  }).indexOnly(["boardId","status"]),
  "shapes": s.table({
    "boardId": s.uuid(),
    "kind": s.enum("note", "rect"),
    "text": s.string(),
    "authorId": s.uuid().optional(),
    "authorName": s.string().optional(),
    "x": s.float(),
    "y": s.float(),
    "width": s.float(),
    "height": s.float(),
    "fill": s.string(),
    "zIndex": s.int(),
  }, {
    "board": s.rel("boards", "boardId"),
    "tasksViaShape": s.reverse("tasks", "shape"),
  }).indexOnly(["boardId","zIndex"]),
  "tasks": s.table({
    "boardId": s.uuid(),
    "shapeId": s.uuid().optional(),
    "title": s.string(),
    "notes": s.string().optional(),
    "status": s.enum("todo", "doing", "review", "done"),
    "rank": s.float(),
    "assigneeId": s.uuid().optional(),
  }, {
    "board": s.rel("boards", "boardId"),
    "shape": s.rel("shapes", "shapeId"),
    "commentsViaTask": s.reverse("comments", "task"),
  }).indexOnly(["boardId","status","rank"])
},
  to: {
  "accountStripeCheckoutRetirements": s.table({
    "accountId": s.uuid(),
    "requestId": s.string(),
    "customerId": s.string(),
    "sessionId": s.string(),
    "replacementRequestId": s.string(),
    "replacementPlan": s.enum("basic", "plus"),
    "replacementPriceId": s.string(),
    "replacementOrigin": s.string(),
  }, {

  }).indexOnly(["accountId","requestId"]),
  "appletStates": s.table({
    "boardId": s.uuid(),
    "noteId": s.uuid(),
    "value": s.json(),
    "version": s.int(),
    "updatedBy": s.uuid(),
  }, {
    "board": s.rel("boards", "boardId"),
  }).indexOnly(["boardId","noteId"]),
  "boardInvites": s.table({
    "boardId": s.uuid(),
    "token": s.string(),
    "role": s.enum("viewer", "editor"),
    "singleUse": s.boolean().default(false),
    "expiresAtEpochMs": s.float().optional(),
    "intendedUserId": s.uuid().optional(),
  }, {
    "board": s.rel("boards", "boardId"),
  }).indexOnly(["boardId","token"]),
  "boardMembers": s.table({
    "boardId": s.uuid(),
    "userId": s.uuid(),
    "role": s.enum("viewer", "editor", "admin", "agent"),
    "roleVersion": s.int().default(1),
  }, {
    "board": s.rel("boards", "boardId"),
  }).indexOnly(["boardId","userId"]),
  "boards": s.table({
    "title": s.string(),
    "ownerId": s.uuid(),
    "titleVersion": s.int().default(1),
    "titleOrigin": s.enum("default", "user", "auto").default("user"),
    "visibility": s.enum("private", "public").default("private"),
    "visibilityVersion": s.int().default(1),
    "documentQuotaVersion": s.int().default(1),
  }, {
    "membersViaBoard": s.reverse("boardMembers", "board"),
    "shapesViaBoard": s.reverse("shapes", "board"),
    "tasksViaBoard": s.reverse("tasks", "board"),
    "proposalsViaBoard": s.reverse("proposals", "board"),
    "checkpointsViaBoard": s.reverse("checkpoints", "board"),
    "cursorsViaBoard": s.reverse("cursors", "board"),
    "invitesViaBoard": s.reverse("boardInvites", "board"),
    "appletStatesViaBoard": s.reverse("appletStates", "board"),
  }),
  "checkpoints": s.table({
    "boardId": s.uuid(),
    "label": s.string(),
    "snapshot": s.json(),
  }, {
    "board": s.rel("boards", "boardId"),
  }).indexOnly(["boardId"]),
  "comments": s.table({
    "taskId": s.uuid(),
    "authorId": s.uuid(),
    "body": s.string(),
  }, {
    "task": s.rel("tasks", "taskId"),
  }).indexOnly(["taskId"]),
  "cursors": s.table({
    "boardId": s.uuid(),
    "userId": s.uuid(),
    "name": s.string(),
    "x": s.float(),
    "y": s.float(),
    "active": s.boolean().default(false),
  }, {
    "board": s.rel("boards", "boardId"),
  }).indexOnly(["boardId","userId"]),
  "proposals": s.table({
    "boardId": s.uuid(),
    "proposerId": s.uuid(),
    "targetId": s.uuid().optional(),
    "operation": s.enum("create_note", "move_shape", "create_task"),
    "payload": s.json(),
    "status": s.enum("pending", "approved", "rejected"),
    "reviewedBy": s.uuid().optional(),
  }, {
    "board": s.rel("boards", "boardId"),
  }).indexOnly(["boardId","status"]),
  "shapes": s.table({
    "boardId": s.uuid(),
    "kind": s.enum("note", "rect"),
    "text": s.string(),
    "authorId": s.uuid().optional(),
    "authorName": s.string().optional(),
    "x": s.float(),
    "y": s.float(),
    "width": s.float(),
    "height": s.float(),
    "fill": s.string(),
    "zIndex": s.int(),
  }, {
    "board": s.rel("boards", "boardId"),
    "tasksViaShape": s.reverse("tasks", "shape"),
  }).indexOnly(["boardId","zIndex"]),
  "tasks": s.table({
    "boardId": s.uuid(),
    "shapeId": s.uuid().optional(),
    "title": s.string(),
    "notes": s.string().optional(),
    "status": s.enum("todo", "doing", "review", "done"),
    "rank": s.float(),
    "assigneeId": s.uuid().optional(),
  }, {
    "board": s.rel("boards", "boardId"),
    "shape": s.rel("shapes", "shapeId"),
    "commentsViaTask": s.reverse("comments", "task"),
  }).indexOnly(["boardId","status","rank"])
},
});
