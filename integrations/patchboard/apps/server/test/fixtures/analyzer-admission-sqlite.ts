// Disposable synthetic ledger only. Never open a Jazz or application database here.
import { DatabaseSync } from "node:sqlite";
import { isDeepStrictEqual } from "node:util";

import type { AdmissionLedger, LedgerRow } from "../../src/analyzer-durable-admission.ts";

/** Commit before returning a winner; rollback also undoes SQLite's partial FAIL effects. */
function write<T>(db: DatabaseSync, run: () => T): T {
  db.exec("BEGIN IMMEDIATE");
  try {
    const value = run();
    db.exec("COMMIT");
    return value;
  } catch (error) {
    if (db.isTransaction) db.exec("ROLLBACK");
    throw error;
  }
}

/** Open an independent connection to a dedicated scratch file shared by test contenders. */
export function openAnalyzerAdmissionSqlite(filePath: string): AdmissionLedger & { close(): void } {
  const db = new DatabaseSync(filePath);
  try {
    db.exec(`
      PRAGMA busy_timeout = 5000;
      PRAGMA synchronous = FULL;
      CREATE TABLE IF NOT EXISTS analyzer_admission (
        claim_key TEXT NOT NULL PRIMARY KEY,
        fingerprint TEXT NOT NULL,
        receipt TEXT CHECK (receipt IS NULL OR (json_valid(receipt) AND json_type(receipt) = 'object'))
      ) STRICT;
    `);
    const reserve = db.prepare(`
      INSERT INTO analyzer_admission (claim_key, fingerprint) VALUES (?, ?)
      ON CONFLICT(claim_key) DO NOTHING
    `);
    const read = db.prepare("SELECT fingerprint, receipt FROM analyzer_admission WHERE claim_key = ?");
    const finish = db.prepare(`
      UPDATE analyzer_admission SET receipt = ?
      WHERE claim_key = ? AND fingerprint = ? AND receipt IS NULL
    `);

    /** NULL means permanently reserved until reconciled, not an expired lease. */
    function get(key: string): LedgerRow | undefined {
      const row = read.get(key);
      if (!row) return undefined;
      const { fingerprint, receipt } = row;
      if (typeof fingerprint !== "string" || (receipt !== null && typeof receipt !== "string")) {
        throw new Error("Invalid analyzer admission row");
      }
      return receipt === null
        ? { key, fingerprint, state: "claimed", receipt: null }
        : { key, fingerprint, state: "completed", receipt: JSON.parse(receipt) };
    }

    return {
      get,
      /** Only the first committed INSERT grants dispatch. Never replace an existing slot. */
      claim(key, fingerprint) {
        return write(db, () => {
          const won = reserve.run(key, fingerprint).changes === 1;
          const row = get(key);
          if (!row) throw new Error("Missing analyzer admission after claim");
          return { won, row };
        });
      },
      /** The coordinator supplies a verified Jazz receipt; an old writer cannot replace it. */
      complete(key, fingerprint, receipt) {
        if (!receipt || typeof receipt !== "object" || Array.isArray(receipt) || !Object.keys(receipt).length) {
          return false;
        }
        const encoded = JSON.stringify(receipt);
        if (!encoded || !isDeepStrictEqual(receipt, JSON.parse(encoded))) return false;
        return write(db, () => finish.run(encoded, key, fingerprint).changes === 1);
      },
      close: () => db.close(),
    };
  } catch (error) {
    db.close();
    throw error;
  }
}
