# Wave 74 corrective packet 12
Issue https://github.com/drunkod/dim0/issues/131
Prior contract https://github.com/drunkod/dim0/blob/1f9ec770/docs/migration/wave61/acceptance.md
Local candidate 0b4bb2f6. The real confirmation, HTTP restore and replay assertions passed; browser failed expecting intermediate folder label inline. BoardPathTrail in board-breadcrumb.tsx intentionally collapses ancestors into Show intermediate levels. Assert leaf ID in URL and child title in breadcrumb, open that menu and assert the exact original parent menuitem; dismiss with Escape. Repeat on reload. Preserve all prior assertions and changed-parent scenario. Test-only change.
Copy only the supplied exact file. No design, build, test, commit or push. Execute these literal commands:
/bin/mkdir -p output/integrations/patchboard/apps/web/test/helpers
/bin/cp expected/integrations/patchboard/apps/web/test/helpers/wave74-nested-revision-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave74-nested-revision-proof.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/web/test/helpers/wave74-nested-revision-proof.mjs output/integrations/patchboard/apps/web/test/helpers/wave74-nested-revision-proof.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/web/test/helpers/wave74-nested-revision-proof.mjs
