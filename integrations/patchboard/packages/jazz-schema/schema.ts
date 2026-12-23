import { schema as s } from "jazz-tools";

/**
 * Patchboard is a Jazz-only data model. A board owner may bootstrap a new board,
 * but only the owner can grant another person's membership. Agents are members
 * with a distinct "agent" role: they can submit proposals, never edit live cards.
 */
export const schema = s.defineSchema({
  boards: s.table(
    { title: s.string(), ownerId: s.uuid(), titleVersion: s.int().default(1), titleOrigin: s.enum("default", "user", "auto").default("user"), visibility: s.enum("private","public").default("private"), visibilityVersion: s.int().default(1), documentQuotaVersion: s.int().default(1) },
    {
      membersViaBoard: s.reverse("boardMembers", "board"),
      shapesViaBoard: s.reverse("shapes", "board"),
      tasksViaBoard: s.reverse("tasks", "board"),
      proposalsViaBoard: s.reverse("proposals", "board"),
      checkpointsViaBoard: s.reverse("checkpoints", "board"),
      cursorsViaBoard: s.reverse("cursors", "board"),
      invitesViaBoard: s.reverse("boardInvites", "board"),
      appletStatesViaBoard: s.reverse("appletStates", "board"),
    },
  ),
  /**
   * PR1 additive Teable Space equivalent. These rows only supply shadow
   * ancestry until a verified live policy rollout; old boards keep their
   * exact ownerId and native membership authorization.
   */
  workspaces: s.table({
    name: s.string(), createdBy: s.uuid(),
    state: s.enum("active", "disabled").default("active"),
  }),
  /**
   * Exactly one binding per legacy board, enforced by using boardId as the
   * binding row's deterministic primary ID in the server-only backfill.
   */
  boardWorkspaceBindings: s.table({
    boardId: s.uuid(), workspaceId: s.uuid(),
    version: s.int().default(1),
  }, {
    board: s.rel("boards", "boardId"),
    workspace: s.rel("workspaces", "workspaceId"),
  }).indexOnly(["boardId"]),
  workspaceMemberships: s.table({
    workspaceId: s.uuid(), actorId: s.uuid(),
    role: s.enum("owner", "creator", "editor", "commenter", "viewer"),
    state: s.enum("active", "disabled").default("active"),
    version: s.int().default(1),
    proof: s.enum("legacy_private_owner", "verified_better_auth"),
  }, {
    workspace: s.rel("workspaces", "workspaceId"),
  }).indexOnly(["workspaceId", "actorId"]),
  /**
   * No independently assignable Base Owner. Legacy agent/admin roles
   * remain ONLY in the old boardMembers table pending compatibility proof.
   */
  baseMemberships: s.table({
    workspaceId: s.uuid(), boardId: s.uuid(), actorId: s.uuid(),
    role: s.enum("creator", "editor", "commenter", "viewer"),
    state: s.enum("active", "disabled").default("active"),
    version: s.int().default(1),
    // Shadow lineage only. Old and independent Base rows lack this value and
    // MUST NOT be treated as current copies of legacy boardMembers.
    legacyMemberId: s.uuid().optional(),
  }, {
    workspace: s.rel("workspaces", "workspaceId"),
    board: s.rel("boards", "boardId"),
  }).indexOnly(["boardId", "actorId"]),
  /**
   * One serialized workspace owner-set CAS conflict point, not independent
   * owner membership writes. No external transfer API is enabled in PR1.
   */
  workspaceOwnerSets: s.table({
    workspaceId: s.uuid(), version: s.int(),
    ownerActorIds: s.json(),
  }, { workspace: s.rel("workspaces", "workspaceId") }).indexOnly(["workspaceId"]),
  workspaceAccountReceipts: s.table({
    workspaceId: s.uuid(), actorId: s.uuid(),
    operation: s.enum("legacy_backfill", "owner_transfer"),
    requestId: s.string(), fingerprint: s.string(),
    committedVersion: s.int(), result: s.json(),
  }, { workspace: s.rel("workspaces", "workspaceId") })
    .indexOnly(["workspaceId", "actorId", "requestId"]),
  /** Server-only versioned board title receipt, bound to verified actor. */
  boardTitleReceipts: s.table({
    boardId: s.uuid(), actorId: s.uuid(), requestId: s.string(), fingerprint: s.string(),
    title: s.string(), titleVersion: s.int(),
    titleOrigin: s.enum("default", "user", "auto"), changed: s.boolean(),
  }, { board: s.rel("boards", "boardId") }).indexOnly(["boardId", "actorId", "requestId"]),
  /** Immutable server-only tombstone. Its deterministic ID is the board UUID,
   * so no later adoption can reuse a deleted board identity.
   */
  boardDeletionReceipts: s.table({
    boardId: s.uuid(), actorId: s.uuid(), requestId: s.string(), timestamp: s.float(),
  }).indexOnly(["actorId", "requestId"]),
  /** Server-only fresh-account topic subscription metadata. Newsletter state is not fabricated. */
  topicSubscriptions:s.table({
    accountId:s.uuid(),subscriptionId:s.string(),topic:s.string(),rawDescription:s.string(),
    createdAtEpochMs:s.float(),updatedAtEpochMs:s.float(),
    version:s.int().default(1),deleted:s.boolean().default(false),createFingerprint:s.string().default(""),
    trackerJson:s.string().default(""),
  }).indexOnly(["accountId"]),
  /** Immutable edit/delete receipts; no copied topic text. */
  topicSubscriptionReceipts:s.table({
    accountId:s.uuid(),subscriptionId:s.string(),requestId:s.string(),fingerprint:s.string(),
    committedVersion:s.int(),deleted:s.boolean(),
  }).indexOnly(["accountId","subscriptionId","requestId"]),
  /** Server-only canonical newsletter lifecycle. Original issue IDs are
   * namespaced by authenticated account and original parent topic. */
  newsletterIssues:s.table({
    accountId:s.uuid(),subscriptionId:s.string(),issueId:s.string(),topicVersion:s.int(),version:s.int(),
    status:s.enum("pending","ready","failed","deleted"),article:s.string(),sources:s.json(),tracker:s.json(),
    markedAsRead:s.boolean(),failure:s.string(),createdAtEpochMs:s.float(),updatedAtEpochMs:s.float(),
  }).indexOnly(["accountId","subscriptionId"]),
  newsletterIssueReceipts:s.table({
    accountId:s.uuid(),subscriptionId:s.string(),issueId:s.string(),requestId:s.string(),fingerprint:s.string(),
    committedVersion:s.int(),deleted:s.boolean(),
  }).indexOnly(["accountId","subscriptionId","issueId","requestId"]),
  /** Server-only private assistant threads, adoption receipts and revision history. */
  assistantChatThreads: s.table({
    accountId:s.uuid(),scopeKey:s.string(),label:s.string(),version:s.int(),nextOrder:s.int(),
    createdAtEpochMs:s.float(),updatedAtEpochMs:s.float(),deleted:s.boolean(),attachedBoardId:s.string().default(""),
  }).indexOnly(["accountId","scopeKey","deleted","updatedAtEpochMs"]),
  assistantChatMessages: s.table({
    accountId:s.uuid(),threadId:s.uuid(),messageId:s.string(),order:s.int(),message:s.json(),
  }).indexOnly(["accountId","threadId","order"]),
  assistantChatReceipts: s.table({
    accountId:s.uuid(),threadId:s.uuid(),requestId:s.string(),fingerprint:s.string(),committedVersion:s.int(),
  }).indexOnly(["accountId","threadId","requestId"]),
  /** Account-private memory buckets, separate from shared board data. One
   * versioned row per account/scope serializes capacity and deduplication. */
  assistantMemoryBuckets: s.table({
    accountId:s.uuid(),scopeKey:s.string(),version:s.int(),records:s.json(),
  }).indexOnly(["accountId","scopeKey"]),
  /** Receipts contain only command digests/identity, never the fact text. */
  assistantMemoryReceipts: s.table({
    accountId:s.uuid(),scopeKey:s.string(),requestId:s.string(),fingerprint:s.string(),
    committedVersion:s.int(),recordId:s.uuid(),
  }).indexOnly(["accountId","scopeKey","requestId"]),
  boardAdoptionReceipts:s.table({
    boardId:s.uuid(),actorId:s.uuid(),requestId:s.string(),fingerprint:s.string(),capturedSeq:s.int(),entityCount:s.int(),
  }).indexOnly(["boardId","actorId","requestId"]),
  /** Server-only stopped-copy ledger. The entity storage ID is the primary
   * key. Retain source provenance and the reviewed receipt, never note text. */
  historicalNoteRevisionImports:s.table({
    boardId:s.uuid(),entityId:s.uuid(),actorId:s.uuid(),planHash:s.string(),requestHash:s.string(),
    sourceHash:s.string(),targetHash:s.string(),targetVersion:s.int(),targetWriter:s.uuid(),
    revisionIds:s.json(),provenance:s.json(),state:s.enum("applied","rolled_back"),
  }).indexOnly(["boardId","entityId"]),
  // Server-only generation of the canonical personal Page configuration. Plain IDs
  // intentionally keep this ledger independent of the live config entity's lifetime.
  pageConfigLifetimes: s.table({
    boardId: s.uuid(), configEntityId: s.uuid(), lifetimeId: s.uuid(), active: s.boolean(),
  }).indexOnly(["boardId", "configEntityId"]),
  // Dormant immutable Page incarnation evidence; legacy absence is not a root locator.
  pageConfigIncarnationEvidence: s.table({
    authorityStoreId: s.string(), boardId: s.uuid(), pageId: s.string(),
    configEntityId: s.uuid(), incarnationId: s.uuid(), lifetimeId: s.uuid(),
    locatorKind: s.enum("root", "layer"), layerId: s.string().optional(),
    version: s.int(), provenanceVersion: s.int(),
    status: s.enum("active", "retired"),
    provenanceStatus: s.enum("verified", "unconfirmed"),
  }).indexOnly(["authorityStoreId", "boardId", "configEntityId", "provenanceVersion"]),
  // PROPOSAL ONLY (L17M): additive server-only Page current-slot contract.
  // Do not generate or apply this proposal until the consolidated owner document
  // is accepted. Existing incarnation evidence remains observation/history and
  // is not a current-slot authority. No legacy row is written or backfilled.
  pageCurrentSlots: s.table({
    authorityStoreId: s.string(), boardId: s.uuid(), configEntityId: s.uuid(),
    slotRole: s.enum("page_config"), pageId: s.string(),
    // Separate lifetime row identity from logical Page/config identity.
    lifetimeRowId: s.uuid(), incarnationId: s.uuid(), lifetimeId: s.uuid(),
    locatorKind: s.enum("root", "layer"), layerId: s.string().optional(),
    currentStatus: s.enum("active", "retired"), version: s.int(),
    // Increases on every accepted adopt/retire/rebirth transition.
    transitionVersion: s.int(),
  }).indexOnly(["authorityStoreId", "boardId", "configEntityId", "slotRole"]),
  // Append-only receipts. Each row binds an exact predecessor and result;
  // first adoption has no predecessor, retirement has a terminal retired result,
  // and rebirth is a new lifetime row while retaining the same logical slot.
  pageCurrentSlotTransitions: s.table({
    authorityStoreId: s.string(), boardId: s.uuid(), configEntityId: s.uuid(),
    slotRole: s.enum("page_config"), pageId: s.string(),
    actorId: s.uuid(), role: s.string(), requestId: s.string(),
    operation: s.enum("adopt", "retire", "rebirth"),
    operationFingerprint: s.string(), priorFingerprint: s.string(),
    transitionVersion: s.int(), observedCanvasVersion: s.int(),
    priorPresent: s.boolean(), priorLifetimeRowId: s.uuid().optional(),
    priorIncarnationId: s.uuid().optional(), priorLifetimeId: s.uuid().optional(),
    priorLocatorKind: s.enum("root", "layer").optional(), priorLayerId: s.string().optional(),
    priorStatus: s.enum("active", "retired").optional(), priorVersion: s.int().optional(),
    resultLifetimeRowId: s.uuid(), resultIncarnationId: s.uuid(), resultLifetimeId: s.uuid(),
    resultLocatorKind: s.enum("root", "layer"), resultLayerId: s.string().optional(),
    resultStatus: s.enum("active", "retired"), resultVersion: s.int(),
    resultFingerprint: s.string(),
  }).indexOnly(["authorityStoreId", "boardId", "configEntityId", "slotRole", "actorId", "role", "requestId"]),
  // Private v2 payloads are bound to an explicit lifetime; never infer one for older rows.
  pagePersonalSettings: s.table({
    accountId: s.uuid(), boardId: s.uuid(), pageId: s.string(), membershipEpoch: s.uuid(),
    lifetimeId: s.uuid(), version: s.int(), hideOptionalDescription: s.boolean(),
    meetingPlace: s.enum("normal", "first"),
  }).indexOnly(["accountId", "boardId", "pageId"]),
  pagePersonalReceipts: s.table({
    accountId: s.uuid(), boardId: s.uuid(), pageId: s.string(), membershipEpoch: s.uuid(),
    lifetimeId: s.uuid(), requestId: s.string(), version: s.int(), changed: s.boolean(), fingerprint: s.string(),
  }).indexOnly(["accountId", "boardId", "pageId", "requestId"]),
  // Private attempt witness for one already reserved Page Save. Physical id is
  // its original lease UUID, never a business requestId. No inferred backfill.
  pagePersonalSaveAttempts: s.table({
    admissionId: s.uuid(), accountId: s.uuid(), boardId: s.uuid(), membershipEpoch: s.uuid(), lifetimeId: s.uuid(),
    grantId: s.string(), subjectId: s.string(), clientId: s.string(), resource: s.string(), authorityStoreId: s.string(),
    pageId: s.string(), layerId: s.string().optional(), requestId: s.string(), fingerprint: s.string(),
    grantVersion: s.int(), expectedVersion: s.int(), version: s.int(), openedAtMs: s.float(),
    changed: s.boolean(), businessReplay: s.boolean(),
  }).indexOnly(["admissionId"]),
  canvasNoteRevisionHeads:s.table({
    boardId:s.uuid(),entityId:s.uuid(),lastVersion:s.int(),nextSequence:s.int(),deleted:s.boolean(),
  }).indexOnly(["boardId","entityId"]),
  canvasNoteRevisions:s.table({
    boardId:s.uuid(),entityId:s.uuid(),sequence:s.int(),snapshotVersion:s.int(),snapshot:s.json(),
    previousWriter:s.uuid(),savedBy:s.uuid(),consumed:s.boolean(),
  }).indexOnly(["boardId","entityId","sequence"]),
  canvasNoteRestoreReceipts:s.table({
    boardId:s.uuid(),entityId:s.uuid(),actorId:s.uuid(),requestId:s.string(),fingerprint:s.string(),committedVersion:s.int(),
  }).indexOnly(["boardId","entityId","actorId","requestId"]),
  /** Server-only account plan snapshot; test-mode provider reconciliation is staged.
   * The same canonical account-keyed row serializes owned-board quota admission. */
  accountBillingStates: s.table({
    accountId:s.uuid(),plan:s.enum("free","basic","plus"),status:s.enum("active","trialing","past_due","canceled","incomplete"),
    cancelAtPeriodEnd:s.boolean().default(false),periodStartMs:s.float().optional(),periodEndMs:s.float().optional(),
    boardQuotaVersion:s.int().default(1),stripeRevision:s.int().default(0),
  }).indexOnly(["accountId"]),
  /** One canonical test Stripe customer/checkout reservation, never a secret. */
  accountStripeBindings:s.table({
    accountId:s.uuid(),customerId:s.string(),checkoutRequestId:s.string(),checkoutPlan:s.enum("basic","plus"),
    checkoutPriceId:s.string(),checkoutOrigin:s.string(),startedAtMs:s.float(),checkoutSessionId:s.string(),version:s.int(),
  }).indexOnly(["accountId","customerId"]),
  accountStripeCheckoutRetirements:s.table({
    accountId:s.uuid(),requestId:s.string(),customerId:s.string(),sessionId:s.string(),replacementRequestId:s.string(),replacementPlan:s.enum("basic","plus"),replacementPriceId:s.string(),replacementOrigin:s.string(),
  }).indexOnly(["accountId","requestId"]),
  accountStripeEvents:s.table({
    accountId:s.uuid(),eventId:s.string(),fingerprint:s.string(),stripeRevision:s.int(),
    plan:s.enum("free","basic","plus"),status:s.enum("active","trialing","past_due","canceled","incomplete"),
  }).indexOnly(["accountId","eventId"]),
  /** Server-only receipt for private-account cleanup, not identity erasure.
   * No PII/content copied; identity finalization is deliberately separate. */
  accountPrivateCleanupReceipts: s.table({
    accountId:s.uuid(),requestId:s.string(),completedAtEpochMs:s.float(),
    privateRowsRemoved:s.int(),relationshipsRemoved:s.int(),
  }).indexOnly(["accountId","requestId"]),
  accountPreferences: s.table({
    accountId:s.uuid(), locale:s.string(), version:s.int(), updatedAtEpochMs:s.float(),
  }).indexOnly(["accountId"]),
  accountPreferenceReceipts: s.table({
    accountId:s.uuid(), requestId:s.string(), fingerprint:s.string(),
    version:s.int(), locale:s.string(), changed:s.boolean(),
  }).indexOnly(["accountId","requestId"]),
  accountPreferenceActivity: s.table({
    accountId:s.uuid(), requestId:s.string(), occurredAtEpochMs:s.float(),
    eventType:s.string(), detail:s.json(),
  }).indexOnly(["accountId","requestId"]),
  boardMembers: s.table(
    {
      boardId: s.uuid(), userId: s.uuid(),
      role: s.enum("viewer", "editor", "admin", "agent"),
      // Native member-role CAS: existing rows migrate to version 1.
      roleVersion: s.int().default(1),
    },
    { board: s.rel("boards", "boardId") },
  ).indexOnly(["boardId", "userId"]),
  /**
   * Immutable server-only role mutation receipts + sanitized audit.
   * Single Jazz transaction must check current owner, role/expectedVersion,
   * update boardMembers and write this receipt. No email/mailbox PII.
   */
  boardMemberRoleReceipts: s.table(
    {
      boardId: s.uuid(), memberId: s.uuid(), actorId: s.uuid(),
      requestId: s.string(), fingerprint: s.string(),
      previousRole: s.enum("viewer", "editor"),
      assignedRole: s.enum("viewer", "editor"),
      membershipVersion: s.int(), changed: s.boolean(),
    },
    { board: s.rel("boards", "boardId") },
  ).indexOnly(["boardId", "actorId", "requestId"]),
  boardInvites: s.table(
    {
      boardId: s.uuid(),
      // The token field stores only SHA-256, never a reusable invitation secret.
      token: s.string(),
      role: s.enum("viewer", "editor"),
      singleUse: s.boolean().default(false),
      expiresAtEpochMs: s.float().optional(),
      intendedUserId: s.uuid().optional(),
    },
    { board: s.rel("boards", "boardId") },
  ).indexOnly(["boardId", "token"]),
  shapes: s.table(
    {
      boardId: s.uuid(),
      kind: s.enum("note", "rect"),
      text: s.string(),
      // Set only by the private server after validating account and board role.
      authorId: s.uuid().optional(),
      authorName: s.string().optional(),
      x: s.float(),
      y: s.float(),
      width: s.float(),
      height: s.float(),
      fill: s.string(),
      zIndex: s.int(),
    },
    { board: s.rel("boards", "boardId"), tasksViaShape: s.reverse("tasks", "shape") },
  ).indexOnly(["boardId", "zIndex"]),
  /**
   * Canonical Dim0 board entities. JSON preserves note, applet, document,
   * folder, code-sandbox and link payloads without a lossy SQL projection.
   * All writes go through the authenticated Jazz service, never browser CRUD.
   */
  canvasEntities: s.table(
    {
      boardId: s.uuid(),
      kind: s.enum("node", "link"),
      payload: s.json(),
      version: s.int(),
      updatedBy: s.uuid(),
      deleted: s.boolean().default(false),
    },
    { board: s.rel("boards", "boardId") },
  ).indexOnly(["boardId", "kind", "deleted"]),
  /**
   * ACC-051 canvas field-patch receipts/events are backend-only. The receipt
   * stores the committed vN snapshot for safe lost-response replay; the event
   * carries one sanitized attribution for each actual mutation. Both insert
   * in the SAME serializable Jazz transaction as the canvas entity update.
   */
  canvasPatchReceipts: s.table({
    boardId: s.uuid(), entityId: s.uuid(), actorId: s.uuid(),
    requestId: s.string(), fingerprint: s.string(),
    previousVersion: s.int(), committedVersion: s.int(),
    committedPayload: s.json(), eventId: s.uuid(),
  }, { board: s.rel("boards", "boardId") })
    .indexOnly(["boardId", "actorId", "requestId"]),
  canvasPatchEvents: s.table({
    boardId: s.uuid(), entityId: s.uuid(), actorId: s.uuid(),
    requestId: s.string(), receiptId: s.uuid(),
    previousVersion: s.int(), committedVersion: s.int(),
    field: s.enum("label.markdown","content.markdown"),
  }, { board: s.rel("boards", "boardId") })
    .indexOnly(["boardId", "entityId"]),
  /** Server-only reversible legacy note import ledger. Original shapes and
   * mcpRequests remain authoritative for compatibility consumers.
   * The ledger row ID is the original shape ID, not a new random identifier.
   */
  legacyCanvasNoteMigrations: s.table({
    boardId: s.uuid(), canvasId: s.uuid(), sourceHash: s.string(),
    sourceSnapshot: s.json(), sourceReceiptIds: s.json(),
    initialPayloadHash: s.string(), migratedBy: s.uuid(), migratedAt: s.string(),
    state: s.enum("imported", "rolled_back"), rolledBackBy: s.uuid().optional(),
  }, { board: s.rel("boards", "boardId") }).indexOnly(["boardId", "canvasId"]),
  /** Server-owned extracted text. The row ID is the canonical canvas document ID;
   * content revision is independent of geometry/version-only changes.
   */
  // Immutable, content-addressed image bytes are readable only through the
  // authorized board route, never through an unscoped Jazz client.
  canvasAssets: s.table({
    boardId:s.uuid(), sha256:s.string(), mime:s.enum("image/png","image/jpeg"),
    byteLength:s.int(), chunkCount:s.int(), createdBy:s.uuid(),
  }, {board:s.rel("boards","boardId")}).indexOnly(["boardId"]),
  canvasAssetChunks: s.table({
    boardId:s.uuid(), assetId:s.uuid(), part:s.int(), data:s.string(),
  }, {board:s.rel("boards","boardId"),asset:s.rel("canvasAssets","assetId")}).indexOnly(["boardId","assetId","part"]),
  // Private prototype analyzer results: server-only, independent of image assets.
  portableAnalyzerRuns: s.table({
    boardId:s.uuid(), actorId:s.uuid(), requestId:s.string(), executionId:s.uuid(),
    mode:s.enum("demo","run"), status:s.enum("completed"), fingerprint:s.string(),
    analyzerVersion:s.string(), analyzerSha256:s.string(), sourceCommit:s.string(),
    preparedFixtureId:s.string().optional(), preparedVersion:s.int().optional(), preparedManifestSha256:s.string().optional(),
  }, {board:s.rel("boards","boardId")}).indexOnly(["boardId","actorId","requestId"]),
  portableAnalyzerArtifacts: s.table({
    boardId:s.uuid(), runId:s.uuid(), filename:s.enum("impact.json","impact-report.html","impact-details.json"),
    mime:s.enum("application/json","text/html"), sha256:s.string(), byteLength:s.int(), chunkCount:s.int(),
  }, {board:s.rel("boards","boardId"),run:s.rel("portableAnalyzerRuns","runId")}).indexOnly(["boardId","runId"]),
  portableAnalyzerChunks: s.table({
    boardId:s.uuid(), artifactId:s.uuid(), part:s.int(), data:s.string(),
  }, {board:s.rel("boards","boardId"),artifact:s.rel("portableAnalyzerArtifacts","artifactId")}).indexOnly(["boardId","artifactId","part"]),
  canvasDocumentTexts: s.table({
    boardId: s.uuid(), version: s.int(), pages: s.int(),
    chunks: s.json(), updatedBy: s.uuid(),
  }, { board: s.rel("boards", "boardId") }).indexOnly(["boardId"]),
  /** Server-only receipt for atomic multi-entity canvas mutations. */
  canvasBatchReceipts: s.table({
    boardId: s.uuid(), actorId: s.uuid(), requestId: s.string(),
    operation: s.string(), fingerprint: s.string(), committedEntities: s.json(),
  }, { board: s.rel("boards", "boardId") }).indexOnly(["boardId", "actorId", "requestId"]),
  /**
   * QA-gated first TYPED relational-record vertical slice. Separate from
   * Dim0 Canvas JSON and its receipt namespace. All five tables are backend-
   * owned, never raw browser Jazz CRUD. No inherited live write activation.
   */
  typedDatasets: s.table({
    boardId: s.uuid(), name: s.string(), schemaVersion: s.int(),
    state: s.enum("active","read_only").default("active"),
  }, {board:s.rel("boards","boardId")}).indexOnly(["boardId"]),
  /** Owner-only, durable QA catalog creation: receipt/event and three IDs
   * commit in the same Jazz transaction. No browser Jazz CRUD. */
  typedCatalogReceipts:s.table({
    boardId:s.uuid(),actorId:s.uuid(),requestId:s.string(),
    fingerprint:s.string(),datasetId:s.uuid(),fieldId:s.uuid(),
    viewId:s.uuid(),eventId:s.uuid(),
  },{board:s.rel("boards","boardId")})
    .indexOnly(["boardId","actorId","requestId"]),
  typedCatalogEvents:s.table({
    boardId:s.uuid(),actorId:s.uuid(),requestId:s.string(),
    receiptId:s.uuid(),datasetId:s.uuid(),fieldId:s.uuid(),viewId:s.uuid(),
  },{board:s.rel("boards","boardId")})
    .indexOnly(["boardId","datasetId"]),
  /** One canonical server-defined read-only projection per saved view. */
  typedViews: s.table({
    boardId:s.uuid(),datasetId:s.uuid(),name:s.string(),
    kind:s.enum("grid"),definitionVersion:s.int(),
    allowedFieldIds:s.json(),filter:s.json(),sort:s.json(),
  },{
    board:s.rel("boards","boardId"),
    dataset:s.rel("typedDatasets","datasetId"),
  }).indexOnly(["boardId","datasetId"]),
  typedFields: s.table({
    boardId: s.uuid(), datasetId: s.uuid(), name: s.string(),
    kind: s.enum("text","computed"),
    primary:s.boolean().optional(),
    computeFromFieldId: s.uuid().optional(),
  }, {
    board:s.rel("boards","boardId"),
    dataset:s.rel("typedDatasets","datasetId"),
  }).indexOnly(["datasetId"]),
  typedRecords: s.table({
    boardId: s.uuid(), datasetId: s.uuid(),
    cells: s.json(), version:s.int(), updatedBy:s.uuid(),
  }, {
    board:s.rel("boards","boardId"),
    dataset:s.rel("typedDatasets","datasetId"),
  }).indexOnly(["datasetId"]),
  typedPatchReceipts: s.table({
    boardId:s.uuid(), datasetId:s.uuid(), recordId:s.uuid(),
    actorId:s.uuid(), requestId:s.string(), fingerprint:s.string(),
    schemaVersion:s.int(), previousVersion:s.int(), committedVersion:s.int(),
    committedCells:s.json(), eventId:s.uuid(),
  }, {
    board:s.rel("boards","boardId"),
    dataset:s.rel("typedDatasets","datasetId"),
  }).indexOnly(["boardId","actorId","requestId"]),
  typedPatchEvents: s.table({
    boardId:s.uuid(), datasetId:s.uuid(), recordId:s.uuid(),
    actorId:s.uuid(), requestId:s.string(), receiptId:s.uuid(),
    previousVersion:s.int(), committedVersion:s.int(),
    fieldIds:s.json(),
  }, {
    board:s.rel("boards","boardId"),
    dataset:s.rel("typedDatasets","datasetId"),
  }).indexOnly(["boardId","recordId"]),
  /** Per-applet shared runtime state, separate from versioned Canvas geometry.
   * Serializability and optimistic CAS prevent lost counter updates. */
  appletStates: s.table(
    { boardId: s.uuid(), noteId: s.uuid(), value: s.json(),
      version: s.int(), updatedBy: s.uuid() },
    { board: s.rel("boards", "boardId") },
  ).indexOnly(["boardId", "noteId"]),
  /** Backend-only idempotency receipt, committed atomically with the note. */
  mcpRequests: s.table(
    { boardId: s.uuid(), requestId: s.string(), textHash: s.string(), noteId: s.uuid() },
    { board: s.rel("boards", "boardId") },
  ).indexOnly(["boardId", "requestId"]),
  tasks: s.table(
    {
      boardId: s.uuid(),
      shapeId: s.uuid().optional(),
      title: s.string(),
      notes: s.string().optional(),
      status: s.enum("todo", "doing", "review", "done"),
      rank: s.float(),
      assigneeId: s.uuid().optional(),
    },
    { board: s.rel("boards", "boardId"), shape: s.rel("shapes", "shapeId"), commentsViaTask: s.reverse("comments", "task") },
  ).indexOnly(["boardId", "status", "rank"]),
  comments: s.table(
    { taskId: s.uuid(), authorId: s.uuid(), body: s.string() },
    { task: s.rel("tasks", "taskId") },
  ).indexOnly(["taskId"]),
  cursors: s.table(
    { boardId: s.uuid(), userId: s.uuid(), name: s.string(), x: s.float(), y: s.float(), active: s.boolean().default(false) },
    { board: s.rel("boards", "boardId") },
  ).indexOnly(["boardId", "userId"]),
  proposals: s.table(
    {
      boardId: s.uuid(),
      proposerId: s.uuid(),
      targetId: s.uuid().optional(),
      operation: s.enum("create_note", "move_shape", "create_task"),
      payload: s.json(),
      status: s.enum("pending", "approved", "rejected"),
      reviewedBy: s.uuid().optional(),
    },
    { board: s.rel("boards", "boardId") },
  ).indexOnly(["boardId", "status"]),
  checkpoints: s.table(
    { boardId: s.uuid(), label: s.string(), snapshot: s.json() },
    { board: s.rel("boards", "boardId") },
  ).indexOnly(["boardId"]),
  agentRuns: s.table(
    {
      boardId: s.uuid(), agentId: s.uuid(), action: s.string(),
      status: s.enum("running", "complete", "failed"),
      input: s.json(), result: s.json().optional(),
    },
    { board: s.rel("boards", "boardId") },
  ).indexOnly(["boardId"]),
});

