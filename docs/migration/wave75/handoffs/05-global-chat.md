# Wave 75 / 05-global-chat
Issue https://github.com/drunkod/dim0/issues/118
Pinned local baseline e9ad087a06cb1bf487c9503fc7130d6a3d2d8ebf.
Original resolver: https://github.com/vcmf/dim0/blob/1bf00bae37bf06234271b6e16e014f2395b3d335/webui/src/features/agent/engine/services/local-llm.ts
Precedents: https://github.com/drunkod/dim0/blob/1f9ec770/docs/migration/wave61/acceptance.md and local docs/migration/wave64/acceptance.md, docs/migration/wave74/acceptance.md.
Use the same account-local selector, capability discovery and readiness as the board. Resolve with the originating immutable global scope and existing account guard, not an attached board. Leave runGlobalTurn origin-thread/version fencing intact. Managed selection is explicit; BYOK fields remain in BYOK mode; no new permissions, tool inventory or thread behavior.
All source bytes are architect-authored. Copy only the listed files exactly. Do not design, edit, build, test, commit, push, access credentials or external services. Stop on mismatch. Execute only the following literal commands in this packet directory:
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/jazz-global-chat-screen.tsx output/webui/src/features/agent/jazz/jazz-global-chat-screen.tsx
/usr/bin/cmp expected/webui/src/features/agent/jazz/jazz-global-chat-screen.tsx output/webui/src/features/agent/jazz/jazz-global-chat-screen.tsx
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/jazz-global-chat-screen.tsx
