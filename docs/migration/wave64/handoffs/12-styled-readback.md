# Wave64 styled readback qualification
Issue https://github.com/drunkod/dim0/issues/117 and #119/#120
Pinned source https://github.com/drunkod/dim0/tree/fba4d982
First combined Helium run passed all Wave55 and attached independent trace checks and all global service turns, exact persisted trace and source readback. Final settings Done click after raw reload timed out; diagnostic 004 screenshot confirms unstyled page (known local TLS stylesheet loss). Use existing navigateStyled for read-only navigation to exact thread URL, not retries of any write/consent. Preserve every assertion and independent account check. No production changes. Copy exact complete file, no edits/builds/tests/commits/pushes.
/bin/mkdir -p output/integrations/patchboard/apps/web/test/helpers
/bin/cp expected/integrations/patchboard/apps/web/test/helpers/wave64-global-services-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave64-global-services-proof.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/web/test/helpers/wave64-global-services-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave64-global-services-proof.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/web/test/helpers/wave64-global-services-proof.mjs
