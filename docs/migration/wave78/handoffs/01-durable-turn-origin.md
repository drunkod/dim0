# Wave 78 / 01-durable-turn-origin
Issues: https://github.com/drunkod/dim0/issues/118
Pinned local baseline ce797239f2b2229bf50c45948fcfe24713b605d0.
Specification: docs/migration/wave78/contract.md. Precedent: docs/migration/wave77/contract.md, acceptance.md; docs/migration/wave76/contract.md; https://github.com/vcmf/dim0/blob/1bf00bae37bf06234271b6e16e014f2395b3d335/backend/topix/api/router/ai.py#L162. Read-only issue context: #118 managed/BYOK parity and #134 exact durable lifecycle.
Create separate local IndexedDB store, never modify the transcript command journal DB/version/body. Exact immutable origin tuple subject/account/board/thread (null existing local legacy)/submission UUID. Generate unique UUIDv4 runId on begin, persist pending before returning; duplicate begin for exact same submission returns existing immutable record without resetting status. Complete only exact pending origin after verified final transcript save, never infer from partial answer or HTTP alone. Verify current scope before and after each operation through supplied guard. Read-only recovery returns records, not client or callback. Hook tags recovery notice by exact scope, reads only after mounted authorized thread readiness, never dispatches, hides stale results. No prompt, provider key, messages, transcript body, or response stored. Conservative pending on interruption, no automatic retry. Test compatibility, immutable run, completion, other subject/account/board/thread and guard rejection.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/use-jazz-managed-turn-recovery.ts output/webui/src/features/agent/jazz/use-jazz-managed-turn-recovery.ts
/usr/bin/cmp expected/webui/src/features/agent/jazz/use-jazz-managed-turn-recovery.ts output/webui/src/features/agent/jazz/use-jazz-managed-turn-recovery.ts
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/use-jazz-managed-turn-recovery.ts
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/jazz-managed-turn-origin.ts output/webui/src/features/agent/jazz/jazz-managed-turn-origin.ts
/usr/bin/cmp expected/webui/src/features/agent/jazz/jazz-managed-turn-origin.ts output/webui/src/features/agent/jazz/jazz-managed-turn-origin.ts
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/jazz-managed-turn-origin.ts
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/jazz-managed-turn-origin.test.ts output/webui/src/features/agent/jazz/jazz-managed-turn-origin.test.ts
/usr/bin/cmp expected/webui/src/features/agent/jazz/jazz-managed-turn-origin.test.ts output/webui/src/features/agent/jazz/jazz-managed-turn-origin.test.ts
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/jazz-managed-turn-origin.test.ts
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/use-jazz-managed-turn-recovery.test.ts output/webui/src/features/agent/jazz/use-jazz-managed-turn-recovery.test.ts
/usr/bin/cmp expected/webui/src/features/agent/jazz/use-jazz-managed-turn-recovery.test.ts output/webui/src/features/agent/jazz/use-jazz-managed-turn-recovery.test.ts
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/use-jazz-managed-turn-recovery.test.ts
