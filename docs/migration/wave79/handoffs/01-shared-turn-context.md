# Wave 79 / 01-shared-turn-context
Issues: https://github.com/drunkod/dim0/issues/118
Pinned local baseline 7a81bb12cf843f8e5374204288af482909464dd1.
Specification: docs/migration/wave79/contract.md. Precedent: docs/migration/wave78/contract.md, acceptance.md; docs/migration/wave77/contract.md; https://github.com/vcmf/dim0/blob/1bf00bae/backend/topix/api/router/ai.py#L90; https://github.com/vcmf/dim0/blob/1bf00bae/backend/topix/api/router/ai.py#L409.
Create immutable submission-local context with exact subject/account/board/thread, canonical UUIDv4, and a close-only lifetime. No global current turn, no session/localStorage record, no implicit retrieval/reconstruction of Wave78 persisted origin. Explicitly supply the already durable managed ID for managed LLM, otherwise fresh transient ID for managed tool calls on BYOK-model turn. assertScope compares full scope; assertActive and verifyOrigin guard lifetime; relay headers include only x-run-id and expected account, not credentials. The caller retains existing identity and service-specific guards. Closing at submit finally prevents captured stale adapters from dispatching; use no new consent or authorization mechanism.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/jazz-service-turn-context.ts output/webui/src/features/agent/jazz/jazz-service-turn-context.ts
/usr/bin/cmp expected/webui/src/features/agent/jazz/jazz-service-turn-context.ts output/webui/src/features/agent/jazz/jazz-service-turn-context.ts
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/jazz-service-turn-context.ts