const { definePermissions, exists, anyOf, allOf, allowedTo, session } = schema;

const owned = (boardId: s.Uuid) => exists.boards({ id: boardId, ownerId: session.user });
const member = (boardId: s.Uuid) => anyOf(
  owned(boardId),
  exists.boardMembers({ boardId, userId: session.user }),
);
const editor = (boardId: s.Uuid) => anyOf(
  owned(boardId),
  exists.boardMembers({ boardId, userId: session.user, role: ["editor", "admin"] }),
);
const agentOrEditor = (boardId: s.Uuid) => anyOf(
  editor(boardId),
  exists.boardMembers({ boardId, userId: session.user, role: "agent" }),
);

export const permissions = definePermissions({
  // Guest/demo clients NEVER see or write private account or Space ancestry.
  workspaces: { read: false, insert: false, update: false, delete: false },
  boardWorkspaceBindings: { read: false, insert: false, update: false, delete: false },
  workspaceMemberships: { read: false, insert: false, update: false, delete: false },
  baseMemberships: { read: false, insert: false, update: false, delete: false },
  workspaceOwnerSets: { read: false, insert: false, update: false, delete: false },
  workspaceAccountReceipts: { read: false, insert: false, update: false, delete: false },
  topicSubscriptions: { read: false, insert: false, update: false, delete: false },
  topicSubscriptionReceipts: { read: false, insert: false, update: false, delete: false },
  newsletterIssues: { read: false, insert: false, update: false, delete: false },
  newsletterIssueReceipts: { read: false, insert: false, update: false, delete: false },
  assistantChatThreads: { read: false, insert: false, update: false, delete: false },
  assistantChatMessages: { read: false, insert: false, update: false, delete: false },
  assistantChatReceipts: { read: false, insert: false, update: false, delete: false },
  assistantMemoryBuckets: { read: false, insert: false, update: false, delete: false },
  assistantMemoryReceipts: { read: false, insert: false, update: false, delete: false },
  boardAdoptionReceipts: { read: false, insert: false, update: false, delete: false },
  boardDeletionReceipts: { read: false, insert: false, update: false, delete: false },
  historicalNoteRevisionImports: { read: false, insert: false, update: false, delete: false },
  pageConfigLifetimes: { read: false, insert: false, update: false, delete: false },
  pageConfigIncarnationEvidence: { read: false, insert: false, update: false, delete: false },
  // Proposal ACL: deny all ordinary client operations; keep existing entries unchanged.
  pageCurrentSlots: { read: false, insert: false, update: false, delete: false },
  pageCurrentSlotTransitions: { read: false, insert: false, update: false, delete: false },
  pagePersonalSettings: { read: false, insert: false, update: false, delete: false },
  pagePersonalSaveAttempts: { read: false, insert: false, update: false, delete: false },
  pagePersonalReceipts: { read: false, insert: false, update: false, delete: false },
  canvasNoteRevisionHeads: { read: false, insert: false, update: false, delete: false },
  canvasNoteRevisions: { read: false, insert: false, update: false, delete: false },
  canvasNoteRestoreReceipts: { read: false, insert: false, update: false, delete: false },
  accountBillingStates: { read: false, insert: false, update: false, delete: false },
  accountStripeBindings: { read: false, insert: false, update: false, delete: false },
  accountStripeCheckoutRetirements: { read: false, insert: false, update: false, delete: false },
  accountStripeEvents: { read: false, insert: false, update: false, delete: false },
  accountPrivateCleanupReceipts: { read: false, insert: false, update: false, delete: false },
  accountPreferences: { read: false, insert: false, update: false, delete: false },
  accountPreferenceReceipts: { read: false, insert: false, update: false, delete: false },
  accountPreferenceActivity: { read: false, insert: false, update: false, delete: false },
  boards: {
    read: true,
    insert: { ownerId: session.user },
    update: { ownerId: session.user },
    delete: { ownerId: session.user },
  },
  boardMembers: {
    read: (row) => member(row.boardId),
    insert: (row) => owned(row.boardId),
    update: (row) => owned(row.boardId),
    delete: (row) => owned(row.boardId),
  },
  boardInvites: {
    read: (row) => owned(row.boardId),
    insert: (row) => owned(row.boardId),
    update: false,
    delete: (row) => owned(row.boardId),
  },
  boardTitleReceipts: { read: false, insert: false, update: false, delete: false },
  boardMemberRoleReceipts: {
    read: false, insert: false, update: false, delete: false,
  },
  shapes: {
    read: true,
    insert: true,
    update: true,
    delete: true,
  },
  canvasEntities: {
    read: (row) => allOf(member(row.boardId), {deleted:false}),
    insert: false,
    update: false,
    delete: false,
  },
  canvasPatchReceipts: { read: false, insert: false, update: false, delete: false },
  canvasPatchEvents: { read: false, insert: false, update: false, delete: false },
  canvasBatchReceipts: { read: false, insert: false, update: false, delete: false },
  canvasAssets: { read: false, insert: false, update: false, delete: false },
  portableAnalyzerRuns: { read: false, insert: false, update: false, delete: false },
  portableAnalyzerArtifacts: { read: false, insert: false, update: false, delete: false },
  portableAnalyzerChunks: { read: false, insert: false, update: false, delete: false },
  canvasAssetChunks: { read: false, insert: false, update: false, delete: false },
  canvasDocumentTexts: { read: false, insert: false, update: false, delete: false },
  legacyCanvasNoteMigrations: { read: false, insert: false, update: false, delete: false },
  typedCatalogReceipts: { read: false, insert: false, update: false, delete: false },
  typedCatalogEvents: { read: false, insert: false, update: false, delete: false },
  typedDatasets: { read: false, insert: false, update: false, delete: false },
  typedViews: { read: false, insert: false, update: false, delete: false },
  typedFields: { read: false, insert: false, update: false, delete: false },
  typedRecords: { read: false, insert: false, update: false, delete: false },
  typedPatchReceipts: { read: false, insert: false, update: false, delete: false },
  typedPatchEvents: { read: false, insert: false, update: false, delete: false },
  appletStates: {
    read: (row) => member(row.boardId),
    insert: false,
    update: false,
    delete: false,
  },
  mcpRequests: {
    // Only the trusted backend can inspect or create receipts.
    read: false,
    insert: false,
    update: false,
    delete: false,
  },
  tasks: {
    read: (row) => member(row.boardId),
    insert: (row) => editor(row.boardId),
    update: (row) => editor(row.boardId),
    delete: (row) => editor(row.boardId),
  },
  comments: {
    read: (row) => allowedTo.read(row.task),
    insert: (row) => allOf(allowedTo.read(row.task), { authorId: session.user }),
    update: false,
    delete: (row) => allowedTo.update(row.task),
  },
  cursors: {
    read: (row) => member(row.boardId),
    insert: (row) => allOf(member(row.boardId), { userId: session.user }),
    update: (row) => allOf(member(row.boardId), { userId: session.user }),
    delete: (row) => allOf(member(row.boardId), { userId: session.user }),
  },
  proposals: {
    read: (row) => member(row.boardId),
    insert: (row) => allOf(agentOrEditor(row.boardId), { proposerId: session.user }),
    update: (row) => editor(row.boardId),
    delete: (row) => owned(row.boardId),
  },
  checkpoints: {
    read: (row) => member(row.boardId),
    insert: (row) => owned(row.boardId),
    update: false,
    delete: false,
  },
  agentRuns: {
    read: (row) => member(row.boardId),
    insert: (row) => allOf(agentOrEditor(row.boardId), { agentId: session.user }),
    update: (row) => allOf(agentOrEditor(row.boardId), { agentId: session.user }),
    delete: false,
  },
});
