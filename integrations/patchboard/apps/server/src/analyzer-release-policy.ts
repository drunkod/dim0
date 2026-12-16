/** Unmounted decisions for the synthetic release design. Snapshots must come from
 * a trusted canonical adapter, never request JSON or browser role claims. */
export type AnalyzerScope = Readonly<{
  actorId: string;
  tenantId: string;
  boardId: string;
  privateBoard: boolean;
  role: 'owner' | 'editor' | 'viewer' | null;
}>;

export type AnalyzerSource = Readonly<{
  tenantId: string;
  boardId: string;
  sourceId: string;
  revision: string;
  visibleToAllBoardReaders: boolean;
}>;

export type AnalyzerConfirmation = Readonly<{
  actorId: string;
  tenantId: string;
  boardId: string;
  sourceId: string;
  revision: string;
  requestId: string;
  mode: 'fixed';
}>;
export type AnalyzerAdmission = AnalyzerConfirmation;

const keys = ['actorId', 'tenantId', 'boardId', 'sourceId', 'revision', 'requestId'] as const;
function sameBoard(scope: AnalyzerScope, target: { tenantId: string; boardId: string }): boolean {
  return scope.privateBoard === true && !!scope.actorId && !!scope.tenantId && !!scope.boardId
    && scope.tenantId === target.tenantId && scope.boardId === target.boardId;
}

export function validateAnalyzerLaunch(
  scope: AnalyzerScope,
  source: AnalyzerSource,
  confirmation: AnalyzerConfirmation | null,
): AnalyzerAdmission | null {
  if ((scope.role !== 'owner' && scope.role !== 'editor') || !sameBoard(scope, source)
    || source.visibleToAllBoardReaders !== true || !confirmation
    || confirmation.mode !== 'fixed'
    || !keys.every(key => typeof confirmation[key] === 'string' && confirmation[key].trim().length > 0)
    || !sameBoard(scope, confirmation) || scope.actorId !== confirmation.actorId
    || source.sourceId !== confirmation.sourceId || source.revision !== confirmation.revision) return null;
  const { actorId, tenantId, boardId, sourceId, revision, requestId, mode } = confirmation;
  return Object.freeze({ actorId, tenantId, boardId, sourceId, revision, requestId, mode });
}

/** Call with current authority and source in the commit boundary. This pure
 * helper does not provide transactional synchronization or a durable ledger. */
export function canPublishAnalyzerResult(
  scope: AnalyzerScope,
  source: AnalyzerSource,
  admitted: AnalyzerAdmission,
  result: AnalyzerAdmission,
): boolean {
  return validateAnalyzerLaunch(scope, source, admitted) !== null
    && result.mode === admitted.mode && keys.every(key => result[key] === admitted[key]);
}

export function canReadAnalyzerResult(
  scope: AnalyzerScope,
  result: { tenantId: string; boardId: string; committed: boolean },
): boolean {
  return result.committed === true && sameBoard(scope, result)
    && (scope.role === 'owner' || scope.role === 'editor' || scope.role === 'viewer');
}
