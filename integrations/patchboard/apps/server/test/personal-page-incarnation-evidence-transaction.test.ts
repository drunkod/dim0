import assert from "node:assert/strict";
import test from "node:test";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createJazz, sqlite } from "jazz-tools/backend";
import { app, type PageConfigIncarnationEvidence, type PageConfigIncarnationEvidenceInsert } from "@patchboard/jazz-schema";
import privatePermissions from "@patchboard/jazz-schema/private.permissions.json" with { type: "json" };
import { jazzCanvasStorageId } from "../src/canvas-entity-service.ts";
import { readPageIncarnationEvidenceInTransaction } from "../src/community-view/personal-page-incarnation-evidence-reader.ts";
import type { PageProvenanceExpectation } from "../src/community-view/personal-page-incarnation-provenance.ts";
const currentDir = fileURLToPath(new URL("../../../packages/jazz-schema", import.meta.url));
const sorted = (rows: readonly PageConfigIncarnationEvidence[]) => [...rows].sort((a,b)=>a.id.localeCompare(b.id));
test("real borrowed transaction observes complete board/config scope without mutation", async ()=>{
  const path=await mkdtemp(join(tmpdir(),"dim0-incarnation-observer-"));
  const oldAppDir=process.env.JAZZ_APP_DIR;
  const pageId=randomUUID().replace(/-/g,""), otherPageId=randomUUID().replace(/-/g,"");
  const expected={authorityStoreId:"synthetic-store",boardId:randomUUID(),pageId,
    configEntityId:jazzCanvasStorageId(pageId),incarnationId:randomUUID(),lifetimeId:randomUUID(),
    locator:{kind:"known", layerId:null},version:7,provenanceVersion:11,provenanceStatus:"verified"} satisfies PageProvenanceExpectation;
  const {locator:_locator,...fields}=expected;
  const active={...fields,locatorKind:"root",layerId:null,status:"active"} satisfies PageConfigIncarnationEvidenceInsert;
  const unrelatedBoard={...active,boardId:randomUUID(),incarnationId:randomUUID(),lifetimeId:randomUUID()};
  const unrelatedConfig={...active,pageId:otherPageId,configEntityId:jazzCanvasStorageId(otherPageId),incarnationId:randomUUID(),lifetimeId:randomUUID()};
  const retired={...active,incarnationId:randomUUID(),lifetimeId:randomUUID(),status:"retired"} satisfies PageConfigIncarnationEvidenceInsert;
  const open=()=>createJazz({app,permissions:privatePermissions,store:sqlite({path}),authenticate:()=>null}).ready();
  let server: Awaited<ReturnType<typeof open>> | undefined;
  try {
    process.env.JAZZ_APP_DIR=currentDir;
    server=await open();
    const db=server.db, table=app.pageConfigIncarnationEvidence;
    await db.insert(table,unrelatedBoard,{id:randomUUID()}).wait({tier:"global"});
    await db.insert(table,unrelatedConfig,{id:randomUUID()}).wait({tier:"global"});
    const result=await db.serializableTransaction(async tx=>{
      const check=async (want:unknown)=>{
        const before=sorted(await tx.all(table));
        const got=await readPageIncarnationEvidenceInTransaction(tx,expected);
        assert.deepEqual(got,want);
        assert.deepEqual(sorted(await tx.all(table)),before,"reader must not mutate evidence rows");
      };
      await check({kind:"missing",locator:{kind:"unknown"}});
      // Actual staged writes by caller prove borrowed transaction rather than an external read.
      tx.insert(table,active,{id:randomUUID()});
      await check({kind:"observed_candidate",record:{...expected,status:"active"}});
      tx.insert(table,retired,{id:randomUUID()});
      await check({kind:"ambiguous",locator:{kind:"unknown"}});
      const finalRows=sorted(await tx.all(table));
      assert.equal(finalRows.length,4);
      return finalRows;
    });
    await result.wait({timeoutMs:10_000});
    assert.deepEqual(sorted(await db.all(table)),result.value,"reader did not modify persisted evidence");
  } finally {
    try { await server?.close(); } finally {
      if(oldAppDir===undefined)delete process.env.JAZZ_APP_DIR;else process.env.JAZZ_APP_DIR=oldAppDir;
      await rm(path,{recursive:true,force:true,maxRetries:5,retryDelay:250});
    }
  }
});
