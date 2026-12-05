import type {DatabaseSync} from "node:sqlite";
import type {ManagedModelScope} from "../../src/assistant-managed-model-route.ts";
import {syntheticScopeKey} from "./wave76-managed-policy.ts";

export type UsageWindow="minute"|"day"|"month";
export type UsageRule={window:UsageWindow;bucket:string;limit:number};
export function createFixtureUsageStore(db:DatabaseSync){
  // Test-only database supplied by the isolated fixture. Never use Jazz or
  // privateAuthDatabase() here; the fixture owns and closes this connection.
  db.exec("PRAGMA busy_timeout=10000; PRAGMA journal_mode=WAL");
  db.exec(`
    CREATE TABLE IF NOT EXISTS wave77_usage_counter(
      scope TEXT NOT NULL,window TEXT NOT NULL,bucket TEXT NOT NULL,
      count INTEGER NOT NULL CHECK(count>0),PRIMARY KEY(scope,window,bucket));
    CREATE TABLE IF NOT EXISTS wave77_accepted_run(
      scope TEXT NOT NULL,run_id TEXT NOT NULL,accepted_at_ms INTEGER NOT NULL,
      expires_at_ms INTEGER NOT NULL CHECK(expires_at_ms>accepted_at_ms),
      PRIMARY KEY(scope,run_id));
    CREATE TABLE IF NOT EXISTS wave77_accepted_units(
      scope TEXT PRIMARY KEY,count INTEGER NOT NULL CHECK(count>0));
  `);
  const increment=db.prepare(`INSERT INTO wave77_usage_counter(scope,window,bucket,count) VALUES(?,?,?,1)
    ON CONFLICT(scope,window,bucket) DO UPDATE SET count=count+1 RETURNING count`);
  const lookup=db.prepare("SELECT expires_at_ms FROM wave77_accepted_run WHERE scope=? AND run_id=?");
  const saveRun=db.prepare(`INSERT INTO wave77_accepted_run(scope,run_id,accepted_at_ms,expires_at_ms) VALUES(?,?,?,?)
    ON CONFLICT(scope,run_id) DO UPDATE SET accepted_at_ms=excluded.accepted_at_ms,expires_at_ms=excluded.expires_at_ms`);
  const units=db.prepare(`INSERT INTO wave77_accepted_units(scope,count) VALUES(?,1)
    ON CONFLICT(scope) DO UPDATE SET count=count+1`);
  return {
    db,
    increment:(key:string,rule:UsageRule)=>Number(increment.get(key,rule.window,rule.bucket)!.count),
    acceptedExpiry:(key:string,id:string)=>Number(lookup.get(key,id)?.expires_at_ms??0),
    recordAccepted:(key:string,runId:string|undefined,now:number,expiry:number)=>{
      if(runId!==undefined)saveRun.run(key,runId,now,expiry);
      units.run(key);
    },
    snapshot:(scope:ManagedModelScope)=>{
      const key=syntheticScopeKey(scope);
      return {
        units:Number(db.prepare("SELECT count FROM wave77_accepted_units WHERE scope=?").get(key)?.count??0),
        runs:db.prepare("SELECT run_id AS runId,accepted_at_ms AS acceptedAt,expires_at_ms AS expiresAt FROM wave77_accepted_run WHERE scope=? ORDER BY run_id").all(key).map(row=>({...row})),
        counters:db.prepare("SELECT window,bucket,count FROM wave77_usage_counter WHERE scope=? ORDER BY window,bucket").all(key).map(row=>({...row})),
      };
    },
  };
}
export type FixtureUsageStore=ReturnType<typeof createFixtureUsageStore>;
