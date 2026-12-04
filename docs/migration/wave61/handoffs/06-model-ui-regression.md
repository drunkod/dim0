# Wave 61 06-model-ui-regression
Issue https://github.com/drunkod/dim0/issues/118
Pinned source https://github.com/drunkod/dim0/tree/4ee62e6d9a51b68448eb4476b25711bb435a7db8
Test shared rendered inputs and actual board/global settings with same two providers, identical datalist entries, custom model IDs retained after provider switch and reload. Disposable authenticated profile, no provider key or inference. Combined registration belongs to worker 04.
All content is architect-authored. Copy the complete supplied files exactly. Do not design, edit, build, test, commit or push. Execute these commands literally.
/bin/mkdir -p output/webui/src/features/agent/jazz
/bin/cp expected/webui/src/features/agent/jazz/jazz-model-id-input.test.tsx output/webui/src/features/agent/jazz/jazz-model-id-input.test.tsx
/usr/bin/cmp expected/webui/src/features/agent/jazz/jazz-model-id-input.test.tsx output/webui/src/features/agent/jazz/jazz-model-id-input.test.tsx
/usr/bin/shasum -a 256 output/webui/src/features/agent/jazz/jazz-model-id-input.test.tsx
/bin/mkdir -p output/integrations/patchboard/apps/web/test/helpers
/bin/cp expected/integrations/patchboard/apps/web/test/helpers/model-settings-parity-proof.mjs output/integrations/patchboard/apps/web/test/helpers/model-settings-parity-proof.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/web/test/helpers/model-settings-parity-proof.mjs output/integrations/patchboard/apps/web/test/helpers/model-settings-parity-proof.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/web/test/helpers/model-settings-parity-proof.mjs
