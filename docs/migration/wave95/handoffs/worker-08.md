# Wave 95 exact implementation packet 08
Pinned base: 147784ed94a4f3375900e173bfe4d2bc8dd9f8a7. Issue: https://github.com/drunkod/dim0/issues/113
Contract and acceptance: Explicit boundBody provenance for a body-only draft, strict account/subject and receipt matching, body+position either order only, no body+size or third/hidden/legacy append, preserve title+geometry and standalone legacy contracts. Existing exact mixed resolver retains marker on replacement. Reject malformed marker and stale identity before dispatch.
Source documentation/examples: https://github.com/drunkod/dim0/issues/113; docs/migration/wave94/acceptance.md; current Wave92/93 mixed journal and Wave94 resize
The architect authored the complete final bytes and hashes in manifest.json. The current directory is an empty non-Git isolated output tree with parent directories already created centrally. You are only a typewriter; no architecture, research, editing, interpretation or independent changes. Execute exactly these literal copy commands from your output directory:
cp /Users/test/work/wave95-e04ud96c/worker-08/expected/webui/src/features/board/persist/local/idb.ts webui/src/features/board/persist/local/idb.ts
cp /Users/test/work/wave95-e04ud96c/worker-08/expected/webui/src/features/board/jazz/jazz-note-outbox.ts webui/src/features/board/jazz/jazz-note-outbox.ts
cp /Users/test/work/wave95-e04ud96c/worker-08/expected/webui/src/features/board/jazz/jazz-note-outbox-replay.ts webui/src/features/board/jazz/jazz-note-outbox-replay.ts
Then stop. Do not run any other command, tests, builds, dependencies, git, or agents; do not modify input artifacts or central checkout. If a copy fails, report the exact error and stop. All verification, tests, integration and publication are the architect's responsibility.
