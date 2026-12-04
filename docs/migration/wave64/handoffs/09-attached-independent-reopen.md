# Wave64 09-attached-independent-reopen
Issue https://github.com/drunkod/dim0/issues/117
Pinned source https://github.com/drunkod/dim0/tree/fba4d9828dd962a89ff09ca2c26ae3cbb93fa829
Prior acceptance https://github.com/drunkod/dim0/blob/fba4d982/docs/migration/wave63/117-closure-review.md
Real uploaded Markdown, independent authorized MCP writer/search readback, native global scripted search/read/edit/doc_search chain, committed thread/tool trace. Independent same-account browser context using only disposable in-memory virtual test credential (existing global-chat-proof pattern), no cookies copied. Exact board/thread association, full messages/tool trace equality, visible source and edited note, rename/delete in second browser leaves board and document unchanged. No live model or historical DB claim.
All content is architect-authored. Copy the complete supplied files exactly. Do not design, edit, build, test, commit or push. Execute these commands literally.
/bin/mkdir -p output/integrations/patchboard/apps/web/test/helpers
/bin/cp expected/integrations/patchboard/apps/web/test/helpers/wave64-attached-trace-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave64-attached-trace-proof.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/web/test/helpers/wave64-attached-trace-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave64-attached-trace-proof.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/web/test/helpers/wave64-attached-trace-proof.mjs
