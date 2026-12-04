# Wave62 browser fixture correction
Issue https://github.com/drunkod/dim0/issues/129
Pinned source https://github.com/drunkod/dim0/blob/9791cef6/webui/src/routes/root-layout.tsx ; JazzWorkspace initializes sidebar open=false. First actual browser run passed exact topic create/replay and reload, but collapsed offscreen sidebar container passed isVisible and topic link was not accessible. Explicitly open sidebar after reload. Preserve all account, data and UI assertions. No production changes. Copy exact complete file, no edits/builds/tests/commits/pushes.
/bin/mkdir -p output/integrations/patchboard/apps/web/test/helpers
/bin/cp expected/integrations/patchboard/apps/web/test/helpers/topic-subscription-proof.mjs output/integrations/patchboard/apps/web/test/helpers/topic-subscription-proof.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/web/test/helpers/topic-subscription-proof.mjs output/integrations/patchboard/apps/web/test/helpers/topic-subscription-proof.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/web/test/helpers/topic-subscription-proof.mjs
