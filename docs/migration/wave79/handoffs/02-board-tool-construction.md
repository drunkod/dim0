# Wave 79 / 02-board-tool-construction
Issues: https://github.com/drunkod/dim0/issues/118, https://github.com/drunkod/dim0/issues/119, https://github.com/drunkod/dim0/issues/120
Pinned local baseline 7a81bb12cf843f8e5374204288af482909464dd1.
Specification: docs/migration/wave79/contract.md. Precedent: docs/migration/wave78/contract.md, acceptance.md; docs/migration/wave77/contract.md; https://github.com/vcmf/dim0/blob/1bf00bae/backend/topix/api/router/ai.py#L90; https://github.com/vcmf/dim0/blob/1bf00bae/backend/topix/api/router/ai.py#L409.
Only explicit board submit constructs a context after Wave78 origin persistence and actual conversation resolution, before LLM/context compaction. Pass same ID to managed resolver and same frozen context to web/code. Existing board guard checks mount/account/board/root/surface/role, and board web discovery now supplies existing expected account header; no run header discovery. Keep title inference, transcript operations, consent and local Jazz tools unchanged. End context in existing finally. New BYOK-model submission creates a fresh transient managed-tool ID but does not store a durable origin.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/jazz-board-assistant.tsx output/webui/src/features/agent/jazz/jazz-board-assistant.tsx
/usr/bin/cmp expected/webui/src/features/agent/jazz/jazz-board-assistant.tsx output/webui/src/features/agent/jazz/jazz-board-assistant.tsx
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/jazz-board-assistant.tsx
