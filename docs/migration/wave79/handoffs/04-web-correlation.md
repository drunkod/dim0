# Wave 79 / 04-web-correlation
Issues: https://github.com/drunkod/dim0/issues/119, https://github.com/drunkod/dim0/issues/118
Pinned local baseline 7a81bb12cf843f8e5374204288af482909464dd1.
Specification: docs/migration/wave79/contract.md. Precedent: docs/migration/wave78/contract.md, acceptance.md; docs/migration/wave77/contract.md; https://github.com/vcmf/dim0/blob/1bf00bae/backend/topix/api/router/ai.py#L90; https://github.com/vcmf/dim0/blob/1bf00bae/backend/topix/api/router/ai.py#L409.
Add optional explicit context to existing createJazzWebTools fifth argument; after existing verify pass same x-run-id plus expected account only to first-party configured search/fetch POST. Decline gate, offline/capability behavior, query/body validation, provider config, and error semantics unchanged. Direct Parallel is anonymous keyless; verify context lifetime but never attach run or account header to third party. Preview has no original metering contract, remains header-free for run correlation, with existing expected-account fence. Capability discovery never gets a run ID. No production service binding or new BYOK search.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/jazz-web-services.ts output/webui/src/features/agent/jazz/jazz-web-services.ts
/usr/bin/cmp expected/webui/src/features/agent/jazz/jazz-web-services.ts output/webui/src/features/agent/jazz/jazz-web-services.ts
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/jazz-web-services.ts
