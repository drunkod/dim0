# Wave 51 original-response-actions
Issue https://github.com/drunkod/dim0/issues/81
Pinned base https://github.com/drunkod/dim0/commit/5890fca94259348511c9dbd236847985a7d9499a
References:
https://github.com/drunkod/dim0/blob/5890fca94259348511c9dbd236847985a7d9499a/docs/migration/wave49/proofs/original-assistant-comparison.mjs
https://github.com/drunkod/dim0/blob/1bf00bae/webui/src/features/agent/local/use-local-transform.ts
https://github.com/drunkod/dim0/blob/1bf00bae/webui/src/features/agent/components/chat/actions/save-as-note.tsx

Reuse exact original isolated build 1bf00bae and identical Wave49 answer. Exercise actual original Copy and Notify/Mapify/Schemify buttons. Original local Notify creates one verbatim Sheet without model; original local transforms accept write_note + link_notes and run actual local store mutations. Script those model tool calls only. Read disposable board IndexedDB snapshot+oplog additions to count actual durable nodes/edges and exact Notify body; capture each action. Never claim original online backend tested.

STRICT PRINTING PRESS. The architect authored the final bytes in expected/. Execute exactly these literal commands once in this packet directory. No repo edits, other commands, tests, builds, installs, commits, pushes or independent decisions. Stop after copy and comparison.
Expected SHA-256:
docs/migration/wave51/proofs/original-response-actions.mjs 3c542ef7609e5b886da1385a03968eeb4575eabfcc4e117cd7ad1e4ac7994a12

/bin/mkdir -p "output/docs/migration/wave51/proofs"
/bin/cp "expected/docs/migration/wave51/proofs/original-response-actions.mjs" "output/docs/migration/wave51/proofs/original-response-actions.mjs"
/usr/bin/cmp "expected/docs/migration/wave51/proofs/original-response-actions.mjs" "output/docs/migration/wave51/proofs/original-response-actions.mjs"
/usr/bin/shasum -a 256 "output/docs/migration/wave51/proofs/original-response-actions.mjs"
