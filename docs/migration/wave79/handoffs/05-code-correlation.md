# Wave 79 / 05-code-correlation
Issues: https://github.com/drunkod/dim0/issues/120, https://github.com/drunkod/dim0/issues/118
Pinned local baseline 7a81bb12cf843f8e5374204288af482909464dd1.
Specification: docs/migration/wave79/contract.md. Precedent: docs/migration/wave78/contract.md, acceptance.md; docs/migration/wave77/contract.md; https://github.com/vcmf/dim0/blob/1bf00bae/backend/topix/api/router/ai.py#L90; https://github.com/vcmf/dim0/blob/1bf00bae/backend/topix/api/router/ai.py#L409.
Add optional turn context to existing code adapter; immediately after original verify assert exact origin account/board/thread (global uses frozen threadId and version; board uses originating conversationId), attach same x-run-id and expected-account header to first-party POST only. Keep existing same-origin redirect error, sandbox creation/run/cleanup controls, code/language payload, consent, capability discovery and pre-sandbox 429 -> BYOK fallback. Fallback retains ID, includes provider key only in existing request; BYOK charge exception modeled by trusted fixture route, not a bypass inferred from run ID. No new retry or execution on reload. Check active lifetime after response.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/jazz-code-services.ts output/webui/src/features/agent/jazz/jazz-code-services.ts
/usr/bin/cmp expected/webui/src/features/agent/jazz/jazz-code-services.ts output/webui/src/features/agent/jazz/jazz-code-services.ts
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/jazz-code-services.ts
