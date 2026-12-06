# Wave134 corrective packet 12
Issue https://github.com/drunkod/dim0/issues/112. Pinned base 322978db76447c3251366a1ec15d3dae9da49c5a. Exact fixture-only static type annotation. Authorized input inventory [{"path": "webui/src/features/board/jazz/jazz-adoption-multi-connector-validator.test.ts", "sha256": "c5cf4510b833ed00863c68e26cf6aee8937bd95cbee51fd032813e82992e6fa1", "mode": "0644", "origin": "verified worker-11 at pinned base 322978db76447c3251366a1ec15d3dae9da49c5a"}]. Use apply_patch with the literal patch below exactly once inside your isolated workspace. No external reads, independent design, tests, builds, dependencies, git, or delegation. Stop on failure. Expected final SHA256 59c7611e3974eefc7a4b8c297b427c0f21bb5ac4b146a6d3baf538fa042b0cce.

*** Begin Patch
*** Update File: webui/src/features/board/jazz/jazz-adoption-multi-connector-validator.test.ts
@@
 const third="66666666666646668666666666666666"
 const secondLink="77777777777747778777777777777777"
 const secondConnector:Entry={...connector,payload:{...connector.payload,id:secondLink,source:middle,target:third,label:{markdown:"Second connector"}}}
-const oldShape=[folder,...[node(root),node(middle),connector].map(row=>({...row,payload:{...row.payload,parentId:folderId}}))]
-const first=[...oldShape,...[node(third),secondConnector].map(row=>({...row,payload:{...row.payload,parentId:folderId}}))]
+const oldShape:Entry[]=[folder,...[node(root),node(middle),connector].map(row=>({...row,payload:{...row.payload,parentId:folderId}}))]
+const first:Entry[]=[...oldShape,...[node(third),secondConnector].map(row=>({...row,payload:{...row.payload,parentId:folderId}}))]
 const versions=(rows:readonly Entry[]):Previous[]=>rows.map(row=>({...row,version:1,payload:{...row.payload,version:1}}))
 const change=<T extends Entry>(rows:readonly T[],id:string,patch:Record<string,unknown>):T[]=>rows.map(row=>row.payload.id===id?{...row,payload:{...row.payload,...patch}}:row)
 const alias=(id:string)=>id.slice(0,8)+"-"+id.slice(8,12)+"-"+id.slice(12,16)+"-"+id.slice(16,20)+"-"+id.slice(20)
*** End Patch
