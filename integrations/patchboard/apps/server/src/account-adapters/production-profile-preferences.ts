/** Production bridge for verified Better Auth subjects and canonical Jazz accounts. */
import type { DatabaseSync } from "node:sqlite";
import type { Db } from "jazz-tools";
import {
  listJazzAccountActivity, readJazzAccountPreferences, updateJazzAccountPreferences,
} from "./jazz-profile-preferences.ts";
import type { AccountPreferences, UpdatePreferences, UpdatedPreferences } from "./profile-preferences.ts";
import { ProfileMigrationRequired } from "./profile-routes.ts";

type ProfilePreferences = Readonly<{
  read(): Promise<AccountPreferences>;
  update(input: UpdatePreferences): Promise<UpdatedPreferences>;
  activity(): Promise<{events:{type:string;at:number;detail:unknown}[]}>;
}>;
const legacyTables = [
  "patchboard_account_preferences", "patchboard_account_preferences_receipt", "patchboard_account_activity",
] as const;

function assertNoLegacyRows(sql: DatabaseSync, subject: string): void {
  const found = legacyTables.some((table) => {
    const row = sql.prepare(`SELECT 1 AS present FROM ${table} WHERE subject_id=? LIMIT 1`).get(subject) as
      {present:number}|undefined;
    return row !== undefined;
  });
  if (found) throw new ProfileMigrationRequired();
}

/** Serves fresh accounts from Jazz and fails closed until legacy snapshots are reconciled. */
export function createProductionProfilePreferences(
  jazz: Db,
  sql: DatabaseSync,
  verifiedSubject: string,
  jazzAccountFor: (subject:string)=>Promise<string>,
): ProfilePreferences {
  if (!verifiedSubject) throw new Error("UNVERIFIED_SUBJECT");
  let accountPromise: Promise<string>|undefined;
  const account = () => accountPromise ??= jazzAccountFor(verifiedSubject);
  return {
    async read() {
      assertNoLegacyRows(sql, verifiedSubject);
      return readJazzAccountPreferences(jazz, await account());
    },
    async update(input) {
      assertNoLegacyRows(sql, verifiedSubject);
      return updateJazzAccountPreferences(jazz, await account(), input);
    },
    async activity() {
      assertNoLegacyRows(sql, verifiedSubject);
      return listJazzAccountActivity(jazz, await account());
    },
  };
}
