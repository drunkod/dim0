# Wave 79 / 08-boundary-and-negative-tests
Issues: https://github.com/drunkod/dim0/issues/118, https://github.com/drunkod/dim0/issues/119, https://github.com/drunkod/dim0/issues/120, https://github.com/drunkod/dim0/issues/124
Pinned local baseline 7a81bb12cf843f8e5374204288af482909464dd1.
Specification: docs/migration/wave79/contract.md. Precedent: docs/migration/wave78/contract.md, acceptance.md; docs/migration/wave77/contract.md; https://github.com/vcmf/dim0/blob/1bf00bae/backend/topix/api/router/ai.py#L90; https://github.com/vcmf/dim0/blob/1bf00bae/backend/topix/api/router/ai.py#L409.
Exercise exact frozen scope, fresh transient IDs, close-only lifetime, invalid UUID, account/thread mismatch, real runAgent approval/denial, search/fetch and managed/code BYOK fallback headers and unchanged bodies, direct keyless anonymity, no discovery header, redirect rejection, late result guard, explicit parser scope and standalone/capability no inheritance, wrong board/account and closed origin. Exercise runGlobalTurn with provided context through actual guarded tools and committed revision, wrong origin fails before any reads. Use synthetic responses only, no real providers or grants.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/jazz-service-turn-context.test.ts output/webui/src/features/agent/jazz/jazz-service-turn-context.test.ts
/usr/bin/cmp expected/webui/src/features/agent/jazz/jazz-service-turn-context.test.ts output/webui/src/features/agent/jazz/jazz-service-turn-context.test.ts
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/jazz-service-turn-context.test.ts
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/jazz-global-turn.test.ts output/webui/src/features/agent/jazz/jazz-global-turn.test.ts
/usr/bin/cmp expected/webui/src/features/agent/jazz/jazz-global-turn.test.ts output/webui/src/features/agent/jazz/jazz-global-turn.test.ts
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/jazz-global-turn.test.ts
