/** Pure planning for a historical inventory. Its caller must acquire evidence
 * from one trusted private Jazz snapshot. Neither these tags nor the output are
 * authorization to read or mutate a store. This module has no storage ports. */
type Scope = Readonly<{ boardId: string; configEntityId: string }>;
type Lifetime = Scope & Readonly<{ id: string; lifetimeId: string; active: boolean }>;
type BoundEvidence = Scope & Readonly<{ authorityStoreId: string }>;
export type HistoricalLifetimeEvidence =
  | { kind: "unconfirmed" }
  | (BoundEvidence & { kind: "live_canonical"; continuousLifetimeId: string | null })
  | (BoundEvidence & { kind: "terminal_board_delete"; receiptBoardId: string; boardAbsent: true })
  | (BoundEvidence & { kind: "terminal_config_delete"; tombstoneEntityId: string; terminalVersion: number });

type Decision =
  | Readonly<{ kind: "preserve" }>
  | Readonly<{ kind: "needs_birth" }>
  | Readonly<{ kind: "eligible_retire"; rowId: string; lifetimeId: string }>
  | Readonly<{ kind: "hold"; reason: "scope" | "lineage" | "unconfirmed" | "continuity" }>;

const uuid = (value: string): boolean =>
  typeof value === "string" && /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
const sameScope = (a: Scope, b: Scope): boolean => a.boardId === b.boardId && a.configEntityId === b.configEntityId;
const hold = (reason: Extract<Decision, { kind: "hold" }>["reason"]): Decision => ({ kind: "hold", reason });

/** Shared validation only; this does not evaluate evidence or authorize an action. */
export function inspectHistoricalPageLifetimeRows(scope: Scope, rows: readonly Lifetime[]):
  | Readonly<{ kind: "valid"; active: Lifetime | undefined }>
  | Readonly<{ kind: "invalid"; reason: "scope" | "lineage" }> {
  if (!uuid(scope.boardId) || !uuid(scope.configEntityId)) return { kind: "invalid", reason: "scope" };
  const ids = new Set<string>();
  const lifetimes = new Set<string>();
  let active: Lifetime | undefined;
  for (const row of rows) {
    if (!sameScope(row, scope) || !uuid(row.id) || !uuid(row.lifetimeId) || typeof row.active !== "boolean")
      return { kind: "invalid", reason: "scope" };
    const id = row.id.toLowerCase(), lifetime = row.lifetimeId.toLowerCase();
    if (ids.has(id) || lifetimes.has(lifetime) || (row.active && active)) return { kind: "invalid", reason: "lineage" };
    ids.add(id);
    lifetimes.add(lifetime);
    if (row.active) active = row;
  }

  return { kind: "valid", active };
}

export function classifyHistoricalPageLifetime(input: Readonly<{
  authorityStoreId: string;
  scope: Scope;
  /** All active and retired rows for this exact scope in that snapshot. */
  rows: readonly Lifetime[];
  evidence: HistoricalLifetimeEvidence;
}>): Decision {
  const { authorityStoreId, scope, rows, evidence } = input;
  if (!authorityStoreId || !uuid(scope.boardId) || !uuid(scope.configEntityId)) return hold("scope");

  const inspected = inspectHistoricalPageLifetimeRows(scope, rows);
  if (inspected.kind !== "valid") return hold(inspected.reason);
  const { active } = inspected;

  if (evidence.kind === "unconfirmed") return hold("unconfirmed");
  if (evidence.authorityStoreId !== authorityStoreId || !sameScope(evidence, scope)) return hold("scope");

  switch (evidence.kind) {
    case "live_canonical":
      if (!active) return evidence.continuousLifetimeId === null ? { kind: "needs_birth" } : hold("continuity");
      return active.lifetimeId === evidence.continuousLifetimeId ? { kind: "preserve" } : hold("continuity");
    case "terminal_board_delete":
      if (evidence.receiptBoardId !== scope.boardId || evidence.boardAbsent !== true) return hold("unconfirmed");
      break;
    case "terminal_config_delete":
      if (evidence.tombstoneEntityId !== scope.configEntityId || !Number.isSafeInteger(evidence.terminalVersion) ||
          evidence.terminalVersion < 1) return hold("unconfirmed");
      break;
    default:
      return hold("unconfirmed");
  }
  return active ? { kind: "eligible_retire", rowId: active.id, lifetimeId: active.lifetimeId } : { kind: "preserve" };
}
