# Wave135 corrective packet 13
Issue https://github.com/drunkod/dim0/issues/112. Pinned base 93bf907d63afc3a1f4939a7fd9473aa599e680e3. Exact fixture-only static type corrections. Authorized input inventory [{"path": "webui/src/features/board/jazz/jazz-adoption-linked-two-note-frozen.test.ts", "sha256": "4d2bc7df5decde0a14a7d05eef305b176562aa6c5d2482ad2750b43242306063", "mode": "0644", "origin": "verified worker output at pinned base 93bf907d63afc3a1f4939a7fd9473aa599e680e3"}, {"path": "webui/src/features/board/jazz/jazz-adoption-multi-connector-validator.test.ts", "sha256": "9aae7753919060854fe531c98643ef5bd36ae16c746d7843f17b52c89cc20381", "mode": "0644", "origin": "verified worker output at pinned base 93bf907d63afc3a1f4939a7fd9473aa599e680e3"}]. Expected hashes [{"path": "webui/src/features/board/jazz/jazz-adoption-linked-two-note-frozen.test.ts", "operation": "replace", "baseline_sha256": "4d2bc7df5decde0a14a7d05eef305b176562aa6c5d2482ad2750b43242306063", "expected_sha256": "04d9288bf4fe42abad52776655dca09b282b33741cd03e7e5f98b0d428b6dd28", "mode": "0644"}, {"path": "webui/src/features/board/jazz/jazz-adoption-multi-connector-validator.test.ts", "operation": "replace", "baseline_sha256": "9aae7753919060854fe531c98643ef5bd36ae16c746d7843f17b52c89cc20381", "expected_sha256": "f3758434f71e206de16fd9de96b149e368dd7e0fb64eb63aa0842f2c930c6215", "mode": "0644"}]. Use apply_patch with each literal patch exactly once in its own tool call inside your isolated workspace. No external reads, independent design, tests, builds, dependencies, git, or delegation. Stop on failure.

*** Begin Patch
*** Update File: webui/src/features/board/jazz/jazz-adoption-linked-two-note-frozen.test.ts
@@
     expect(sent).toEqual(["/patchboard-private/api/boards/adopt","/patchboard-private/api/boards/adopt/reconcile"])
     const acknowledged=await engine.get("sync_meta",boardId)
     expect(acknowledged).toMatchObject({jazzAdoption:{initial,acknowledgedSeq:5,baseline}})
-    expect(acknowledged?.jazzAdoption).not.toHaveProperty("pending")
+    expect(acknowledged).not.toHaveProperty("jazzAdoption.pending")
     expect((await new BoardRegistry({engine}).getBoard(boardId))?.kind).toBe("local-only")
     await reopen()
     expect(await engine.get("sync_meta",boardId)).toEqual(acknowledged)
*** End Patch

*** Begin Patch
*** Update File: webui/src/features/board/jazz/jazz-adoption-multi-connector-validator.test.ts
@@
   const order=[a,b].sort((x,y)=>first.findIndex(r=>r.payload.id===x)-first.findIndex(r=>r.payload.id===y))
   expect(check(edited)).toEqual(order)
   expect(check(edited.slice().reverse(),base.slice().reverse(),first.slice().reverse())).toEqual([...order].reverse())
-  const committed=edited.map(row=>{const version=[a,b].includes(String(row.payload.id))?2:1;return {...row,version,payload:{...row.payload,version}}})
+  const committed:Previous[]=edited.map(row=>{const version=[a,b].includes(String(row.payload.id))?2:1;return {...row,version,payload:{...row.payload,version}}})
   expect(check(committed,committed)).toEqual([])
   expect(check(change(committed,a,{content:{markdown:"A later"}}),committed)).toEqual([a])
   expect(check(change(committed,b,{content:undefined}),committed)).toEqual([b])
*** End Patch
