# Wave 75 / 07-newsletter-resolver
Issue https://github.com/drunkod/dim0/issues/129
Pinned local baseline e9ad087a06cb1bf487c9503fc7130d6a3d2d8ebf.
Original resolver: https://github.com/vcmf/dim0/blob/1bf00bae37bf06234271b6e16e014f2395b3d335/webui/src/features/agent/engine/services/local-llm.ts
Precedents: https://github.com/drunkod/dim0/blob/1f9ec770/docs/migration/wave61/acceptance.md and local docs/migration/wave64/acceptance.md, docs/migration/wave74/acceptance.md.
Reuse the identical model readiness predicate and account-scoped resolver in the destination dialog and actual execution. For a fresh managed Mapify, discover current capabilities only after the existing article/version/writable-board check. Pass that same verify closure to inference. For a frozen pending diagram, skip all model discovery and inference; resume the existing receipt. Preserve original BYOK message and remembered-key behavior. No newsletter pipeline or provider configuration changes.
All source bytes are architect-authored. Copy only the listed files exactly. Do not design, edit, build, test, commit, push, access credentials or external services. Stop on mismatch. Execute only the following literal commands in this packet directory:
/bin/mkdir -p output/webui/src/features/newsfeed/api
/bin/cp expected/webui/src/features/newsfeed/api/jazz-newsletter-mapify.ts output/webui/src/features/newsfeed/api/jazz-newsletter-mapify.ts
/usr/bin/cmp expected/webui/src/features/newsfeed/api/jazz-newsletter-mapify.ts output/webui/src/features/newsfeed/api/jazz-newsletter-mapify.ts
/usr/bin/shasum -a 256 output/webui/src/features/newsfeed/api/jazz-newsletter-mapify.ts
/bin/mkdir -p output/webui/src/features/newsfeed/components
/bin/cp expected/webui/src/features/newsfeed/components/newsletter-board-actions.tsx output/webui/src/features/newsfeed/components/newsletter-board-actions.tsx
/usr/bin/cmp expected/webui/src/features/newsfeed/components/newsletter-board-actions.tsx output/webui/src/features/newsfeed/components/newsletter-board-actions.tsx
/usr/bin/shasum -a 256 output/webui/src/features/newsfeed/components/newsletter-board-actions.tsx
