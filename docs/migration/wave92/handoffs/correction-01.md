# Wave 92 correction 01
Issue https://github.com/drunkod/dim0/issues/113; existing Wave87 title chain predecessor rejection must remain intact. Newly admitted position records must carry explicit boundPosition=true provenance; compare marker in exact journal identities, validate before replay, reject missing marker in mixed pair. Test verifies marker and corruption. The architect authored the final files. Copy exact bytes only; no tests/build/research/Git or changes.
cp /Users/test/work/wave92-dc8s8491/correction-01/expected/webui/src/features/board/persist/local/idb.ts webui/src/features/board/persist/local/idb.ts
cp /Users/test/work/wave92-dc8s8491/correction-01/expected/webui/src/features/board/jazz/jazz-note-outbox.ts webui/src/features/board/jazz/jazz-note-outbox.ts
cp /Users/test/work/wave92-dc8s8491/correction-01/expected/webui/src/features/board/jazz/jazz-note-outbox-replay.ts webui/src/features/board/jazz/jazz-note-outbox-replay.ts
cp /Users/test/work/wave92-dc8s8491/correction-01/expected/webui/src/features/board/jazz/jazz-offline-mixed-sequence.test.ts webui/src/features/board/jazz/jazz-offline-mixed-sequence.test.ts
Stop after copies.
