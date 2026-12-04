# Wave 60 06-three-child-browser-registration
Issue https://github.com/drunkod/dim0/issues/112
Pinned source https://github.com/drunkod/dim0/tree/0131804d3c3aab843368e4ac185a0e6d9eaa56a5
Extend the tested existing two-child UI fixture to three ordinary Sheets, retaining exact first and tail replay, independent Viewer reload, unchanged second/third/folder v1, edited child v2 and complete IDs. Third gesture uses 1440x900 viewport. Add one combined hosted journey for both new shapes; existing two-child and prior jobs preserved. Local flag can combine with existing wave51-global-only to use one central build. Reference https://github.com/drunkod/dim0/blob/0131804d/integrations/patchboard/apps/web/test/helpers/local-board-adoption-proof.mjs .
All content is architect-authored. Copy the complete supplied files exactly. Do not design, edit, build, test, commit or push. Execute these commands literally.
/bin/mkdir -p output/integrations/patchboard/apps/web/test/helpers
/bin/cp expected/integrations/patchboard/apps/web/test/helpers/local-board-adoption-proof.mjs output/integrations/patchboard/apps/web/test/helpers/local-board-adoption-proof.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/web/test/helpers/local-board-adoption-proof.mjs output/integrations/patchboard/apps/web/test/helpers/local-board-adoption-proof.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/web/test/helpers/local-board-adoption-proof.mjs
/bin/mkdir -p output/integrations/patchboard/apps/web/test
/bin/cp expected/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs output/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs output/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs
/bin/mkdir -p output/integrations/patchboard
/bin/cp expected/integrations/patchboard/package.json output/integrations/patchboard/package.json
/usr/bin/cmp expected/integrations/patchboard/package.json output/integrations/patchboard/package.json
/usr/bin/shasum -a 256 output/integrations/patchboard/package.json
/bin/mkdir -p output/.github/workflows
/bin/cp expected/.github/workflows/patchboard-jazz.yml output/.github/workflows/patchboard-jazz.yml
/usr/bin/cmp expected/.github/workflows/patchboard-jazz.yml output/.github/workflows/patchboard-jazz.yml
/usr/bin/shasum -a 256 output/.github/workflows/patchboard-jazz.yml
