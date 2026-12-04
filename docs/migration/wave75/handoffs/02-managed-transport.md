# Wave 75 / 02-managed-transport
Issue https://github.com/drunkod/dim0/issues/118
Pinned local baseline e9ad087a06cb1bf487c9503fc7130d6a3d2d8ebf.
Original resolver: https://github.com/vcmf/dim0/blob/1bf00bae37bf06234271b6e16e014f2395b3d335/webui/src/features/agent/engine/services/local-llm.ts
Precedents: https://github.com/drunkod/dim0/blob/1f9ec770/docs/migration/wave61/acceptance.md and local docs/migration/wave64/acceptance.md, docs/migration/wave74/acceptance.md.
Implement the same-origin nonstreaming transport against packet 01 wire contract. Reuse existing OpenAI message and tool mappings; the shared agent loop already supports a final atomic turn. Guard exact authenticated subject and Jazz account before dispatch and after response, plus the originating surface guard when supplied. No provider key, bearer token, legacy auth, retry, fallback, screenshot payload, or raw provider error. A fixture can delay a response; a changed account must discard it. Test all paths without real network. No production transport is enabled.
All source bytes are architect-authored. Copy only the listed files exactly. Do not design, edit, build, test, commit, push, access credentials or external services. Stop on mismatch. Execute only the following literal commands in this packet directory:
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/jazz-managed-model.ts output/webui/src/features/agent/jazz/jazz-managed-model.ts
/usr/bin/cmp expected/webui/src/features/agent/jazz/jazz-managed-model.ts output/webui/src/features/agent/jazz/jazz-managed-model.ts
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/jazz-managed-model.ts
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/jazz-managed-model.test.ts output/webui/src/features/agent/jazz/jazz-managed-model.test.ts
/usr/bin/cmp expected/webui/src/features/agent/jazz/jazz-managed-model.test.ts output/webui/src/features/agent/jazz/jazz-managed-model.test.ts
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/jazz-managed-model.test.ts
