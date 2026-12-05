# Wave 79 / 10-qualification-hand-in
Issues: https://github.com/drunkod/dim0/issues/118, https://github.com/drunkod/dim0/issues/119, https://github.com/drunkod/dim0/issues/120, https://github.com/drunkod/dim0/issues/124
Pinned local baseline 7a81bb12cf843f8e5374204288af482909464dd1.
Specification: docs/migration/wave79/contract.md. Precedent: docs/migration/wave78/contract.md, acceptance.md; docs/migration/wave77/contract.md; https://github.com/vcmf/dim0/blob/1bf00bae/backend/topix/api/router/ai.py#L90; https://github.com/vcmf/dim0/blob/1bf00bae/backend/topix/api/router/ai.py#L409.
Register one new required server integration and one paired persistent Helium browser command, reusing Wave78 persistent profile restart options without modifying other cases. Contract and release comparison pinned before launch. Integrator runs focused server tests including Wave78 refusal and Wave77 ledger, full frontend and server typechecks, strict fixture-helper typecheck, targeted lint and focused frontend tests, one complete integration suite and one paired browser build on exact candidate source. Record actual results and hashes; do not claim qualification ahead of tests.
All source bytes are architect-authored. Copy only the listed files exactly. Your current directory is already the packet. Do not run pwd, ls, path probes, other preliminary commands, build, test, edit, design, commit, push, access credentials or external services. Execute only these literal commands, stopping on nonzero. The integrator independently verifies every digest.
/bin/mkdir -p output/integrations/patchboard
/bin/cp expected/integrations/patchboard/package.json output/integrations/patchboard/package.json
/usr/bin/cmp expected/integrations/patchboard/package.json output/integrations/patchboard/package.json
/usr/bin/shasum -a 256 output/integrations/patchboard/package.json
/bin/mkdir -p output/integrations/patchboard/apps/web/test
/bin/cp expected/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs output/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs
/usr/bin/cmp expected/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs output/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs
/usr/bin/shasum -a 256 output/integrations/patchboard/apps/web/test/native-persistent-text-catalog-proof.mjs
/bin/mkdir -p output/docs/migration/wave79
/bin/cp expected/docs/migration/wave79/contract.md output/docs/migration/wave79/contract.md
/usr/bin/cmp expected/docs/migration/wave79/contract.md output/docs/migration/wave79/contract.md
/usr/bin/shasum -a 256 output/docs/migration/wave79/contract.md
/bin/mkdir -p output/docs/migration/wave79
/bin/cp expected/docs/migration/wave79/release-comparison.md output/docs/migration/wave79/release-comparison.md
/usr/bin/cmp expected/docs/migration/wave79/release-comparison.md output/docs/migration/wave79/release-comparison.md
/usr/bin/shasum -a 256 output/docs/migration/wave79/release-comparison.md
