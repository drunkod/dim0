import type {Db} from "jazz-tools";

type CallerTx = Parameters<Parameters<Db["serializableTransaction"]>[0]>[0];
export type PageLifetimeScope =
  | { kind: "config"; boardId: string; configEntityId: string }
  | { kind: "board"; boardId: string };
export type PageLifetimeRow = Readonly<{
  id: string; boardId: string; configEntityId: string; lifetimeId: string; active: boolean;
}>;

/** Server-only dependency, never decoded from an HTTP/MCP payload. Implement
 * both operations on the EXACT supplied tx, not a Db, cache or second tx.
 * Query active:true plus boardId and (for kind=config) configEntityId.
 * Stage an update of ONLY active:false; no row creation/deletion. */
export interface PageLifetimeRetirementStore<Tx = CallerTx> {
  listActive(tx: Tx, scope: Readonly<PageLifetimeScope>): Promise<readonly PageLifetimeRow[]>;
  setInactive(tx: Tx, rowId: string): void;
}

export async function retirePageLifetimes<Tx>(
  tx: Tx, store: PageLifetimeRetirementStore<Tx>, scope: Readonly<PageLifetimeScope>,
): Promise<void> {
  const found = await store.listActive(tx, scope);
  const seen = new Set<string>(), ids = new Set<string>();
  for (const row of found) {
    if (row.active !== true || row.boardId !== scope.boardId || !row.id || !row.configEntityId || !row.lifetimeId ||
      (scope.kind === "config" && row.configEntityId !== scope.configEntityId) ||
      seen.has(row.configEntityId) || ids.has(row.id)) {
      throw new Error("Invalid active Page lifetime set");
    }
    seen.add(row.configEntityId);
    ids.add(row.id);
  }
  for (const id of ids) store.setInactive(tx, id);
}
