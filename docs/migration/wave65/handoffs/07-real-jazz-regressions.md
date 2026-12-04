# Wave65 07-real-jazz-regressions
Issue https://github.com/drunkod/dim0/issues/129
Pinned source https://github.com/drunkod/dim0/tree/b4ecd5ad5f9cbdf3dc68a84fdf291f144cb00767
Prior acceptance https://github.com/drunkod/dim0/blob/b4ecd5ad/docs/migration/wave64/acceptance.md
Original newsletter API https://github.com/vcmf/dim0/blob/1bf00bae/backend/topix/api/router/subscriptions.py
Real Jazz SQLite fixture; direct client policies deny newsletter tables, unconfigured has no reservation, durable pending claim and duplicate replay one provider dispatch, full detail and body-free list, tracker history reuse, edit/read CAS, stale rejection, exact receipt, restart, same-ID independent account, deletion clears content and replay cannot resurrect. Held provider completion after issue deletion, topic deletion or topic edit fails closed. HTTP route uses real Jazz and controlled configured HTTP fetcher: origin/account/topic denial before dispatch, quota429 and malformed output.
All content is architect-authored. Copy the complete supplied files exactly. Do not design, edit, build, test, commit or push. Execute these commands literally.
/bin/mkdir -p output/integrations/patchboard/apps/server/test
/bin/cp expected/integrations/patchboard/apps/server/test/newsletters.test.mjs output/integrations/patchboard/apps/server/test/newsletters.test.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/server/test/newsletters.test.mjs output/integrations/patchboard/apps/server/test/newsletters.test.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/server/test/newsletters.test.mjs
