import { schema as s } from "jazz-tools";
import { schema } from "./schema.ts";

/**
 * Private-room security boundary, separate from the disposable no-auth guest demo.
 * Browser clients are read-only: all identity, invitations, mutations and author
 * attribution go through authenticated, authorization-checked server commands.
 *
 * Never serve this schema through acceptDeviceAccounts. An unsigned Jazz identity
 * must not be able to read even the existence of a private board.
 */
const { definePermissions, exists, anyOf, allOf, session } = schema;
const mayRead = (boardId: s.Uuid) =>
  anyOf(
    exists.boards({ id: boardId, ownerId: session.user }),
    exists.boardMembers({ boardId, userId: session.user }),
  );

export const privatePermissions = definePermissions({
  // Schema ancestry only; workspace authority and metadata remain dormant.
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
  historicalNoteRevisionImports: { read: false, insert: false, update: false, delete: false },
  pageConfigLifetimes: { read: false, insert: false, update: false, delete: false },
  pageConfigIncarnationEvidence: { read: false, insert: false, update: false, delete: false },
  // Proposal-only private DSL entries. These preserve server-only denial.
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
    read: (board) => mayRead(board.id),
    insert: false,
    update: false,
    delete: false,
  },
  boardMembers: {
    read: (member) => mayRead(member.boardId),
    insert: false,
    update: false,
    delete: false,
  },
  boardInvites: { read: false, insert: false, update: false, delete: false },
  boardTitleReceipts: { read: false, insert: false, update: false, delete: false },
  boardDeletionReceipts: { read: false, insert: false, update: false, delete: false },
  boardMemberRoleReceipts: { read: false, insert: false, update: false, delete: false },
  shapes: {
    read: (shape) => mayRead(shape.boardId),
    insert: false,
    update: false,
    delete: false,
  },
  canvasEntities: {
    read: (entity) => allOf(mayRead(entity.boardId), {deleted:false}),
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
    read: (row) => mayRead(row.boardId),
    insert: false,
    update: false,
    delete: false,
  },
  mcpRequests: { read: false, insert: false, update: false, delete: false },
  tasks: { read: false, insert: false, update: false, delete: false },
  comments: { read: false, insert: false, update: false, delete: false },
  cursors: { read: false, insert: false, update: false, delete: false },
  proposals: { read: false, insert: false, update: false, delete: false },
  checkpoints: { read: false, insert: false, update: false, delete: false },
  agentRuns: { read: false, insert: false, update: false, delete: false },
});
