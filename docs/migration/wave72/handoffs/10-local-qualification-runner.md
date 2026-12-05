# Wave 72 10-local-qualification-runner
Issue https://github.com/drunkod/dim0/issues/130
Published baseline https://github.com/drunkod/dim0/blob/c8223e22/docs/migration/wave69/acceptance.md
Local baseline b4713143e86ed6e2a4ac2d954092f74702c277bb; docs/migration/wave71/acceptance.md. All analysis and Git comparisons are ALREADY completed by the architect. This directory is intentionally not a Git repository. The exact final files are supplied under expected/. Links are human provenance, not browsing tasks. No network, independent design, inspection of external paths, edits, builds, tests, commits, pushes, merges or permissions changes. Execute ONLY these exact copy and comparison commands.
Add one bounded disposable Helium toolbar scenario to the existing runner and the crash fixture to the required integration suite. Seed all 9 applets and 29 sandboxes in a separate folder of the disposable board using the existing closed-store fixture helper, then create through real UI in the empty layer. Use one production Vite build, all required integration tests and focused frontend checks. Do not execute any blocked handoff or add any provider/permission configuration.
/bin/mkdir -p output/integrations/patchboard/apps/web/test
/bin/cp expected/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs output/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs output/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs
/bin/mkdir -p output/integrations/patchboard
/bin/cp expected/integrations/patchboard/package.json output/integrations/patchboard/package.json
/usr/bin/cmp expected/integrations/patchboard/package.json output/integrations/patchboard/package.json
/usr/bin/shasum -a 256 output/integrations/patchboard/package.json
/bin/mkdir -p output/docs/migration/wave72
/bin/cp expected/docs/migration/wave72/qualification-plan.md output/docs/migration/wave72/qualification-plan.md
/usr/bin/cmp expected/docs/migration/wave72/qualification-plan.md output/docs/migration/wave72/qualification-plan.md
/usr/bin/shasum -a 256 output/docs/migration/wave72/qualification-plan.md
