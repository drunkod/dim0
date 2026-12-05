# Wave 78 / 04-global-origin-recovery
Issues: https://github.com/drunkod/dim0/issues/118
Pinned local baseline ce797239f2b2229bf50c45948fcfe24713b605d0.
Specification: docs/migration/wave78/contract.md. Precedent: docs/migration/wave77/contract.md, acceptance.md; docs/migration/wave76/contract.md; https://github.com/vcmf/dim0/blob/1bf00bae37bf06234271b6e16e014f2395b3d335/backend/topix/api/router/ai.py#L162. Read-only issue context: #118 managed/BYOK parity and #134 exact durable lifecycle.
Freeze actual global thread before recording managed origin and constructing client; pass submissionId to runGlobalTurn for user message ID without changing wire body shape. Mark completion only after confirmed final transcript persistence and identity guard. Hook reads only visible authorized selected thread after reload; no dispatch. Keep controller-wide terminal command blocking until reload, exactly as existing; managed failure notice tagged to origin, generic block message elsewhere, BYOK failure path unchanged. Do not weaken existing guards or change grants.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/jazz-global-chat-screen.tsx output/webui/src/features/agent/jazz/jazz-global-chat-screen.tsx
/usr/bin/cmp expected/webui/src/features/agent/jazz/jazz-global-chat-screen.tsx output/webui/src/features/agent/jazz/jazz-global-chat-screen.tsx
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/jazz-global-chat-screen.tsx
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/jazz-global-turn.ts output/webui/src/features/agent/jazz/jazz-global-turn.ts
/usr/bin/cmp expected/webui/src/features/agent/jazz/jazz-global-turn.ts output/webui/src/features/agent/jazz/jazz-global-turn.ts
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/jazz-global-turn.ts
