import type {Db} from "jazz-tools";
import {app} from "@patchboard/jazz-schema";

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

/** Trusted runtime dependency. Disabled by default; all reads and staged
 * changes use the caller's existing mutation transaction and canonical scope.
 * This adapter neither provisions nor exposes a Page or lifetime. */
export function createJazzPageLifetimeRetirementStore(
  options?: Readonly<{ enabled: boolean }>,
): PageLifetimeRetirementStore | undefined {
  if (options?.enabled !== true) return undefined;
  const store: PageLifetimeRetirementStore = {
    listActive(tx, scope) {
      const byBoard = { boardId: scope.boardId, active: true };
      const where = scope.kind === "config" ? { ...byBoard, configEntityId: scope.configEntityId } : byBoard;
      return tx.all(app.pageConfigLifetimes.where(where));
    },
    setInactive(tx, rowId) {
      tx.update(app.pageConfigLifetimes, rowId, { active: false });
    },
  };
  return Object.freeze(store);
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
