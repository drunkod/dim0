# Wave 75 / 08-newsletter-replay-proof
Issue https://github.com/drunkod/dim0/issues/129
Pinned local baseline e9ad087a06cb1bf487c9503fc7130d6a3d2d8ebf.
Original resolver: https://github.com/vcmf/dim0/blob/1bf00bae37bf06234271b6e16e014f2395b3d335/webui/src/features/agent/engine/services/local-llm.ts
Precedents: https://github.com/drunkod/dim0/blob/1f9ec770/docs/migration/wave61/acceptance.md and local docs/migration/wave64/acceptance.md, docs/migration/wave74/acceptance.md.
Reuse the Wave65 controlled newsletter pipeline and Wave66 native article UI, but do not use its new Viewer invitation or MCP authorization. The only model transport interception is packet 06. Test canceled destination, unavailable model, one actual diagram commit with lost response, then exact replay while managed discovery is unavailable. Compare complete canonical Jazz snapshots and the unrelated board. All mutations are on disposable data; no real providers or external grants.
All source bytes are architect-authored. Copy only the listed files exactly. Do not design, edit, build, test, commit, push, access credentials or external services. Stop on mismatch. Execute only the following literal commands in this packet directory:
/bin/mkdir -p output/integrations/patchboard/apps/web/test/helpers
/bin/cp expected/integrations/patchboard/apps/web/test/helpers/wave75-newsletter-mapify-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave75-newsletter-mapify-proof.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/web/test/helpers/wave75-newsletter-mapify-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave75-newsletter-mapify-proof.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/web/test/helpers/wave75-newsletter-mapify-proof.mjs
