# Wave 78 / 03-board-origin-recovery
Issues: https://github.com/drunkod/dim0/issues/118
Pinned local baseline ce797239f2b2229bf50c45948fcfe24713b605d0.
Specification: docs/migration/wave78/contract.md. Precedent: docs/migration/wave77/contract.md, acceptance.md; docs/migration/wave76/contract.md; https://github.com/vcmf/dim0/blob/1bf00bae37bf06234271b6e16e014f2395b3d335/backend/topix/api/router/ai.py#L162. Read-only issue context: #118 managed/BYOK parity and #134 exact durable lifecycle.
After board submit resolves/creates originating thread, before constructing LLM (including possible context compaction), persist managed origin and pass ID. Use same submission ID as user transcript message ID, no change to wire shape. Mark completed only after confirmed final transcript persistence and nonempty final answer under original scope guard; later optional title generation does not reset completed. Preserve legacy BYOK handling and existing explicitly present local legacy conversation scope. On reopen/selection, hook reads exact scope and displays pending recovery notice only when no higher-priority existing notice; never dispatches. Do not alter board selection, permission or transcript logic.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/jazz-board-assistant.tsx output/webui/src/features/agent/jazz/jazz-board-assistant.tsx
/usr/bin/cmp expected/webui/src/features/agent/jazz/jazz-board-assistant.tsx output/webui/src/features/agent/jazz/jazz-board-assistant.tsx
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/jazz-board-assistant.tsx
